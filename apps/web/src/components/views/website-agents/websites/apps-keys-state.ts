// What the signed Apps & keys screen may honestly show. The connected-apps
// surface has no signed read yet, so live mode never claims a count. Tokens and
// the MCP endpoint exist only with a selected website agent scope: before it
// resolves the screen says loading, and without it the screen says unavailable
// instead of loading forever or claiming the endpoint works.

export type TokensState = "loading" | "ready" | "unavailable" | "error"
export type EndpointState = "loading" | "ready" | "unavailable"

export type SignedAppsKeysState = {
  tokens: TokensState
  endpoint: EndpointState
}

/**
 * Read the value recorded for one signed workspace/agent scope. A read error,
 * action status or one-time token result from another scope is never shown
 * under the selected one, and a late completion stays with the scope that
 * started it.
 */
export function scopedValue<T>(entries: Record<string, T>, scopeKey: string): T | null {
  return Object.hasOwn(entries, scopeKey) ? entries[scopeKey]! : null
}

/** Drop one scope's entry, leaving every other scope's entry in place. */
export function withoutScope<T>(entries: Record<string, T>, scopeKey: string): Record<string, T> {
  if (!Object.hasOwn(entries, scopeKey)) return entries
  const next = { ...entries }
  delete next[scopeKey]
  return next
}

/**
 * Advance one signed scope's write generation. A token read captures the
 * generation it started under; bumping it makes every read issued before the
 * write stale, so an older refresh cannot overwrite a newer action result.
 */
export function advanceWriteEpoch(epochs: Record<string, number>, scopeKey: string): Record<string, number> {
  return { ...epochs, [scopeKey]: (epochs[scopeKey] ?? 0) + 1 }
}

/** A read applies only while no write for its scope started or settled since. */
export function readIsCurrent(epochs: Record<string, number>, scopeKey: string, startedAt: number): boolean {
  return (epochs[scopeKey] ?? 0) === startedAt
}

export function signedAppsKeysState(input: {
  /** The signed website-agent read has not resolved yet. */
  agentLoading: boolean
  /** A scoped agent exists, so the token lane and MCP endpoint are usable. */
  hasScope: boolean
  /** The scoped token list has resolved (even to an empty list). */
  tokensLoaded: boolean
  /** The scoped token read failed. */
  tokenError?: string
}): SignedAppsKeysState {
  if (input.hasScope) {
    return {
      tokens: input.tokenError ? "error" : input.tokensLoaded ? "ready" : "loading",
      endpoint: "ready",
    }
  }
  return {
    tokens: input.agentLoading ? "loading" : "unavailable",
    endpoint: input.agentLoading ? "loading" : "unavailable",
  }
}