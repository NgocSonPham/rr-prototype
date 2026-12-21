"use client"

import { assistantHtml } from "../conversations/logic"
import * as React from "react"
import {
  ArrowUpDownIcon, CheckIcon, ChevronDownIcon, CircleHelpIcon, EllipsisIcon, ListChecksIcon, PencilIcon, PlayIcon, PlusIcon,
  SearchIcon, SquareIcon, SquarePenIcon, TagIcon, Trash2Icon, XIcon,
} from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { activeFilterCount, FilterChips, FilterPopover, type FilterSection } from "@/components/ui/filter-popover"
import { LoadMore } from "@/components/ui/load-more"
import { useInfiniteSlice } from "@/lib/use-infinite-list"
import { IS_MOCK } from "@/lib/data/client"
import { demoTests } from "@/lib/mock/website-portal"
import { qaRequest } from "@/lib/data/website-agent-qa"
import { TestRequestError, testsRequest } from "@/lib/data/website-agent-tests"
import {
  cleanTestTags, fixHash, JUDGE_UNAVAILABLE, parseAddTestHash, runUnits, TEST_LIMITS, UNAVAILABLE,
  type TestCatalog, type TestItem, type TestResult, type TestRunView, type TestTarget,
} from "@/lib/website-agent/qa/owner-tests"
import type { QaRun, QaScope } from "@/lib/website-agent/qa/types"
import { cn } from "@/lib/utils"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Skeleton, SkeletonList } from "../shell/skeleton"
import { NARROW_ICON, PHONE_ICON, TAB_BTN, TAB_GHOST, TAB_PRIMARY, TAB_SECONDARY, TabActions } from "../shell/tab-actions"
import { websiteHash, type WebsiteRoute } from "../routes"
import {
  ALL_TESTS, allTags, listRows, rowLabel, selectedTags, shownSelection, STATUS_LABEL, statusCounts, TEST_SORTS, toggleAll, viewCounts, viewRows,
  type RowStatus, type TestListRow, type TestView,
} from "./logic"

/** The Add/Edit test form. `key` is the test being edited; without it the form adds one. */
type Draft = { id: number; question: string; expectation: string; tags: string[]; from?: "chat" | "link"; key?: string }

let drafts = 0
const newDraft = (question = "", from?: Draft["from"]): Draft => ({ id: ++drafts, question, expectation: "", tags: [], from })
const editDraft = (item: TestItem): Draft => ({ id: ++drafts, question: item.question, expectation: item.expectation, tags: item.tags ?? [], key: item.key })

/** "Add test" prefilled from `#website-agents:test:new?q=…`, or null. */
function linkDraft(): Draft | null {
  const question = typeof window === "undefined" ? null : parseAddTestHash(window.location.hash)
  return question === null ? null : newDraft(question, "link")
}
type Active = { run: TestRunView; stopping: boolean }

const BTN = "inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] px-4 text-[14px] font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
const PRIMARY = "border border-primary bg-primary text-white hover:bg-primary-hover"
const SECONDARY = "border border-border-strong bg-card text-foreground hover:border-foreground/40"
const DANGER = "border border-destructive bg-destructive text-white hover:opacity-90"
/** The sticky toolbar's height: the selection bar takes the same, so nothing moves when selecting starts. */
const BAR = "h-14"
const ICON_BOX = "grid size-9 shrink-0 place-items-center rounded-[10px] border bg-card text-muted-foreground hover:border-border-strong hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50"

/**
 * The Test tab: a compact run summary, then one flat list of every test with
 * its status in the latest run, a search, the shared filter popover (status,
 * tag, source) and a sort in a sticky toolbar. A row opens in place to show
 * the answer, what a good answer should do and the checker's reason. The page
 * scrolls as one; the selection bar replaces the toolbar while selecting.
 * Tests run against the draft when there is one, else the live version.
 */
export function TestScreen({ scope, name, savedRunId, onSavedRunUsed, go }: {
  /** Workspace, agent and website; without a website there is nothing to run against. */
  scope: QaScope | undefined
  name: string
  /** A practice chat the owner just saved as a test: its last question prefills "Add test". */
  savedRunId?: string
  onSavedRunUsed: () => void
  go: (route: WebsiteRoute) => void
}) {
  const [catalog, setCatalog] = React.useState<TestCatalog | null>(() => IS_MOCK && scope ? demoTests() : null)
  const [loadError, setLoadError] = React.useState("")
  const [error, setError] = React.useState("")
  const [active, setActive] = React.useState<Active | null>(null)
  const [draft, setDraft] = React.useState<Draft | null>(linkDraft)
  const [view, setView] = React.useState<TestView>(ALL_TESTS)
  const [open, setOpen] = React.useState<string | null>(null)
  // Selection mode: tests picked for a bulk action.
  const [selecting, setSelecting] = React.useState(false)
  const [selected, setSelected] = React.useState<ReadonlySet<string>>(() => new Set())
  const [confirming, setConfirming] = React.useState(false)
  const [tagging, setTagging] = React.useState(false)
  const [notice, setNotice] = React.useState("")
  const stop = React.useRef(false)
  const scopeKey = scope ? `${scope.workspaceId}:${scope.agentId}:${scope.widgetId}` : ""

  const load = React.useCallback(async () => {
    if (!scope) return
    try {
      setCatalog(await testsRequest<TestCatalog>(scope, "list"))
      setLoadError("")
    } catch (failure) {
      setLoadError(failure instanceof Error ? failure.message : "Tests could not be loaded.")
    }
  // scopeKey names the scope.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey])
  React.useEffect(() => {
    if (IS_MOCK || !scope) return
    let live = true
    testsRequest<TestCatalog>(scope, "list").then((value) => {
      if (live) setCatalog(value)
    }, (failure: unknown) => {
      if (live) setLoadError(failure instanceof Error ? failure.message : "Tests could not be loaded.")
    })
    return () => { live = false }
  // scopeKey names the scope.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey])
  // Leaving the tab stops a run in progress; what finished is kept.
  React.useEffect(() => () => { stop.current = true }, [])

  // "Save chat as test" in the practice chat lands here with its transcript.
  React.useEffect(() => {
    if (IS_MOCK || !scope || !savedRunId) return
    let live = true
    qaRequest<QaRun>(scope, "open", { runId: savedRunId }).then((run) => {
      const question = run.turns.at(-1)?.question
      if (live && question) setDraft(newDraft(question, "chat"))
    }).catch(() => {}).finally(onSavedRunUsed)
    return () => { live = false }
  // Open each saved chat once.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedRunId, scopeKey])

  // `#website-agents:test:new?q=…` (Inbox, practice chat) opens "Add test" prefilled.
  React.useEffect(() => {
    const open = () => {
      const next = linkDraft()
      if (next) setDraft(next)
    }
    window.addEventListener("hashchange", open)
    return () => window.removeEventListener("hashchange", open)
  }, [])
  // Drop the prefill from the address once it is in the form.
  React.useEffect(() => {
    if (draft?.from === "link" && parseAddTestHash(window.location.hash) !== null) {
      window.history.replaceState(window.history.state, "", websiteHash("test"))
    }
  }, [draft])

  const tests = React.useMemo(() => catalog?.tests ?? [], [catalog?.tests])
  const run = active?.run ?? catalog?.latest ?? null
  const rows = React.useMemo(() => listRows(run, tests), [run, tests])
  const shown = React.useMemo(() => viewRows(rows, view), [rows, view])
  const counts = React.useMemo(() => viewCounts(rows, view), [rows, view])
  const tagNames = React.useMemo(() => allTags(tests), [tests])
  const openIndex = shown.findIndex(({ item }) => item.key === open)
  const { count, control } = useInfiniteSlice(shown.length, { key: JSON.stringify(view), minimum: openIndex + 1 })
  const canWrite = !!catalog?.canWrite
  const running = !!active
  const choosing = selecting && canWrite && !running
  const picked = shownSelection(selected, shown)
  const sections = filterSections(view, setView, counts, tagNames)
  const filtered = view.query.trim() !== "" || activeFilterCount(sections) > 0

  const addResult = (runId: string, result: TestResult) => setActive((current) => current && current.run.id === runId
    ? { ...current, run: { ...current.run, results: [...current.run.results.filter(({ key }) => key !== result.key), result] } }
    : current)

  const runTests = async () => {
    if (!scope || active) return
    setError("")
    setNotice("")
    stop.current = false
    let started: TestRunView
    try {
      started = await testsRequest<TestRunView>(scope, "start")
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Tests could not start.")
      return
    }
    setActive({ run: started, stopping: false })
    const units = runUnits(started.cases)
    let next = 0
    // Results in a row the assistant could not answer, or the checker could not grade.
    let unavailable = 0
    let ungraded = 0
    let outcome: "done" | "stopped" | "unavailable" = "done"
    const lane = async () => {
      while (!stop.current && next < units.length) {
        const unit = units[next++]
        for (const item of unit) {
          if (stop.current) return
          try {
            const result = await testsRequest<TestResult>(scope, "case", { runId: started.id, key: item.key })
            addResult(started.id, result)
            unavailable = result.reason === UNAVAILABLE ? unavailable + 1 : 0
            ungraded = result.reason === JUDGE_UNAVAILABLE ? ungraded + 1 : 0
            if (unavailable >= TEST_LIMITS.unavailableInARow) {
              outcome = "unavailable"
              stop.current = true
            } else if (ungraded >= TEST_LIMITS.unavailableInARow && !stop.current) {
              // The assistant answers but the checker does not: stop, and say which one failed.
              setError(`The checker didn't respond for ${TEST_LIMITS.unavailableInARow} tests in a row, so the run stopped. Run tests again in a few minutes.`)
              outcome = "stopped"
              stop.current = true
            }
          } catch (failure) {
            if (failure instanceof TestRequestError && (failure.code === "test_stale" || failure.code === "not_active_workspace")) {
              setError(failure.message)
              outcome = "stopped"
              stop.current = true
              return
            }
            // Show this one as not run and move on; later steps of a conversation need it.
            addResult(started.id, { key: item.key, status: "error", answer: null, reason: `Couldn't run: ${failure instanceof Error ? failure.message : "try again"}`, at: new Date().toISOString() })
            break
          }
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(TEST_LIMITS.concurrency, units.length) }, lane))
    if (stop.current && outcome === "done") outcome = "stopped"
    await testsRequest(scope, "finish", { runId: started.id, outcome }).catch(() => {})
    await load()
    setActive(null)
  }

  const replaceTests = (change: (tests: TestItem[]) => TestItem[]) => setCatalog((current) => {
    if (!current) return current
    const tests = change(current.tests)
    return { ...current, tests }
  })

  const saveTest = async (value: Draft) => {
    if (!scope) return
    if (value.key) {
      const updated = await testsRequest<TestItem>(scope, "update", { testId: value.key.slice(4), question: value.question, expectation: value.expectation, tags: value.tags })
      replaceTests((all) => all.map((item) => item.key === updated.key ? updated : item))
    } else {
      const added = await testsRequest<TestItem>(scope, "add", { question: value.question, expectation: value.expectation, tags: value.tags })
      replaceTests((all) => [added, ...all])
    }
    setDraft(null)
  }

  const removeTest = async (item: TestItem) => {
    if (!scope || !item.key.startsWith("own:")) return
    const before = catalog
    replaceTests((all) => all.filter(({ key }) => key !== item.key))
    try {
      await testsRequest(scope, "remove", { testId: item.key.slice(4) })
    } catch (failure) {
      setCatalog(before)
      setError(failure instanceof Error ? failure.message : "The test could not be removed.")
    }
  }

  const stopSelecting = () => {
    setSelecting(false)
    setSelected(new Set())
  }

  /** Remove the selected tests that the list shows, in one request. */
  const removeSelected = async () => {
    if (!scope) return
    const keys = picked
    try {
      const { removed } = await testsRequest<{ removed: string[] }>(scope, "removeMany", { testIds: keys.map((key) => key.slice(4)) })
      const gone = new Set(removed)
      replaceTests((all) => all.filter(({ key }) => !gone.has(key)))
      setConfirming(false)
      setError("")
      setNotice(`Removed ${countTests(gone.size)}.`)
      stopSelecting()
    } catch (failure) {
      setConfirming(false)
      setNotice("")
      setError(failure instanceof Error ? failure.message : "The tests could not be removed.")
    }
  }

  /** Add and remove tags on the selected tests that the list shows. */
  const tagSelected = async (add: string[], remove: string[]) => {
    if (!scope) return
    const { tagged } = await testsRequest<{ tagged: { key: string; tags: string[] }[] }>(scope, "tag", { testIds: picked.map((key) => key.slice(4)), add, remove })
    const next = new Map(tagged.map(({ key, tags }) => [key, tags]))
    replaceTests((all) => all.map((item) => next.has(item.key) ? { ...item, tags: next.get(item.key) } : item))
    setTagging(false)
    setError("")
    setNotice(`Updated the tags on ${countTests(tagged.length)}.`)
  }

  if (!scope) {
    return (
      <Empty title="Add your website address first"
        body="Tests answer in your website's chat window and count toward its daily limit. Nothing shows on your site until you publish and turn the chat on."
        action={<button type="button" className={cn(BTN, PRIMARY)} onClick={() => go("website")}>Add website</button>} />
    )
  }

  const menu = canWrite && tests.length > 0

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <TabActions>
        {!catalog && !loadError && <Skeleton height={32} width={150} className="rounded-lg" />}
        {canWrite && (
          <>
            {/* At most two buttons show: Run tests and Add test; Select and Restore (and Add test on a phone) sit under "More". */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild disabled={running}>
                <button type="button" aria-label="More" title="More" className={cn(TAB_BTN, TAB_GHOST, "px-2", !menu && "sm:hidden")}>
                  <EllipsisIcon className="size-4" aria-hidden />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="rounded-xl p-1.5">
                <DropdownMenuItem onSelect={() => setDraft(newDraft())} className="min-h-11 rounded-lg px-3 sm:hidden"><PlusIcon className="size-4" aria-hidden />Add test</DropdownMenuItem>
                {tests.length > 0 && (
                  <DropdownMenuItem disabled={choosing} onSelect={() => { setNotice(""); setSelecting(true) }} className="min-h-11 rounded-lg px-3">
                    <ListChecksIcon className="size-4" aria-hidden />Select tests
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
            <button type="button" className={cn(TAB_BTN, TAB_SECONDARY, "max-sm:hidden")} disabled={running} onClick={() => setDraft(newDraft())} title="Add test">
              <PlusIcon className="size-4" aria-hidden /><span className={NARROW_ICON}>Add test</span>
            </button>
            {running ? (
              <button type="button" className={cn(TAB_BTN, TAB_SECONDARY)} disabled={active.stopping} title="Stop"
                onClick={() => { stop.current = true; setActive((current) => current && { ...current, stopping: true }) }}>
                <SquareIcon className="size-3.5" aria-hidden /><span className={PHONE_ICON}>{active.stopping ? "Stopping…" : "Stop"}</span>
              </button>
            ) : tests.length > 0 && (
              <button type="button" className={cn(TAB_BTN, TAB_PRIMARY)} onClick={() => void runTests()}
                title="An AI checks each answer against what a good answer should do and says why it passed or failed.">
                <PlayIcon className="size-4" aria-hidden /><span className={PHONE_ICON}>Run tests</span>
              </button>
            )}
          </>
        )}
      </TabActions>

      {(error || loadError) && (
        <p role="alert" className="m-0 flex flex-wrap items-center gap-2 text-[13px] text-destructive">
          {error || loadError}
          {loadError && <button type="button" className="font-medium underline" onClick={() => void load()}>Try again</button>}
        </p>
      )}
      {notice && <p role="status" className="m-0 flex items-center gap-2 text-[13px] text-success"><CheckIcon className="size-4" aria-hidden />{notice}</p>}
      {catalog && !canWrite && <p role="status" className="m-0 text-[13px] text-muted-foreground">Your role can view test results but not change or run them.</p>}

      {!catalog && !loadError ? <LoadingState /> : catalog && tests.length === 0 ? (
        <Empty title="No tests yet"
          body="Add a question visitors ask and one sentence on what a good answer does. Then press Run tests to check your assistant before you publish."
          action={canWrite ? <button type="button" className={cn(BTN, PRIMARY)} onClick={() => setDraft(newDraft())}><PlusIcon className="size-4" aria-hidden />Add your first test</button> : null} />
      ) : catalog && (
        <>
          <RunStrip run={run} rows={rows} running={running} target={catalog.target} status={view.status}
            onStatus={(status) => setView((current) => ({ ...current, status: current.status === status ? "" : status }))} />

          {/* One page scroll: the toolbar sticks to the top; the selection bar takes its place while selecting. */}
          <div className="sticky top-0 z-10 -mx-4 bg-background px-4 py-2 md:-mx-6 md:px-6">
            {choosing ? (
              <SelectionBar shown={shown.length} picked={picked.length} filtered={filtered}
                all={shown.length > 0 && picked.length === shown.length}
                onAll={() => setSelected((current) => toggleAll(current, shown))}
                onTags={() => setTagging(true)} onRemove={() => setConfirming(true)} onDone={stopSelecting} />
            ) : (
              <Toolbar view={view} onView={setView} sections={sections} />
            )}
          </div>
          <div className="-mt-2 flex h-7 min-w-0 items-center gap-2 text-[12.5px] text-muted-foreground">
            {activeFilterCount(sections) > 0 ? <FilterChips sections={sections} /> : (
              <span role="status" className="truncate">
                {filtered ? `${shown.length} of ${countTests(rows.length)}` : `${countTests(rows.length)} · ${TEST_SORTS.find(({ id }) => id === view.sort)?.label}`}
              </span>
            )}
          </div>

          {shown.length === 0 ? (
            <div className="flex flex-col items-start gap-2 rounded-xl border bg-card p-5 text-[14px] text-muted-foreground">
              <p className="m-0">{view.query.trim() ? <>No test matches “{view.query.trim()}”{activeFilterCount(sections) ? " with these filters" : ""}.</> : "No test matches these filters."}</p>
              <button type="button" onClick={() => setView({ ...ALL_TESTS, sort: view.sort })} className={cn(BTN, SECONDARY, "min-h-10 px-3")}>Show all tests</button>
            </div>
          ) : (
            <section aria-label="Tests" className="rounded-xl border bg-card">
              <ul className="m-0 list-none p-0">
                {shown.slice(0, count).map((row) => (
                  <TestRow key={row.item.key} row={row} name={name} run={run} running={running}
                    open={open === row.item.key} onOpen={() => setOpen((current) => current === row.item.key ? null : row.item.key)}
                    selection={choosing ? { on: selected.has(row.item.key), toggle: () => setSelected((current) => toggled(current, row.item.key)) } : undefined}
                    onEdit={canWrite && !running && !choosing ? () => setDraft(editDraft(row.item)) : undefined}
                    onRemove={canWrite && !running && !choosing ? () => void removeTest(row.item) : undefined}
                    fix={canWrite && !choosing} />
                ))}
              </ul>
              <LoadMore list={control} noun="tests" className="border-t" />
            </section>
          )}
          <p className="m-0 flex items-center gap-2 text-[13px] text-muted-foreground">
            <CircleHelpIcon className="size-3.5 shrink-0" aria-hidden />
            {IS_MOCK ? "Sample tests are read-only." : "Tip: in the practice chat, choose “Save as test” to turn a wrong answer into a test."}
          </p>
        </>
      )}

      <AddTestDialog draft={IS_MOCK ? null : draft} onClose={() => setDraft(null)} onSave={saveTest} />
      <ConfirmDialog open={confirming} onClose={() => setConfirming(false)} onConfirm={removeSelected} danger
        title={`Remove ${countTests(picked.length)}?`} action={`Remove ${countTests(picked.length)}`} busyLabel="Removing…"
        body={`${picked.length === 1 ? "It is" : "They are"} removed for everyone in this project and ${picked.length === 1 ? "is" : "are"} no longer checked when you run tests.`} />
      <TagsDialog open={tagging} count={picked.length} present={selectedTags(rows, picked)} suggestions={tagNames}
        onClose={() => setTagging(false)} onSave={tagSelected} />
    </div>
  )
}

/** The popover's sections: Status, Tag (any of) and Source, each with counts. */
function filterSections(view: TestView, onView: React.Dispatch<React.SetStateAction<TestView>>, counts: ReturnType<typeof viewCounts>, tags: string[]): FilterSection[] {
  const set = (patch: Partial<TestView>) => onView((current) => ({ ...current, ...patch }))
  const statuses: ("" | RowStatus)[] = ["", "fail", "error", "pass", "unchecked", "new"]
  return [
    {
      id: "status", type: "single", label: "Status", value: view.status, onChange: (value) => set({ status: value as TestView["status"] }),
      options: statuses.map((status) => ({ value: status, label: status ? STATUS_LABEL[status] : "All", count: counts.statuses[status] })),
    },
    {
      id: "tags", type: "multi", label: "Tag", value: view.tags, onChange: (value) => set({ tags: value }),
      emptyLabel: "No tags yet. Add them when you edit a test, or select tests and choose Tags.",
      options: tags.map((tag) => ({ value: tag, label: tag, count: counts.tags[tag] ?? 0 })),
    },
    {
      id: "source", type: "single", label: "Source", value: view.source, onChange: (value) => set({ source: value as TestView["source"] }),
      options: [
        { value: "", label: "All", count: counts.sources[""] },
        { value: "seeded", label: "Built-in", count: counts.sources.seeded },
        { value: "owner", label: "Yours", count: counts.sources.owner },
      ],
    },
  ]
}

/** Search, filter and sort, in the sticky toolbar. */
function Toolbar({ view, onView, sections }: { view: TestView; onView: React.Dispatch<React.SetStateAction<TestView>>; sections: FilterSection[] }) {
  const sortLabel = TEST_SORTS.find(({ id }) => id === view.sort)?.label
  return (
    <div className={cn(BAR, "flex items-center gap-2")}>
      <label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-[10px] border bg-card px-2.5 text-faint focus-within:border-primary">
        <SearchIcon className="size-4 shrink-0" aria-hidden />
        <input type="search" value={view.query} onChange={(event) => { const query = event.target.value; onView((current) => ({ ...current, query })) }}
          onKeyDown={(event) => { if (event.key === "Escape" && view.query) { event.preventDefault(); onView((current) => ({ ...current, query: "" })) } }}
          placeholder="Search tests" aria-label="Search tests" title="Searches the questions, what a good answer should do, and tags"
          className="h-full min-w-0 flex-1 bg-transparent text-[14px] text-foreground outline-none placeholder:text-faint [&::-webkit-search-cancel-button]:hidden" />
        {view.query && (
          <button type="button" aria-label="Clear search" onClick={() => onView((current) => ({ ...current, query: "" }))} className="grid size-7 place-items-center rounded-md hover:bg-accent hover:text-foreground">
            <XIcon className="size-3.5" aria-hidden />
          </button>
        )}
      </label>
      <FilterPopover sections={sections} onClear={() => onView((current) => ({ ...ALL_TESTS, query: current.query, sort: current.sort }))}
        label="Filter tests" summary="Showing all tests" />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" aria-label={`Sort: ${sortLabel}`} title={`Sort: ${sortLabel}`} className={cn(ICON_BOX, "data-[state=open]:border-primary data-[state=open]:text-primary")}>
            <ArrowUpDownIcon className="size-4" aria-hidden />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuRadioGroup value={view.sort} onValueChange={(value) => onView((current) => ({ ...current, sort: value as TestView["sort"] }))}>
            {TEST_SORTS.map((sort) => <DropdownMenuRadioItem key={sort.id} value={sort.id}>{sort.label}</DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

/** Selection mode, in the toolbar's place: select all that match, how many are picked, Tags, Remove and Cancel. */
function SelectionBar({ shown, picked, all, filtered, onAll, onTags, onRemove, onDone }: {
  shown: number
  picked: number
  all: boolean
  filtered: boolean
  onAll: () => void
  onTags: () => void
  onRemove: () => void
  onDone: () => void
}) {
  const box = React.useRef<HTMLInputElement>(null)
  React.useEffect(() => {
    if (box.current) box.current.indeterminate = picked > 0 && !all
  }, [picked, all])
  const label = filtered ? `Select all ${shown} matching` : `Select all ${shown}`
  return (
    <div role="toolbar" aria-label="Selected tests"
      className={cn(BAR, "flex items-center gap-2 rounded-xl border border-primary/40 bg-primary-soft px-2")}>
      <label className="flex min-h-10 min-w-0 cursor-pointer items-center gap-2.5 rounded-[10px] px-2 text-[14px] font-medium" title={label}>
        <input ref={box} type="checkbox" checked={all} onChange={onAll} aria-label={label} className="size-4 shrink-0 cursor-pointer accent-primary" />
        <span className="truncate max-sm:hidden">{label}</span>
        <span aria-hidden className="sm:hidden">All</span>
      </label>
      <span role="status" className="min-w-0 truncate text-[13px] text-muted-foreground tabular-nums">{picked} selected</span>
      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        <button type="button" className={cn(BTN, SECONDARY, "min-h-10 px-3")} disabled={picked === 0} onClick={onTags} title="Add or remove tags">
          <TagIcon className="size-4" aria-hidden /><span className="max-sm:sr-only">Tags</span>
        </button>
        <button type="button" className={cn(BTN, DANGER, "min-h-10 px-3")} disabled={picked === 0} onClick={onRemove} title="Remove">
          <Trash2Icon className="size-4" aria-hidden /><span className="max-sm:sr-only">Remove{picked > 0 ? ` ${picked}` : ""}</span>
        </button>
        <button type="button" className={cn(BTN, "min-h-10 px-2.5 text-muted-foreground hover:bg-accent hover:text-foreground")} onClick={onDone} aria-label="Cancel selecting" title="Cancel">
          <XIcon className="size-4" aria-hidden /><span className="max-lg:sr-only">Cancel</span>
        </button>
      </div>
    </div>
  )
}

function countTests(count: number): string {
  return `${count} ${count === 1 ? "test" : "tests"}`
}

function clip(text: string, max: number): string {
  const chars = Array.from(text.trim())
  return chars.length > max ? `${chars.slice(0, max - 1).join("").trimEnd()}…` : chars.join("")
}

function toggled(keys: ReadonlySet<string>, key: string): ReadonlySet<string> {
  const next = new Set(keys)
  if (!next.delete(key)) next.add(key)
  return next
}

function when(at: string): string {
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(at))
}

function took(run: TestRunView): string | null {
  const last = Math.max(...run.results.map(({ at }) => Date.parse(at)).filter(Number.isFinite))
  if (!Number.isFinite(last)) return null
  const minutes = Math.round((last - Date.parse(run.startedAt)) / 60_000)
  return minutes < 1 ? "took under a minute" : `took about ${minutes} min`
}

function versionText(target: Pick<TestTarget, "target" | "versionNumber">): string {
  return target.target === "draft" ? "on the draft" : `on the live version (v${target.versionNumber})`
}

const TONE: Record<RowStatus, string> = {
  pass: "bg-[#E7F6EC] text-[#166534]",
  fail: "bg-[#FDE8E8] text-[#B42318]",
  error: "bg-muted text-[#4B5260]",
  unchecked: "bg-muted text-muted-foreground",
  new: "bg-primary-soft text-primary",
}
const DOT: Record<RowStatus, string> = { pass: "bg-[#16A34A]", fail: "bg-[#DC2626]", error: "bg-[#9CA3AF]", unchecked: "bg-border-strong", new: "bg-primary" }

/**
 * The run in one strip: the score, the counts (each one filters the list),
 * when it ran and on which version, and "Out of date" after a change.
 * While running it shows progress in the same space.
 */
function RunStrip({ run, rows, running, target, status, onStatus }: {
  run: TestRunView | null
  rows: readonly TestListRow[]
  running: boolean
  target: TestTarget | null
  status: TestView["status"]
  onStatus: (status: RowStatus) => void
}) {
  const counts = statusCounts(rows)
  const total = rows.length
  const outdated = !!run && !running && !!target && (target.versionId !== run.versionId || target.revision !== run.revision)
  const graded = counts.pass + counts.fail
  const chips: { status: RowStatus; label: string }[] = [
    { status: "pass", label: `${counts.pass} passed` },
    { status: "fail", label: `${counts.fail} failed` },
    ...(counts.error ? [{ status: "error" as const, label: `${counts.error} couldn’t run` }] : []),
    ...(counts.unchecked && !running ? [{ status: "unchecked" as const, label: `${counts.unchecked} not checked` }] : []),
    ...(counts.new && run ? [{ status: "new" as const, label: `${counts.new} new` }] : []),
  ]
  const progress = running && run ? Math.round((run.results.length / Math.max(1, run.cases.length)) * 100) : 0
  return (
    <section aria-label={running ? "Test progress" : "Latest test result"} aria-busy={running || undefined}
      className="relative flex min-h-16 flex-wrap items-center gap-x-4 gap-y-2 overflow-hidden rounded-xl border bg-card px-4 py-3">
      <span className="text-[18px] leading-7 font-semibold tabular-nums" aria-live={running ? "polite" : undefined}>
        {running && run ? `Checking ${run.results.length} of ${run.cases.length}…`
          : !run ? `${countTests(total)}, not run yet`
          : graded === 0 && counts.error > 0 ? "Couldn’t run"
          : `${counts.pass} of ${total} passed`}
      </span>
      {run && (
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {chips.map((chip) => (
            <button key={chip.status} type="button" aria-pressed={status === chip.status} onClick={() => onStatus(chip.status)}
              title={status === chip.status ? "Show all tests" : `Show only: ${STATUS_LABEL[chip.status]}`}
              className={cn("inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-primary",
                TONE[chip.status], status === chip.status ? "ring-2 ring-primary" : "hover:brightness-95")}>
              <span aria-hidden className={cn("size-1.5 rounded-full", DOT[chip.status])} />{chip.label}
            </button>
          ))}
        </div>
      )}
      <span className="min-w-0 text-[13px] text-muted-foreground">
        {run ? [running ? null : when(run.startedAt), versionText(run), running ? null : took(run)].filter(Boolean).join(" · ")
          : target ? `Will run ${versionText(target)}` : null}
      </span>
      {outdated && (
        <span title={`Your assistant changed after this run. Run tests again to check ${target!.target === "draft" ? "the draft" : "the live version"}.`}
          className="inline-flex h-7 items-center gap-1.5 rounded-full bg-warning-soft px-2.5 text-[12.5px] font-medium whitespace-nowrap text-warning">
          <span aria-hidden className="size-1.5 rounded-full bg-warning" />Out of date
        </span>
      )}
      {outdated && <span className="sr-only">Run tests again to check {target!.target === "draft" ? "the draft" : "the live version"}.</span>}
      {!running && run && run.results.length > 0 && run.results.length < run.cases.length && run.outcome !== "unavailable" && (
        <span className="w-full text-[12.5px] text-muted-foreground">The run {run.outcome === "stopped" ? "was stopped" : "stopped"} after {run.results.length} of {countTests(run.cases.length)}. Run tests again to check them all.</span>
      )}
      {running && <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-[#F1F3F6]"><span className="block h-full bg-primary transition-[width] motion-reduce:transition-none" style={{ width: `${progress}%` }} /></span>}
    </section>
  )
}

function ChainNote({ item }: { item: TestItem }) {
  if (!item.chain) return null
  return <p className="m-0 text-[12.5px] text-muted-foreground">Step {item.chain.step + 1} of {item.chain.steps} in the conversation “{item.chain.name}”</p>
}

function Tags({ tags }: { tags?: string[] }) {
  if (!tags?.length) return null
  return (
    <span className="flex min-w-0 shrink-0 flex-wrap gap-1">
      {tags.map((tag) => <span key={tag} className="inline-flex h-5 items-center rounded-full bg-primary-soft px-2 text-[11.5px] font-medium text-primary">{tag}</span>)}
    </span>
  )
}

/** One test: status, question, tags and a one-line preview of a good answer; opens in place for the details. */
function TestRow({ row, name, run, running, open, onOpen, selection, onEdit, onRemove, fix }: {
  row: TestListRow
  name: string
  run: TestRunView | null
  running: boolean
  open: boolean
  onOpen: () => void
  selection?: { on: boolean; toggle: () => void }
  onEdit?: () => void
  onRemove?: () => void
  fix: boolean
}) {
  const { item, result, status } = row
  const id = React.useId()
  const label = running && status === "unchecked" ? "Waiting" : rowLabel(row, run)
  return (
    <li className={cn("border-b border-[#EEF0F3] last:border-b-0", open && "bg-[#FAFBFC]")}>
      <div className="flex items-start gap-1 pr-2 pl-1">
        {selection && (
          <label className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-[10px] hover:bg-accent" title="Select">
            <input type="checkbox" checked={selection.on} onChange={selection.toggle}
              aria-label={`Select test “${clip(item.question, 60)}”`} className="size-4 cursor-pointer accent-primary" />
          </label>
        )}
        <button type="button" aria-expanded={open} aria-controls={id} onClick={onOpen}
          className={cn("flex min-w-0 flex-1 flex-col gap-1 rounded-lg py-3 text-left focus-visible:outline-2 focus-visible:outline-primary", selection ? "pl-0" : "pl-3")}>
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className={cn("inline-flex h-[22px] shrink-0 items-center gap-1.5 rounded-full px-2 text-[12px] font-medium whitespace-nowrap", TONE[status])}>
              <span aria-hidden className={cn("size-1.5 rounded-full", DOT[status])} />{label}
            </span>
            <span className="min-w-0 flex-[1_1_220px] text-[14.5px] leading-snug font-medium wrap-anywhere">“{item.question}”</span>
            {item.knowledgeReview && <span className="text-[13px] font-medium text-amber-800">{item.knowledgeReview === "missing" ? "Source removed · Review" : "Compare with Knowledge"}</span>}
            <Tags tags={item.tags} />
          </span>
          {!open && <span className="truncate text-[13px] text-muted-foreground">A good answer should: {item.expectation}</span>}
        </button>
        <button type="button" tabIndex={-1} aria-hidden onClick={onOpen} className="grid size-11 shrink-0 place-items-center text-[#4B5260]">
          <ChevronDownIcon className={cn("size-[18px] transition-transform motion-reduce:transition-none", open && "rotate-180")} />
        </button>
      </div>
      {open && (
        <div id={id} className="flex flex-col gap-3 px-4 pb-4 sm:pl-6">
          <ChainNote item={item} />
          {item.knowledgeId && item.knowledgeReview !== "missing" && (
            <a className="text-[13px] font-medium text-primary underline" href={`#website-agents:knowledge:${item.knowledgeId}`}>View Knowledge source</a>
          )}
          <div className="flex flex-wrap gap-3">
            {result?.answer && (
              <div className={cn("flex min-w-0 flex-[1_1_260px] flex-col gap-1 rounded-[10px] border px-3.5 py-3",
                status === "fail" ? "border-[#F6D3CF] bg-[#FEF4F3]" : "border-border bg-card")}>
                <span className="text-[12px] font-semibold text-[#4B5260]">{name} answered</span>
                <div className="text-[14px] wrap-anywhere [&_a]:text-primary [&_a]:underline [&_p]:m-0 [&_ul]:m-0 [&_ul]:list-disc [&_ul]:pl-4" dangerouslySetInnerHTML={{ __html: assistantHtml(result.answer) }} />
              </div>
            )}
            <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-1 rounded-[10px] border border-[#CDEBD7] bg-[#F2FBF5] px-3.5 py-3">
              <span className="text-[12px] font-semibold text-[#4B5260]">A good answer should</span>
              <p className="m-0 text-[14px] wrap-anywhere">{item.expectation}</p>
            </div>
          </div>
          <p className="m-0 text-[13px] text-[#4B5260] wrap-anywhere">
            {status === "fail" ? <><span className="font-semibold">Why it failed:</span> {result?.reason}</>
              : status === "pass" ? <><span className="font-semibold">Why it passed:</span> {result?.reason}</>
              : status === "error" ? result?.reason
              : status === "unchecked" ? (running ? "Waiting for its turn in this run." : "The run stopped before this test. Run tests to check it.")
              : run ? "Added or changed since the last run. Run tests to check it." : "Run tests to check it."}
          </p>
          {(onEdit || onRemove || (fix && status === "fail")) && (
            <div className="flex flex-wrap items-center gap-2">
              {fix && status === "fail" && (
                <a href={fixHash(item.question)} className={cn(BTN, PRIMARY, "min-h-10 px-3")} aria-label={`Fix the answer to “${clip(item.question, 60)}” in Knowledge`}>
                  <PencilIcon className="size-4" aria-hidden />Fix in Knowledge
                </a>
              )}
              {onEdit && (
                <button type="button" onClick={onEdit} aria-label={`Edit test “${clip(item.question, 60)}”`} className={cn(BTN, SECONDARY, "min-h-10 px-3")}>
                  <SquarePenIcon className="size-4" aria-hidden />Edit
                </button>
              )}
              {onRemove && (
                <button type="button" onClick={onRemove} aria-label={`Remove test “${clip(item.question, 60)}”`} className={cn(BTN, "min-h-10 px-3 text-muted-foreground hover:bg-accent hover:text-destructive")}>
                  <Trash2Icon className="size-4" aria-hidden />Remove
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </li>
  )
}

/** A yes/no step before a bulk change. */
function ConfirmDialog({ open, title, body, action, busyLabel, danger, onClose, onConfirm }: {
  open: boolean
  title: string
  body: string
  action: string
  busyLabel: string
  danger?: boolean
  onClose: () => void
  onConfirm: () => Promise<void>
}) {
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState("")
  const confirm = async () => {
    setBusy(true)
    setError("")
    try {
      await onConfirm()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "That did not work. Try again.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !busy) { setError(""); onClose() } }}>
      <DialogContent className="bg-card sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{body}</DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="m-0 text-[13px] text-destructive">{error}</p>}
        <DialogFooter>
          <button type="button" className={cn(BTN, SECONDARY)} onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className={cn(BTN, danger ? DANGER : PRIMARY)} onClick={() => void confirm()} disabled={busy}>{busy ? busyLabel : action}</button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Tags as chips: Enter (or a comma) adds, × removes (the lead profile's pattern). */
function TagsField({ tags, onChange, label = "Tags", suggestions = [] }: { tags: string[]; onChange: (tags: string[]) => void; label?: string; suggestions?: string[] }) {
  const [draft, setDraft] = React.useState("")
  const listId = React.useId()
  const add = () => {
    if (!draft.trim()) return
    setDraft("")
    onChange(cleanTestTags([...tags, ...draft.split(",")]))
  }
  return (
    <div className="flex flex-col gap-1.5 text-[13px] font-medium">
      <span>{label}</span>
      <ul aria-label={label} className="m-0 flex min-h-11 flex-wrap items-center gap-1.5 rounded-[10px] border border-border-strong bg-card px-2 py-1.5 focus-within:border-primary">
        {tags.map((tag) => (
          <li key={tag} className="inline-flex h-7 items-center gap-0.5 rounded-full bg-primary-soft pr-0.5 pl-2.5 text-[12.5px] font-medium text-primary">
            {tag}
            <button type="button" aria-label={`Remove tag ${tag}`} title="Remove" onClick={() => onChange(tags.filter((other) => other !== tag))}
              className="inline-flex size-6 items-center justify-center rounded-full hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-primary">
              <XIcon className="size-3" aria-hidden />
            </button>
          </li>
        ))}
        {tags.length < TEST_LIMITS.tags && (
          <li className="min-w-[8rem] flex-1">
            <input aria-label={`Add a tag to ${label.toLowerCase()}`} value={draft} list={suggestions.length ? listId : undefined}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === ",") {
                  event.preventDefault()
                  add()
                } else if (event.key === "Backspace" && !draft && tags.length) {
                  onChange(tags.slice(0, -1))
                }
              }}
              onBlur={add} maxLength={TEST_LIMITS.tag}
              placeholder={tags.length ? "Add tag…" : "Add a tag, press Enter"}
              className="h-7 w-full min-w-0 rounded-md border-0 bg-transparent px-1 text-[13px] font-normal outline-none placeholder:text-faint" />
            {suggestions.length > 0 && <datalist id={listId}>{suggestions.filter((tag) => !tags.includes(tag)).map((tag) => <option key={tag} value={tag} />)}</datalist>}
          </li>
        )}
      </ul>
    </div>
  )
}

/** Tags for the selected tests: add new ones, take off ones they carry. */
function TagsDialog({ open, count, present, suggestions, onClose, onSave }: {
  open: boolean
  count: number
  present: { tag: string; count: number }[]
  suggestions: string[]
  onClose: () => void
  onSave: (add: string[], remove: string[]) => Promise<void>
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose() }}>
      <DialogContent className="bg-card sm:max-w-[480px]">
        {open && <TagsForm count={count} present={present} suggestions={suggestions} onClose={onClose} onSave={onSave} />}
      </DialogContent>
    </Dialog>
  )
}

function TagsForm({ count, present, suggestions, onClose, onSave }: {
  count: number
  present: { tag: string; count: number }[]
  suggestions: string[]
  onClose: () => void
  onSave: (add: string[], remove: string[]) => Promise<void>
}) {
  const [add, setAdd] = React.useState<string[]>([])
  const [remove, setRemove] = React.useState<ReadonlySet<string>>(() => new Set())
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState("")
  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy || (!add.length && !remove.size)) return
    setBusy(true)
    setError("")
    try {
      await onSave(add, [...remove])
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The tags could not be saved.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={(event) => void save(event)} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Tags for {countTests(count)}</DialogTitle>
        <DialogDescription>Add tags to every selected test, or take a tag off the ones that have it.</DialogDescription>
      </DialogHeader>
      <TagsField tags={add} onChange={setAdd} label="Add tags" suggestions={suggestions} />
      <fieldset className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0">
        <legend className="mb-1.5 text-[13px] font-medium">Remove tags</legend>
        {present.length === 0 ? <p className="m-0 text-[13px] text-muted-foreground">The selected tests have no tags.</p> : (
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {present.map(({ tag, count: tagged }) => {
              const on = remove.has(tag)
              return (
                <li key={tag}>
                  <button type="button" role="checkbox" aria-checked={on} onClick={() => setRemove((current) => toggled(current, tag))}
                    className={cn("inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[12.5px] font-medium focus-visible:outline-2 focus-visible:outline-primary",
                      on ? "border-destructive bg-destructive/10 text-destructive line-through" : "border-border-strong bg-card text-foreground hover:bg-accent")}>
                    {tag}<span className="text-muted-foreground tabular-nums no-underline">{tagged}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </fieldset>
      {error && <p role="alert" className="m-0 text-[13px] text-destructive">{error}</p>}
      <DialogFooter>
        <button type="button" className={cn(BTN, SECONDARY)} onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" className={cn(BTN, PRIMARY)} disabled={busy || (!add.length && !remove.size)}>{busy ? "Saving…" : "Save tags"}</button>
      </DialogFooter>
    </form>
  )
}

function LoadingState() {
  return (
    <>
      <div role="status" className="sr-only">Loading tests…</div>
      <div className="flex min-h-16 items-center gap-4 rounded-xl border bg-card px-4 py-3">
        <Skeleton height={24} width={160} /><Skeleton height={20} width={220} />
      </div>
      <Skeleton height={40} className="rounded-[10px]" />
      <div className="rounded-xl border bg-card px-4 py-2"><SkeletonList rows={6} rowHeight={72} /></div>
    </>
  )
}

function Empty({ title, body, action }: { title: string; body: string; action: React.ReactNode }) {
  return (
    <section className="flex min-h-[240px] flex-col items-center justify-center gap-3 rounded-xl border bg-card px-6 py-10 text-center">
      <h2 className="m-0 text-[17px] font-semibold">{title}</h2>
      <p className="m-0 max-w-[460px] text-[14px] text-muted-foreground">{body}</p>
      {action}
    </section>
  )
}

/** "Add test": a question and one sentence on what a good answer does. */
function AddTestDialog({ draft, onClose, onSave }: { draft: Draft | null; onClose: () => void; onSave: (draft: Draft) => Promise<void> }) {
  const [saving, setSaving] = React.useState(false)
  return (
    <Dialog open={!!draft} onOpenChange={(open) => { if (!open && !saving) onClose() }}>
      <DialogContent className="bg-card sm:max-w-[520px]">
        {draft && <AddTestForm key={draft.id} draft={draft} saving={saving} setSaving={setSaving} onClose={onClose} onSave={onSave} />}
      </DialogContent>
    </Dialog>
  )
}

function AddTestForm({ draft, saving, setSaving, onClose, onSave }: {
  draft: Draft
  saving: boolean
  setSaving: (saving: boolean) => void
  onClose: () => void
  onSave: (draft: Draft) => Promise<void>
}) {
  const [value, setValue] = React.useState<Draft>(draft)
  const [error, setError] = React.useState("")
  const question = value.question.trim()
  const expectation = value.expectation.trim()
  const unchanged = !!draft.key && question === draft.question.trim() && expectation === draft.expectation.trim() && value.tags.join(",") === draft.tags.join(",")
  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!question || !expectation || unchanged || saving) return
    setSaving(true)
    setError("")
    try {
      await onSave({ ...value, question, expectation })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The test could not be saved.")
    } finally {
      setSaving(false)
    }
  }
  const field = "w-full rounded-[10px] border border-border-strong bg-card px-3 py-2.5 text-[14px] outline-none placeholder:text-muted-foreground focus:border-primary"
  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{draft.key ? "Edit test" : "Add test"}</DialogTitle>
        <DialogDescription>
          {draft.key ? "The next run checks the new wording. Earlier results stay as they were."
            : `${draft.from === "chat" ? "From your practice chat. " : ""}Write what a good answer does in one sentence. An AI uses it to check the answer each time you run tests.`}
        </DialogDescription>
      </DialogHeader>
      <label className="flex flex-col gap-1.5 text-[13px] font-medium">
        Question a visitor asks
        <textarea value={value.question} maxLength={TEST_LIMITS.question} rows={2} required autoFocus={!draft.question}
          onChange={(event) => setValue({ ...value, question: event.target.value })}
          placeholder="Do you offer a discount for 30 copies?" className={cn(field, "resize-none font-normal")} />
      </label>
      <label className="flex flex-col gap-1.5 text-[13px] font-medium">
        A good answer should
        <textarea value={value.expectation} maxLength={TEST_LIMITS.expectation} rows={3} required autoFocus={!!draft.question}
          onChange={(event) => setValue({ ...value, expectation: event.target.value })}
          placeholder="Say bulk orders get a custom quote, then ask for an email, company name and number of copies."
          className={cn(field, "resize-none font-normal")} />
      </label>
      <TagsField tags={value.tags} onChange={(tags) => setValue({ ...value, tags })} />
      {error && <p role="alert" className="m-0 text-[13px] text-destructive">{error}</p>}
      <DialogFooter>
        <button type="button" className={cn(BTN, SECONDARY)} onClick={onClose} disabled={saving}>Cancel</button>
        <button type="submit" className={cn(BTN, PRIMARY)} disabled={!question || !expectation || unchanged || saving}>{saving ? "Saving…" : draft.key ? "Save changes" : "Save test"}</button>
      </DialogFooter>
    </form>
  )
}
