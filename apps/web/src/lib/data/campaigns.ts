"use client"

// The campaigns list: one row per campaign the workspace owns. Pure derivation
// from DB rows (unit-tested), plus the mock rows the prototype shows so the demo
// looks the same with NEXT_PUBLIC_MOCK=1.

import * as React from "react"
import { deriveCampaign } from "./derive"
import type { CampaignData } from "./derive"
import { getClient, IS_MOCK } from "./client"
import { useLiveRows } from "./realtime"
import { useCampaign as useMockCampaign, CAMPAIGN, OTHER_CAMPAIGNS } from "../campaign"
import { PLAN } from "../mock"
import { useStore } from "../store"
import type { Phase } from "../store"
import type { Json, Row } from "@rr/db"

/** One row of `#campaigns`. `href` is where a click goes (null = not clickable). */
export type CampaignListRow = {
  id: string
  name: string
  sub: string
  health: string
  kpi: string
  needs: number
  spend: string
  href: "overview" | "home" | null
}

const SUB_BY_STATUS: Record<string, string> = {
  draft: "In chat",
  proposed: "Waiting for approval",
  running: "Running",
  paused: "Paused",
  completed: "Done",
  archived: "Archived",
}

function isRecord(v: Json | null | undefined): v is Record<string, Json> {
  return typeof v === "object" && v !== null && !Array.isArray(v)
}

function titleCase(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s
}

/** Length of the plan in days: `plan.days`, else start→end, else the demo default. */
function campaignDays(campaign: Row<"campaigns">): number {
  if (isRecord(campaign.plan) && typeof campaign.plan.days === "number") return campaign.plan.days
  if (campaign.start_date && campaign.end_date) {
    const start = new Date(campaign.start_date).getTime()
    const end = new Date(campaign.end_date).getTime()
    if (!Number.isNaN(start) && !Number.isNaN(end)) return Math.round((end - start) / 86_400_000) + 1
  }
  return 69
}

/** "2,000 email sign-ups before Jan 15" → "2,000". */
function targetFromGoal(goal: string | null): string {
  return goal?.match(/([\d,.]+)\s+email sign-ups/i)?.[1] ?? ""
}

/**
 * Build the campaigns list from campaign rows plus their tasks and open inbox
 * items. Running campaigns first, then the newest of the rest. `nowMs` is
 * injectable so the day counter is deterministic in tests.
 */
export function deriveCampaignRows(
  campaigns: Row<"campaigns">[],
  taskRows: Row<"tasks">[],
  inboxRows: Row<"inbox_items">[],
  nowMs: number = Date.now(),
): CampaignListRow[] {
  const rank = (status: string) => (status === "running" ? 0 : status === "paused" ? 1 : 2)
  return [...campaigns]
    .sort((a, b) => rank(a.status) - rank(b.status) || b.created_at.localeCompare(a.created_at))
    .map((campaign) => {
      const tasks = taskRows.filter((t) => t.campaign_id === campaign.id)
      const open = inboxRows.filter((i) => i.campaign_id === campaign.id && i.status === "open")
      const c = deriveCampaign(campaign, tasks, open, nowMs)
      const target =
        c.plan.kpis.find((k) => k.k === "Email sign-ups")?.v ?? targetFromGoal(campaign.goal)
      const days = campaignDays(campaign)
      const phase = c.plan.phases[c.phaseIdx]
      return {
        id: campaign.id,
        name: campaign.name,
        sub: c.running
          ? `Day ${c.day} of ${days} · ${phase?.name ?? titleCase(campaign.status)}`
          : (SUB_BY_STATUS[campaign.status] ?? titleCase(campaign.status)),
        health: c.running ? c.health : titleCase(campaign.status),
        kpi: c.running
          ? `${c.signups.toLocaleString()}${target ? ` / ${target}` : ""} sign-ups`
          : target
            ? `${target} sign-ups`
            : "—",
        needs: open.length,
        spend: `$${c.spend.toFixed(2)}`,
        href: "overview",
      }
    })
}

/** The rows the prototype shows, unchanged, for NEXT_PUBLIC_MOCK=1. */
export function mockCampaignRows(c: CampaignData, phase: Phase): CampaignListRow[] {
  const running: CampaignListRow =
    phase === "running"
      ? {
          id: "book",
          name: CAMPAIGN.name,
          sub: `Day ${c.day} of ${CAMPAIGN.days} · ${CAMPAIGN.phases[c.phaseIdx].name}`,
          health: c.health,
          kpi: `${c.signups.toLocaleString()} / 2,000 sign-ups`,
          needs: c.items.length,
          spend: `$${c.spend.toFixed(2)}`,
          href: "overview",
        }
      : {
          id: "book",
          name: "Book launch · Jan 15",
          sub: "Not created yet. Start the chat with Chief",
          health: "Draft",
          kpi: "2,000 sign-ups",
          needs: 0,
          spend: "$0.00",
          href: "home",
        }
  return [
    running,
    ...OTHER_CAMPAIGNS.map((o) => ({
      id: o.id,
      name: o.name,
      sub: o.phase,
      health: o.status,
      kpi: o.kpi,
      needs: o.needs,
      spend: o.spend,
      href: null,
    })),
  ]
}

/**
 * Every campaign in the list, live from Supabase when MOCK is off (empty while
 * loading). The prototype rows only when the app runs on mock data.
 */
export function useCampaigns(): CampaignListRow[] {
  const mockCampaign = useMockCampaign()
  const { phase } = useStore()
  const client = getClient()
  const { rows: campaigns, loading: campaignsLoading } = useLiveRows("campaigns")
  const { rows: tasks, loading: tasksLoading } = useLiveRows("tasks")
  const { rows: inbox, loading: inboxLoading } = useLiveRows("inbox_items")

  const rows = React.useMemo(
    () => deriveCampaignRows(campaigns, tasks, inbox),
    [campaigns, tasks, inbox],
  )
  const mock = React.useMemo(() => mockCampaignRows(mockCampaign, phase), [mockCampaign, phase])

  if (IS_MOCK || !client) return mock
  return campaignsLoading || tasksLoading || inboxLoading ? [] : rows
}

/* ---------------- Create campaign from the plan card (#9) ---------------- */

/** One task of Chief's plan, materialised as a `tasks` row on create. */
export type CreationStep = {
  /** Stable short task code the board and the worker use ("T1"). */
  id: string
  title: string
  owner: string
  /** Codes this step waits for; empty = starts immediately. */
  dependsOn: string[]
  /** The brief the task drawer shows (`tasks.meta.brief`). */
  brief?: string
  /** One line for the owner: how it is done, and what comes out. */
  how?: string
  output?: string
}

/** The plan JSON `create_campaign_from_plan` writes to `campaigns.plan`. */
export type CreationPlan = {
  title: string
  campaign_name: string
  goal: string
  days: number
  launch: string
  phases: typeof PLAN.phases
  kpis: typeof PLAN.kpis
  budget: typeof PLAN.budget
  steps: CreationStep[]
}

/**
 * The book-launch task graph behind the plan card, the same eight tasks the
 * seed and the worker's `BOOK_LAUNCH_PLAN` use. T1, T2 and T8 have no
 * dependency, so the orchestrator starts them as soon as it handles the
 * `plan_start` job the create RPC queues.
 */
export const BOOK_LAUNCH_TASKS: CreationStep[] = [
  {
    id: "T1",
    title: "Reader research",
    owner: "scout",
    dependsOn: [],
    brief: "Find who buys investing books in Vietnam and Singapore. Output 3 personas and a message matrix with hooks.",
  },
  {
    id: "T2",
    title: "Brand voice guide",
    owner: "ollie",
    dependsOn: [],
    brief: "Write the voice guide from workoptional.ai and the last 20 Daily issues. Ban return promises.",
  },
  {
    id: "T3",
    title: "Week 1 posts",
    owner: "inky",
    dependsOn: ["T1", "T2"],
    brief: "Draft 12 week-1 posts, 4 per persona, Facebook and Instagram, with visual briefs. Use the matrix.",
  },
  {
    id: "T4",
    title: "Brand check week 1",
    owner: "ollie",
    dependsOn: ["T3"],
    brief: "Score each week-1 post against the voice guide. Fail under 90 with exact fixes.",
  },
  {
    id: "T5",
    title: "Schedule and approvals",
    owner: "bea",
    dependsOn: ["T4"],
    brief: "Pick times per persona (max 3 a day per channel) and send posts to the approval queue.",
  },
  {
    id: "T6",
    title: "Landing page QA in browser",
    owner: "inky",
    dependsOn: ["T5"],
    brief: "Open the landing page at phone width, submit a test lead, report layout bugs.",
  },
  {
    id: "T7",
    title: "Publish approved posts",
    owner: "zip",
    dependsOn: ["T5"],
    brief: "Publish approved posts at their scheduled time to the Facebook Page and Instagram.",
  },
  {
    id: "T8",
    title: "Reply to comments",
    owner: "coco",
    dependsOn: [],
    brief: "Reply to comments from templates. Anything off-template goes to you. Capture leads.",
  },
]

/**
 * The plan card as the plan the database writes: the book-launch task graph
 * with the card's title, phases, KPIs and budget. `tasks` is injectable so the
 * system test can use a smaller graph.
 */
export function planForCreation(
  plan: typeof PLAN = PLAN,
  campaignName: string = CAMPAIGN.name,
  tasks: CreationStep[] = BOOK_LAUNCH_TASKS,
): CreationPlan {
  return {
    title: plan.title,
    campaign_name: campaignName,
    goal: CAMPAIGN.goal,
    days: CAMPAIGN.days,
    launch: "2027-01-15",
    phases: plan.phases,
    kpis: plan.kpis,
    budget: plan.budget,
    steps: tasks.map((task) => ({ ...task, dependsOn: [...task.dependsOn] })),
  }
}

/**
 * A plan Chief generated from the user's goal (#115). The worker stores it as
 * the JSON body of the chat's `kind = 'plan'` message; Create campaign passes
 * that same object to `create_campaign_from_plan` unchanged.
 */
export type ProposedPlan = {
  title: string
  campaign_name?: string
  goal?: string
  channels?: string[]
  /** `source`: "owner" when the owner gave the target, "suggested" when Chief proposed it (owner 10 Dec). */
  kpis: { k: string; v: string; by?: string; source?: "owner" | "suggested" }[]
  budget?: { ai: number; ads: number }
  steps: CreationStep[]
  /** What Chief assumed instead of asking. */
  assumptions?: string[]
  /** Text drafts to judge before Create, under the headings Chief chose. */
  preview?: { heading: string; items: string[] }[]
  /** The card's sections in Chief's order, with Chief's headings (owner 10 Dec: dynamic, not a fixed UI). */
  layout?: { section: PlanSection; heading?: string }[]
}

export const PLAN_SECTIONS = ["targets", "strategy", "drafts", "steps", "channels"] as const
export type PlanSection = (typeof PLAN_SECTIONS)[number]

/**
 * The sections a proposal card shows, in order. Chief's layout when it sent
 * one; otherwise the old order, with the channel switches folded to one line
 * when the plan names a single channel (the owner already chose it).
 */
export function planLayout(plan: Pick<ProposedPlan, "layout" | "channels">): { section: PlanSection; heading?: string; compact?: boolean }[] {
  if (plan.layout && plan.layout.length > 0) {
    const shown = plan.layout.filter((l) => (PLAN_SECTIONS as readonly string[]).includes(l.section))
    // Channels Chief left out still need one line: the campaign has to know where it posts.
    return shown.some((l) => l.section === "channels") ? shown : [...shown, { section: "channels", compact: true }]
  }
  const single = (plan.channels?.length ?? 0) === 1
  return [{ section: "targets" }, { section: "strategy" }, { section: "drafts" }, { section: "steps" }, { section: "channels", ...(single ? { compact: true } : {}) }]
}

/**
 * The plan in a plan message body, or null for the plain "Campaign proposal"
 * text, which means the fixed book-launch plan (the fallback).
 */
export function parseProposedPlan(body: string | null | undefined): ProposedPlan | null {
  if (!body || !body.trimStart().startsWith("{")) return null
  let raw: unknown
  try {
    raw = JSON.parse(body)
  } catch {
    return null
  }
  if (typeof raw !== "object" || raw === null) return null
  const plan = raw as Partial<ProposedPlan>
  if (typeof plan.title !== "string" || !Array.isArray(plan.steps) || plan.steps.length === 0) return null
  const ok = plan.steps.every(
    (step) =>
      typeof step === "object" &&
      step !== null &&
      typeof step.id === "string" &&
      typeof step.title === "string" &&
      typeof step.owner === "string" &&
      Array.isArray(step.dependsOn),
  )
  if (!ok) return null
  if (!Array.isArray(plan.kpis)) plan.kpis = []
  // Unknown or malformed extras are dropped, never rendered.
  if (plan.assumptions !== undefined) plan.assumptions = Array.isArray(plan.assumptions) ? plan.assumptions.filter((a): a is string => typeof a === "string" && a.trim() !== "") : []
  if (plan.preview !== undefined) plan.preview = Array.isArray(plan.preview)
    ? plan.preview
        .filter((p): p is { heading: string; items: string[] } => typeof p === "object" && p !== null && typeof p.heading === "string" && Array.isArray(p.items))
        .map((p) => ({ heading: p.heading, items: p.items.filter((i): i is string => typeof i === "string" && i.trim() !== "") }))
        .filter((p) => p.items.length > 0)
    : []
  if (plan.layout !== undefined) plan.layout = Array.isArray(plan.layout)
    ? plan.layout
        .filter((l): l is { section: PlanSection; heading?: string } => typeof l === "object" && l !== null && (PLAN_SECTIONS as readonly string[]).includes((l as { section?: unknown }).section as string))
        .map((l) => ({ section: l.section, ...(typeof l.heading === "string" && l.heading.trim() ? { heading: l.heading.trim() } : {}) }))
    : []
  return plan as ProposedPlan
}

/** The campaign a chat is linked to, for the PlanCard and RunningCard. */
export type ChatCampaign = {
  campaignId: string | null
  campaignName: string | null
  taskCount: number
  /** True after Create campaign, while the orchestrator has not written the tasks yet. */
  settingUp: boolean
  loading: boolean
  /** Re-read the link (after creating the campaign, or when another tab did). */
  refresh: () => void
}

type CampaignLink = Omit<ChatCampaign, "loading" | "refresh"> & { chatId: string | null }

const NO_CAMPAIGN: Omit<CampaignLink, "chatId"> = {
  campaignId: null,
  campaignName: null,
  taskCount: 0,
  settingUp: false,
}

/**
 * The campaign linked to one chat (`chats.campaign_id`), if any. Drives the
 * PlanCard's created/open state and the RunningCard's name and task count.
 */
export function useChatCampaign(chatId: string | null): ChatCampaign {
  const client = getClient()
  const [link, setLink] = React.useState<CampaignLink>({ chatId: null, ...NO_CAMPAIGN })
  const [nonce, setNonce] = React.useState(0)
  const refresh = React.useCallback(() => setNonce((n) => n + 1), [])

  React.useEffect(() => {
    if (!client || !chatId) return
    let active = true
    void (async () => {
      const { data: chat } = await client
        .from("chats")
        .select("campaign_id")
        .eq("id", chatId)
        .maybeSingle()
      const campaignId = chat?.campaign_id ?? null
      if (!active) return
      if (!campaignId) {
        setLink({ chatId, ...NO_CAMPAIGN })
        return
      }
      const [{ data: campaign }, { count }] = await Promise.all([
        client.from("campaigns").select("name").eq("id", campaignId).maybeSingle(),
        client.from("tasks").select("id", { count: "exact", head: true }).eq("campaign_id", campaignId),
      ])
      if (!active) return
      setLink({
        chatId,
        campaignId,
        campaignName: campaign?.name ?? null,
        taskCount: count ?? 0,
        settingUp: (count ?? 0) === 0,
      })
    })()
    return () => {
      active = false
    }
  }, [client, chatId, nonce])

  // The orchestrator writes the tasks after the create RPC returns, usually in
  // under a second. Poll the link until they show up (then stop), with a cap so
  // a stopped worker does not poll forever.
  const setupPolls = React.useRef(0)
  React.useEffect(() => {
    if (!client || !chatId || link.chatId !== chatId || !link.campaignId || link.taskCount > 0) {
      setupPolls.current = 0
      return
    }
    if (setupPolls.current >= 60) return
    const timer = window.setTimeout(() => {
      setupPolls.current += 1
      setNonce((n) => n + 1)
    }, 1000)
    return () => window.clearTimeout(timer)
  }, [client, chatId, link.campaignId, link.taskCount, link.chatId, nonce])

  // Until the row for this exact chat has loaded, the card does not know yet.
  const loading = !!client && !!chatId && link.chatId !== chatId
  const current = link.chatId === chatId ? link : { chatId, ...NO_CAMPAIGN }
  return {
    campaignId: current.campaignId,
    campaignName: current.campaignName,
    taskCount: current.taskCount,
    settingUp: current.settingUp,
    loading,
    refresh,
  }
}

/** What the create RPC returns; `created` is false on an idempotent second click. */
export type CreateCampaignResult = {
  campaignId: string
  campaignName: string
  taskCount: number
  queued: number
  created: boolean
}

type CreateCampaignReply = {
  status?: string
  campaign_id?: string
  campaign_name?: string
  tasks?: number
  queued?: number
  message?: string
}

type CreateCampaignRpc = (
  fn: "create_campaign_from_plan",
  args: { p_chat_id: string; p_plan: Json },
) => Promise<{ data: CreateCampaignReply | null; error: { message: string } | null }>

/**
 * Create the campaign from the plan card: one campaign, the chat link, the
 * RunningCard line and one `plan_start` job for the orchestrator, which writes
 * the tasks and starts T1/T2/T8. A double click is safe both in the UI (the
 * button is disabled while this is in flight) and in the database (the RPC's
 * chat lock + `campaign_requests` ledger).
 */
export async function createCampaignFromPlan(
  chatId: string,
  plan: CreationPlan | ProposedPlan,
): Promise<{ data: CreateCampaignResult | null; error: string | null }> {
  const client = getClient()
  if (!client) return { data: null, error: "Supabase is not configured." }
  const rpc = client.rpc.bind(client) as unknown as CreateCampaignRpc
  const { data, error } = await rpc("create_campaign_from_plan", {
    p_chat_id: chatId,
    p_plan: plan as unknown as Json,
  })
  if (error) return { data: null, error: error.message }

  const status = data?.status ?? "unknown"
  if ((status === "created" || status === "already_created") && data?.campaign_id) {
    return {
      data: {
        campaignId: data.campaign_id,
        campaignName: data.campaign_name ?? "Campaign",
        taskCount: data.tasks ?? 0,
        queued: data.queued ?? 0,
        created: status === "created",
      },
      error: null,
    }
  }
  if (status === "not_found") return { data: null, error: "That chat no longer exists." }
  if (status === "invalid_plan") {
    return { data: null, error: "The plan is incomplete, so no campaign was created." }
  }
  return { data: null, error: data?.message ?? `Could not create the campaign (${status}).` }
}
