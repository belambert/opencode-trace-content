// OpenCode traces model calls and tools but leaves out their text. This adds it to the same
// spans, from hooks that run inside them.
import { Plugin } from "@opencode/plugin/effect"
import { Effect } from "effect"
import { clip, json, recent, text, toGenAI, toolDefinition } from "./genai.ts"
import { collect, type Reply, toOutputMessages } from "./stream.ts"

export default Plugin.define({
  id: "trace-content",
  effect: (ctx) =>
    Effect.gen(function* () {
      // the same on every call, so large traces can opt out
      const withTools = ctx.options.toolDefinitions !== false

      yield* ctx.session.hook("http.request", (event) =>
        onSpan("SessionStep.attempt", async (span) => {
          const { messages = [], tools = [], ...params } = JSON.parse(await event.request.clone().text())
          span.attribute("gen_ai.input.messages", JSON.stringify(recent(messages.map(toGenAI))))
          span.attribute("llm.invocation_parameters", json(params))
          if (withTools && tools.length)
            span.attribute("gen_ai.tool.definitions", JSON.stringify(tools.map(toolDefinition)))
          const prompt = messages.findLast((m: any) => m.role === "user")
          if (prompt) ancestor(span, "SessionRunner.drain")?.attribute("input.value", clip(text(prompt.content)))
        }),
      )

      yield* ctx.session.hook("http.response", (event) =>
        onSpan("SessionStep.attempt", (span) => {
          const { body, status, headers } = event.response
          if (!body || !headers.get("content-type")?.includes("text/event-stream")) return
          event.response = new Response(body.pipeThrough(collect((reply) => record(span, reply))), { status, headers })
        }),
      )

      // execute.before runs before the span opens, so this records the input as well
      yield* ctx.tool.hook("execute.after", (event) =>
        onSpan("Tool.execute", (span) => {
          span.attribute("input.value", clip(json(event.input)))
          span.attribute("input.mime_type", "application/json")
          span.attribute(
            "output.value",
            clip(
              event.status === "error" ? event.error.message : text(event.result.content) || json(event.result.output),
            ),
          )
        }),
      )
    }),
})

type Span = { name: string; parent: any; attribute(key: string, value: unknown): void }

// tracing must never break a session, so failures only cost the span its text
const onSpan = (name: string, annotate: (span: Span) => unknown) =>
  Effect.currentSpan.pipe(
    Effect.flatMap((current) =>
      Effect.promise(async () => {
        const span = ancestor(current as any, name)
        if (span) await annotate(span)
      }),
    ),
    Effect.ignoreCause,
  )

function ancestor(span: Span | undefined, name: string): Span | undefined {
  while (span && span.name !== name) span = span.parent?.value
  return span
}

function record(span: Span, reply: Reply) {
  span.attribute("gen_ai.output.messages", JSON.stringify(toOutputMessages(reply)))
  // each step overwrites the last, leaving the turn with its final answer
  if (reply.content) ancestor(span, "SessionRunner.drain")?.attribute("output.value", clip(reply.content))
}
