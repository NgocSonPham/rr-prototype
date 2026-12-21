/** One message in the conversation sent to the gateway (OpenAI chat-completions shape). */
export type LlmMessage = {
  role: "system" | "user" | "assistant"
  content: string
}

/** A JSON Schema, as the gateway's `response_format` takes it. */
export type JsonSchema = Record<string, unknown>

/** Ask the gateway for a reply that is JSON matching `schema`. */
export type JsonSchemaFormat = {
  /** Name the gateway records for this schema (shown in its logs). */
  name: string
  schema: JsonSchema
  /** Strict mode is the OpenAI default for `json_schema`; off only when a schema needs it. */
  strict?: boolean
}

export type CompleteRequest = {
  messages: LlmMessage[]
  /** Model id; defaults to `VCODEX_MODEL` from the environment. */
  model?: string
  /** Set to get a JSON reply validated against this schema instead of free text. */
  jsonSchema?: JsonSchemaFormat
  maxTokens?: number
  temperature?: number
  /** Abort the call, pending retry, or backoff when this signal fires. */
  signal?: AbortSignal
}

/** Tokens and money spent on one call. Cost is 0 when no rate is configured. */
export type LlmUsage = {
  promptTokens: number
  completionTokens: number
  totalTokens: number
  /** `null` when the gateway did not report it and no USD-per-million rate is configured. */
  costUsd: number | null
}

export type Completion = {
  text: string
  /** Parsed JSON when `jsonSchema` was requested; `null` for a free-text reply. */
  json: unknown
  /** The model that answered (the gateway's own id when it reports one). */
  model: string
  /** True when the fallback model answered this call. */
  fallback: boolean
  /** How many HTTP calls it took (primary, its retry, the fallback). */
  attempts: number
  usage: LlmUsage
}