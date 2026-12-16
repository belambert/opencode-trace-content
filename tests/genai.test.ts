import { describe, expect, test } from "bun:test"
import { clip, MAX_HISTORY, MAX_TEXT, recent, text, toGenAI, toolDefinition } from "../src/genai.ts"

describe("toGenAI", () => {
  test("maps text, tool calls and tool results", () => {
    expect(toGenAI({ role: "developer", content: "be brief" })).toEqual({
      role: "system",
      parts: [{ type: "text", content: "be brief" }],
    })
    const call = { id: "c1", function: { name: "read", arguments: '{"path":"a"}' } }
    expect(toGenAI({ role: "assistant", content: null, tool_calls: [call] })).toEqual({
      role: "assistant",
      parts: [{ type: "tool_call", id: "c1", name: "read", arguments: '{"path":"a"}' }],
    })
    expect(toGenAI({ role: "tool", tool_call_id: "c1", content: "hi" })).toEqual({
      role: "tool",
      parts: [{ type: "tool_call_response", id: "c1", response: "hi" }],
    })
  })
})

describe("toolDefinition", () => {
  test("flattens the function and keeps its schema", () => {
    const parameters = { type: "object", properties: { path: { type: "string" } } }
    expect(toolDefinition({ type: "function", function: { name: "read", description: "reads", parameters } })).toEqual({
      type: "function",
      name: "read",
      description: "reads",
      parameters,
    })
  })
})

describe("text", () => {
  test("joins content parts and marks non-text ones", () => {
    expect(text([{ type: "text", text: "a" }, { type: "image_url" }])).toBe("a\n[image_url]")
    expect(text(undefined)).toBe("")
  })
})

describe("clip", () => {
  test("caps long text and says how much was cut", () => {
    expect(clip("short")).toBe("short")
    expect(clip("x".repeat(MAX_TEXT + 5))).toEndWith("\n[5 more characters]")
  })
})

describe("recent", () => {
  test("keeps the system prompt and the newest messages that fit", () => {
    const big = (n: number) => ({ role: "user", content: String(n).repeat(MAX_HISTORY / 3) })
    const kept = recent([{ role: "system", content: "s" }, big(1), big(2), big(3)])
    expect(kept.map((m) => m.content[0])).toEqual(["s", "2", "3"])
  })

  test("always keeps the newest message", () => {
    const huge = { role: "user", content: "x".repeat(MAX_HISTORY * 2) }
    expect(recent([huge])).toEqual([huge])
  })
})
