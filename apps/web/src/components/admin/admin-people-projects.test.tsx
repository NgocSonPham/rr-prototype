import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it } from "vitest"
import type { Company } from "../../lib/entry-path"
import {
  buildEnrichedProjects,
  createSeedAdminDirectory,
  filterAndSortPeople,
  filterAndSortProjects,
  inviteTeammate,
  resetAdminDirectoryStoreForTests,
  restoreMemberAccess,
  revokeMemberAccess,
  setProjectArchived,
  toggleMemberProjectAccess,
  toggleProjectAgentGrant,
  updateMemberRole,
} from "./admin-directory-store"
import { CompanyPeopleView } from "./company-people-view"
import { CompanyProjectsView } from "./company-projects-view"

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u

const ORG: Company = {
  id: "org-wo",
  slug: "workoptional",
  name: "WorkOptional",
  canCreate: true,
  projects: [
    {
      id: "proj-book-2",
      slug: "book-2-ai-age",
      name: "Book 2: The Ten Commandments for the AI Age",
      role: "owner",
      active: true,
    },
    {
      id: "proj-book-1",
      slug: "book-1-foundation",
      name: "Book 1: WorkOptional Foundation",
      role: "owner",
      active: false,
    },
  ],
}

afterEach(() => {
  resetAdminDirectoryStoreForTests(ORG.slug)
})

describe("Administration -> People & Projects Store", () => {
  it("invites a new teammate, validates duplicates, and scopes assigned projects", () => {
    const invited = inviteTeammate(ORG, {
      name: "Maya Lin",
      email: "maya.lin@workoptional.ai",
      title: "Campaign Strategist",
      role: "member",
      assignedProjectIds: ["proj-book-2"],
    })
    expect(invited.ok).toBe(true)
    if (invited.ok) {
      expect(invited.member.status).toBe("pending")
      expect(invited.member.assignedProjectIds).toEqual(["proj-book-2"])
    }

    const dup = inviteTeammate(ORG, {
      name: "Maya Duplicate",
      email: "MAYA.LIN@workoptional.ai",
      role: "member",
      assignedProjectIds: [],
    })
    expect(dup.ok).toBe(false)
  })

  it("toggles member role and blocks demoting or revoking the last active Org Admin", () => {
    // Seed has 2 active Org Admins: Sonny & San Eng
    const demoteSan = updateMemberRole(ORG, "mem-san-eng", "member")
    expect(demoteSan.ok).toBe(true)

    // Sonny is now the last active Org Admin -> demotion and revocation must be blocked
    const demoteLast = updateMemberRole(ORG, "mem-sonny", "member")
    expect(demoteLast.ok).toBe(false)
    if (!demoteLast.ok) {
      expect(demoteLast.error).toMatch(/last active Org Admin/i)
    }

    const revokeLast = revokeMemberAccess(ORG, "mem-sonny")
    expect(revokeLast.ok).toBe(false)
  })

  it("revokes and restores member access and toggles assigned project visibility", () => {
    const revoked = revokeMemberAccess(ORG, "mem-linh-pham")
    expect(revoked.ok).toBe(true)
    if (revoked.ok) {
      expect(revoked.member.status).toBe("revoked")
      expect(revoked.member.assignedProjectIds).toEqual([])
      expect(revoked.member.revokedReason).toMatch(/Approver revoked/i)
    }

    const restored = restoreMemberAccess(ORG, "mem-linh-pham")
    expect(restored.ok).toBe(true)
    if (restored.ok) {
      expect(restored.member.status).toBe("active")
      expect(restored.member.assignedProjectIds).toEqual(["proj-book-2"])
    }

    const toggled = toggleMemberProjectAccess(ORG, "mem-linh-pham", "proj-book-1")
    expect(toggled?.assignedProjectIds).toEqual(["proj-book-2", "proj-book-1"])
  })

  it("filters and sorts People cleanly by role, status, and search query", () => {
    const seed = createSeedAdminDirectory(ORG)
    const revokedOnly = filterAndSortPeople(seed.members, {
      role: "all",
      status: "revoked",
      query: "",
      sortBy: "name_asc",
    })
    expect(revokedOnly.map((m) => m.name)).toEqual(["Minh Tran"])

    const admins = filterAndSortPeople(seed.members, {
      role: "org_admin",
      status: "all",
      query: "sonny",
      sortBy: "role",
    })
    expect(admins.map((m) => m.name)).toEqual(["Sonny"])
  })

  it("toggles Project Agent Grants (can_run), archives/restores projects, and filters/sorts Projects", () => {
    const before = createSeedAdminDirectory(ORG)
    const initialInky = before.projects["proj-book-2"]?.agentGrants.find((g) => g.agentId === "inky")
    expect(initialInky?.canRun).toBe(true)

    const afterToggle = toggleProjectAgentGrant(ORG, "proj-book-2", "inky")
    expect(afterToggle?.agentGrants.find((g) => g.agentId === "inky")?.canRun).toBe(false)

    const archived = setProjectArchived(ORG, "proj-book-1", true)
    expect(archived?.status).toBe("archived")

    const activeList = filterAndSortProjects(
      buildEnrichedProjects(ORG, {
        ...before,
        projects: {
          ...before.projects,
          "proj-book-2": afterToggle!,
          "proj-book-1": archived!,
        },
      }),
      { status: "active", query: "Commandments", sortBy: "grants_desc" },
    )
    expect(activeList.map((p) => p.id)).toEqual(["proj-book-2"])

    const restored = setProjectArchived(ORG, "proj-book-1", false)
    expect(restored?.status).toBe("active")
  })
})

describe("Administration -> People & Projects Views (SSR & Editorial Standards)", () => {
  it("renders CompanyPeopleView with roster, revoked approver context, universal controls, zero emojis, zero dollar costs", () => {
    const html = renderToStaticMarkup(<CompanyPeopleView org={ORG} />)
    expect(html).toContain('data-testid="company-people"')
    expect(html).toContain('data-testid="invite-teammate-btn"')
    expect(html).toContain('data-testid="people-search-input"')
    expect(html).toContain('data-testid="people-role-filter"')
    expect(html).toContain('data-testid="people-status-filter"')
    expect(html).toContain('data-testid="people-tab-all"')
    expect(html).toContain('data-testid="people-filter-popover-trigger"')
    expect(html).toContain('data-testid="people-sort-popover-trigger"')
    expect(html).toContain("w-full shrink-0 border-b border-border bg-card px-4 sm:px-6 pt-3 pb-0")
    expect(html).not.toContain("Manage Org Admins, Project Members, project access scope, and approval revocation")
    expect(html).not.toContain("active-filter-chips")
    expect(html).toContain("Sonny")
    expect(html).toContain("Linh Pham")
    expect(html).toContain("San Eng")
    expect(html).toContain("Minh Tran")
    expect(html).toContain("Alex Chen")
    expect(EMOJI_RE.test(html)).toBe(false)
    expect(/\$\d/.test(html)).toBe(false)
  })

  it("renders CompanyProjectsView with real projects, 8 SVG agent grants, data isolation note, zero emojis, zero dollar costs", () => {
    const html = renderToStaticMarkup(<CompanyProjectsView org={ORG} />)
    expect(html).toContain('data-testid="company-projects"')
    expect(html).toContain('data-testid="new-project-link"')
    expect(html).toContain('data-testid="projects-search-input"')
    expect(html).toContain('data-testid="projects-tab-active"')
    expect(html).toContain('data-testid="projects-filter-popover-trigger"')
    expect(html).toContain('data-testid="projects-sort-popover-trigger"')
    expect(html).toContain("w-full shrink-0 border-b border-border bg-card px-4 sm:px-6 pt-3 pb-0")
    expect(html).not.toContain("Govern project isolation, member visibility, and published agent run grants")
    expect(html).not.toContain("active-filter-chips")
    expect(html).toContain("Book 2: The Ten Commandments for the AI Age")
    expect(html).toContain('data-testid="project-grant-toggle-inky"')
    expect(html).toContain('data-testid="project-grant-toggle-coco"')
    expect(html).toContain('data-testid="open-project-link"')
    expect(html).toContain('data-testid="view-project-assets-btn"')
    expect(html).toContain("Project Data Isolation")
    expect(EMOJI_RE.test(html)).toBe(false)
    expect(/\$\d/.test(html)).toBe(false)
  })
})
