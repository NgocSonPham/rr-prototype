import * as React from "react"

export const TREND_SOURCE_KINDS = [
  "rss_feed",
  "keyword_query",
  "subreddit",
  "voice_watchlist",
  "connector_feed",
] as const
export type TrendSourceKind = (typeof TREND_SOURCE_KINDS)[number]

export const TREND_SOURCE_CATEGORIES = [
  "news",
  "tech_community",
  "facts_data",
  "memes_culture",
  "industry_voices",
  "competitor_watch",
  "custom",
] as const
export type TrendSourceCategory = (typeof TREND_SOURCE_CATEGORIES)[number]

export type TrendSourceItem = {
  id: string
  name: string
  kind: TrendSourceKind
  category: TrendSourceCategory
  target: string
  scope: "company" | "project"
  enabled: boolean
  brandSafetyMode: "strict" | "standard"
  weight: 1 | 2 | 3
  status: "active" | "paused" | "needs_connector"
  lastFetchedAt?: string
  lastSignalCount?: number
}

export type TrendSourcesState = {
  sources: TrendSourceItem[]
}

export type AddTrendSourceInput = {
  name: string
  kind: TrendSourceKind
  category: TrendSourceCategory
  target: string
  scope?: "company" | "project"
  enabled?: boolean
  brandSafetyMode?: "strict" | "standard"
  weight?: 1 | 2 | 3
}

export type UpdateTrendSourcePatch = Partial<
  Pick<
    TrendSourceItem,
    | "name"
    | "kind"
    | "category"
    | "target"
    | "scope"
    | "enabled"
    | "brandSafetyMode"
    | "weight"
    | "status"
    | "lastFetchedAt"
    | "lastSignalCount"
  >
>

export const TREND_SOURCES_STORAGE_PREFIX = "rr.trend_sources.v1."

export const TREND_SOURCE_CATEGORY_LABELS: Record<TrendSourceCategory, string> = {
  news: "News",
  tech_community: "Tech Community",
  facts_data: "Facts & Data",
  memes_culture: "Memes & Culture",
  industry_voices: "Industry Voices",
  competitor_watch: "Competitor Watch",
  custom: "Custom Feed",
}

export const TREND_SOURCE_KIND_LABELS: Record<TrendSourceKind, string> = {
  rss_feed: "Custom RSS / Substack / YouTube RSS",
  keyword_query: "Keyword / News & HN Query",
  subreddit: "Subreddit / Community",
  voice_watchlist: "Follow People / Voices",
  connector_feed: "Connector / MCP Feed",
}

export const DEFAULT_SEEDED_TREND_SOURCES: readonly TrendSourceItem[] = [
  {
    id: "ts-gnews-ai-work",
    name: "Google News · AI & Future of Work",
    kind: "keyword_query",
    category: "news",
    target: "AI workplace productivity leadership automation",
    scope: "company",
    enabled: true,
    brandSafetyMode: "strict",
    weight: 3,
    status: "active",
  },
  {
    id: "ts-hn-ai-agents",
    name: "Hacker News · AI Agents & Workflows",
    kind: "keyword_query",
    category: "tech_community",
    target: "AI agents workflow engineering",
    scope: "company",
    enabled: true,
    brandSafetyMode: "standard",
    weight: 2,
    status: "active",
  },
  {
    id: "ts-facts-ai-studies",
    name: "Workplace & AI Adoption Studies (Facts/Data)",
    kind: "keyword_query",
    category: "facts_data",
    target: "AI adoption workplace survey study benchmark 2026",
    scope: "project",
    enabled: true,
    brandSafetyMode: "strict",
    weight: 3,
    status: "active",
  },
  {
    id: "ts-reddit-memes-ai",
    name: "r/ChatGPT & r/ProgrammerHumor (Brand-Safe Memes)",
    kind: "subreddit",
    category: "memes_culture",
    target: "ChatGPT,ProgrammerHumor",
    scope: "project",
    enabled: true,
    brandSafetyMode: "strict",
    weight: 2,
    status: "active",
  },
  {
    id: "ts-voices-watchlist",
    name: "Industry Voices Watchlist",
    kind: "voice_watchlist",
    category: "industry_voices",
    target:
      "Ethan Mollick, Andrew Ng, Jensen Huang, Dario Amodei, Sam Altman, Naval Ravikant, Paul Graham, San Eng, Alvin Foo",
    scope: "company",
    enabled: true,
    brandSafetyMode: "strict",
    weight: 3,
    status: "active",
  },
  {
    id: "ts-conn-youtube-ai",
    name: "YouTube Channels Feed (Connector)",
    kind: "connector_feed",
    category: "industry_voices",
    target: "connector:youtube-channels",
    scope: "company",
    enabled: false,
    brandSafetyMode: "strict",
    weight: 2,
    status: "needs_connector",
  },
  {
    id: "ts-conn-linkedin-pulse",
    name: "LinkedIn & X Executive Radar (Connector / MCP)",
    kind: "connector_feed",
    category: "competitor_watch",
    target: "connector:linkedin-mcp",
    scope: "company",
    enabled: false,
    brandSafetyMode: "strict",
    weight: 2,
    status: "needs_connector",
  },
]

const memoryStorage = new Map<string, string>()
const cache = new Map<string, TrendSourcesState>()
const listeners = new Map<string, Set<() => void>>()
const knownKeys = new Set<string>()

const SERVER_SNAPSHOT: TrendSourcesState = {
  sources: DEFAULT_SEEDED_TREND_SOURCES.map((s) => ({ ...s })),
}

function storeKey(orgSlug: string, projectId?: string | null): string {
  const scopePart = projectId ? `${orgSlug}.${projectId}` : orgSlug
  return `${TREND_SOURCES_STORAGE_PREFIX}${scopePart}`
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function readRaw(key: string): string | null {
  if (typeof window !== "undefined") {
    try {
      const value = window.localStorage.getItem(key)
      if (value !== null) return value
    } catch {
      // Ignore storage access failures.
    }
  }
  return memoryStorage.get(key) ?? null
}

function writeRaw(key: string, value: string): void {
  memoryStorage.set(key, value)
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(key, value)
    } catch {
      // Ignore quota errors.
    }
  }
}

function removeRaw(key: string): void {
  memoryStorage.delete(key)
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(key)
    } catch {
      // Ignore.
    }
  }
}

function emit(key: string): void {
  const subs = listeners.get(key)
  if (!subs) return
  for (const fn of [...subs]) {
    try {
      fn()
    } catch {
      // One failing listener should not break others.
    }
  }
}

function hydrateState(orgSlug: string, projectId?: string | null): TrendSourcesState {
  const key = storeKey(orgSlug, projectId)
  knownKeys.add(key)
  const cached = cache.get(key)
  if (cached) return cached

  const raw = readRaw(key)
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as TrendSourcesState
      if (parsed && Array.isArray(parsed.sources)) {
        cache.set(key, parsed)
        return parsed
      }
    } catch {
      // Fall back to defaults.
    }
  }

  const seeded: TrendSourcesState = {
    sources: clone([...DEFAULT_SEEDED_TREND_SOURCES]),
  }
  cache.set(key, seeded)
  writeRaw(key, JSON.stringify(seeded))
  return seeded
}

function commitState(
  orgSlug: string,
  next: TrendSourcesState,
  projectId?: string | null,
): TrendSourcesState {
  const key = storeKey(orgSlug, projectId)
  knownKeys.add(key)
  cache.set(key, next)
  writeRaw(key, JSON.stringify(next))
  emit(key)
  return next
}

export function getTrendSourcesState(
  orgSlug: string,
  projectId?: string | null,
): TrendSourcesState {
  return hydrateState(orgSlug, projectId)
}

export function getServerTrendSourcesState(): TrendSourcesState {
  return SERVER_SNAPSHOT
}

export function subscribeTrendSources(
  orgSlug: string,
  listener: () => void,
  projectId?: string | null,
): () => void {
  const key = storeKey(orgSlug, projectId)
  knownKeys.add(key)
  let subs = listeners.get(key)
  if (!subs) {
    subs = new Set()
    listeners.set(key, subs)
  }
  subs.add(listener)
  return () => {
    const current = listeners.get(key)
    if (!current) return
    current.delete(listener)
    if (current.size === 0) listeners.delete(key)
  }
}

export function useTrendSourcesStore(
  orgSlug: string,
  projectId?: string | null,
): TrendSourcesState {
  return React.useSyncExternalStore(
    (listener) => subscribeTrendSources(orgSlug, listener, projectId),
    () => getTrendSourcesState(orgSlug, projectId),
    () => getServerTrendSourcesState(),
  )
}

export function addTrendSource(
  orgSlug: string,
  input: AddTrendSourceInput,
  projectId?: string | null,
): TrendSourceItem {
  const current = hydrateState(orgSlug, projectId)
  const name = input.name.trim().slice(0, 120) || "Custom Trend Source"
  const target = input.target.trim().slice(0, 500)
  const isConnector = input.kind === "connector_feed"
  const enabled = isConnector ? false : (input.enabled ?? true)
  const item: TrendSourceItem = {
    id: `ts-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    kind: input.kind,
    category: input.category,
    target,
    scope: input.scope ?? "company",
    enabled,
    brandSafetyMode: input.brandSafetyMode ?? "strict",
    weight: input.weight ?? 2,
    status: isConnector ? "needs_connector" : enabled ? "active" : "paused",
  }
  commitState(orgSlug, { sources: [item, ...current.sources] }, projectId)
  return item
}

export function toggleTrendSource(
  orgSlug: string,
  sourceId: string,
  projectId?: string | null,
): TrendSourceItem | null {
  const current = hydrateState(orgSlug, projectId)
  let updated: TrendSourceItem | null = null
  const nextSources = current.sources.map((src) => {
    if (src.id !== sourceId) return src
    if (src.status === "needs_connector") {
      updated = src
      return src
    }
    const enabled = !src.enabled
    updated = {
      ...src,
      enabled,
      status: enabled ? "active" : "paused",
    }
    return updated
  })
  if (updated) {
    commitState(orgSlug, { sources: nextSources }, projectId)
  }
  return updated
}

export function updateTrendSource(
  orgSlug: string,
  sourceId: string,
  patch: UpdateTrendSourcePatch,
  projectId?: string | null,
): TrendSourceItem | null {
  const current = hydrateState(orgSlug, projectId)
  let updated: TrendSourceItem | null = null
  const nextSources = current.sources.map((src) => {
    if (src.id !== sourceId) return src
    const enabled = patch.enabled !== undefined ? patch.enabled : src.enabled
    const status =
      patch.status ??
      (src.kind === "connector_feed" && patch.kind !== "rss_feed"
        ? src.status
        : enabled
          ? "active"
          : "paused")
    updated = {
      ...src,
      ...patch,
      name: patch.name !== undefined ? patch.name.trim().slice(0, 120) || src.name : src.name,
      target: patch.target !== undefined ? patch.target.trim().slice(0, 500) : src.target,
      enabled,
      status,
    }
    return updated
  })
  if (updated) {
    commitState(orgSlug, { sources: nextSources }, projectId)
  }
  return updated
}

export function removeTrendSource(
  orgSlug: string,
  sourceId: string,
  projectId?: string | null,
): boolean {
  const current = hydrateState(orgSlug, projectId)
  const nextSources = current.sources.filter((src) => src.id !== sourceId)
  if (nextSources.length === current.sources.length) return false
  commitState(orgSlug, { sources: nextSources }, projectId)
  return true
}

export function recordTrendSourceFetchResults(
  orgSlug: string,
  stats: Record<string, { fetched: number; ok: boolean }>,
  projectId?: string | null,
): void {
  const current = hydrateState(orgSlug, projectId)
  const nowIso = new Date().toISOString()
  let changed = false
  const nextSources = current.sources.map((src) => {
    const stat = stats[src.id]
    if (!stat) return src
    changed = true
    return {
      ...src,
      lastFetchedAt: nowIso,
      lastSignalCount: stat.fetched,
    }
  })
  if (changed) {
    commitState(orgSlug, { sources: nextSources }, projectId)
  }
}

export function resetTrendSourcesStore(orgSlug?: string, projectId?: string | null): void {
  const keys = orgSlug
    ? [storeKey(orgSlug, projectId)]
    : [...knownKeys]
  for (const key of keys) {
    cache.delete(key)
    removeRaw(key)
    knownKeys.delete(key)
    emit(key)
  }
}
