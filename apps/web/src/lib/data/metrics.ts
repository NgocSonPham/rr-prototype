"use client"

// Results tab data. Three sources, each used for what it holds:
// - `campaigns.metrics` — the weekly headline numbers (KPIs, persona split, A/B test).
// - `metrics_daily` — reach and link clicks per channel; Scout writes it every 6 hours.
// - `leads` — every captured sign-up, with its channel and the post that captured it.
//     The per-channel sign-up count and the top-posts ranking come from here.
// Pure derivations are unit-tested; the hook reads Supabase through the shared
// live-rows plumbing and falls back to the prototype's numbers in mock mode.

import * as React from "react"
import type { Json, Row } from "@rr/db"
import { getClient, IS_MOCK } from "./client"
import { useLiveRows } from "./realtime"
import { LEADS, METRICS } from "../mock"
import { formatClock, formatMonthDay, vnDayKey } from "../time"

export type ReportKpi = { k: string; v: string; d: string; goal: string }
export type PersonaRow = { p: string; signups: number; rate: number }
export type AbRow = { v: string; reach: number; clicks: number; signups: number }

/** One row of the funnel table: a channel and the three steps down it. */
export type ChannelFunnel = {
  channelId: string
  /** `campaign_channels.kind`: facebook, instagram, landing, email. */
  kind: string
  name: string
  reach: number
  clicks: number
  signups: number
  /** False while `metrics_daily` has no row for this channel yet. */
  measured: boolean
}

/** One row of the top-posts list, ranked by the leads the post captured. */
export type TopPost = {
  id: string
  title: string
  /** `campaign_channels.kind` of the post's channel, for the channel mark. */
  kind: string
  channel: string
  signups: number
}

/** One captured lead, in the shape the Results › Leads table shows. */
export type LeadRow = {
  id: string
  name: string
  email: string
  source: string
  persona: string
  score: number
  when: string
}

export type CampaignReport = {
  kpis: ReportKpi[]
  byPersona: PersonaRow[]
  ab: AbRow[]
  funnel: ChannelFunnel[]
  topPosts: TopPost[]
  leads: LeadRow[]
  /** True once `metrics_daily` has at least one row for the campaign. */
  hasDailyMetrics: boolean
}

function isRecord(v: Json | null | undefined): v is Record<string, Json> {
  return typeof v === "object" && v !== null && !Array.isArray(v)
}

function text(v: Json | undefined, fallback = ""): string {
  return typeof v === "string" ? v : fallback
}

function count(v: Json | undefined): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null
}

/** Link clicks live in `metrics_daily.meta` (Scout's Insights sync writes them). */
export function clicksOf(meta: Json | null | undefined): number {
  if (!isRecord(meta)) return 0
  return count(meta.link_clicks) ?? count(meta.clicks) ?? 0
}

/** The KPI cards: `metrics.kpis` rows, ignoring anything malformed. */
export function parseKpis(metrics: Json | null | undefined): ReportKpi[] {
  if (!isRecord(metrics) || !Array.isArray(metrics.kpis)) return []
  return metrics.kpis.filter(isRecord).map((k) => ({
    k: text(k.k),
    v: text(k.v),
    d: text(k.d),
    goal: text(k.goal),
  }))
}

/** The "Sign-ups by persona" bars: `metrics.byPersona`. */
export function parsePersonas(metrics: Json | null | undefined): PersonaRow[] {
  if (!isRecord(metrics) || !Array.isArray(metrics.byPersona)) return []
  return metrics.byPersona
    .filter(isRecord)
    .map((p) => ({ p: text(p.p), signups: count(p.signups) ?? 0, rate: count(p.rate) ?? 0 }))
}

/** The A/B test table: `metrics.ab`. */
export function parseAb(metrics: Json | null | undefined): AbRow[] {
  if (!isRecord(metrics) || !Array.isArray(metrics.ab)) return []
  return metrics.ab.filter(isRecord).map((a) => ({
    v: text(a.v),
    reach: count(a.reach) ?? 0,
    clicks: count(a.clicks) ?? 0,
    signups: count(a.signups) ?? 0,
  }))
}

/**
 * The funnel per channel: reach and link clicks summed from `metrics_daily`,
 * sign-ups counted from the leads that channel captured. Channels with no
 * numbers at all are left out. Sorted by sign-ups, then reach.
 */
export function deriveFunnel(
  channels: readonly Row<"campaign_channels">[],
  daily: readonly Row<"metrics_daily">[],
  leads: readonly Row<"leads">[],
): ChannelFunnel[] {
  const reach = new Map<string, number>()
  const clicks = new Map<string, number>()
  const signups = new Map<string, number>()
  const measured = new Set<string>()

  for (const m of daily) {
    if (!m.channel_id) continue
    measured.add(m.channel_id)
    reach.set(m.channel_id, (reach.get(m.channel_id) ?? 0) + m.reach)
    clicks.set(m.channel_id, (clicks.get(m.channel_id) ?? 0) + clicksOf(m.meta))
  }
  for (const l of leads) {
    if (!l.channel_id) continue
    signups.set(l.channel_id, (signups.get(l.channel_id) ?? 0) + 1)
  }

  return channels
    .map((ch) => ({
      channelId: ch.id,
      kind: ch.kind,
      name: ch.name,
      reach: reach.get(ch.id) ?? 0,
      clicks: clicks.get(ch.id) ?? 0,
      signups: signups.get(ch.id) ?? 0,
      measured: measured.has(ch.id),
    }))
    .filter((row) => row.reach > 0 || row.clicks > 0 || row.signups > 0)
    .sort((a, b) => b.signups - a.signups || b.reach - a.reach || a.name.localeCompare(b.name))
}

/** A post's title: `content_items.title`, else the visual, else the first body line. */
function postTitle(item: Row<"content_items">): string {
  if (item.title) return item.title
  if (isRecord(item.meta) && typeof item.meta.visual === "string") return item.meta.visual
  return item.body?.split("\n")[0] ?? "Post"
}

/**
 * The five posts that captured the most sign-ups, counted from
 * `leads.content_item_id`. Leads with no post (a landing page sign-up) are not
 * ranked. Ties go to the alphabetically first title so the order is stable.
 */
export function deriveTopPosts(
  items: readonly Row<"content_items">[],
  leads: readonly Row<"leads">[],
  channels: readonly Row<"campaign_channels">[],
  limit = 5,
): TopPost[] {
  const byPost = new Map<string, number>()
  for (const l of leads) {
    if (!l.content_item_id) continue
    byPost.set(l.content_item_id, (byPost.get(l.content_item_id) ?? 0) + 1)
  }
  const channelById = new Map<string, Row<"campaign_channels">>(
    channels.map((c): [string, Row<"campaign_channels">] => [c.id, c]),
  )
  const rows: TopPost[] = []
  for (const [id, signups] of byPost) {
    const item = items.find((i) => i.id === id)
    if (!item) continue
    const channel = item.channel_id ? channelById.get(item.channel_id) : undefined
    rows.push({
      id,
      title: postTitle(item),
      kind: channel?.kind ?? "",
      channel: channel?.name ?? "",
      signups,
    })
  }
  return rows
    .sort((a, b) => b.signups - a.signups || a.title.localeCompare(b.title))
    .slice(0, limit)
}

/** "Today 14:02" for today's leads, "Dec 14" for older ones. */
export function formatLeadWhen(iso: string | null, nowMs: number = Date.now()): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  if (vnDayKey(d) === vnDayKey(nowMs)) return `Today ${formatClock(d)}`
  return formatMonthDay(d)
}

/** The leads table, newest first. */
export function deriveLeadRows(leads: readonly Row<"leads">[], nowMs: number = Date.now()): LeadRow[] {
  return [...leads]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((l) => ({
      id: l.id,
      name: l.name ?? "",
      email: l.email ?? "",
      source: l.source ?? "",
      persona: l.persona ?? "",
      score: l.score,
      when: formatLeadWhen(l.created_at, nowMs),
    }))
}

/**
 * The whole Results tab from the five tables. Picks the running campaign (or the
 * newest one) and keeps only that campaign's rows.
 */
export function deriveReport(
  campaigns: readonly Row<"campaigns">[],
  channels: readonly Row<"campaign_channels">[],
  daily: readonly Row<"metrics_daily">[],
  leads: readonly Row<"leads">[],
  items: readonly Row<"content_items">[],
  nowMs: number = Date.now(),
): CampaignReport {
  const campaign =
    campaigns.find((c) => c.status === "running") ??
    [...campaigns].sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ??
    null
  const campaignId = campaign?.id
  const mine = <T extends { campaign_id: string | null }>(rows: readonly T[]): T[] =>
    campaignId ? rows.filter((r) => r.campaign_id === campaignId) : [...rows]

  const campaignChannels = mine(channels)
  const campaignDaily = mine(daily)
  const campaignLeads = mine(leads)
  const campaignItems = mine(items)
  const metrics = campaign?.metrics ?? null

  return {
    kpis: parseKpis(metrics),
    byPersona: parsePersonas(metrics),
    ab: parseAb(metrics),
    funnel: deriveFunnel(campaignChannels, campaignDaily, campaignLeads),
    topPosts: deriveTopPosts(campaignItems, campaignLeads, campaignChannels),
    leads: deriveLeadRows(campaignLeads, nowMs),
    hasDailyMetrics: campaignDaily.length > 0,
  }
}

/**
 * The prototype's Results numbers, for NEXT_PUBLIC_MOCK=1 and while the live
 * rows load. The funnel mirrors the KPI cards (642 sign-ups, 48.2k reach).
 */
export function mockReport(): CampaignReport {
  return {
    kpis: METRICS.kpis,
    byPersona: METRICS.byPersona,
    ab: METRICS.ab,
    funnel: [
      { channelId: "mock-facebook", kind: "facebook", name: "Facebook Page", reach: 31000, clicks: 412, signups: 318, measured: true },
      { channelId: "mock-instagram", kind: "instagram", name: "Instagram", reach: 17200, clicks: 301, signups: 201, measured: true },
      { channelId: "mock-landing", kind: "landing", name: "Landing page", reach: 0, clicks: 0, signups: 123, measured: false },
    ],
    topPosts: [
      { id: "mock-1", title: "Rule 1 card", kind: "facebook", channel: "Facebook Page", signups: 96 },
      { id: "mock-2", title: "Carousel · 5 slides", kind: "instagram", channel: "Instagram", signups: 61 },
      { id: "mock-3", title: "East/West split", kind: "facebook", channel: "Facebook Page", signups: 40 },
      { id: "mock-4", title: "Quote card", kind: "instagram", channel: "Instagram", signups: 25 },
      { id: "mock-5", title: "Survey chart", kind: "facebook", channel: "Facebook Page", signups: 18 },
    ],
    leads: LEADS.map((l) => ({ ...l })),
    hasDailyMetrics: true,
  }
}

/** What a workspace with no campaign data shows: nothing, not sample numbers. */
export function emptyReport(): CampaignReport {
  return { kpis: [], byPersona: [], ab: [], funnel: [], topPosts: [], leads: [], hasDailyMetrics: false }
}

/**
 * Live Results data: the campaign's metrics, daily funnel and leads. Mock mode
 * returns the prototype numbers; live mode is empty until the first fetch resolves.
 */
export function useCampaignReport(): CampaignReport {
  const client = getClient()
  const campaigns = useLiveRows("campaigns")
  const channels = useLiveRows("campaign_channels")
  const daily = useLiveRows("metrics_daily")
  const leads = useLiveRows("leads")
  const items = useLiveRows("content_items")

  const report = React.useMemo(
    () => deriveReport(campaigns.rows, channels.rows, daily.rows, leads.rows, items.rows),
    [campaigns.rows, channels.rows, daily.rows, leads.rows, items.rows],
  )

  const loading =
    campaigns.loading || channels.loading || daily.loading || leads.loading || items.loading
  if (IS_MOCK) return mockReport()
  return !client || loading ? emptyReport() : report
}
