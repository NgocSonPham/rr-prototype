import * as React from "react"
import type { PinScreenContext, PinScreenContextInput, PinWidgetHandoff, PinWidgetHandoffInput } from "./types"

const MAX_SUMMARY_CHARS = 1200
const MAX_HIGHLIGHTS = 6
const MAX_CHIP_LABEL = 48

const SECRET_PATTERNS: readonly RegExp[] = [
  /\bBearer\s+[A-Za-z0-9._~+/=-]{6,}/gi,
  /\b(?:sk|pk|rk)(?:-proj-|-live-|-test-)?[A-Za-z0-9_-]{8,}\b/g,
  /\b(?:sk|pk)_(?:live|test)_[A-Za-z0-9]{8,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{10,}\b/g,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g,
  /\b(?:api[_-]?key|apikey|access[_-]?token|refresh[_-]?token|token|secret|password)\s*[=:]\s*["']?[^\s"'&,;]+["']?/gi,
]

export function sanitizeScreenContextText(raw: string): string {
  if (typeof raw !== "string") return ""
  let clean = raw
  for (const pattern of SECRET_PATTERNS) {
    clean = clean.replace(pattern, "[redacted]")
  }
  clean = clean.trim()
  if (clean.length <= MAX_SUMMARY_CHARS) return clean
  return `${clean.slice(0, MAX_SUMMARY_CHARS - 1).trimEnd()}…`
}

function sanitizeLimited(raw: string | undefined, maxLength: number): string | undefined {
  if (typeof raw !== "string") return undefined
  const clean = sanitizeScreenContextText(raw)
  if (!clean) return undefined
  if (clean.length <= maxLength) return clean
  return `${clean.slice(0, maxLength - 1).trimEnd()}…`
}

let currentScreenContext: PinScreenContext | null = null
const screenListeners = new Set<() => void>()

function notifyScreenListeners(): void {
  for (const listener of [...screenListeners]) {
    try {
      listener()
    } catch {
      // One broken subscriber must not block others.
    }
  }
}

export function publishPinScreenContext(context: PinScreenContextInput): PinScreenContext {
  const section = sanitizeLimited(context.section, 120) ?? "Unknown screen"
  const route = sanitizeLimited(context.route, 300)
  const tab = sanitizeLimited(context.tab, 120)
  const entityId = sanitizeLimited(context.entityId, 120)
  const entityTitle = sanitizeLimited(context.entityTitle, 200)
  const summary = sanitizeLimited(context.summary, MAX_SUMMARY_CHARS)
  const highlights = (context.highlights ?? [])
    .map((highlight) => sanitizeLimited(highlight, 200))
    .filter((highlight): highlight is string => Boolean(highlight))
    .slice(0, MAX_HIGHLIGHTS)

  currentScreenContext = {
    section,
    ...(route ? { route } : {}),
    ...(tab ? { tab } : {}),
    ...(entityId ? { entityId } : {}),
    ...(entityTitle ? { entityTitle } : {}),
    ...(summary ? { summary } : {}),
    ...(highlights.length > 0 ? { highlights } : {}),
    updatedAt: new Date().toISOString(),
  }
  notifyScreenListeners()
  return currentScreenContext
}

export function clearPinScreenContext(section?: string): void {
  if (!currentScreenContext) return
  if (section !== undefined && currentScreenContext.section !== sanitizeLimited(section, 120)) return
  currentScreenContext = null
  notifyScreenListeners()
}

export function getPinScreenContext(): PinScreenContext | null {
  return currentScreenContext
}

/** Stable null snapshot for SSR / hydration. */
export function getServerPinScreenContext(): PinScreenContext | null {
  return null
}

export function subscribePinScreenContext(listener: () => void): () => void {
  screenListeners.add(listener)
  return () => {
    screenListeners.delete(listener)
  }
}

export function usePinScreenContext(): PinScreenContext | null {
  return React.useSyncExternalStore(
    subscribePinScreenContext,
    getPinScreenContext,
    getServerPinScreenContext,
  )
}

export function formatScreenContextForPrompt(ctx: PinScreenContext | null): string | null {
  if (!ctx) return null
  const lines = ["[Active screen context]", `Section: ${sanitizeScreenContextText(ctx.section)}`]
  const route = ctx.route ? sanitizeLimited(ctx.route, 300) : undefined
  const tab = ctx.tab ? sanitizeLimited(ctx.tab, 120) : undefined
  const entityId = ctx.entityId ? sanitizeLimited(ctx.entityId, 120) : undefined
  const entityTitle = ctx.entityTitle ? sanitizeLimited(ctx.entityTitle, 200) : undefined
  const summary = ctx.summary ? sanitizeLimited(ctx.summary, MAX_SUMMARY_CHARS) : undefined

  if (route) lines.push(`Route: ${route}`)
  if (tab) lines.push(`Tab: ${tab}`)
  if (entityId || entityTitle) {
    const entity = [entityId, entityTitle].filter(Boolean).join(" · ")
    lines.push(`Entity: ${entity}`)
  }
  if (summary) lines.push(`Summary: ${summary}`)
  const highlights = (ctx.highlights ?? [])
    .map((highlight) => sanitizeLimited(highlight, 200))
    .filter((highlight): highlight is string => Boolean(highlight))
    .slice(0, MAX_HIGHLIGHTS)
  if (highlights.length > 0) {
    lines.push("Highlights:")
    for (const highlight of highlights) lines.push(`- ${highlight}`)
  }
  lines.push("Use this screen context only when relevant; do not invent hidden screen data.")
  return lines.join("\n")
}

function truncateLabel(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value
  const cut = value
    .slice(0, maxLength - 1)
    .trimEnd()
    .replace(/[\s·\-–,;:]+$/g, "")
  return `${cut}…`
}

export function getScreenContextChipLabel(ctx: PinScreenContext | null): string {
  const section = sanitizeScreenContextText(ctx?.section ?? "") || "Overview"
  const detail = sanitizeScreenContextText(ctx?.entityTitle || ctx?.tab || "")
  return truncateLabel(`Viewing ${section}${detail && detail !== section ? " · " + detail : ""}`, MAX_CHIP_LABEL)
}

/* -------------------------------------------------------------------------- */
/* Widget -> Chat handoff                                                     */
/* -------------------------------------------------------------------------- */

let pendingHandoff: PinWidgetHandoff | null = null
const handoffListeners = new Set<() => void>()

function notifyHandoffListeners(): void {
  for (const listener of [...handoffListeners]) {
    try {
      listener()
    } catch {
      // Ignore subscriber errors.
    }
  }
}

export function setPendingPinHandoff(input: PinWidgetHandoffInput): PinWidgetHandoff {
  pendingHandoff = {
    threadId: input.threadId ?? null,
    artifactId: input.artifactId ?? null,
    ...(input.draftPrompt ? { draftPrompt: input.draftPrompt.trim() } : {}),
    ...(input.contextLabel ? { contextLabel: input.contextLabel.trim() } : {}),
    requestedAt: input.requestedAt ?? Date.now(),
  }
  notifyHandoffListeners()
  return pendingHandoff
}

export function getPendingPinHandoff(): PinWidgetHandoff | null {
  return pendingHandoff
}

export function consumePendingPinHandoff(): PinWidgetHandoff | null {
  const handoff = pendingHandoff
  if (!handoff) return null
  pendingHandoff = null
  notifyHandoffListeners()
  return handoff
}

export function subscribePinHandoff(listener: () => void): () => void {
  handoffListeners.add(listener)
  return () => {
    handoffListeners.delete(listener)
  }
}
