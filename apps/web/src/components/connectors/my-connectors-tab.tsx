"use client"

import * as React from "react"
import {
  CheckCircle2Icon,
  LockIcon,
  PlugIcon,
  PlusIcon,
  RefreshCwIcon,
  ServerIcon,
  UnplugIcon,
  XIcon,
} from "lucide-react"
import {
  CONNECTOR_DIRECTORY,
  connectFromDirectory,
  disconnectConnector,
  isValidMcpEndpointUrl,
  reconnectConnector,
  registerMcpServer,
  type ConnectorDirectoryItem,
  type ConnectorRecord,
  type McpAuthKind,
} from "../../lib/connectors"
import { cn } from "../../lib/utils"
import { ListSearchInput, ListSelect } from "../shell/list-controls"
import { ConnectorBrandIcon } from "./connector-brand-icon"
import {
  adapterLabel,
  discoverMcpToolsPreview,
  healthMeta,
  useOrgConnectors,
} from "./connectors-helpers"

const RECOMMENDED_PERSONAL_IDS = ["gmail", "telegram", "github", "google_calendar"] as const

const PERSONAL_MCP_AUTH_OPTIONS = [
  { value: "none", label: "None" },
  { value: "bearer", label: "Bearer token" },
  { value: "oauth", label: "OAuth 2.0" },
  { value: "api_key", label: "API Key" },
] as const

export function MyConnectorsTab({ orgSlug }: { orgSlug: string }) {
  const snapshot = useOrgConnectors(orgSlug)
  const [query, setQuery] = React.useState("")
  const [notice, setNotice] = React.useState<string | null>(null)
  const [connecting, setConnecting] = React.useState<ConnectorDirectoryItem | null>(null)
  const [accountLabel, setAccountLabel] = React.useState("")

  // Personal MCP form
  const [showMcpForm, setShowMcpForm] = React.useState(false)
  const [mcpName, setMcpName] = React.useState("")
  const [mcpUrl, setMcpUrl] = React.useState("")
  const [mcpAuth, setMcpAuth] = React.useState<McpAuthKind>("bearer")
  const [mcpError, setMcpError] = React.useState<string | null>(null)

  const personalMcp = React.useMemo(
    () => snapshot.customMcp.filter((s) => s.scope === "personal"),
    [snapshot.customMcp],
  )

  const connectedProviders = React.useMemo(
    () => new Set(snapshot.personal.map((c) => c.providerId)),
    [snapshot.personal],
  )

  const directoryItems = React.useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = CONNECTOR_DIRECTORY.filter((item) => {
      if (!q) return true
      return `${item.name} ${item.category} ${item.description}`.toLowerCase().includes(q)
    })
    return [...list].sort((a, b) => {
      const aRec = RECOMMENDED_PERSONAL_IDS.includes(a.providerId as (typeof RECOMMENDED_PERSONAL_IDS)[number]) ? 0 : 1
      const bRec = RECOMMENDED_PERSONAL_IDS.includes(b.providerId as (typeof RECOMMENDED_PERSONAL_IDS)[number]) ? 0 : 1
      if (aRec !== bRec) return aRec - bRec
      return a.name.localeCompare(b.name)
    })
  }, [query])

  const handleConnect = (e: React.FormEvent) => {
    e.preventDefault()
    if (!connecting) return
    const rec = connectFromDirectory(
      orgSlug,
      "personal",
      connecting.providerId,
      accountLabel.trim() || `Personal ${connecting.name}`,
    )
    setConnecting(null)
    setAccountLabel("")
    setNotice(`Connected personal ${rec.name} (${rec.accountLabel}). Strictly private to your account.`)
  }

  const handleDisconnect = (connector: ConnectorRecord) => {
    const res = disconnectConnector(orgSlug, connector.id, { force: true })
    if (res.ok) {
      setNotice(`Disconnected personal ${connector.name}.`)
    }
  }

  const handleRegisterPersonalMcp = (e: React.FormEvent) => {
    e.preventDefault()
    setMcpError(null)
    if (!isValidMcpEndpointUrl(mcpUrl)) {
      setMcpError("Enter a valid https:// URL (http://localhost allowed for local dev).")
      return
    }
    try {
      const tools = discoverMcpToolsPreview(mcpName, mcpUrl)
      const server = registerMcpServer(orgSlug, "personal", {
        name: mcpName,
        endpointUrl: mcpUrl,
        authKind: mcpAuth,
        discoveredTools: tools,
      })
      setMcpName("")
      setMcpUrl("")
      setShowMcpForm(false)
      setNotice(`Registered personal MCP server "${server.name}" (Default: Deny).`)
    } catch (err) {
      setMcpError(err instanceof Error ? err.message : "Could not register personal MCP server.")
    }
  }

  return (
    <div data-testid="my-connectors-tab" className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      {/* Zero-Trust Personal Connector Policy */}
      <div
        data-testid="personal-connector-policy"
        className="flex items-start gap-2.5 rounded-xl border border-border-strong/75 bg-card px-4 py-3 text-[12.5px] text-foreground/85 shadow-2xs"
      >
        <LockIcon className="mt-0.5 size-4 shrink-0 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
        <p className="leading-relaxed">
          Personal Connectors are strictly private to you. Your Personal Assistant (Ikigai) can use them directly; Company Agents require your explicit One-time Grant per run.
        </p>
      </div>

      {notice && (
        <div
          role="status"
          data-testid="my-connectors-notice"
          className="flex items-center justify-between gap-3 rounded-lg border border-border-strong/75 bg-card px-3.5 py-2 text-[12.5px] text-foreground shadow-2xs"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2Icon className="size-3.5 shrink-0 text-emerald-600" strokeWidth={1.75} aria-hidden="true" />
            {notice}
          </span>
          <button
            type="button"
            aria-label="Dismiss personal connector notice"
            onClick={() => setNotice(null)}
            className="cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Connected Personal Connectors */}
      <section className="overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs">
        <div className="border-b border-border/80 px-5 py-3.5">
          <h2 className="text-[14px] font-semibold text-foreground">
            Connected to your account ({snapshot.personal.length})
          </h2>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            Used by Ikigai and your personal notification delivery rules. Never visible to other teammates.
          </p>
        </div>

        {snapshot.personal.length === 0 ? (
          <p className="px-5 py-6 text-[13px] text-muted-foreground">
            No personal connectors linked yet. Connect Gmail, Telegram (for personal alerts), or GitHub below.
          </p>
        ) : (
          <ul className="divide-y divide-border/80">
            {snapshot.personal.map((conn) => {
              const hMeta = healthMeta(conn.status)
              return (
                <li
                  key={conn.id}
                  data-testid={`personal-connector-${conn.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <ConnectorBrandIcon provider={conn.providerId} size={34} />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[13.5px] font-semibold text-foreground">{conn.name}</span>
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium",
                            hMeta.badge,
                          )}
                        >
                          <span className={cn("size-1.5 rounded-full", hMeta.dot)} aria-hidden="true" />
                          {hMeta.label}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[12px] text-muted-foreground">
                        {conn.accountLabel} · {adapterLabel(conn.adapter)} · Private
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {conn.status !== "connected" && (
                      <button
                        type="button"
                        onClick={() => {
                          reconnectConnector(orgSlug, conn.id)
                          setNotice(`Reconnected personal ${conn.name}.`)
                        }}
                        className="inline-flex h-7.5 cursor-pointer items-center gap-1 rounded-md bg-primary px-2.5 text-[12px] font-semibold text-primary-foreground hover:bg-primary-hover"
                      >
                        <RefreshCwIcon className="size-3" strokeWidth={2} aria-hidden="true" />
                        Reconnect
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid={`personal-disconnect-${conn.id}`}
                      onClick={() => handleDisconnect(conn)}
                      className="inline-flex h-7.5 cursor-pointer items-center gap-1 rounded-md border border-border-strong/80 bg-background/70 px-2.5 text-[12px] font-medium text-muted-foreground hover:border-destructive/40 hover:text-destructive"
                    >
                      <UnplugIcon className="size-3" strokeWidth={1.75} aria-hidden="true" />
                      Disconnect
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {/* Personal Directory */}
      <section className="overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border/80 px-5 py-3.5">
          <div>
            <h2 className="text-[14px] font-semibold text-foreground">Connect a personal app</h2>
            <p className="text-[12px] text-muted-foreground">Recommended: Gmail, Telegram (alerts), GitHub.</p>
          </div>
          <ListSearchInput
            ariaLabel="Search personal connectors"
            testId="personal-directory-search"
            value={query}
            onChange={setQuery}
            placeholder="Search apps…"
            className="w-full sm:w-48"
          />
        </div>

        <ul className="divide-y divide-border/80">
          {directoryItems.slice(0, 6).map((item) => {
            const isConnected = connectedProviders.has(item.providerId)
            return (
              <li
                key={item.providerId}
                data-testid={`personal-dir-${item.providerId}`}
                className="flex items-center justify-between gap-3 px-5 py-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <ConnectorBrandIcon provider={item.providerId} size={32} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[13px] font-semibold text-foreground">{item.name}</span>
                      <span className="text-[11px] text-muted-foreground">· {adapterLabel(item.adapter)}</span>
                    </div>
                    <p className="truncate text-[12px] text-muted-foreground">{item.description}</p>
                  </div>
                </div>
                <button
                  type="button"
                  data-testid={`personal-connect-btn-${item.providerId}`}
                  onClick={() => {
                    setConnecting(item)
                    setAccountLabel(
                      item.providerId === "gmail"
                        ? "you@gmail.com"
                        : item.providerId === "telegram"
                          ? "@your_telegram_alerts"
                          : `Personal ${item.name}`,
                    )
                  }}
                  className={cn(
                    "inline-flex h-7.5 shrink-0 cursor-pointer items-center gap-1 rounded-md px-2.5 text-[12px] font-medium transition-colors",
                    isConnected
                      ? "border border-border-strong/80 bg-muted/40 text-foreground hover:bg-muted"
                      : "bg-foreground text-background hover:opacity-90",
                  )}
                >
                  <PlugIcon className="size-3" strokeWidth={1.75} aria-hidden="true" />
                  {isConnected ? "Update" : "Connect"}
                </button>
              </li>
            )
          })}
        </ul>
      </section>

      {/* Personal Custom MCP */}
      <section className="overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <ServerIcon className="size-4 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
            <h2 className="text-[14px] font-semibold text-foreground">
              Personal Custom MCP ({personalMcp.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setShowMcpForm((o) => !o)}
            className="inline-flex h-7.5 cursor-pointer items-center gap-1 rounded-md border border-border-strong/80 bg-background/70 px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
          >
            <PlusIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
            {showMcpForm ? "Close" : "Add personal MCP"}
          </button>
        </div>

        {showMcpForm && (
          <form onSubmit={handleRegisterPersonalMcp} className="space-y-3 border-b border-border/80 bg-muted/20 p-5">
            {mcpError && (
              <p role="alert" className="rounded-md border border-destructive/30 bg-danger-soft/60 px-3 py-2 text-[12px] text-destructive">
                {mcpError}
              </p>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="text"
                aria-label="Personal MCP name"
                value={mcpName}
                onChange={(e) => setMcpName(e.target.value)}
                placeholder="Server name (e.g. Obsidian Local)"
                className="h-8.5 rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] text-foreground outline-none focus:border-primary/60"
              />
              <ListSelect
                ariaLabel="Personal MCP auth"
                value={mcpAuth}
                onChange={(v) => setMcpAuth(v as McpAuthKind)}
                options={PERSONAL_MCP_AUTH_OPTIONS}
                className="w-full"
              />
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="url"
                aria-label="Personal MCP endpoint"
                value={mcpUrl}
                onChange={(e) => setMcpUrl(e.target.value)}
                placeholder="https://mcp.example.com/sse or http://localhost:3333"
                className="h-8.5 flex-1 rounded-lg border border-border-strong/80 bg-card px-3 font-mono text-[12px] text-foreground outline-none focus:border-primary/60"
              />
              <button
                type="submit"
                className="inline-flex h-8.5 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-primary px-3.5 text-[12.5px] font-semibold text-primary-foreground hover:bg-primary-hover"
              >
                Save MCP
              </button>
            </div>
          </form>
        )}

        {personalMcp.length === 0 ? (
          <p className="px-5 py-4 text-[12.5px] text-muted-foreground">
            No personal MCP servers added. Tools default to Deny and stay private to your account.
          </p>
        ) : (
          <ul className="divide-y divide-border/80">
            {personalMcp.map((srv) => (
              <li key={srv.id} className="px-5 py-3 text-[12.5px]">
                <div className="font-semibold text-foreground">{srv.name}</div>
                <div className="font-mono text-[11.5px] text-muted-foreground">{srv.endpointUrl}</div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Connect Personal Modal */}
      {connecting && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="connect-personal-title"
          data-testid="connect-personal-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-md overflow-hidden rounded-xl border border-border-strong bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
              <h3 id="connect-personal-title" className="text-[15px] font-semibold text-foreground">
                Connect personal {connecting.name}
              </h3>
              <button
                type="button"
                aria-label="Close personal connect modal"
                onClick={() => setConnecting(null)}
                className="grid size-7 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <XIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleConnect} className="space-y-4 p-5">
              <p className="text-[12.5px] leading-relaxed text-muted-foreground">
                Stored in your Private Personal Vault ({adapterLabel(connecting.adapter)}). Company Agents cannot read or call this connector without your One-time Grant.
              </p>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="personal-account-label" className="block text-[12.5px] font-semibold text-foreground">
                  Account label
                </label>
                <input
                  id="personal-account-label"
                  type="text"
                  value={accountLabel}
                  onChange={(e) => setAccountLabel(e.target.value)}
                  className="h-9 w-full rounded-lg border border-border-strong/80 bg-background/60 px-3 text-[13px] text-foreground outline-none focus:border-primary/60"
                />
              </div>
              <div className="flex items-center justify-end gap-2 border-t border-border pt-3.5">
                <button
                  type="button"
                  onClick={() => setConnecting(null)}
                  className="inline-flex h-8.5 cursor-pointer items-center rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] font-medium text-foreground hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid="confirm-personal-connect-btn"
                  className="inline-flex h-8.5 cursor-pointer items-center rounded-lg bg-primary px-4 text-[12.5px] font-semibold text-primary-foreground hover:bg-primary-hover"
                >
                  Connect privately
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
