"use client"

// The website review (Sonny 12/2026): the crew never edits the landing page.
// Inky audits it and proposes fixes; this shows each section's screenshot next
// to what is wrong and what to change, plus the basic page checks.
import * as React from "react"
import { useStore } from "@/lib/store"
import { AlertTriangleIcon, ArrowDownIcon, CircleIcon, PanelTopIcon, BookOpenIcon, BrainIcon, CheckCircle2Icon, CheckIcon, CopyIcon, EyeOffIcon, Undo2Icon, Loader2Icon, RefreshCwIcon, ExternalLinkIcon, GlobeIcon, MousePointerClickIcon, SmartphoneIcon, XCircleIcon } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { checkGroups, confirmFact, confirmTitle, conflictQuotes, rerunWebsiteAudit, sourceName, useAuditTask, useIgnoredFindings, useReviewedFindings, findingsBySection, pageWideFindings, type AuditCheck, type AuditFinding, type AuditSeverity, type CtaTest, type FindingCategory, type WebsiteAudit } from "@/lib/data/website-audit"
import { cn } from "@/lib/utils"
import { useViewFocus } from "@/lib/data/view-context"
import { useBrainItems } from "@/lib/data/brain"
import { formatDateTime } from "@/lib/time"

const SEVERITY: Record<AuditSeverity, { label: string; cls: string }> = {
  high: { label: "High", cls: "bg-danger-soft text-destructive" },
  medium: { label: "Medium", cls: "bg-warning-soft text-warning" },
  low: { label: "Low", cls: "bg-muted text-muted-foreground" },
}

function Shot({ src, alt, onOpen }: { src: string | null; alt: string; onOpen: (src: string) => void }) {
  if (!src) return <div className="flex aspect-[16/10] items-center justify-center rounded-md border bg-muted/40 text-[12px] text-faint">No screenshot</div>
  return (
    <button onClick={() => onOpen(src)} className="block overflow-hidden rounded-md border hover:border-border-strong" title="Open the full screenshot">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} loading="lazy" className="max-h-64 w-full object-cover object-top" />
    </button>
  )
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = React.useState(false)
  return (
    <button
      onClick={() => void navigator.clipboard?.writeText(text).then(() => { setDone(true); window.setTimeout(() => setDone(false), 1500) })}
      className="grid size-6 shrink-0 place-items-center rounded-md text-faint hover:bg-accent hover:text-foreground"
      title={done ? "Copied" : label}
      aria-label={label}
    >
      {done ? <CheckIcon className="size-3.5 text-success" /> : <CopyIcon className="size-3.5" />}
    </button>
  )
}

/** Three lines to scan; the rest opens on click. */
function Clamp({ text, strong }: { text: string; strong?: boolean }) {
  const [open, setOpen] = React.useState(false)
  const long = text.length > 650
  return (
    <div className="text-[13.5px] leading-snug">
      <p className={cn("whitespace-pre-line", strong && "font-medium", long && !open && "line-clamp-[10]")}>{text}</p>
      {long && <button onClick={() => setOpen(!open)} className="mt-1 text-[12px] font-medium text-primary">{open ? "Less" : "More"}</button>}
    </div>
  )
}

const CATEGORY: Record<FindingCategory, string> = {
  conversion: "Sign-up", content: "Copy", conflict: "Conflict with sources", trust: "Trust", seo: "Search", geo: "AI answers", screens: "Screens", speed: "Speed", accessibility: "Accessibility",
}

function StatusIcon({ status }: { status: AuditCheck["status"] }) {
  if (status === "pass") return <CheckCircle2Icon className="size-4 shrink-0 text-success" />
  if (status === "warn") return <AlertTriangleIcon className="size-4 shrink-0 text-warning" />
  return <XCircleIcon className="size-4 shrink-0 text-destructive" />
}

/** One card per check group: the score, then only what failed; the full list opens. */
function CheckCards({ audit }: { audit: WebsiteAudit }) {
  const groups = checkGroups(audit)
  return (
    <div className="grid gap-3 @2xl:grid-cols-2 @5xl:grid-cols-3" data-testid="page-checks">
      {groups.map((g) => {
        const open = g.checks.filter((c) => c.status !== "pass")
        const all = g.passed === g.checks.length
        return (
          <div key={g.id} className="flex flex-col gap-2 rounded-xl border bg-card p-3">
            <div className="flex items-baseline gap-2">
              <span className="text-[13.5px] font-semibold">{g.label}</span>
              <span className={cn("ml-auto rounded-full px-2 py-0.5 text-[12px] font-semibold tabular-nums", all ? "bg-success-soft text-success" : g.passed / g.checks.length >= 0.5 ? "bg-warning-soft text-warning" : "bg-danger-soft text-destructive")}>{g.passed}/{g.checks.length}</span>
            </div>
            <span className="-mt-1.5 text-[11.5px] text-faint">{g.hint}</span>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className={cn("h-full rounded-full", all ? "bg-success" : "bg-warning")} style={{ width: `${(g.passed / g.checks.length) * 100}%` }} /></div>
            <ul className="flex flex-col gap-1">
              {(open.length ? open : g.checks).slice(0, 3).map((c) => (
                <li key={c.label} className="flex items-start gap-2 text-[12.5px]" title={c.detail}>
                  <StatusIcon status={c.status} />
                  <span className="min-w-0 flex-1"><span className="block truncate">{c.label}</span><span className="block truncate text-[11.5px] text-faint">{c.detail}</span></span>
                </li>
              ))}
            </ul>
            {g.checks.length > 3 && (
              <details className="group text-[12.5px]">
                <summary className="cursor-pointer list-none text-[12px] font-medium text-primary [&::-webkit-details-marker]:hidden"><span className="group-open:hidden">All {g.checks.length} checks</span><span className="hidden group-open:inline">Hide</span></summary>
                <ul className="mt-1 flex flex-col gap-1">
                  {g.checks.map((c) => (
                    <li key={c.label} className="flex items-start gap-2"><StatusIcon status={c.status} /><span className="min-w-0 flex-1">{c.label}<span className="block text-[11.5px] text-faint">{c.detail}</span></span></li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )
      })}
    </div>
  )
}

const RESULT: Record<CtaTest["result"], { label: string; cls: string }> = {
  scrolls: { label: "Scrolls", cls: "text-success" },
  navigates: { label: "Opens a page", cls: "text-success" },
  "new-tab": { label: "New tab", cls: "text-success" },
  "opens-dialog": { label: "Opens a panel", cls: "text-success" },
  none: { label: "Does nothing", cls: "text-destructive" },
  hidden: { label: "Not on desktop", cls: "text-faint" },
  error: { label: "Could not click", cls: "text-warning" },
}

/** Every call to action, clicked in a real browser, and where it led. */
function ButtonTests({ audit }: { audit: WebsiteAudit }) {
  if (!audit.ctaTests.length) return null
  const sectionLabel = (i: number | null) => (i === null ? "Header" : `${i + 1}. ${audit.sections[i]?.heading.slice(0, 40) || (audit.sections[i]?.tag === "footer" ? "Footer" : "Section")}`)
  return (
    <section className="overflow-hidden rounded-xl border bg-card" data-testid="cta-tests">
      <header className="flex items-center gap-2 border-b px-4 py-2.5">
        <MousePointerClickIcon className="size-4 text-primary" />
        <h3 className="text-[13.5px] font-semibold">Buttons, clicked for real</h3>
        <span className="text-[12px] text-faint">What a visitor gets when they tap each one</span>
      </header>
      <ul className="divide-y">
        {audit.ctaTests.map((c, i) => (
          <li key={i} className="grid gap-1 px-4 py-2 text-[12.5px] @2xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_110px_minmax(0,2fr)] @2xl:items-center @2xl:gap-3">
            <span className="truncate font-medium" title={c.href ?? undefined}>{c.text}</span>
            <span className="truncate text-faint">{sectionLabel(c.section)}</span>
            <span className={cn("font-medium", RESULT[c.result].cls)}>{c.landsOn.startsWith("opens the email") ? "Opens email" : c.landsOn.startsWith("opens the phone") ? "Calls" : RESULT[c.result].label}</span>
            <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">{c.formInView && <ArrowDownIcon className="size-3.5 shrink-0 text-success" />}<span className="truncate" title={c.landsOn}>{c.landsOn}</span></span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Phone, tablet and desktop first screens side by side. */
function Screens({ audit, onOpen }: { audit: WebsiteAudit; onOpen: (src: string) => void }) {
  if (!audit.screens.length) return null
  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-card p-4" data-testid="audit-screens">
      <header className="flex items-center gap-2"><SmartphoneIcon className="size-4 text-primary" /><h3 className="text-[13.5px] font-semibold">First screen on each device</h3></header>
      <div className="flex flex-wrap items-end gap-4">
        {audit.screens.map((s) => {
          const issues = [s.overflow && "scrolls sideways", !s.ctaAboveFold && "sign-up button not on the first screen", s.smallTargets > 0 && `${s.smallTargets} small tap targets`, s.smallText > 0 && `${s.smallText} tiny text blocks`].filter(Boolean) as string[]
          return (
            <figure key={s.width} className="flex flex-col gap-1.5" style={{ width: s.width < 500 ? 120 : s.width < 1000 ? 190 : 300 }}>
              {s.shot ? (
                <button onClick={() => onOpen(s.shot!)} className="overflow-hidden rounded-md border hover:border-border-strong">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={s.shot} alt={`${s.label} first screen`} loading="lazy" className="w-full" />
                </button>
              ) : <div className="flex aspect-[9/16] items-center justify-center rounded-md border bg-muted/40 text-[11px] text-faint">No screenshot</div>}
              <figcaption className="text-[12px]">
                <span className="font-medium">{s.label}</span> <span className="text-faint">{s.width} px</span>
                <span className={cn("block text-[11.5px]", issues.length ? "text-warning" : "text-success")}>{issues.length ? issues.join(" · ") : "Fits, sign-up button visible"}</span>
              </figcaption>
            </figure>
          )
        })}
      </div>
    </section>
  )
}

/** One finding: severity, category, the problem, the fix, and what it rests on. */
/** A conflict at a glance: what the page says next to what the source says. */
function ConflictCompare({ audit, f }: { audit: WebsiteAudit; f: AuditFinding }) {
  const q = conflictQuotes(f.evidence)
  if (!q.page && !q.source) return null
  const src = q.sourceName.startsWith("S") ? sourceName(audit, q.sourceName) : { label: f.sources?.find((x) => x !== "Live page") ?? "The source", ref: "" }
  return (
    <div className="grid gap-2 @4xl:col-span-2 @2xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] @2xl:items-stretch" data-testid="conflict-compare">
      <div className="flex flex-col gap-1 rounded-lg border border-destructive/25 bg-danger-soft/40 px-3 py-2">
        <span className="text-[11px] font-semibold tracking-wide text-destructive uppercase">The page says</span>
        <p className="text-[13.5px] leading-snug">“{q.page || "—"}”</p>
      </div>
      <span className="self-center justify-self-center rounded-full border bg-card px-2 py-0.5 text-[11px] font-semibold text-faint">vs</span>
      <div className="flex flex-col gap-1 rounded-lg border border-success/30 bg-success-soft/40 px-3 py-2">
        <span className="text-[11px] font-semibold tracking-wide text-success uppercase" title={src.ref}>{src.label} says</span>
        {q.source ? <p className="text-[13.5px] leading-snug">“{q.source}”</p> : <p className="text-[13.5px] leading-snug text-muted-foreground italic">Nothing. No source backs this claim.</p>}
      </div>
    </div>
  )
}

function Finding({ audit, f, campaignId, onIgnore, extra, done }: { audit: WebsiteAudit; f: AuditFinding; campaignId?: string | null; onIgnore?: () => void; extra?: React.ReactNode; done?: boolean }) {
  const compare = f.category === "conflict" && !!(conflictQuotes(f.evidence).page || conflictQuotes(f.evidence).source)
  return (
    <div className={cn("grid gap-2 rounded-lg border bg-card p-3 transition-opacity @4xl:grid-cols-2 @4xl:gap-4", f.category === "conflict" && "border-warning/50", done && "border-success/40 bg-success-soft/20 opacity-75 hover:opacity-100")}>
      {compare && (
        <div className="flex flex-wrap items-center gap-1.5 @4xl:col-span-2">
          <span className={cn("w-fit rounded-full px-2 py-0.5 text-[11px] font-medium", SEVERITY[f.severity].cls)}>{SEVERITY[f.severity].label}</span>
          <span className="rounded-full border border-warning/50 px-2 py-0.5 text-[11px] text-warning">The page disagrees with a source</span>
          <span className="ml-auto" />{extra}{onIgnore && <button onClick={onIgnore} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] text-faint hover:bg-accent hover:text-foreground" data-testid="ignore-finding"><EyeOffIcon className="size-3.5" />Ignore</button>}
        </div>
      )}
      {compare && <ConflictCompare audit={audit} f={f} />}
      <div className="flex min-w-0 flex-col gap-1.5">
        {compare && <span className="text-[11px] font-medium text-muted-foreground">Why it matters</span>}
        <div className={cn("flex flex-wrap items-center gap-1.5", compare && "hidden")}>
          <span className={cn("w-fit rounded-full px-2 py-0.5 text-[11px] font-medium", SEVERITY[f.severity].cls)}>{SEVERITY[f.severity].label}</span>
          {f.category && <span className={cn("rounded-full border px-2 py-0.5 text-[11px]", f.category === "conflict" ? "border-warning/50 text-warning" : "text-muted-foreground")}>{CATEGORY[f.category]}</span>}
          <span className="ml-auto" />{extra}{onIgnore && <button onClick={onIgnore} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] text-faint hover:bg-accent hover:text-foreground" title="Not worth caring about: hide it, and Inky will not raise it again" data-testid="ignore-finding"><EyeOffIcon className="size-3.5" />Ignore</button>}
        </div>
        <div className="flex items-start gap-1"><div className="min-w-0 flex-1"><Clamp text={f.issue} /></div><CopyButton text={f.issue} label="Copy the problem" /></div>
        {f.evidence && !compare && <p className="line-clamp-6 rounded-md bg-muted/50 px-2 py-1 text-[12px] text-muted-foreground" title={f.evidence}>{f.evidence}</p>}
        {f.sources && f.sources.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 text-[11.5px]">
            <BookOpenIcon className="size-3 text-faint" />
            {f.sources.map((id) => { const n = sourceName(audit, id); return <span key={id} className="rounded bg-primary-soft px-1.5 py-0.5 text-primary" title={n.ref}>{n.label}</span> })}
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-1 border-t pt-2 @4xl:border-t-0 @4xl:border-l @4xl:pt-0 @4xl:pl-4">
        <span className={cn("text-[11px] font-medium text-success", !compare && "@4xl:hidden")}>Proposed fix</span>
        <div className="flex items-start gap-1"><div className="min-w-0 flex-1"><Clamp text={f.proposal} strong /></div><CopyButton text={f.proposal} label="Copy the proposed fix" /></div>
      </div>
      {f.category === "conflict" && campaignId && <SettleConflict audit={audit} f={f} campaignId={campaignId} />}
    </div>
  )
}

/** The owner says which version is right; it is saved as a confirmed fact in the company brain. */
function SettleConflict({ audit, f, campaignId }: { audit: WebsiteAudit; f: AuditFinding; campaignId: string }) {
  const items = useBrainItems()
  const title = confirmTitle(f)
  const saved = items?.find((i) => i.title === title && i.status === "active")
  const q = conflictQuotes(f.evidence)
  const [open, setOpen] = React.useState(false)
  const [text, setText] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const source = q.sourceName.startsWith("S") ? sourceName(audit, q.sourceName).label : "the source"
  const save = () => {
    if (!text.trim() || busy) return
    setBusy(true)
    setError(null)
    void confirmFact(campaignId, title, `${text.trim()}\n\nContext (website review): ${f.issue}`).then((r) => {
      setBusy(false)
      if (!r.ok) setError(r.error ?? "Not saved.")
      else setOpen(false)
    })
  }
  if (saved)
    return (
      <div className="flex items-start gap-2 rounded-md bg-success-soft px-2.5 py-1.5 text-[12px] text-success @4xl:col-span-2">
        <BrainIcon className="mt-0.5 size-3.5 shrink-0" />
        <span className="min-w-0"><b>Saved to the company brain:</b> <span className="line-clamp-1 text-foreground/80">{saved.body.replace(/^Confirmed by the owner:\s*/, "").split("\n")[0]}</span></span>
      </div>
    )
  return (
    <div className="flex flex-col gap-2 rounded-md border border-dashed px-2.5 py-2 @4xl:col-span-2" data-testid="settle-conflict">
      {!open ? (
        <button onClick={() => setOpen(true)} className="inline-flex w-fit items-center gap-1.5 text-[12.5px] font-medium text-primary"><BrainIcon className="size-3.5" />Which one is right? Your answer is saved in the company brain</button>
      ) : (
        <>
          <span className="text-[12px] text-muted-foreground">Pick a version or write the right one. Every agent and the next review will use it.</span>
          <div className="flex flex-wrap gap-1.5">
            {q.page && <button onClick={() => setText(q.page)} className={cn("max-w-full truncate rounded-full border px-2.5 py-1 text-[12px]", text === q.page && "border-primary bg-primary-soft text-primary")} title={q.page}>The page is right</button>}
            {q.source && <button onClick={() => setText(q.source)} className={cn("max-w-full truncate rounded-full border px-2.5 py-1 text-[12px]", text === q.source && "border-primary bg-primary-soft text-primary")} title={q.source}>{source} is right</button>}
          </div>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder="The correct fact, e.g. Book 1 was a Wall Street Journal and USA Today bestseller; do not claim Amazon." className="w-full resize-y rounded-md border bg-background px-2.5 py-1.5 text-[12.5px] outline-none focus:border-primary" />
          <div className="flex items-center gap-2">
            <button onClick={save} disabled={!text.trim() || busy} className="inline-flex items-center gap-1.5 rounded-md bg-primary px-2.5 py-1 text-[12.5px] font-medium text-white disabled:opacity-50">{busy ? <Loader2Icon className="size-3.5 animate-spin" /> : <BrainIcon className="size-3.5" />}Save as the right fact</button>
            <button onClick={() => setOpen(false)} className="rounded-md px-2 py-1 text-[12.5px] text-muted-foreground hover:bg-accent">Cancel</button>
            {error && <span className="text-[12px] text-destructive">{error}</span>}
          </div>
        </>
      )}
    </div>
  )
}

/** Runs the review again; shows Working while Inky is on it. */
function AnalyzeAgain({ campaignId }: { campaignId: string }) {
  const task = useAuditTask(campaignId)
  const state = task?.state ?? null
  const { setOpenTask } = useStore()
  const [queued, setQueued] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  // Queued shows at once; the task row takes over within seconds. A step that has not
  // started yet (submitted, waiting on the steps before it) is not "reviewing".
  const running = state === "working" || queued
  const run = () => {
    setError(null)
    setQueued(true)
    void rerunWebsiteAudit(campaignId).then((r) => {
      if (!r.ok) setError(r.error ?? "Could not start.")
      window.setTimeout(() => setQueued(false), r.ok ? 15_000 : 0)
    })
  }
  return (
    <span className="inline-flex items-center gap-2">
      {error && <span className="text-[12px] text-destructive">{error}</span>}
      {task && (running || state === "failed") && (
        <button onClick={() => setOpenTask(task.code)} className="text-[12.5px] font-medium text-primary hover:underline" data-testid="audit-log">{state === "failed" ? `${task.code} failed · see log` : `${task.code} · view log`}</button>
      )}
      <button onClick={run} disabled={running} className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-2.5 py-1 text-[12.5px] font-medium hover:border-border-strong disabled:opacity-70" data-testid="audit-rerun">
        {running ? <Loader2Icon className="size-3.5 animate-spin" /> : <RefreshCwIcon className="size-3.5" />}
        {running ? "Inky is reviewing…" : "Analyze again"}
      </button>
    </span>
  )
}

type Filter = "all" | "todo" | "high" | "medium" | "low" | "conflict"

/** Where a finding sits, in words: "Whole page" or "3. The plan". */
function sectionLabel(audit: WebsiteAudit, i: number): string {
  const s = audit.sections.find((x) => x.index === i)
  if (!s) return "Whole page"
  return `${s.index + 1}. ${s.heading.slice(0, 48) || (s.tag === "footer" ? "Footer" : `Section ${s.index + 1}`)}`
}

type Marks = { isReviewed: (f: AuditFinding) => boolean; toggle: (f: AuditFinding) => unknown }

const DOT = { high: "bg-destructive", medium: "bg-warning", low: "bg-border-strong" } as const

/**
 * The table of contents, pinned to the right edge while the list scrolls: one
 * tick per issue (green when reviewed, the open one longer). Hover it to see
 * every issue by section with its mark; click one to jump to it.
 */
function IssueContents({ items, audit, active, marks, onJump }: { items: AuditFinding[]; audit: WebsiteAudit; active: number; marks: Marks; onJump: (i: number) => void }) {
  const done = items.filter((f) => marks.isReviewed(f)).length
  return (
    <nav className="group/toc sticky top-16 hidden self-start @3xl:block" aria-label="Issues" data-testid="issue-contents">
      <div className="flex w-7 flex-col items-end gap-[5px] py-2">
        <span className="mb-1 text-[10px] font-semibold text-faint">{done}/{items.length}</span>
        {items.map((f, i) => (
          <span key={i} className={cn("h-[3px] rounded-full transition-all", i === active ? "w-6" : "w-3.5", marks.isReviewed(f) ? "bg-success" : i === active ? "bg-foreground" : DOT[f.severity])} />
        ))}
      </div>
      <div className="invisible absolute top-0 right-0 z-30 w-80 translate-x-2 rounded-xl border bg-popover p-2 opacity-0 shadow-xl transition group-hover/toc:visible group-hover/toc:translate-x-0 group-hover/toc:opacity-100 group-focus-within/toc:visible group-focus-within/toc:opacity-100">
        <div className="mb-1 flex items-center justify-between px-2 pt-1 text-[11.5px] text-muted-foreground"><span className="font-semibold">Issues</span><span>{done} of {items.length} reviewed</span></div>
        <ol className="max-h-[70vh] overflow-y-auto">
          {items.map((f, i) => (
            <React.Fragment key={i}>
              {(i === 0 || items[i - 1]!.section !== f.section) && <li className="px-2 pt-2 pb-0.5 text-[10.5px] font-semibold tracking-wide text-faint uppercase">{sectionLabel(audit, f.section)}</li>}
              <li>
                <button onClick={() => onJump(i)} className={cn("flex w-full items-start gap-2 rounded-md px-2 py-1 text-left text-[12px] hover:bg-accent", i === active && "bg-accent")}>
                  {marks.isReviewed(f) ? <CheckCircle2Icon className="mt-0.5 size-3.5 shrink-0 text-success" /> : <span className={cn("mt-1 size-2 shrink-0 rounded-full", DOT[f.severity])} />}
                  <span className={cn("line-clamp-2", marks.isReviewed(f) && "text-muted-foreground line-through decoration-faint")}>{f.issue}</span>
                </button>
              </li>
            </React.Fragment>
          ))}
        </ol>
      </div>
    </nav>
  )
}

/**
 * Every issue on one page, grouped by page section with its screenshot, plus a
 * table of contents pinned on the right and a reviewed / to review mark per
 * issue, so the owner can read top to bottom and still see what is left.
 */
function IssueList({ audit, findings, campaignId, workspaceId, onIgnore, onOpenShot, hasReview, children }: { audit: WebsiteAudit; findings: AuditFinding[]; campaignId?: string | null; workspaceId?: string | null; onIgnore?: (f: AuditFinding) => void; onOpenShot: (src: string) => void; hasReview: boolean; children?: React.ReactNode }) {
  const marks = useReviewedFindings(workspaceId ?? null, campaignId ?? null)
  const [filter, setFilter] = React.useState<Filter>("all")
  const [active, setActive] = React.useState(0)
  const view = { ...audit, findings }
  const groups = [
    { key: "page", label: "Whole page", section: null as (typeof audit.sections)[number] | null, findings: pageWideFindings(view) },
    ...findingsBySection(view).map((g) => ({ key: String(g.section.index), label: sectionLabel(audit, g.section.index), section: g.section, findings: g.findings })),
  ]
  const keep = (f: AuditFinding) => filter === "all" || (filter === "todo" ? !marks.isReviewed(f) : filter === "conflict" ? f.category === "conflict" : f.severity === filter)
  const shownGroups = groups.map((g) => ({ ...g, findings: g.findings.filter(keep) })).filter((g) => g.findings.length > 0)
  const ordered = shownGroups.flatMap((g) => g.findings)
  const indexOf = new Map(ordered.map((f, i) => [f, i]))
  const total = findings.length
  const done = findings.filter((f) => marks.isReviewed(f)).length
  const counts: Record<Filter, number> = {
    all: total,
    todo: total - done,
    high: findings.filter((f) => f.severity === "high").length,
    medium: findings.filter((f) => f.severity === "medium").length,
    low: findings.filter((f) => f.severity === "low").length,
    conflict: findings.filter((f) => f.category === "conflict").length,
  }
  const jump = (i: number) => document.getElementById(`issue-${i}`)?.scrollIntoView({ behavior: "smooth", block: "start" })
  const nextTodo = () => {
    const i = ordered.findIndex((f, n) => n > active && !marks.isReviewed(f))
    const j = i >= 0 ? i : ordered.findIndex((f) => !marks.isReviewed(f))
    if (j >= 0) jump(j)
  }
  const count = ordered.length
  const focused = ordered[active]
  useViewFocus(focused ? { kind: "website issue", id: `${active + 1}`, title: focused.issue, detail: `${focused.severity}${focused.category ? `, ${focused.category}` : ""}, ${sectionLabel(audit, focused.section)}. Proposed fix: ${focused.proposal}` } : null)
  React.useEffect(() => {
    const seen = new Map<number, number>()
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const i = Number((e.target as HTMLElement).dataset.issue)
        if (e.isIntersecting) seen.set(i, e.boundingClientRect.top)
        else seen.delete(i)
      }
      if (seen.size > 0) setActive(Math.min(...seen.keys()))
    }, { rootMargin: "-120px 0px -45% 0px" })
    document.querySelectorAll<HTMLElement>("[data-issue]").forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [count, filter])
  if (!hasReview) return <p className="rounded-xl border bg-card p-6 text-center text-[13px] text-muted-foreground">Inky has not written the review yet; the checks, buttons and screens are ready in the other tabs.</p>
  return (
    <div className="flex flex-col gap-3" data-testid="issue-list">
      <div className="sticky top-0 z-20 -mx-1 flex flex-wrap items-center gap-2 border-b bg-background/95 px-1 py-2 backdrop-blur">
        <div className="flex flex-wrap gap-1">
          {(["all", "todo", "high", "medium", "low", "conflict"] as const).filter((k) => k === "all" || k === "todo" || counts[k] > 0).map((k) => (
            <button key={k} onClick={() => setFilter(k)} className={cn("rounded-full border px-2.5 py-0.5 text-[12px]", filter === k ? "border-foreground bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}>
              {k === "all" ? "All" : k === "todo" ? "To review" : k === "conflict" ? "Conflicts" : SEVERITY[k].label} {counts[k]}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <div className="flex items-center gap-1.5 text-[12px] text-muted-foreground" data-testid="review-progress">
            <span className="h-1.5 w-20 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-success transition-all" style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></span>
            <span><b className="text-foreground">{done}</b>/{total} reviewed</span>
          </div>
          {done < total && <button onClick={nextTodo} className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[12px] font-medium hover:bg-accent" data-testid="next-to-review"><ArrowDownIcon className="size-3.5" />Next to review</button>}
        </div>
      </div>

      <div className="grid gap-3 @3xl:grid-cols-[minmax(0,1fr)_28px]">
        <ol className="flex min-w-0 flex-col gap-3" data-testid="audit-rows">
          {shownGroups.map((g) => (
            <li key={g.key} className="grid gap-3 rounded-xl border bg-card p-3 @4xl:grid-cols-[minmax(0,240px)_minmax(0,1fr)] @4xl:gap-4 @4xl:p-4">
              <div className="flex min-w-0 flex-col gap-2 @4xl:sticky @4xl:top-14 @4xl:self-start">
                <span className="flex items-center gap-1.5 text-[12.5px] font-semibold">{!g.section && <PanelTopIcon className="size-3.5" />}{g.label}</span>
                {g.section ? <Shot src={g.section.screenshot} alt={g.label} onOpen={onOpenShot} /> : <span className="text-[11.5px] text-faint">Search, AI answers, speed and claims that run through the page</span>}
                <span className="text-[11.5px] text-faint">{g.findings.filter((f) => marks.isReviewed(f)).length}/{g.findings.length} reviewed</span>
              </div>
              <div className="flex min-w-0 flex-col gap-3">
                {g.findings.map((f) => {
                  const i = indexOf.get(f)!
                  const isDone = marks.isReviewed(f)
                  return (
                    <div key={i} id={`issue-${i}`} data-issue={i} className="scroll-mt-16">
                      <Finding
                        audit={audit}
                        f={f}
                        campaignId={campaignId}
                        done={isDone}
                        onIgnore={onIgnore ? () => onIgnore(f) : undefined}
                        extra={
                          <button onClick={() => void marks.toggle(f)} className={cn("inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11.5px] font-medium", isDone ? "border-success/40 bg-success-soft text-success" : "text-muted-foreground hover:border-border-strong hover:text-foreground")} data-testid="mark-reviewed" aria-pressed={isDone}>
                            {isDone ? <CheckCircle2Icon className="size-3.5" /> : <CircleIcon className="size-3.5" />}{isDone ? "Reviewed" : "Mark reviewed"}
                          </button>
                        }
                      />
                    </div>
                  )
                })}
              </div>
            </li>
          ))}
          {ordered.length === 0 && <li className="rounded-xl border bg-card p-6 text-center text-[13px] text-muted-foreground">{filter === "todo" ? "All reviewed. Nice." : "Nothing here."}</li>}
        </ol>
        {ordered.length > 0 && <IssueContents items={ordered} audit={audit} active={active} marks={marks} onJump={jump} />}
      </div>
      {children}
    </div>
  )
}

export function WebsiteAuditView({ audit, campaignId, workspaceId }: { audit: WebsiteAudit; campaignId?: string | null; workspaceId?: string | null }) {
  const [open, setOpen] = React.useState<string | null>(null)
  const ignored = useIgnoredFindings(workspaceId ?? null, campaignId ?? null)
  // Ignored findings leave the table and the counts; they wait in their own list.
  const active = { ...audit, findings: audit.findings.filter((f) => !ignored.isIgnored(f)) }
  const hidden = audit.findings.filter((f) => ignored.isIgnored(f))
  const [tab, setTab] = React.useState<"issues" | "checks" | "clicks" | "sources">("issues")
  const conflicts = active.findings.filter((f) => f.category === "conflict").length
  const count = (s: AuditSeverity) => active.findings.filter((f) => f.severity === s).length
  const reviewed = audit.findings.length > 0
  return (
    <div className="flex flex-col gap-4" data-testid="website-audit">
      <section className="flex flex-col gap-3 rounded-xl border bg-card p-4">
        <header className="flex flex-wrap items-center gap-2">
          <GlobeIcon className="size-4 text-primary" />
          <h3 className="text-[14px] font-semibold">Website review</h3>
          <a href={audit.url} target="_blank" rel="noreferrer" className="inline-flex min-w-0 items-center gap-1 truncate text-[12.5px] text-primary">{audit.url.replace(/^https?:\/\//, "")}<ExternalLinkIcon className="size-3" /></a>
          <span className="ml-auto text-[12px] text-faint">{audit.takenAt ? formatDateTime(audit.takenAt) : ""}</span>
          {campaignId && <AnalyzeAgain campaignId={campaignId} />}
        </header>
        <p className="rounded-lg bg-muted/50 px-3 py-2 text-[12.5px] text-muted-foreground">Proposals only: nothing on the site was changed. You decide what to apply.</p>
        {audit.summary && (
          <details className="group">
            <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
              <span className="line-clamp-2 text-[14px] group-open:line-clamp-none">{audit.summary}</span>
              <span className="text-[12.5px] font-medium text-primary group-open:hidden">Read the whole summary</span>
            </summary>
          </details>
        )}
        <div className="flex flex-wrap gap-2 text-[12.5px]">
          {(["high", "medium", "low"] as const).map((s) => (
            <span key={s} className={cn("rounded-full px-2.5 py-1 font-medium", SEVERITY[s].cls)}>{count(s)} {SEVERITY[s].label.toLowerCase()}</span>
          ))}
          {conflicts > 0 && <span className="rounded-full border border-warning/50 px-2.5 py-1 font-medium text-warning">{conflicts} conflict{conflicts > 1 ? "s" : ""} with sources</span>}
          {!reviewed && <span className="text-muted-foreground">Inky has not written the review yet; the screenshots and checks are ready.</span>}
        </div>
      </section>

      <div role="tablist" className="flex gap-1 overflow-x-auto border-b" data-testid="audit-tabs">
        {([
          ["issues", `Issues ${active.findings.length}`],
          ["checks", `Checks ${checkGroups(audit).reduce((n, g) => n + g.passed, 0)}/${checkGroups(audit).reduce((n, g) => n + g.checks.length, 0)}`],
          ["clicks", "Buttons & screens"],
          ["sources", `Sources ${audit.sources.length + 1}`],
        ] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={cn("-mb-px shrink-0 border-b-2 px-3 pb-2 text-[13px]", tab === id ? "border-foreground font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>{label}</button>
        ))}
      </div>

      {tab === "issues" && (
        <IssueList audit={audit} findings={active.findings} campaignId={campaignId} workspaceId={workspaceId} onIgnore={campaignId ? (f) => void ignored.ignore(f) : undefined} onOpenShot={setOpen} hasReview={reviewed}>
          {hidden.length > 0 && (
        <details className="group rounded-xl border bg-card" data-testid="ignored-findings">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-2.5 text-[13px] [&::-webkit-details-marker]:hidden">
            <EyeOffIcon className="size-4 text-faint" /><span className="font-semibold">Ignored</span><span className="text-faint">{hidden.length} finding{hidden.length > 1 ? "s" : ""} you marked as not worth caring about</span>
            <span className="ml-auto text-[12px] font-medium text-primary group-open:hidden">Show</span>
          </summary>
          <ul className="divide-y border-t">
            {hidden.map((f, i) => (
              <li key={i} className="flex items-center gap-2 px-4 py-2 text-[12.5px]">
                <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium", SEVERITY[f.severity].cls)}>{SEVERITY[f.severity].label}</span>
                <span className="min-w-0 flex-1 truncate text-muted-foreground" title={f.issue}>{f.issue}</span>
                <button onClick={() => void ignored.restore(f)} className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] font-medium text-primary hover:bg-accent"><Undo2Icon className="size-3.5" />Restore</button>
              </li>
            ))}
          </ul>
        </details>
      )}

        </IssueList>
      )}
      {tab === "checks" && <CheckCards audit={audit} />}
      {tab === "clicks" && (
        <div className="flex flex-col gap-4">
          <ButtonTests audit={audit} />
          <Screens audit={audit} onOpen={setOpen} />
        </div>
      )}
      {tab === "sources" && (
        <>
      {audit.sources.length > 0 && (
        <section className="flex flex-col gap-2 rounded-xl border bg-card p-4" data-testid="audit-sources">
          <header className="flex items-center gap-2"><BookOpenIcon className="size-4 text-primary" /><h3 className="text-[13.5px] font-semibold">Checked against</h3><span className="text-[12px] text-faint">The claims on the page were compared with these, plus the task brief</span></header>
          <ul className="grid gap-2 @2xl:grid-cols-2">
            <li className="flex items-start gap-2 rounded-lg border px-3 py-2 text-[12.5px]"><span className="rounded bg-muted px-1.5 font-mono text-[11px]">Live</span><span className="min-w-0"><span className="block font-medium">Live page</span><span className="block truncate text-[11.5px] text-faint">{audit.url}</span></span></li>
            {audit.sources.map((src) => (
              <li key={src.id} className="flex items-start gap-2 rounded-lg border px-3 py-2 text-[12.5px]" title={src.excerpt}>
                <span className="rounded bg-primary-soft px-1.5 font-mono text-[11px] text-primary">{src.id}</span>
                <span className="min-w-0"><span className="block font-medium">{src.label}</span><span className="block truncate text-[11.5px] text-faint">{src.ref}</span><span className="line-clamp-1 text-[11.5px] text-muted-foreground">{src.excerpt}</span></span>
              </li>
            ))}
          </ul>
        </section>
      )}

        </>
      )}

      <Dialog open={open !== null} onOpenChange={(v) => !v && setOpen(null)}>
        <DialogContent className="max-h-[90vh] max-w-5xl overflow-auto p-2">
          <DialogTitle className="sr-only">Screenshot</DialogTitle>
          <DialogDescription className="sr-only">Full screenshot of the section</DialogDescription>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {open && <img src={open} alt="Screenshot" className="w-full" />}
        </DialogContent>
      </Dialog>
    </div>
  )
}
