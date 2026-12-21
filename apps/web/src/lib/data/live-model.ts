// The model the demo runs: the Smart Router (vcodex gateway) on
// `qwen/deepseek-v4.1-flash` (not `vcodex/auto`, Sonny 12/2026). Before 12/2026 it was OpenCode Go / DeepSeek
// V4.1 Flash (#119); old rows that still say opencode keep their own name.
//
// These are the live-mode (NEXT_PUBLIC_MOCK=0) values. The `agents` rows carry
// the same provider id and model id, so the screens read the truth from the
// database; mock mode keeps the prototype's multi-provider catalogue untouched.
//
// The worker sends `LLM_MODEL` (default `qwen/deepseek-v4.1-flash`) to the gateway.
// `LIVE_MODEL_ID` is that exact id: `provider/model`.

export const LIVE_PROVIDER_ID = "vcodex"
export const LIVE_PROVIDER_NAME = "vcodex"
/** `provider/model` as the gateway expects it; also stored in `agents.model`. */
export const LIVE_MODEL_ID = "qwen/deepseek-v4.1-flash"
/** The model's own name, as the UI shows it. */
export const LIVE_MODEL_NAME = "Smart Router"
/** The composer's one line: model, then provider. */
export const LIVE_MODEL_LABEL = `${LIVE_MODEL_NAME} · ${LIVE_PROVIDER_NAME}`

/** One entry of a provider picker: what mock mode's PROVIDERS entries look like. */
export type LiveProvider = { id: string; name: string; status: string; models: readonly string[] }

/**
 * Models an agent can be pinned to on the Agents page (vcodex gateway). Each
 * agent keeps one model for all its work; the default is first.
 */
export const LIVE_MODELS: readonly string[] = [
  LIVE_MODEL_ID,
  "qwen/qwen3.8-max",
  "qwen/qwen3.8-flash",
  "qwen/qwen4-max",
  "qwen/qwen3.7-max",
  "qwen/kimi-k3.1-pro",
  "qwen/glm-5.3",
  "openai/gpt-6-luna",
]

/** The live provider catalogue: one provider (the Smart Router), the models above. */
export const LIVE_PROVIDERS: LiveProvider[] = [
  { id: LIVE_PROVIDER_ID, name: LIVE_PROVIDER_NAME, status: "connected", models: [...LIVE_MODELS] },
]

const OPENCODE_ALIASES = new Set(["opencode", "opencode-go", "opencode go"])
const OPENCODE_NAME = "OpenCode Go"

/**
 * The provider the catalogue entry belongs to, from an `agents.provider` value.
 * Older local rows may still say "opencode-go" or "opencode go"; both are the
 * same provider. Unknown providers keep their lowercased id.
 */
export function normalizeProviderId(provider: string): string {
  const id = provider.trim().toLowerCase()
  return OPENCODE_ALIASES.has(id) ? "opencode" : id
}

/**
 * The name a provider id shows in live mode. Only the demo's provider is
 * renamed; anything else (an old row, a test fixture) keeps its own value.
 */
export function liveProviderName(provider: string): string {
  const id = provider.trim().toLowerCase()
  if (OPENCODE_ALIASES.has(id)) return OPENCODE_NAME
  return id === LIVE_PROVIDER_ID ? LIVE_PROVIDER_NAME : provider
}

/**
 * The AI providers a set of `agents` rows uses, for the Connections screen.
 * Live mode has one, but it groups by provider id so the screen keeps showing
 * the truth if a row was edited. No rows falls back to the live catalogue.
 */
export function providersFromAgents(rows: readonly { provider: string; model: string }[]): LiveProvider[] {
  const byId = new Map<string, string[]>()
  const names = new Map<string, string>()
  for (const row of rows) {
    if (!row.provider || !row.model) continue
    const id = normalizeProviderId(row.provider)
    names.set(id, liveProviderName(row.provider))
    const models = byId.get(id) ?? []
    if (!models.includes(row.model)) models.push(row.model)
    byId.set(id, models)
  }
  if (byId.size === 0) return LIVE_PROVIDERS
  // The gateway offers its whole list, not only the models the rows use today.
  const live = byId.get(LIVE_PROVIDER_ID)
  if (live) for (const model of LIVE_MODELS) if (!live.includes(model)) live.push(model)
  return [...byId.entries()].map(([id, models]) => ({ id, name: names.get(id) ?? id, status: "connected", models }))
}
