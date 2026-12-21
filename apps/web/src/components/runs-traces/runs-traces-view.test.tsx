import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import {
  countAttentionRuns,
  createInitialRuns,
  filterRuns,
  formatDurationMs,
  RUNS_PAGE_SIZE,
  sortRuns,
} from "./runs-traces-data"
import { RunsTracesView } from "./runs-traces-view"

const EMOJI_RE = /\p{Extended_Pictographic}/u

const adminOrg = { id: "o1", slug: "workoptional", name: "WorkOptional", canCreate: true, projects: [] }
const memberOrg = { id: "o1", slug: "workoptional", name: "WorkOptional", canCreate: false, projects: [] }

describe("Runs & Traces Data, Filtering & Sorting", () => {
  it("seeds 12 realistic runs and filters accurately by status, category, agent, and search", () => {
    const runs = createInitialRuns()
    expect(runs).toHaveLength(12)
    expect(countAttentionRuns(runs)).toBe(3) // 1 running + 1 loop_detected + 1 failed

    expect(filterRuns(runs, { statusFilter: "running", category: "all", agentId: "all", query: "" })).toHaveLength(1)
    expect(filterRuns(runs, { statusFilter: "alerts", category: "all", agentId: "all", query: "" })).toHaveLength(2)
    expect(filterRuns(runs, { statusFilter: "waiting_go", category: "all", agentId: "all", query: "" })).toHaveLength(2)
    expect(filterRuns(runs, { statusFilter: "all", category: "brain", agentId: "all", query: "" })).toHaveLength(2)
    expect(filterRuns(runs, { statusFilter: "all", category: "all", agentId: "coco", query: "" }).map((r) => r.id)).toEqual([
      "run_06JCOCO_WEB",
    ])
    expect(filterRuns(runs, { statusFilter: "all", category: "all", agentId: "all", query: "SCOUT_DIGEST" }).map((r) => r.id)).toEqual([
      "run_05JSCOUT_DIGEST",
    ])
    expect(formatDurationMs(450)).toBe("450ms")
    expect(formatDurationMs(18400)).toBe("18.4s")
  })

  it("sorts runs accurately by priority, newest, longest duration, and status", () => {
    const runs = createInitialRuns()
    const byPriority = sortRuns(runs, "priority")
    expect(byPriority[0]?.status).toBe("loop_detected")
    expect(byPriority[1]?.status).toBe("failed")
    expect(byPriority[2]?.status).toBe("running")

    const byNewest = sortRuns(runs, "newest")
    expect(byNewest[0]?.id).toBe("run_02JINKY_WF")

    const byDuration = sortRuns(runs, "duration_desc")
    expect(byDuration[0]?.id).toBe("run_01JINKY_LOOP")
    expect(byDuration[1]?.id).toBe("run_12JZIP_ERR")

    const byStatus = sortRuns(runs, "status")
    expect(byStatus[0]?.status).toBe("completed")
  })
})

describe("RunsTracesView — Split Layout, Pagination, Zero Dollar Costs & Role Gating", () => {
  it("renders fixed top header, paginated initial page (8 of 12), filter/sort popovers, waterfall spans, and zero $ costs", () => {
    const html = renderToStaticMarkup(
      <RunsTracesView org={adminOrg} initialExpandedSpanId="sp-loop-2" />,
    )

    expect(html).toContain('data-testid="company-runs-traces"')
    expect(html).toContain('data-testid="runs-fixed-header"')
    expect(html).toContain('data-testid="runs-list-controls"')
    expect(html).toContain('data-testid="runs-list-scroll"')
    expect(html).toContain('data-testid="runs-search-input"')
    expect(html).toContain('data-testid="runs-filter-popover"')
    expect(html).toContain('data-testid="runs-filter-popover-trigger"')
    expect(html).toContain('data-testid="runs-sort-popover"')
    expect(html).toContain('data-testid="runs-sort-popover-trigger"')
    expect(html).not.toContain('data-testid="runs-active-filter-chips"')
    expect(html).toContain('data-testid="runs-pagination"')
    expect(html).toContain(`1–${RUNS_PAGE_SIZE}`)
    expect(html).toContain("Load more")
    expect(html).toContain("Activity Log")
    expect(html).toContain("Running now")
    expect(html).toContain("Loop / Failed")
    expect(html).toContain("Waiting GO")
    expect(html).toContain("Total traced (24h)")
    expect(html).toContain("run_01JINKY_LOOP")
    expect(html).toContain("run_02JINKY_WF")
    expect(html).toContain("run_03JBEA_GO")
    expect(html).toContain('data-testid="trace-span-detail-sp-loop-2"')
    expect(html).toContain("Stop run")
    expect(html).not.toContain('data-testid="runs-view-only-badge"')

    // Strictly ZERO dollar cost metrics anywhere and ZERO emojis
    expect(html).not.toContain("$")
    expect(EMOJI_RE.test(html)).toBe(false)

    // Stopped run shows Retry button for Org Admin
    const stoppedRuns = createInitialRuns().map((r, i) => (i === 0 ? { ...r, status: "stopped" as const } : r))
    const retryHtml = renderToStaticMarkup(<RunsTracesView org={adminOrg} initialRuns={stoppedRuns} />)
    expect(retryHtml).toContain("Retry")
    expect(retryHtml).not.toContain("$")
  })

  it("shows the inline filter badge and clear button with zero external chip rows when a facet is active", () => {
    const html = renderToStaticMarkup(<RunsTracesView org={adminOrg} initialAgentFilter="coco" />)
    expect(html).not.toContain('data-testid="runs-active-filter-chips"')
    expect(html).toContain('data-testid="runs-filter-popover-badge"')
    expect(html).toContain('data-testid="runs-filter-popover-clear-inline"')
    expect(html).toContain('aria-label="Clear filters"')
    expect(html).toContain("run_06JCOCO_WEB")
    expect(html).not.toContain("run_01JINKY_LOOP")
    expect(html).not.toContain("$")
    expect(EMOJI_RE.test(html)).toBe(false)
  })

  it("supports true multi-select Agents and Projects checkboxes with inline reset and no chip row", () => {
    const orgWithProjects = {
      ...adminOrg,
      projects: [
        {
          id: "proj-book-2",
          slug: "book-2",
          name: "The Ten Commandments for the AI Age",
          role: "owner",
          active: true,
        },
      ],
    }
    const html = renderToStaticMarkup(
      <RunsTracesView
        org={orgWithProjects}
        initialAgentFilters={["inky", "coco"]}
        initialProjectFilters={["proj-book-2", "company"]}
        initialFilterOpen
      />,
    )
    expect(html).not.toContain('data-testid="runs-active-filter-chips"')
    expect(html).toContain('data-testid="runs-filter-popover-badge"')
    expect(html).toContain('data-testid="runs-filter-popover-clear-inline"')
    expect(html).toContain('data-testid="runs-filter-popover-panel"')
    expect(html).toContain('data-testid="runs-filter-popover-opt-agent-inky"')
    expect(html).toContain('data-testid="runs-filter-popover-opt-agent-coco"')
    expect(html).toContain('data-testid="runs-filter-popover-opt-project-company"')
    expect(html).toContain('data-testid="runs-filter-popover-opt-project-proj-book-2"')
    expect(html).toContain('role="checkbox"')
    expect(html).toContain('aria-checked="true"')
    expect(html).toContain("run_01JINKY_LOOP")
    expect(html).toContain("run_04JCOMPACT")
    expect(html).toContain("run_06JCOCO_WEB")
    expect(html).not.toContain("run_03JBEA_GO")
    expect(html).not.toContain("run_10JCHIEF_PLAN")
    expect(html).not.toContain("$")
    expect(EMOJI_RE.test(html)).toBe(false)
  })

  it("excludes project runs when only the Company scope checkbox is selected", () => {
    const orgWithProjects = {
      ...adminOrg,
      projects: [
        {
          id: "proj-book-2",
          slug: "book-2",
          name: "The Ten Commandments for the AI Age",
          role: "owner",
          active: true,
        },
      ],
    }
    const html = renderToStaticMarkup(
      <RunsTracesView org={orgWithProjects} initialProjectFilters={["company"]} />,
    )
    expect(html).toContain("run_04JCOMPACT")
    expect(html).toContain("run_05JSCOUT_DIGEST")
    expect(html).not.toContain("run_01JINKY_LOOP")
  })

  it("enforces strict view-only mode for Project Members (canCreate: false) with NO Stop/Kill/Retry controls", () => {
    const html = renderToStaticMarkup(
      <RunsTracesView org={memberOrg} initialExpandedSpanId="sp-loop-1" />,
    )

    expect(html).toContain('data-testid="runs-view-only-badge"')
    expect(html).toContain("View only")
    expect(html).toContain('data-testid="trace-span-detail-sp-loop-1"')
    expect(html).not.toContain("Stop run")
    expect(html).not.toContain(">Kill<")
    expect(html).not.toContain(">Retry<")
    expect(html).not.toContain("$")

    const stoppedRuns = createInitialRuns().map((r, i) => (i === 0 ? { ...r, status: "stopped" as const } : r))
    const memberStoppedHtml = renderToStaticMarkup(<RunsTracesView org={memberOrg} initialRuns={stoppedRuns} />)
    expect(memberStoppedHtml).not.toContain("Retry")
    expect(memberStoppedHtml).not.toContain("Stop run")
  })

  it("filters runs to the active project when initialProjectId is supplied and shows an inline reset instead of chips (Slice 12)", () => {
    const orgWithProjects = {
      ...adminOrg,
      projects: [
        {
          id: "proj-book-2",
          slug: "book-2",
          name: "The Ten Commandments for the AI Age",
          role: "owner",
          active: true,
        },
      ],
    }
    const html = renderToStaticMarkup(
      <RunsTracesView org={orgWithProjects} initialProjectId="proj-book-2" />,
    )
    expect(html).not.toContain('data-testid="runs-active-filter-chips"')
    expect(html).toContain('data-testid="runs-filter-popover-badge"')
    expect(html).toContain('data-testid="runs-filter-popover-clear-inline"')
    expect(html).toContain('aria-label="Clear filters"')
    // Project-scoped runs appear while Company system runs (Brain Compaction, Daily Digest) are excluded
    expect(html).toContain("run_01JINKY_LOOP")
    expect(html).not.toContain("run_04JCOMPACT")
    expect(html).not.toContain("run_05JSCOUT_DIGEST")
  })
})
