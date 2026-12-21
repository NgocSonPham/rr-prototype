"use client"

// Campaign-overview data: the live campaign row, its channels, per-channel
// sign-ups from `leads.channel_id` and the daily metrics when they exist.
// The mapping helpers are pure and exported so they can be unit-tested
// without a database, like the rest of lib/data.

import { useOpenCampaignId } from "./open-campaign"
import { parseStrategy, type Strategy } from "./strategy"
import * as React from "react"
import type { Json, Row } from "@rr/db"
import { getClient, IS_MOCK } from "./client"
import { subscribeToTable } from "./realtime"
import { GRACE_DAYS, deriveCampaign } from "./derive"
import type { CampaignData } from "./derive"
import { CAMPAIGN, CHANNELS, useCampaign as useMockCampaign } from "../campaign"
import type { Channel } from "../campaign"
import type { AgentId } from "../mock"

/** A channel row in the shape the views use, plus its DB status and sign-ups. */
export type CampaignChannel = Channel & {
  /** The `campaign_channels.id`, needed to pause and resume the channel (#17). */
  dbId?: string
  status?: "live" | "paused"
  /** Sign-ups attributed to this channel through `leads.channel_id`. */
  signups?: number
}

/** Everything the header and Overview need, from one campaign row. */
export type CampaignOverview = {
  id: string | null
  /** The workspace the campaign belongs to; uploads write it on `files`. */
  workspaceId: string
  data: CampaignData
  name: string
  goal: string
  days: number
  phases: { name: string; when: string }[]
  launch: string
  status: string
  budgetPerDay: number
  channels: CampaignChannel[]
  /** A just-created campaign whose orchestrator has not written the tasks yet. */
  settingUp: boolean
  /** Chief's multi-platform strategy (plan.strategy); null for older plans. */
  strategy: Strategy | null
}

/** The order the prototype shows channels in. */
const CHANNEL_ORDER = ["facebook", "instagram", "linkedin", "landing", "email"]

function isRecord(v: Json | null | undefined): v is Record<string, Json> {
  return typeof v === "object" && v !== null && !Array.isArray(v)
}

function text(v: Json | undefined): string {
  return typeof v === "string" ? v : ""
}

/** The phase cards (`plan.task_phases`); empty when the plan has none. */
export function parseTaskPhases(plan: Json): { name: string; when: string }[] {
  if (isRecord(plan) && Array.isArray(plan.task_phases)) {
    return plan.task_phases
      .filter(isRecord)
      .map((p) => ({ name: text(p.name), when: text(p.when) }))
      .filter((p) => p.name)
  }
  return []
}

/** Campaign length in days (`plan.days`); 0 when the plan does not say. */
export function parseDays(plan: Json): number {
  return isRecord(plan) && typeof plan.days === "number" ? plan.days : 0
}

/** "Jan 15" from `plan.launch` (an ISO date); "" when the plan has no launch date. */
export function parseLaunch(plan: Json): string {
  const raw = isRecord(plan) ? text(plan.launch) : ""
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return ""
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" })
}

function parseJobs(v: Json): { text: string; agent: AgentId }[] {
  if (!Array.isArray(v)) return []
  return v.filter(isRecord).flatMap((j) => {
    const job = text(j.text)
    const agent = text(j.agent)
    return job && agent ? [{ text: job, agent: agent as AgentId }] : []
  })
}

function channelKind(category: string, kind: string): Channel["kind"] {
  if (category === "capture" || category === "email") return category
  if (kind === "landing") return "capture"
  if (kind === "email") return "email"
  return "social"
}

/** A campaign_channels row → the channel shape the header strip and card use. */
export function mapChannel(row: Row<"campaign_channels">, signups = 0): CampaignChannel {
  return {
    id: row.kind,
    dbId: row.id,
    name: row.name,
    handle: row.handle ?? "",
    kind: channelKind(row.category, row.kind),
    jobs: parseJobs(row.jobs),
    cadence: row.cadence ?? "",
    share: Number(row.share) || 0,
    next: row.next ?? undefined,
    server: row.server ?? "",
    status: row.status === "paused" ? "paused" : "live",
    signups,
  }
}

/** Sign-ups per channel uuid, counted from the leads that carry a channel. */
export function countLeadsByChannel(leads: { channel_id: string | null }[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const lead of leads) {
    if (!lead.channel_id) continue
    counts.set(lead.channel_id, (counts.get(lead.channel_id) ?? 0) + 1)
  }
  return counts
}

/** Sort rows into the prototype's channel order. */
export function orderChannels(channels: CampaignChannel[]): CampaignChannel[] {
  const rank = (id: string) => {
    const i = CHANNEL_ORDER.indexOf(id)
    return i === -1 ? CHANNEL_ORDER.length : i
  }
  return [...channels].sort((a, b) => rank(a.id) - rank(b.id))
}

/** Sum of the daily metrics, or null when the table has no rows for the campaign. */
export function sumDailyMetrics(
  rows: { signups: number; spend: number }[],
): { signups: number; spend: number } | null {
  if (rows.length === 0) return null
  return rows.reduce(
    (acc, r) => ({ signups: acc.signups + Number(r.signups || 0), spend: acc.spend + Number(r.spend || 0) }),
    { signups: 0, spend: 0 },
  )
}

/**
 * Prefer metrics_daily when it has rows (the campaign row keeps the totals
 * until then). Health uses the same rule as deriveCampaign.
 */
export function applyDailyMetrics(
  data: CampaignData,
  daily: { signups: number; spend: number } | null,
): CampaignData {
  if (!daily) return data
  const health: CampaignData["health"] = !data.running
    ? "On track"
    : data.planned > 0 && data.day > GRACE_DAYS && daily.signups < data.planned * 0.7
      ? "Off track"
      : data.items.length > 2 || data.stuck.length
        ? "At risk"
        : "On track"
  return { ...data, signups: daily.signups, spend: daily.spend, health }
}

function emptyOverview(): CampaignOverview {
  return {
    ...mockOverview(deriveCampaign(null, [], [])),
    id: null,
    name: "",
    goal: "",
    days: 0,
    phases: [],
    launch: "",
    status: "idle",
    budgetPerDay: 0,
    channels: [],
  }
}

function mockOverview(mock: CampaignData): CampaignOverview {
  return {
    id: "book",
    workspaceId: "",
    data: mock,
    name: CAMPAIGN.name,
    goal: CAMPAIGN.goal,
    days: CAMPAIGN.days,
    phases: CAMPAIGN.phases.map((p) => ({ name: p.name, when: p.when })),
    launch: "Jan 15",
    status: mock.running ? "running" : "idle",
    budgetPerDay: CAMPAIGN.budgetPerDay,
    channels: CHANNELS.map((ch) => ({ ...ch, signups: Math.round(mock.signups * ch.share) })),
    settingUp: false,
    strategy: null,
  }
}

/**
 * The campaign header and Overview: campaign name/status/day/phase/health,
 * the needs-you items and the channels with their sign-ups. Live Supabase when
 * configured, the prototype's local data otherwise.
 */
export function useCampaignOverview(): CampaignOverview {
  const mock = useMockCampaign()
  const client = getClient()
  const [live, setLive] = React.useState<CampaignOverview | null>(null)
  const openId = useOpenCampaignId()

  React.useEffect(() => {
    if (!client) return
    let active = true
    let retry: number | undefined
    const load = async () => {
      if (retry !== undefined) {
        window.clearTimeout(retry)
        retry = undefined
      }
      // The campaign picked in the side nav, else the newest.
      const pick = client.from("campaigns").select("*")
      const { data: campaigns } = await (openId ? pick.eq("id", openId) : pick.order("created_at", { ascending: false }).limit(1))
      const campaign = campaigns?.[0] ?? null
      if (!active) return
      if (!campaign) {
        setLive(emptyOverview())
        return
      }
      const [
        { data: taskRows },
        { data: inboxRows },
        { data: channelRows },
        { data: leadRows },
        { data: metricRows },
      ] = await Promise.all([
        client.from("tasks").select("*").eq("campaign_id", campaign.id),
        client.from("inbox_items").select("*").eq("campaign_id", campaign.id),
        client.from("campaign_channels").select("*").eq("campaign_id", campaign.id),
        client.from("leads").select("channel_id").eq("campaign_id", campaign.id),
        client.from("metrics_daily").select("signups, spend").eq("campaign_id", campaign.id),
      ])
      if (!active) return
      const leadCounts = countLeadsByChannel(leadRows ?? [])
      const channels = orderChannels(
        (channelRows ?? []).map((row) => mapChannel(row, leadCounts.get(row.id) ?? 0)),
      )
      const data = applyDailyMetrics(
        // A paused campaign still shows its day, plan and metrics (only the
        // worker stops taking jobs), so derive it as a running one.
        deriveCampaign(
          campaign.status === "paused" ? { ...campaign, status: "running" } : campaign,
          taskRows ?? [],
          inboxRows ?? [],
        ),
        sumDailyMetrics(metricRows ?? []),
      )
      // Create campaign writes the campaign row first and hands the plan to
      // the orchestrator; the tasks arrive a moment later (#9). Poll for that
      // short gap so the "Chief is setting up tasks…" state clears by itself.
      const settingUp = (taskRows ?? []).length === 0 && campaign.status === "running"
      setLive({
        id: campaign.id,
        workspaceId: campaign.workspace_id,
        data,
        name: campaign.name,
        goal: campaign.goal ?? "",
        days: parseDays(campaign.plan),
        phases: parseTaskPhases(campaign.plan),
        launch: parseLaunch(campaign.plan),
        status: campaign.status,
        budgetPerDay: Number(campaign.budget_per_day) || 0,
        channels,
        settingUp,
        strategy: parseStrategy(campaign.plan),
      })
      if (settingUp) retry = window.setTimeout(() => void load(), 1000)
    }
    void load()
    // A captured sign-up changes leads.channel_id, so the per-channel
    // "Sign-ups" counter refreshes on the same realtime feed as the leads.
    const unsubscribe = subscribeToTable(client, "leads", () => {
      if (active) void load()
    })
    return () => {
      active = false
      if (retry !== undefined) window.clearTimeout(retry)
      unsubscribe()
    }
  }, [client, openId])

  // Pause switches and channel edits show up without a reload (#17).
  React.useEffect(() => {
    if (!client) return
    const offCampaign = subscribeToTable(client, "campaigns", (event, row) => {
      setLive((current) => {
        if (!current || event === "DELETE" || row.id !== current.id) return current
        return { ...current, name: row.name, status: row.status }
      })
    })
    const offChannels = subscribeToTable(client, "campaign_channels", (event, row) => {
      setLive((current) => {
        if (!current || event === "DELETE" || current.id !== row.campaign_id) return current
        return {
          ...current,
          channels: current.channels.map((channel) =>
            channel.id === row.kind
              ? { ...channel, dbId: row.id, status: row.status === "paused" ? "paused" : "live" }
              : channel,
          ),
        }
      })
    })
    return () => {
      offCampaign()
      offChannels()
    }
  }, [client])

  if (IS_MOCK) return mockOverview(mock)
  return live ?? emptyOverview()
}
