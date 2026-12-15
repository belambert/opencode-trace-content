import { expect, test } from "bun:test"
import { collect, type Reply, toOutputMessages } from "../src/stream.ts"

const sse = (...events: unknown[]) =>
  events.map((e) => `data: ${typeof e === "string" ? e : JSON.stringify(e)}\n\n`).join("")

async function run(body: string, chunk = 7) {
  const bytes = new TextEncoder().encode(body)
  const replies: Reply[] = []
  const source = new ReadableStream<Uint8Array>({
    start(c) {
      for (let i = 0; i < bytes.length; i += chunk) c.enqueue(bytes.slice(i, i + chunk))
      c.close()
    },
  })
  const out = await new Response(source.pipeThrough(collect((r) => replies.push(r)))).text()
  return { out, replies }
}

test("passes the stream through and reports the reply once", async () => {
  const body = sse(
    { choices: [{ delta: { reasoning_content: "think" } }] },
    { choices: [{ delta: { content: "Hel" } }] },
    { choices: [{ delta: { content: "lo" }, finish_reason: "stop" }] },
    "[DONE]",
  )
  const { out, replies } = await run(body)
  expect(out).toBe(body)
  expect(replies).toHaveLength(1)
  expect(toOutputMessages(replies[0]!)).toEqual([
    {
      role: "assistant",
      parts: [
        { type: "reasoning", content: "think" },
        { type: "text", content: "Hello" },
      ],
      finish_reason: "stop",
    },
  ])
})

test("assembles streamed tool calls", async () => {
  const { replies } = await run(
    sse(
      { choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", function: { name: "re", arguments: '{"pa' } }] } }] },
      { choices: [{ delta: { tool_calls: [{ index: 0, function: { name: "ad", arguments: 'th":"a"}' } }] } }] },
      { choices: [{ delta: {}, finish_reason: "tool_calls" }] },
    ),
  )
  expect(toOutputMessages(replies[0]!)).toEqual([
    {
      role: "assistant",
      parts: [{ type: "tool_call", id: "c1", name: "read", arguments: '{"path":"a"}' }],
      finish_reason: "tool_call",
    },
  ])
})

test("ignores lines it can't parse", async () => {
  const { out, replies } = await run("data: {oops\n\n" + sse({ choices: [{ delta: { content: "ok" } }] }))
  expect(out).toContain("{oops")
  expect(replies[0]!.content).toBe("ok")
})
