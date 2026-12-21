import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

vi.mock("../assistant/state", () => ({
  useAssistant: () => null,
}))

import { FIXED_AGENT_TEAM } from "./agent-team"
import { CompanyMark, companyInitials } from "./company-mark"
import { companyNavItems, DashboardNav } from "./dashboard-nav"
import { clampFlyoutPosition } from "./rail-flyout"
import {
  clampSidebarWidth,
  ResizableSidebar,
  shouldSnapToRail,
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
} from "./resizable-sidebar"
import { CompanyAgentTeamView } from "./shell-placeholder"

describe("CompanyMark & companyInitials", () => {
  it("generates smart 2-character monograms for multi-word, CamelCase, single-word, and empty names", () => {
    expect(companyInitials("Mộc Bakery")).toBe("MB")
    expect(companyInitials("WorkOptional")).toBe("WO")
    expect(companyInitials("RevenuesRocket")).toBe("RR")
    expect(companyInitials("Alpha")).toBe("AL")
    expect(companyInitials("x")).toBe("X")
    expect(companyInitials("   ")).toBe("C")
  })

  it("renders logo image when logoUrl is provided and monogram fallback when absent", () => {
    const withLogo = renderToStaticMarkup(
      <CompanyMark name="WorkOptional" logoUrl="https://cdn.example/logo.svg" size="md" />,
    )
    expect(withLogo).toContain("<img")
    expect(withLogo).toContain('src="https://cdn.example/logo.svg"')
    expect(withLogo).toContain('alt="WorkOptional"')

    const fallback = renderToStaticMarkup(<CompanyMark name="WorkOptional" size="md" />)
    expect(fallback).not.toContain("<img")
    expect(fallback).toContain(">WO<")
  })
})

describe("Fixed 8-Agent Team & CompanyAgentTeamView", () => {
  it("defines the exact 8 canonical fixed agents in order", () => {
    expect(FIXED_AGENT_TEAM.map((a) => [a.id, a.name, a.shortRole])).toEqual([
      ["chief", "Ikigai", "Lead"],
      ["ollie", "Ollie", "Brand"],
      ["scout", "Scout", "Analyst"],
      ["inky", "Inky", "Creator"],
      ["bea", "Bea", "Scheduler"],
      ["zip", "Zip", "Publish"],
      ["coco", "Coco", "Replies"],
      ["closer", "Cleo", "Closer"],
    ])
  })

  it("renders all 8 SVG mascots in Company overview and individual detail view", () => {
    const overview = renderToStaticMarkup(
      <CompanyAgentTeamView orgSlug="workoptional" orgName="WorkOptional" />,
    )
    expect(overview).toContain('data-testid="company-agent-team"')
    expect(overview.match(/<svg/g)?.length).toBe(8)
    for (const member of FIXED_AGENT_TEAM) {
      expect(overview).toContain(member.name)
      expect(overview).toContain(member.shortRole)
    }

    const detail = renderToStaticMarkup(
      <CompanyAgentTeamView orgSlug="workoptional" orgName="WorkOptional" selectedAgentId="closer" />,
    )
    expect(detail).toContain('data-testid="company-agent-detail"')
    expect(detail).toContain("Cleo")
    expect(detail).toContain("All 8 agents")
  })
})

describe("ResizableSidebar clamping & snap-to-rail", () => {
  it("clamps width within 210..360px and snaps to rail below 145px", () => {
    expect(SIDEBAR_DEFAULT_WIDTH).toBe(252)
    expect(clampSidebarWidth(180)).toBe(SIDEBAR_MIN_WIDTH)
    expect(clampSidebarWidth(268.4)).toBe(268)
    expect(clampSidebarWidth(480)).toBe(SIDEBAR_MAX_WIDTH)
    expect(clampSidebarWidth(Number.NaN)).toBe(SIDEBAR_DEFAULT_WIDTH)

    expect(shouldSnapToRail(144)).toBe(true)
    expect(shouldSnapToRail(100)).toBe(true)
    expect(shouldSnapToRail(145)).toBe(false)
    expect(shouldSnapToRail(252)).toBe(false)
  })

  it("renders accessible resize separator and marks inactive layer aria-hidden", () => {
    const expanded = renderToStaticMarkup(
      <ResizableSidebar
        collapsed={false}
        width={252}
        onWidthChange={() => {}}
        onCollapsedChange={() => {}}
        expandedContent={<div>Expanded</div>}
        railContent={<div>Rail</div>}
      />,
    )
    expect(expanded).toContain('role="separator"')
    expect(expanded).toContain('aria-label="Resize sidebar"')
    expect(expanded).toContain('aria-valuemin="210"')
    expect(expanded).toContain('aria-valuemax="360"')
    expect(expanded).toContain('aria-valuenow="252"')
    expect(expanded).toContain('data-collapsed="false"')

    const collapsed = renderToStaticMarkup(
      <ResizableSidebar
        collapsed
        width={252}
        onWidthChange={() => {}}
        onCollapsedChange={() => {}}
        expandedContent={<div>Expanded</div>}
        railContent={<div>Rail</div>}
      />,
    )
    expect(collapsed).toContain('data-collapsed="true"')
    expect(collapsed).toContain('aria-valuenow="60"')
  })
})

describe("RailFlyout positioning clamping", () => {
  it("clamps group flyouts near the bottom of short viewports so they stay strictly on screen", () => {
    const pos = clampFlyoutPosition(
      { right: 60, top: 660, height: 40 },
      { width: 244, height: 320 },
      { width: 1280, height: 720 },
      "group",
    )
    expect(pos.left).toBe(74)
    expect(pos.top).toBe(392)
    expect(pos.top + 320).toBeLessThanOrEqual(720 - 8)
  })

  it("centers label pills vertically on the trigger and keeps 8px viewport gutters", () => {
    const pos = clampFlyoutPosition(
      { right: 60, top: 100, height: 40 },
      { width: 150, height: 32 },
      { width: 1280, height: 720 },
      "label",
    )
    expect(pos.left).toBe(74)
    expect(pos.top).toBe(104)
  })
})

describe("DashboardNav Company & Admin gating", () => {
  it("renders all 8 SVG mascots expanded by default at Company level and hides Settings for non-admins", () => {
    const memberOrg = { id: "o1", slug: "wo", name: "WorkOptional", canCreate: false, projects: [] }
    const html = renderToStaticMarkup(
      <DashboardNav
        label="Main navigation"
        org={memberOrg}
        companyItems={companyNavItems({ org: memberOrg, hasAssets: true, inProject: false })}
      />,
    )
    expect(html).toContain('data-testid="sidebar-zone-engine"')
    expect(html).toContain("AI Engine")
    expect(html).toContain('data-testid="nav-agent-team-list"')
    for (const member of FIXED_AGENT_TEAM) {
      expect(html).toContain(`data-testid="nav-agent-${member.id}"`)
    }
    expect(html).not.toContain('data-testid="sidebar-zone-settings"')

    const adminOrg = { ...memberOrg, canCreate: true }
    const adminHtml = renderToStaticMarkup(
      <DashboardNav
        label="Main navigation"
        org={adminOrg}
        companyItems={companyNavItems({ org: adminOrg, hasAssets: true, inProject: false })}
      />,
    )
    expect(adminHtml).toContain('data-testid="sidebar-zone-settings"')
  })
})
