// The web app's call to the vcodex smart router. Adapted from
// apps/worker/src/llm/vcodex.ts (PR 183): same gateway, same OpenAI-compatible
// chat-completions endpoint and model id, but it runs in Next.js with no worker
// process. On top of the adapter it adds `response_format` JSON schema, a
// timeout, one retry, a fallback model from the environment, and token/cost
// accounting on every call.

import { loadConfig, type LlmConfig } from "./config"
import type { CompleteRequest, Completion, JsonSchema, JsonSchemaFormat, LlmUsage } from "./types"

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const describe = (error: unknown) => (error instanceof Error ? error.message : String(error))

/** A failed gateway call. `retryable` says whether another model could still answer. */
export class VcodexError extends Error {
  readonly status?: number
  readonly attempts: number
  readonly retryable: boolean

  constructor(message: string, options: { status?: number; attempts: number; retryable: boolean; cause?: unknown }) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause })
    this.name = "VcodexError"
    this.status = options.status
    this.attempts = options.attempts
    this.retryable = options.retryable
  }
}

/** A bad or missing key: no retry or fallback can fix it. */
export function isAuthError(error: unknown): boolean {
  if (error instanceof VcodexError && (error.status === 401 || error.status === 403)) return true
  return /\b(401|403)\b|unauthori[sz]ed|invalid (api )?key|forbidden|failed to authenticate/i.test(describe(error))
}

type ChatUsage = {
  prompt_tokens?: number
  completion_tokens?: number
  total_tokens?: number
  input_tokens?: number
  output_tokens?: number
  cost_usd?: number
  cost?: number
  total_cost?: number
}

type ChatResponse = {
  model?: string
  choices?: { finish_reason?: string; message?: { content?: string | null } }[]
  usage?: ChatUsage
  error?: { message?: string } | string
}

/** The request body the gateway expects. Exported so tests can assert on `response_format`. */
export function chatBody(request: CompleteRequest, model: string, maxTokens: number): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model,
    messages: request.messages,
    max_tokens: request.maxTokens ?? maxTokens,
  }
  if (request.temperature !== undefined) body.temperature = request.temperature
  if (request.jsonSchema) {
    body.response_format = {
      type: "json_schema",
      json_schema: {
        name: request.jsonSchema.name,
        strict: request.jsonSchema.strict ?? true,
        schema: request.jsonSchema.schema,
      },
    }
  }
  return body
}

function whole(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.round(value) : 0
}

function rate(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null
}

/** Money spent on one call. `null` when the gateway reported no cost and no rate is configured. */
export function costOf(promptTokens: number, completionTokens: number, inputUsdPerMTok: number | null, outputUsdPerMTok: number | null): number | null {
  if (inputUsdPerMTok === null && outputUsdPerMTok === null) return null
  const usd = (promptTokens / 1_000_000) * (inputUsdPerMTok ?? 0) + (completionTokens / 1_000_000) * (outputUsdPerMTok ?? 0)
  return Math.round(usd * 1_000_000) / 1_000_000
}

/** Token and cost accounting for one reply, from the gateway's `usage` block. */
export function usageOf(json: ChatResponse, config: Pick<LlmConfig, "inputUsdPerMTok" | "outputUsdPerMTok">): LlmUsage {
  const usage = json.usage ?? {}
  const promptTokens = whole(usage.prompt_tokens ?? usage.input_tokens)
  const completionTokens = whole(usage.completion_tokens ?? usage.output_tokens)
  const totalTokens = whole(usage.total_tokens) || promptTokens + completionTokens
  const reported = [usage.cost_usd, usage.cost, usage.total_cost].map(rate).find((value) => value !== null)
  return {
    promptTokens,
    completionTokens,
    totalTokens,
    costUsd: reported ?? costOf(promptTokens, completionTokens, config.inputUsdPerMTok, config.outputUsdPerMTok),
  }
}

function typeOf(value: unknown): string {
  if (value === null) return "null"
  if (Array.isArray(value)) return "array"
  return typeof value
}

function matchesType(type: string, value: unknown): boolean {
  if (type === "integer") return typeof value === "number" && Number.isInteger(value)
  if (type === "number") return typeof value === "number" && Number.isFinite(value)
  if (type === "object") return typeOf(value) === "object"
  return typeOf(value) === type
}

/**
 * The smallest JSON-schema check the reply needs: type, `required` and
 * `properties`, `items` and `enum`. Enough to reject a reply the model shaped
 * wrong (the strict gateway prompt does the rest). Returns the first problem.
 */
export function validateJson(schema: JsonSchema, value: unknown, path = "$"): string | null {
  const declared = schema.type
  const types = Array.isArray(declared) ? declared.map(String) : typeof declared === "string" ? [declared] : []
  if (types.length > 0 && !types.some((type) => matchesType(type, value))) {
    return `${path}: expected ${types.join(" or ")}, got ${typeOf(value)}`
  }
  if (Array.isArray(schema.enum) && !schema.enum.some((allowed) => allowed === value)) {
    return `${path}: not one of the allowed values`
  }
  if (typeOf(value) === "object") {
    const object = value as Record<string, unknown>
    const required = Array.isArray(schema.required) ? schema.required.map(String) : []
    for (const key of required) {
      if (!(key in object)) return `${path}.${key}: required but missing`
    }
    const properties = schema.properties && typeof schema.properties === "object" ? (schema.properties as Record<string, JsonSchema>) : {}
    for (const [key, child] of Object.entries(properties)) {
      if (!(key in object)) continue
      const problem = validateJson(child, object[key], `${path}.${key}`)
      if (problem) return problem
    }
  }
  if (Array.isArray(value) && schema.items && typeof schema.items === "object") {
    const itemSchema = schema.items as JsonSchema
    for (let index = 0; index < value.length; index += 1) {
      const problem = validateJson(itemSchema, value[index], `${path}[${index}]`)
      if (problem) return problem
    }
  }
  return null
}

/** Parse and check a JSON-schema reply. Throws (retryable) when the reply is malformed. */
export function parseJsonReply(content: string, format: JsonSchemaFormat): unknown {
  if (!content.trim()) throw new Error("vcodex returned an empty JSON reply")
  let parsed: unknown
  try {
    parsed = JSON.parse(content)
  } catch (error) {
    // Some models wrap the object in a code fence or a sentence: take the one object.
    const start = content.indexOf("{")
    const end = content.lastIndexOf("}")
    try {
      if (start < 0 || end <= start) throw error
      parsed = JSON.parse(content.slice(start, end + 1))
    } catch {
      throw new Error(`vcodex returned invalid JSON: ${describe(error)}`)
    }
  }
  const problem = validateJson(format.schema, parsed)
  if (problem) throw new Error(`vcodex reply does not match the schema: ${problem}`)
  return parsed
}

function gatewayError(raw: string, status: number): string {
  try {
    const json = JSON.parse(raw) as ChatResponse
    const error = typeof json.error === "string" ? json.error : json.error?.message
    return `vcodex HTTP ${status}${error ? `: ${error}` : ""}`
  } catch {
    return `vcodex HTTP ${status}`
  }
}

async function waitWithSignal(
  wait: (ms: number) => Promise<void>,
  ms: number,
  signal?: AbortSignal,
): Promise<void> {
  if (!signal) return wait(ms)
  signal.throwIfAborted()
  let onAbort: (() => void) | undefined
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => reject(signal.reason)
    signal.addEventListener("abort", onAbort, { once: true })
  })
  try {
    await Promise.race([wait(ms), aborted])
  } finally {
    if (onAbort) signal.removeEventListener("abort", onAbort)
  }
}

export class VcodexClient {
  readonly config: LlmConfig
  private readonly fetcher: typeof fetch
  private readonly wait: (ms: number) => Promise<void>
  private readonly log: (line: string) => void

  constructor(config: LlmConfig = loadConfig()) {
    if (!config.apiKey) {
      throw new Error("VCODEX_API_KEY is missing: the smart router needs it (server only, never NEXT_PUBLIC_).")
    }
    this.config = config
    this.fetcher = config.fetch ?? fetch
    this.wait = config.sleep ?? sleep
    this.log = config.log ?? ((line) => console.log(`[llm] ${line}`))
  }

  async complete(request: CompleteRequest): Promise<Completion> {
    const primary = request.model?.trim() || this.config.model
    const steps: { model: string; fallback: boolean }[] = []
    for (let attempt = 0; attempt <= this.config.retries; attempt += 1) steps.push({ model: primary, fallback: false })
    if (this.config.fallbackModel && this.config.fallbackModel !== primary) {
      steps.push({ model: this.config.fallbackModel, fallback: true })
    }

    request.signal?.throwIfAborted()
    let last: unknown
    for (const [index, step] of steps.entries()) {
      if (index > 0) {
        this.log(`model call failed (${describe(last).slice(0, 160)}); trying ${step.model}${step.fallback ? " (fallback)" : " (retry)"}`)
        // A rate limit (429) needs a real pause; other failures retry quickly.
        await waitWithSignal(this.wait, (last instanceof VcodexError && last.status === 429 ? 5_000 : 1_000) * index, request.signal)
        request.signal?.throwIfAborted()
      }
      try {
        return await this.call(step.model, request, index + 1, step.fallback)
      } catch (error) {
        request.signal?.throwIfAborted()
        if (isAuthError(error)) throw error
        if (error instanceof VcodexError && !error.retryable) throw error
        last = error
      }
    }
    throw new VcodexError(`every model failed: ${describe(last)}`, { attempts: steps.length, retryable: false, cause: last })
  }

  private async call(model: string, request: CompleteRequest, attempts: number, fallback: boolean): Promise<Completion> {
    const url = `${this.config.baseUrl}/chat/completions`
    let response: Response
    try {
      response = await this.fetcher(url, {
        method: "POST",
        headers: { authorization: `Bearer ${this.config.apiKey}`, "content-type": "application/json" },
        body: JSON.stringify(chatBody(request, model, this.config.maxTokens)),
        signal: request.signal
          ? AbortSignal.any([AbortSignal.timeout(this.config.timeoutMs), request.signal])
          : AbortSignal.timeout(this.config.timeoutMs),
      })
    } catch (error) {
      throw new VcodexError(`vcodex request failed: ${describe(error) || "timed out"}`, { attempts, retryable: true, cause: error })
    }

    const raw = await response.text()
    request.signal?.throwIfAborted()
    if (!response.ok) {
      throw new VcodexError(gatewayError(raw, response.status), {
        status: response.status,
        attempts,
        retryable: response.status === 429 || response.status >= 500,
      })
    }

    let json: ChatResponse
    try {
      json = (raw ? JSON.parse(raw) : {}) as ChatResponse
    } catch (error) {
      throw new VcodexError(`vcodex returned invalid JSON: ${describe(error)}`, { status: response.status, attempts, retryable: true })
    }

    const message = json.choices?.[0]?.message
    if (!message) {
      const error = typeof json.error === "string" ? json.error : json.error?.message
      throw new VcodexError(`vcodex returned no message${error ? `: ${error}` : ""}`, { status: response.status, attempts, retryable: true })
    }

    const text = (message.content ?? "").trim()
    let parsed: unknown = null
    if (request.jsonSchema) {
      try {
        parsed = parseJsonReply(text, request.jsonSchema)
      } catch (error) {
        // How the reply ended tells a cut-off reply (length) from a model that answered nothing.
        const ended = json.choices?.[0]?.finish_reason
        const tokens = usageOf(json, this.config).completionTokens
        const detail = ended || tokens ? ` (finish_reason ${ended ?? "none"}, ${tokens} output tokens)` : ""
        throw new VcodexError(`${describe(error)}${detail}`, { status: response.status, attempts, retryable: true, cause: error })
      }
    } else if (!text) {
      throw new VcodexError("vcodex sent an empty reply", { status: response.status, attempts, retryable: true })
    }

    const reported = json.model?.trim()
    return {
      text,
      json: parsed,
      model: reported ? (reported.startsWith("vcodex/") ? reported : `vcodex/${reported}`) : model,
      fallback,
      attempts,
      usage: usageOf(json, this.config),
    }
  }
}

let shared: VcodexClient | null = null

/** The process-wide client from `process.env` (or a client built from `config`). */
export function vcodexClient(config?: LlmConfig): VcodexClient {
  if (config) return new VcodexClient(config)
  if (!shared) shared = new VcodexClient()
  return shared
}

/** One chat-completions call with retry, fallback and accounting. */
export function complete(request: CompleteRequest, config?: LlmConfig): Promise<Completion> {
  return vcodexClient(config).complete(request)
}

/** A call that must return JSON matching `jsonSchema`. */
export function completeJson<T = unknown>(request: CompleteRequest & { jsonSchema: JsonSchemaFormat }, config?: LlmConfig): Promise<Completion & { json: T }> {
  return vcodexClient(config).complete(request) as Promise<Completion & { json: T }>
}