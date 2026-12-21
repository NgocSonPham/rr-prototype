import { readFileSync } from "node:fs"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { Company, EntryProject } from "../../lib/entry-path"

vi.mock("@/lib/release", () => ({ IS_RELEASE: false, ACCOUNT_HREF: "#account" }))
vi.mock("@/lib/data/client", () => ({ IS_MOCK: false, getClient: () => null }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }))
vi.mock("@/lib/utils", () => import("../../lib/utils"))
vi.mock("@/lib/project-logo", () => import("../../lib/project-logo"))
vi.mock("@/components/ui/button", () => import("../ui/button"))
vi.mock("@/components/ui/dropdown-menu", () => import("../ui/dropdown-menu"))
import { getWorkflowsState, resetWorkflowsStore } from "../../lib/workflows/index"
import {
  isWebsiteProfileBound,
  ProjectWebsiteBindingView,
  resetProjectWebsiteBindingsForTests,
  toggleProjectWebsiteBinding,
} from "../agent-team/project-website-binding-view"
import { getCocoWebsites } from "../agent-team/coco-websites-store"
import {
  isConnectorBoundToProject,
  ProjectConnectorsView,
  resetProjectConnectorBindingsForTests,
  toggleProjectConnectorBinding,
} from "../connectors/project-connectors-view"
import { ProjectScheduleView } from "../schedule/project-schedule-view"
import { ProjectOverview } from "./project-overview"

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u

const PROJECT: EntryProject = {
  id: "proj-book-2",
  slug: "book-2-ai-age",
  name: "Book 2: The Ten Commandments for the AI Age",
  role: "owner",
  active: true,
}

const ORG: Company = {
  id: "org-wo",
  slug: "workoptional",
  name: "WorkOptional",
  canCreate: true,
  projects: [PROJECT],
}

afterEach(() => {
  resetWorkflowsStore(ORG.slug)
  resetProjectConnectorBindingsForTests(ORG.slug, PROJECT.id)
  resetProjectWebsiteBindingsForTests(ORG.slug, PROJECT.id)
})

describe("Slice P1: Unified Project Overview, Schedule, Connections & Website Chat Binding", () => {
  it("ProjectOverview preserves save_project_brief CAS optimistic locking and renders Command Center Pulse KPIs, Assigned Crew & Workflows", () => {
    // Verify Lead's CAS optimistic locking RPC contract remains verbatim in project-overview.tsx
    const source = readFileSync(
      new URL("./project-overview.tsx", import.meta.url),
      "utf8",
    )
    expect(source).toContain('save_project_brief')
    expect(source).toContain('expected: revision')
    expect(source).toContain('code === "40001"')
    expect(source).toContain("entryMeta(project.id)")

    const workflows = getWorkflowsState(ORG.slug).workflows
    const html = renderToStaticMarkup(
      <ProjectOverview
        initialOrg={ORG}
        initialProject={PROJECT}
        initialWorkflows={workflows}
        initialSaved={{
          description: "Launch campaign for Book 2.",
          goal: "Sell 10,000 copies in Q1.",
          voice: "Calm, grounded, education not advice.",
        }}
      />,
    )
    expect(html).toContain('data-testid="project-overview"')
    expect(html).toContain('data-testid="project-pulse-kpis"')
    expect(html).toContain('data-testid="pulse-kpi-campaigns"')
    expect(html).toContain('data-testid="pulse-kpi-approvals"')
    expect(html).toContain('data-testid="pulse-kpi-leads"')
    expect(html).toContain('data-testid="pulse-kpi-conversations"')
    expect(html).toContain('data-testid="project-assigned-crew"')
    expect(html).toContain('data-testid="project-active-workflows"')
    expect(html).toContain("Manage grants in Company Projects")
    expect(html).toContain("Open in Workflows Studio")
    expect(html).toContain("Project brief")
    expect(html).toContain("Delivery plan")
    expect(html).toContain("Team guidance")
    expect(html).toContain("Launch campaign for Book 2.")
    expect(EMOJI_RE.test(html)).toBe(false)
    expect(/\$\d/.test(html)).toBe(false)
  })

  it("ProjectScheduleView renders Publishing Calendar, Upcoming Timeline, and Project Jobs scoped to the active project", () => {
    const fixedDate = new Date("2026-12-17T10:00:00Z")
    const calHtml = renderToStaticMarkup(
      <ProjectScheduleView org={ORG} project={PROJECT} initialTab="calendar" referenceDate={fixedDate} />,
    )
    expect(calHtml).toContain('data-testid="project-schedule"')
    expect(calHtml).toContain(`Scope: ${PROJECT.name}`)
    expect(calHtml).toContain('data-testid="project-schedule-calendar-grid"')
    expect(calHtml).toContain("View all Company schedules")
    expect(calHtml).toContain("December 2026")
    expect(EMOJI_RE.test(calHtml)).toBe(false)
    expect(/\$\d/.test(calHtml)).toBe(false)

    const timelineHtml = renderToStaticMarkup(
      <ProjectScheduleView org={ORG} project={PROJECT} initialTab="timeline" referenceDate={fixedDate} />,
    )
    expect(timelineHtml).toContain('data-testid="project-schedule-timeline"')

    const jobsHtml = renderToStaticMarkup(
      <ProjectScheduleView org={ORG} project={PROJECT} initialTab="jobs" referenceDate={fixedDate} />,
    )
    expect(jobsHtml).toContain('data-testid="project-schedule-jobs"')
  })

  it("ProjectConnectorsView binds/unbinds Company Connectors with ConnectorBrandIcon and surfaces Token expired alert", () => {
    expect(isConnectorBoundToProject({}, "conn-facebook-page")).toBe(true)
    const unbound = toggleProjectConnectorBinding(ORG.slug, PROJECT.id, "conn-facebook-page", true)
    expect(unbound).toBe(false)
    const rebound = toggleProjectConnectorBinding(ORG.slug, PROJECT.id, "conn-facebook-page", false)
    expect(rebound).toBe(true)

    const html = renderToStaticMarkup(<ProjectConnectorsView org={ORG} project={PROJECT} />)
    expect(html).toContain('data-testid="project-connectors"')
    expect(html).toContain('data-testid="zero-trust-connectors-banner"')
    expect(html).toContain("Credentials live securely in your Company Vault")
    expect(html).toContain('data-testid="brand-icon-facebook_page"')
    expect(html).toContain('data-testid="brand-icon-slack"')
    expect(html).toContain("Token expired")
    expect(html).toContain("Reconnect in Company Vault")
    expect(html).toContain("Personal Connectors")
    expect(EMOJI_RE.test(html)).toBe(false)
    expect(/\$\d/.test(html)).toBe(false)
  })

  it("ProjectWebsiteBindingView lists Coco Website Profiles, binds/unbinds profiles, and links to Coco Studio", () => {
    const websites = getCocoWebsites(ORG.slug)
    expect(websites.length).toBeGreaterThanOrEqual(2)
    expect(isWebsiteProfileBound({}, websites[0]!, 0)).toBe(true)
    expect(isWebsiteProfileBound({}, websites[1]!, 1)).toBe(false)

    const boundSecond = toggleProjectWebsiteBinding(ORG.slug, PROJECT.id, websites[1]!.id, false)
    expect(boundSecond).toBe(true)
    const unboundFirst = toggleProjectWebsiteBinding(ORG.slug, PROJECT.id, websites[0]!.id, true)
    expect(unboundFirst).toBe(false)

    const html = renderToStaticMarkup(<ProjectWebsiteBindingView org={ORG} project={PROJECT} />)
    expect(html).toContain('data-testid="project-website-binding"')
    expect(html).toContain('data-testid="coco-binding-architecture-banner"')
    expect(html).toContain('data-testid="website-routing-preview"')
    expect(html).toContain("Open in Coco Website Studio")
    expect(html).toContain("WorkOptional.ai")
    expect(html).toContain("RevenuesRocket.ai")
    expect(html).toContain("Project Customer Conversations")
    expect(html).toContain("Project Leads CRM (with consent_at)")
    expect(EMOJI_RE.test(html)).toBe(false)
    expect(/\$\d/.test(html)).toBe(false)
  })
})
