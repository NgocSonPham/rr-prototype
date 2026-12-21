import { describe, expect, it, vi } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { TooltipProvider } from "../ui/tooltip"
import type { Company } from "../../lib/entry-path"
import { ApprovalsHub } from "../approvals/approvals-hub"
import { ResourceScopeBar } from "../project-os/resource-scope-bar"
import { CompanyScheduleView } from "../schedule/company-schedule-view"
import { companyNavItems, DashboardNav } from "./dashboard-nav"

vi.mock("@/lib/utils", () => import("../../lib/utils"))
vi.mock("@/lib/store", () => import("../../lib/store"))
vi.mock("@/lib/data", () => ({ IS_MOCK: false }))
vi.mock("@/lib/data/client", () => ({ IS_MOCK: false }))
vi.mock("@/lib/auth", () => ({ useSession: () => ({ email: "admin@workoptional.co" }) }))
vi.mock("@/lib/release", () => ({ IS_RELEASE: false, ACCOUNT_HREF: "#account" }))
vi.mock("@/components/auth/account-avatar", () => ({ AccountAvatar: () => null }))
vi.mock("@/components/agent-avatar", () => ({ AgentAvatar: () => null }))
vi.mock("@/components/ui/tooltip", () => import("../ui/tooltip"))
vi.mock("@/components/ui/button", () => import("../ui/button"))
vi.mock("@/components/ui/dropdown-menu", () => import("../ui/dropdown-menu"))
vi.mock("../assistant/state", () => ({
  PersonalProvider: ({ children }: { children: React.ReactNode }) => children,
  useAssistant: () => null,
}))

const DEMO_ORG: Company = {
  id: "org_workoptional",
  slug: "workoptional",
  name: "WorkOptional",
  canCreate: true,
  projects: [
    {
      id: "proj_workoptional",
      name: "WorkOptional Book Launch",
      slug: "book-launch",
      role: "owner",
      active: true,
    },
    {
      id: "proj_newsletter",
      name: "Weekly Newsletter",
      slug: "weekly-newsletter",
      role: "owner",
      active: true,
    },
  ],
}

function countOccurrences(haystack: string, needle: string): number {
  if (!needle) return 0
  return haystack.split(needle).length - 1
}

describe("Slice 13A: Unified Zero-Duplication Sidenav IA", () => {
  it("renders the same navigation at Company level with strictly 6 marketing and customer items, 2 RESOURCES items, and zero duplicates", () => {
    const items = companyNavItems({
      org: DEMO_ORG,
      hasAssets: true,
      inProject: false,
      tasksBadge: 4,
      runsBadge: 2,
      brainBadge: 3,
      connectorsBadge: 1,
      connectorsAlertDot: true,
    })

    // Strictly 6 marketing and customer items (Insights merged into Overview)
    const workItems = items.filter((i) => i.group === "work")
    expect(workItems.map((i) => i.label)).toEqual([
      "Overview",
      "Campaigns",
      "Content Library",
      "Schedule",
      "Customer Inbox",
      "Leads",
    ])
    expect(workItems.some((i) => i.label === "Insights")).toBe(false)

    // Strictly 2 canonical RESOURCES items
    const resourceItems = items.filter((i) => i.group === "resources")
    expect(resourceItems.map((i) => i.label)).toEqual(["Media Assets", "Brand Kit"])

    // Project Settings must NOT appear at Company level
    expect(items.some((i) => i.id === "project-settings")).toBe(false)

    const html = renderToStaticMarkup(
      <TooltipProvider>
        <DashboardNav
          label="Main navigation"
          org={DEMO_ORG}
          companyItems={items}
        />
      </TooltipProvider>,
    )

    // Workspace, Marketing, Customers, Brand & Team, AI Engine, Settings
    const idxWorkspace = html.indexOf('data-testid="sidebar-zone-workspace"')
    const idxWork = html.indexOf('data-testid="sidebar-zone-work"')
    const idxEngine = html.indexOf('data-testid="sidebar-zone-engine"')
    const idxResources = html.indexOf('data-testid="sidebar-zone-resources"')
    const idxSettings = html.indexOf('data-testid="sidebar-zone-settings"')
    expect(idxWorkspace).toBeGreaterThan(-1)
    expect(idxWork).toBeGreaterThan(idxWorkspace)
    const idxCustomers = html.indexOf('data-testid="sidebar-zone-customers"')
    expect(idxCustomers).toBeGreaterThan(idxWork)
    expect(idxResources).toBeGreaterThan(idxCustomers)
    expect(idxEngine).toBeGreaterThan(idxResources)
    expect(idxSettings).toBeGreaterThan(idxEngine)

    // No orphaned "My Workspace" header, no project chip at Company level
    expect(html).not.toContain(">My Workspace<")
    expect(html).not.toContain('data-testid="sidebar-work-project-chip"')

    // Zero duplicate labels across the entire sidebar
    expect(countOccurrences(html, "Approvals &amp; Tasks")).toBe(1)
    expect(countOccurrences(html, ">Overview<")).toBe(1)
    expect(countOccurrences(html, ">Schedule<")).toBe(1)
    expect(countOccurrences(html, ">Media Assets<")).toBe(1)
    expect(countOccurrences(html, ">Brand Kit<")).toBe(1)
    expect(countOccurrences(html, ">Brain<")).toBe(0)
    expect(items.find(item=>item.id==="company-brain")).toMatchObject({group:"engine",badge:3})
    expect(html).not.toContain("Company Assets")
    expect(html).not.toContain("Company Brand Kit")
    expect(html).not.toContain("Company Brain")
    expect(html).not.toContain("Project Assets")
    expect(html).not.toContain("Project Brain")
    expect(html).not.toContain(">Insights<")

    expect(html).toContain("AI Engine")
    expect(html).not.toContain('data-testid="nav-company-workflows"')
    expect(html).not.toContain('data-testid="nav-company-runs"')
    expect(html).toContain('data-testid="nav-company-agents"')
    expect(html).toContain('data-testid="nav-agent-team-list"')

    // Settings collapsed by default with alert dot when connectors need attention
    expect(html).toContain('data-testid="section-alert-settings"')
    expect(html).not.toContain("Website assistants")
    expect(html).not.toContain("Website Assistants")
  })

  it("renders the same navigation inside a Project with subtle WORK project chip, ZERO duplicates, and Project Settings in SETTINGS", () => {
    const activeProject = DEMO_ORG.projects[0]
    const items = companyNavItems({
      org: DEMO_ORG,
      hasAssets: true,
      inProject: true,
      projectId: activeProject.id,
      projectSlug: activeProject.slug,
      activeProjectView: "overview",
      canManageProject: true,
      tasksBadge: 4,
      runsBadge: 2,
      brainBadge: 3,
      connectorsBadge: 1,
      connectorsAlertDot: true,
    })

    // Same 6 marketing and customer items & 2 RESOURCES items
    expect(items.filter((i) => i.group === "work").map((i) => i.label)).toEqual([
      "Overview",
      "Campaigns",
      "Content Library",
      "Schedule",
      "Customer Inbox",
      "Leads",
    ])
    expect(items.filter((i) => i.group === "resources").map((i) => i.label)).toEqual([
      "Media Assets",
      "Brand Kit",
    ])

    // Settings includes Project Settings + Channels & Connectors + Org Admin items
    expect(items.filter((i) => i.group === "settings").map((i) => i.label)).toEqual([
      "Channels & Connectors",
      "Project Settings",
      "People",
      "Projects",
      "Usage & Billing",
    ])

    // All overlay links stay on the current project pathname
    expect(items.find((i) => i.id === "company-tasks")?.href).toBe(`/workoptional/${activeProject.slug}?section=tasks`)
    expect(items.find((i) => i.id === "company-schedule")?.href).toBe(`/workoptional/${activeProject.slug}?section=schedule`)
    expect(items.find((i) => i.id === "company-workflows")?.href).toBe(`/workoptional/${activeProject.slug}?section=workflows`)
    expect(items.find((i) => i.id === "company-runs")?.href).toBe(`/workoptional/${activeProject.slug}?section=runs`)
    expect(items.find((i) => i.id === "company-agents")?.href).toBe(`/workoptional/${activeProject.slug}?section=agents`)
    expect(items.some(i=>i.id==="work-ideas")).toBe(false)
    expect(items.find((i) => i.id === "work-content-library")?.href).toBe(`/workoptional/${activeProject.slug}?section=content-library`)

    const html = renderToStaticMarkup(
      <TooltipProvider>
        <DashboardNav
          label="Main navigation"
          org={DEMO_ORG}
          companyItems={items}
          projectLabel={activeProject.name}
          projectSlug={activeProject.slug}
        />
      </TooltipProvider>,
    )

    // Subtle project chip right-aligned beside WORK
    expect(html).toContain('data-testid="sidebar-work-project-chip"')
    expect(html).toContain(activeProject.name)

    // Zero duplicate nav labels inside Project
    expect(countOccurrences(html, "Approvals &amp; Tasks")).toBe(1)
    expect(countOccurrences(html, ">Overview<")).toBe(1)
    expect(countOccurrences(html, ">Schedule<")).toBe(1)
    expect(countOccurrences(html, ">Media Assets<")).toBe(1)
    expect(countOccurrences(html, ">Brand Kit<")).toBe(1)
    expect(countOccurrences(html, ">Brain<")).toBe(0)
    expect(items.find(item=>item.id==="company-brain")).toMatchObject({group:"engine",badge:3})
    expect(html).not.toContain("Company Assets")
    expect(html).not.toContain("Company Brand Kit")
    expect(html).not.toContain("Company Brain")
    expect(html).not.toContain("Project Assets")
    expect(html).not.toContain("Project Brain")

    // Agent Team starts collapsed inside a Project
    expect(html).toContain('data-testid="nav-company-agents"')
    expect(html).not.toContain('data-testid="nav-agent-team-list"')
  })

  it("renders collapsed icon rail with 100% group parity and zero duplicates in Project view", () => {
    const activeProject = DEMO_ORG.projects[0]
    const items = companyNavItems({
      org: DEMO_ORG,
      hasAssets: true,
      inProject: true,
      projectId: activeProject.id,
      projectSlug: activeProject.slug,
      canManageProject: true,
      tasksBadge: 4,
      runsBadge: 1,
    })

    const html = renderToStaticMarkup(
      <TooltipProvider>
        <DashboardNav
          label="Main navigation"
          org={DEMO_ORG}
          collapsed
          companyItems={items}
          projectLabel={activeProject.name}
          projectSlug={activeProject.slug}
        />
      </TooltipProvider>,
    )

    // Top + WORK (6 items, no standalone Insights)
    expect(html).toContain('data-testid="rail-company-tasks"')
    expect(html).toContain('data-testid="rail-work-overview"')
    expect(html).not.toContain('data-testid="rail-work-ideas"')
    expect(html).toContain('data-testid="rail-work-campaigns"')
    expect(html).toContain('data-testid="rail-work-content-library"')
    expect(html).toContain('data-testid="rail-company-schedule"')
    expect(html).toContain('data-testid="rail-work-conversations"')
    expect(html).toContain('data-testid="rail-work-leads"')
    expect(html).not.toContain('data-testid="rail-work-insights"')

    // AI Engine + Resources + Settings
    expect(html).toContain('data-testid="rail-company-workflows"')
    expect(html).toContain('data-testid="rail-agent-team"')
    expect(html).toContain('data-testid="rail-company-runs"')
    expect(html).toContain('data-testid="rail-company-assets"')
    expect(html).toContain('data-testid="rail-company-brand"')
    expect(html).toContain('data-testid="rail-company-brain"')
    expect(html).toContain('data-testid="rail-settings"')

    const order = ["company-tasks","work-overview","work-leads","company-brand","company-assets","agent-team","company-brain","company-workflows","company-runs","settings"]
    const positions = order.map(id=>html.indexOf(`data-testid="rail-${id}"`))
    expect(positions).toEqual([...positions].sort((a,b)=>a-b))
  })

  it("maps ?section=insights deep-link alias onto the Overview nav item active state", () => {
    const companyItems = companyNavItems({
      org: DEMO_ORG,
      hasAssets: true,
      inProject: false,
      activeSection: "insights",
    })
    expect(companyItems.find((i) => i.id === "work-overview")?.active).toBe(true)

    const projectItems = companyNavItems({
      org: DEMO_ORG,
      hasAssets: true,
      inProject: true,
      projectId: DEMO_ORG.projects[0].id,
      activeSection: "insights",
    })
    expect(projectItems.find((i) => i.id === "work-overview")?.active).toBe(true)
  })

  it("renders ResourceScopeBar with This Project | Company Base toggle for Project resources", () => {
    const html = renderToStaticMarkup(
      <ResourceScopeBar
        resourceLabel="Brain"
        projectName="WorkOptional Book Launch"
        companyName="WorkOptional"
        value="project"
        onChange={() => {}}
      />,
    )
    expect(html).toContain('data-testid="resource-scope-bar"')
    expect(html).toContain('data-testid="resource-scope-project"')
    expect(html).toContain('data-testid="resource-scope-company"')
    expect(html).toContain("This Project")
    expect(html).toContain("Company Base")
  })

  it("pre-scopes ApprovalsHub and CompanyScheduleView when initialProjectId is supplied while keeping All projects selectable", () => {
    const projectId = DEMO_ORG.projects[0].id

    const approvalsHtml = renderToStaticMarkup(
      <ApprovalsHub
        org={DEMO_ORG}
        projects={DEMO_ORG.projects}
        initialProjectId={projectId}
      />,
    )
    expect(approvalsHtml).toContain('data-testid="approvals-filter-popover"')
    expect(approvalsHtml).toContain('data-testid="approvals-active-filter-chips"')
    expect(approvalsHtml).toContain(DEMO_ORG.projects[0].name)

    const scheduleHtml = renderToStaticMarkup(
      <CompanyScheduleView
        org={DEMO_ORG}
        projects={DEMO_ORG.projects}
        initialProjectId={projectId}
      />,
    )
    expect(scheduleHtml).toContain('data-testid="schedule-filter-popover"')
    expect(scheduleHtml).toContain('data-testid="schedule-active-filter-chips"')
    expect(scheduleHtml).toContain(DEMO_ORG.projects[0].name)
  })

  it("highlights legacy #inbox and #schedule routes and hides Settings for non-admin members", () => {
    const memberOrg: Company = { ...DEMO_ORG, canCreate: false }
    const inboxItems = companyNavItems({
      org: memberOrg,
      hasAssets: true,
      inProject: true,
      projectId: DEMO_ORG.projects[0].id,
      activeProjectView: "inbox",
      canManageProject: false,
    })
    expect(inboxItems.find((i) => i.id === "company-tasks")?.active).toBe(true)
    expect(inboxItems.find((i) => i.id === "company-schedule")?.active).toBe(false)
    expect(inboxItems.some((i) => i.group === "settings")).toBe(false)

    const scheduleItems = companyNavItems({
      org: memberOrg,
      hasAssets: true,
      inProject: true,
      projectId: DEMO_ORG.projects[0].id,
      activeProjectView: "schedule",
      canManageProject: false,
    })
    expect(scheduleItems.find((i) => i.id === "company-schedule")?.active).toBe(true)
    expect(scheduleItems.find((i) => i.id === "company-tasks")?.active).toBe(false)
  })

  it("renders strictly ONE active highlight when an overlay section is active inside a Project", () => {
    const activeProject = DEMO_ORG.projects[0]
    const items = companyNavItems({
      org: DEMO_ORG,
      hasAssets: true,
      inProject: true,
      projectId: activeProject.id,
      projectSlug: activeProject.slug,
      activeProjectView: "overview",
      activeSection: "workflows",
      canManageProject: true,
    })

    expect(items.find((i) => i.id === "company-workflows")?.active).toBe(true)
    expect(items.find((i) => i.id === "work-overview")?.active).toBe(false)

    const html = renderToStaticMarkup(
      <TooltipProvider>
        <DashboardNav
          label="Main navigation"
          org={DEMO_ORG}
          companyItems={items}
          projectLabel={activeProject.name}
          projectSlug={activeProject.slug}
        />
      </TooltipProvider>,
    )

    expect(html).toContain('data-testid="sidebar-work-project-chip"')
    expect(countOccurrences(html, 'aria-current="page"')).toBe(1)
  })
})
