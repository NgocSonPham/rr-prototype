import type { Company } from "../../lib/entry-path"
import type { AgentId } from "../../lib/mock"

export type RunCategory = "agent" | "workflow" | "brain"

export type RunStatus = "running" | "loop_detected" | "waiting_go" | "completed" | "failed" | "stopped"

export type RunSortKey = "priority" | "newest" | "duration_desc" | "status"

export const RUNS_PAGE_SIZE = 8

export type TraceSpanStatus = "ok" | "running" | "warning" | "waiting" | "error"

export type TraceSpan = {
  id: string
  name: string
  kind: "context" | "llm" | "tool" | "gate" | "system"
  offsetMs: number
  durationMs: number
  status: TraceSpanStatus
  detail: string
  toolVerdict?: "Allow" | "Ask (GO)" | "Deny" | "Blocked"
  brainSnapshot?: string
  tokens?: number
}

export type RunRecord = {
  id: string
  title: string
  agentId: AgentId
  agentName: string
  agentVersion: number
  category: RunCategory
  status: RunStatus
  startedAt: string
  durationMs: number
  projectScope?: string
  totalTokens?: number
  loopWarning?: string
  optimizationInsight?: string
  spans: TraceSpan[]
}

export function createInitialRuns(org?: Company): RunRecord[] {
  const primaryProject = org?.projects[0]?.name ?? "Book 2 Launch"
  return [
    {
      id: "run_01JINKY_LOOP",
      title: "Draft 5-slide launch carousel with competitor proof",
      agentId: "inky",
      agentName: "Inky",
      agentVersion: 2,
      category: "agent",
      status: "loop_detected",
      startedAt: "2026-12-17T13:04:12Z",
      durationMs: 18400,
      projectScope: primaryProject,
      totalTokens: 4820,
      loopWarning: "Repeated web.search with identical query 3 times in 12s.",
      optimizationInsight:
        "Pin the verified competitor facts into Brain Files so Inky skips redundant web.search loops.",
      spans: [
        {
          id: "sp-loop-1",
          name: "Context & Brain snapshot",
          kind: "context",
          offsetMs: 0,
          durationMs: 420,
          status: "ok",
          detail: "Loaded Company Brain (3 policies), 2 pinned memory rules, and 2 reference files.",
          brainSnapshot: "Scope: Internal · Company Brain connected · 2 pinned rules",
        },
        {
          id: "sp-loop-2",
          name: "web.search (attempt 1-3)",
          kind: "tool",
          offsetMs: 420,
          durationMs: 9200,
          status: "warning",
          detail: "Executed identical query 'WorkOptional book launch hooks' 3 consecutive times.",
          toolVerdict: "Allow",
        },
        {
          id: "sp-loop-3",
          name: "Loop guard check",
          kind: "system",
          offsetMs: 9620,
          durationMs: 8780,
          status: "warning",
          detail: "Loop detector flagged repetitive tool calls; awaiting Admin Stop or automatic timeout.",
          tokens: 4820,
        },
      ],
    },
    {
      id: "run_02JINKY_WF",
      title: "Book Launch Workflow · Carousel Drafts (Slot 2 of 5)",
      agentId: "inky",
      agentName: "Inky",
      agentVersion: 2,
      category: "workflow",
      status: "running",
      startedAt: "2026-12-17T13:05:40Z",
      durationMs: 6300,
      projectScope: primaryProject,
      totalTokens: 1640,
      optimizationInsight: "Running in parallel slot 2/5; media.generate dispatched asynchronously.",
      spans: [
        {
          id: "sp-wf-1",
          name: "Workflow pin check (Inky v2)",
          kind: "context",
          offsetMs: 0,
          durationMs: 280,
          status: "ok",
          detail: "Run pinned cleanly to Published v2 with parallel slot 2 of 5.",
          brainSnapshot: "Scope: Internal · Workflow run #14",
        },
        {
          id: "sp-wf-2",
          name: "Generate slide copy",
          kind: "llm",
          offsetMs: 280,
          durationMs: 3120,
          status: "ok",
          detail: "Produced 5 scannable Vietnamese + English carousel frames matching Brand Voice.",
          tokens: 1640,
        },
        {
          id: "sp-wf-3",
          name: "media.generate (Async job)",
          kind: "tool",
          offsetMs: 3400,
          durationMs: 2900,
          status: "running",
          detail: "Queued async visual rendering without blocking active chat threads.",
          toolVerdict: "Allow",
        },
      ],
    },
    {
      id: "run_03JBEA_GO",
      title: "Schedule Week 1 Facebook & Instagram Queue",
      agentId: "bea",
      agentName: "Bea",
      agentVersion: 1,
      category: "agent",
      status: "waiting_go",
      startedAt: "2026-12-17T12:52:10Z",
      durationMs: 4100,
      projectScope: primaryProject,
      totalTokens: 980,
      optimizationInsight: "Paused cleanly on schedule.write policy gate; approve in Approvals & Tasks.",
      spans: [
        {
          id: "sp-bea-1",
          name: "Context & posting windows",
          kind: "context",
          offsetMs: 0,
          durationMs: 350,
          status: "ok",
          detail: "Loaded Regional Posting Windows.md (07:30, 12:15, 20:30 ICT).",
          brainSnapshot: "Scope: Internal · 1 reference file · 2 rules",
        },
        {
          id: "sp-bea-2",
          name: "Check 6h channel spacing",
          kind: "llm",
          offsetMs: 350,
          durationMs: 2100,
          status: "ok",
          detail: "Verified zero scheduling overlaps across 6 Facebook and Instagram drafts.",
          tokens: 980,
        },
        {
          id: "sp-bea-3",
          name: "schedule.write approval gate",
          kind: "gate",
          offsetMs: 2450,
          durationMs: 1650,
          status: "waiting",
          detail: "Tool policy requires explicit human GO approval before committing calendar slots.",
          toolVerdict: "Ask (GO)",
        },
      ],
    },
    {
      id: "run_04JCOMPACT",
      title: "Compact Brain & Re-index · Inky",
      agentId: "inky",
      agentName: "Inky",
      agentVersion: 2,
      category: "brain",
      status: "completed",
      startedAt: "2026-12-17T11:30:00Z",
      durationMs: 2150,
      projectScope: "Company",
      optimizationInsight: "Saved reversible snapshot before compacting; 2 pinned Always apply rules preserved.",
      spans: [
        {
          id: "sp-cmp-1",
          name: "Snapshot Brain state",
          kind: "system",
          offsetMs: 0,
          durationMs: 300,
          status: "ok",
          detail: "Saved reversible pre-compact snapshot to Inky Activity log.",
          brainSnapshot: "5 rules · 2 files captured",
        },
        {
          id: "sp-cmp-2",
          name: "Deduplicate & archive stale",
          kind: "system",
          offsetMs: 300,
          durationMs: 1100,
          status: "ok",
          detail: "Merged 1 duplicate caption rule (hits 4+1=5) and archived 1 unused rule; 2 pinned rules untouched.",
        },
        {
          id: "sp-cmp-3",
          name: "Re-index retrieval vectors",
          kind: "system",
          offsetMs: 1400,
          durationMs: 750,
          status: "ok",
          detail: "Refreshed hybrid keyword + semantic index for Inky Brain.",
        },
      ],
    },
    {
      id: "run_05JSCOUT_DIGEST",
      title: "Daily Learning Digest Extraction · Scout",
      agentId: "scout",
      agentName: "Scout",
      agentVersion: 2,
      category: "brain",
      status: "completed",
      startedAt: "2026-12-17T08:00:00Z",
      durationMs: 3400,
      projectScope: "Company",
      totalTokens: 1210,
      optimizationInsight: "Daily digest mode queued 2 candidate lessons for human approval with zero silent writes.",
      spans: [
        {
          id: "sp-dig-1",
          name: "Scan 24h completed runs",
          kind: "system",
          offsetMs: 0,
          durationMs: 950,
          status: "ok",
          detail: "Reviewed 6 completed research runs and 3 human feedback edits.",
          brainSnapshot: "Mode: Daily digest · Project data excluded",
        },
        {
          id: "sp-dig-2",
          name: "Extract candidate lessons",
          kind: "llm",
          offsetMs: 950,
          durationMs: 1850,
          status: "ok",
          detail: "Drafted 2 candidate persona-research rules and checked against existing pinned rules.",
          tokens: 1210,
        },
        {
          id: "sp-dig-3",
          name: "Queue in Needs review",
          kind: "system",
          offsetMs: 2800,
          durationMs: 600,
          status: "ok",
          detail: "Added 2 proposals to Daily Learning Digest batch; Brain memory untouched pending approval.",
        },
      ],
    },
    {
      id: "run_06JCOCO_WEB",
      title: "Website Widget Reply · Bulk Pre-order Question",
      agentId: "coco",
      agentName: "Coco",
      agentVersion: 1,
      category: "agent",
      status: "completed",
      startedAt: "2026-12-17T12:18:45Z",
      durationMs: 1890,
      projectScope: primaryProject,
      totalTokens: 740,
      optimizationInsight: "Enforced external channel isolation (Internal Brain blocked) and handed off warm buyer to Cleo.",
      spans: [
        {
          id: "sp-coco-1",
          name: "Channel-scoped Brain filter",
          kind: "context",
          offsetMs: 0,
          durationMs: 260,
          status: "ok",
          detail: "Loaded Public FAQ + Channel (Website) guide; strictly blocked 2 Internal-only items.",
          brainSnapshot: "Scope: Public + Website · Internal strictly blocked",
        },
        {
          id: "sp-coco-2",
          name: "Draft concise widget reply",
          kind: "llm",
          offsetMs: 260,
          durationMs: 1180,
          status: "ok",
          detail: "Answered pre-order timeline in 2 friendly sentences with Chapter 1 link.",
          tokens: 740,
        },
        {
          id: "sp-coco-3",
          name: "leads.create + Cleo handoff",
          kind: "tool",
          offsetMs: 1440,
          durationMs: 450,
          status: "ok",
          detail: "Saved high-intent 25-copy inquiry and queued lead handoff for Cleo.",
          toolVerdict: "Allow",
        },
      ],
    },
    {
      id: "run_07JCLEO_EMAIL",
      title: "Draft Bulk-Order Follow-Up · Bao Nguyen (25 copies)",
      agentId: "closer",
      agentName: "Cleo",
      agentVersion: 1,
      category: "agent",
      status: "waiting_go",
      startedAt: "2026-12-17T12:24:30Z",
      durationMs: 5240,
      projectScope: primaryProject,
      totalTokens: 1420,
      optimizationInsight: "Verified founder profile cleanly; paused on email.send GO approval gate.",
      spans: [
        {
          id: "sp-cleo-1",
          name: "Lead credibility & tone check",
          kind: "tool",
          offsetMs: 0,
          durationMs: 1640,
          status: "ok",
          detail: "Scored 25-copy corporate inquiry as High Intent (92/100) and matched concise executive tone.",
          toolVerdict: "Allow",
        },
        {
          id: "sp-cleo-2",
          name: "Compose tailored follow-up",
          kind: "llm",
          offsetMs: 1640,
          durationMs: 2700,
          status: "ok",
          detail: "Drafted 3-paragraph email with Chapter 1 PDF attachment offer.",
          tokens: 1420,
        },
        {
          id: "sp-cleo-3",
          name: "email.send approval gate",
          kind: "gate",
          offsetMs: 4340,
          durationMs: 900,
          status: "waiting",
          detail: "Outbound email requires explicit GO approval in Approvals & Tasks (APR-2043).",
          toolVerdict: "Ask (GO)",
        },
      ],
    },
    {
      id: "run_08JOLLIE_QA",
      title: "Brand Voice Review · Chapter 1 Facebook Post",
      agentId: "ollie",
      agentName: "Ollie",
      agentVersion: 1,
      category: "workflow",
      status: "completed",
      startedAt: "2026-12-17T11:17:15Z",
      durationMs: 2480,
      projectScope: primaryProject,
      totalTokens: 860,
      optimizationInsight: "Zero hype claims or guaranteed-return phrases found; cleared for GO queue.",
      spans: [
        {
          id: "sp-ollie-1",
          name: "Load Company Brand Kit",
          kind: "context",
          offsetMs: 0,
          durationMs: 310,
          status: "ok",
          detail: "Loaded Tone & Guardrails policy + forbidden phrases list.",
          brainSnapshot: "Scope: Internal · Brand Kit v1",
        },
        {
          id: "sp-ollie-2",
          name: "Audit copy compliance",
          kind: "llm",
          offsetMs: 310,
          durationMs: 2170,
          status: "ok",
          detail: "Passed all 6 voice rules; suggested tightening closing CTA.",
          tokens: 860,
        },
      ],
    },
    {
      id: "run_09JZIP_FB",
      title: "Publish Formatter · LinkedIn Founder Note",
      agentId: "zip",
      agentName: "Zip",
      agentVersion: 1,
      category: "workflow",
      status: "completed",
      startedAt: "2026-12-17T10:42:00Z",
      durationMs: 1520,
      projectScope: primaryProject,
      totalTokens: 590,
      optimizationInsight: "Validated line breaks, link placement, and 1200x1500 card dimensions.",
      spans: [
        {
          id: "sp-zip-1",
          name: "Check LinkedIn formatting rules",
          kind: "context",
          offsetMs: 0,
          durationMs: 220,
          status: "ok",
          detail: "Loaded Channel Formatting Playbook (LinkedIn + Facebook).",
        },
        {
          id: "sp-zip-2",
          name: "Package publish payload",
          kind: "llm",
          offsetMs: 220,
          durationMs: 1300,
          status: "ok",
          detail: "Prepared immutable payload and moved Chapter 1 URL to first comment.",
          tokens: 590,
        },
      ],
    },
    {
      id: "run_10JCHIEF_PLAN",
      title: "Weekly Launch Alignment Brief · Pre-order Week 1",
      agentId: "chief",
      agentName: "Chief of Staff",
      agentVersion: 1,
      category: "agent",
      status: "completed",
      startedAt: "2026-12-17T09:15:00Z",
      durationMs: 4680,
      projectScope: primaryProject,
      totalTokens: 1890,
      optimizationInsight: "Synthesized milestones across Inky, Bea, Coco, and Cleo with zero conflicting dates.",
      spans: [
        {
          id: "sp-chief-1",
          name: "Gather project milestones",
          kind: "context",
          offsetMs: 0,
          durationMs: 780,
          status: "ok",
          detail: "Read Launch Calendar, open approvals, and active campaign targets.",
        },
        {
          id: "sp-chief-2",
          name: "Draft executive weekly brief",
          kind: "llm",
          offsetMs: 780,
          durationMs: 3900,
          status: "ok",
          detail: "Produced 4-bullet priority plan for Book Launch Week 1.",
          tokens: 1890,
        },
      ],
    },
    {
      id: "run_11JSCOUT_BRIEF",
      title: "Morning Competitor & Trend Brief · Personal Finance VN",
      agentId: "scout",
      agentName: "Scout",
      agentVersion: 2,
      category: "agent",
      status: "completed",
      startedAt: "2026-12-17T02:00:12Z",
      durationMs: 7920,
      projectScope: primaryProject,
      totalTokens: 2650,
      optimizationInsight: "Captured 5 verified finance reader discussions in Ho Chi Minh City & Singapore.",
      spans: [
        {
          id: "sp-scb-1",
          name: "web.search (regional trends)",
          kind: "tool",
          offsetMs: 0,
          durationMs: 4120,
          status: "ok",
          detail: "Collected 8 current articles on first-time retail investing habits.",
          toolVerdict: "Allow",
        },
        {
          id: "sp-scb-2",
          name: "Synthesize reader takeaways",
          kind: "llm",
          offsetMs: 4120,
          durationMs: 3800,
          status: "ok",
          detail: "Ranked top 3 objections for Inky's upcoming explainer posts.",
          tokens: 2650,
        },
      ],
    },
    {
      id: "run_12JZIP_ERR",
      title: "Instagram Reels Upload Handshake · Media Webhook",
      agentId: "zip",
      agentName: "Zip",
      agentVersion: 1,
      category: "workflow",
      status: "failed",
      startedAt: "2026-12-16T21:14:00Z",
      durationMs: 11400,
      projectScope: primaryProject,
      totalTokens: 410,
      optimizationInsight: "Remote channel connector timed out after 10s; safe to retry under idempotency lock.",
      spans: [
        {
          id: "sp-zerr-1",
          name: "Verify GO approval token",
          kind: "gate",
          offsetMs: 0,
          durationMs: 340,
          status: "ok",
          detail: "Validated signed GO token and immutable media hash.",
          toolVerdict: "Allow",
        },
        {
          id: "sp-zerr-2",
          name: "content.publish (Instagram)",
          kind: "tool",
          offsetMs: 340,
          durationMs: 11060,
          status: "error",
          detail: "Upstream media container upload timed out (504). No duplicate post published.",
          toolVerdict: "Allow",
        },
      ],
    },
  ]
}

export function formatDurationMs(ms: number): string {
  if (ms < 1000) return `${ms}ms`
  return `${(ms / 1000).toFixed(1)}s`
}

export function countAttentionRuns(runs: readonly RunRecord[]): number {
  return runs.filter(
    (r) => r.status === "running" || r.status === "loop_detected" || r.status === "failed",
  ).length
}

export type RunStatusFilter = "all" | "running" | "alerts" | "waiting_go"

export function matchesRunProjectScope(
  run: RunRecord,
  projectFilter: string,
  projects?: Company["projects"],
): boolean {
  if (!projectFilter || projectFilter === "all") return true
  const scope = (run.projectScope ?? "Company").trim().toLowerCase()
  if (projectFilter === "company") return scope === "company"
  const matched = projects?.find((p) => p.id === projectFilter)
  if (!matched) return scope === projectFilter.trim().toLowerCase()
  const nameNeedle = matched.name.trim().toLowerCase()
  const slugNeedle = matched.slug.trim().toLowerCase()
  return scope === nameNeedle || scope.includes(nameNeedle) || scope === slugNeedle
}

export function filterRuns(
  runs: readonly RunRecord[],
  opts: {
    statusFilter?: RunStatusFilter
    category?: "all" | RunCategory
    agentId?: string
    query: string
    projectFilter?: string
    projects?: Company["projects"]
    /** Multi-select facets used by the Filter popover (empty/undefined = all). */
    projectFilters?: readonly string[]
    statuses?: readonly RunStatus[]
    categories?: readonly RunCategory[]
    agentIds?: readonly string[]
  },
): RunRecord[] {
  const q = opts.query.trim().toLowerCase()
  const statusFilter = opts.statusFilter ?? "all"
  const category = opts.category ?? "all"
  const agentId = opts.agentId ?? "all"
  return runs.filter((run) => {
    if (opts.projectFilters && opts.projectFilters.length > 0) {
      const matchesAny = opts.projectFilters.some((projectFilter) =>
        matchesRunProjectScope(run, projectFilter, opts.projects),
      )
      if (!matchesAny) return false
    } else if (opts.projectFilter && opts.projectFilter !== "all") {
      if (!matchesRunProjectScope(run, opts.projectFilter, opts.projects)) return false
    }
    if (opts.statuses && opts.statuses.length > 0) {
      if (!opts.statuses.includes(run.status)) return false
    } else {
      if (statusFilter === "running" && run.status !== "running") return false
      if (statusFilter === "alerts" && run.status !== "loop_detected" && run.status !== "failed") return false
      if (statusFilter === "waiting_go" && run.status !== "waiting_go") return false
    }
    if (opts.categories && opts.categories.length > 0) {
      if (!opts.categories.includes(run.category)) return false
    } else if (category !== "all" && run.category !== category) {
      return false
    }
    if (opts.agentIds && opts.agentIds.length > 0) {
      if (!opts.agentIds.includes(run.agentId)) return false
    } else if (agentId !== "all" && run.agentId !== agentId) {
      return false
    }
    if (q) {
      const hay = `${run.id} ${run.title} ${run.agentName} ${run.projectScope ?? ""}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
}

const PRIORITY_RANK: Record<RunStatus, number> = {
  loop_detected: 0,
  failed: 1,
  running: 2,
  waiting_go: 3,
  stopped: 4,
  completed: 5,
}

export function sortRuns(runs: readonly RunRecord[], sortBy: RunSortKey): RunRecord[] {
  const copy = [...runs]
  copy.sort((a, b) => {
    if (sortBy === "newest") {
      return Date.parse(b.startedAt) - Date.parse(a.startedAt)
    }
    if (sortBy === "duration_desc") {
      return b.durationMs - a.durationMs
    }
    if (sortBy === "status") {
      const cmp = a.status.localeCompare(b.status)
      return cmp !== 0 ? cmp : Date.parse(b.startedAt) - Date.parse(a.startedAt)
    }
    // "priority": Alerts & Running first, then newest
    const rankDiff = PRIORITY_RANK[a.status] - PRIORITY_RANK[b.status]
    return rankDiff !== 0 ? rankDiff : Date.parse(b.startedAt) - Date.parse(a.startedAt)
  })
  return copy
}
