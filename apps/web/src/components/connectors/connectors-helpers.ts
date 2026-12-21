import * as React from "react"
import {
  CONNECTOR_DIRECTORY,
  getConnectorStoreSnapshot,
  subscribeConnectorStore,
  type ConnectorAdapter,
  type ConnectorDirectoryItem,
  type ConnectorHealth,
  type ConnectorStoreSnapshot,
  type DiscoveredTool,
} from "../../lib/connectors"

export const DIRECTORY_PAGE_SIZE = 6

export function useOrgConnectors(orgSlug: string): ConnectorStoreSnapshot {
  return React.useSyncExternalStore(
    React.useCallback(
      (listener) => subscribeConnectorStore(orgSlug, listener),
      [orgSlug],
    ),
    () => getConnectorStoreSnapshot(orgSlug),
    () => getConnectorStoreSnapshot(orgSlug),
  )
}

export function adapterLabel(adapter: ConnectorAdapter): string {
  switch (adapter) {
    case "composio_oauth":
      return "Composio OAuth"
    case "bot_token":
      return "Bot Token"
    case "smtp":
      return "SMTP"
    case "zalo_oa":
      return "Zalo OA"
    case "custom_mcp":
      return "Custom MCP"
  }
}

export function healthMeta(status: ConnectorHealth): { label: string; dot: string; badge: string } {
  switch (status) {
    case "connected":
      return {
        label: "Connected",
        dot: "bg-emerald-500",
        badge: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
      }
    case "expiring_soon":
      return {
        label: "Expiring soon",
        dot: "bg-amber-500",
        badge: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
      }
    case "token_expired":
      return {
        label: "Token expired",
        dot: "bg-destructive",
        badge: "bg-danger-soft text-destructive",
      }
    case "error":
      return {
        label: "Error",
        dot: "bg-destructive",
        badge: "bg-danger-soft text-destructive",
      }
  }
}

export type DirectorySortKey = "name_asc" | "category" | "actions_desc"

export function filterAndSortDirectory(
  items: readonly ConnectorDirectoryItem[],
  opts: { category: string; query: string; sortBy: DirectorySortKey },
): ConnectorDirectoryItem[] {
  const q = opts.query.trim().toLowerCase()
  const filtered = items.filter((item) => {
    if (opts.category !== "all" && item.category !== opts.category) return false
    if (q) {
      const hay = `${item.name} ${item.category} ${item.description} ${item.capabilities.join(" ")}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })

  const sorted = [...filtered]
  sorted.sort((a, b) => {
    if (opts.sortBy === "category") {
      const cmp = a.category.localeCompare(b.category)
      return cmp !== 0 ? cmp : a.name.localeCompare(b.name)
    }
    if (opts.sortBy === "actions_desc") {
      return b.actionsCount - a.actionsCount
    }
    return a.name.localeCompare(b.name)
  })
  return sorted
}

export const DIRECTORY_CATEGORIES = [
  "all",
  ...Array.from(new Set(CONNECTOR_DIRECTORY.map((item) => item.category))).sort(),
] as const

export function discoverMcpToolsPreview(serverName: string, endpointUrl: string): DiscoveredTool[] {
  const slug =
    serverName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") || "mcp"
  const host = (() => {
    try {
      return new URL(endpointUrl).hostname
    } catch {
      return "server"
    }
  })()

  return [
    {
      name: `${slug}.search`,
      risk: "read",
      description: `Query indexed records from ${host}.`,
    },
    {
      name: `${slug}.create_draft`,
      risk: "write",
      description: `Create or update draft items on ${host}.`,
    },
    {
      name: `${slug}.publish`,
      risk: "publish",
      description: `Trigger external publish action on ${host} (requires GO approval).`,
    },
  ]
}

/* ── Company AI Providers (BYOK) Registry Store (SSR-safe, strictly masks API keys) ── */

export type ByokProviderVendor =
  | "managed"
  | "muse"
  | "anthropic"
  | "openai"
  | "google"
  | "xai"
  | "mistral"
  | "openrouter"
  | "custom"

export type ModelRegistryEntry = {
  id: string
  vendor: ByokProviderVendor
  label: string
  modelRef: { kind: "model"; id: string; version: number }
  managed: boolean
  isDefault: boolean
  enabled: boolean
  /** Strictly masked indicator only (never stores raw API key). */
  keyStatus: string
  endpointHint?: string
  updatedAt: string
}

const BYOK_STORAGE_PREFIX = "rr:byok-models:v2:"
const byokCache = new Map<string, ModelRegistryEntry[]>()
const byokListeners = new Map<string, Set<() => void>>()

function createDefaultByokModels(): ModelRegistryEntry[] {
  return [
    {
      id: "model-workspace-default",
      vendor: "managed",
      label: "DeepSeek V4.1 Flash",
      modelRef: { kind: "model", id: "deepseek-v4.1-flash", version: 1 },
      managed: true,
      isDefault: true,
      enabled: true,
      keyStatus: "Managed by workspace",
      updatedAt: "2026-12-17T08:00:00.000Z",
    },
    {
      id: "byok-muse-25",
      vendor: "muse",
      label: "Muse 2.5 Creative",
      modelRef: { kind: "model", id: "muse/muse-2.5-creative", version: 1 },
      managed: false,
      isDefault: false,
      enabled: true,
      keyStatus: "Key saved (masked)",
      updatedAt: "2026-12-19T09:15:00.000Z",
    },
    {
      id: "byok-claude-sonnet-45",
      vendor: "anthropic",
      label: "Claude Sonnet 4.5",
      modelRef: { kind: "model", id: "anthropic/claude-sonnet-4-5", version: 1 },
      managed: false,
      isDefault: false,
      enabled: true,
      keyStatus: "Key saved (masked)",
      updatedAt: "2026-12-19T09:20:00.000Z",
    },
    {
      id: "byok-claude-opus-45",
      vendor: "anthropic",
      label: "Claude Opus 4.5",
      modelRef: { kind: "model", id: "anthropic/claude-opus-4-5", version: 1 },
      managed: false,
      isDefault: false,
      enabled: true,
      keyStatus: "Key saved (masked)",
      updatedAt: "2026-12-19T09:22:00.000Z",
    },
    {
      id: "byok-openai-gpt5",
      vendor: "openai",
      label: "GPT-5",
      modelRef: { kind: "model", id: "openai/gpt-5", version: 1 },
      managed: false,
      isDefault: false,
      enabled: true,
      keyStatus: "Key saved (masked)",
      updatedAt: "2026-12-19T09:30:00.000Z",
    },
    {
      id: "byok-gemini-25-pro",
      vendor: "google",
      label: "Gemini 2.5 Pro",
      modelRef: { kind: "model", id: "google/gemini-2.5-pro", version: 1 },
      managed: false,
      isDefault: false,
      enabled: true,
      keyStatus: "Key saved (masked)",
      updatedAt: "2026-12-19T09:35:00.000Z",
    },
    {
      id: "byok-xai-grok3",
      vendor: "xai",
      label: "Grok 3",
      modelRef: { kind: "model", id: "xai/grok-3", version: 1 },
      managed: false,
      isDefault: false,
      enabled: true,
      keyStatus: "Key saved (masked)",
      updatedAt: "2026-12-19T09:40:00.000Z",
    },
    {
      id: "byok-openrouter-auto",
      vendor: "openrouter",
      label: "OpenRouter Auto",
      modelRef: { kind: "model", id: "openrouter/auto", version: 1 },
      managed: false,
      isDefault: false,
      enabled: true,
      keyStatus: "Key saved (masked)",
      updatedAt: "2026-12-19T09:45:00.000Z",
    },
  ]
}

export function getByokModels(orgSlug: string): ModelRegistryEntry[] {
  const cached = byokCache.get(orgSlug)
  if (cached) return cached
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(`${BYOK_STORAGE_PREFIX}${orgSlug}`)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed) && parsed.length > 0) {
          byokCache.set(orgSlug, parsed as ModelRegistryEntry[])
          return parsed as ModelRegistryEntry[]
        }
      }
    } catch {
      /* ignore storage errors */
    }
  }
  const initial = createDefaultByokModels()
  byokCache.set(orgSlug, initial)
  return initial
}

function commitByokModels(orgSlug: string, next: ModelRegistryEntry[]): void {
  byokCache.set(orgSlug, next)
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(`${BYOK_STORAGE_PREFIX}${orgSlug}`, JSON.stringify(next))
    } catch {
      /* ignore */
    }
  }
  const subs = byokListeners.get(orgSlug)
  if (subs) {
    for (const listener of subs) listener()
  }
}

export function subscribeByokModels(orgSlug: string, listener: () => void): () => void {
  let subs = byokListeners.get(orgSlug)
  if (!subs) {
    subs = new Set()
    byokListeners.set(orgSlug, subs)
  }
  subs.add(listener)
  return () => {
    subs?.delete(listener)
  }
}

export function useByokModels(orgSlug: string): ModelRegistryEntry[] {
  return React.useSyncExternalStore(
    React.useCallback(
      (listener) => subscribeByokModels(orgSlug, listener),
      [orgSlug],
    ),
    () => getByokModels(orgSlug),
    () => getByokModels(orgSlug),
  )
}

export function addByokModelProvider(
  orgSlug: string,
  input: {
    vendor: Exclude<ByokProviderVendor, "managed">
    label: string
    modelId: string
    apiKey: string
    endpointHint?: string
  },
): ModelRegistryEntry {
  const cleanLabel = input.label.trim()
  const cleanModelId = input.modelId.trim()
  const cleanKey = input.apiKey.trim()
  if (!cleanLabel) throw new Error("Provider display name is required.")
  if (!cleanModelId) throw new Error("Model ID is required.")
  if (cleanKey.length < 6) throw new Error("Enter a valid API key.")

  const current = getByokModels(orgSlug)
  // Never store the raw API key — only a non-reversible masked indicator.
  const entry: ModelRegistryEntry = {
    id: `byok-${input.vendor}-${Date.now().toString(36)}`,
    vendor: input.vendor,
    label: cleanLabel,
    modelRef: { kind: "model", id: cleanModelId, version: 1 },
    managed: false,
    isDefault: false,
    enabled: true,
    keyStatus: "Key saved (masked)",
    endpointHint: input.endpointHint?.trim() || undefined,
    updatedAt: new Date().toISOString(),
  }
  commitByokModels(orgSlug, [...current, entry])
  return entry
}

export function toggleByokModelEnabled(orgSlug: string, entryId: string): void {
  const current = getByokModels(orgSlug)
  const next = current.map((entry) =>
    entry.id === entryId && !entry.managed ? { ...entry, enabled: !entry.enabled } : entry,
  )
  commitByokModels(orgSlug, next)
}

export function resetByokModels(orgSlug: string): void {
  byokCache.delete(orgSlug)
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(`${BYOK_STORAGE_PREFIX}${orgSlug}`)
    } catch {
      /* ignore */
    }
  }
  const subs = byokListeners.get(orgSlug)
  if (subs) {
    for (const listener of subs) listener()
  }
}
