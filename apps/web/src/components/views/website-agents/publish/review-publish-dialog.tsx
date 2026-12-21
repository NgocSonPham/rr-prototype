"use client"

import * as React from "react"
import { CheckCircle2Icon, CircleAlertIcon, HistoryIcon, XIcon } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { refreshWebsiteAgent } from "@/lib/data/website-agents"
import { testsRequest } from "@/lib/data/website-agent-tests"
import type { TestCatalog } from "@/lib/website-agent/qa/owner-tests"
import { Btn, Pill } from "../ui"
import { Skeleton, SkeletonList } from "../shell/skeleton"
import { versionsRequest, PublishRequestError, type Comparison, type Scope, type VersionList, type VersionRow } from "./api"
import { CHANGE_LABEL, clip, countChanges, draftTestSummary, emptyKnowledge, groupChanges, type Change, type TestSummary } from "./changes"

const when = (value: string | null) => value
  ? new Date(value).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
  : ""

type Load<T> = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; value: T }
type Tests = { status: "loading" } | { status: "none" } | { status: "error" } | ({ status: "ready" } & TestSummary)

/** The Test tab's latest run, when it checked this exact draft. */
async function readTests(scope: Scope, widgetId: string | undefined, draftId: string, revision: string): Promise<Tests> {
  if (!widgetId) return { status: "none" }
  try {
    const { latest } = await testsRequest<TestCatalog>({ ...scope, widgetId }, "list")
    const summary = draftTestSummary(latest, draftId, revision)
    return summary ? { status: "ready", ...summary } : { status: "none" }
  } catch {
    return { status: "error" }
  }
}

/**
 * "Review & publish": what will change for visitors, grouped, with the latest
 * test result and an optional note. A second tab lists earlier versions and
 * restores one; the header's "Version history" opens straight on that tab.
 */
export function ReviewPublishDialog({ scope, widgetId, initialTab = "review", readOnly = false, onClose, onRestoreFocus, onOpenTests, onOpenKnowledge }: {
  scope: Scope
  /** A viewer: the changes and history, without Publish or Restore. */
  readOnly?: boolean
  widgetId?: string
  initialTab?: "review" | "history"
  onClose: () => void
  onRestoreFocus: () => void
  onOpenTests: () => void
  onOpenKnowledge: () => void
}) {
  const [tab, setTab] = React.useState<"review" | "history">(initialTab)
  const [comparison, setComparison] = React.useState<Load<Comparison>>({ status: "loading" })
  const [history, setHistory] = React.useState<Load<VersionList>>({ status: "loading" })
  const [tests, setTests] = React.useState<Tests>({ status: "loading" })
  const [note, setNote] = React.useState("")
  const [progress, report] = React.useState("")
  const [pending, setPending] = React.useState(false)
  const [error, setError] = React.useState("")
  const [notice, setNotice] = React.useState("")
  const [restoring, setRestoring] = React.useState<VersionRow | null>(null)
  const close = React.useRef<HTMLButtonElement>(null)

  const { workspaceId, agentId } = scope
  const load = React.useCallback(async () => {
    const key = { workspaceId, agentId }
    const failed = (): { status: "error"; message: string } => ({ status: "error", message: "The changes could not be loaded. Close this and try again." })
    const [diff, list] = await Promise.allSettled([
      versionsRequest<Comparison>(key, "diff"),
      versionsRequest<VersionList>(key, "list"),
    ])
    setComparison(diff.status === "fulfilled" ? { status: "ready", value: diff.value } : failed())
    setHistory(list.status === "fulfilled" ? { status: "ready", value: list.value } : failed())
    if (diff.status === "fulfilled" && diff.value.confirmation) {
      const { version_id, expected_draft_revision } = diff.value.confirmation
      setTests(await readTests(key, widgetId, version_id, expected_draft_revision))
    } else setTests({ status: "none" })
  }, [workspaceId, agentId, widgetId])
  React.useEffect(() => { void Promise.resolve().then(load) }, [load])

  const groups = React.useMemo(() => comparison.status === "ready" ? groupChanges(comparison.value.diff) : [], [comparison])
  const total = countChanges(groups)
  const empty = comparison.status === "ready" ? emptyKnowledge(comparison.value.diff) : 0
  const confirmation = comparison.status === "ready" ? comparison.value.confirmation : null
  const draftNumber = comparison.status === "ready" ? comparison.value.draft?.number : undefined
  const liveNumber = comparison.status === "ready" ? comparison.value.live?.number : undefined

  /** A 409 means the draft or live version moved: show the fresh changes and say so. */
  const act = async (action: "publish" | "rollback", fields: Record<string, unknown>, done: string) => {
    setPending(true)
    setError("")
    setNotice("")
    try {
      await versionsRequest({ workspaceId, agentId }, action, fields, report)
      await refreshWebsiteAgent()
      if (action === "publish") return onClose()
      setRestoring(null)
      setNotice(done)
      setTab("history")
      await load()
    } catch (caught) {
      if (caught instanceof PublishRequestError && caught.code === "version_conflict") {
        setRestoring(null)
        await Promise.all([load(), refreshWebsiteAgent()])
      }
      setError(caught instanceof Error ? caught.message : "That did not work. Please try again.")
    } finally {
      setPending(false)
    }
  }

  const publish = () => {
    if (!confirmation || pending || empty > 0) return
    void act("publish", { ...confirmation, make_live: true, reason: note.trim() || undefined }, "")
  }
  const restore = (row: VersionRow) => {
    if (pending || history.status !== "ready") return
    void act("rollback", { version_id: row.id, expected_live_version_id: history.value.agent.live_version_id }, `Restored v${row.number}. Visitors now get that version.`)
  }

  const subtitle = tab === "history" ? "Every published version. Restore one and visitors get it from their next message."
    : comparison.status !== "ready" ? "Checking what changed…"
    : !confirmation ? "There is no draft waiting to be published."
    : `${draftNumber ? `Draft v${draftNumber}` : "Draft"}${liveNumber ? ` → live v${liveNumber}` : ""} · ${total} ${total === 1 ? "change" : "changes"} · Visitors see this from their next message`

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose() }}>
      <DialogContent
        showCloseButton={false}
        onOpenAutoFocus={(event) => { event.preventDefault(); close.current?.focus() }}
        onCloseAutoFocus={(event) => { event.preventDefault(); onRestoreFocus() }}
        onPointerDownOutside={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => { if (pending) event.preventDefault() }}
        className="flex h-[min(720px,calc(100dvh-2rem))] w-[calc(100%-1rem)] max-w-[640px] flex-col gap-0 overflow-hidden rounded-2xl bg-card p-0 shadow-[0_24px_48px_rgba(16,24,40,0.28)] sm:max-w-[640px]"
      >
        <div className="flex items-start gap-3 border-b px-5 pt-4 pb-3 sm:pl-6">
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-[18px] leading-[26px] font-semibold">{tab === "history" ? "Version history" : <>Review &amp; publish</>}</DialogTitle>
            <DialogDescription className="text-[13px] text-muted-foreground">{subtitle}</DialogDescription>
          </div>
          <button ref={close} type="button" disabled={pending} onClick={onClose} aria-label="Close"
            className="grid size-11 shrink-0 place-items-center rounded-[10px] text-muted-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-primary">
            <XIcon className="size-[18px]" aria-hidden />
          </button>
        </div>
        <div role="tablist" aria-label="Review or history" className="flex gap-1 border-b px-4 sm:px-5">
          {([["review", "Review changes"], ["history", "Version history"]] as const).map(([id, label]) => (
            <button key={id} role="tab" type="button" aria-selected={tab === id} onClick={() => setTab(id)}
              className={cn("-mb-px inline-flex h-11 items-center gap-1.5 border-b-2 px-3 text-[13.5px] font-medium focus-visible:outline-2 focus-visible:outline-primary",
                tab === id ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
              {id === "history" && <HistoryIcon className="size-3.5" aria-hidden />}{label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6">
          {error && <p role="alert" className="mb-3 rounded-[10px] bg-warning-soft px-3 py-2 text-[13px] text-warning">{error}</p>}
          {notice && <p role="status" className="mb-3 rounded-[10px] bg-success-soft px-3 py-2 text-[13px] text-success">{notice}</p>}
          {tab === "review" ? (
            <ReviewBody comparison={comparison} groups={groups} confirmation={!!confirmation} empty={empty} onOpenKnowledge={onOpenKnowledge} tests={tests} onOpenTests={onOpenTests} note={note} setNote={setNote} pending={pending} />
          ) : (
            <HistoryBody history={history} restoring={restoring} setRestoring={setRestoring} pending={pending} onRestore={readOnly ? undefined : restore} />
          )}
        </div>

        {tab === "review" && (
          <div className="flex items-center justify-end gap-2 border-t px-5 py-3 sm:px-6">
            <Btn variant="secondary" disabled={pending} onClick={onClose} className="h-11 px-4">{readOnly ? "Close" : "Cancel"}</Btn>
            {!readOnly && <Btn onClick={publish} disabled={!confirmation || pending || empty > 0 || total === 0 && !!liveNumber} className="h-11 px-5">
              {pending ? progress || "Publishing…" : draftNumber ? `Publish v${draftNumber}` : "Publish"}
            </Btn>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

function ReviewBody({ comparison, groups, confirmation, empty, onOpenKnowledge, tests, onOpenTests, note, setNote, pending }: {
  comparison: Load<Comparison>
  groups: ReturnType<typeof groupChanges>
  confirmation: boolean
  /** Knowledge items with no title and no text: publishing waits until they are filled in or deleted. */
  empty: number
  onOpenKnowledge: () => void
  tests: Tests
  onOpenTests: () => void
  note: string
  setNote: (value: string) => void
  pending: boolean
}) {
  if (comparison.status === "loading") {
    return <div role="status" aria-label="Loading changes" className="flex flex-col gap-4"><Skeleton height={20} width="30%" /><Skeleton height={96} className="rounded-[10px]" /><Skeleton height={20} width="30%" /><Skeleton height={96} className="rounded-[10px]" /></div>
  }
  if (comparison.status === "error") return <p role="alert" className="text-[13px] text-destructive">{comparison.message}</p>
  if (!confirmation) {
    return <p className="text-[13.5px] text-muted-foreground">Everything you edited is already live. When you change knowledge or behaviour, the changes show up here for review.</p>
  }
  return (
    <div className="flex flex-col gap-5">
      {empty > 0 && (
        <div role="alert" className="flex items-start gap-2.5 rounded-[10px] border border-[#F5D9A8] bg-warning-soft px-3 py-2.5 text-[13px] leading-normal">
          <CircleAlertIcon className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          <p className="m-0 min-w-0">
            <b>{empty === 1 ? "1 knowledge item is empty" : `${empty} knowledge items are empty`}</b>, so this draft can&apos;t be published yet.
            In Knowledge, open the item marked &ldquo;Untitled&rdquo; and write what the assistant should know, or delete it.{" "}
            <button type="button" onClick={onOpenKnowledge} className="min-h-6 rounded-sm font-medium text-primary underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-primary">Open Knowledge</button>
          </p>
        </div>
      )}
      <TestResult tests={tests} onOpenTests={onOpenTests} />
      {groups.length === 0 && <p className="text-[13.5px] text-muted-foreground">This draft has no visible changes compared with the live version.</p>}
      {groups.map((group) => (
        <section key={group.id} aria-label={group.label}>
          <div className="mb-2 flex items-baseline gap-2">
            <h3 className="m-0 text-[14px] font-semibold">{group.label}</h3>
            <span className="text-[13px] text-muted-foreground">{group.changes.length} {group.changes.length === 1 ? "change" : "changes"}</span>
          </div>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {group.changes.map((change) => <li key={change.key}><ChangeCard change={change} /></li>)}
          </ul>
        </section>
      ))}
      <label className="flex flex-col gap-1.5 text-[13px]">
        <span className="font-semibold">Note for this version <span className="font-normal text-muted-foreground">(optional)</span></span>
        <textarea value={note} onChange={(event) => setNote(event.target.value)} disabled={pending} maxLength={500} rows={2}
          placeholder="e.g. Added bulk order answer"
          className="min-h-[44px] resize-none rounded-[10px] border border-border-strong bg-card px-3 py-2 text-[13px] outline-none focus-visible:outline-2 focus-visible:outline-primary" />
      </label>
    </div>
  )
}

const KIND_TONE = { added: "ok", changed: "warn", removed: "bad" } as const

function ChangeCard({ change }: { change: Change }) {
  const [open, setOpen] = React.useState(false)
  const long = (change.before?.length ?? 0) > 280 || (change.after?.length ?? 0) > 280
  const show = (text: string) => open ? text : clip(text)
  return (
    <div className="flex flex-col gap-1.5 rounded-[10px] border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={KIND_TONE[change.kind]}>{CHANGE_LABEL[change.kind]}</Pill>
        <span className="min-w-0 flex-1 text-[13.5px] font-medium wrap-anywhere">{change.title}</span>
      </div>
      {change.before !== undefined && (
        <div className="flex gap-2.5 rounded-lg border border-[#F6D3CF] bg-[#FEF4F3] px-3 py-2">
          <span className="w-11 shrink-0 text-[12px] font-semibold text-[#B42318]">Before</span>
          <span className={cn("min-w-0 text-[13px] leading-normal wrap-anywhere whitespace-pre-wrap", change.after !== undefined && "line-through decoration-[#D9A39C]")}>{show(change.before) || "(empty)"}</span>
        </div>
      )}
      {change.after !== undefined && (
        <div className="flex gap-2.5 rounded-lg border border-[#CDEBD7] bg-[#F2FBF5] px-3 py-2">
          <span className="w-11 shrink-0 text-[12px] font-semibold text-[#166534]">After</span>
          <span className="min-w-0 text-[13px] leading-normal wrap-anywhere whitespace-pre-wrap">{show(change.after) || "(empty)"}</span>
        </div>
      )}
      {long && <button type="button" onClick={() => setOpen(!open)} className="min-h-6 w-fit rounded-sm text-[12.5px] text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary">{open ? "Show less" : "Show full text"}</button>}
    </div>
  )
}

function TestResult({ tests, onOpenTests }: { tests: Tests; onOpenTests: () => void }) {
  const link = (label: string) => (
    <button type="button" onClick={onOpenTests} className="min-h-6 rounded-sm text-primary underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-primary">{label}</button>
  )
  let body: React.ReactNode
  let good = false
  if (tests.status === "loading") body = <Skeleton height={16} width="60%" />
  else if (tests.status === "ready") {
    good = tests.passed === tests.total
    body = <>
      <b>{tests.passed} of {tests.total}</b> tests passed{tests.savedAt ? ` · ran ${when(tests.savedAt)}` : ""}.{" "}
      {good ? "" : `${tests.total - tests.passed} did not pass. `}{link("See details")}
    </>
  } else if (tests.status === "error") body = <>The test result could not be loaded. {link("Open the Test tab")}</>
  else body = <>No tests run for this draft · {link("Run tests")}. You can still publish.</>
  const Icon = good ? CheckCircle2Icon : CircleAlertIcon
  return (
    <div className={cn("flex items-start gap-2.5 rounded-[10px] border px-3 py-2.5 text-[13px] leading-normal",
      tests.status === "ready" && (good ? "border-[#CDEBD7] bg-[#F2FBF5]" : "border-[#F5D9A8] bg-warning-soft"), tests.status !== "ready" && "bg-background")}>
      <Icon className={cn("mt-0.5 size-4 shrink-0", good ? "text-success" : "text-muted-foreground")} aria-hidden />
      <div className="min-w-0"><div className="text-[12px] font-semibold text-muted-foreground">Latest test result</div>{body}</div>
    </div>
  )
}

function HistoryBody({ history, restoring, setRestoring, pending, onRestore }: {
  history: Load<VersionList>
  restoring: VersionRow | null
  setRestoring: (row: VersionRow | null) => void
  pending: boolean
  /** Left out for a viewer: no Restore buttons. */
  onRestore?: (row: VersionRow) => void
}) {
  if (history.status === "loading") return <div role="status" aria-label="Loading versions"><SkeletonList rows={5} rowHeight={64} /></div>
  if (history.status === "error") return <p role="alert" className="text-[13px] text-destructive">{history.message}</p>
  const rows = history.value.versions.filter((row) => row.state !== "draft")
  if (rows.length === 0) return <p className="text-[13.5px] text-muted-foreground">Nothing has been published yet. Published versions will be listed here, and you can restore any of them.</p>
  return (
    <ul className="m-0 flex list-none flex-col p-0">
      {rows.map((row) => (
        <li key={row.id} className="flex flex-col gap-2 border-b py-3 last:border-b-0">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[14px] font-semibold">Version {row.number}</span>
                {row.is_live && <Pill tone="ok">Live</Pill>}
              </div>
              <div className="text-[13px] wrap-anywhere">{row.publish_reason || <span className="text-muted-foreground">No note</span>}</div>
              <div className="text-[12.5px] text-muted-foreground">{[row.published_by, when(row.published_at)].filter(Boolean).join(" · ")}</div>
            </div>
            {onRestore && !row.is_live && restoring?.id !== row.id && (
              <Btn variant="secondary" disabled={pending} onClick={() => setRestoring(row)} className="h-11 px-3.5">Restore this version</Btn>
            )}
          </div>
          {onRestore && restoring?.id === row.id && (
            <div role="group" aria-label={`Restore version ${row.number}`} className="flex flex-col gap-2 rounded-[10px] bg-primary-soft px-3 py-2.5 text-[13px]">
              <p className="m-0">Visitors will get version {row.number}&apos;s answers from their next message. Your current draft stays as it is, and you can restore a newer version again at any time.</p>
              <div className="flex gap-2">
                <Btn disabled={pending} onClick={() => onRestore(row)} className="h-11 px-4">{pending ? "Restoring…" : `Restore version ${row.number}`}</Btn>
                <Btn variant="secondary" disabled={pending} onClick={() => setRestoring(null)} className="h-11 px-4">Cancel</Btn>
              </div>
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}
