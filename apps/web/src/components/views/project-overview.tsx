"use client"

import { useContext, useEffect, useMemo, useState } from "react"
import {
  ArrowRight,
  ArrowUpRight,
  ClipboardList,
  Flag,
  ListChecks,
  MessagesSquare,
  Pencil,
  Rocket,
  Target,
  Users,
  Workflow,
} from "lucide-react"
import { matchPath, type Company, type EntryProject } from "../../lib/entry-path"
import { IS_RELEASE } from "../../lib/release"
import { entryMeta } from "../../lib/data/entry"
import { getClient } from "../../lib/data/client"
import { clearPinScreenContext, publishPinScreenContext } from "../../lib/pin-widget"
import { briefFields, readBrief, workspaceBrief, type Brief, type BriefKey } from "../../lib/project-brief"
import { useProjectCampaignsStore } from "../../lib/project-os"
import type { View } from "../../lib/store"
import { useWorkflowsStore, type WorkflowDefinition } from "../../lib/workflows/index"
import { useAdminDirectory } from "../admin/admin-directory-store"
import { AgentArt } from "../agent-art"
import { isResolvedStatus, useApprovalsStore } from "../approvals/approvals-data"
import { FIXED_AGENT_TEAM } from "../shell/agent-team"
import { CompanyContext } from "../shell/project-switcher"
import { InsightsPanel } from "../content-os/insights-panel"
import { buildContentScope } from "../content-os/scope-helpers"
import { Button } from "../ui/button"
import { Textarea } from "../ui/textarea"
import { LoadingState } from "../ui/loading-state"

const groups = [
  { name: "Project brief", icon: Target, keys: ["description", "goal", "product", "audience"] },
  { name: "Delivery plan", icon: Flag, keys: ["metrics", "timeline", "channels", "deliverables"] },
  { name: "Team guidance", icon: Users, keys: ["voice", "constraints", "references"] },
] as const

const AGENT_META = new Map(FIXED_AGENT_TEAM.map((a) => [a.id, a]))

export function ProjectOverview({
  initialOrg,
  initialProject,
  initialSaved,
  initialWorkflows,
  initialTab,
  onNavigateView,
}: {
  initialOrg?: Company
  initialProject?: EntryProject
  initialSaved?: Brief
  initialWorkflows?: WorkflowDefinition[]
  initialTab?: "summary" | "insights"
  onNavigateView?: (v: View) => void
} = {}) {
  const ctxOrg = useContext(CompanyContext)
  const org = initialOrg ?? ctxOrg
  const project =
    initialProject ??
    (org && typeof window !== "undefined"
      ? matchPath([org], window.location.pathname)?.project
      : org?.projects[0])

  if (!org || !project) {
    return <p role="alert">Open a project to view its brief.</p>
  }

  return (
    <Overview
      key={project.id}
      org={org}
      project={project}
      initialSaved={initialSaved}
      initialWorkflows={initialWorkflows}
      initialTab={initialTab}
      onNavigateView={onNavigateView}
    />
  )
}

function readUrlInitialTab(explicit?: "summary" | "insights"): "summary" | "insights" {
  if (explicit) return explicit
  if (typeof window === "undefined") return "summary"
  const params = new URLSearchParams(window.location.search)
  if (params.get("section") === "insights" || params.get("tab") === "insights") return "insights"
  return "summary"
}

function Overview({
  org,
  project,
  initialSaved,
  initialWorkflows,
  initialTab,
  onNavigateView,
}: {
  org: Company
  project: EntryProject
  initialSaved?: Brief
  initialWorkflows?: WorkflowDefinition[]
  initialTab?: "summary" | "insights"
  onNavigateView?: (v: View) => void
}) {
  const navigateView = onNavigateView ?? (() => {})
  const [saved, setSaved] = useState<Brief | undefined>(initialSaved)
  const [revision, setRevision] = useState(0)
  const baseTab = readUrlInitialTab(initialTab)
  const [tabPick, setTabPick] = useState<{ base: "summary" | "insights"; tab: "summary" | "insights" } | null>(null)
  const overviewTab: "summary" | "insights" =
    !IS_RELEASE ? (tabPick && tabPick.base === baseTab ? tabPick.tab : baseTab) : "summary"
  const setOverviewTab = (tab: "summary" | "insights") => setTabPick({ base: baseTab, tab })
  const contentScope = useMemo(() => buildContentScope(org, project.id), [org, project.id])
  const [draft, setDraft] = useState<Brief>()
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const editable = ["owner", "admin", "member"].includes(project.role)
  const isAdmin = org.canCreate || ["owner", "admin"].includes(project.role)

  const tickets = useApprovalsStore(org)
  const adminDir = useAdminDirectory(org)
  const campaignsState = useProjectCampaignsStore(org.slug, project.id)
  const [counts, setCounts] = useState<{ projectId: string; leads: number | null; conversations: number | null }>(() =>
    getClient() ? { projectId: "", leads: null, conversations: null } : { projectId: project.id, leads: 6, conversations: 4 },
  )
  const currentCounts = counts?.projectId === project.id ? counts : !getClient() ? { projectId: project.id, leads: 6, conversations: 4 } : undefined
  const storedWorkflows = useWorkflowsStore(org.slug)
  const allWorkflows =
    initialWorkflows && storedWorkflows.workflows.length === 0
      ? initialWorkflows
      : storedWorkflows.workflows

  useEffect(() => {
    const client = getClient()
    if (!client) return
    let live = true
    void Promise.all([
      client.from("leads").select("id", { count: "exact", head: true }).eq("workspace_id", project.id),
      client.from("widget_conversations").select("id", { count: "exact", head: true }).eq("workspace_id", project.id),
    ]).then(([leadsRes, convosRes]) => {
      if (!live) return
      setCounts({ projectId: project.id, leads: leadsRes.count, conversations: convosRes.count })
    })
    return () => {
      live = false
    }
  }, [project.id])

  useEffect(() => {
    if (initialSaved) return
    let live = true
    entryMeta(project.id)
      .then((meta) => {
        if (!live) return
        if (!meta) return setError("Couldn’t load this project.")
        setSaved(workspaceBrief(meta))
        setRevision(Number(meta.brief_revision ?? 0))
      })
      .catch(() => {
        if (live) setError("Couldn’t load this project.")
      })
    return () => {
      live = false
    }
  }, [project.id, initialSaved])

  // Live project-scoped pulse metrics
  const campaignWaitingGoCount = useMemo(
    () => campaignsState.campaigns.reduce((sum, c) => sum + (c.waitingGoCount || 0), 0),
    [campaignsState.campaigns],
  )

  const waitingGoCount = useMemo(() => {
    const projectNorm = project.name.toLowerCase()
    const approvalTicketsCount = tickets.filter((t) => {
      if (isResolvedStatus(t.status)) return false
      if (t.projectId === project.id) return true
      const tn = (t.projectName || "").toLowerCase()
      return tn === projectNorm || tn.includes(projectNorm) || projectNorm.includes(tn)
    }).length
    return Math.max(approvalTicketsCount, campaignWaitingGoCount)
  }, [tickets, project.id, project.name, campaignWaitingGoCount])

  const grantedAgents = useMemo(() => {
    const gov = adminDir.projects[project.id]
    if (!gov) {
      return FIXED_AGENT_TEAM.map((a) => ({ agentId: a.id, publishedVersion: 1, canRun: true }))
    }
    return gov.agentGrants.filter((g) => g.canRun)
  }, [adminDir.projects, project.id])

  const activeWorkflows = useMemo(
    () => allWorkflows.filter((w) => w.status === "active").slice(0, 4),
    [allWorkflows],
  )

  useEffect(() => {
    publishPinScreenContext({
      section: "Project Overview",
      tab: "Command Center & Brief",
      entityId: project.id,
      entityTitle: project.name,
      summary:
        saved?.description ||
        saved?.goal ||
        `${project.name} — ${waitingGoCount} waiting GO approvals, ${grantedAgents.length} granted specialists, ${activeWorkflows.length} active workflows.`,
      highlights: [
        `${waitingGoCount} waiting GO`,
        `${grantedAgents.length} specialists granted`,
        `${activeWorkflows.length} active workflows`,
      ],
    })
    return () => clearPinScreenContext()
  }, [project.id, project.name, saved?.description, saved?.goal, waitingGoCount, grantedAgents.length, activeWorkflows.length])

  async function save() {
    if (!draft || busy) return
    const brief = readBrief(draft)
    setBusy(true)
    setError("")
    try {
      const client = getClient()
      if (!client) {
        setRevision((r) => r + 1)
        setSaved(brief)
        setDraft(undefined)
        return
      }
      const result = await client.rpc(
        "save_project_brief" as never,
        { ws: project.id, brief, expected: revision } as never,
      )
      if (result.error?.code === "40001") {
        return setError("Someone updated this brief. Copy your edits and reload before saving.")
      }
      const next: unknown = result.data
      if (result.error || typeof next !== "number") throw Error()
      setRevision(next)
      setSaved(brief)
      setDraft(undefined)
    } catch {
      setError("Couldn’t save your brief. Check your access and try again.")
    } finally {
      setBusy(false)
    }
  }

  if (!saved && overviewTab !== "insights") {
    return error ? (
      <p role="alert" className="p-6">
        {error}{" "}
        <Button onClick={() => location.reload()}>Retry</Button>
      </p>
    ) : (
      <LoadingState size="page" label="Loading project overview" />
    )
  }

  function field(key: BriefKey) {
    return (
      <div key={key} className="min-w-0">
        <label htmlFor={draft ? key : undefined} className="mb-1.5 block text-sm font-medium">
          {briefFields[key]}
        </label>
        {draft ? (
          <Textarea
            id={key}
            rows={2}
            disabled={busy}
            maxLength={1000}
            value={draft[key] ?? ""}
            onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
          />
        ) : (
          <p className="whitespace-pre-wrap text-sm leading-6 [overflow-wrap:anywhere]">
            {saved?.[key] || (
              <span className="text-muted-foreground">
                {key === "voice" ? "Use Brand Kit voice" : "Not set"}
              </span>
            )}
          </p>
        )}
      </div>
    )
  }

  const pulseCards: Array<{
    id: string
    label: string
    value: string
    hint: string
    view: View
    icon: typeof Rocket
  }> = [
    {
      id: "campaigns",
      label: "Total Campaigns",
      value: String(campaignsState.campaigns.length),
      hint: "Open campaigns",
      view: "campaigns",
      icon: Rocket,
    },
    {
      id: "approvals",
      label: "Waiting GO Approvals",
      value: String(waitingGoCount),
      hint: "Review queue",
      view: "inbox",
      icon: ListChecks,
    },
    {
      id: "leads",
      label: "Total Leads",
      value: String(currentCounts?.leads ?? "—"),
      hint: "Open Leads CRM",
      view: "leads",
      icon: Users,
    },
    {
      id: "conversations",
      label: "Customer Conversations",
      value: String(currentCounts?.conversations ?? "—"),
      hint: "Open live threads",
      view: "conversations",
      icon: MessagesSquare,
    },
  ]

  return (
    <section
      data-testid="project-overview"
      className="flex h-full min-h-0 flex-col overflow-hidden bg-muted/30"
    >
      {/* Crisp 2-Row Buffer Header */}
      <header className="w-full shrink-0 border-b border-border bg-card px-4 sm:px-6">
        <div className="w-full">
          <div className="flex h-[52px] items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                <ClipboardList className="size-4" strokeWidth={1.8} aria-hidden="true" />
              </span>
              <h1 className="truncate text-[18px] font-semibold tracking-tight text-foreground">
                Overview
              </h1>
              <span className="hidden truncate rounded-md border border-border/80 bg-muted/50 px-2 py-0.5 text-[11px] font-medium text-muted-foreground sm:inline-flex">
                {project.name}
              </span>
            </div>

            {overviewTab === "summary" && editable && saved &&
              (draft ? (
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    disabled={busy}
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setDraft(undefined)
                      setError("")
                    }}
                  >
                    Cancel
                  </Button>
                  <Button disabled={busy} size="sm" onClick={save} data-testid="save-project-brief-btn">
                    {busy ? "Saving…" : "Save"}
                  </Button>
                </div>
              ) : (
                <Button size="sm" onClick={() => setDraft(saved)} data-testid="edit-project-brief-btn">
                  <Pencil />
                  Edit brief
                </Button>
              ))}
          </div>

          {error && (
            <p role="alert" className="pb-2 text-sm text-destructive">
              {error}
            </p>
          )}

          {!IS_RELEASE && (
            <div className="flex h-[40px] items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Project overview tabs"
                className="flex h-full items-center gap-5"
              >
                {(
                  [
                    { id: "summary", label: "Summary" },
                    { id: "insights", label: "Insights" },
                  ] as const
                ).map((tab) => {
                  const active = overviewTab === tab.id
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      data-testid={`project-overview-tab-${tab.id}`}
                      onClick={() => setOverviewTab(tab.id)}
                      className={
                        active
                          ? "relative inline-flex h-full cursor-pointer items-center border-b-2 border-primary text-[12.5px] font-medium text-foreground"
                          : "relative inline-flex h-full cursor-pointer items-center border-b-2 border-transparent text-[12.5px] font-medium text-muted-foreground hover:text-foreground"
                      }
                    >
                      {tab.label}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Independent Inner Scroll Area */}
      {overviewTab === "insights" ? (
        <div
          data-testid="project-overview-insights"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
        >
          <div className="mx-auto w-full max-w-[1280px] px-4 py-4 pb-20 sm:px-6 lg:px-8">
            <InsightsPanel
              orgSlug={org.slug}
              scope={contentScope.scope}
              projects={contentScope.projects}
              defaultProjectId={contentScope.defaultProjectId}
              defaultProjectName={contentScope.defaultProjectName}
              onNavigateChannels={() => navigateView("connections")}
            />
          </div>
        </div>
      ) : (
      <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-6 lg:px-8">
        <div className="mx-auto max-w-5xl space-y-5 pb-10">
          {/* Project Pulse KPI Strip */}
          <div
            data-testid="project-pulse-kpis"
            className="grid grid-cols-2 gap-3 lg:grid-cols-4"
          >
            {pulseCards.map((card) => {
              const Icon = card.icon
              return (
                <button
                  key={card.id}
                  type="button"
                  data-testid={`pulse-kpi-${card.id}`}
                  onClick={() => navigateView(card.view)}
                  className="group flex cursor-pointer flex-col justify-between rounded-xl border border-border-strong/75 bg-card p-4 text-left shadow-2xs transition-all hover:border-foreground/45 hover:shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-medium text-muted-foreground">
                      {card.label}
                    </span>
                    <Icon className="size-4 text-foreground/55 transition-colors group-hover:text-primary" strokeWidth={1.75} aria-hidden="true" />
                  </div>
                  <div className="mt-2 flex items-baseline justify-between gap-2">
                    <span className="text-[22px] font-semibold tracking-tight text-foreground">
                      {card.value}
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-muted-foreground group-hover:text-foreground">
                      {card.hint}
                      <ArrowRight className="size-3" aria-hidden="true" />
                    </span>
                  </div>
                </button>
              )
            })}
          </div>

          {/* Assigned Crew & Active Workflows 2-Col Summary */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Assigned Crew */}
            <section
              data-testid="project-assigned-crew"
              className="flex flex-col justify-between rounded-xl border border-border-strong/75 bg-card p-5 shadow-xs"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[14px] font-semibold text-foreground">
                    Assigned Crew ({grantedAgents.length}/{FIXED_AGENT_TEAM.length})
                  </h2>
                  {isAdmin && (
                    <a
                      href={`/${org.slug}?section=projects`}
                      data-testid="manage-grants-company-link"
                      className="inline-flex items-center gap-0.5 text-[12px] font-medium text-foreground/80 hover:text-primary"
                    >
                      Manage grants in Company Projects
                      <ArrowUpRight className="size-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
                <p className="mt-0.5 text-[12px] text-muted-foreground">
                  Published Company Agents authorized to run inside {project.name}.
                </p>

                <div className="mt-3.5 flex flex-wrap gap-2">
                  {grantedAgents.map((grant) => {
                    const meta = AGENT_META.get(grant.agentId)
                    if (!meta) return null
                    return (
                      <span
                        key={grant.agentId}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-border/85 bg-muted/35 px-2.5 py-1 text-[12px]"
                      >
                        <span className="shrink-0 overflow-hidden rounded-full">
                          <AgentArt id={meta.id} size={20} />
                        </span>
                        <span className="font-medium text-foreground">{meta.name}</span>
                        <span className="font-mono text-[10.5px] text-muted-foreground">
                          v{grant.publishedVersion}
                        </span>
                      </span>
                    )
                  })}
                </div>
              </div>
            </section>

            {/* Active Workflows */}
            <section
              data-testid="project-active-workflows"
              className="flex flex-col justify-between rounded-xl border border-border-strong/75 bg-card p-5 shadow-xs"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Workflow className="size-4 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                    <h2 className="text-[14px] font-semibold text-foreground">
                      Active Workflows ({activeWorkflows.length})
                    </h2>
                  </div>
                  <a
                    href={`/${org.slug}?section=workflows`}
                    data-testid="open-workflows-studio-link"
                    className="inline-flex items-center gap-0.5 text-[12px] font-medium text-foreground/80 hover:text-primary"
                  >
                    Open in Workflows Studio
                    <ArrowUpRight className="size-3.5" aria-hidden="true" />
                  </a>
                </div>
                <p className="mt-0.5 text-[12px] text-muted-foreground">
                  Company workflows ready to orchestrate campaigns and operations for this project.
                </p>

                {activeWorkflows.length === 0 ? (
                  <p className="mt-3 text-[12px] text-muted-foreground">
                    Open Workflows Studio to configure and publish project workflows.
                  </p>
                ) : (
                  <ul className="mt-3 divide-y divide-border/75 rounded-lg border border-border/80">
                    {activeWorkflows.map((wf) => (
                      <li key={wf.id}>
                        <a
                          href={`/${org.slug}?section=workflows&workflow=${wf.id}`}
                          className="flex items-center justify-between gap-2 px-3 py-2 text-[12.5px] transition-colors hover:bg-muted/45"
                        >
                          <span className="truncate font-medium text-foreground">{wf.name}</span>
                          <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground">
                            v{wf.currentVersion}
                            <ArrowUpRight className="size-3" aria-hidden="true" />
                          </span>
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </div>

          <p className="text-[13px] text-muted-foreground">
            Your agents use this brief for this project. Company guidelines still apply.
          </p>

          {/* Lead's 3 Brief Cards (100% preserved) */}
          {groups.map((group) => (
            <section
              key={group.name}
              className="rounded-xl border border-border-strong/75 bg-card p-5 shadow-xs sm:p-6"
            >
              <h2 className="mb-5 flex items-center gap-2 text-[15px] font-semibold text-foreground">
                <group.icon className="size-4.5 text-primary" aria-hidden="true" />
                {group.name}
              </h2>
              <div className="grid gap-5 sm:grid-cols-2">
                {group.keys.filter((key) => draft || saved?.[key]).map(field)}
                {!draft && !group.keys.some((key) => saved?.[key]) && (
                  <p className="text-sm text-muted-foreground sm:col-span-2">
                    {group.name === "Delivery plan"
                      ? "No milestones, channels or deliverables set yet."
                      : group.name === "Team guidance"
                        ? "Using Brand Kit voice and guidelines."
                        : "No project details yet."}
                  </p>
                )}
              </div>
            </section>
          ))}
        </div>
      </div>
      )}
    </section>
  )
}
