import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("../assistant/state", () => ({ useAssistant: () => null }))

import type { Company } from "../../lib/entry-path"
import {
  getWorkflowsForAgent,
  getWorkflowsState,
  resetWorkflowsStore,
  runWorkflowDryRun,
  updateTriggerBinding,
  updateWorkflowFollowers,
  updateWorkflowOutputScope,
  updateWorkflowStep,
} from "../../lib/workflows/index"
import { getServerStudioAgents } from "../agent-team/agent-studio-seed"
import { AgentDetailView } from "../agent-team/agent-detail-view"
import {
  CompanyWorkflowsView,
  filterAndSortWorkflows,
  resolveWorkflowsDirectoryTab,
} from "./company-workflows-view"
import { WorkflowRunReport } from "./workflow-run-report"
import { WorkflowStudio } from "./workflow-studio"
import { WorkflowTriggersFollowers } from "./workflow-triggers-followers"

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u

const ORG_ADMIN: Company = {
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
  ],
}

const ORG_MEMBER: Company = {
  ...ORG_ADMIN,
  canCreate: false,
}

afterEach(() => {
  resetWorkflowsStore(ORG_ADMIN.slug)
})

describe("Company -> Workflows Visual Studio (Slice 7)", () => {
  it("renders all 9 seeded WorkOptional Book 2 workflows across 4 pillars with live expired connector alert and zero emojis/costs", () => {
    const state = getWorkflowsState(ORG_ADMIN.slug)
    expect(state.workflows).toHaveLength(9)

    const html = renderToStaticMarkup(
      <CompanyWorkflowsView org={ORG_ADMIN} initialWorkflows={state.workflows} />,
    )
    expect(html).toContain('data-testid="company-workflows"')
    expect(html).toContain('data-testid="new-workflow-btn"')
    expect(html).not.toContain("Org Admin · Can publish")

    // Buffer-clean 2-row header: underline tabs + single unified Filter popover, no splayed pill row or verbose subtitle.
    expect(html).toContain('data-testid="workflows-tab-workflows"')
    expect(html).toContain('data-testid="workflows-tab-recurring"')
    expect(html).toMatch(/data-testid="workflows-tab-workflows"[^>]*aria-selected="true"/)
    expect(html).toContain('data-testid="workflows-filter-popover-trigger"')
    expect(html).toContain('data-testid="workflows-search-input"')
    expect(html).toContain('data-testid="workflows-sort-popover-trigger"')
    expect(html).not.toContain("pillar-filter-")
    expect(html).not.toContain("All (9)")
    expect(html).not.toContain("Orchestrate your 8 company specialists, human GO gates, and connected channels.")
    expect(html).not.toContain('data-testid="workflows-active-filter-chips"')

    // Categories still show on workflow cards across all four pillars.
    expect(html).toContain("Strategy &amp; Audit")
    expect(html).toContain("Content &amp; Video")
    expect(html).toContain("Channel Ops")
    expect(html).toContain("Lead &amp; Sales")
    // Live connector store seeds Facebook Page as token_expired -> workflow cards referencing facebook-page alert cleanly
    expect(html).toContain("Facebook Page token expired")
    expect(html).toContain("Reconnect")

    for (const wf of state.workflows) {
      expect(html).toContain(`data-testid="workflow-card-${wf.id}"`)
    }
    expect(EMOJI_RE.test(html)).toBe(false)
    expect(/\$\d/.test(html)).toBe(false)
  })

  it("opens Workflow Studio with Flow Canvas, Node Inspector, Pin Sample Data, and step config updates", () => {
    const state = getWorkflowsState(ORG_ADMIN.slug)
    const wf = state.workflows[0]!
    const firstStep = wf.publishedSteps[0]!
    const firstTrigger = wf.triggers[0]!

    // Edit step config & Pin Sample Data in store
    updateWorkflowStep(ORG_ADMIN.slug, wf.id, firstStep.id, {
      name: "Updated Specialist Step",
    })
    updateTriggerBinding(ORG_ADMIN.slug, wf.id, firstTrigger.id, {
      samplePayload: { ...firstTrigger.samplePayload, edition: "Book 2 AI Age" },
    })

    const updated = getWorkflowsState(ORG_ADMIN.slug).workflows.find((w) => w.id === wf.id)!
    expect(updated.hasDraft).toBe(true)

    const html = renderToStaticMarkup(
      <WorkflowStudio
        org={ORG_ADMIN}
        workflow={updated}
        canAdmin
        expiredConnectorIds={["facebook-page"]}
        initialTab="canvas"
        onBack={() => {}}
        onSelectWorkflow={() => {}}
      />,
    )
    expect(html).toContain('data-testid="workflow-studio"')
    expect(html).toContain('data-testid="workflow-flow-canvas"')
    expect(html).toContain('data-testid="workflow-node-inspector"')
    expect(html).toContain('data-testid="run-showcase-btn"')
    expect(html).toContain('data-testid="workflow-publish-btn"')
    expect(html).toContain("Updated Specialist Step")
    expect(html).toContain("Pin sample data")
    expect(EMOJI_RE.test(html)).toBe(false)
  })

  it("runs Showcase Dry-run with external side effects blocked, quality rework simulation, KPI strip, Saved Asset lineage, and Recommended Adjustments", () => {
    const state = getWorkflowsState(ORG_ADMIN.slug)
    // Pick a workflow that includes both a Quality Gate and Recommended Adjustments
    const withQualityGate =
      state.workflows.find((w) => w.publishedSteps.some((s) => s.kind === "quality_gate")) ??
      state.workflows[0]!
    const withRecommendations =
      state.workflows.find((w) => (w.showcaseArtifact?.recommendedActions?.length ?? 0) > 0) ??
      state.workflows[0]!

    const reworkRun = runWorkflowDryRun(ORG_ADMIN.slug, withQualityGate.id, {
      simulateQualityRework: true,
      projectId: ORG_ADMIN.projects[0]!.id,
    })
    expect(reworkRun).not.toBeNull()
    expect(reworkRun!.externalSideEffectsBlocked).toBe(true)
    expect(reworkRun!.steps.some((s) => s.status === "rework_passed")).toBe(true)

    const recRun = runWorkflowDryRun(ORG_ADMIN.slug, withRecommendations.id, {
      projectId: ORG_ADMIN.projects[0]!.id,
    })
    expect(recRun).not.toBeNull()
    expect(recRun!.savedAsset?.bucket).toBe("rr-assets")

    const reportHtml = renderToStaticMarkup(
      <WorkflowRunReport
        orgSlug={ORG_ADMIN.slug}
        workflow={withRecommendations}
        run={recRun!}
      />,
    )
    expect(reportHtml).toContain('data-testid="workflow-run-report"')
    expect(reportHtml).toContain('data-testid="report-kpi-strip"')
    expect(reportHtml).toContain('data-testid="report-deliverable-card"')
    expect(reportHtml).toContain('data-testid="report-saved-asset-lineage"')
    expect(reportHtml).toContain('data-testid="report-recommended-actions"')
    expect(reportHtml).toContain("External side effects blocked")
    expect(reportHtml).toContain("rr-assets")
    expect(EMOJI_RE.test(reportHtml)).toBe(false)
    expect(/\$\d/.test(reportHtml)).toBe(false)
  })

  it("updates Followers, Notification switches, and Output Asset Scope on Triggers & Followers tab", () => {
    const wf = getWorkflowsState(ORG_ADMIN.slug).workflows[0]!
    updateWorkflowFollowers(
      ORG_ADMIN.slug,
      wf.id,
      [
        { id: "usr-sonny", name: "Sonny", role: "org_admin" },
        { id: "usr-san", name: "San Eng", role: "org_admin" },
      ],
      { completed: true, waitingGo: true, failed: false },
    )
    updateWorkflowOutputScope(ORG_ADMIN.slug, wf.id, "project")

    const updated = getWorkflowsState(ORG_ADMIN.slug).workflows.find((w) => w.id === wf.id)!
    expect(updated.followers.map((f) => f.name)).toEqual(["Sonny", "San Eng"])
    expect(updated.notifyOn.failed).toBe(false)
    expect(updated.outputAssetScope).toBe("project")

    const html = renderToStaticMarkup(
      <WorkflowTriggersFollowers
        workflow={updated}
        canEdit
        onUpdateTrigger={() => {}}
        onUpdateFollowers={() => {}}
        onUpdateOutputScope={() => {}}
        onRollbackVersion={() => {}}
      />,
    )
    expect(html).toContain('data-testid="workflow-triggers-followers"')
    expect(html).toContain("Send Run Summary on completion")
    expect(html).toContain("Alert immediately on Waiting Human GO")
    expect(html).toContain("Project Assets (Isolated)")
  })

  it("wires live non-zero Workflows (N) backlinks in Agent Detail for Inky, Scout, Coco, and Cleo", () => {
    const state = getWorkflowsState(ORG_ADMIN.slug)
    expect(getWorkflowsForAgent(state, "inky").length).toBeGreaterThan(0)
    expect(getWorkflowsForAgent(state, "scout").length).toBeGreaterThan(0)
    expect(getWorkflowsForAgent(state, "coco").length).toBeGreaterThan(0)
    expect(getWorkflowsForAgent(state, "cleo").length).toBeGreaterThan(0)

    const studioAgents = getServerStudioAgents()
    const inky = studioAgents.find((a) => a.templateKey === "inky")!
    const cleo = studioAgents.find((a) => a.templateKey === "closer")!

    const inkyHtml = renderToStaticMarkup(
      <AgentDetailView
        agent={inky}
        orgSlug={ORG_ADMIN.slug}
        orgName={ORG_ADMIN.name}
        initialTab="workflows"
        initialWorkflows={state.workflows}
      />,
    )
    expect(inkyHtml).toContain('data-testid="agent-workflows-backlinks"')
    expect(inkyHtml).not.toContain("Workflows (0)")
    expect(inkyHtml).toContain(`/${ORG_ADMIN.slug}?section=workflows&amp;workflow=`)

    const cleoHtml = renderToStaticMarkup(
      <AgentDetailView
        agent={cleo}
        orgSlug={ORG_ADMIN.slug}
        orgName={ORG_ADMIN.name}
        initialTab="workflows"
        initialWorkflows={state.workflows}
      />,
    )
    expect(cleoHtml).toContain('data-testid="agent-workflows-backlinks"')
    expect(cleoHtml).not.toContain("Workflows (0)")
  })

  it("enforces Member vs Admin gating: Member can view and Run Showcase Dry-run, cannot create or publish", () => {
    const dirHtml = renderToStaticMarkup(<CompanyWorkflowsView org={ORG_MEMBER} />)
    expect(dirHtml).not.toContain("Member · View &amp; Dry-run")
    expect(dirHtml).not.toContain('data-testid="new-workflow-btn"')

    const wf = getWorkflowsState(ORG_MEMBER.slug).workflows[0]!
    const studioHtml = renderToStaticMarkup(
      <WorkflowStudio
        org={ORG_MEMBER}
        workflow={{ ...wf, hasDraft: true }}
        canAdmin={false}
        expiredConnectorIds={[]}
        onBack={() => {}}
        onSelectWorkflow={() => {}}
      />,
    )
    expect(studioHtml).toContain('data-testid="run-showcase-btn"')
    expect(studioHtml).not.toContain('data-testid="workflow-publish-btn"')
    expect(studioHtml).not.toContain('data-testid="workflow-discard-btn"')
    expect(studioHtml).toContain("Read-only")
  })

  it("filters workflows to the active project scope when initialProjectId is supplied and offers 1-click switch to All org workflows (Slice 12)", () => {
    const state = getWorkflowsState(ORG_ADMIN.slug)
    const project = ORG_ADMIN.projects[0]!
    const html = renderToStaticMarkup(
      <CompanyWorkflowsView
        org={ORG_ADMIN}
        initialProjectId={project.id}
        initialWorkflows={state.workflows}
      />,
    )
    expect(html).toContain('data-testid="workflows-project-scope-toggle"')
    expect(html).toContain('data-testid="workflows-scope-project"')
    expect(html).toContain('data-testid="workflows-scope-all"')
    expect(html).toMatch(/data-testid="workflows-scope-project"[^>]*aria-pressed="true"/)
    expect(html).not.toContain('data-testid="workflows-active-filter-chips"')
    expect(html).toContain(`Project: ${project.name}`)
    expect(html).toContain("All org workflows")
    expect(html).toContain("Active in project")
    // Reconnect links preserve the active project pathname
    expect(html).toContain(`/${ORG_ADMIN.slug}/${project.slug}?section=connectors`)
  })

  it("filters workflows with multi-select Category and Status groups (OR within a group, AND across groups)", () => {
    const state = getWorkflowsState(ORG_ADMIN.slug)

    const byCategories = filterAndSortWorkflows(state.workflows, {
      categories: ["strategy_audit", "content_video"],
    })
    expect(byCategories.length).toBeGreaterThan(0)
    expect(byCategories.length).toBeLessThan(state.workflows.length)
    expect(new Set(byCategories.map((wf) => wf.category))).toEqual(
      new Set(["strategy_audit", "content_video"]),
    )

    const byStatuses = filterAndSortWorkflows(state.workflows, {
      statuses: ["active", "draft"],
    })
    expect(byStatuses.length).toBeGreaterThan(0)
    expect(byStatuses.every((wf) => wf.status === "active" || wf.status === "draft")).toBe(true)

    const combined = filterAndSortWorkflows(state.workflows, {
      categories: ["strategy_audit", "content_video"],
      statuses: ["draft", "paused"],
    })
    expect(
      combined.every(
        (wf) =>
          ["strategy_audit", "content_video"].includes(wf.category) &&
          ["draft", "paused"].includes(wf.status),
      ),
    ).toBe(true)

    const activeCombined = filterAndSortWorkflows(state.workflows, {
      categories: ["strategy_audit", "content_video"],
      statuses: ["active"],
    })
    expect(activeCombined.length).toBeGreaterThan(0)
    expect(
      activeCombined.every(
        (wf) =>
          ["strategy_audit", "content_video"].includes(wf.category) && wf.status === "active",
      ),
    ).toBe(true)
  })

  it("renders the Recurring Jobs tab from company schedules and honors the ?tab=recurring URL query", () => {
    expect(resolveWorkflowsDirectoryTab(null, "?section=workflows&tab=recurring")).toBe("recurring")
    expect(resolveWorkflowsDirectoryTab(null, "?tab=recurring")).toBe("recurring")
    expect(resolveWorkflowsDirectoryTab("workflows", "?tab=recurring")).toBe("workflows")
    expect(resolveWorkflowsDirectoryTab(null, "?section=workflows")).toBe("workflows")

    const state = getWorkflowsState(ORG_ADMIN.slug)
    const html = renderToStaticMarkup(
      <CompanyWorkflowsView org={ORG_ADMIN} initialTab="recurring" initialWorkflows={state.workflows} />,
    )
    expect(html).toContain('data-testid="workflows-recurring-jobs"')
    expect(html).toMatch(/data-testid="workflows-tab-recurring"[^>]*aria-selected="true"/)
    expect(html).toContain("Daily Learning Digest")
    expect(html).toContain("Morning Competitor &amp; Trend Brief")
    expect(html).toContain("Website &amp; Email Lead Handoff Check")
    for (const id of ["SCH-101", "SCH-102", "SCH-103", "SCH-104", "SCH-105", "SCH-106", "SCH-107", "SCH-108"]) {
      expect(html).toContain(`data-testid="recurring-job-row-${id}"`)
    }
    expect(html).toContain("0 8 * * *")
    expect(html).not.toContain('data-testid="workflow-card-')
    expect(html).not.toContain('data-testid="workflows-filter-popover-trigger"')
    expect(html).not.toContain('data-testid="workflows-active-filter-chips"')
    expect(EMOJI_RE.test(html)).toBe(false)
    expect(/\$\d/.test(html)).toBe(false)
  })
})
