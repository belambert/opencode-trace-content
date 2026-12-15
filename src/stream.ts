import { clip, toolCall } from "./genai.ts"

export type Reply = { content: string; reasoning: string; calls: any[]; finish?: string }

/** Passes a chat completions stream through untouched, and reports the reply as it ends. */
export function collect(done: (reply: Reply) => void) {
  const decoder = new TextDecoder()
  const reply: Reply = { content: "", reasoning: "", calls: [] }
  let rest = ""
  let reported = false
  const report = () => {
    if (!reported) done(reply)
    reported = true
  }

  const read = (line: string) => {
    if (!line.startsWith("data:")) return
    // OpenCode stops reading here, so flush may never run
    if (line.slice(5).trim() === "[DONE]") return report()
    const choice = JSON.parse(line.slice(5)).choices?.[0]
    if (!choice) return
    const delta = choice.delta ?? {}
    reply.content += delta.content ?? ""
    reply.reasoning += delta.reasoning_content ?? delta.reasoning ?? ""
    reply.finish = choice.finish_reason ?? reply.finish
    for (const { index = 0, id, function: fn } of delta.tool_calls ?? []) {
      const call = (reply.calls[index] ??= { id, function: { name: "", arguments: "" } })
      call.function.name += fn?.name ?? ""
      call.function.arguments += fn?.arguments ?? ""
    }
  }
  const attempt = (run: () => void) => {
    try {
      run()
    } catch {
      // lose the text, not the session
    }
  }

  return new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      const lines = (rest + decoder.decode(chunk, { stream: true })).split("\n")
      rest = lines.pop()!
      lines.forEach((line) => attempt(() => read(line)))
      controller.enqueue(chunk)
    },
    flush() {
      attempt(() => read(rest))
      attempt(report)
    },
  })
}

/** Turns a collected reply into GenAI output messages. */
export function toOutputMessages(reply: Reply) {
  const parts = [
    ...(reply.reasoning ? [{ type: "reasoning", content: clip(reply.reasoning) }] : []),
    ...(reply.content ? [{ type: "text", content: clip(reply.content) }] : []),
    ...reply.calls.filter(Boolean).map(toolCall),
  ]
  const finish_reason = reply.finish === "tool_calls" ? "tool_call" : (reply.finish ?? "stop")
  return [{ role: "assistant", parts, finish_reason }]
}
