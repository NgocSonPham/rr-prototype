"use client"

import { StoreProvider } from "@/lib/store"
import { CompanyContext } from "./project-switcher"
import { ConversationsView } from "../views/conversations/conversations-view"
import { LeadsView } from "../views/leads/leads-view"
import { IS_MOCK } from "@/lib/data/client"
import { pendingRequests, useCampaignRuns, waitingForReview } from "@/lib/content-os/campaign-requests"
import { useProjectCampaignsStore } from "@/lib/project-os/project-campaigns-store"
import { useContentItems, filterContentItems } from "@/lib/content-os"

import * as React from "react"
import {
  ArrowUpRightIcon,
  ContactRound,
  CreditCardIcon,
  Headset,
  Megaphone,
  PaletteIcon,
  PlusIcon,
} from "lucide-react"
import type { Company } from "../../lib/entry-path"
import { formatDocumentTitle } from "../../lib/product-seo"
import { IS_RELEASE } from "../../lib/release"
import type { View } from "../../lib/store"
import { CompanyPeopleView } from "../admin/company-people-view"
import { CompanyProjectsView } from "../admin/company-projects-view"
import { CompanyWorkflowsView } from "../workflows/company-workflows-view"
import { AssistantContext, useAssistant } from "../assistant/state"
import { ScheduleConfirmation } from "../content-os/schedule-confirmation"
import { PinFloatingWidget } from "../pin-widget/pin-floating-widget"
import {
  countPendingApprovals,
  getOrgResolvedLiveTaskCount,
  useApprovalsStore,
} from "../approvals/approvals-data"
import { useLiveCompanyBrain } from "../company-brain/company-brain-graph"
import { CompanyBrainView } from "../company-brain/company-brain-view"
import {
  WORKSPACE_NAVIGATE_EVENT,
  navigateWorkspaceClient,
} from "../loading-overlay"
import { DashboardCommandMenu } from "./command-menu"
import { CompanyTasks } from "./company-tasks"
import { DashboardFrame } from "./dashboard-frame"
import { DashboardNav, companyNavItems, findProject, type CompanySection } from "./dashboard-nav"
import { AgentTeamRoster } from "../agent-team/agent-team-roster"
import { CompanyConnectorsView } from "../connectors/company-connectors-view"
import { useOrgConnectors } from "../connectors/connectors-helpers"
import { countAttentionRuns, createInitialRuns } from "../runs-traces/runs-traces-data"
import { RunsTracesView } from "../runs-traces/runs-traces-view"
import { CompanyScheduleView } from "../schedule/company-schedule-view"
import { CompanyOverviewView } from "../content-os/company-overview-view"
import { ContentLibraryView } from "../content-os/content-library-view"
import { NotesIdeasView } from "../content-os/notes-ideas-view"
import { buildContentScope } from "../content-os/scope-helpers"
import { ProjectCampaignsView } from "../project-os/project-campaigns-view"
import { ProjectOverview } from "../views/project-overview"
import { ShellPlaceholder } from "./shell-placeholder"

type DashboardProject = {
  id: string
  view: View
  subtitle: string
  actions: React.ReactNode
  admin?: boolean
  unreadConversations?: number
  settings?: () => void
  onOpenHome?: () => void
  onSelectView?: (view: View) => void
  commandOpen: boolean
  setCommandOpen: (o: boolean) => void
  commands: (close: (o: boolean) => void) => React.ReactNode
  nav?: (
    collapsed: boolean,
    onNavigate?: () => void,
    opts?: { overlayActive?: boolean; onSelectProjectItem?: () => void },
  ) => React.ReactNode
  tools: React.ReactNode
}

type DashboardProps = {
  org: Company
  orgs: Company[]
  children: React.ReactNode
  assets?: React.ReactNode
  brandKit?: boolean
  project?: DashboardProject
}

type CompanyRouteState = {
  section: CompanySection
  agentId: string | null
  workflowId: string | null
  projectId: string | null
}

function parseCompanyRoute(searchStr: string, hasAssets: boolean, canAdmin: boolean): CompanyRouteState {
  const params = new URLSearchParams(searchStr)
  const projectId = params.get("project")
  if (params.get("brand") === "1") return { section: "brand", agentId: null, workflowId: null, projectId }
  if (params.get("tasks") === "mine") return { section: "tasks", agentId: null, workflowId: null, projectId }
  if (hasAssets && params.get("library") === "assets") return { section: "assets", agentId: null, workflowId: null, projectId }
  const sectionParam = params.get("section")
  switch (sectionParam) {
    case "overview":
      return { section: "overview", agentId: null, workflowId: null, projectId }
    case "tasks":
      return { section: "tasks", agentId: null, workflowId: null, projectId }
    case "ideas":
      return { section: "ideas", agentId: null, workflowId: null, projectId }
    case "campaigns":
      return { section: "campaigns", agentId: null, workflowId: null, projectId }
    case "content-library":
      return { section: "content-library", agentId: null, workflowId: null, projectId }
    case "schedule":
      return { section: "schedule", agentId: null, workflowId: null, projectId }
    case "insights":
      return { section: "insights", agentId: null, workflowId: null, projectId }
    case "conversations":
      return { section: "conversations", agentId: null, workflowId: null, projectId }
    case "leads":
      return { section: "leads", agentId: null, workflowId: null, projectId }
    case "agents":
      return { section: "agents", agentId: params.get("agent"), workflowId: null, projectId }
    case "workflows":
      return { section: "workflows", agentId: null, workflowId: params.get("workflow"), projectId }
    case "runs":
      return { section: "runs", agentId: params.get("agent"), workflowId: null, projectId }
    case "brand":
      return { section: "brand", agentId: null, workflowId: null, projectId }
    case "brain":
      return { section: "brain", agentId: null, workflowId: null, projectId }
    case "people":
      return canAdmin
        ? { section: "people", agentId: null, workflowId: null, projectId }
        : { section: "home", agentId: null, workflowId: null, projectId: null }
    case "projects":
      return canAdmin
        ? { section: "projects", agentId: null, workflowId: null, projectId }
        : { section: "home", agentId: null, workflowId: null, projectId: null }
    case "connectors":
      return canAdmin
        ? { section: "connectors", agentId: null, workflowId: null, projectId }
        : { section: "home", agentId: null, workflowId: null, projectId: null }
    case "billing":
      return canAdmin
        ? { section: "billing", agentId: null, workflowId: null, projectId }
        : { section: "home", agentId: null, workflowId: null, projectId: null }
    default:
      return { section: "home", agentId: null, workflowId: null, projectId: null }
  }
}

const INITIAL_ATTENTION_RUNS_COUNT = countAttentionRuns(createInitialRuns())

const COMPANY_SUBTITLES: Record<Exclude<CompanySection, "home">, string> = {
  overview: "Overview",
  tasks: "Approvals & Tasks",
  ideas: "Notes & Ideas",
  campaigns: "Campaigns",
  "content-library": "Content Library",
  schedule: "Schedule",
  insights: "Insights",
  conversations: "Customer Inbox",
  leads: "Leads",
  agents: "Agent Team",
  workflows: "Workflows",
  runs: "Activity Log",
  brand: "Brand Kit",
  brain: "Brain",
  assets: "Media Assets",
  people: "People",
  projects: "Projects",
  connectors: "Channels & Connectors",
  billing: "Usage & Billing",
}

/** Live assistant profile name for the home breadcrumb in both scopes. */
function HomeSubtitle() {
  const name = useAssistant()?.data?.profile?.name
  return <>{name}</>
}

/** Adapts the entry-scoped assistant context to the dashboard's reactive page scope. */
function DashboardAssistant({
  home,
  onReturnHome,
  children,
}: {
  home: boolean
  onReturnHome?: () => void
  children: React.ReactNode
}) {
  const state = useAssistant()
  if (!state) return <>{children}</>
  return (
    <AssistantContext.Provider
      value={{
        ...state,
        home,
        open: (id, scope, force) => {
          if (!home && !force && onReturnHome) {
            onReturnHome()
            state.open(id, scope, false)
            return
          }
          state.open(id, scope, force || (!home && !onReturnHome))
        },
      }}
    >
      {children}
    </AssistantContext.Provider>
  )
}

export function Dashboard({ org, orgs, children, assets, brandKit, project }: DashboardProps) {
  const current = findProject(org, project?.id)
  const assistant = useAssistant()
  const request = assistant?.request
  const [searchTick, setSearchTick] = React.useState(0)
  const [tasksCount, setTasksCount] = React.useState<number>(0)
  const approvalTickets = useApprovalsStore(org)
  const brainState = useLiveCompanyBrain(org.slug)
  const connectorSnapshot = useOrgConnectors(org.slug)
  const unhealthyConnectorsCount = connectorSnapshot.company.filter(
    (c) => c.status === "token_expired" || c.status === "error",
  ).length
  const resolvedLiveTasks = getOrgResolvedLiveTaskCount(org.slug)
  const contentScope = buildContentScope(org, project?.id ?? null)
  const posts = useContentItems(org.slug, org.projects[0]?.id, org.projects[0]?.name)
  const {campaigns}=useProjectCampaignsStore(org.slug,project?.id ?? org.projects[0]?.id ?? "")
  const runs = useCampaignRuns(org.slug)
  const pendingApprovalsCount = IS_MOCK
    ? filterContentItems(posts, contentScope.scope, { tab: "approval" }).filter(waitingForReview).length + campaigns.flatMap(c=>pendingRequests(c,posts,runs)).length
    :
    countPendingApprovals(approvalTickets) + Math.max(0, tasksCount - resolvedLiveTasks)
  const pendingBrainProposals = brainState.proposals.length

  const clearProjectSection = React.useCallback(() => {
    if (typeof window === "undefined") return
    const url = new URL(window.location.href)
    const keys = ["section", "tasks", "agent", "workflow", "library", "project"] as const
    let changed = false
    for (const key of keys) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key)
        changed = true
      }
    }
    if (changed) {
      window.history.pushState(window.history.state, "", url.pathname + url.search + url.hash)
      setSearchTick((n) => n + 1)
    }
  }, [])

  React.useEffect(() => {
    if (typeof window === "undefined") return
    const onNav = () => setSearchTick((n) => n + 1)
    const onHash = () => {
      if (project && window.location.hash && window.location.search) {
        const url = new URL(window.location.href)
        const keys = ["section", "tasks", "agent", "workflow", "library", "project"] as const
        let changed = false
        for (const key of keys) {
          if (url.searchParams.has(key)) {
            url.searchParams.delete(key)
            changed = true
          }
        }
        if (changed) {
          window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash)
        }
      }
      setSearchTick((n) => n + 1)
    }
    window.addEventListener("popstate", onNav)
    window.addEventListener(WORKSPACE_NAVIGATE_EVENT, onNav)
    window.addEventListener("hashchange", onHash)
    return () => {
      window.removeEventListener("popstate", onNav)
      window.removeEventListener(WORKSPACE_NAVIGATE_EVENT, onNav)
      window.removeEventListener("hashchange", onHash)
    }
  }, [project])

  // Fetch company open approvals/tasks count for the sidebar badge at Company level
  // (/api/assistant op:"tasks" is company-scoped and rejects project context with 400).
  React.useEffect(() => {
    if (project || !request) return
    let active = true
    void request<Array<{ workspace_id: string }>>({ op: "tasks" })
      .then((rows) => {
        if (!active || !Array.isArray(rows)) return
        const validIds = new Set(org.projects.map((p) => p.id))
        setTasksCount(rows.filter((r) => validIds.has(r.workspace_id)).length)
      })
      .catch(() => {
        /* badge remains 0 on error */
      })
    return () => {
      active = false
    }
  }, [project, request, org.projects])

  const searchStr = typeof window !== "undefined" ? window.location.search : ""
  // Reference searchTick so client-side company navigations re-read window.location.search.
  void searchTick
  const companyRoute = parseCompanyRoute(searchStr, !!assets, org.canCreate)
  const inProjectOverlay = Boolean(project && companyRoute.section !== "home")
  const isHome = project
    ? !inProjectOverlay && project.view === "home"
    : companyRoute.section === "home"
  const activeTabPageLabel = isHome
    ? assistant?.data?.profile?.name ?? null
    : inProjectOverlay
      ? COMPANY_SUBTITLES[companyRoute.section as Exclude<CompanySection, "home">]
      : project
        ? project.subtitle
        : COMPANY_SUBTITLES[companyRoute.section as Exclude<CompanySection, "home">]
  const activeTabScopeLabel = current?.name ?? org.name

  React.useEffect(() => {
    if (typeof document === "undefined" || (project && !current)) return
    document.title = formatDocumentTitle([activeTabPageLabel, activeTabScopeLabel])
  }, [activeTabPageLabel, activeTabScopeLabel, project, current])

  if (project && !current) return null

  const sectionBase = project && current ? `/${org.slug}/${current.slug}` : `/${org.slug}`
  const activeProjectId = project?.id ?? companyRoute.projectId


  const navigateCompanyHref = (href: string) => {
    if (typeof window === "undefined") return
    const target = new URL(href, window.location.origin)
    if (target.origin !== window.location.origin) {
      window.location.assign(target.href)
      return
    }
    const requestedThread = target.searchParams.get("thread")
    if (requestedThread && assistant && target.pathname === window.location.pathname) {
      assistant.open(requestedThread, undefined, true)
      return
    }
    if (brandKit || target.searchParams.get("section") === "brand" || target.pathname !== window.location.pathname) {
      navigateWorkspaceClient(target.pathname + target.search + target.hash)
      return
    }
    window.history.pushState(window.history.state, "", target.pathname + target.search + target.hash)
    setSearchTick((n) => n + 1)
  }

  const returnToProjectOrCompanyHome = () => {
    if (project) {
      clearProjectSection()
      project.onOpenHome?.()
      return
    }
    navigateCompanyHref(`/${org.slug}`)
  }

  const handleSelectProjectView = project?.onSelectView
    ? (v: View) => {
        clearProjectSection()
        project.onSelectView?.(v)
      }
    : undefined

  const subtitle = isHome ? (
    <HomeSubtitle />
  ) : inProjectOverlay ? (
    COMPANY_SUBTITLES[companyRoute.section as Exclude<CompanySection, "home">]
  ) : project ? (
    project.subtitle
  ) : (
    COMPANY_SUBTITLES[companyRoute.section as Exclude<CompanySection, "home">]
  )

  const items = companyNavItems({
    org,
    hasAssets: !!assets,
    inProject: !!project,
    projectId: project?.id,
    projectSlug: current?.slug,
    activeProjectView: project?.view,
    activeSection: companyRoute.section,
    activeTasks: !project && companyRoute.section === "tasks",
    activeAssets:
      (!project && companyRoute.section === "assets") ||
      (Boolean(project) && !inProjectOverlay && project?.view === "company-assets"),
    canManageProject: project?.admin,
    unreadConversations: project?.unreadConversations,
    onSelectProjectView: handleSelectProjectView,
    tasksBadge: pendingApprovalsCount > 0 ? pendingApprovalsCount : undefined,
    runsBadge: INITIAL_ATTENTION_RUNS_COUNT > 0 ? INITIAL_ATTENTION_RUNS_COUNT : undefined,
    brainBadge: pendingBrainProposals > 0 ? pendingBrainProposals : undefined,
    connectorsBadge: unhealthyConnectorsCount > 0 ? unhealthyConnectorsCount : undefined,
    connectorsAlertDot: unhealthyConnectorsCount > 0,
  })

  const renderCompanyProjectPicker = ({
    icon: Icon,
    title,
    hash,
    actionLabel,
    testId,
  }: {
    icon: React.ElementType
    title: string
    hash: "#conversations" | "#leads"
    actionLabel: string
    testId: string
  }) => (
    <section
      data-testid={testId}
      className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-muted/25"
    >
      <header className="w-full shrink-0 border-b border-border bg-card px-4 sm:px-6">
        <div className="flex h-[52px] w-full items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
              <Icon className="size-4" strokeWidth={1.8} aria-hidden="true" />
            </span>
            <h1 className="truncate text-[18px] font-semibold tracking-tight text-foreground">
              {title}
            </h1>
          </div>
          {org.projects[0] ? (
            <button
              type="button"
              onClick={() => navigateWorkspaceClient(`/${org.slug}/${org.projects[0].slug}${hash}`)}
              className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 text-[12px] font-semibold text-primary-foreground shadow-2xs hover:bg-primary/90"
            >
              <span>{actionLabel}</span>
              <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 pb-20 sm:px-6 lg:px-8">
        <div className="mx-auto w-full max-w-[1280px]">
          {org.projects.length === 0 ? (
            <div className="mx-auto flex max-w-md flex-col items-center rounded-2xl border border-dashed border-border-strong bg-card px-6 py-12 text-center shadow-2xs">
              <Icon className="size-5 text-muted-foreground" aria-hidden="true" />
              <p className="mt-3 text-[14px] font-semibold text-foreground">No projects yet</p>
              {org.canCreate ? (
                <button
                  type="button"
                  onClick={() => navigateWorkspaceClient(`/${org.slug}?new=1`)}
                  className="mt-4 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 text-[12px] font-semibold text-primary-foreground"
                >
                  <PlusIcon className="size-3.5" aria-hidden="true" />
                  New project
                </button>
              ) : null}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {org.projects.map((proj) => (
                <button
                  key={proj.id}
                  type="button"
                  onClick={() => navigateWorkspaceClient(`/${org.slug}/${proj.slug}${hash}`)}
                  className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border/80 bg-card p-4 text-left shadow-2xs transition-colors hover:border-border-strong hover:bg-muted/30"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[13.5px] font-semibold text-foreground">
                      {proj.name}
                    </div>
                    <div className="mt-0.5 text-[11.5px] capitalize text-muted-foreground">
                      {proj.role} · {title}
                    </div>
                  </div>
                  <ArrowUpRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  )

  const renderCompanyContent = () => {
    switch (companyRoute.section) {
      case "overview":
      case "insights": {
        const initialTab = companyRoute.section === "insights" ? "insights" : "summary"
        if (project && current) {
          return (
            <ProjectOverview
              initialOrg={org}
              initialProject={current}
              initialTab={initialTab}
              onNavigateView={handleSelectProjectView}
            />
          )
        }
        return (
          <CompanyOverviewView
            org={org}
            initialTab={initialTab}
            onNavigateCompany={navigateCompanyHref}
          />
        )
      }
      case "ideas":
        return (
          <NotesIdeasView
            orgSlug={org.slug}
            scope={contentScope.scope}
            projects={contentScope.projects}
            defaultProjectId={contentScope.defaultProjectId}
            defaultProjectName={contentScope.defaultProjectName}
          />
        )
      case "campaigns": {
        const selectedCampaignProject = current ?? org.projects[0]
        if (!selectedCampaignProject) {
          return renderCompanyProjectPicker({
            icon: Megaphone,
            title: "Campaigns",
            hash: "#leads",
            actionLabel: "Open Campaigns",
            testId: "workspace-campaigns",
          })
        }
        return (
          <div data-testid="workspace-campaigns" className="flex h-full min-h-0 flex-col overflow-hidden">
            <div className="min-h-0 flex-1 overflow-hidden">
              <ProjectCampaignsView
                key={selectedCampaignProject.id}
                org={org}
                project={selectedCampaignProject}
                onOpenApprovals={() => navigateCompanyHref(`${sectionBase}?section=tasks`)}
                onOpenSchedule={() => navigateCompanyHref(`${sectionBase}?section=schedule`)}
                onOpenAssets={() => navigateCompanyHref(`/${org.slug}?library=assets`)}
                onOpenHome={returnToProjectOrCompanyHome}
              />
            </div>
          </div>
        )
      }
      case "content-library":
        return (
          <ContentLibraryView
            orgSlug={org.slug}
            orgName={org.name}
            scope={contentScope.scope}
            projects={contentScope.projects}
            defaultProjectId={contentScope.defaultProjectId}
            defaultProjectName={contentScope.defaultProjectName}
            onNavigateSection={navigateCompanyHref}
          />
        )
      case "conversations":
        if (IS_MOCK) return (
          <CompanyContext.Provider value={org}>
            <StoreProvider key={activeProjectId ?? org.projects[0]?.id}>
              <ConversationsView projectId={activeProjectId ?? org.projects[0]?.id} />
            </StoreProvider>
          </CompanyContext.Provider>
        )
        return renderCompanyProjectPicker({
          icon: Headset,
          title: "Customer Inbox",
          hash: "#conversations",
          actionLabel: "Open Inbox",
          testId: "workspace-conversations",
        })
      case "leads":
        if (IS_MOCK) return (
          <CompanyContext.Provider value={org}>
            <StoreProvider key={activeProjectId ?? org.projects[0]?.id}>
              <LeadsView projectId={activeProjectId ?? org.projects[0]?.id} />
            </StoreProvider>
          </CompanyContext.Provider>
        )
        return renderCompanyProjectPicker({
          icon: ContactRound,
          title: "Leads",
          hash: "#leads",
          actionLabel: "Open Leads",
          testId: "workspace-leads",
        })
      case "tasks":
        return (
          <CompanyTasks
            org={org}
            projects={org.projects}
            initialProjectId={activeProjectId}
            onNavigateCompany={navigateCompanyHref}
          />
        )
      case "assets":
        return assets ?? children
      case "schedule":
        return (
          <CompanyScheduleView
            org={org}
            projects={org.projects}
            initialProjectId={activeProjectId}
            onNavigateCompany={navigateCompanyHref}
          />
        )
      case "agents":
        return (
          <AgentTeamRoster
            orgSlug={org.slug}
            orgName={org.name}
            canAdmin={org.canCreate}
            selectedAgentId={companyRoute.agentId}
            onSelectAgent={(nextAgentId) =>
              navigateCompanyHref(
                nextAgentId ? `${sectionBase}?section=agents&agent=${nextAgentId}` : `${sectionBase}?section=agents`,
              )
            }
            onOpenChat={returnToProjectOrCompanyHome}
            onOpenRuns={(agentId) => navigateCompanyHref(`${sectionBase}?section=runs&agent=${agentId}`)}
            onOpenWorkflow={(workflowId) =>
              navigateCompanyHref(
                workflowId
                  ? `${sectionBase}?section=workflows&workflow=${workflowId}`
                  : `${sectionBase}?section=workflows`,
              )
            }
          />
        )
      case "workflows":
        return (
          <CompanyWorkflowsView
            org={org}
            initialProjectId={activeProjectId}
            initialWorkflowId={companyRoute.workflowId}
            onSelectWorkflowId={(nextWfId) =>
              navigateCompanyHref(
                nextWfId
                  ? `${sectionBase}?section=workflows&workflow=${nextWfId}`
                  : `${sectionBase}?section=workflows`,
              )
            }
            onNavigateCompany={navigateCompanyHref}
          />
        )
      case "runs":
        return (
          <RunsTracesView
            key={`${activeProjectId ?? "all"}:${companyRoute.agentId ?? "all"}`}
            org={org}
            initialProjectId={activeProjectId}
            initialAgentFilter={companyRoute.agentId}
          />
        )
      case "brand":
        if (brandKit) return children
        return (
          <ShellPlaceholder
            icon={PaletteIcon}
            title="Brand Kit"
            subtitle="Shared brand voice, logos, colors, and typography across your projects."
            testId="company-brand"
          />
        )
      case "brain":
        return <CompanyBrainView org={org} onNavigateCompany={navigateCompanyHref} />
      case "people":
        return <CompanyPeopleView org={org} onNavigateCompany={navigateCompanyHref} />
      case "projects":
        return <CompanyProjectsView org={org} onNavigateCompany={navigateCompanyHref} />
      case "connectors":
        return <CompanyConnectorsView org={org} />
      case "billing":
        return (
          <ShellPlaceholder
            icon={CreditCardIcon}
            title="Usage & Billing"
            subtitle="Monitor AI credits, usage limits, and subscription billing."
            testId="company-billing"
          />
        )
      case "home":
      default:
        return children
    }
  }

  const view = project && !inProjectOverlay ? project.view : undefined
  const projectTitles: Partial<Record<View, string>> = {
    campaign: "Campaigns", workspace: "Project chats", agents: "Agent Team", connections: "Channels & Connectors",
    overview: "Overview", assets: "Media Assets", "attached-assets": "Media Assets", "company-assets": "Media Assets",
    brand: "Brand Kit", knowledge: "Brain", widget: "Website Assistants", "website-agents": "Website Assistants",
    account: "Settings", "project-settings": "Settings",
  }
  const screenTitle = (view && projectTitles[view]) || activeTabPageLabel || "Overview"
  const scopeName = org.projects.find(p => p.id === activeProjectId)?.name ?? activeTabScopeLabel
  const frame = (
    <DashboardFrame
      assistantDock={!IS_RELEASE && !isHome ? (collapse,open) => (
        <PinFloatingWidget dockOpen={open} onCollapse={collapse}
          key={screenTitle + scopeName}
          screen={{
            section: screenTitle,
            route: view ?? companyRoute.section,
            entityTitle: view === "campaign" ? project?.subtitle : scopeName,
            summary: screenTitle === "Approvals & Tasks" ? `${pendingApprovalsCount} pending approvals`
              : screenTitle === "Brain" ? `${pendingBrainProposals} proposals`
              : screenTitle === "Projects" ? `${org.projects.length} projects` : scopeName,
          }}
          orgSlug={org.slug}
          onOpenInChat={returnToProjectOrCompanyHome}
        />
      ) : undefined}
      org={org}
      orgs={orgs}
      projectId={project?.id}
      subtitle={subtitle}
      actions={project?.actions}
      onProjectSettings={
        project?.settings
          ? () => {
              clearProjectSection()
              project.settings?.()
            }
          : undefined
      }
      onNavigateCompany={navigateCompanyHref}
      commandOpen={project?.commandOpen}
      onCommandOpenChange={project?.setCommandOpen}
      commandMenu={({ open, onOpenChange }) => (
        <DashboardCommandMenu
          open={open}
          onOpenChange={onOpenChange}
          org={org}
          orgs={orgs}
          projectId={project?.id}
          inProject={!!project}
          hasAssets={!!project || !!assets}
        >
          {project?.commands(onOpenChange)}
        </DashboardCommandMenu>
      )}
      nav={({ collapsed, onNavigate }) => (
        <DashboardNav
          label="Main navigation"
          org={org}
          collapsed={collapsed}
          companyItems={items}
          activeAgentId={companyRoute.agentId}
          projectLabel={current?.name}
          projectSlug={current?.slug}
          onCompanyNavigate={navigateCompanyHref}
          onNavigate={onNavigate}
        >
          {project?.nav?.(collapsed, onNavigate, {
            overlayActive: inProjectOverlay,
            onSelectProjectItem: clearProjectSection,
          })}
        </DashboardNav>
      )}
    >
      <main className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-y-auto overscroll-contain">
        {project && !inProjectOverlay ? children : renderCompanyContent()}
      </main>
      {IS_MOCK && <ScheduleConfirmation posts={posts}/>}
      {project?.tools}
    </DashboardFrame>
  )

  return (
    <DashboardAssistant
      home={isHome}
      onReturnHome={!isHome ? returnToProjectOrCompanyHome : undefined}
    >
      {frame}
    </DashboardAssistant>
  )
}
