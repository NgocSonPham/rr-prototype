"use client"

// Campaign settings (#17): the pause switches and the plan fields the owner can
// change. Both write the database when Supabase is configured:
// - `campaigns.status` (a paused campaign takes no new task turns),
// - `campaign_channels.status` (a paused channel gets no new posts or replies),
// - `campaigns.plan` + `campaigns.budget_per_day` (the plan the crew works to).
// Mock mode keeps the prototype's local flags.

import * as React from "react"
import type { Json, Row } from "@rr/db"
import { getClient } from "./client"
import { useLiveRows } from "./realtime"
import { CAMPAIGN, CHANNELS } from "../campaign"
import { useStore } from "../store"
import { channelRowFor, type SwitchKind } from "./channel-switches"

export const PAUSED_CAMPAIGN_STATUS = "paused"
export const RUNNING_CAMPAIGN_STATUS = "running"
/** The demo launch date when the plan has none. */
export const DEFAULT_LAUNCH = "2027-01-15"
/** The demo email sign-up target when the plan has none. */
export const DEFAULT_TARGET = "2,000"

/** The pause and plan state of the running campaign. */
export type CampaignSettings = {
  /** `campaigns.id`, or null while the campaign loads. */
  campaignId: string | null
  paused: boolean
  /** When the campaign was paused (the row's updated_at while paused), null when unknown or running. */
  pausedSince: string | null
  budgetPerDay: number
  plan: PlanSettings
  /** null when the campaign has no such channel. */
  isChannelPaused: (channelId: string) => boolean | null
  setPaused: (paused: boolean) => Promise<SettingsResult>
  setChannelPaused: (channelId: string, paused: boolean) => Promise<SettingsResult>
  /** True when the campaign posts to this channel (its row is live). */
  isChannelOn: (kind: string) => boolean
  /** Turn a channel on or off for this campaign; adds its row the first time it is turned on. */
  setChannelEnabled: (kind: SwitchKind, on: boolean) => Promise<SettingsResult>
  savePlan: (plan: PlanSettings, budgetPerDay: number) => Promise<SettingsResult>
  /** How Coco replies to comments (#125). */
  replyMode: ReplyMode
  setReplyMode: (mode: ReplyMode) => Promise<SettingsResult>
}

/** `campaigns.reply_mode`: send safe replies, approve each, or send templates only (#125). */
export type ReplyMode = "auto" | "approve" | "template_only"
export const REPLY_MODE_OPTIONS: { id: ReplyMode; label: string; hint: string }[] = [
  { id: "auto", label: "Auto", hint: "Coco sends safe template replies to questions, interest and praise. Complaints and anything off-template come to you." },
  { id: "approve", label: "Approve each", hint: "Every reply waits in your Inbox until you approve, edit or reject it." },
  { id: "template_only", label: "Templates only", hint: "Only replies from an approved template are sent. Anything else comes to you." },
]

/** The mode in `campaigns.reply_mode`; anything unknown is the safe default. */
export function parseReplyMode(value: string | null | undefined): ReplyMode {
  return value === "auto" || value === "template_only" ? value : "approve"
}

export type PlanSettings = {
  title: string
  days: number
  launch: string
  signupTarget: string
}

export type SettingsResult = { ok: boolean; error?: string }

/** The `campaigns` patch a pause switch writes. */
export function campaignStatusPatch(paused: boolean): { status: "paused" | "running" } {
  return { status: paused ? PAUSED_CAMPAIGN_STATUS : RUNNING_CAMPAIGN_STATUS }
}

/** The `campaign_channels` patch a channel switch writes. */
export function channelStatusPatch(paused: boolean): { status: "paused" | "live" } {
  return { status: paused ? "paused" : "live" }
}

/** The banner under a paused campaign's header; no time when the moment is unknown. */
export function pausedBannerText(since: string | null, now: Date = new Date()): string {
  const t = since ? new Date(since).getTime() : NaN
  let when = ""
  if (!Number.isNaN(t)) {
    const mins = Math.max(0, Math.round((now.getTime() - t) / 60000))
    when = mins < 1 ? "just now" : mins < 60 ? `${mins} min ago` : mins < 1440 ? `${Math.floor(mins / 60)} h ago` : `${Math.floor(mins / 1440)} d ago`
  }
  return `${when ? `Paused since ${when}` : "Paused"} · the crew is not working on this campaign`
}

/** Only a running or paused campaign has anything to pause. */
export function isPausable(status: string | null | undefined): boolean {
  return status === RUNNING_CAMPAIGN_STATUS || status === PAUSED_CAMPAIGN_STATUS
}

function isRecord(value: Json | null | undefined): value is Record<string, Json> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function text(value: Json | undefined): string {
  return typeof value === "string" ? value : ""
}

/** "2027-01-15" (or a longer timestamp) → "2027-01-15", else the demo date. */
function parseLaunch(value: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value)
  return match ? match[1] : DEFAULT_LAUNCH
}

/** The email sign-up KPI's target, e.g. "2,000". */
function signupTargetOf(kpis: Json[]): string {
  const kpi = kpis.filter(isRecord).find((entry) => text(entry.k) === "Email sign-ups")
  const value = kpi ? text(kpi.v) : ""
  return value || DEFAULT_TARGET
}

/** The plan keys the Settings tab edits, from `campaigns.plan`. */
export function parsePlanSettings(plan: Json | null | undefined): PlanSettings {
  const record = isRecord(plan) ? plan : {}
  const days = typeof record.days === "number" && record.days > 0 ? Math.round(record.days) : CAMPAIGN.days
  return {
    title: text(record.title) || "Launch plan",
    days,
    launch: parseLaunch(text(record.launch)),
    signupTarget: signupTargetOf(Array.isArray(record.kpis) ? record.kpis : []),
  }
}

/**
 * The `campaigns` patch for a plan change: the budget column plus the changed
 * plan keys, keeping every other key (phases, budget split, extra KPIs).
 */
export function planUpdate(
  plan: Json | null | undefined,
  change: PlanSettings,
  budgetPerDay: number,
): { budget_per_day: number; plan: Json } {
  const base = isRecord(plan) ? plan : {}
  const kpis = Array.isArray(base.kpis) ? base.kpis.filter(isRecord) : []
  const target = change.signupTarget.trim() || DEFAULT_TARGET
  const emailIndex = kpis.findIndex((kpi) => text(kpi.k) === "Email sign-ups")
  const nextKpis =
    emailIndex === -1
      ? [...kpis, { k: "Email sign-ups", v: target }]
      : kpis.map((kpi, index) => (index === emailIndex ? { ...kpi, v: target } : kpi))
  const days = Number.isFinite(change.days) && change.days > 0 ? Math.round(change.days) : 1
  return {
    budget_per_day: Number.isFinite(budgetPerDay) && budgetPerDay > 0 ? budgetPerDay : 0,
    plan: {
      ...base,
      title: change.title.trim() || text(base.title) || "Launch plan",
      days,
      launch: parseLaunch(change.launch),
      kpis: nextKpis,
    },
  }
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

/** Empty when the plan form may be saved, else the sentence to show under it. */
export function planProblem(
  change: Pick<PlanSettings, "days" | "launch" | "signupTarget">,
  budgetPerDay: number,
): string {
  if (!Number.isFinite(budgetPerDay) || budgetPerDay <= 0) return "Budget per day must be more than $0."
  if (!Number.isInteger(change.days) || change.days <= 0) return "Campaign length must be a whole number of days."
  if (!/^\d{4}-\d{2}-\d{2}$/.test(change.launch)) return "Pick a launch date."
  if (!change.signupTarget.trim()) return "Add the email sign-up target."
  return ""
}

const MOCK_PLAN: PlanSettings = parsePlanSettings(null)

/**
 * The running campaign's pause switches and plan fields. Live from Supabase
 * when configured (a just-clicked switch wins until the write lands); the
 * prototype's local flags in mock mode.
 */
export function useCampaignSettings(): CampaignSettings {
  const client = getClient()
  const { rows: campaigns } = useLiveRows("campaigns")
  const { rows: channels } = useLiveRows("campaign_channels")
  const { paused: mockPaused, setPaused: setMockPaused, channelsOff, toggleChannel } = useStore()

  const campaign = React.useMemo(
    () => [...campaigns].sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null,
    [campaigns],
  )
  const campaignId = campaign?.id ?? null

  const [status, setStatus] = React.useState<string | null>(null)
  const [overrides, setOverrides] = React.useState<Record<string, "live" | "paused">>({})
  const [planState, setPlanState] = React.useState<PlanSettings | null>(null)
  const [budget, setBudget] = React.useState<number | null>(null)
  const [modeState, setModeState] = React.useState<ReplyMode | null>(null)
  // The moment this tab paused it (mock mode, or before realtime brings the row back).
  const [pausedAt, setPausedAt] = React.useState<string | null>(null)

  const live = Boolean(client)
  const paused = live ? (status ?? campaign?.status) === PAUSED_CAMPAIGN_STATUS : mockPaused
  const plan = live ? (planState ?? parsePlanSettings(campaign?.plan)) : (planState ?? MOCK_PLAN)
  const budgetPerDay = live
    ? (budget ?? Number(campaign?.budget_per_day ?? 0))
    : (budget ?? CAMPAIGN.budgetPerDay)

  const replyMode = modeState ?? parseReplyMode(live ? campaign?.reply_mode : null)

  const setReplyMode = React.useCallback(
    async (next: ReplyMode): Promise<SettingsResult> => {
      const previous = modeState
      setModeState(next)
      if (!live) return { ok: true }
      if (!campaignId) {
        setModeState(previous)
        return { ok: false, error: "The campaign is still loading." }
      }
      try {
        const { error } = await client!
          .from("campaigns")
          .update({ reply_mode: next, updated_at: new Date().toISOString() })
          .eq("id", campaignId)
        if (error) throw new Error(error.message)
        return { ok: true }
      } catch (caught) {
        setModeState(previous)
        return { ok: false, error: messageOf(caught, "Could not change the reply mode.") }
      }
    },
    [client, live, campaignId, modeState],
  )

  const campaignChannels = React.useMemo(
    () => channels.filter((row) => row.campaign_id === campaignId),
    [channels, campaignId],
  )

  const isChannelPaused = React.useCallback(
    (channelId: string): boolean | null => {
      if (!live) return channelsOff.includes(channelId)
      const row = campaignChannels.find((channel) => channel.kind === channelId)
      if (!row) return null
      return (overrides[channelId] ?? row.status) === "paused"
    },
    [live, channelsOff, campaignChannels, overrides],
  )

  const setPaused = React.useCallback(
    async (next: boolean): Promise<SettingsResult> => {
      setPausedAt(next ? new Date().toISOString() : null)
      if (!live) {
        setMockPaused(next)
        return { ok: true }
      }
      if (!campaignId) return { ok: false, error: "The campaign is still loading." }
      if (campaign && !isPausable(campaign.status)) {
        return { ok: false, error: `A ${campaign.status} campaign cannot be paused.` }
      }
      const previous = status
      setStatus(campaignStatusPatch(next).status)
      try {
        const { error } = await client!
          .from("campaigns")
          .update({ ...campaignStatusPatch(next), updated_at: new Date().toISOString() })
          .eq("id", campaignId)
        if (error) throw new Error(error.message)
        return { ok: true }
      } catch (caught) {
        setStatus(previous)
        return { ok: false, error: messageOf(caught, "Could not change the campaign status.") }
      }
    },
    [client, live, campaignId, campaign, status, setMockPaused],
  )

  const setChannelPaused = React.useCallback(
    async (channelId: string, next: boolean): Promise<SettingsResult> => {
      if (!live) {
        if (channelsOff.includes(channelId) !== next) toggleChannel(channelId)
        return { ok: true }
      }
      const row = campaignChannels.find((channel) => channel.kind === channelId)
      if (!row) return { ok: false, error: `The campaign has no ${channelId} channel.` }
      const previous = overrides[channelId]
      setOverrides((current) => ({ ...current, [channelId]: channelStatusPatch(next).status }))
      try {
        const { error } = await client!
          .from("campaign_channels")
          .update({ ...channelStatusPatch(next), updated_at: new Date().toISOString() })
          .eq("id", row.id)
        if (error) throw new Error(error.message)
        return { ok: true }
      } catch (caught) {
        setOverrides((current) => {
          const rest = { ...current }
          delete rest[channelId]
          return previous === undefined ? rest : { ...rest, [channelId]: previous }
        })
        return { ok: false, error: messageOf(caught, `Could not change ${row.name}.`) }
      }
    },
    [client, live, campaignChannels, overrides, channelsOff, toggleChannel],
  )

  const isChannelOn = React.useCallback(
    (kind: string): boolean => {
      if (!live) return CHANNELS.some((channel) => channel.id === kind) && !channelsOff.includes(kind)
      const row = campaignChannels.find((channel) => channel.kind === kind)
      return row ? (overrides[kind] ?? row.status) === "live" : overrides[kind] === "live"
    },
    [live, channelsOff, campaignChannels, overrides],
  )

  const setChannelEnabled = React.useCallback(
    async (kind: SwitchKind, on: boolean): Promise<SettingsResult> => {
      const row = live ? campaignChannels.find((channel) => channel.kind === kind) : undefined
      if (!live || row) return await setChannelPaused(kind, !on)
      if (!on) return { ok: true }
      if (!campaign) return { ok: false, error: "The campaign is still loading." }
      setOverrides((current) => ({ ...current, [kind]: "live" }))
      try {
        const { error } = await client!
          .from("campaign_channels")
          .upsert(
            { workspace_id: campaign.workspace_id, campaign_id: campaign.id, ...channelRowFor(kind), status: "live", updated_at: new Date().toISOString() },
            { onConflict: "campaign_id,kind" },
          )
        if (error) throw new Error(error.message)
        return { ok: true }
      } catch (caught) {
        setOverrides((current) => {
          const rest = { ...current }
          delete rest[kind]
          return rest
        })
        return { ok: false, error: messageOf(caught, `Could not turn on ${channelRowFor(kind).name}.`) }
      }
    },
    [client, live, campaign, campaignChannels, setChannelPaused],
  )

  const savePlan = React.useCallback(
    async (change: PlanSettings, nextBudget: number): Promise<SettingsResult> => {
      if (!live) {
        setPlanState(change)
        setBudget(nextBudget)
        return { ok: true }
      }
      if (!campaignId) return { ok: false, error: "The campaign is still loading." }
      const update = planUpdate(campaign?.plan, change, nextBudget)
      setPlanState(change)
      setBudget(update.budget_per_day)
      try {
        const { error } = await client!
          .from("campaigns")
          .update({ ...update, updated_at: new Date().toISOString() })
          .eq("id", campaignId)
        if (error) throw new Error(error.message)
        return { ok: true }
      } catch (caught) {
        setPlanState(null)
        setBudget(null)
        return { ok: false, error: messageOf(caught, "Could not save the plan.") }
      }
    },
    [client, live, campaignId, campaign?.plan],
  )

  const pausedSince = paused ? (pausedAt ?? (live && campaign?.status === PAUSED_CAMPAIGN_STATUS ? campaign.updated_at : null)) : null

  return {
    campaignId,
    paused,
    pausedSince,
    budgetPerDay,
    plan,
    isChannelPaused,
    setPaused,
    setChannelPaused,
    isChannelOn,
    setChannelEnabled,
    savePlan,
    replyMode,
    setReplyMode,
  }
}

export type CampaignSettingsCampaign = Row<"campaigns">
