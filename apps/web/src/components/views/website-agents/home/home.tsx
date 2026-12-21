"use client"

import * as React from "react"
import { CheckIcon } from "lucide-react"
import { useWidgetData } from "@/lib/data/widget"
import { tabCounts } from "../conversations/logic"
import type { WebsiteAgentData } from "@/lib/data/website-agents"
import { useInstallationObservation } from "@/lib/data/website-installation"
import { exactWidgetOrigins } from "@/lib/widget-security/origins"
import { cn } from "@/lib/utils"
import { NEEDS_PERSON_INBOX_HASH, websiteHash } from "../routes"
import { publishSummary } from "../shell/agent-summary"
import { Skeleton, SkeletonCard } from "../shell/skeleton"
import { answeredHint, answeredValue, goLive, hasKnowledgeItems, setupSteps, todoItems, UNANSWERED_INBOX_HASH, type TodoTone } from "./logic"
import { useHomeStats, type HomeStats } from "./use-home-stats"

const FIXTURE: HomeStats = {
  week: { conversations: 126, answered: 106, rated: 126, ratedSince: null, passed: 20, answeredPercent: 84 },
  lastWeekConversations: 98, oldestWaitingSince: new Date(Date.now() - 35 * 60_000).toISOString(),
  unansweredExample: null, triedPractice: true, failingTests: null,
}

const DOT: Record<TodoTone, string> = { warn: "bg-[#D97706]", info: "bg-primary", bad: "bg-destructive" }
const ROW_ACTION = "inline-flex min-h-11 shrink-0 items-center justify-center rounded-[10px] border bg-card px-3.5 text-[13.5px] font-medium text-foreground hover:border-border-strong focus-visible:outline-2 focus-visible:outline-primary"

/** The Home tab: is the assistant answering, how last week went, and what needs you. */
/** Without `onReviewPublish` (a viewer) the publish actions are left out. */
export function HomeScreen({ data, onReviewPublish }: HomeProps) {
  if (data.demo?.site) return <SampleHome data={data} onReviewPublish={onReviewPublish} />
  return <Home data={data} onReviewPublish={onReviewPublish} />
}

type HomeProps = { data: WebsiteAgentData; onReviewPublish?: (opener: HTMLButtonElement) => void }

function SampleHome(props: HomeProps) {
  const { conversations } = useWidgetData()
  return <Home {...props} counts={tabCounts(conversations)} />
}

function Home({ data, onReviewPublish, counts }: HomeProps & { counts?: ReturnType<typeof tabCounts> }) {
  const live = data.live
  const site = live?.site ?? null
  const [origin] = site ? exactWidgetOrigins(site.allowed_patterns, site.allowed_origins) : []
  const { observation } = useInstallationObservation(site, origin)
  const installed = observation.status === "observed" || observation.status === "stale" ? true
    : observation.status === "never" ? false : null
  const publish = publishSummary(data)
  const liveVersion = data.agent.live.version
  const summary = live?.inboxSummary?.data
  const status = goLive({
    domain: data.agent.live.label, liveVersion, hasSite: !!(data.demo?.site ?? site),
    enabled: !!(data.demo?.site ?? site)?.enabled, installed: data.demo?.site ? true : installed, hasDraft: publish.canPublish,
  })
  const isLive = status.state === "live"
  const scope = live && site ? { ...live.scope, widgetId: site.id } : undefined
  const result = useHomeStats(scope, `${summary?.needsHuman}/${summary?.unanswered}/${summary?.open}`, !isLive)
  const stats = data.demo?.site ? FIXTURE : result.status === "ready" ? result.stats : undefined
  const loading = !!live && result.status === "loading"

  const hrefs = { needsPerson: NEEDS_PERSON_INBOX_HASH, unanswered: UNANSWERED_INBOX_HASH, test: websiteHash("test"), knowledge: websiteHash("knowledge"), website: websiteHash("website") }
  const needsPerson = counts?.needsHuman ?? summary?.needsHuman ?? 0
  const todos = todoItems({
    needsPerson, oldestWaitingSince: stats?.oldestWaitingSince ?? null,
    unanswered: counts?.unanswered ?? summary?.unanswered ?? 0, unansweredExample: stats?.unansweredExample ?? null,
    pendingChanges: publish.pending, canPublish: publish.canPublish,
    failingTests: stats?.failingTests ?? null,
  }, hrefs)
  const steps = setupSteps({
    hasKnowledge: data.demo ? data.brain.items.length > 0 : hasKnowledgeItems(live?.brain),
    triedPractice: stats?.triedPractice ?? null, installed, hasSite: !!site,
  }, hrefs)

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-[960px] flex-col gap-4">
      <StatusLine status={status} href={status.state === "blocked" && status.target !== "publish" ? hrefs[status.target] : undefined} onPublish={onReviewPublish} />
      {isLive ? (
        <>
          <WeekNumbers stats={stats} loading={loading} waiting={needsPerson} />
          <TodoList todos={todos} loading={loading && !summary} onPublish={onReviewPublish} />
        </>
      ) : (
        <SetupChecklist steps={steps} />
      )}
    </div>
  )
}

function StatusLine({ status, href, onPublish }: { status: ReturnType<typeof goLive>; href?: string; onPublish?: (opener: HTMLButtonElement) => void }) {
  const live = status.state === "live"
  return (
    <section aria-label="Status" className="flex min-h-[64px] items-center gap-3 rounded-xl border bg-card px-4 py-3">
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", live ? "bg-[#16A34A] shadow-[0_0_0_3px_#DCF3E4]" : "bg-[#D97706] shadow-[0_0_0_3px_#FDEBC8]")} />
      <div className="min-w-0 flex-1">
        <p className="m-0 text-[15px] leading-6 font-semibold break-words">{status.label}</p>
        <p className="m-0 text-[13px] text-muted-foreground">{status.detail}</p>
      </div>
      {status.state === "blocked" && (status.target === "publish"
        ? onPublish && <button type="button" onClick={(e) => onPublish(e.currentTarget)} className={cn(ROW_ACTION, "border-transparent bg-primary text-primary-foreground hover:border-transparent hover:bg-primary/90")}>{status.action}</button>
        : <a href={href ?? websiteHash("knowledge")} className={ROW_ACTION}>{status.action}</a>)}
    </section>
  )
}

function Tile({ label, value, hint, loading }: { label: string; value: string; hint: string; loading: boolean }) {
  return (
    <div className="flex min-h-[104px] flex-col gap-1 rounded-xl border bg-card px-4 py-3 max-sm:grid max-sm:min-h-0 max-sm:grid-cols-[1fr_auto] max-sm:items-center max-sm:gap-x-3 [&>:nth-child(3)]:max-sm:col-span-2">
      <span className="text-[13px] font-medium text-muted-foreground">{label}</span>
      {loading ? <Skeleton height={32} width={72} /> : <span className="text-[28px] leading-8 font-semibold tabular-nums">{value}</span>}
      {loading ? <Skeleton height={13} width="70%" /> : <span className="text-[12.5px] text-muted-foreground">{hint}</span>}
    </div>
  )
}

function WeekNumbers({ stats, loading, waiting }: { stats: HomeStats | undefined; loading: boolean; waiting: number }) {
  const week = stats?.week
  const empty = !week || week.conversations === 0
  const none = "Shows up once visitors start chatting"
  return (
    <section aria-labelledby="home-week" className="flex flex-col gap-2">
      <h2 id="home-week" className="m-0 text-[15px] font-semibold">Last 7 days</h2>
      {!loading && !stats ? (
        <p role="status" className="m-0 rounded-xl border bg-card px-4 py-3 text-[13px] text-muted-foreground">The numbers could not be loaded. Reload the page to try again.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Tile loading={loading} label="Conversations" value={empty ? "—" : String(week.conversations)}
            hint={empty ? none : `Week before: ${stats.lastWeekConversations}`} />
          <Tile loading={loading} label="Answered by the assistant" value={empty ? "—" : answeredValue(week)}
            hint={empty ? none : answeredHint(week)} />
          <Tile loading={loading} label="Passed to you" value={empty ? "—" : String(week.passed)}
            hint={empty ? none : waiting > 0 ? `${waiting} still waiting for you` : "All dealt with"} />
        </div>
      )}
    </section>
  )
}

function TodoList({ todos, loading, onPublish }: { todos: ReturnType<typeof todoItems>; loading: boolean; onPublish?: (opener: HTMLButtonElement) => void }) {
  return (
    <section aria-labelledby="home-todo" className="flex min-h-0 flex-col rounded-xl border bg-card">
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <h2 id="home-todo" className="m-0 text-[15px] font-semibold">To do</h2>
        {!loading && todos.length > 0 && <span className="text-[12.5px] text-muted-foreground">{todos.length} {todos.length === 1 ? "item" : "items"}</span>}
      </div>
      {loading ? (
        <div className="flex h-[136px] flex-col gap-3 p-4"><SkeletonCard height={44} /><SkeletonCard height={44} /></div>
      ) : todos.length === 0 ? (
        <div className="flex min-h-[96px] flex-col justify-center gap-0.5 px-4 py-4">
          <p className="m-0 text-[14px] font-medium">You&apos;re all caught up</p>
          <p className="m-0 text-[13px] text-muted-foreground">Nothing needs you right now. New visitor questions and changes will show up here.</p>
        </div>
      ) : (
        <ul className="m-0 list-none divide-y p-0">
          {todos.map((item) => (
            <li key={item.id} className="flex items-center gap-3 px-4 py-3">
              <span aria-hidden className={cn("size-2 shrink-0 rounded-full", DOT[item.tone])} />
              <div className="min-w-0 flex-1">
                <p className="m-0 text-[14px] leading-5 font-medium">{item.title}</p>
                <p className="m-0 truncate text-[13px] text-muted-foreground">{item.detail}</p>
              </div>
              {item.publish
                ? onPublish && <button type="button" onClick={(e) => onPublish(e.currentTarget)} className={ROW_ACTION}>{item.action}</button>
                : <a href={item.href} className={ROW_ACTION}>{item.action}</a>}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function SetupChecklist({ steps }: { steps: ReturnType<typeof setupSteps> }) {
  const done = steps.filter((s) => s.done).length
  return (
    <section aria-labelledby="home-setup" className="flex flex-col rounded-xl border bg-card">
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <h2 id="home-setup" className="m-0 text-[15px] font-semibold">Get your assistant ready</h2>
        <span className="text-[12.5px] text-muted-foreground">{done} of {steps.length} done</span>
      </div>
      <ol className="m-0 list-none divide-y p-0">
        {steps.map((step) => (
          <li key={step.id} className="flex items-center gap-3 px-4 py-3">
            <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded-full border", step.done ? "border-transparent bg-[#16A34A] text-white" : "bg-card")}>
              {step.done && <CheckIcon className="size-3.5" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className={cn("m-0 text-[14px] leading-5 font-medium", step.done && "text-muted-foreground")}>
                {step.label}<span className="sr-only">{step.done ? " (done)" : " (to do)"}</span>
              </p>
              <p className="m-0 text-[13px] text-muted-foreground">{step.hint}</p>
            </div>
            {!step.done && <a href={step.href} className={ROW_ACTION}>{step.action}</a>}
          </li>
        ))}
      </ol>
    </section>
  )
}
