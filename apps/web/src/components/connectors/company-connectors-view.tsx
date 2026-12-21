"use client"

import { IS_MOCK } from "@/lib/data/client"
import { runDemo } from "@/lib/mock/demo-runner"
import * as React from "react"
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  CpuIcon,
  KeyRoundIcon,
  Link2Icon,
  PlugIcon,
  PlusIcon,
  RefreshCwIcon,
  ServerIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  UnplugIcon,
  XIcon,
} from "lucide-react"
import type { Company } from "../../lib/entry-path"
import {
  CONNECTOR_DIRECTORY,
  connectFromDirectory,
  disconnectConnector,
  isValidMcpEndpointUrl,
  reconnectConnector,
  registerMcpServer,
  type ConnectorDirectoryItem,
  type ConnectorRecord,
  type ConnectorUsageRef,
  type DiscoveredTool,
  type McpAuthKind,
} from "../../lib/connectors"
import { clearPinScreenContext, publishPinScreenContext } from "../../lib/pin-widget"
import { cn } from "../../lib/utils"
import {
  ListFilterPopover,
  ListPaginationBar,
  ListSearchInput,
  ListSelect,
  ListSortPopover,
  type ListFilterGroup,
} from "../shell/list-controls"
import { ConnectorBrandIcon } from "./connector-brand-icon"
import {
  adapterLabel,
  addByokModelProvider,
  DIRECTORY_CATEGORIES,
  DIRECTORY_PAGE_SIZE,
  discoverMcpToolsPreview,
  filterAndSortDirectory,
  healthMeta,
  toggleByokModelEnabled,
  useByokModels,
  useOrgConnectors,
  type ByokProviderVendor,
  type DirectorySortKey,
} from "./connectors-helpers"

export type ConnectorsTab = "company" | "mcp" | "byok"

const DIRECTORY_SORT_OPTIONS = [
  { value: "name_asc", label: "Name A–Z" },
  { value: "category", label: "Category" },
  { value: "actions_desc", label: "Most actions" },
] as const

type DirectoryStatusFilter = "connected" | "needs_reconnect" | "available"

const DIRECTORY_STATUS_FILTERS: ReadonlyArray<{ id: DirectoryStatusFilter; label: string }> = [
  { id: "connected", label: "Connected" },
  { id: "needs_reconnect", label: "Needs reconnect" },
  { id: "available", label: "Available" },
]

const MCP_AUTH_OPTIONS = [
  { value: "none", label: "None (Public / Local)" },
  { value: "bearer", label: "Bearer token" },
  { value: "oauth", label: "OAuth 2.0" },
  { value: "api_key", label: "API Key header" },
] as const

const BYOK_VENDOR_OPTIONS = [
  { value: "muse", label: "Muse" },
  { value: "anthropic", label: "Anthropic (Claude)" },
  { value: "openai", label: "OpenAI" },
  { value: "google", label: "Google Gemini" },
  { value: "xai", label: "xAI (Grok)" },
  { value: "mistral", label: "Mistral AI" },
  { value: "openrouter", label: "OpenRouter" },
  { value: "custom", label: "Custom OpenAI-compatible" },
] as const

const BYOK_MODEL_PLACEHOLDERS: Record<Exclude<ByokProviderVendor, "managed">, { label: string; modelId: string }> = {
  muse: { label: "Muse 2.5 Creative", modelId: "muse/muse-2.5-creative" },
  anthropic: { label: "Claude Sonnet 4.5", modelId: "anthropic/claude-sonnet-4-5" },
  openai: { label: "GPT-5", modelId: "openai/gpt-5" },
  google: { label: "Gemini 2.5 Pro", modelId: "google/gemini-2.5-pro" },
  xai: { label: "Grok 3", modelId: "xai/grok-3" },
  mistral: { label: "Mistral Large 2", modelId: "mistral/mistral-large-2" },
  openrouter: { label: "OpenRouter Auto", modelId: "openrouter/auto" },
  custom: { label: "Custom Endpoint Model", modelId: "custom/my-model" },
}

const BYOK_VENDOR_LABELS: Record<ByokProviderVendor, string> = {
  managed: "Managed",
  muse: "Muse",
  anthropic: "Anthropic",
  openai: "OpenAI",
  google: "Google",
  xai: "xAI",
  mistral: "Mistral",
  openrouter: "OpenRouter",
  custom: "Custom",
}

export function CompanyConnectorsView({
  org,
  initialTab = "company",
}: {
  org: Company
  initialTab?: ConnectorsTab
}) {
  const snapshot = useOrgConnectors(org.slug)
  const byokModels = useByokModels(org.slug)

  const [tab, setTab] = React.useState<ConnectorsTab>(initialTab)
  const [notice, setNotice] = React.useState<string | null>(null)

  // Directory filters (multi-select categories + statuses)
  const [dirCategories, setDirCategories] = React.useState<string[]>([])
  const [dirStatuses, setDirStatuses] = React.useState<DirectoryStatusFilter[]>([])
  const [dirSort, setDirSort] = React.useState<DirectorySortKey>("name_asc")
  const [dirQuery, setDirQuery] = React.useState("")
  const [dirLimit, setDirLimit] = React.useState(DIRECTORY_PAGE_SIZE)

  // Connect directory modal
  const [connectingItem, setConnectingItem] = React.useState<ConnectorDirectoryItem | null>(null)
  const [accountLabelInput, setAccountLabelInput] = React.useState("")

  // Safe disconnect guard modal
  const [blockedDisconnect, setBlockedDisconnect] = React.useState<{
    connector: ConnectorRecord
    blockedBy: ConnectorUsageRef[]
  } | null>(null)

  // Custom MCP registration form
  const [mcpName, setMcpName] = React.useState("")
  const [mcpUrl, setMcpUrl] = React.useState("")
  const [mcpAuth, setMcpAuth] = React.useState<McpAuthKind>("bearer")
  const [mcpDiscovered, setMcpDiscovered] = React.useState<DiscoveredTool[] | null>(null)
  const [mcpError, setMcpError] = React.useState<string | null>(null)

  // BYOK form
  const [byokVendor, setByokVendor] = React.useState<Exclude<ByokProviderVendor, "managed">>("anthropic")
  const [byokLabel, setByokLabel] = React.useState(BYOK_MODEL_PLACEHOLDERS.anthropic.label)
  const [byokModelId, setByokModelId] = React.useState(BYOK_MODEL_PLACEHOLDERS.anthropic.modelId)
  const [byokApiKey, setByokApiKey] = React.useState("")
  const [byokEndpoint, setByokEndpoint] = React.useState("")
  const [byokError, setByokError] = React.useState<string | null>(null)

  const companyMcpServers = React.useMemo(
    () => snapshot.customMcp.filter((s) => s.scope === "company"),
    [snapshot.customMcp],
  )

  const connectedProviders = React.useMemo(
    () => new Set(snapshot.company.map((c) => c.providerId)),
    [snapshot.company],
  )

  const companyByProvider = React.useMemo(
    () => new Map(snapshot.company.map((conn) => [conn.providerId, conn])),
    [snapshot.company],
  )

  const directoryStatusOf = React.useCallback(
    (item: ConnectorDirectoryItem): DirectoryStatusFilter => {
      const conn = companyByProvider.get(item.providerId)
      if (!conn) return "available"
      if (conn.status === "token_expired" || conn.status === "error" || conn.status === "expiring_soon") {
        return "needs_reconnect"
      }
      return "connected"
    },
    [companyByProvider],
  )

  const directoryCategoryCounts = React.useMemo(() => {
    const counts: Record<string, number> = {}
    for (const item of CONNECTOR_DIRECTORY) {
      counts[item.category] = (counts[item.category] ?? 0) + 1
    }
    return counts
  }, [])

  const directoryStatusCounts = React.useMemo(() => {
    const counts: Record<DirectoryStatusFilter, number> = {
      connected: 0,
      needs_reconnect: 0,
      available: 0,
    }
    for (const item of CONNECTOR_DIRECTORY) counts[directoryStatusOf(item)] += 1
    return counts
  }, [directoryStatusOf])

  const toggleDirCategory = React.useCallback((category: string) => {
    setDirCategories((prev) =>
      prev.includes(category) ? prev.filter((item) => item !== category) : [...prev, category],
    )
    setDirLimit(DIRECTORY_PAGE_SIZE)
  }, [])

  const toggleDirStatus = React.useCallback((status: DirectoryStatusFilter) => {
    setDirStatuses((prev) =>
      prev.includes(status) ? prev.filter((item) => item !== status) : [...prev, status],
    )
    setDirLimit(DIRECTORY_PAGE_SIZE)
  }, [])

  const resetDirectoryFilters = React.useCallback(() => {
    setDirCategories([])
    setDirStatuses([])
    setDirQuery("")
    setDirLimit(DIRECTORY_PAGE_SIZE)
  }, [])

  const directoryFilterGroups = React.useMemo<ListFilterGroup[]>(
    () => [
      {
        id: "status",
        label: "Status",
        value: "all",
        multi: true,
        selectedValues: dirStatuses,
        onToggleValue: (value) => toggleDirStatus(value as DirectoryStatusFilter),
        onClearGroup: () => {
          setDirStatuses([])
          setDirLimit(DIRECTORY_PAGE_SIZE)
        },
        options: DIRECTORY_STATUS_FILTERS.map((status) => ({
          value: status.id,
          label: status.label,
          count: directoryStatusCounts[status.id],
        })),
      },
      {
        id: "category",
        label: "Category",
        value: "all",
        multi: true,
        selectedValues: dirCategories,
        onToggleValue: (value) => toggleDirCategory(value),
        onClearGroup: () => {
          setDirCategories([])
          setDirLimit(DIRECTORY_PAGE_SIZE)
        },
        options: DIRECTORY_CATEGORIES.filter((category) => category !== "all").map((category) => ({
          value: category,
          label: category,
          count: directoryCategoryCounts[category] ?? 0,
        })),
      },
    ],
    [
      dirStatuses,
      dirCategories,
      directoryStatusCounts,
      directoryCategoryCounts,
      toggleDirStatus,
      toggleDirCategory,
    ],
  )

  const activeDirectoryFilterCount = dirCategories.length + dirStatuses.length

  const filteredDirectory = React.useMemo(() => {
    const base = filterAndSortDirectory(CONNECTOR_DIRECTORY, {
      category: "all",
      query: dirQuery,
      sortBy: dirSort,
    })
    return base.filter((item) => {
      if (dirCategories.length > 0 && !dirCategories.includes(item.category)) return false
      if (dirStatuses.length > 0 && !dirStatuses.includes(directoryStatusOf(item))) return false
      return true
    })
  }, [dirCategories, dirStatuses, dirQuery, dirSort, directoryStatusOf])

  const visibleDirectory = React.useMemo(
    () => filteredDirectory.slice(0, dirLimit),
    [filteredDirectory, dirLimit],
  )

  const issues = snapshot.company.filter(c=>c.status !== "connected")
  const unhealthyCount = issues.length
  const [repairing,setRepairing] = React.useState("")
  const [progress,report] = React.useState("")

  React.useEffect(() => {
    const tabLabel = tab === "company" ? "Company Connectors" : tab === "mcp" ? "Custom MCP" : "AI Providers (BYOK)"
    publishPinScreenContext({
      section: "Connectors",
      tab: tabLabel,
      summary: `${snapshot.company.length} connected in Company Vault, ${unhealthyCount} needing reconnect, ${companyMcpServers.length} Custom MCP servers, ${byokModels.length} AI models.`,
      highlights: [
        `${snapshot.company.length} connected`,
        ...(unhealthyCount > 0 ? [`${unhealthyCount} reconnect needed`] : ["All healthy"]),
      ],
    })
    return () => clearPinScreenContext()
  }, [tab, snapshot.company.length, unhealthyCount, companyMcpServers.length, byokModels.length])

  const handleReconnect = async (connector: ConnectorRecord) => {
    if (repairing) return
    if (IS_MOCK) {
      setRepairing(connector.id)
      await runDemo(["Checking page access…","Restoring permissions…"],report)
      setRepairing("")
      report("")
    }
    const updated = reconnectConnector(org.slug, connector.id)
    if (updated) {
      setNotice(`Reconnected ${updated.name} · ${updated.accountLabel}. Page access restored.`)
    }
  }

  const handleDisconnectClick = (connector: ConnectorRecord) => {
    const res = disconnectConnector(org.slug, connector.id)
    if (!res.ok) {
      if (res.blockedBy.length > 0) {
        setBlockedDisconnect({ connector, blockedBy: res.blockedBy })
      }
      return
    }
    setNotice(`Disconnected ${connector.name} from Company Vault.`)
  }

  const handleForceDisconnect = () => {
    if (!blockedDisconnect) return
    const target = blockedDisconnect.connector
    const res = disconnectConnector(org.slug, target.id, { force: true })
    setBlockedDisconnect(null)
    if (res.ok) {
      setNotice(`Force-disconnected ${target.name}. Dependent agents and workflows paused until reconnected.`)
    }
  }

  const handleConfirmConnect = (e: React.FormEvent) => {
    e.preventDefault()
    if (!connectingItem) return
    const record = connectFromDirectory(
      org.slug,
      "company",
      connectingItem.providerId,
      accountLabelInput.trim() || `${org.name} ${connectingItem.name}`,
    )
    setConnectingItem(null)
    setAccountLabelInput("")
    setNotice(`Connected ${record.name} (${record.accountLabel}) to Company Vault.`)
  }

  const handleDiscoverMcp = () => {
    setMcpError(null)
    if (!mcpName.trim()) {
      setMcpError("Enter a server name first.")
      return
    }
    if (!isValidMcpEndpointUrl(mcpUrl)) {
      setMcpError("Endpoint must be a valid https:// URL (http://localhost allowed for local dev).")
      return
    }
    setMcpDiscovered(discoverMcpToolsPreview(mcpName, mcpUrl))
  }

  const handleRegisterMcp = (e: React.FormEvent) => {
    e.preventDefault()
    setMcpError(null)
    try {
      const tools = mcpDiscovered ?? discoverMcpToolsPreview(mcpName, mcpUrl)
      const server = registerMcpServer(org.slug, "company", {
        name: mcpName,
        endpointUrl: mcpUrl,
        authKind: mcpAuth,
        discoveredTools: tools,
      })
      setMcpName("")
      setMcpUrl("")
      setMcpDiscovered(null)
      setNotice(`Registered Custom MCP server "${server.name}" (${server.discoveredTools.length} tools, default Deny).`)
    } catch (err) {
      setMcpError(err instanceof Error ? err.message : "Could not register MCP server.")
    }
  }

  const handleAddByok = (e: React.FormEvent) => {
    e.preventDefault()
    setByokError(null)
    try {
      const created = addByokModelProvider(org.slug, {
        vendor: byokVendor,
        label: byokLabel,
        modelId: byokModelId,
        apiKey: byokApiKey,
        endpointHint: byokEndpoint,
      })
      // Immediately clear raw key from component state
      setByokApiKey("")
      setByokEndpoint("")
      setNotice(`Added BYOK model "${created.label}" (${created.modelRef.id}) to Company Registry.`)
    } catch (err) {
      setByokError(err instanceof Error ? err.message : "Could not save provider.")
    }
  }

  return (
    <section
      aria-labelledby="company-connectors-heading"
      data-testid="company-connectors"
      className="flex min-h-full w-full flex-col bg-muted/35 lg:h-full lg:min-h-0 lg:overflow-hidden"
    >
      {/* Fixed Top Zone: full-width flush white 2-row Buffer header */}
      <header
        data-testid="connectors-fixed-header"
        className="w-full shrink-0 border-b border-border bg-card px-4 sm:px-6 pt-3 pb-0"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="grid size-7 shrink-0 place-items-center rounded-lg border border-border/80 bg-muted/45 text-foreground/75">
              <PlugIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
            </span>
            <h1
              id="company-connectors-heading"
              className="text-[18px] font-semibold tracking-tight text-foreground"
            >
              Channels &amp; Connectors
            </h1>
            {unhealthyCount > 0 && (
              <span
                data-testid="connectors-health-pill"
                className="inline-flex items-center gap-1.5 rounded-md bg-danger-soft px-2 py-0.5 text-[11.5px] font-medium text-destructive"
              >
                <span className="size-1.5 rounded-full bg-destructive" aria-hidden="true" />
                {unhealthyCount} needs reconnect
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border-strong/80 bg-background px-3 text-[12px] font-medium text-foreground/85 shadow-2xs">
              <ShieldCheckIcon className="size-3.5 text-emerald-600" strokeWidth={1.75} aria-hidden="true" />
              Company Vault · Admin
            </span>
            <button
              type="button"
              data-testid="connectors-add-btn"
              onClick={() => {
                setTab("company")
                if (typeof document !== "undefined") {
                  document.getElementById("connector-directory")?.scrollIntoView({ behavior: "smooth", block: "start" })
                }
              }}
              className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 text-[12.5px] font-semibold text-primary-foreground shadow-2xs transition-colors hover:bg-primary-hover"
            >
              <PlusIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
              Add connector
            </button>
          </div>
        </div>

        {/* Row 2: underline tabs + compact Search | Filter | Sort controls */}
        <div className="mt-2 flex flex-col gap-2 lg:flex-row lg:items-end lg:justify-between">
          <div
            role="tablist"
            aria-label="Connector management sections"
            className="flex shrink-0 items-center gap-4 overflow-x-auto"
          >
            {(
              [
                { id: "company", label: "Company Connectors", count: snapshot.company.length },
                { id: "mcp", label: "Custom MCP", count: companyMcpServers.length },
                { id: "byok", label: "AI Providers (BYOK)", count: byokModels.length },
              ] as const
            ).map((item) => {
              const active = tab === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  data-testid={`connectors-tab-${item.id}`}
                  aria-selected={active}
                  onClick={() => setTab(item.id)}
                  className={cn(
                    "inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 border-b-2 bg-transparent px-0.5 text-[13px] font-semibold whitespace-nowrap transition-colors outline-none focus-visible:border-primary",
                    active
                      ? "border-primary text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span>{item.label}</span>
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[11px] tabular-nums",
                      active ? "bg-foreground/10 text-foreground" : "bg-muted text-muted-foreground",
                    )}
                  >
                    {item.count}
                  </span>
                </button>
              )
            })}
          </div>

          {tab === "company" && (
            <div className="flex flex-wrap items-center gap-2 pb-2 lg:justify-end">
              <ListSearchInput
                ariaLabel="Search connector directory"
                testId="directory-search-input"
                value={dirQuery}
                onChange={(v) => {
                  setDirQuery(v)
                  setDirLimit(DIRECTORY_PAGE_SIZE)
                }}
                placeholder="Search apps…"
                className="min-w-[170px] flex-1 sm:w-44 sm:flex-none"
              />
              <div data-testid="directory-category-filter" className="inline-flex shrink-0">
                <ListFilterPopover
                  groups={directoryFilterGroups}
                  onChange={() => {}}
                  onReset={resetDirectoryFilters}
                  onClearAll={resetDirectoryFilters}
                  activeCount={activeDirectoryFilterCount}
                  align="right"
                  testId="directory-filter-popover"
                />
              </div>
              <div data-testid="directory-sort-select" className="inline-flex shrink-0">
                <ListSortPopover
                  value={dirSort}
                  options={DIRECTORY_SORT_OPTIONS}
                  onChange={(v) => {
                    setDirSort(v as DirectorySortKey)
                    setDirLimit(DIRECTORY_PAGE_SIZE)
                  }}
                  align="right"
                  testId="directory-sort-popover"
                />
              </div>
            </div>
          )}
        </div>

        {notice && (
          <div
            role="status"
            data-testid="connectors-notice"
            className="mt-2 flex items-center justify-between gap-3 rounded-lg border border-border-strong/75 bg-background px-3.5 py-2 text-[12.5px] text-foreground shadow-2xs"
          >
            <span className="flex items-center gap-2">
              <CheckCircle2Icon className="size-3.5 shrink-0 text-emerald-600" strokeWidth={1.75} aria-hidden="true" />
              {notice}
            </span>
            <button
              type="button"
              aria-label="Dismiss connector notice"
              onClick={() => setNotice(null)}
              className="cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <XIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        )}
      </header>

      {/* Independently Scrollable Body */}
      <div className="flex-1 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain">
        <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 px-4 py-5 sm:px-6 lg:px-8">
          {/* TAB 1: Company Connectors */}
          {tab === "company" && (
            <div data-testid="tab-panel-company-connectors" className="space-y-5">
              {IS_MOCK && issues.map(conn=>(
                <div key={conn.id} data-testid="connector-repair" className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-white p-4 shadow-sm">
                  <ConnectorBrandIcon provider={conn.providerId} size={36}/>
                  <div className="min-w-0 flex-1 basis-52">
                    <h2 className="text-sm font-semibold">{conn.name} · {org.name}</h2>
                    <p className="mt-1 text-xs text-amber-800">{conn.statusReason || "Check access to restore this connection."}</p>
                  </div>
                  <button className="inline-flex items-center gap-2 rounded-lg bg-foreground px-4 py-2 text-xs font-semibold text-background" disabled={!!repairing} onClick={()=>void handleReconnect(conn)}>
                    <RefreshCwIcon size={14} className={repairing===conn.id?"motion-safe:animate-spin":""}/>
                    {repairing===conn.id ? progress : "Reconnect"}
                  </button>
                </div>
              ))}
              {/* Zero-Trust 2x2 Access Matrix Callout */}
              <div className="flex items-start gap-2.5 rounded-xl border border-border-strong/75 bg-card px-4 py-3 text-[12.5px] text-foreground/85 shadow-2xs">
                <ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                <p className="leading-relaxed">
                  Company Connectors are available to Company Agents per tool policy; Personal Assistant (Ikigai) requires Admin approval via Approvals &amp; Tasks.
                </p>
              </div>

              {/* Connected Company Vault */}
              <section className="overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs">
                <div className="flex items-center justify-between border-b border-border/80 px-5 py-3.5">
                  <div>
                    <h2 className="text-[14px] font-semibold text-foreground">
                      Connected ({snapshot.company.length})
                    </h2>
                    <p className="text-[12px] text-muted-foreground">
                      Active credentials stored in {org.name}&apos;s Company Vault.
                    </p>
                  </div>
                </div>

                {snapshot.company.length === 0 ? (
                  <p className="px-5 py-8 text-center text-[13px] text-muted-foreground">
                    No Company Connectors connected yet. Choose a provider from the directory below.
                  </p>
                ) : (
                  <ul className="divide-y divide-border/80">
                    {snapshot.company.map((conn) => {
                      const hMeta = healthMeta(conn.status)
                      const needsReconnect = conn.status === "token_expired" || conn.status === "error" || conn.status === "expiring_soon"
                      return (
                        <li
                          key={conn.id}
                          data-testid={`company-connector-${conn.id}`}
                          className="flex flex-col gap-3.5 px-5 py-4 lg:flex-row lg:items-start lg:justify-between"
                        >
                          <div className="flex min-w-0 items-start gap-3.5">
                            <ConnectorBrandIcon provider={conn.providerId} size={36} />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-[14px] font-semibold text-foreground">{conn.name}</span>
                                <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-foreground/80">
                                  {adapterLabel(conn.adapter)}
                                </span>
                                <span
                                  data-testid={`connector-status-${conn.id}`}
                                  className={cn(
                                    "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium",
                                    hMeta.badge,
                                  )}
                                >
                                  <span className={cn("size-1.5 rounded-full", hMeta.dot)} aria-hidden="true" />
                                  {hMeta.label}
                                </span>
                              </div>

                              <p className="mt-1 text-[12.5px] text-muted-foreground">
                                {conn.accountLabel} · {conn.actionsCount} actions
                              </p>

                              {conn.statusReason && (
                                <p className="mt-1.5 flex items-center gap-1.5 text-[12px] font-medium text-destructive">
                                  <AlertTriangleIcon className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                                  <span>{conn.statusReason}</span>
                                </p>
                              )}

                              {conn.usedBy.length > 0 && (
                                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted-foreground">
                                  <Link2Icon className="size-3 text-foreground/55" strokeWidth={1.75} aria-hidden="true" />
                                  <span>Used by:</span>
                                  {conn.usedBy.map((ref) => (
                                    <span
                                      key={ref.id}
                                      className="rounded border border-border/80 bg-muted/35 px-1.5 py-0.5 text-foreground/80"
                                    >
                                      {ref.label}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            {needsReconnect && (
                              <button
                                type="button"
                                data-testid={`reconnect-btn-${conn.id}`}
                                onClick={() => handleReconnect(conn)}
                                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 text-[12.5px] font-semibold text-primary-foreground shadow-2xs transition-colors hover:bg-primary-hover"
                              >
                                <RefreshCwIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
                                Reconnect
                              </button>
                            )}
                            <button
                              type="button"
                              data-testid={`disconnect-btn-${conn.id}`}
                              onClick={() => handleDisconnectClick(conn)}
                              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-background/70 px-2.5 text-[12px] font-medium text-muted-foreground transition-colors hover:border-destructive/40 hover:text-destructive"
                            >
                              <UnplugIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                              Disconnect
                            </button>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </section>

              {/* Browse Directory */}
              <section
                id="connector-directory"
                className="scroll-mt-4 overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs"
              >
                <div className="flex items-center justify-between gap-2 border-b border-border/80 px-5 py-3.5">
                  <h2 className="text-[14px] font-semibold text-foreground">Connector Directory</h2>
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
                    {filteredDirectory.length}
                  </span>
                </div>

                {filteredDirectory.length === 0 ? (
                  <p className="px-5 py-10 text-center text-[13px] text-muted-foreground">
                    No directory connectors match this filter.
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-1 divide-y divide-border/70 md:grid-cols-2 md:divide-y-0 md:gap-px md:bg-border/70">
                      {visibleDirectory.map((item) => {
                        const isConnected = connectedProviders.has(item.providerId)
                        return (
                          <div
                            key={item.providerId}
                            data-testid={`directory-item-${item.providerId}`}
                            className="flex items-start justify-between gap-3 bg-card p-4"
                          >
                            <div className="flex min-w-0 items-start gap-3">
                              <ConnectorBrandIcon provider={item.providerId} size={36} />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-[13.5px] font-semibold text-foreground">{item.name}</span>
                                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground">
                                    {item.category}
                                  </span>
                                </div>
                                <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                                  {item.description}
                                </p>
                                <p className="mt-1.5 text-[11px] text-muted-foreground/85">
                                  {adapterLabel(item.adapter)} · {item.actionsCount} actions
                                </p>
                              </div>
                            </div>

                            <button
                              type="button"
                              data-testid={`connect-dir-btn-${item.providerId}`}
                              onClick={() => {
                                setConnectingItem(item)
                                setAccountLabelInput(`${org.name} ${item.name}`)
                              }}
                              className={cn(
                                "inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-[12px] font-medium transition-colors",
                                isConnected
                                  ? "border border-border-strong/80 bg-muted/40 text-foreground hover:bg-muted"
                                  : "bg-foreground text-background hover:opacity-90",
                              )}
                            >
                              <PlugIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                              {isConnected ? "Configure" : "Connect"}
                            </button>
                          </div>
                        )
                      })}
                    </div>

                    <ListPaginationBar
                      total={filteredDirectory.length}
                      shown={visibleDirectory.length}
                      pageSize={DIRECTORY_PAGE_SIZE}
                      itemLabel="connectors"
                      testId="directory-pagination"
                      onLoadMore={() => setDirLimit((n) => n + DIRECTORY_PAGE_SIZE)}
                    />
                  </>
                )}
              </section>
            </div>
          )}

          {/* TAB 2: Custom MCP */}
          {tab === "mcp" && (
            <div data-testid="tab-panel-custom-mcp" className="grid grid-cols-1 gap-5 lg:grid-cols-[380px_minmax(0,1fr)]">
              {/* Register MCP Form */}
              <section className="rounded-xl border border-border-strong/75 bg-card p-5 shadow-xs">
                <div className="flex items-center gap-2">
                  <ServerIcon className="size-4 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                  <h2 className="text-[14px] font-semibold text-foreground">Register Custom MCP Server</h2>
                </div>
                <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                  Connect an internal or third-party MCP server. Discovered tools default to Deny until explicitly granted in Agent Tools.
                </p>

                <form onSubmit={handleRegisterMcp} className="mt-4 space-y-3.5">
                  {mcpError && (
                    <p role="alert" className="rounded-lg border border-destructive/30 bg-danger-soft/60 px-3 py-2 text-[12px] text-destructive">
                      {mcpError}
                    </p>
                  )}

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="mcp-server-name" className="block text-[12px] font-semibold text-foreground">
                      Server name
                    </label>
                    <input
                      id="mcp-server-name"
                      type="text"
                      value={mcpName}
                      onChange={(e) => setMcpName(e.target.value)}
                      placeholder="e.g. Internal CRM MCP"
                      className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/60 px-3 text-[13px] text-foreground placeholder:text-muted-foreground outline-none focus:border-primary/60"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="mcp-server-url" className="block text-[12px] font-semibold text-foreground">
                      Endpoint URL (https://)
                    </label>
                    <input
                      id="mcp-server-url"
                      type="url"
                      value={mcpUrl}
                      onChange={(e) => setMcpUrl(e.target.value)}
                      placeholder="https://mcp.workoptional.com/sse"
                      className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/60 px-3 font-mono text-[12px] text-foreground placeholder:text-muted-foreground outline-none focus:border-primary/60"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <span className="block text-[12px] font-semibold text-foreground">Authentication</span>
                    <ListSelect
                      ariaLabel="MCP authentication mode"
                      testId="mcp-auth-select"
                      value={mcpAuth}
                      onChange={(v) => setMcpAuth(v as McpAuthKind)}
                      options={MCP_AUTH_OPTIONS}
                      className="w-full"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      data-testid="mcp-discover-btn"
                      onClick={handleDiscoverMcp}
                      className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-background/70 px-3 text-[12.5px] font-medium text-foreground hover:bg-muted"
                    >
                      Test &amp; Discover tools
                    </button>
                    <button
                      type="submit"
                      data-testid="mcp-register-btn"
                      className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3.5 text-[12.5px] font-semibold text-primary-foreground hover:bg-primary-hover"
                    >
                      <PlusIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
                      Register server
                    </button>
                  </div>

                  {mcpDiscovered && (
                    <div
                      data-testid="mcp-discovery-preview"
                      className="rounded-lg border border-border bg-muted/25 p-3 text-[12px]"
                    >
                      <div className="font-semibold text-foreground">
                        Discovered {mcpDiscovered.length} tools (Default: Deny)
                      </div>
                      <ul className="mt-2 space-y-1.5">
                        {mcpDiscovered.map((t) => (
                          <li key={t.name} className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11.5px] text-foreground">{t.name}</span>
                            <span className="rounded bg-card px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground ring-1 ring-border">
                              {t.risk} · Deny
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </form>
              </section>

              {/* Registered MCP Servers List */}
              <section className="overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs">
                <div className="border-b border-border/80 px-5 py-3.5">
                  <h2 className="text-[14px] font-semibold text-foreground">
                    Registered Company MCP Servers ({companyMcpServers.length})
                  </h2>
                  <p className="text-[12px] text-muted-foreground">
                    Default: Deny until assigned in Agent Tools.
                  </p>
                </div>

                {companyMcpServers.length === 0 ? (
                  <div className="px-5 py-12 text-center">
                    <ServerIcon className="mx-auto size-5 text-foreground/45" strokeWidth={1.75} aria-hidden="true" />
                    <p className="mt-2 text-[13px] font-medium text-foreground">No Custom MCP servers registered</p>
                    <p className="mt-1 text-[12px] text-muted-foreground">
                      Add an HTTPS endpoint on the left and run Test &amp; Discover to inspect available tools.
                    </p>
                  </div>
                ) : (
                  <ul className="divide-y divide-border/80">
                    {companyMcpServers.map((server) => (
                      <li key={server.id} data-testid={`mcp-server-${server.id}`} className="space-y-2.5 px-5 py-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="text-[14px] font-semibold text-foreground">{server.name}</span>
                            <span className="ml-2 rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                              {server.authKind}
                            </span>
                          </div>
                          <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                            <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                            Connected
                          </span>
                        </div>
                        <p className="font-mono text-[12px] text-muted-foreground">{server.endpointUrl}</p>
                        <div className="flex flex-wrap gap-1.5">
                          {server.discoveredTools.map((tool) => (
                            <span
                              key={tool.name}
                              className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/35 px-2 py-0.5 text-[11.5px]"
                            >
                              <span className="font-mono font-medium text-foreground">{tool.name}</span>
                              <span className="text-muted-foreground">({tool.risk} · Default: Deny)</span>
                            </span>
                          ))}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}

          {/* TAB 3: AI Providers (BYOK) */}
          {tab === "byok" && (
            <div data-testid="tab-panel-byok" className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
              {/* Model Registry Table */}
              <section className="overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs">
                <div className="border-b border-border/80 px-5 py-3.5">
                  <div className="flex items-center gap-2">
                    <CpuIcon className="size-4 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                    <h2 className="text-[14px] font-semibold text-foreground">Company Model Registry</h2>
                  </div>
                  <p className="mt-0.5 text-[12px] text-muted-foreground">
                    Models available in every Agent&apos;s Model selector. Raw API keys are write-only and never displayed after saving.
                  </p>
                </div>

                <ul className="divide-y divide-border/80">
                  {byokModels.map((entry) => (
                    <li
                      key={entry.id}
                      data-testid={`byok-model-${entry.id}`}
                      className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <ConnectorBrandIcon provider={entry.managed ? "deepseek" : entry.vendor} size={36} />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[14px] font-semibold text-foreground">{entry.label}</span>
                            {entry.isDefault && (
                              <span className="rounded-md bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                Workspace Default
                              </span>
                            )}
                            <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-foreground/80">
                              {BYOK_VENDOR_LABELS[entry.vendor]}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-muted-foreground">
                            <span className="font-mono text-foreground/80">
                              {entry.modelRef.id} · v{entry.modelRef.version}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{entry.keyStatus}</span>
                          </div>
                        </div>
                      </div>

                      {!entry.managed && (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={entry.enabled}
                          aria-label={`Toggle ${entry.label}`}
                          onClick={() => toggleByokModelEnabled(org.slug, entry.id)}
                          className={cn(
                            "relative inline-flex h-5.5 w-9.5 shrink-0 cursor-pointer items-center rounded-full border transition-colors",
                            entry.enabled
                              ? "border-foreground bg-foreground"
                              : "border-border-strong bg-border-strong/75",
                          )}
                        >
                          <span
                            className={cn(
                              "block size-4 rounded-full bg-background shadow-2xs transition-transform",
                              entry.enabled ? "translate-x-4.5" : "translate-x-0.5",
                            )}
                          />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </section>

              {/* Add BYOK Provider Form */}
              <section className="rounded-xl border border-border-strong/75 bg-card p-5 shadow-xs">
                <div className="flex items-center gap-2">
                  <KeyRoundIcon className="size-4 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                  <h2 className="text-[14px] font-semibold text-foreground">Add BYOK Provider</h2>
                </div>
                <p className="mt-1 text-[12px] text-muted-foreground">
                  Bring your own API key to add a provider to {org.name}&apos;s Model Registry.
                </p>

                <form onSubmit={handleAddByok} className="mt-4 space-y-3.5">
                  {byokError && (
                    <p role="alert" className="rounded-lg border border-destructive/30 bg-danger-soft/60 px-3 py-2 text-[12px] text-destructive">
                      {byokError}
                    </p>
                  )}

                  <div className="flex flex-col gap-1.5">
                    <span className="block text-[12px] font-semibold text-foreground">Provider</span>
                    <ListSelect
                      ariaLabel="BYOK provider vendor"
                      testId="byok-vendor-select"
                      value={byokVendor}
                      onChange={(val) => {
                        const v = val as Exclude<ByokProviderVendor, "managed">
                        setByokVendor(v)
                        setByokLabel(BYOK_MODEL_PLACEHOLDERS[v].label)
                        setByokModelId(BYOK_MODEL_PLACEHOLDERS[v].modelId)
                      }}
                      options={BYOK_VENDOR_OPTIONS}
                      className="w-full"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="byok-label" className="block text-[12px] font-semibold text-foreground">
                      Display name
                    </label>
                    <input
                      id="byok-label"
                      type="text"
                      value={byokLabel}
                      onChange={(e) => setByokLabel(e.target.value)}
                      className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/60 px-3 text-[13px] text-foreground outline-none focus:border-primary/60"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="byok-model-id" className="block text-[12px] font-semibold text-foreground">
                      Registry model ID
                    </label>
                    <input
                      id="byok-model-id"
                      type="text"
                      value={byokModelId}
                      onChange={(e) => setByokModelId(e.target.value)}
                      className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/60 px-3 font-mono text-[12px] text-foreground outline-none focus:border-primary/60"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="byok-api-key" className="block text-[12px] font-semibold text-foreground">
                      API Key (write-only)
                    </label>
                    <input
                      id="byok-api-key"
                      type="password"
                      autoComplete="off"
                      value={byokApiKey}
                      onChange={(e) => setByokApiKey(e.target.value)}
                      placeholder="sk-…"
                      className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/60 px-3 font-mono text-[12px] text-foreground placeholder:text-muted-foreground outline-none focus:border-primary/60"
                    />
                  </div>

                  {byokVendor === "custom" && (
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="byok-endpoint" className="block text-[12px] font-semibold text-foreground">
                        Base URL
                      </label>
                      <input
                        id="byok-endpoint"
                        type="url"
                        value={byokEndpoint}
                        onChange={(e) => setByokEndpoint(e.target.value)}
                        placeholder="https://api.example.com/v1"
                        className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/60 px-3 font-mono text-[12px] text-foreground outline-none focus:border-primary/60"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    data-testid="byok-save-btn"
                    className="inline-flex h-8.5 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-[12.5px] font-semibold text-primary-foreground hover:bg-primary-hover"
                  >
                    <PlusIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
                    Save to Registry
                  </button>
                </form>
              </section>
            </div>
          )}
        </div>
      </div>

      {/* Connect Directory Modal */}
      {connectingItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="connect-dir-title"
          data-testid="connect-directory-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-md overflow-hidden rounded-xl border border-border-strong bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
              <h2 id="connect-dir-title" className="text-[15px] font-semibold text-foreground">
                Connect {connectingItem.name}
              </h2>
              <button
                type="button"
                aria-label="Close connect dialog"
                onClick={() => setConnectingItem(null)}
                className="grid size-7 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <XIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleConfirmConnect} className="space-y-4 p-5">
              <dl className="space-y-1.5 rounded-lg border border-border bg-muted/25 p-3 text-[12px]">
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Vault scope</dt>
                  <dd className="font-medium text-foreground">Company Vault</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Adapter</dt>
                  <dd className="font-medium text-foreground">{adapterLabel(connectingItem.adapter)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Capabilities</dt>
                  <dd className="truncate font-mono text-[11px] text-foreground">
                    {connectingItem.capabilities.join(", ")}
                  </dd>
                </div>
              </dl>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="connect-account-label" className="block text-[12.5px] font-semibold text-foreground">
                  Account label
                </label>
                <input
                  id="connect-account-label"
                  type="text"
                  value={accountLabelInput}
                  onChange={(e) => setAccountLabelInput(e.target.value)}
                  className="h-9 w-full rounded-lg border border-border-strong/80 bg-background/60 px-3 text-[13px] text-foreground outline-none focus:border-primary/60"
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-border pt-3.5">
                <button
                  type="button"
                  onClick={() => setConnectingItem(null)}
                  className="inline-flex h-8.5 cursor-pointer items-center rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] font-medium text-foreground hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid="confirm-connect-btn"
                  className="inline-flex h-8.5 cursor-pointer items-center rounded-lg bg-primary px-4 text-[12.5px] font-semibold text-primary-foreground hover:bg-primary-hover"
                >
                  Authorize &amp; Connect
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Safe Disconnect Guard Modal */}
      {blockedDisconnect && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="disconnect-guard-title"
          data-testid="disconnect-guard-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-md overflow-hidden rounded-xl border border-border-strong bg-card shadow-xl">
            <div className="flex items-center gap-2 border-b border-border px-5 py-3.5">
              <ShieldAlertIcon className="size-4 text-destructive" strokeWidth={1.75} aria-hidden="true" />
              <h2 id="disconnect-guard-title" className="text-[15px] font-semibold text-foreground">
                {blockedDisconnect.connector.name} is currently in use
              </h2>
            </div>
            <div className="space-y-3 p-5 text-[13px]">
              <p className="text-foreground/85">
                Disconnecting this Company Connector will interrupt the following active references:
              </p>
              <ul className="divide-y divide-border/70 rounded-lg border border-border bg-muted/25">
                {blockedDisconnect.blockedBy.map((ref) => (
                  <li key={ref.id} className="px-3 py-2 text-[12.5px] font-medium text-foreground">
                    {ref.label}
                  </li>
                ))}
              </ul>
              <div className="flex items-center justify-end gap-2 border-t border-border pt-3.5">
                <button
                  type="button"
                  onClick={() => setBlockedDisconnect(null)}
                  className="inline-flex h-8.5 cursor-pointer items-center rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] font-medium text-foreground hover:bg-muted"
                >
                  Keep connected
                </button>
                <button
                  type="button"
                  data-testid="force-disconnect-btn"
                  onClick={handleForceDisconnect}
                  className="inline-flex h-8.5 cursor-pointer items-center rounded-lg bg-destructive px-3.5 text-[12.5px] font-semibold text-white hover:bg-destructive/90"
                >
                  Force disconnect
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
