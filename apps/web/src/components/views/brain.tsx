"use client"

import { LoadingState } from "../ui/loading-state"
import * as React from "react"
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  BrainIcon,
  MessageSquareIcon,
  CheckIcon,
  ChevronDownIcon,
  CircleDotIcon,
  GraduationCapIcon,
  HistoryIcon,
  Loader2Icon,
  LockIcon,
  SearchIcon,
  SendIcon,
} from "lucide-react"
import {
  KIND_LABEL,
  isBrandMemory,
  LEARNING,
  canApproveDraft,
  decideChange,
  sendChat,
  startChat,
  useBrainMessages,
  isBusy,
  loadRevisions,
  matchesQuery,
  previewRetrieval,
  requestChange,
  useBrainChanges,
  useBrainItems,
  type BrainChange,
  type ChangePlan,
  type BrainHit,
  type BrainItem,
  type BrainKind,
  type BrainRevision,
} from "@/lib/data/brain"
import { Composer } from "@/components/composer"
import { BrandMemory } from "./brand-memory"
import { cn } from "@/lib/utils"
import { IS_MOCK } from "@/lib/data/client"
import { formatDateTime } from "@/lib/time"

// Company brain: what the crew knows about the company, read-only. Every
// change goes through Ollie (Brand Keeper): he finds every related item,
// writes a plan, code checks it (nothing left behind, no duplicates, known
// items only), and a person approves it. Lessons from the owner's corrections
// apply once Ollie has merged them with the ones already there.

type Tab = "knowledge" | "lessons" | "changes"

const AGENTS = ["chief", "ollie", "inky", "bea", "zip", "coco", "closer", "scout"] as const
const FACT_KINDS: BrainKind[] = ["fact", "policy", "faq", "product", "brand"]

const STATUS_LABEL: Record<BrainChange["status"], { label: string; c: string }> = {
  chatting: { label: "Chatting with Ollie", c: "bg-primary/10 text-primary" },
  pending: { label: "Waiting for Ollie", c: "bg-accent text-muted-foreground" },
  planning: { label: "Ollie is planning", c: "bg-primary/10 text-primary" },
  proposed: { label: "Needs your review", c: "bg-warning/10 text-warning" },
  approved: { label: "Approved · applying", c: "bg-primary/10 text-primary" },
  applying: { label: "Applying", c: "bg-primary/10 text-primary" },
  applied: { label: "Applied", c: "bg-success/10 text-success" },
  rejected: { label: "Rejected", c: "bg-accent text-muted-foreground" },
  failed: { label: "Failed", c: "bg-destructive/10 text-destructive" },
}

const field = "w-full rounded-lg border bg-background px-3 py-2 text-[13.5px] outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"

export function BrainView() {
  const items = useBrainItems()
  const changes = useBrainChanges()
  const [tab, setTab] = React.useState<Tab>("knowledge")
  // An open chat: a new one (maybe about one item) or an existing change.
  const [chat, setChat] = React.useState<{ changeId?: string; itemId?: string; title?: string } | null>(null)
  const setAsking = (target: { itemId?: string; title?: string }) => setChat(target)

  const active = (items ?? []).filter((i) => i.status === "active")
  const facts = active.filter((i) => !LEARNING.includes(i.kind))
  const lessons = active.filter((i) => LEARNING.includes(i.kind))
  // Plans waiting for you: proposed ones and chat drafts Ollie says are ready.
  const toReview = (changes ?? []).filter((c) => canApproveDraft(c)).length
  const working = (changes ?? []).filter((c) => isBusy(c.status)).length

  if (chat) {
    return (
      <ChatPanel
        key={chat.changeId ?? "new"}
        target={chat}
        changes={changes ?? []}
        items={items ?? []}
        onStarted={(changeId) => setChat({ ...chat, changeId })}
        onClose={() => {
          setChat(null)
          setTab("changes")
        }}
      />
    )
  }

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: "knowledge", label: "Knowledge", count: facts.length },
    { id: "lessons", label: "Lessons", count: lessons.length },
    { id: "changes", label: "Changes", count: toReview },
  ]

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[920px] px-4 py-6 md:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 text-xl font-semibold"><BrainIcon className="size-5 text-primary" />Company brain</h1>
            <p className="mt-0.5 max-w-[620px] text-[13.5px] text-muted-foreground">
              What the crew and Coco know about your company. Read-only: every change goes through Ollie, who updates every related item and checks nothing is left behind before you approve.
            </p>
          </div>
          <button onClick={() => setAsking({})} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-[13px] font-medium text-primary-foreground">
            <MessageSquareIcon className="size-4" /> Chat with Ollie
          </button>
        </div>

        {toReview > 0 && tab !== "changes" && (
          <button onClick={() => setTab("changes")} className="mt-4 flex w-full items-center gap-2 rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-left text-[13px] text-warning">
            <AlertTriangleIcon className="size-4 shrink-0" />
            Ollie has {toReview} change {toReview === 1 ? "plan" : "plans"} for you to review.
          </button>
        )}
        {working > 0 && (
          <p className="mt-3 flex items-center gap-2 text-[12.5px] text-muted-foreground"><Loader2Icon className="size-3.5 animate-spin" />Ollie is working on {working} {working === 1 ? "request" : "requests"}…</p>
        )}

        <div role="tablist" aria-label="Company brain" className="mt-5 flex gap-1 border-b">
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn("-mb-px border-b-2 px-3 py-2 text-[13px]", tab === t.id ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
            >
              {t.label} <span className={cn("ml-0.5 rounded-full px-1.5 text-[11px]", t.id === "changes" && t.count > 0 ? "bg-warning/15 text-warning" : "text-faint")}>{t.count}</span>
            </button>
          ))}
        </div>

        {items === null || changes === null ? (
          <LoadingState label="Loading knowledge" />
        ) : tab === "knowledge" ? (
          <KnowledgeTab items={facts} onAsk={setAsking} />
        ) : tab === "lessons" ? (
          <LessonsTab items={lessons} onAsk={setAsking} />
        ) : (
          <ChangesTab changes={changes} items={items} onOpen={(changeId) => setChat({ changeId })} />
        )}
      </div>
    </div>
  )
}

// --- knowledge -------------------------------------------------------------------------------

function KnowledgeTab({ items, onAsk }: { items: BrainItem[]; onAsk: (t: { itemId: string; title: string }) => void }) {
  const [kind, setKind] = React.useState<BrainKind | "all">("all")
  const [query, setQuery] = React.useState("")
  const memory = items.find(isBrandMemory)
  const shown = items.filter((i) => !isBrandMemory(i) && (kind === "all" || i.kind === kind) && matchesQuery(i, query))
  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1" aria-label="Filter by kind">
          {(["all", ...FACT_KINDS] as const).map((k) => (
            <button
              key={k}
              aria-pressed={kind === k}
              onClick={() => setKind(k)}
              className={cn("rounded-full border px-3 py-1 text-[12.5px]", kind === k ? "border-foreground bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}
            >
              {k === "all" ? "All" : KIND_LABEL[k]} <span className="opacity-70">{k === "all" ? items.length : items.filter((i) => i.kind === k).length}</span>
            </button>
          ))}
        </div>
        <label className="ml-auto flex min-w-[200px] flex-1 items-center gap-2 rounded-lg border bg-card px-2.5 py-1.5 sm:max-w-[260px]">
          <SearchIcon className="size-4 text-faint" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter items" aria-label="Filter items" className="min-w-0 flex-1 bg-transparent text-[13px] outline-none" />
        </label>
      </div>
      {memory && <BrandMemory item={memory} />}
      <RetrievalPreview />
      <div className="mt-3 space-y-2">
        {shown.length === 0 && (
          <div className="rounded-xl border border-dashed px-4 py-10 text-center text-[13px] text-muted-foreground">
            {query ? "Nothing matches that filter." : "Nothing here yet. Ask Ollie to add your FAQ, prices and policies."}
          </div>
        )}
        {shown.map((item) => <ItemCard key={item.id} item={item} onAsk={onAsk} />)}
      </div>
    </div>
  )
}

/** Shows exactly what an agent gets for a question: the top chunks inside its token budget. */
function RetrievalPreview() {
  const [open, setOpen] = React.useState(false)
  const [query, setQuery] = React.useState("")
  const [hits, setHits] = React.useState<BrainHit[] | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  async function run(e: React.FormEvent) {
    e.preventDefault()
    if (!query.trim()) return
    setBusy(true)
    const r = await previewRetrieval(query)
    setBusy(false)
    setHits(r.hits)
    setError(r.error ?? null)
  }
  const tokens = (hits ?? []).reduce((n, h) => n + h.tokens, 0)
  return (
    <div className="mt-3 rounded-xl border bg-card">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px]">
        <SearchIcon className="size-4 text-primary" />
        <span className="font-medium">Test what an agent retrieves</span>
        <span className="hidden text-muted-foreground sm:inline">· small indexed chunks, never whole documents</span>
        <ChevronDownIcon className={cn("ml-auto size-4 text-faint transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="border-t px-3 py-3">
          <form onSubmit={run} className="flex gap-2">
            <input value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Question" placeholder="A question a visitor or agent might ask, e.g. how much is the ebook" className={cn(field, "py-1.5")} />
            <button disabled={busy} className="shrink-0 rounded-lg border px-3 text-[13px]">{busy ? <Loader2Icon className="size-4 animate-spin" /> : "Search"}</button>
          </form>
          {error && <p className="mt-2 text-[12.5px] text-destructive">{error}</p>}
          {hits && (
            <div className="mt-3">
              <p className="text-[12px] text-muted-foreground">
                {hits.length} {hits.length === 1 ? "chunk" : "chunks"} · ~{tokens} of 1,200 tokens
              </p>
              <ol className="mt-2 space-y-1.5">
                {hits.map((h) => (
                  <li key={h.chunkId} className="rounded-lg bg-accent/50 px-3 py-2 text-[12.5px]">
                    <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-faint">
                      <span className="font-medium text-foreground">{h.heading}</span>
                      <span>{KIND_LABEL[h.kind]}</span>
                      <span className="ml-auto">~{h.tokens} tokens</span>
                    </div>
                    <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-muted-foreground">{h.content}</p>
                  </li>
                ))}
                {hits.length === 0 && <li className="text-[12.5px] text-muted-foreground">Nothing matches: the agent is told to ask instead of guessing.</li>}
              </ol>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function ItemCard({ item, onAsk }: { item: BrainItem; onAsk: (t: { itemId: string; title: string }) => void }) {
  const [open, setOpen] = React.useState(false)
  const [history, setHistory] = React.useState<BrainRevision[] | null>(null)
  const learning = LEARNING.includes(item.kind)
  async function showHistory() {
    setHistory(await loadRevisions(item.id))
  }
  return (
    <article className="rounded-xl border bg-card px-4 py-3">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-[14px] font-semibold">{item.title}</h2>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11.5px] text-faint">
            <span>v{item.version}</span>
            <span>· {item.createdBy || item.source}</span>
            {item.appliesTo.length > 0 && <span>· for {item.appliesTo.join(", ")}</span>}
            {item.useCount > 0 && <span>· used {item.useCount}×</span>}
          </div>
        </div>
        <span className={cn("rounded-full px-2 py-0.5 text-[11.5px] font-medium", learning ? "bg-primary/10 text-primary" : "bg-accent text-muted-foreground")}>{KIND_LABEL[item.kind]}</span>
      </div>
      <p className={cn("mt-2 whitespace-pre-wrap text-[13.5px] text-muted-foreground", !open && "line-clamp-3")}>{item.body}</p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <button onClick={() => setOpen(!open)} className="rounded-lg px-2 py-1 text-[12.5px] text-muted-foreground hover:text-foreground">{open ? "Show less" : "Show all"}</button>
        <button onClick={showHistory} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12.5px] text-muted-foreground hover:text-foreground"><HistoryIcon className="size-3.5" />History</button>
        {item.source === "brand" ? (
          <span className="ml-auto inline-flex items-center gap-1 text-[12px] text-faint"><LockIcon className="size-3.5" />Edit it in Brand kit</span>
        ) : (
          <button onClick={() => onAsk({ itemId: item.id, title: item.title })} className="ml-auto inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[12.5px] text-muted-foreground hover:text-foreground">
            <MessageSquareIcon className="size-3.5" /> Talk to Ollie about this
          </button>
        )}
      </div>
      {history && (
        <ol className="mt-2 space-y-1 border-t pt-2 text-[12px] text-muted-foreground">
          {history.map((r) => (
            <li key={r.version}>
              <span className="font-medium text-foreground">v{r.version}</span> · {r.createdBy || "—"} · {formatDateTime(r.createdAt)} {r.status === "archived" && "· archived"}
            </li>
          ))}
        </ol>
      )}
    </article>
  )
}

// --- lessons ---------------------------------------------------------------------------------

function LessonsTab({ items, onAsk }: { items: BrainItem[]; onAsk: (t: { itemId: string; title: string }) => void }) {
  return (
    <div className="mt-4">
      <TeachForm />
      <div className="mt-3 space-y-2">
        {items.length === 0 && (
          <div className="rounded-xl border border-dashed px-4 py-10 text-center text-[13px] text-muted-foreground">
            No lessons yet. When you send work back with a note, it becomes a lesson here.
          </div>
        )}
        {items.map((item) => <ItemCard key={item.id} item={item} onAsk={onAsk} />)}
      </div>
    </div>
  )
}

/** A correction, instruction or complaint: Ollie merges it with the lessons already there. */
function TeachForm() {
  const [kind, setKind] = React.useState<"instruction" | "complaint" | "lesson">("instruction")
  const [text, setText] = React.useState("")
  const [agents, setAgents] = React.useState<string[]>([])
  const [busy, setBusy] = React.useState(false)
  const [note, setNote] = React.useState<{ ok: boolean; text: string } | null>(null)
  async function submit() {
    setBusy(true)
    const r = await requestChange("lesson", `${kind}: ${text.trim()}${agents.length ? `\nFor: ${agents.join(", ")}` : ""}`, { lessonKind: kind, appliesTo: agents })
    setBusy(false)
    setNote(r.ok ? { ok: true, text: "Sent. Ollie merges it with similar lessons, then the crew follows it." } : { ok: false, text: r.error ?? "Could not send it." })
    if (r.ok) setText("")
  }
  return (
    <div className="rounded-xl border bg-card p-4">
      <h2 className="flex items-center gap-2 text-[14px] font-semibold"><GraduationCapIcon className="size-4 text-primary" />Teach the crew</h2>
      <p className="mt-0.5 text-[12.5px] text-muted-foreground">Something went wrong, or you want it done differently? Say it once; the agents it applies to read it whenever it is relevant.</p>
      <div className="mt-3 flex flex-wrap gap-1">
        {(["instruction", "complaint", "lesson"] as const).map((k) => (
          <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)} className={cn("rounded-full border px-3 py-1 text-[12.5px]", kind === k ? "border-foreground bg-foreground text-background" : "text-muted-foreground")}>{KIND_LABEL[k]}</button>
        ))}
      </div>
      <textarea aria-label="Lesson" rows={3} className={cn(field, "mt-2 resize-y")} placeholder="e.g. Never write prices in VND; we charge in USD." value={text} onChange={(e) => setText(e.target.value)} />
      <div className="mt-2 flex flex-wrap items-center gap-1">
        <span className="mr-1 text-[12px] text-muted-foreground">For</span>
        {AGENTS.map((a) => (
          <button
            key={a}
            aria-pressed={agents.includes(a)}
            onClick={() => setAgents(agents.includes(a) ? agents.filter((x) => x !== a) : [...agents, a])}
            className={cn("rounded-full border px-2.5 py-0.5 text-[12px] capitalize", agents.includes(a) ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground")}
          >
            {a}
          </button>
        ))}
        <span className="text-[12px] text-faint">{agents.length === 0 ? "(everyone)" : ""}</span>
      </div>
      {note && <p className={cn("mt-2 text-[12.5px]", note.ok ? "text-success" : "text-destructive")}>{note.text}</p>}
      <div className="mt-3 flex justify-end">
        <button disabled={busy || text.trim().length < 8} onClick={submit} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-[13px] font-medium text-primary-foreground disabled:opacity-50">
          {busy ? <Loader2Icon className="size-3.5 animate-spin" /> : <SendIcon className="size-3.5" />} Send to Ollie
        </button>
      </div>
    </div>
  )
}

// --- changes ---------------------------------------------------------------------------------

function ChangesTab({ changes, items, onOpen }: { changes: BrainChange[]; items: BrainItem[]; onOpen: (changeId: string) => void }) {
  if (changes.length === 0) {
    return <div className="mt-4 rounded-xl border border-dashed px-4 py-10 text-center text-[13px] text-muted-foreground">No change requests yet.</div>
  }
  return (
    <div className="mt-4 space-y-2">
      {changes.map((c) => <ChangeCard key={c.id} change={c} items={items} onOpen={() => onOpen(c.id)} />)}
    </div>
  )
}

/** Item ids in Ollie's notes, shown as their titles (or dropped when the title is already there). */
function withTitles(text: string, byId: Map<string, BrainItem>): string {
  return text
    .replace(/\s*\(?\[?\b([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b\]?\)?/gi, (match, id: string) => {
      const title = byId.get(id)?.title
      if (!title) return ""
      return text.includes(title) ? "" : ` “${title}”`
    })
    .replace(/\s+:/g, ":")
}

function display(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—"
  return typeof value === "string" ? value : JSON.stringify(value)
}

function ChangeCard({ change, items, onOpen }: { change: BrainChange; items: BrainItem[]; onOpen: () => void }) {
  const [open, setOpen] = React.useState(change.status === "proposed")
  const plan = change.plan
  const byId = new Map(items.map((i) => [i.id, i]))
  const s = STATUS_LABEL[change.status]
  const kindLabel = change.kind === "brand" ? "Brand kit" : change.kind === "lesson" ? "Lesson" : "Knowledge"
  const talkable = change.status === "chatting" || change.status === "proposed"
  return (
    <article className={cn("rounded-xl border bg-card px-4 py-3", change.status === "proposed" && "border-warning/40")}>
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-[14px] font-semibold">{change.summary || change.request.split("\n")[0]}</h2>
          <div className="mt-0.5 text-[11.5px] text-faint">{kindLabel} · asked by {change.requestedBy} · {formatDateTime(change.createdAt)}</div>
        </div>
        <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-medium", s.c)}>
          {(isBusy(change.status) || change.replyDue) && <Loader2Icon className="size-3 animate-spin" />}
          {change.replyDue ? "Ollie is replying" : s.label}
        </span>
      </div>
      {change.error && change.status !== "applied" && change.status !== "chatting" && <p className="mt-2 text-[12.5px] text-destructive">{change.error}</p>}
      <div className="mt-1 flex flex-wrap items-center gap-3">
        {plan && plan.ops.length + plan.brand.length > 0 && (
          <button onClick={() => setOpen(!open)} aria-expanded={open} className="inline-flex items-center gap-1 text-[12.5px] text-muted-foreground hover:text-foreground">
            <ChevronDownIcon className={cn("size-3.5 transition-transform", open && "rotate-180")} />
            {open ? "Hide the plan" : `Show the plan (${plan.ops.length + plan.brand.length} changes)`}
          </button>
        )}
        {talkable && (
          <button onClick={onOpen} className="inline-flex items-center gap-1 text-[12.5px] font-medium text-primary hover:underline">
            <MessageSquareIcon className="size-3.5" />{change.status === "chatting" ? "Continue the chat" : "Discuss with Ollie"}
          </button>
        )}
      </div>
      {plan && open && (
        <div className="mt-2">
          {change.status !== "chatting" && <p className="mb-3 whitespace-pre-wrap rounded-lg bg-accent/50 px-3 py-2 text-[12.5px] text-muted-foreground">“{change.request}”</p>}
          <PlanDetails plan={plan} byId={byId} />
        </div>
      )}
      {change.status === "proposed" && <DecisionBar change={change} />}
    </article>
  )
}

/** Ollie's plan: checks, brand kit fields, item changes (before → after), what he checked, open questions. */
function PlanDetails({ plan, byId, inChat }: { plan: ChangePlan; byId: Map<string, BrainItem>; inChat?: boolean }) {
  return (
    <div className="space-y-3 text-[13px]">
      {plan.checks.length > 0 && (
        <section>
          <h3 className="text-[12px] font-semibold uppercase tracking-wide text-faint">Checks</h3>
          <ul className="mt-1 space-y-0.5">
            {plan.checks.map((c, i) => (
              <li key={i} className={cn("flex items-start gap-1.5 text-[12.5px]", c.ok ? "text-success" : "text-warning")}>
                {c.ok ? <CheckIcon className="mt-0.5 size-3.5 shrink-0" /> : <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0" />}
                <span><span className="font-medium">{c.name}:</span> {c.detail}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {plan.brand.length > 0 && (
        <section>
          <h3 className="text-[12px] font-semibold uppercase tracking-wide text-faint">Brand kit</h3>
          <ul className="mt-1 space-y-1">
            {plan.brand.map((p, i) => (
              <li key={i} className="rounded-lg border px-3 py-1.5 text-[12.5px]">
                <span className="font-mono text-[12px]">{p.path}</span> → <span className="font-medium">{display(p.value)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {plan.ops.length > 0 && (
        <section>
          <h3 className="text-[12px] font-semibold uppercase tracking-wide text-faint">Items</h3>
          <ul className="mt-1 space-y-1.5">
            {plan.ops.map((op, i) => {
              const before = op.op !== "create" ? byId.get(op.itemId) : undefined
              return (
                <li key={i} className="rounded-lg border px-3 py-2">
                  <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
                    <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-semibold uppercase", op.op === "create" ? "bg-success/10 text-success" : op.op === "update" ? "bg-primary/10 text-primary" : "bg-destructive/10 text-destructive")}>{op.op === "create" ? "Add" : op.op === "update" ? "Update" : "Archive"}</span>
                    <span className="font-medium">{op.op === "archive" ? (before?.title ?? op.itemId) : op.title}</span>
                    {op.op === "create" && <span className="text-faint">{KIND_LABEL[op.kind]}</span>}
                  </div>
                  {op.reason && <p className="mt-0.5 text-[12px] text-faint">{op.reason}</p>}
                  {op.op !== "archive" && (
                    <div className={cn("mt-1.5 grid gap-1.5", before && "sm:grid-cols-2")}>
                      {before && <p className="whitespace-pre-wrap rounded bg-destructive/5 px-2 py-1 text-[12px] text-muted-foreground line-through decoration-destructive/40">{before.body}</p>}
                      <p className="whitespace-pre-wrap rounded bg-success/5 px-2 py-1 text-[12px]">{op.body}</p>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {plan.impacts.length > 0 && (
        <section>
          <h3 className="text-[12px] font-semibold uppercase tracking-wide text-faint">What Ollie checked</h3>
          <ul className="mt-1 space-y-0.5 text-[12.5px] text-muted-foreground">
            {plan.impacts.map((t, i) => <li key={i} className="flex gap-1.5"><CircleDotIcon className="mt-0.5 size-3 shrink-0 text-faint" />{withTitles(t, byId)}</li>)}
          </ul>
        </section>
      )}


      {plan.questions.length > 0 && (
        <section className="rounded-lg border border-warning/30 bg-warning/5 px-3 py-2">
          <h3 className="text-[12px] font-semibold text-warning">Ollie needs you to decide</h3>
          <ul className="mt-1 list-disc pl-4 text-[12.5px]">{plan.questions.map((q, i) => <li key={i}>{q}</li>)}</ul>
          <p className="mt-1 text-[12px] text-muted-foreground">{inChat ? "Answer in the chat; Ollie updates the plan." : "Answer Ollie in the chat (Discuss with Ollie), or reject the plan."}</p>
        </section>
      )}
    </div>
  )
}

/** Approve or reject: a proposed plan, or a chat's draft once Ollie has answered. */
function DecisionBar({ change, onDecided }: { change: BrainChange; onDecided?: () => void }) {
  const [busy, setBusy] = React.useState<"approve" | "reject" | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const failed = change.plan?.checks.filter((c) => !c.ok) ?? []
  const ready = canApproveDraft(change)
  async function decide(approve: boolean) {
    setBusy(approve ? "approve" : "reject")
    const r = await decideChange(change.id, approve)
    setBusy(null)
    if (!r.ok) setError(r.error ?? "Could not save your decision.")
    else onDecided?.()
  }
  return (
    <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t pt-3">
      {error ? (
        <span className="mr-auto text-[12px] text-destructive">{error}</span>
      ) : failed.length > 0 ? (
        <span className="mr-auto text-[12px] text-warning">{failed.length} {failed.length === 1 ? "check needs" : "checks need"} a look before you approve.</span>
      ) : null}
      <button disabled={busy !== null} onClick={() => decide(false)} className="rounded-lg border px-3 py-1.5 text-[13px]">
        {busy === "reject" ? <Loader2Icon className="size-3.5 animate-spin" /> : change.status === "chatting" ? "Drop it" : "Reject"}
      </button>
      <button disabled={busy !== null || !ready} onClick={() => decide(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-[13px] font-medium text-primary-foreground disabled:opacity-50">
        {busy === "approve" ? <Loader2Icon className="size-3.5 animate-spin" /> : <CheckIcon className="size-3.5" />}
        {failed.length > 0 ? "Approve anyway" : "Approve and apply"}
      </button>
    </div>
  )
}

// --- chat with Ollie ---------------------------------------------------------------------------

/** Example openers: the demo's in mock mode, generic ones live. */
const OPENERS = IS_MOCK ? [
  "Our ebook price goes up to $24 from 1 January.",
  "Add our shipping policy: we ship to Vietnam and Singapore in 5–7 days.",
  "Coco keeps replying too formally. It should sound like a friend.",
] : [
  "Add a fact every agent should know about our page.",
  "Coco keeps replying too formally. It should sound like a friend.",
  "Add a rule: we never give personal advice in replies.",
]

/**
 * A change is a conversation: you talk normally; each turn Ollie says where
 * the knowledge belongs, what it conflicts with and what he still needs to
 * know, and keeps a draft plan (checked by code) beside the chat. Nothing
 * changes until you approve the draft.
 */
function ChatPanel({
  target,
  changes,
  items,
  onStarted,
  onClose,
}: {
  target: { changeId?: string; itemId?: string; title?: string }
  changes: BrainChange[]
  items: BrainItem[]
  onStarted: (changeId: string) => void
  onClose: () => void
}) {
  const change = target.changeId ? changes.find((c) => c.id === target.changeId) ?? null : null
  const messages = useBrainMessages(change?.id ?? target.changeId ?? null)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const end = React.useRef<HTMLDivElement>(null)
  const byId = new Map(items.map((i) => [i.id, i]))
  // Just started: the change row may not have arrived over realtime yet.
  const arriving = Boolean(target.changeId && !change)
  const waiting = busy || arriving || (change?.replyDue ?? false)
  const open = !change || change.status === "chatting" || change.status === "proposed"
  const plan = change?.plan ?? null
  const changesInPlan = plan ? plan.ops.length + plan.brand.length : 0

  React.useEffect(() => {
    end.current?.scrollIntoView({ block: "end" })
  }, [messages.length, waiting])

  async function send(message: string): Promise<boolean> {
    if (!message || waiting) return false
    setBusy(true)
    setError(null)
    const existing = change?.id ?? target.changeId
    const r: { ok: boolean; id?: string; error?: string } = existing
      ? await sendChat(existing, message)
      : await startChat(message, target.itemId ? [target.itemId] : [])
    setBusy(false)
    if (!r.ok) {
      setError(r.error ?? "Could not send it.")
      return false
    }
    if (!existing && r.id) onStarted(r.id)
    return true
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <header className="flex shrink-0 items-center gap-3 border-b px-4 py-3 md:px-6">
        <button onClick={onClose} aria-label="Back to Company brain" className="rounded-lg p-1 text-muted-foreground hover:bg-accent hover:text-foreground"><ArrowLeftIcon className="size-4" /></button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[15px] font-semibold">{change?.summary || (target.title ? `About “${target.title}”` : "Chat with Ollie")}</h1>
          <p className="truncate text-[12px] text-muted-foreground">Ollie keeps the company brain. Talk it through; nothing changes until you approve the plan.</p>
        </div>
        {change && (
          <span className={cn("hidden shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-medium sm:inline-flex", STATUS_LABEL[change.status].c)}>
            {STATUS_LABEL[change.status].label}
          </span>
        )}
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Conversation */}
        <section aria-label="Chat" className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 md:px-6">
            <div className="mx-auto flex max-w-[640px] flex-col gap-3">
              {messages.length === 0 && !waiting && (
                <div className="rounded-xl border border-dashed p-4 text-[13px] text-muted-foreground">
                  <p className="font-medium text-foreground">{target.title ? `What should change in “${target.title}”?` : "What should the crew know, or stop doing?"}</p>
                  <p className="mt-1">Write it the way you would tell a colleague. Ollie will say where it belongs, what it conflicts with, and ask what is unclear.</p>
                  {!target.title && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {OPENERS.map((o) => (
                        <button key={o} onClick={() => void send(o)} className="rounded-full border bg-card px-3 py-1 text-left text-[12.5px] hover:border-primary hover:text-primary">{o}</button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {messages.map((m) => (
                <div key={m.id} className={cn("flex gap-2", m.role === "you" ? "justify-end" : "justify-start")}>
                  {m.role === "ollie" && <span className="mt-1 grid size-7 shrink-0 place-items-center rounded-full bg-[var(--agent-ollie)] text-[11px] font-semibold text-white" aria-hidden>O</span>}
                  <p className={cn("max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-[13.5px] leading-6", m.role === "you" ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md border bg-card")}>
                    {m.role === "ollie" ? withTitles(m.text, byId) : m.text}
                  </p>
                </div>
              ))}
              {waiting && (
                <div className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
                  <span className="grid size-7 place-items-center rounded-full bg-[var(--agent-ollie)] text-[11px] font-semibold text-white" aria-hidden>O</span>
                  <Loader2Icon className="size-3.5 animate-spin" />Ollie is reading the brain and checking for conflicts…
                </div>
              )}
              <div ref={end} />
            </div>
          </div>
          {open ? (
            <div className="shrink-0 border-t bg-background px-4 py-3 md:px-6">
              <div className="mx-auto max-w-[640px]">
                {error && <p className="mb-2 text-[12.5px] text-destructive">{error}</p>}
                <Composer
                  tools={false}
                  mentions={false}
                  busy={waiting}
                  label="Message to Ollie"
                  placeholder={messages.length === 0 ? "e.g. The ebook price goes up to $24 from 1 January" : "Reply to Ollie…"}
                  suggestions={messages.length === 0 && !target.title ? OPENERS : undefined}
                  onSubmit={send}
                />
              </div>
            </div>
          ) : (
            <p className="shrink-0 border-t px-4 py-3 text-center text-[12.5px] text-muted-foreground">This request is {STATUS_LABEL[change!.status].label.toLowerCase()}. Start a new chat for another change.</p>
          )}
        </section>

        {/* Draft plan */}
        <aside aria-label="Draft plan" className="max-h-[45%] shrink-0 overflow-y-auto border-t bg-muted/30 px-4 py-4 lg:max-h-none lg:w-[400px] lg:border-l lg:border-t-0">
          <h2 className="text-[12px] font-semibold uppercase tracking-wide text-faint">{change?.status === "proposed" ? "Plan to approve" : "Draft plan"}</h2>
          {!plan || changesInPlan === 0 ? (
            <p className="mt-2 text-[13px] text-muted-foreground">{waiting ? "Ollie is working on it…" : "Nothing to change yet. As you talk, Ollie writes here which items he would add or update."}</p>
          ) : (
            <>
              <p className="mt-1 text-[13.5px] font-medium">{plan.summary}</p>
              <div className="mt-3"><PlanDetails plan={plan} byId={byId} inChat /></div>
              {change && open && <DecisionBar change={change} onDecided={onClose} />}
            </>
          )}
        </aside>
      </div>
    </div>
  )
}
