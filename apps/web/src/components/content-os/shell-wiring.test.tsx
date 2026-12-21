import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { Company } from "../../lib/entry-path"
import { Dashboard } from "../shell/dashboard"
import { CompanyOverviewView } from "./company-overview-view"
import { ContentLibraryView } from "./content-library-view"
import { buildContentScope } from "./scope-helpers"

vi.mock("../assistant/state", () => ({
  PersonalProvider: ({ children }: { children: React.ReactNode }) => children,
  useAssistant: () => null,
}))
vi.mock("@/lib/data/client", () => ({ IS_MOCK: false, getClient: () => null }))
vi.mock("@/lib/auth", () => ({ useSession: () => ({ email: "admin@workoptional.co" }) }))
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

const ADMIN_ORG: Company = {
  id: "org_wo",
  slug: "workoptional",
  name: "WorkOptional",
  canCreate: true,
  projects: [
    {
      id: "proj_book2",
      slug: "the-ten-commandments-for-the-ai-age",
      name: "The Ten Commandments for the AI Age",
      role: "owner",
      active: true,
    },
    {
      id: "proj_academy",
      slug: "workoptional-academy",
      name: "WorkOptional Academy",
      role: "admin",
      active: true,
    },
  ],
}

const MEMBER_ORG: Company = {
  ...ADMIN_ORG,
  canCreate: false,
  projects: [ADMIN_ORG.projects[0]],
}

afterEach(() => vi.unstubAllGlobals())

function renderDashboard(search: string, org: Company = ADMIN_ORG) {
  vi.stubGlobal("window", { location: new URL("https://example.invalid/workoptional" + search) })
  return renderToStaticMarkup(
    <Dashboard org={org} orgs={[org]}>
      Home
    </Dashboard>,
  )
}

describe("Slice 13D: Live Content OS Shell Wiring & RBAC Scope", () => {
  it("enforces RBAC project scope: Org Admin gets This Project | All toggle while restricted member does not", () => {
    const adminCtx = buildContentScope(ADMIN_ORG, "proj_book2")
    expect(adminCtx.scope.canSeeAllProjects).toBe(true)
    expect(adminCtx.scope.activeProjectId).toBe("proj_book2")
    expect(adminCtx.scope.allowedProjectIds).toEqual(["proj_book2", "proj_academy"])

    const adminHtml = renderToStaticMarkup(
      <ContentLibraryView
        orgSlug={ADMIN_ORG.slug}
        orgName={ADMIN_ORG.name}
        scope={adminCtx.scope}
        projects={adminCtx.projects}
        defaultProjectId={adminCtx.defaultProjectId}
        defaultProjectName={adminCtx.defaultProjectName}
      />,
    )
    expect(adminHtml).toContain('data-testid="content-scope-project"')
    expect(adminHtml).toContain('data-testid="content-scope-all"')

    const memberCtx = buildContentScope(MEMBER_ORG, "proj_book2")
    expect(memberCtx.scope.canSeeAllProjects).toBe(false)
    expect(memberCtx.scope.allowedProjectIds).toEqual(["proj_book2"])

    const memberHtml = renderToStaticMarkup(
      <ContentLibraryView
        orgSlug={MEMBER_ORG.slug}
        orgName={MEMBER_ORG.name}
        scope={memberCtx.scope}
        projects={memberCtx.projects}
        defaultProjectId={memberCtx.defaultProjectId}
        defaultProjectName={memberCtx.defaultProjectName}
      />,
    )
    expect(memberHtml).not.toContain('data-testid="content-scope-all"')
  })

  it("renders CompanyOverviewView Summary, Insights, and Day-0 onboarding cleanly", () => {
    const summaryHtml = renderToStaticMarkup(
      <CompanyOverviewView org={ADMIN_ORG} initialTab="summary" />,
    )
    expect(summaryHtml).toContain('data-testid="company-overview-header"')
    expect(summaryHtml).toContain('data-testid="overview-tab-summary"')
    expect(summaryHtml).toContain('data-testid="overview-tab-insights"')
    expect(summaryHtml).toContain('data-testid="overview-up-next"')
    expect(summaryHtml).toContain('data-testid="overview-active-projects"')
    expect(summaryHtml).toContain("Posting Goal")

    const insightsHtml = renderToStaticMarkup(
      <CompanyOverviewView org={ADMIN_ORG} initialTab="insights" />,
    )
    expect(insightsHtml).toContain('data-testid="workspace-insights"')
    expect(insightsHtml).toContain("7 Days")
    expect(insightsHtml).toContain("30 Days")

    const emptyHtml = renderToStaticMarkup(
      <CompanyOverviewView org={ADMIN_ORG} initialTab="summary" initialEmpty />,
    )
    expect(emptyHtml).toContain('data-testid="overview-day0-onboarding"')
    expect(emptyHtml).toContain("5 steps")
  })

  it("wires live ContentLibraryView, NotesIdeasView, CompanyOverviewView, and Campaigns in Dashboard", () => {
    const libraryHtml = renderDashboard("?section=content-library")
    expect(libraryHtml).toContain('data-testid="content-library-header"')
    expect(libraryHtml).toContain("Content Library")
    expect(libraryHtml).toContain("New Post")

    const ideasHtml = renderDashboard("?section=ideas")
    expect(ideasHtml).toContain("Notes &amp; Ideas")
    expect(ideasHtml).toContain("Board")
    expect(ideasHtml).toContain("Gallery")

    const overviewHtml = renderDashboard("?section=overview")
    expect(overviewHtml).toContain('data-testid="company-overview-header"')
    expect(overviewHtml).toContain('data-testid="overview-tab-summary"')

    const insightsHtml = renderDashboard("?section=insights")
    expect(insightsHtml).toContain('data-testid="workspace-insights"')
    expect(insightsHtml).toContain("30 Days")

    const campaignsHtml = renderDashboard("?section=campaigns")
    expect(campaignsHtml).toContain('data-testid="workspace-campaigns"')
    expect(campaignsHtml).toContain("The Ten Commandments for the AI Age")

    const convosHtml = renderDashboard("?section=conversations")
    expect(convosHtml).toContain('data-testid="workspace-conversations"')
    expect(convosHtml).toContain("Open Inbox")

    const leadsHtml = renderDashboard("?section=leads")
    expect(leadsHtml).toContain('data-testid="workspace-leads"')
    expect(leadsHtml).toContain("Open Leads")
  })
})
