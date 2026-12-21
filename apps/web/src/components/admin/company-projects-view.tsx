"use client"

import * as React from "react"
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  ArrowLeftIcon,
  ArrowUpRightIcon,
  CheckCircle2Icon,
  FolderKanbanIcon,
  FolderOpenIcon,
  LockIcon,
  PlusIcon,
  ShieldCheckIcon,
  UsersIcon,
  XIcon,
} from "lucide-react"
import type { Company } from "../../lib/entry-path"
import type { AgentId } from "../../lib/mock"
import { clearPinScreenContext, publishPinScreenContext } from "../../lib/pin-widget"
import { cn } from "../../lib/utils"
import { AgentArt } from "../agent-art"
import { FIXED_AGENT_TEAM } from "../shell/agent-team"
import {
  ListFilterPopover,
  ListPaginationBar,
  ListSearchInput,
  ListSortPopover,
  type ListFilterGroup,
} from "../shell/list-controls"
import { ResizableSplitPane } from "../shell/resizable-split-pane"
import {
  buildEnrichedProjects,
  filterAndSortProjects,
  PROJECTS_PAGE_SIZE,
  setProjectArchived,
  toggleProjectAgentGrant,
  useAdminDirectory,
  type ProjectGovernanceStatus,
  type ProjectsSortKey,
} from "./admin-directory-store"

const PROJECT_STATUSES: ReadonlyArray<ProjectGovernanceStatus> = ["active", "archived"]

const PROJECT_TABS: ReadonlyArray<{ id: "all" | ProjectGovernanceStatus; label: string }> = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "archived", label: "Archived" },
]

const PROJECT_SORT_OPTIONS = [
  { value: "name_asc", label: "Name A–Z" },
  { value: "grants_desc", label: "Most agents" },
  { value: "members_desc", label: "Most members" },
] as const

const AGENT_META = new Map(FIXED_AGENT_TEAM.map((a) => [a.id, a]))

export function CompanyProjectsView({
  org,
  onNavigateCompany,
}: {
  org: Company
  onNavigateCompany?: (href: string) => void
}) {
  const isAdmin = org.canCreate
  const state = useAdminDirectory(org)

  const [statusFilters, setStatusFilters] = React.useState<ProjectGovernanceStatus[]>(["active"])
  const [sortBy, setSortBy] = React.useState<ProjectsSortKey>("name_asc")
  const [query, setQuery] = React.useState("")
  const [visibleLimit, setVisibleLimit] = React.useState(PROJECTS_PAGE_SIZE)
  const [selectedId, setSelectedId] = React.useState<string | null>(org.projects[0]?.id ?? null)
  const [mobilePane, setMobilePane] = React.useState<"list" | "detail">("list")
  const [notice, setNotice] = React.useState<string | null>(null)

  const allProjects = React.useMemo(() => buildEnrichedProjects(org, state), [org, state])

  const toggleStatusFilter = React.useCallback((status: ProjectGovernanceStatus) => {
    setStatusFilters((prev) =>
      prev.includes(status) ? prev.filter((item) => item !== status) : [...prev, status],
    )
    setVisibleLimit(PROJECTS_PAGE_SIZE)
  }, [])

  const resetProjectFilters = React.useCallback(() => {
    setStatusFilters([])
    setQuery("")
    setVisibleLimit(PROJECTS_PAGE_SIZE)
  }, [])

  const filteredProjects = React.useMemo(() => {
    const base = filterAndSortProjects(allProjects, {
      status: "all",
      query,
      sortBy,
    })
    return base.filter((project) => {
      if (statusFilters.length > 0 && !statusFilters.includes(project.governance.status)) return false
      return true
    })
  }, [allProjects, statusFilters, query, sortBy])

  const visibleProjects = React.useMemo(
    () => filteredProjects.slice(0, visibleLimit),
    [filteredProjects, visibleLimit],
  )

  const selectedProject = React.useMemo(() => {
    if (selectedId) {
      const inFiltered = filteredProjects.find((p) => p.id === selectedId)
      if (inFiltered) return inFiltered
      const inAll = allProjects.find((p) => p.id === selectedId)
      if (inAll && filteredProjects.length === 0) return null
    }
    return filteredProjects[0] ?? null
  }, [allProjects, filteredProjects, selectedId])

  const activeCount = allProjects.filter((p) => p.governance.status === "active").length
  const archivedCount = allProjects.filter((p) => p.governance.status === "archived").length

  const projectFilterGroups = React.useMemo<ListFilterGroup[]>(
    () => [
      {
        id: "status",
        label: "Status",
        value: "all",
        multi: true,
        selectedValues: statusFilters,
        onToggleValue: (value) => toggleStatusFilter(value as ProjectGovernanceStatus),
        onClearGroup: () => {
          setStatusFilters([])
          setVisibleLimit(PROJECTS_PAGE_SIZE)
        },
        options: PROJECT_STATUSES.map((status) => ({
          value: status,
          label: status === "active" ? "Active" : "Archived",
          count: status === "active" ? activeCount : archivedCount,
        })),
      },
    ],
    [statusFilters, activeCount, archivedCount, toggleStatusFilter],
  )

  const activeProjectFilterCount = statusFilters.length

  const selectedMembers = React.useMemo(() => {
    if (!selectedProject) return []
    return state.members.filter(
      (m) =>
        m.status !== "revoked" &&
        (m.role === "org_admin" || m.assignedProjectIds.includes(selectedProject.id)),
    )
  }, [selectedProject, state.members])

  React.useEffect(() => {
    publishPinScreenContext({
      section: "Projects",
      tab:
        statusFilters.length === 0
          ? "All Projects"
          : statusFilters.map((status) => (status === "active" ? "Active" : "Archived")).join(", "),
      entityId: selectedProject?.id,
      entityTitle: selectedProject?.name,
      summary: selectedProject
        ? `${selectedProject.name} (${selectedProject.governance.status}) — ${selectedProject.grantedAgentsCount}/${FIXED_AGENT_TEAM.length} published agents granted, ${selectedProject.memberCount} members.`
        : `${activeCount} active and ${archivedCount} archived projects in ${org.name}.`,
      highlights: selectedProject
        ? [
            selectedProject.governance.status === "active" ? "Active" : "Archived",
            `${selectedProject.grantedAgentsCount}/${FIXED_AGENT_TEAM.length} agents`,
            `${selectedProject.memberCount} members`,
          ]
        : [`${allProjects.length} projects`],
    })
    return () => clearPinScreenContext()
  }, [selectedProject, statusFilters, activeCount, archivedCount, org.name, allProjects.length])

  const handleToggleAgentGrant = (projectId: string, agentId: AgentId) => {
    if (!isAdmin) return
    const updated = toggleProjectAgentGrant(org, projectId, agentId)
    const agent = AGENT_META.get(agentId)
    if (updated && agent) {
      const grant = updated.agentGrants.find((g) => g.agentId === agentId)
      setNotice(
        grant?.canRun
          ? `Granted ${agent.name} v${grant.publishedVersion} run access for ${selectedProject?.name ?? "project"}.`
          : `Revoked ${agent.name} run access from ${selectedProject?.name ?? "project"}.`,
      )
    }
  }

  const handleArchiveToggle = (projectId: string, nextArchived: boolean) => {
    if (!isAdmin) return
    const updated = setProjectArchived(org, projectId, nextArchived)
    if (updated) {
      setNotice(
        nextArchived
          ? `Archived ${selectedProject?.name ?? "project"}. Switch status filter to Archived to restore anytime.`
          : `Restored ${selectedProject?.name ?? "project"} to Active projects.`,
      )
    }
  }

  const leftPane = (
    <div
      data-testid="projects-list-pane"
      className={cn(
        "flex h-full min-h-0 flex-col bg-card",
        mobilePane === "detail" ? "hidden lg:flex" : "flex",
      )}
    >
      <div className="flex-1 overflow-y-auto overscroll-contain divide-y divide-border/75">
        {visibleProjects.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <FolderKanbanIcon className="mx-auto size-5 text-foreground/45" strokeWidth={1.75} aria-hidden="true" />
            <p className="mt-2 text-[13.5px] font-medium text-foreground">
              {allProjects.length === 0 ? "No projects yet" : "No projects match this filter"}
            </p>
            <p className="mt-1 text-[12px] text-muted-foreground">
              {allProjects.length === 0
                ? "Create your first project workspace to organize campaigns, assets, and agent grants."
                : "Try switching the status filter or clearing your search query."}
            </p>
          </div>
        ) : (
          visibleProjects.map((item) => {
            const isSelected = selectedProject?.id === item.id
            const isArchived = item.governance.status === "archived"
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`project-row-${item.id}`}
                onClick={() => {
                  setSelectedId(item.id)
                  setMobilePane("detail")
                }}
                className={cn(
                  "flex w-full cursor-pointer items-start gap-3 px-4 py-3.5 text-left transition-colors outline-none focus-visible:bg-muted/70",
                  isSelected
                    ? "bg-primary-soft/35 shadow-[inset_2px_0_0_0_var(--primary)]"
                    : "hover:bg-muted/45",
                )}
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-border-strong/75 bg-muted/45 text-foreground/75">
                  <FolderKanbanIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="truncate text-[13.5px] font-semibold text-foreground">
                      {item.name}
                    </span>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium",
                        isArchived
                          ? "bg-muted text-muted-foreground"
                          : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
                      )}
                    >
                      <span
                        className={cn("size-1.5 rounded-full", isArchived ? "bg-muted-foreground" : "bg-emerald-500")}
                        aria-hidden="true"
                      />
                      {isArchived ? "Archived" : "Active"}
                    </span>
                  </div>

                  <p className="mt-0.5 truncate font-mono text-[11.5px] text-muted-foreground">
                    /{org.slug}/{item.slug}
                  </p>

                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                    <span>
                      {item.grantedAgentsCount}/{FIXED_AGENT_TEAM.length} agents granted
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {item.memberCount} {item.memberCount === 1 ? "member" : "members"}
                    </span>
                  </div>
                </div>
              </button>
            )
          })
        )}
      </div>

      <ListPaginationBar
        total={filteredProjects.length}
        shown={visibleProjects.length}
        pageSize={PROJECTS_PAGE_SIZE}
        itemLabel="projects"
        testId="projects-pagination"
        onLoadMore={() => setVisibleLimit((n) => n + PROJECTS_PAGE_SIZE)}
      />
    </div>
  )

  const rightPane = (
    <div
      data-testid="projects-detail-pane"
      className={cn(
        "flex h-full min-h-0 flex-col bg-muted/20",
        mobilePane === "list" ? "hidden lg:flex" : "flex",
      )}
    >
      {selectedProject ? (
        <div className="flex-1 overflow-y-auto overscroll-contain p-5">
          <div className="mx-auto max-w-2xl space-y-5">
            <button
              type="button"
              onClick={() => setMobilePane("list")}
              className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-muted-foreground hover:text-foreground lg:hidden"
            >
              <ArrowLeftIcon className="size-3.5" aria-hidden="true" />
              Back to projects
            </button>

            {/* Project Header Card */}
            <section className="rounded-xl border border-border-strong/75 bg-card p-5 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[16px] font-semibold tracking-tight text-foreground">
                      {selectedProject.name}
                    </h2>
                    <span
                      data-testid="selected-project-status"
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium",
                        selectedProject.governance.status === "archived"
                          ? "bg-muted text-muted-foreground"
                          : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
                      )}
                    >
                      <span
                        className={cn(
                          "size-1.5 rounded-full",
                          selectedProject.governance.status === "archived" ? "bg-muted-foreground" : "bg-emerald-500",
                        )}
                        aria-hidden="true"
                      />
                      {selectedProject.governance.status === "archived" ? "Archived" : "Active"}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-[12px] text-muted-foreground">
                    /{org.slug}/{selectedProject.slug}
                  </p>
                  <p className="mt-2 text-[12.5px] leading-relaxed text-muted-foreground">
                    {selectedProject.governance.description}
                  </p>
                </div>
              </div>

              {/* Quick Actions */}
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border/75 pt-4">
                <a
                  href={`/${org.slug}/${selectedProject.slug}`}
                  data-testid="open-project-link"
                  className="inline-flex h-8.5 items-center gap-1.5 rounded-lg bg-foreground px-3 text-[12.5px] font-semibold text-background transition-opacity hover:opacity-90"
                >
                  Open Project
                  <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
                </a>

                <a
                  href={`/${org.slug}?section=assets`}
                  data-testid="view-project-assets-btn"
                  onClick={(e) => {
                    if (!onNavigateCompany) return
                    e.preventDefault()
                    onNavigateCompany(`/${org.slug}?section=assets`)
                  }}
                  className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] font-medium text-foreground transition-colors hover:bg-muted"
                >
                  <FolderOpenIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                  View Project Assets
                  <ArrowUpRightIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
                </a>

                {isAdmin && (
                  <button
                    type="button"
                    data-testid="archive-project-btn"
                    onClick={() =>
                      handleArchiveToggle(
                        selectedProject.id,
                        selectedProject.governance.status !== "archived",
                      )
                    }
                    className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-background/70 px-3 text-[12.5px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    {selectedProject.governance.status === "archived" ? (
                      <>
                        <ArchiveRestoreIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                        Restore
                      </>
                    ) : (
                      <>
                        <ArchiveIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                        Archive
                      </>
                    )}
                  </button>
                )}
              </div>
            </section>

            {/* Project Data Isolation Note */}
            <div className="flex items-start gap-2.5 rounded-xl border border-border-strong/70 bg-card px-4 py-3 text-[12px] text-muted-foreground shadow-2xs">
              <LockIcon className="mt-0.5 size-3.5 shrink-0 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
              <p className="leading-relaxed">
                <strong className="font-semibold text-foreground">Project Data Isolation:</strong>{" "}
                Chats, uploaded assets, and agent traces created inside this project are visible only to Org Admins and assigned Project Members, and only granted published agent versions can execute runs here.
              </p>
            </div>

            {/* Assigned Members Summary */}
            <section className="rounded-xl border border-border-strong/75 bg-card p-5 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <UsersIcon className="size-4 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                  <h3 className="text-[13.5px] font-semibold text-foreground">
                    Assigned members ({selectedMembers.length})
                  </h3>
                </div>
                {onNavigateCompany && (
                  <button
                    type="button"
                    onClick={() => onNavigateCompany(`/${org.slug}?section=people`)}
                    className="cursor-pointer text-[12px] font-medium text-foreground/80 hover:text-primary"
                  >
                    Manage in People
                  </button>
                )}
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {selectedMembers.map((m) => (
                  <span
                    key={m.id}
                    className="inline-flex items-center gap-1.5 rounded-md border border-border/85 bg-muted/35 px-2.5 py-1 text-[12px] text-foreground"
                  >
                    <span className="font-medium">{m.name}</span>
                    <span className="text-[10.5px] text-muted-foreground">
                      {m.role === "org_admin" ? "Admin" : "Member"}
                    </span>
                  </span>
                ))}
              </div>
            </section>

            {/* Authorized Agent Grants (can_run) */}
            <section className="overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs">
              <div className="flex items-center justify-between gap-2 border-b border-border/80 px-5 py-3.5">
                <div>
                  <div className="flex items-center gap-2">
                    <ShieldCheckIcon className="size-4 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                    <h3 className="text-[13.5px] font-semibold text-foreground">
                      Authorized Agent Grants ({selectedProject.grantedAgentsCount}/{FIXED_AGENT_TEAM.length})
                    </h3>
                  </div>
                  <p className="mt-0.5 text-[12px] text-muted-foreground">
                    Toggle which published Company Agents are permitted to run inside this project.
                  </p>
                </div>
              </div>

              <ul className="divide-y divide-border/75">
                {selectedProject.governance.agentGrants.map((grant) => {
                  const agent = AGENT_META.get(grant.agentId)
                  if (!agent) return null
                  return (
                    <li
                      key={grant.agentId}
                      data-testid={`project-grant-${grant.agentId}`}
                      className="flex items-center justify-between gap-3 px-5 py-3"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="shrink-0 overflow-hidden rounded-full ring-1 ring-border">
                          <AgentArt id={agent.id} size={28} />
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[13px] font-semibold text-foreground">{agent.name}</span>
                            <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-muted-foreground">
                              v{grant.publishedVersion} published
                            </span>
                          </div>
                          <p className="truncate text-[11.5px] text-muted-foreground">
                            {agent.role} · {grant.canRun ? "Authorized to run" : "Not granted"}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={grant.canRun}
                        aria-label={`Grant ${agent.name} run access`}
                        data-testid={`project-grant-toggle-${grant.agentId}`}
                        disabled={!isAdmin || selectedProject.governance.status === "archived"}
                        onClick={() => handleToggleAgentGrant(selectedProject.id, grant.agentId)}
                        className={cn(
                          "relative inline-flex h-5.5 w-9.5 shrink-0 cursor-pointer items-center rounded-full border transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary/35",
                          grant.canRun
                            ? "border-foreground bg-foreground"
                            : "border-border-strong bg-border-strong/75",
                          (!isAdmin || selectedProject.governance.status === "archived") &&
                            "cursor-not-allowed opacity-50",
                        )}
                      >
                        <span
                          className={cn(
                            "pointer-events-none block size-4 rounded-full bg-background shadow-2xs transition-transform",
                            grant.canRun ? "translate-x-4.5" : "translate-x-0.5",
                          )}
                        />
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          </div>
        </div>
      ) : (
        <div className="grid flex-1 place-items-center p-8 text-center text-[13px] text-muted-foreground">
          Select a project to inspect governance rules and authorized agent grants.
        </div>
      )}
    </div>
  )

  return (
    <section
      data-testid="company-projects"
      className="flex h-full min-h-0 flex-col overflow-hidden bg-muted/30"
    >
      {/* Fixed Top Header: full-width flush white 2-row Buffer header */}
      <header className="w-full shrink-0 border-b border-border bg-card px-4 sm:px-6 pt-3 pb-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="grid size-7 shrink-0 place-items-center rounded-lg border border-border/80 bg-muted/45 text-foreground/75">
              <FolderKanbanIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
            </span>
            <h1 className="text-[18px] font-semibold tracking-tight text-foreground">Projects</h1>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11.5px] font-medium text-muted-foreground tabular-nums">
              {activeCount} active · {archivedCount} archived
            </span>
          </div>

          {isAdmin && (
            <a
              href={`/${org.slug}?new=1`}
              data-testid="new-project-link"
              className="inline-flex h-8.5 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-[12.5px] font-semibold text-primary-foreground shadow-2xs transition-colors hover:bg-primary-hover"
            >
              <PlusIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
              New project
            </a>
          )}
        </div>

        {/* Row 2: underline status tabs + compact Search | Filter | Sort controls */}
        <div className="mt-2 flex flex-col gap-2 lg:flex-row lg:items-end lg:justify-between">
          <div role="tablist" aria-label="Project governance status" className="flex shrink-0 items-center gap-4">
            {PROJECT_TABS.map((tab) => {
              const active =
                tab.id === "all"
                  ? statusFilters.length === 0
                  : statusFilters.length === 1 && statusFilters[0] === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  data-testid={`projects-tab-${tab.id}`}
                  aria-selected={active}
                  onClick={() => {
                    setStatusFilters(tab.id === "all" ? [] : [tab.id as ProjectGovernanceStatus])
                    setVisibleLimit(PROJECTS_PAGE_SIZE)
                  }}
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
              ariaLabel="Search projects"
              testId="projects-search-input"
              value={query}
              onChange={(v) => {
                setQuery(v)
                setVisibleLimit(PROJECTS_PAGE_SIZE)
              }}
              placeholder="Search projects…"
              className="min-w-[200px] flex-1 sm:w-56 sm:flex-none"
            />
            <div data-testid="projects-status-filter" className="inline-flex shrink-0">
              <ListFilterPopover
                groups={projectFilterGroups}
                onChange={() => {}}
                onReset={resetProjectFilters}
                onClearAll={resetProjectFilters}
                activeCount={activeProjectFilterCount}
                align="right"
                testId="projects-filter-popover"
              />
            </div>
            <div data-testid="projects-sort-select" className="inline-flex shrink-0">
              <ListSortPopover
                value={sortBy}
                options={PROJECT_SORT_OPTIONS}
                onChange={(v) => setSortBy(v as ProjectsSortKey)}
                align="right"
                testId="projects-sort-popover"
              />
            </div>
          </div>
        </div>

        {notice && (
          <div
            role="status"
            data-testid="projects-notice"
            className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-border-strong/75 bg-muted/40 px-3 py-2 text-[12px] text-foreground"
          >
            <span className="flex items-center gap-1.5">
              <CheckCircle2Icon className="size-3.5 shrink-0 text-emerald-600" strokeWidth={1.85} aria-hidden="true" />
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

      {/* Split Workspace */}
      <div className="min-h-0 flex-1 overflow-hidden">
        <ResizableSplitPane
          storageKey="company-projects"
          defaultLeftPercent={38}
          minLeftPx={280}
          minRightPx={380}
          disableLeftInnerScroll
          disableRightInnerScroll
          left={leftPane}
          right={rightPane}
        />
      </div>
    </section>
  )
}
