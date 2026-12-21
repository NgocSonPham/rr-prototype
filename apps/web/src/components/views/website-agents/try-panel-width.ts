// Pure bounds and browser storage for the desktop Try panel. Kept separate so
// the width rules are unit-tested without the React panel or its QA imports.

export const TRY_PANEL = { default: 372, min: 320, max: 560, step: 16 } as const
export const TRY_WIDTH_KEY = "rr:website-agent:try-width"
/** The page beside the panel needs at least this much room to stay usable. */
export const TRY_CONTENT_MIN = 480
/** Width of the drag separator between the page and the panel (`w-2`). */
export const TRY_SEPARATOR_WIDTH = 8

/**
 * Keep the panel useful without squeezing the page it sits beside.
 *
 * `available` is the measured width of the portal content that holds the page,
 * separator and panel — never the full viewport, which also contains the
 * sidebar and rail. At the desktop breakpoint the sidebar and rail are open, so
 * this is what actually bounds the panel.
 */
export function clampTryWidth(value: number, available = 1280): number {
  const usable = Number.isFinite(available) ? available - TRY_CONTENT_MIN - TRY_SEPARATOR_WIDTH : 800
  const max = Math.max(TRY_PANEL.min, Math.min(TRY_PANEL.max, usable))
  const width = Number.isFinite(value) ? value : TRY_PANEL.default
  return Math.round(Math.min(max, Math.max(TRY_PANEL.min, width)))
}

/** A stored width is a convenience only: unreadable or tampered values fall back. */
export function readTryWidth(): number {
  if (typeof window === "undefined") return TRY_PANEL.default
  try {
    const stored = Number(window.localStorage.getItem(TRY_WIDTH_KEY))
    return Number.isFinite(stored) && stored > 0 ? Math.round(stored) : TRY_PANEL.default
  } catch {
    return TRY_PANEL.default
  }
}

/**
 * One private session per signed-in person, project, agent and widget.
 *
 * There is no key until both the scope and the signed-in user resolve: an
 * anonymous key would let lookup and cached state live under an identity that
 * is never confirmed.
 */
export function trySessionKey(scope?: { workspaceId: string; agentId: string; widgetId: string }, userId?: string) {
  if (!scope || !userId) return ""
  return `${userId}:${scope.workspaceId}:${scope.agentId}:${scope.widgetId}`
}

export function writeTryWidth(width: number): void {
  if (typeof window === "undefined") return
  try {
    const value = Number.isFinite(width) ? Math.round(width) : TRY_PANEL.default
    window.localStorage.setItem(TRY_WIDTH_KEY, String(value))
  } catch {
    // Storage can be blocked; the panel still works for this page view.
  }
}