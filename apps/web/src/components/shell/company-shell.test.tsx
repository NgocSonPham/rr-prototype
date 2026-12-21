import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, expect, it, vi } from "vitest"
import { TooltipProvider } from "../ui/tooltip"
import { companyNavItems, DashboardNav, findProject } from "./dashboard-nav"
import { Dashboard } from "./dashboard"

vi.mock("../assistant/state", () => ({
  PersonalProvider: ({ children }: { children: React.ReactNode }) => children,
  useAssistant: () => null,
}))
vi.mock("@/lib/data/client", () => ({ IS_MOCK: false }))
vi.mock("@/lib/auth", () => ({ useSession: () => ({ email: "member@example.invalid" }) }))
vi.mock("@/lib/use-size", () => ({ useWindowWidth: () => 1440 }))
vi.mock("@/lib/release", () => ({ IS_RELEASE: false, ACCOUNT_HREF: "#account" }))
vi.mock("@/components/auth/account-avatar", () => ({ AccountAvatar: () => null }))
vi.mock("@/components/ui/command", () => import("../ui/command"))
vi.mock("@/components/ui/dialog", () => import("../ui/dialog"))
vi.mock("@/components/ui/tooltip", () => import("../ui/tooltip"))
vi.mock("@/lib/utils", () => import("../../lib/utils"))
vi.mock("@/components/ui/button", () => import("../ui/button"))
vi.mock("@/components/ui/dropdown-menu", () => import("../ui/dropdown-menu"))
vi.mock("@/components/ui/sheet", () => import("../ui/sheet"))

const org = { id: "a", slug: "alpha", name: "Alpha", projects: [], canCreate: false }

afterEach(() => vi.unstubAllGlobals())

function render(search: string, assets?: React.ReactNode, customOrg = org) {
  vi.stubGlobal("window", { location: new URL("https://example.invalid/alpha" + search) })
  return renderToStaticMarkup(
    <Dashboard org={customOrg} orgs={[customOrg]} assets={assets}>
      Conversation
    </Dashboard>,
  )
}

it("leaves Assets disabled without integration at Company level and hides creation & Settings for members", () => {
  const html = render("?library=assets")
  expect(html).toContain("Approvals &amp; Tasks")
  expect(html).toContain("Schedule")
  expect(html).toContain("Agent Team")
  expect(html).toContain("Workflows")
  expect(html).not.toContain("Company Home")
  expect(html).not.toContain('data-testid="nav-company-assets"')
  expect(html).not.toContain('data-testid="sidebar-zone-settings"')
  expect(html).not.toContain("?new=1")
})

it("shows Settings and Projects creation only for Org Admins (canCreate=true)", () => {
  const adminOrg = { ...org, canCreate: true }
  const homeHtml = render("", undefined, adminOrg)
  expect(homeHtml).toContain('data-testid="sidebar-zone-settings"')
  expect(homeHtml).toContain('data-testid="rail-settings"')

  const projectsHtml = render("?section=projects", undefined, adminOrg)
  expect(projectsHtml).toContain("New project")
  expect(projectsHtml).toContain("?new=1")
})

it("only displays supplied assets when requested", () => {
  const assets = <p>Library content</p>
  const home = render("", assets)
  expect(home).toContain('href="/alpha?library=assets"')
  expect(home).not.toContain("Company Home")
  expect(home).not.toContain("Library content")
  expect(home).toContain("Conversation")
  expect(render("?library=assets", assets)).toContain("Library content")
})

it("never preselects a previously active project or shows project-only settings at company level", () => {
  const project = { id: "one", name: "Previous workspace", slug: "one", role: "member", active: true }
  const company = { ...org, projects: [project] }
  const html = renderToStaticMarkup(
    <Dashboard org={company} orgs={[company]}>
      Conversation
    </Dashboard>,
  )
  expect(html).toContain("Select project")
  expect(html).not.toContain("Company Home")
  expect(html).not.toContain("Previous workspace")
  expect(html).not.toContain('data-testid="sidebar-work-project-chip"')
  expect(html).not.toMatch(/Project Assets|Project Settings|New chat|Website Assistants/)
  expect(html).not.toContain("?new=1")
})

it("uses only the permitted project id supplied by the route", () => {
  const one = { id: "one", name: "One", slug: "one", role: "viewer", active: true }
  const two = { ...one, id: "two", name: "Two", slug: "two", active: false }
  const company = { ...org, projects: [one, two] }
  expect(findProject(company)).toBeUndefined()
  expect(findProject(company, "other-company")).toBeUndefined()
  expect(findProject(company, two.id)).toBe(two)
})

it.each([false, true])("orders Marketing, Customers, Brand & Team and AI Engine cleanly at Company & Project (collapsed %s)", (collapsed) => {
  for (const inProject of [false, true]) {
    const items = companyNavItems({ org, hasAssets: true, inProject, projectId: inProject ? "proj_book" : undefined })
    expect(items.some((i) => i.href === (inProject ? "#assets" : "/alpha?library=assets"))).toBe(true)
    expect(items.some((i) => i.id === "company-people")).toBe(false)

    const html = renderToStaticMarkup(
      <TooltipProvider>
        <DashboardNav
          label="Main navigation"
          org={org}
          collapsed={collapsed}
          companyItems={items}
          projectLabel={inProject ? "Book Launch" : undefined}
        />
      </TooltipProvider>,
    )
    expect(html).not.toContain("Company Home")
    expect(items.map(i=>i.label)).toEqual(expect.arrayContaining(["Customer Inbox", "Media Assets", "Activity Log"]))
    expect(html).not.toContain("Notes &amp; Ideas")
    if (inProject && !collapsed) {
      expect(html).toContain('data-testid="sidebar-zone-workspace"')
      expect(html).toContain('data-testid="sidebar-zone-work"')
      expect(html).toContain('data-testid="sidebar-work-project-chip"')
      expect(html).toContain('data-testid="sidebar-zone-engine"')
      expect(html).toContain("AI Engine")
      expect(html).not.toContain('data-testid="nav-company-brain"')
      expect(html).toContain('data-testid="sidebar-zone-resources"')
      expect(html).toContain('data-testid="nav-company-agents"')
      expect(html).not.toContain('data-testid="nav-company-workflows"')
      expect(html).not.toContain('data-testid="nav-company-runs"')
      expect(html.indexOf('data-testid="sidebar-zone-workspace"')).toBeLessThan(html.indexOf('data-testid="sidebar-zone-work"'))
      expect(html.indexOf('data-testid="sidebar-zone-work"')).toBeLessThan(html.indexOf('data-testid="sidebar-zone-engine"'))
      expect(html.indexOf('data-testid="sidebar-zone-engine"')).toBeGreaterThan(html.indexOf('data-testid="sidebar-zone-resources"'))
    } else if (inProject && collapsed) {
      expect(html).toContain('data-testid="rail-company-tasks"')
      expect(html).toContain('data-testid="rail-work-overview"')
      expect(html).toContain('data-testid="rail-company-schedule"')
      expect(html).toContain('data-testid="rail-agent-team"')
      expect(html).toContain('data-testid="rail-company-workflows"')
      expect(html).toContain('data-testid="rail-company-runs"')
      expect(html).toContain('data-testid="rail-company-assets"')
      expect(html.indexOf('data-testid="rail-company-tasks"')).toBeLessThan(html.indexOf('data-testid="rail-work-overview"'))
      expect(html.indexOf('data-testid="rail-work-overview"')).toBeLessThan(html.indexOf('data-testid="rail-agent-team"'))
    } else if (!inProject && !collapsed) {
      expect(html).toContain("Approvals &amp; Tasks")
      expect(html).toContain("Schedule")
      expect(html).toContain('data-testid="nav-agent-team-list"')
      expect(html).toContain("Ikigai")
      expect(html).toContain("Cleo")
      expect(html.indexOf("Approvals &amp; Tasks")).toBeLessThan(html.indexOf('data-testid="nav-company-assets"'))
    } else {
      expect(html).toContain('data-testid="rail-company-tasks"')
      expect(html).toContain('data-testid="rail-company-schedule"')
      expect(html).toContain('data-testid="rail-agent-team"')
      expect(html).toContain('data-testid="rail-company-workflows"')
      expect(html).toContain('data-testid="rail-company-runs"')
      expect(html).toContain('data-testid="rail-company-assets"')
    }
  }
})
