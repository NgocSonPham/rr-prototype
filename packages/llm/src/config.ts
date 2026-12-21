// Configuration for the web app's calls to the vcodex smart router. Everything
// comes from the environment so the worker and Next.js share the same gateway:
// VCODEX_API_KEY (server only, never NEXT_PUBLIC_), VCODEX_BASE_URL,
// VCODEX_MODEL, and the optional tuning below.

export const VCODEX_BASE_URL = "https://api.vcodex.ai/v1"
/** Sonny 12/2026: DeepSeek V4.1 Flash through vcodex, not `vcodex/auto`. */
export const VCODEX_MODEL = "qwen/deepseek-v4.1-flash"
/** Used after the primary model fails its retry (worker: same model, different harness). */
export const VCODEX_FALLBACK_MODEL = "qwen/deepseek-v4.1-flash"

export type LlmEnvironment = Record<string, string | undefined>

export type LlmConfig = {
  apiKey: string
  baseUrl: string
  model: string
  fallbackModel: string
  /** Abort a call after this many milliseconds. */
  timeoutMs: number
  /** `max_tokens` sent with every call. */
  maxTokens: number
  /** Retries on the primary model before the fallback; the product wants exactly one. */
  retries: number
  /** USD per million prompt tokens; `null` when the gateway's rate is not configured. */
  inputUsdPerMTok: number | null
  /** USD per million completion tokens; `null` when the gateway's rate is not configured. */
  outputUsdPerMTok: number | null
  /** Injected in tests. */
  fetch?: typeof fetch
  /** Injected in tests; real calls wait between attempts. */
  sleep?: (ms: number) => Promise<void>
  /** Injected in tests. */
  log?: (line: string) => void
}

function text(value: string | undefined): string | undefined {
  const trimmed = value?.trim()
  return trimmed ? trimmed : undefined
}

function number(value: string | undefined, fallback: number): number {
  const parsed = Number(text(value))
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

function count(value: string | undefined, fallback: number): number {
  const parsed = Number(text(value))
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback
}

function rate(value: string | undefined): number | null {
  const parsed = Number(text(value))
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null
}

/** Build the config from an environment (defaults to `process.env`). The key is required by the client, not here. */
export function loadConfig(env: LlmEnvironment = process.env): LlmConfig {
  return {
    apiKey: text(env.VCODEX_API_KEY) ?? "",
    baseUrl: (text(env.VCODEX_BASE_URL) ?? VCODEX_BASE_URL).replace(/\/+$/, ""),
    model: text(env.VCODEX_MODEL) ?? VCODEX_MODEL,
    fallbackModel: text(env.VCODEX_FALLBACK_MODEL) ?? VCODEX_FALLBACK_MODEL,
    timeoutMs: number(env.VCODEX_TIMEOUT_MS, 60_000),
    maxTokens: number(env.VCODEX_MAX_TOKENS, 8_192),
    retries: count(env.VCODEX_RETRIES, 1),
    inputUsdPerMTok: rate(env.VCODEX_INPUT_USD_PER_MTOK),
    outputUsdPerMTok: rate(env.VCODEX_OUTPUT_USD_PER_MTOK),
    log: (line) => console.log(`[llm] ${line}`),
  }
}