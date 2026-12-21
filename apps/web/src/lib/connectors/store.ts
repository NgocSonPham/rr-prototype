import * as React from "react"
import { getOrgSignalBus } from "../realtime-bus/signal-bus"
import type { SystemSignalEvent } from "../realtime-bus/types"
import {
  CONNECTOR_DIRECTORY,
  findConnectorDirectoryItem,
  type ConnectorHealth,
  type ConnectorPickerItem,
  type ConnectorRecord,
  type ConnectorScope,
  type ConnectorStoreSnapshot,
  type ConnectorUsageRef,
  type DisconnectConnectorResult,
  type DiscoveredTool,
  type McpAuthKind,
  type McpServerRecord,
  type RegisterMcpServerInput,
  type ToolAccessPolicy,
} from "./types"

export const CONNECTOR_STORAGE_PREFIX = "rr:connectors:v1:"
export const DEFAULT_PERSONAL_OWNER_ID = "current-user"

const AUTH_KINDS: readonly McpAuthKind[] = ["oauth", "api_key", "bearer", "none"]
const TOOL_RISKS = ["read", "write", "publish"] as const

const EMPTY_CONNECTOR_SNAPSHOT: ConnectorStoreSnapshot = {
  company: [],
  personal: [],
  customMcp: [],
}

export class ConnectorValidationError extends Error {
  constructor(
    readonly code: "invalid_url" | "invalid_name" | "invalid_auth_kind" | "invalid_tool",
    message: string,
  ) {
    super(message)
    this.name = "ConnectorValidationError"
  }
}

const memoryStorage = new Map<string, string>()
const cache = new Map<string, ConnectorStoreSnapshot>()
const listeners = new Map<string, Set<() => void>>()
const knownOrgs = new Set<string>()

function storageKey(orgSlug: string): string {
  return `${CONNECTOR_STORAGE_PREFIX}${orgSlug}`
}

function readStorage(key: string): string | null {
  if (typeof window !== "undefined") {
    try {
      const value = window.localStorage.getItem(key)
      if (value !== null) return value
    } catch {
      // localStorage may be blocked; fall through to memory.
    }
  }
  return memoryStorage.get(key) ?? null
}

function writeStorage(key: string, value: string): void {
  memoryStorage.set(key, value)
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(key, value)
    } catch {
      // Ignore quota/privacy errors; memory keeps the store functional.
    }
  }
}

function removeStorage(key: string): void {
  memoryStorage.delete(key)
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(key)
    } catch {
      // Ignore.
    }
  }
}

function toIso(value: Date | number | string = new Date()): string {
  if (value instanceof Date) return value.toISOString()
  if (typeof value === "number") return new Date(value).toISOString()
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : new Date().toISOString()
}

function normalizeStoredState(raw: unknown): ConnectorStoreSnapshot | null {
  if (!raw || typeof raw !== "object") return null
  const rec = raw as Record<string, unknown>
  if (!Array.isArray(rec.company) || !Array.isArray(rec.personal) || !Array.isArray(rec.customMcp)) {
    return null
  }
  return {
    company: rec.company as ConnectorRecord[],
    personal: rec.personal as ConnectorRecord[],
    customMcp: rec.customMcp as McpServerRecord[],
  }
}

export function createDefaultConnectorState(): ConnectorStoreSnapshot {
  return {
    company: [
      {
        id: "conn-facebook-page",
        scope: "company",
        providerId: "facebook_page",
        code: "FB",
        name: "Facebook Page",
        category: "Social",
        adapter: "composio_oauth",
        accountLabel: "WorkOptional Page",
        status: "token_expired",
        statusReason: "Page access token expired. Reconnect to resume publishing.",
        capabilities: ["publish_post", "read_comments", "send_messenger", "read_insights"],
        actionsCount: 4,
        usedBy: [
          { kind: "agent_channel", id: "coco", label: "Coco · Facebook comments" },
          { kind: "notification", id: "rule-connectors", label: "Notification Rules · Connector health" },
        ],
        updatedAt: "2026-12-17T08:30:00.000Z",
      },
      {
        id: "conn-slack",
        scope: "company",
        providerId: "slack",
        code: "SL",
        name: "Slack",
        category: "Messaging",
        adapter: "composio_oauth",
        accountLabel: "#launch-ops",
        status: "connected",
        capabilities: ["send_message", "read_channels"],
        actionsCount: 3,
        usedBy: [
          { kind: "workflow", id: "wf-launch-approval", label: "Workflow · Launch approval" },
          { kind: "notification", id: "rule-approvals", label: "Notification Rules · Approval alerts" },
        ],
        updatedAt: "2026-12-16T15:10:00.000Z",
      },
    ],
    personal: [],
    customMcp: [],
  }
}

function normalizeState(state: ConnectorStoreSnapshot): ConnectorStoreSnapshot {
  return {
    company: state.company.map((item) => ({ ...item, capabilities: [...item.capabilities], usedBy: [...item.usedBy] })),
    personal: state.personal.map((item) => ({
      ...item,
      capabilities: [...item.capabilities],
      usedBy: [...item.usedBy],
    })),
    customMcp: state.customMcp.map((server) => ({
      ...server,
      discoveredTools: server.discoveredTools.map((tool) => ({ ...tool })),
    })),
  }
}

export function getConnectorStoreSnapshot(orgSlug: string): ConnectorStoreSnapshot {
  knownOrgs.add(orgSlug)
  const cached = cache.get(orgSlug)
  if (cached) return cached

  const raw = readStorage(storageKey(orgSlug))
  let loaded: ConnectorStoreSnapshot | null = null
  if (raw) {
    try {
      loaded = normalizeStoredState(JSON.parse(raw) as unknown)
    } catch {
      loaded = null
    }
  }
  const state = loaded ? normalizeState(loaded) : createDefaultConnectorState()
  cache.set(orgSlug, state)
  return state
}

/** Stable empty snapshot for SSR / hydration. */
export function getServerConnectorSnapshot(): ConnectorStoreSnapshot {
  return EMPTY_CONNECTOR_SNAPSHOT
}

export function subscribeConnectorStore(orgSlug: string, listener: () => void): () => void {
  knownOrgs.add(orgSlug)
  let set = listeners.get(orgSlug)
  if (!set) {
    set = new Set()
    listeners.set(orgSlug, set)
  }
  set.add(listener)
  return () => {
    const current = listeners.get(orgSlug)
    if (!current) return
    current.delete(listener)
    if (current.size === 0) listeners.delete(orgSlug)
  }
}

function commitState(orgSlug: string, next: ConnectorStoreSnapshot): void {
  knownOrgs.add(orgSlug)
  cache.set(orgSlug, next)
  writeStorage(storageKey(orgSlug), JSON.stringify(next))
  const set = listeners.get(orgSlug)
  if (!set) return
  for (const listener of [...set]) {
    try {
      listener()
    } catch {
      // One broken subscriber must not block others.
    }
  }
}

/** useSyncExternalStore-compatible hook (SSR-safe). */
export function useConnectorStore(orgSlug: string): ConnectorStoreSnapshot {
  return React.useSyncExternalStore(
    (listener) => subscribeConnectorStore(orgSlug, listener),
    () => getConnectorStoreSnapshot(orgSlug),
    () => getServerConnectorSnapshot(),
  )
}

/** Clear a cached org (or all known orgs) — useful for tests and sign-out. */
export function resetConnectorStore(orgSlug?: string): void {
  const targets = orgSlug ? [orgSlug] : [...knownOrgs]
  for (const slug of targets) {
    cache.delete(slug)
    removeStorage(storageKey(slug))
    knownOrgs.delete(slug)
    const set = listeners.get(slug)
    if (set) {
      for (const listener of [...set]) {
        try {
          listener()
        } catch {
          // Ignore subscriber errors during reset.
        }
      }
    }
  }
}

function locateConnector(
  state: ConnectorStoreSnapshot,
  connectorId: string,
): { scope: ConnectorScope; index: number; connector: ConnectorRecord } | null {
  const companyIndex = state.company.findIndex((item) => item.id === connectorId)
  if (companyIndex >= 0) {
    return { scope: "company", index: companyIndex, connector: state.company[companyIndex] }
  }
  const personalIndex = state.personal.findIndex((item) => item.id === connectorId)
  if (personalIndex >= 0) {
    return { scope: "personal", index: personalIndex, connector: state.personal[personalIndex] }
  }
  return null
}

export type ConnectFromDirectoryOptions = {
  ownerUserId?: string
  usedBy?: readonly ConnectorUsageRef[]
  now?: Date | number | string
}

/** Connect (or upsert/reconnect) a connector from the canonical directory into a scope. */
export function connectFromDirectory(
  orgSlug: string,
  scope: ConnectorScope,
  providerId: string,
  accountLabel: string,
  options: ConnectFromDirectoryOptions = {},
): ConnectorRecord {
  const item = findConnectorDirectoryItem(providerId)
  if (!item) throw new Error(`Unknown connector provider: ${providerId}`)

  const state = getConnectorStoreSnapshot(orgSlug)
  const list = state[scope]
  const cleanLabel = accountLabel.trim() || "Default account"
  const nowIso = toIso(options.now)
  const existing = list.find((record) => record.providerId === providerId)

  if (existing) {
    const updated: ConnectorRecord = {
      ...existing,
      accountLabel: cleanLabel,
      status: "connected",
      statusReason: undefined,
      updatedAt: nowIso,
    }
    const nextList = list.map((record) => (record.id === existing.id ? updated : record))
    commitState(orgSlug, { ...state, [scope]: nextList })
    return updated
  }

  const record: ConnectorRecord = {
    id: `${scope}-${providerId}`,
    scope,
    providerId: item.providerId,
    code: item.code,
    name: item.name,
    category: item.category,
    adapter: item.adapter,
    accountLabel: cleanLabel,
    status: "connected",
    capabilities: [...item.capabilities],
    actionsCount: item.actionsCount,
    usedBy: (options.usedBy ?? []).map((ref) => ({ ...ref })),
    updatedAt: nowIso,
    ...(scope === "personal" ? { ownerUserId: options.ownerUserId ?? DEFAULT_PERSONAL_OWNER_ID } : {}),
  }
  commitState(orgSlug, { ...state, [scope]: [...list, record] })
  return record
}

export type ReconnectConnectorOptions = {
  now?: Date | number | string
  notifyBus?: boolean
}

/** Restore a connector to health and emit a recovery signal to the org bus. */
export function reconnectConnector(
  orgSlug: string,
  connectorId: string,
  options: ReconnectConnectorOptions = {},
): ConnectorRecord | null {
  const state = getConnectorStoreSnapshot(orgSlug)
  const found = locateConnector(state, connectorId)
  if (!found) return null

  const nowIso = toIso(options.now)
  const updated: ConnectorRecord = {
    ...found.connector,
    status: "connected",
    statusReason: undefined,
    updatedAt: nowIso,
  }
  const nextList = state[found.scope].map((record) => (record.id === connectorId ? updated : record))
  commitState(orgSlug, { ...state, [found.scope]: nextList })

  if (options.notifyBus !== false) {
    const event: SystemSignalEvent = {
      eventId: `connector-reconnected-${updated.id}-${Date.parse(nowIso)}`,
      orgId: orgSlug,
      projectId: null,
      topic: "connectors",
      type: "connector.reconnected",
      level: "info",
      title: `${updated.name} reconnected`,
      body: `${updated.accountLabel} is connected again. Agents and workflows can use it.`,
      source: { kind: "connector", id: updated.providerId, connector: updated.providerId },
      entityRef: {
        kind: "connector",
        id: updated.id,
        href:
          found.scope === "company"
            ? `/administration/connectors/${updated.id}`
            : `/account/connectors/${updated.id}`,
      },
      dedupeKey: `connector.reconnected:${updated.id}`,
      createdAt: nowIso,
    }
    getOrgSignalBus(orgSlug).emit(event)
  }

  return updated
}

/**
 * Disconnect a connector. Refuses to silently remove a connector that is still
 * referenced by Agents, channels, Workflows, Notifications, or Chat unless forced.
 */
export function disconnectConnector(
  orgSlug: string,
  connectorId: string,
  options: { force?: boolean } = {},
): DisconnectConnectorResult {
  const state = getConnectorStoreSnapshot(orgSlug)
  const found = locateConnector(state, connectorId)
  if (!found) return { ok: false, blockedBy: [], reason: "not_found" }

  if (found.connector.usedBy.length > 0 && !options.force) {
    return {
      ok: false,
      blockedBy: found.connector.usedBy.map((ref) => ({ ...ref })),
      reason: "in_use",
    }
  }

  const nextList = state[found.scope].filter((record) => record.id !== connectorId)
  commitState(orgSlug, { ...state, [found.scope]: nextList })
  return { ok: true, connector: found.connector }
}

/** Validate an MCP endpoint: https:// required, or http://localhost for local dev. */
export function isValidMcpEndpointUrl(raw: string): boolean {
  const trimmed = raw.trim()
  if (!trimmed) return false
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return false
  }
  if (url.username || url.password) return false
  if (url.protocol === "https:") return true
  if (url.protocol === "http:" && url.hostname === "localhost") return true
  return false
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "server"
  )
}

function uniqueMcpId(state: ConnectorStoreSnapshot, scope: ConnectorScope, base: string): string {
  const taken = new Set(state.customMcp.map((server) => server.id))
  let id = `mcp-${scope}-${base}`
  let counter = 2
  while (taken.has(id)) {
    id = `mcp-${scope}-${base}-${counter}`
    counter += 1
  }
  return id
}

function normalizeDiscoveredTools(tools: readonly DiscoveredTool[] | undefined): Array<
  DiscoveredTool & { policy: ToolAccessPolicy }
> {
  if (!tools) return []
  const out: Array<DiscoveredTool & { policy: ToolAccessPolicy }> = []
  for (const tool of tools) {
    if (!tool || typeof tool.name !== "string" || !tool.name.trim()) {
      throw new ConnectorValidationError("invalid_tool", "Each discovered tool needs a name.")
    }
    if (!TOOL_RISKS.includes(tool.risk)) {
      throw new ConnectorValidationError("invalid_tool", `Unsupported tool risk for ${tool.name}.`)
    }
    // Default-Deny: discovery metadata never auto-allows a tool at registration.
    out.push({
      name: tool.name.trim(),
      risk: tool.risk,
      description: typeof tool.description === "string" ? tool.description.trim() : "",
      policy: "deny",
    })
  }
  return out
}

export type RegisterMcpServerOptions = {
  ownerUserId?: string
  now?: Date | number | string
}

/** Register a custom MCP server with default-Deny tool metadata. */
export function registerMcpServer(
  orgSlug: string,
  scope: ConnectorScope,
  input: RegisterMcpServerInput,
  options: RegisterMcpServerOptions = {},
): McpServerRecord {
  const name = input.name?.trim() ?? ""
  if (!name) throw new ConnectorValidationError("invalid_name", "Server name is required.")
  if (!AUTH_KINDS.includes(input.authKind)) {
    throw new ConnectorValidationError("invalid_auth_kind", "Unsupported MCP authentication kind.")
  }
  if (!isValidMcpEndpointUrl(input.endpointUrl)) {
    throw new ConnectorValidationError(
      "invalid_url",
      "MCP endpoint must be an https:// URL (http://localhost is allowed for local development).",
    )
  }

  const state = getConnectorStoreSnapshot(orgSlug)
  const endpointUrl = input.endpointUrl.trim()
  const nowIso = toIso(options.now)
  const discoveredTools = normalizeDiscoveredTools(input.discoveredTools)
  const existing = state.customMcp.find(
    (server) => server.scope === scope && server.endpointUrl === endpointUrl,
  )

  const server: McpServerRecord = {
    id: existing?.id ?? uniqueMcpId(state, scope, slugify(name)),
    scope,
    name,
    endpointUrl,
    authKind: input.authKind,
    status: "connected",
    adapter: "custom_mcp",
    toolPolicy: "deny",
    discoveredTools,
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
    ...(scope === "personal" ? { ownerUserId: options.ownerUserId ?? DEFAULT_PERSONAL_OWNER_ID } : {}),
  }

  const nextCustomMcp = existing
    ? state.customMcp.map((item) => (item.id === existing.id ? server : item))
    : [...state.customMcp, server]
  commitState(orgSlug, { ...state, customMcp: nextCustomMcp })
  return server
}

/** Evaluate a custom MCP tool call with Deny > Ask > Allow precedence; unknown tools deny. */
export function evaluateMcpToolAccess(
  server: Pick<McpServerRecord, "toolPolicy" | "discoveredTools">,
  toolName: string,
): ToolAccessPolicy {
  const tool = server.discoveredTools.find((item) => item.name === toolName)
  if (!tool) return "deny"
  const rank: Record<ToolAccessPolicy, number> = { allow: 0, ask: 1, deny: 2 }
  return rank[server.toolPolicy] >= rank[tool.policy] ? server.toolPolicy : tool.policy
}

const AVAILABLE_HEALTH: readonly ConnectorHealth[] = ["connected", "expiring_soon"]

function toPickerItem(record: ConnectorRecord): ConnectorPickerItem {
  return {
    id: record.id,
    scope: record.scope,
    providerId: record.providerId,
    name: record.name,
    category: record.category,
    adapter: record.adapter,
    accountLabel: record.accountLabel,
    status: record.status,
    capabilities: [...record.capabilities],
    actionsCount: record.actionsCount,
    source: "connector",
  }
}

function mcpToPickerItem(server: McpServerRecord): ConnectorPickerItem {
  return {
    id: server.id,
    scope: server.scope,
    providerId: `mcp:${server.id}`,
    name: server.name,
    category: "Custom MCP",
    adapter: "custom_mcp",
    accountLabel: server.endpointUrl,
    status: server.status,
    capabilities: server.discoveredTools.map((tool) => tool.name),
    actionsCount: server.discoveredTools.length,
    source: "custom_mcp",
    mcpEndpoint: server.endpointUrl,
  }
}

/**
 * Connector picker options for Agent Tools, Coco Channels, Notification Rules,
 * and Workflow Steps. Company connectors are always scoped to the org; personal
 * connectors are included only when explicitly requested.
 */
export function getAvailableConnectorsForPicker(
  orgSlug: string,
  options: { includePersonal: boolean },
): ConnectorPickerItem[] {
  const state = getConnectorStoreSnapshot(orgSlug)
  const out: ConnectorPickerItem[] = []
  for (const record of state.company) {
    if (AVAILABLE_HEALTH.includes(record.status)) out.push(toPickerItem(record))
  }
  if (options.includePersonal) {
    for (const record of state.personal) {
      if (AVAILABLE_HEALTH.includes(record.status)) out.push(toPickerItem(record))
    }
  }
  for (const server of state.customMcp) {
    if (server.scope === "personal" && !options.includePersonal) continue
    if (AVAILABLE_HEALTH.includes(server.status)) out.push(mcpToPickerItem(server))
  }
  return out
}

export { CONNECTOR_DIRECTORY }
