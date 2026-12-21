import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import {
  ActiveFilterChips,
  computeBoundedPopoverPosition,
  countActiveListFilters,
  ListFilterPopover,
  ListSortPopover,
  type ListFilterGroup,
} from "./list-controls"

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u
const COST_RE = /\$\s*\d/

describe("Reusable ListFilterPopover, ListSortPopover, and ActiveFilterChips", () => {
  const sampleGroups: ListFilterGroup[] = [
    {
      id: "platform",
      label: "Platform",
      value: "linkedin",
      options: [
        { value: "all", label: "All platforms", count: 20 },
        { value: "linkedin", label: "LinkedIn", count: 6 },
        { value: "reels_9x16", label: "Reels 9:16", count: 3 },
      ],
    },
    {
      id: "trend",
      label: "Discovered Trend",
      value: "trend-1",
      options: [
        { value: "all", label: "All discovered trends", count: 20 },
        {
          value: "trend-1",
          label: "Agentic workflow automation replacing manual ops checklists",
          count: 5,
          badge: "Fit 93/100",
          subtitle: "Book 2 · Commandment #3",
          href: "https://example.com/trend-1",
        },
      ],
    },
  ]

  const multiGroups: ListFilterGroup[] = [
    {
      id: "category",
      label: "Category",
      value: "all",
      multi: true,
      selectedValues: ["strategy_audit", "content_video"],
      onToggleValue: () => {},
      onClearGroup: () => {},
      options: [
        {
          value: "strategy_audit",
          label: "Strategy & Audit",
          count: 3,
          icon: <span data-testid="category-icon">S</span>,
        },
        { value: "content_video", label: "Content & Video", count: 2 },
        { value: "channel_ops", label: "Channel Ops", count: 2 },
        { value: "lead_sales", label: "Lead & Sales", count: 2 },
      ],
    },
    {
      id: "status",
      label: "Status",
      value: "all",
      multi: true,
      selectedValues: ["active"],
      onToggleValue: () => {},
      onClearGroup: () => {},
      options: [
        { value: "active", label: "Active", count: 5 },
        { value: "draft", label: "Draft", count: 2 },
        { value: "paused", label: "Paused", count: 2 },
      ],
    },
  ]

  it("renders ListFilterPopover with count badge, untruncated option titles, fit badge, subtitle, and Source link", () => {
    const html = renderToStaticMarkup(
      <ListFilterPopover
        testId="demo-filter"
        groups={sampleGroups}
        activeCount={2}
        defaultOpen
        onChange={() => {}}
        onReset={() => {}}
      />,
    )

    expect(html).toContain('data-testid="demo-filter-trigger"')
    expect(html).toContain('data-testid="demo-filter-badge"')
    expect(html).toContain('data-testid="demo-filter-clear-inline"')
    expect(html).toContain('aria-label="Clear filters"')
    expect(html).toContain(">2<")
    expect(html).toContain('data-testid="demo-filter-panel"')
    expect(html).toContain("Platform")
    expect(html).toContain("Discovered Trend")
    expect(html).toContain("Agentic workflow automation replacing manual ops checklists")
    expect(html).toContain("Fit 93/100")
    expect(html).toContain("Book 2 · Commandment #3")
    expect(html).toContain('href="https://example.com/trend-1"')
    expect(html).toContain("Clear all")
    expect(html).toContain("Done")
    expect(html).toContain(">Filters<")
    expect(html).toContain("shrink-0")
    expect(html).toContain("min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain")
    expect(EMOJI_RE.test(html)).toBe(false)
    expect(COST_RE.test(html)).toBe(false)
  })

  it("renders an inline X reset beside the Filter trigger only when filters are active, without a separate chips row", () => {
    const activeHtml = renderToStaticMarkup(
      <ListFilterPopover
        testId="inline-filter"
        groups={multiGroups}
        onChange={() => {}}
        onClearAll={() => {}}
        onReset={() => {}}
      />,
    )
    expect(activeHtml).toContain('data-testid="inline-filter-clear-inline"')
    expect(activeHtml).toContain('aria-label="Clear filters"')
    expect(activeHtml).toContain("<span>Filter</span>")
    expect(activeHtml).toContain('data-testid="inline-filter-badge"')

    const inactiveHtml = renderToStaticMarkup(
      <ListFilterPopover
        testId="inactive-filter"
        groups={multiGroups.map((group) => ({ ...group, selectedValues: [] }))}
        onChange={() => {}}
        onClearAll={() => {}}
      />,
    )
    expect(inactiveHtml).not.toContain('data-testid="inactive-filter-clear-inline"')
    expect(inactiveHtml).not.toContain('aria-label="Clear filters"')
    expect(inactiveHtml).not.toContain('data-testid="inactive-filter-badge"')
  })

  it("keeps single-select groups backward compatible with menuitemradio rows and no per-group Clear", () => {
    const html = renderToStaticMarkup(
      <ListFilterPopover
        testId="single-filter"
        groups={sampleGroups}
        activeCount={countActiveListFilters(sampleGroups)}
        defaultOpen
        onChange={() => {}}
        onReset={() => {}}
      />,
    )

    expect(html).toContain('role="menuitemradio"')
    expect(html).not.toContain('role="menuitemcheckbox"')
    expect(html).toContain('data-testid="single-filter-opt-platform-linkedin"')
    expect(html).toMatch(/aria-checked="true"[^>]*data-testid="single-filter-opt-platform-linkedin"/)
    expect(html).toMatch(/aria-checked="false"[^>]*data-testid="single-filter-opt-platform-reels_9x16"/)
    expect(html).not.toContain('data-testid="single-filter-clear-platform"')
    expect(html).not.toContain('data-testid="single-filter-clear-trend"')
    expect(countActiveListFilters(sampleGroups)).toBe(2)
  })

  it("renders multi-select groups as checkbox rows with square check marks, icons, counts, and per-group Clear", () => {
    const html = renderToStaticMarkup(
      <ListFilterPopover
        testId="multi-filter"
        groups={multiGroups}
        defaultOpen
        onChange={() => {}}
        onReset={() => {}}
      />,
    )

    // Both selected and unselected options are checkbox rows with aria-checked states.
    expect(html).toContain('role="menuitemcheckbox"')
    expect(html).toMatch(/aria-checked="true"[^>]*data-testid="multi-filter-opt-category-strategy_audit"/)
    expect(html).toMatch(/aria-checked="true"[^>]*data-testid="multi-filter-opt-category-content_video"/)
    expect(html).toMatch(/aria-checked="false"[^>]*data-testid="multi-filter-opt-category-channel_ops"/)
    expect(html).toMatch(/aria-checked="false"[^>]*data-testid="multi-filter-opt-category-lead_sales"/)
    expect(html).toMatch(/aria-checked="true"[^>]*data-testid="multi-filter-opt-status-active"/)
    expect(html).toMatch(/aria-checked="false"[^>]*data-testid="multi-filter-opt-status-draft"/)
    expect(html).toMatch(/aria-checked="false"[^>]*data-testid="multi-filter-opt-status-paused"/)

    // Square checkbox indicator, optional option icon, labels, and counts render.
    expect(html).toContain("rounded-[4px]")
    expect(html).toContain('data-testid="category-icon"')
    expect(html).toContain("Strategy &amp; Audit")
    expect(html).toContain("Content &amp; Video")
    expect(html).toContain(">3<")

    // Each multi-select group has its own Clear action and the footer keeps Clear all.
    expect(html).toContain('data-testid="multi-filter-clear-category"')
    expect(html).toContain('data-testid="multi-filter-clear-status"')
    expect(html).toContain(">Clear<")
    expect(html).toContain("Clear all")
  })

  it("computes the active count from selectedValues for multi-select groups and value !== all for single-select groups", () => {
    expect(countActiveListFilters(multiGroups)).toBe(3)
    expect(countActiveListFilters(sampleGroups)).toBe(2)

    const emptyMultiGroups: ListFilterGroup[] = [
      { ...multiGroups[0]!, selectedValues: [] },
      { ...multiGroups[1]!, selectedValues: [] },
    ]
    expect(countActiveListFilters(emptyMultiGroups)).toBe(0)

    const unselectedSingle: ListFilterGroup[] = [
      { ...sampleGroups[0]!, value: "all" },
      { ...sampleGroups[1]!, value: "all" },
    ]
    expect(countActiveListFilters(unselectedSingle)).toBe(0)

    const mixed: ListFilterGroup[] = [
      multiGroups[0]!,
      sampleGroups[1]!,
    ]
    expect(countActiveListFilters(mixed)).toBe(3)

    // When activeCount is omitted, the trigger badge uses the computed count.
    const computedHtml = renderToStaticMarkup(
      <ListFilterPopover
        testId="computed-filter"
        groups={multiGroups}
        onChange={() => {}}
        onReset={() => {}}
      />,
    )
    expect(computedHtml).toContain('data-testid="computed-filter-badge"')
    expect(computedHtml).toContain(">3<")
  })

  it("bounds popover geometry inside the viewport with flip-above anchoring, clamped left, and capped maxHeight", () => {
    // Enough room above and not enough below -> anchors above the trigger.
    const flipped = computeBoundedPopoverPosition(
      { top: 600, bottom: 640, left: 40, right: 140 },
      356,
      "left",
      { width: 1200, height: 700 },
    )
    expect(flipped.bottom).toBe(700 - 600 + 6)
    expect(flipped.top).toBeUndefined()
    expect(flipped.maxHeight).toBe(440)
    expect(flipped.left).toBe(40)

    // Plenty of room below -> anchors below with capped height (never above 440px).
    const below = computeBoundedPopoverPosition(
      { top: 80, bottom: 112, left: 40, right: 140 },
      356,
      "left",
      { width: 1200, height: 900 },
    )
    expect(below.top).toBe(112 + 6)
    expect(below.bottom).toBeUndefined()
    expect(below.maxHeight).toBe(440)

    // Small space below, slightly more above -> flips above and shrinks to available height with 180px floor.
    const tight = computeBoundedPopoverPosition(
      { top: 100, bottom: 460, left: 20, right: 120 },
      356,
      "left",
      { width: 400, height: 500 },
    )
    expect(tight.bottom).toBe(500 - 100 + 6)
    expect(tight.maxHeight).toBe(180)

    // Horizontal clamping: never crosses the 12px gutter, even when right-aligned exceeds the right edge.
    const leftClamped = computeBoundedPopoverPosition(
      { top: 80, bottom: 112, left: 2, right: 102 },
      356,
      "left",
      { width: 900, height: 700 },
    )
    expect(leftClamped.left).toBe(12)

    const rightClamped = computeBoundedPopoverPosition(
      { top: 80, bottom: 112, left: 850, right: 950 },
      356,
      "right",
      { width: 900, height: 700 },
    )
    expect(rightClamped.left).toBe(900 - 356 - 12)

    // Ultranarrow viewport still clamps to the left gutter and caps height at available space.
    const narrow = computeBoundedPopoverPosition(
      { top: 20, bottom: 52, left: 0, right: 60 },
      356,
      "left",
      { width: 300, height: 320 },
    )
    expect(narrow.left).toBe(12)
    expect(narrow.maxHeight).toBeLessThanOrEqual(440)
    expect(narrow.maxHeight).toBeGreaterThanOrEqual(180)
  })

  it("renders ListSortPopover with compact trigger and checkmarked active option", () => {
    const html = renderToStaticMarkup(
      <ListSortPopover
        testId="demo-sort"
        value="qa"
        defaultOpen
        options={[
          { value: "index", label: "Matrix order (1-20)" },
          { value: "qa", label: "Highest QA score" },
          { value: "waiting", label: "Waiting GO first" },
        ]}
        onChange={() => {}}
      />,
    )

    expect(html).toContain('data-testid="demo-sort-trigger"')
    expect(html).toContain(">Sort<")
    expect(html).toContain('data-testid="demo-sort-panel"')
    expect(html).toContain('data-testid="demo-sort-opt-qa"')
    expect(html).toContain('aria-checked="true"')
    expect(html).toContain("Matrix order (1-20)")
    expect(html).toContain("Highest QA score")
    expect(html).toContain(">Sort<")
    expect(html).toContain("min-h-0 flex-1 overflow-y-auto overscroll-contain")
  })

  it("renders ActiveFilterChips only when active chips exist and includes Clear all for multiple chips", () => {
    const emptyHtml = renderToStaticMarkup(<ActiveFilterChips chips={[]} />)
    expect(emptyHtml).toBe("")

    const multiHtml = renderToStaticMarkup(
      <ActiveFilterChips
        testId="demo-chips"
        chips={[
          { id: "platform", label: "Platform: LinkedIn", onRemove: () => {} },
          { id: "status", label: "Status: Waiting GO", onRemove: () => {} },
        ]}
        onClearAll={() => {}}
      />,
    )
    expect(multiHtml).toContain('data-testid="demo-chips"')
    expect(multiHtml).toContain("Platform: LinkedIn")
    expect(multiHtml).toContain("Status: Waiting GO")
    expect(multiHtml).toContain('data-testid="demo-chips-clear-all"')
    expect(multiHtml).toContain("Clear all")
  })
})
