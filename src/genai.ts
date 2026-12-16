// every step resends the whole conversation, so cap what each span keeps
export const MAX_TEXT = 32_000
export const MAX_HISTORY = 256_000

/** Converts an OpenAI chat message to OpenTelemetry's GenAI shape, which Phoenix understands. */
export function toGenAI(message: any) {
  const role = message.role === "developer" ? "system" : message.role
  if (role === "tool")
    return {
      role,
      parts: [{ type: "tool_call_response", id: message.tool_call_id, response: clip(text(message.content)) }],
    }
  const content = clip(text(message.content))
  return {
    role,
    parts: [...(content ? [{ type: "text", content }] : []), ...(message.tool_calls ?? []).map(toolCall)],
  }
}

export const toolCall = (call: any) => ({
  type: "tool_call",
  id: call.id,
  name: call.function.name,
  arguments: clip(call.function.arguments),
})

/** Converts an OpenAI tool definition to GenAI's flat shape. */
export const toolDefinition = ({ type, function: fn }: any) => ({
  type,
  name: fn.name,
  description: clip(fn.description ?? ""),
  parameters: fn.parameters,
})

/** Keeps the system prompt and the newest messages that fit. */
export function recent(messages: any[]) {
  const system = messages.filter((m) => m.role === "system")
  let room = MAX_HISTORY - json(system).length
  const kept = messages.filter((m) => m.role !== "system").reverse()
  const end = kept.findIndex((m) => (room -= json(m).length) < 0)
  return [...system, ...(end < 0 ? kept : kept.slice(0, Math.max(end, 1))).reverse()]
}

export function text(content: any): string {
  if (typeof content === "string") return content
  if (!Array.isArray(content)) return ""
  return content.map((part) => part.text ?? `[${part.type}]`).join("\n")
}

export const json = (value: unknown) => JSON.stringify(value) ?? ""

export const clip = (value: string) =>
  value.length > MAX_TEXT ? `${value.slice(0, MAX_TEXT)}\n[${value.length - MAX_TEXT} more characters]` : value
