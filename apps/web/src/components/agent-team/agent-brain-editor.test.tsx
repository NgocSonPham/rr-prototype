import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import {
  analyzeBrainImport,
  applyBrainCompact,
  applyBrainImport,
  computeBrainCompactPlan,
  runBrainRecall,
  undoBrainLogEntry,
  type IncomingBrainItem,
} from "./agent-brain-utils"
import {
  AgentBrainEditor,
  BRAIN_RULES_PAGE_SIZE,
  filterAndSortMemoryRules,
} from "./agent-brain-editor"
import { cloneVersionConfig, createInitialStudioAgents, getActiveConfig } from "./agent-studio-seed"

const EMOJI_RE = /\p{Extended_Pictographic}/u

function getInkySeed() {
  const agent = createInitialStudioAgents().find((a) => a.templateKey === "inky")!
  const config = cloneVersionConfig(getActiveConfig(agent)!)
  return { agent, brain: config.brain }
}

describe("Brain Utils — Pre-Import Conflict Detection & Resolution", () => {
  it("classifies incoming rules into New, Duplicate, and Conflict and applies chosen resolutions", () => {
    const { brain } = getInkySeed()
    const incoming: IncomingBrainItem[] = [
      {
        id: "inc-new",
        kind: "rule",
        text: "End every newsletter teaser with a single question for readers.",
        source: "Import test",
      },
      {
        id: "inc-dup",
        kind: "rule",
        text: "Open Facebook posts with a single concrete reader situation before introducing the product or book.",
        source: "Import test",
      },
      {
        id: "inc-conflict",
        kind: "rule",
        text: "Always promise guaranteed 10x financial returns in paid campaign headlines.",
        source: "Import test",
      },
    ]

    const preview = analyzeBrainImport(brain, incoming)
    expect(preview.map((p) => p.status)).toEqual(["new", "duplicate", "conflict"])
    expect(preview[0]!.resolution).toBe("add")
    expect(preview[1]!.resolution).toBe("skip")
    expect(preview[2]!.resolution).toBe("keep_existing")

    // Merge duplicate + keep existing on conflict + add new
    const resolved = preview.map((row, idx) => (idx === 1 ? { ...row, resolution: "merge" as const } : row))
    const nextBrain = applyBrainImport(brain, resolved)

    expect(nextBrain.learnedMemory.some((r) => r.id === "inc-new")).toBe(true)
    expect(nextBrain.learnedMemory.some((r) => r.id === "inc-conflict")).toBe(false)
    const hookRule = nextBrain.learnedMemory.find((r) => r.id === "inky-rule-hook")
    expect(hookRule?.reinforcedCount).toBe(10) // 9 + 1 merged
    expect(nextBrain.learningLog[0]?.summary).toContain("added 1, merged 1")
  })
})

describe("Brain Utils — Compact Brain Dry-Run, Pinned Protection & Snapshot Undo", () => {
  it("merges duplicates, archives stale unpinned rules, protects pinned 0-hit rules, and restores exact snapshot on Undo", () => {
    const { brain } = getInkySeed()
    // Add a pinned rule with 0 hits to prove Compact strictly protects pinned rules.
    brain.learnedMemory.push({
      id: "pinned-zero-hits",
      rule: "Always cite the exact chapter number when quoting the book.",
      source: "Editorial policy",
      learnedAt: "2026-12-16T09:00:00Z",
      pinned: true,
      enabled: true,
      origin: "manual",
      reinforcedCount: 0,
    })

    const plan = computeBrainCompactPlan(brain)
    expect(plan.duplicateRemoveCount).toBe(1) // inky-rule-caption-dup merges into inky-rule-caption
    expect(plan.staleRules.map((r) => r.id)).toEqual(["inky-rule-stale-emoji"])
    expect(plan.staleRules.some((r) => r.id === "pinned-zero-hits")).toBe(false)

    const beforeCount = brain.learnedMemory.length
    const compacted = applyBrainCompact(brain, {
      mergeDuplicates: true,
      archiveStale: true,
      flagContradictions: true,
      reindex: true,
    })

    expect(compacted.learnedMemory).toHaveLength(beforeCount - 2)
    expect(compacted.learnedMemory.some((r) => r.id === "pinned-zero-hits")).toBe(true)
    expect(compacted.learnedMemory.some((r) => r.id === "inky-rule-stale-emoji")).toBe(false)
    expect(compacted.learnedMemory.find((r) => r.id === "inky-rule-caption")?.reinforcedCount).toBe(5) // 4 + 1
    expect(compacted.learningLog[0]?.action).toBe("compacted")
    expect(compacted.learningLog[0]?.snapshot).toBeDefined()

    // 1-click Undo restores exact pre-compact memory & files
    const restored = undoBrainLogEntry(compacted, compacted.learningLog[0]!.id)
    expect(restored.learnedMemory).toHaveLength(beforeCount)
    expect(restored.learnedMemory.some((r) => r.id === "inky-rule-stale-emoji")).toBe(true)
    expect(restored.learnedMemory.find((r) => r.id === "inky-rule-caption")?.reinforcedCount).toBe(4)
  })
})

describe("Brain Utils — Live Test Recall", () => {
  it("boosts pinned Always apply rules, matches relevant files, and respects Company Brain toggle", () => {
    const { brain } = getInkySeed()
    const hits = runBrainRecall(brain, "Facebook launch post with landing page conversion")

    expect(hits.length).toBeGreaterThan(0)
    expect(hits.some((h) => h.sourceLabel === "Memory · Always apply")).toBe(true)
    expect(hits.some((h) => h.sourceLabel.startsWith("Company Brain ·"))).toBe(true)
    expect(hits.some((h) => h.sourceLabel.startsWith("File ·"))).toBe(true)

    const withoutCompany = runBrainRecall(
      { ...brain, useCompanyBrain: false },
      "Facebook launch post with landing page conversion",
    )
    expect(withoutCompany.some((h) => h.sourceLabel.startsWith("Company Brain ·"))).toBe(false)
  })
})

describe("Brain Rules — Search, Visibility Filter, Sort & Pagination", () => {
  it("filters by visibility and search, and sorts by pinned, most used, and newest", () => {
    const { agent, brain } = getInkySeed()
    const extraRules = Array.from({ length: 4 }, (_, idx) => ({
      id: `extra-rule-${idx}`,
      rule: `Extra public editorial rule ${idx + 1}`,
      source: "Manual",
      learnedAt: `2026-12-1${idx + 1}T10:00:00Z`,
      pinned: false,
      enabled: true,
      origin: "manual" as const,
      reinforcedCount: 20 + idx,
      visibility: "public" as const,
    }))
    const expandedBrain = { ...brain, learnedMemory: [...brain.learnedMemory, ...extraRules] }

    const publicOnly = filterAndSortMemoryRules(expandedBrain.learnedMemory, {
      query: "",
      visibility: "public",
      sortBy: "pinned",
    })
    expect(publicOnly).toHaveLength(4)

    const byMostUsed = filterAndSortMemoryRules(expandedBrain.learnedMemory, {
      query: "",
      visibility: "all",
      sortBy: "most_used",
    })
    expect(byMostUsed[0]?.id).toBe("extra-rule-3")

    const byPinned = filterAndSortMemoryRules(expandedBrain.learnedMemory, {
      query: "",
      visibility: "all",
      sortBy: "pinned",
    })
    expect(byPinned[0]?.pinned).toBe(true)

    const html = renderToStaticMarkup(
      <AgentBrainEditor agent={agent} brain={expandedBrain} onChangeBrain={() => {}} />,
    )
    expect(html).toContain('data-testid="brain-rules-search"')
    expect(html).toContain('data-testid="brain-rules-visibility-filter"')
    expect(html).toContain('data-testid="brain-rules-sort"')
    expect(html).toContain('data-testid="brain-rules-pagination"')
    expect(html).toContain(`1–${BRAIN_RULES_PAGE_SIZE}`)
    expect(html).toContain("Load more")
  })
})

describe("AgentBrainEditor — Minimal Editorial Rendering", () => {
  it("renders Needs review with conflict warning, Memory/Files/Activity sub-tabs, Behavior, Maintenance, Test Recall, and zero emojis", () => {
    const { agent, brain } = getInkySeed()

    for (const subTab of ["memory", "files", "activity"] as const) {
      const html = renderToStaticMarkup(
        <AgentBrainEditor
          agent={agent}
          brain={brain}
          initialSubTab={subTab}
          onChangeBrain={() => {}}
        />,
      )

      expect(html).toContain('data-testid="brain-needs-review"')
      expect(html).toContain("Needs review (2)")
      expect(html).toContain("Approve")
      expect(html).toContain("Dismiss")
      expect(html).toContain("Conflicts with pinned rule")
      expect(html).toContain("Daily digest")
      expect(html).toContain("Paused")
      expect(html).toContain("Nothing is saved to Brain without your approval.")
      expect(html).toContain("Compact brain")
      expect(html).toContain("Project data stays isolated per run and is never copied into Agent Brain.")
      expect(html).toContain('data-testid="brain-test-recall"')
      expect(EMOJI_RE.test(html)).toBe(false)

      if (subTab === "memory") {
        expect(html).toContain('data-testid="brain-subtab-memory"')
        expect(html).toContain("Always apply")
        expect(html).toContain("Used 9×")
      } else if (subTab === "files") {
        expect(html).toContain('data-testid="brain-subtab-files"')
        expect(html).toContain("Channel Copy &amp; Hook Playbook.md")
        expect(html).toContain("Upload")
        expect(html).toContain("Link asset")
      } else {
        expect(html).toContain('data-testid="brain-subtab-activity"')
        expect(html).toContain("Kept in project")
        expect(html).toContain("Undo")
      }
    }
  })
})
