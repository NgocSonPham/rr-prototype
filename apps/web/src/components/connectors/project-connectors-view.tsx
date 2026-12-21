"use client"

import * as React from "react"
import {
  AlertTriangleIcon,
  ArrowUpRightIcon,
  CheckCircle2Icon,
  LockIcon,
  PlugIcon,
  ShieldCheckIcon,
  UserIcon,
  XIcon,
} from "lucide-react"
import type { Company, EntryProject } from "../../lib/entry-path"
import { CONNECTOR_DIRECTORY, type ConnectorRecord } from "../../lib/connectors"
import { clearPinScreenContext, publishPinScreenContext } from "../../lib/pin-widget"
import { cn } from "../../lib/utils"
import {
  ListFilterPopover,
  ListSearchInput,
  type ListFilterGroup,
} from "../shell/list-controls"
import { ConnectorBrandIcon } from "./connector-brand-icon"
import { adapterLabel, healthMeta, useOrgConnectors } from "./connectors-helpers"

const STORAGE_PREFIX = "rr.project.connectors.v1."

type ProjectConnectorStatusFilter = "bound" | "unbound"

const PROJECT_CONNECTOR_TABS: ReadonlyArray<{ id: "all" | ProjectConnectorStatusFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "bound", label: "Bound" },
  { id: "unbound", label: "Not bound" },
]

const PROVIDER_CATEGORY = new Map(CONNECTOR_DIRECTORY.map((item) => [item.providerId, item.category]))

type BindingMap = Record<string, boolean>

const memoryCache = new Map<string, BindingMap>()
const serverSnapshot: BindingMap = {}
const listeners = new Map<string, Set<() => void>>()

function bindingKey(orgSlug: string, projectId: string): string {
  return `${orgSlug}:${projectId}`
}

function notify(key: string): void {
  const set = listeners.get(key)
  if (!set) return
  for (const fn of set) fn()
}

function readBindings(orgSlug: string, projectId: string): BindingMap {
  const key = bindingKey(orgSlug, projectId)
  const cached = memoryCache.get(key)
  if (cached) return cached

  let loaded: BindingMap = {}
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${key}`)
      if (raw) {
        const parsed = JSON.parse(raw) as unknown
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          loaded = parsed as BindingMap
        }
      }
    } catch {
      /* ignore corrupt storage */
    }
  }
  memoryCache.set(key, loaded)
  return loaded
}

export function toggleProjectConnectorBinding(
  orgSlug: string,
  projectId: string,
  connectorId: string,
  currentlyBound: boolean,
): boolean {
  const key = bindingKey(orgSlug, projectId)
  const current = readBindings(orgSlug, projectId)
  const nextVal = !currentlyBound
  const next: BindingMap = { ...current, [connectorId]: nextVal }
  memoryCache.set(key, next)
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(next))
    } catch {
      /* ignore quota */
    }
  }
  notify(key)
  return nextVal
}

export function resetProjectConnectorBindingsForTests(orgSlug?: string, projectId?: string): void {
  if (orgSlug && projectId) {
    const key = bindingKey(orgSlug, projectId)
    memoryCache.delete(key)
    notify(key)
    return
  }
  memoryCache.clear()
}

export function useProjectConnectorBindings(orgSlug: string, projectId: string): BindingMap {
  const key = bindingKey(orgSlug, projectId)
  return React.useSyncExternalStore(
    React.useCallback(
      (cb) => {
        let set = listeners.get(key)
        if (!set) {
          set = new Set()
          listeners.set(key, set)
        }
        set.add(cb)
        return () => {
          set?.delete(cb)
        }
      },
      [key],
    ),
    () => readBindings(orgSlug, projectId),
    () => serverSnapshot,
  )
}

export function isConnectorBoundToProject(bindings: BindingMap, connectorId: string): boolean {
  if (Object.prototype.hasOwnProperty.call(bindings, connectorId)) {
    return Boolean(bindings[connectorId])
  }
  // Connected Company Connectors default to available/bound until explicitly unbound
  return true
}

export function ProjectConnectorsView({
  org,
  project,
  onOpenAccount,
}: {
  org: Company
  project: EntryProject
  onOpenAccount?: () => void
}) {
  const canEdit = org.canCreate || ["owner", "admin"].includes(project.role)
  const snapshot = useOrgConnectors(org.slug)
  const bindings = useProjectConnectorBindings(org.slug, project.id)
  const [notice, setNotice] = React.useState<string | null>(null)
  const [query, setQuery] = React.useState("")
  const [statusFilters, setStatusFilters] = React.useState<ProjectConnectorStatusFilter[]>([])
  const [categoryFilters, setCategoryFilters] = React.useState<string[]>([])

  const boundCount = snapshot.company.filter((c) => isConnectorBoundToProject(bindings, c.id)).length
  const expiredCount = snapshot.company.filter(
    (c) => c.status === "token_expired" || c.status === "error",
  ).length

  const statusForConnector = React.useCallback(
    (conn: ConnectorRecord): ProjectConnectorStatusFilter =>
      isConnectorBoundToProject(bindings, conn.id) ? "bound" : "unbound",
    [bindings],
  )

  const categoryForConnector = React.useCallback(
    (conn: ConnectorRecord): string => PROVIDER_CATEGORY.get(conn.providerId) ?? adapterLabel(conn.adapter),
    [],
  )

  const statusCounts = React.useMemo(() => {
    const counts: Record<ProjectConnectorStatusFilter, number> = { bound: 0, unbound: 0 }
    for (const conn of snapshot.company) counts[statusForConnector(conn)] += 1
    return counts
  }, [snapshot.company, statusForConnector])

  const categoryCounts = React.useMemo(() => {
    const counts: Record<string, number> = {}
    for (const conn of snapshot.company) {
      const category = categoryForConnector(conn)
      counts[category] = (counts[category] ?? 0) + 1
    }
    return counts
  }, [snapshot.company, categoryForConnector])

  const toggleStatusFilter = React.useCallback((status: ProjectConnectorStatusFilter) => {
    setStatusFilters((prev) =>
      prev.includes(status) ? prev.filter((item) => item !== status) : [...prev, status],
    )
  }, [])

  const toggleCategoryFilter = React.useCallback((category: string) => {
    setCategoryFilters((prev) =>
      prev.includes(category) ? prev.filter((item) => item !== category) : [...prev, category],
    )
  }, [])

  const resetConnectorFilters = React.useCallback(() => {
    setStatusFilters([])
    setCategoryFilters([])
    setQuery("")
  }, [])

  const connectorFilterGroups = React.useMemo<ListFilterGroup[]>(
    () => [
      {
        id: "status",
        label: "Status",
        value: "all",
        multi: true,
        selectedValues: statusFilters,
        onToggleValue: (value) => toggleStatusFilter(value as ProjectConnectorStatusFilter),
        onClearGroup: () => setStatusFilters([]),
        options: [
          { value: "bound", label: "Bound", count: statusCounts.bound },
          { value: "unbound", label: "Not bound", count: statusCounts.unbound },
        ],
      },
      {
        id: "category",
        label: "Category",
        value: "all",
        multi: true,
        selectedValues: categoryFilters,
        onToggleValue: (value) => toggleCategoryFilter(value),
        onClearGroup: () => setCategoryFilters([]),
        options: Object.keys(categoryCounts)
          .sort((a, b) => a.localeCompare(b))
          .map((category) => ({
            value: category,
            label: category,
            count: categoryCounts[category] ?? 0,
          })),
      },
    ],
    [statusFilters, categoryFilters, statusCounts, categoryCounts, toggleStatusFilter, toggleCategoryFilter],
  )

  const activeConnectorFilterCount = statusFilters.length + categoryFilters.length

  const filteredCompany = React.useMemo(() => {
    const q = query.trim().toLowerCase()
    return snapshot.company.filter((conn) => {
      if (statusFilters.length > 0 && !statusFilters.includes(statusForConnector(conn))) return false
      if (categoryFilters.length > 0 && !categoryFilters.includes(categoryForConnector(conn))) return false
      if (!q) return true
      const hay = `${conn.name} ${conn.accountLabel} ${conn.providerId} ${adapterLabel(conn.adapter)} ${categoryForConnector(conn)}`.toLowerCase()
      return hay.includes(q)
    })
  }, [snapshot.company, query, statusFilters, categoryFilters, statusForConnector, categoryForConnector])

  React.useEffect(() => {
    publishPinScreenContext({
      section: "Project Connections",
      tab: "Company Vault Bindings",
      entityId: project.id,
      entityTitle: project.name,
      summary: `${boundCount} of ${snapshot.company.length} Company Connectors bound to ${project.name}${expiredCount > 0 ? ` (${expiredCount} needing reconnect)` : ""}.`,
      highlights: [
        `${boundCount} bound`,
        ...(expiredCount > 0 ? [`${expiredCount} token expired`] : ["All healthy"]),
      ],
    })
    return () => clearPinScreenContext()
  }, [project.id, project.name, boundCount, snapshot.company.length, expiredCount])

  return (
    <section
      data-testid="project-connectors"
      className="flex h-full min-h-0 flex-col overflow-hidden bg-muted/30"
    >
      {/* Fixed Top Header: full-width flush white 2-row Buffer header */}
      <header className="w-full shrink-0 border-b border-border bg-card px-4 sm:px-6 pt-3 pb-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="grid size-7 shrink-0 place-items-center rounded-lg border border-border/80 bg-muted/45 text-foreground/75">
              <PlugIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
            </span>
            <h1
              id="project-connectors-heading"
              className="text-[18px] font-semibold tracking-tight text-foreground"
            >
              Channels &amp; Connectors
            </h1>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11.5px] font-medium text-muted-foreground tabular-nums">
              {boundCount}/{snapshot.company.length} bound to {project.name}
            </span>
            {expiredCount > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-md bg-danger-soft px-2 py-0.5 text-[11px] font-medium text-destructive">
                <span className="size-1.5 rounded-full bg-destructive" aria-hidden="true" />
                {expiredCount} needs reconnect
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              <ShieldCheckIcon className="size-3 text-emerald-600" aria-hidden="true" />
              {canEdit ? "Admin · Can bind" : "Read-only"}
            </span>
            <a
              href={`/${org.slug}?section=connectors`}
              data-testid="open-company-vault-link"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-[12.5px] font-semibold text-primary-foreground shadow-2xs transition-colors hover:bg-primary-hover"
            >
              Manage in Company Vault
              <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>

        {/* Row 2: underline binding tabs + compact Search | Filter controls */}
        <div className="mt-2 flex flex-col gap-2 lg:flex-row lg:items-end lg:justify-between">
          <div role="tablist" aria-label="Connector binding status" className="flex shrink-0 items-center gap-4">
            {PROJECT_CONNECTOR_TABS.map((tab) => {
              const active =
                tab.id === "all"
                  ? statusFilters.length === 0
                  : statusFilters.length === 1 && statusFilters[0] === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  data-testid={`project-connectors-tab-${tab.id}`}
                  aria-selected={active}
                  onClick={() => setStatusFilters(tab.id === "all" ? [] : [tab.id as ProjectConnectorStatusFilter])}
                  className={cn(
                    "h-10 cursor-pointer border-b-2 bg-transparent px-0.5 text-[13px] font-semibold transition-colors outline-none focus-visible:border-primary",
                    active
                      ? "border-primary text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 pb-2 lg:justify-end">
            <ListSearchInput
              ariaLabel="Search project connectors"
              testId="project-connectors-search"
              value={query}
              onChange={setQuery}
              placeholder="Search connectors…"
              className="min-w-[180px] flex-1 sm:w-52 sm:flex-none"
            />
            <div data-testid="project-connectors-status-filter" className="inline-flex shrink-0">
              <ListFilterPopover
                groups={connectorFilterGroups}
                onChange={() => {}}
                onReset={resetConnectorFilters}
                onClearAll={resetConnectorFilters}
                activeCount={activeConnectorFilterCount}
                align="right"
                testId="project-connectors-filter-popover"
              />
            </div>
          </div>
        </div>

        {notice && (
          <div
            role="status"
            data-testid="project-connectors-notice"
            className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-border-strong/75 bg-muted/40 px-3 py-2 text-[12px] text-foreground"
          >
            <span className="flex items-center gap-1.5">
              <CheckCircle2Icon className="size-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
              {notice}
            </span>
            <button
              type="button"
              aria-label="Dismiss notice"
              onClick={() => setNotice(null)}
              className="cursor-pointer rounded p-0.5 text-muted-foreground hover:text-foreground"
            >
              <XIcon className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </header>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto overscroll-contain p-5 lg:p-6">
        <div className="mx-auto max-w-4xl space-y-5">
          {/* Zero-Trust Architecture Banner */}
          <div
            data-testid="zero-trust-connectors-banner"
            className="flex items-start gap-2.5 rounded-xl border border-border-strong/75 bg-card px-4 py-3.5 text-[12.5px] text-muted-foreground shadow-2xs"
          >
            <LockIcon className="mt-0.5 size-4 shrink-0 text-foreground/70" strokeWidth={1.75} aria-hidden="true" />
            <p className="leading-relaxed">
              <strong className="font-semibold text-foreground">Zero-Trust Company Vault:</strong>{" "}
              Credentials live securely in your Company Vault. Select which Company Connectors are bound to{" "}
              <strong className="font-semibold text-foreground">{project.name}</strong>.
            </p>
          </div>

          {/* Connected Company Connectors List */}
          <section className="overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs">
            <div className="flex items-center justify-between gap-2 border-b border-border/80 px-5 py-3.5">
              <div>
                <h2 className="text-[14px] font-semibold text-foreground">
                  Company Connectors ({snapshot.company.length})
                </h2>
                <p className="text-[12px] text-muted-foreground">
                  Only bound connectors can be invoked by agents and workflows running inside {project.name}.
                </p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                <ShieldCheckIcon className="size-3 text-emerald-600" aria-hidden="true" />
                {canEdit ? "Admin · Can bind" : "Read-only"}
              </span>
            </div>

            {snapshot.company.length === 0 ? (
              <div className="px-5 py-10 text-center text-[13px] text-muted-foreground">
                No Company Connectors connected yet. Connect integrations in{" "}
                <a href={`/${org.slug}?section=connectors`} className="font-semibold text-foreground underline">
                  Administration -&gt; Connectors
                </a>
                .
              </div>
            ) : filteredCompany.length === 0 ? (
              <div className="px-5 py-10 text-center text-[13px] text-muted-foreground">
                No connectors match these filters.
              </div>
            ) : (
              <ul className="divide-y divide-border/80">
                {filteredCompany.map((conn) => {
                  const hMeta = healthMeta(conn.status)
                  const isBound = isConnectorBoundToProject(bindings, conn.id)
                  const needsReconnect =
                    conn.status === "token_expired" ||
                    conn.status === "error" ||
                    conn.status === "expiring_soon"

                  return (
                    <li
                      key={conn.id}
                      data-testid={`project-connector-row-${conn.id}`}
                      className="flex flex-col gap-3.5 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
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
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium",
                                hMeta.badge,
                              )}
                            >
                              <span className={cn("size-1.5 rounded-full", hMeta.dot)} aria-hidden="true" />
                              {hMeta.label}
                            </span>
                          </div>
                          <p className="mt-1 text-[12px] text-muted-foreground">
                            {conn.accountLabel} · {conn.actionsCount} actions
                          </p>
                          {needsReconnect && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px] font-medium text-destructive">
                              <span className="inline-flex items-center gap-1">
                                <AlertTriangleIcon className="size-3.5 shrink-0" aria-hidden="true" />
                                {conn.statusReason || "Token expired"}
                              </span>
                              <a
                                href={`/${org.slug}?section=connectors`}
                                data-testid={`reconnect-vault-link-${conn.id}`}
                                className="inline-flex items-center gap-0.5 font-semibold underline-offset-2 hover:underline"
                              >
                                Reconnect in Company Vault
                                <ArrowUpRightIcon className="size-3" aria-hidden="true" />
                              </a>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-3">
                        <span className="text-[12px] font-medium text-muted-foreground">
                          {isBound ? "Bound to this project" : "Not bound"}
                        </span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={isBound}
                          aria-label={`Bind ${conn.name} to ${project.name}`}
                          data-testid={`project-connector-toggle-${conn.id}`}
                          disabled={!canEdit}
                          onClick={() => {
                            const next = toggleProjectConnectorBinding(
                              org.slug,
                              project.id,
                              conn.id,
                              isBound,
                            )
                            setNotice(
                              next
                                ? `Bound ${conn.name} to ${project.name}.`
                                : `Unbound ${conn.name} from ${project.name}.`,
                            )
                          }}
                          className={cn(
                            "relative inline-flex h-5.5 w-9.5 shrink-0 cursor-pointer items-center rounded-full border transition-colors",
                            isBound
                              ? "border-foreground bg-foreground"
                              : "border-border-strong bg-border-strong/75",
                            !canEdit && "cursor-not-allowed opacity-50",
                          )}
                        >
                          <span
                            className={cn(
                              "block size-4 rounded-full bg-background shadow-2xs transition-transform",
                              isBound ? "translate-x-4.5" : "translate-x-0.5",
                            )}
                          />
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          {/* Compact Personal Connectors Note */}
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-strong/70 bg-card px-5 py-4 shadow-2xs">
            <div className="flex min-w-0 items-start gap-3">
              <span className="grid size-8.5 shrink-0 place-items-center rounded-lg border border-border-strong/75 bg-muted/45 text-foreground/75">
                <UserIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3 className="text-[13.5px] font-semibold text-foreground">Personal Connectors</h3>
                <p className="mt-0.5 text-[12px] text-muted-foreground">
                  Your Personal Assistant (Ikigai) uses private integrations configured under My Account -&gt; My Connectors.
                </p>
              </div>
            </div>
            {onOpenAccount && (
              <button
                type="button"
                onClick={onOpenAccount}
                className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-border-strong/80 bg-card px-3 text-[12px] font-medium text-foreground hover:bg-muted"
              >
                Open My Connectors
                <ArrowUpRightIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
              </button>
            )}
          </section>
        </div>
      </div>
    </section>
  )
}
