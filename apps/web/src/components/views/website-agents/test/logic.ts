// The Test tab's list rules: one flat list of the agent's tests, each with
// its status in the latest run, searched, filtered (status, tags, source),
// sorted, and selected. Pure, so they are unit-tested (logic.test.ts).

import {
  currentGroups, groupRun, JUDGE_UNAVAILABLE,
  type TestItem, type TestResult, type TestRunView,
} from "../../../../lib/website-agent/qa/owner-tests"

export type RowStatus = "fail" | "error" | "unchecked" | "new" | "pass"
export type TestListRow = { item: TestItem; result: TestResult | null; status: RowStatus }

/** The order "Sort: Status" uses: what needs a look first. */
export const STATUS_ORDER: RowStatus[] = ["fail", "error", "unchecked", "new", "pass"]

export const STATUS_LABEL: Record<RowStatus, string> = {
  fail: "Failed",
  error: "Couldn't run",
  unchecked: "Not checked",
  new: "New since run",
  pass: "Passed",
}

/** A row's badge: "Couldn't grade" when the assistant answered but the checker failed; "Stopped" for tests a stopped run never reached. */
export function rowLabel(row: Pick<TestListRow, "status" | "result">, run: Pick<TestRunView, "outcome"> | null): string {
  if (row.status === "error" && row.result?.reason === JUDGE_UNAVAILABLE) return "Couldn't grade"
  if (row.status === "unchecked" && run?.outcome === "stopped") return "Stopped"
  if (row.status === "new" && !run) return "Not run yet"
  return STATUS_LABEL[row.status]
}

/** Every test the agent has now, in the catalogue's order (newest first), with its latest result. */
export function listRows(run: Pick<TestRunView, "cases" | "results" | "outcome"> | null, tests: readonly TestItem[]): TestListRow[] {
  const groups = currentGroups(groupRun(run, tests), tests)
  const found = new Map<string, { result: TestResult | null; status: RowStatus }>()
  const sets: [RowStatus, typeof groups.failed][] = [["fail", groups.failed], ["error", groups.errors], ["pass", groups.passed], ["unchecked", groups.unchecked]]
  for (const [status, rows] of sets) for (const { item, result } of rows) found.set(item.key, { result, status })
  return tests.map((item) => ({ item, ...(found.get(item.key) ?? { result: null, status: "new" as const }) }))
}

export type TestSort = "status" | "newest" | "az"
export type TestSource = "" | "seeded" | "owner"
export type TestView = { query: string; status: "" | RowStatus; tags: string[]; source: TestSource; sort: TestSort }

export const ALL_TESTS: TestView = { query: "", status: "", tags: [], source: "", sort: "status" }

export const TEST_SORTS: { id: TestSort; label: string }[] = [
  { id: "status", label: "Status (failed first)" },
  { id: "newest", label: "Newest first" },
  { id: "az", label: "Question A–Z" },
]

type Facet = "status" | "tags" | "source"

/** Search: every word appears in the question, the expected answer or a tag. */
export function matchesQuery(item: TestItem, query: string): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return true
  const text = [item.question, item.expectation, ...(item.tags ?? [])].join("\n").toLowerCase()
  return words.every((word) => text.includes(word))
}

function matches(row: TestListRow, view: TestView, skip?: Facet): boolean {
  if (!matchesQuery(row.item, view.query)) return false
  if (skip !== "status" && view.status && row.status !== view.status) return false
  if (skip !== "tags" && view.tags.length && !view.tags.some((tag) => row.item.tags?.includes(tag))) return false
  if (skip !== "source" && view.source && row.item.origin !== view.source) return false
  return true
}

/** The rows the search and filters keep, sorted. */
export function viewRows(rows: readonly TestListRow[], view: TestView): TestListRow[] {
  const kept = rows.map((row, index) => ({ row, index })).filter(({ row }) => matches(row, view))
  if (view.sort === "status") {
    kept.sort((a, b) => STATUS_ORDER.indexOf(a.row.status) - STATUS_ORDER.indexOf(b.row.status) || a.index - b.index)
  } else if (view.sort === "az") {
    kept.sort((a, b) => a.row.item.question.localeCompare(b.row.item.question, "en", { sensitivity: "base" }) || a.index - b.index)
  }
  return kept.map(({ row }) => row)
}

export type ViewCounts = {
  statuses: Record<"" | RowStatus, number>
  tags: Record<string, number>
  sources: Record<TestSource, number>
}

/** Each filter's counts with the search and the other filters applied (what choosing it would show). */
export function viewCounts(rows: readonly TestListRow[], view: TestView): ViewCounts {
  const counts: ViewCounts = {
    statuses: { "": 0, fail: 0, error: 0, unchecked: 0, new: 0, pass: 0 },
    tags: {},
    sources: { "": 0, seeded: 0, owner: 0 },
  }
  for (const row of rows) {
    if (matches(row, view, "status")) {
      counts.statuses[""] += 1
      counts.statuses[row.status] += 1
    }
    if (matches(row, view, "tags")) for (const tag of row.item.tags ?? []) counts.tags[tag] = (counts.tags[tag] ?? 0) + 1
    if (matches(row, view, "source")) {
      counts.sources[""] += 1
      counts.sources[row.item.origin] += 1
    }
  }
  return counts
}

/** Every tag in use, A–Z. */
export function allTags(items: readonly Pick<TestItem, "tags">[]): string[] {
  return [...new Set(items.flatMap(({ tags }) => tags ?? []))].sort((a, b) => a.localeCompare(b))
}

/** How many tests have each status (no search or filter): the run summary. */
export function statusCounts(rows: readonly TestListRow[]): Record<RowStatus, number> {
  const counts: Record<RowStatus, number> = { fail: 0, error: 0, unchecked: 0, new: 0, pass: 0 }
  for (const row of rows) counts[row.status] += 1
  return counts
}

/** The selected tests that the search and filters show: what a bulk action changes. */
export function shownSelection(selected: ReadonlySet<string>, shown: readonly TestListRow[]): string[] {
  return shown.filter(({ item }) => selected.has(item.key)).map(({ item }) => item.key)
}

/** "Select all N matching": all of the shown tests, or none when they are all selected already. */
export function toggleAll(selected: ReadonlySet<string>, shown: readonly TestListRow[]): Set<string> {
  const all = shown.length > 0 && shown.every(({ item }) => selected.has(item.key))
  return new Set(all ? [] : shown.map(({ item }) => item.key))
}

/** Tags on the selected tests with how many carry each, for "Remove tag". */
export function selectedTags(rows: readonly TestListRow[], keys: readonly string[]): { tag: string; count: number }[] {
  const chosen = new Set(keys)
  const counts = new Map<string, number>()
  for (const { item } of rows) {
    if (!chosen.has(item.key)) continue
    for (const tag of item.tags ?? []) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  }
  return [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => a.tag.localeCompare(b.tag))
}
