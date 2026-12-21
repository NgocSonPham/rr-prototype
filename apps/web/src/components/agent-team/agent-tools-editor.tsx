"use client"

import * as React from "react"
import { AlertTriangleIcon, ClockIcon, PlusIcon, ShieldCheckIcon, Trash2Icon, WrenchIcon, XIcon } from "lucide-react"
import { TOOL_SERVERS, toolDef } from "../../lib/agent-config"
import { cn } from "../../lib/utils"
import type { AgentToolConfig, AgentToolExecution, AgentToolPermission } from "./agent-studio-types"

const ASYNC_TOOL_IDS = new Set(["media.generate", "video.render", "web.audit"])

export function resolveToolExecution(tool: Pick<AgentToolConfig, "id" | "execution">): AgentToolExecution {
  if (tool.execution) return tool.execution
  return ASYNC_TOOL_IDS.has(tool.id) ? "async" : "sync"
}

type ToolCatalogMeta = {
  id: string
  server: string
  desc: string
  risk: "read" | "write" | "publish"
}

const EXTRA_TOOL_CATALOG: readonly ToolCatalogMeta[] = [
  {
    id: "brain.search",
    server: "Company Brain",
    desc: "Search Company Brain notes, voice rules, and reference files.",
    risk: "read",
  },
  {
    id: "media.generate",
    server: "Media",
    desc: "Generate a draft image or visual concept for review.",
    risk: "write",
  },
  {
    id: "content.publish",
    server: "Publishing",
    desc: "Publish approved content to a connected channel.",
    risk: "publish",
  },
  {
    id: "plan.run",
    server: "Crew (built in)",
    desc: "Kick off an approved multi-agent campaign plan.",
    risk: "publish",
  },
]

export function resolveStudioToolMeta(id: string): ToolCatalogMeta {
  const extra = EXTRA_TOOL_CATALOG.find((t) => t.id === id)
  if (extra) return extra
  const def = toolDef(id)
  return {
    id,
    server: def.server.name,
    desc: def.desc,
    risk: def.risk ?? "read",
  }
}

export function getAllCatalogTools(): ToolCatalogMeta[] {
  const seen = new Set<string>()
  const out: ToolCatalogMeta[] = []
  for (const item of EXTRA_TOOL_CATALOG) {
    seen.add(item.id)
    out.push(item)
  }
  for (const server of TOOL_SERVERS) {
    for (const tool of server.tools) {
      if (seen.has(tool.name)) continue
      seen.add(tool.name)
      out.push({
        id: tool.name,
        server: server.name,
        desc: tool.desc,
        risk: tool.risk ?? "read",
      })
    }
  }
  return out
}

export function AgentToolsEditor({
  tools,
  onChangeTools,
}: {
  tools: readonly AgentToolConfig[]
  onChangeTools: (updater: (prev: AgentToolConfig[]) => AgentToolConfig[]) => void
}) {
  const [pickerOpen, setPickerOpen] = React.useState(false)
  const [search, setSearch] = React.useState("")

  const grouped = React.useMemo(() => {
    const map = new Map<string, Array<{ config: AgentToolConfig; meta: ToolCatalogMeta }>>()
    for (const tool of tools) {
      const meta = resolveStudioToolMeta(tool.id)
      const bucket = map.get(meta.server) ?? []
      bucket.push({ config: tool, meta })
      map.set(meta.server, bucket)
    }
    return [...map.entries()]
  }, [tools])

  const attachedIds = React.useMemo(() => new Set(tools.map((t) => t.id)), [tools])
  const availableToAdd = React.useMemo(() => {
    const q = search.trim().toLowerCase()
    return getAllCatalogTools().filter((t) => {
      if (attachedIds.has(t.id)) return false
      if (!q) return true
      return `${t.id} ${t.server} ${t.desc}`.toLowerCase().includes(q)
    })
  }, [attachedIds, search])

  const setPermission = (id: string, permission: AgentToolPermission) => {
    onChangeTools((prev) => prev.map((t) => (t.id === id ? { ...t, permission } : t)))
  }

  const addTool = (meta: ToolCatalogMeta) => {
    const defaultPermission: AgentToolPermission = meta.risk === "read" ? "allow" : "ask"
    onChangeTools((prev) => [...prev, { id: meta.id, permission: defaultPermission }])
    setPickerOpen(false)
    setSearch("")
  }

  const removeTool = (id: string) => {
    onChangeTools((prev) => prev.filter((t) => t.id !== id))
  }

  return (
    <div id="agent-panel-tools" role="tabpanel" aria-labelledby="agent-tab-tools" className="flex flex-col gap-4">
      {/* Policy precedence & Add tool bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-strong/75 bg-card px-5 py-3.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] text-muted-foreground">
          <ShieldCheckIcon className="size-4 shrink-0 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
          <span className="font-medium text-foreground">Default: Deny · Precedence: Deny &gt; Ask (GO) &gt; Allow</span>
          <span aria-hidden="true">·</span>
          <span>MCP &amp; Composio OAuth connectors</span>
        </div>

        <button
          type="button"
          onClick={() => setPickerOpen((o) => !o)}
          className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-background/70 px-3 text-[12.5px] font-medium text-foreground transition-colors hover:bg-muted"
        >
          <PlusIcon className="size-3.5 text-foreground/70" strokeWidth={1.75} aria-hidden="true" />
          Add tool
        </button>
      </div>

      {pickerOpen && (
        <div
          data-testid="add-tool-panel"
          className="rounded-xl border border-border-strong bg-card p-4 shadow-sm space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[13px] font-semibold text-foreground">Attach a tool from catalog</h2>
            <button
              type="button"
              aria-label="Close tool picker"
              onClick={() => setPickerOpen(false)}
              className="grid size-6 cursor-pointer place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <XIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
          <input
            type="search"
            aria-label="Filter catalog tools"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tools by name or connector…"
            className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/60 px-3 text-[12.5px] text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:bg-card focus:outline-none"
          />
          {availableToAdd.length === 0 ? (
            <p className="py-3 text-center text-[12.5px] text-muted-foreground">No additional matching tools.</p>
          ) : (
            <ul className="max-h-56 divide-y divide-border/70 overflow-y-auto rounded-lg border border-border">
              {availableToAdd.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2">
                      <span className="font-mono text-[12px] font-medium text-foreground">{item.id}</span>
                      <span className="text-[11.5px] text-muted-foreground">{item.server}</span>
                    </div>
                    <p className="text-[12px] text-muted-foreground">{item.desc}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => addTool(item)}
                    className="inline-flex h-7 shrink-0 cursor-pointer items-center rounded-md border border-border-strong/80 bg-card px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
                  >
                    Attach
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {grouped.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border-strong bg-card px-6 py-10 text-center shadow-xs">
          <WrenchIcon className="mx-auto size-5 text-foreground/60" strokeWidth={1.75} aria-hidden="true" />
          <p className="mt-2.5 text-[13.5px] font-medium text-foreground">No tools attached</p>
          <p className="mt-1 text-[12.5px] text-muted-foreground">
            All tool actions default to Deny until explicitly attached here.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {grouped.map(([serverName, rows]) => (
            <section
              key={serverName}
              className="rounded-xl border border-border-strong/75 bg-card shadow-xs"
            >
              <div className="flex items-center justify-between border-b border-border/80 px-5 py-2.5">
                <h2 className="text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {serverName}
                </h2>
                <span className="text-[11.5px] text-muted-foreground">Permission</span>
              </div>
              <ul className="divide-y divide-border/70">
                {rows.map(({ config, meta }) => {
                  const isPublishRisk = meta.risk === "publish"
                  const isAsync = resolveToolExecution(config) === "async"
                  const showGoBadge = isPublishRisk && config.permission === "ask"
                  const showAllowCaution = isPublishRisk && config.permission === "allow"
                  return (
                    <li
                      key={config.id}
                      data-testid={`tool-row-${config.id}`}
                      className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <WrenchIcon
                          className="mt-0.5 size-4 shrink-0 text-foreground/65"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[12.5px] font-medium text-foreground">{config.id}</span>
                            {isAsync && (
                              <span
                                data-testid={`tool-async-${config.id}`}
                                title="Runs asynchronously without holding the chat slot; progress tracked in Runs & Traces."
                                className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/70 px-1.5 py-0.5 text-[11px] font-medium text-foreground/75"
                              >
                                <ClockIcon className="size-3 text-foreground/60" strokeWidth={1.75} aria-hidden="true" />
                                Async job
                              </span>
                            )}
                            {isPublishRisk && (
                              <span className="text-[11.5px] text-muted-foreground">Publish · GO required</span>
                            )}
                            {showGoBadge && (
                              <span className="rounded-md bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                                GO approval
                              </span>
                            )}
                          </div>
                          <p className="text-[12.5px] text-foreground/80">{meta.desc}</p>
                          {showAllowCaution && (
                            <p
                              data-testid={`tool-caution-${config.id}`}
                              className="inline-flex items-center gap-1.5 pt-0.5 text-[12px] font-medium text-amber-700 dark:text-amber-400"
                            >
                              <AlertTriangleIcon className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                              <span>Allow bypasses human GO approval for external publish actions.</span>
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <div
                          role="radiogroup"
                          aria-label={`Permission for ${config.id}`}
                          className="inline-flex items-center rounded-lg border border-border-strong/75 bg-muted/40 p-0.5"
                        >
                          {(
                            [
                              { id: "allow", label: "Allow" },
                              { id: "ask", label: "Ask" },
                              { id: "deny", label: "Deny" },
                            ] as const
                          ).map((opt) => {
                            const active = config.permission === opt.id
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                onClick={() => setPermission(config.id, opt.id)}
                                className={cn(
                                  "h-7 cursor-pointer rounded-md px-2.5 text-[12px] font-medium transition-colors",
                                  "outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/35",
                                  active
                                    ? opt.id === "deny"
                                      ? "bg-destructive text-primary-foreground shadow-2xs"
                                      : opt.id === "ask"
                                        ? "bg-card text-amber-700 shadow-2xs dark:text-amber-400"
                                        : "bg-card text-foreground shadow-2xs"
                                    : "text-muted-foreground hover:text-foreground",
                                )}
                              >
                                {opt.label}
                              </button>
                            )
                          })}
                        </div>

                        <button
                          type="button"
                          aria-label={`Remove tool ${config.id}`}
                          onClick={() => removeTool(config.id)}
                          className="grid size-7 cursor-pointer place-items-center rounded-md text-muted-foreground transition-colors hover:bg-danger-soft hover:text-destructive"
                        >
                          <Trash2Icon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
