# opencode-trace-content

[![npm](https://img.shields.io/npm/v/opencode-trace-content)](https://www.npmjs.com/package/opencode-trace-content)
[![test](https://github.com/belambert/opencode-trace-content/actions/workflows/test.yml/badge.svg)](https://github.com/belambert/opencode-trace-content/actions/workflows/test.yml)

An [OpenCode](https://opencode.ai) plugin that adds the text of a session to OpenCode's built-in OpenTelemetry traces. OpenCode records spans for each turn, model call and tool run, with timing, models and token counts, but leaves out prompts, replies and tool output. This plugin fills them in, on the same spans, from hooks that run inside them.

It writes the [OpenTelemetry GenAI](https://opentelemetry.io/docs/specs/semconv/gen-ai/) message attributes and [OpenInference](https://github.com/Arize-ai/openinference) input and output values, so [Phoenix](https://github.com/Arize-ai/phoenix) shows each model call as a conversation.

| Span                  | Attributes added                                                                                                                                                        |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SessionRunner.drain` | `input.value` (the user's prompt), `output.value` (the final answer)                                                                                                    |
| `SessionStep.attempt` | `gen_ai.input.messages` (system prompt and history), `gen_ai.output.messages` (reply, reasoning and tool calls), `gen_ai.tool.definitions` (tools offered to the model) |
| `Tool.execute`        | `input.value` (arguments as JSON), `output.value` (result or error)                                                                                                     |

## Requirements

- OpenCode 2.5 or newer, with its trace export turned on (see Usage).
- A provider that speaks the OpenAI chat completions API, such as vLLM, Ollama, LM Studio or OpenRouter. The plugin reads the request and the streamed reply in that format; with other providers, spans keep their text-free attributes.

## Usage

Add the plugin to `opencode.json`:

```json
{
  "plugins": ["opencode-trace-content"]
}
```

Then point OpenCode's built-in exporter at an OTLP/HTTP endpoint before starting it:

    export OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:6006
    export OTEL_RESOURCE_ATTRIBUTES=openinference.project.name=opencode

Add `OTEL_EXPORTER_OTLP_HEADERS=authorization=Bearer <token>` if the endpoint needs a key. Use a plain space after `Bearer`: OpenCode sends header values as written and doesn't decode `%20`.

## Options

Pass options with the object form of the plugin entry:

```json
{
  "plugins": [{ "package": "opencode-trace-content", "options": { "toolDefinitions": false } }]
}
```

| Option            | Default | Effect                                                                                                         |
| ----------------- | ------- | -------------------------------------------------------------------------------------------------------------- |
| `toolDefinitions` | `true`  | Records each model call's tool definitions. They are the same on every call, so turn this off to shrink spans. |

## Notes

- Traces then hold everything the model sees, including file contents and command output, so treat them as sensitive.
- To keep spans small, each message is capped at 32,000 characters and each model call's history at 256,000; the oldest messages are dropped first, and the system prompt is always kept.
- The plugin relies on the names of OpenCode's internal spans. If an OpenCode release renames them, spans lose their text again, without errors; failures inside the plugin never affect the session.

## Development

    bun install
    bun test
    bun run lint
    bun run build

To try a local build, run `npm pack`, install the tarball into any folder, and list that folder's `node_modules/opencode-trace-content` directory in `plugins`.

Releases are published to npm by `.github/workflows/publish.yml` when a GitHub release is created, using npm trusted publishing.

## TODO

Fill in the [OpenInference](https://github.com/Arize-ai/openinference/tree/main/spec) attributes the plugin doesn't set yet. Some may already come from OpenCode's own spans under GenAI names, so check a real trace first.

- [ ] Set the required `openinference.span.kind` on every span: `CHAIN` or `AGENT` on `SessionRunner.drain`, `LLM` on `SessionStep.attempt` and `TOOL` on `Tool.execute`.
- [ ] Set `session.id` from OpenCode's session, so Phoenix groups a session's turns together.
- [ ] Set the required `llm.system` on LLM spans, plus `llm.model_name` and `llm.provider`.
- [ ] Record `llm.invocation_parameters` (temperature, max tokens and so on) from the request body.
- [ ] Record `llm.finish_reason`, which is collected but only kept inside `gen_ai.output.messages`.
- [ ] Write `llm.input_messages`, `llm.output_messages` and `llm.tools` as flattened keys, alongside the GenAI attributes.
- [ ] Record `llm.token_count.prompt`, `.completion` and `.total`, with `prompt_details` (cache reads and writes) and `completion_details` (reasoning).
- [ ] Set `input.value` and `output.value` on LLM spans, not only on the turn span.
- [ ] Set `tool.name`, `tool.id`, `tool.description`, `tool.parameters` and `output.mime_type` on tool spans.
- [ ] Consider `user.id`, `metadata` and `tag.tags`. `llm.cost.*` needs price data the plugin doesn't have.

## License

[MIT](LICENSE)
