// Write budget for MCP tokens: 60 syncs per minute per token. The count comes
// from mcp_calls, so every instance of the web app sees the same window (the
// database is the shared clock). Reads are not limited.

export const WRITE_WINDOW_MS = 60_000
export const MAX_WRITES_PER_MINUTE = 60

/** The start of the window ending `now`. */
export function writeWindowStart(now: Date): Date {
  return new Date(now.getTime() - WRITE_WINDOW_MS)
}

/** True when this write would exceed the token's per-minute budget. */
export function overWriteLimit(recentWrites: number): boolean {
  return recentWrites >= MAX_WRITES_PER_MINUTE
}

/**
 * Cap a tool input before it goes into mcp_calls.request. Long persona/body
 * text is cut so the audit log stays useful without storing whole documents.
 */
export function capForLog(value: unknown, maxString = 2_000, maxArray = 20): unknown {
  if (typeof value === "string") {
    return value.length > maxString ? `${value.slice(0, maxString)}…[truncated]` : value
  }
  if (Array.isArray(value)) {
    return value.slice(0, maxArray).map((entry) => capForLog(entry, maxString, maxArray))
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(value)) out[key] = capForLog(entry, maxString, maxArray)
    return out
  }
  return value
}