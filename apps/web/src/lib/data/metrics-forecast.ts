"use client"

// Forecast for the Overview KPI card: how many sign-ups a day are needed to hit
// the campaign goal, the pace of the last seven days, and where that pace lands
// at launch. The campaign health pill follows the projection.
//
// The seven-day pace prefers `metrics_daily` (the authoritative daily table).
// `leads` are the fallback while the daily sync has not written any rows, which
// is the seeded demo's state. Every helper is pure and exported for the unit
// tests.

import { useOpenCampaignId } from "./open-campaign"
import * as React from "react"
import type { Json } from "@rr/db"
import { getClient, IS_MOCK } from "./client"
import type { CampaignData } from "./derive"

export const DEFAULT_SIGNUP_GOAL = 2000
export const PACE_WINDOW_DAYS = 7

export type ForecastHealth = "On track" | "At risk" | "Off track"

export type CampaignForecast = {
  /** Sign-up goal from `plan.kpis` ("Email sign-ups"); 2,000 otherwise. */
  goal: number
  /** The goal deadline as the plan labels it, e.g. "Jan 15". */
  by: string
  /** The day the forecast is computed from: today, or the newest data point. */
  asOf: string
  /** Whole days from `asOf` to launch, never negative. */
  daysLeft: number
  /** Sign-ups still missing, spread over `daysLeft`. */
  neededPerDay: number
  /** Sign-ups per day over the seven days ending on `asOf`. */
  pacePerDay: number
  /** Where `pacePerDay` lands at launch. */
  projected: number
  health: ForecastHealth
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const DAY_MS = 86_400_000

function isRecord(v: Json | null | undefined): v is Record<string, Json> {
  return typeof v === "object" && v !== null && !Array.isArray(v)
}

/** The `YYYY-MM-DD` part of an ISO timestamp or date, or null. */
export function isoDay(v: string | null | undefined): string | null {
  if (!v) return null
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})/)
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null
}

function addDays(day: string, delta: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + delta * DAY_MS).toISOString().slice(0, 10)
}

/** Goal, deadline label and ISO launch date from the campaign plan. */
export function parseSignupGoal(plan: Json): { goal: number; by: string; launch: string | null } {
  let goal = DEFAULT_SIGNUP_GOAL
  let by = "Jan 15"
  let launch: string | null = null
  if (isRecord(plan)) {
    launch = isoDay(typeof plan.launch === "string" ? plan.launch : null)
    const kpis = Array.isArray(plan.kpis) ? plan.kpis : []
    const kpi = kpis.find((k) => isRecord(k) && k.k === "Email sign-ups")
    if (isRecord(kpi)) {
      const digits = typeof kpi.v === "string" ? kpi.v.replace(/[^\d]/g, "") : ""
      const n = parseInt(digits, 10)
      if (Number.isFinite(n) && n > 0) goal = n
      if (typeof kpi.by === "string" && kpi.by) by = kpi.by
    }
  }
  return { goal, by, launch }
}

/** True when the plan sets an "Email sign-ups" target; without one there is nothing to forecast. */
export function hasSignupGoal(plan: Json): boolean {
  if (!isRecord(plan) || !Array.isArray(plan.kpis)) return false
  const kpi = plan.kpis.find((k) => isRecord(k) && k.k === "Email sign-ups")
  return isRecord(kpi) && typeof kpi.v === "string" && /\d/.test(kpi.v)
}

/** Total sign-ups the campaign row carries in `metrics.kpis` (the #11 rule). */
export function parseCampaignSignups(metrics: Json): number {
  if (!isRecord(metrics) || !Array.isArray(metrics.kpis)) return 0
  for (const k of metrics.kpis) {
    if (isRecord(k) && k.k === "Sign-ups" && typeof k.v === "string") {
      const n = parseInt(k.v.replace(/[^\d]/g, ""), 10)
      if (!Number.isNaN(n)) return n
    }
  }
  return 0
}

/** Sum of the daily rows, or null while `metrics_daily` has none. */
export function sumDailySignups(rows: { signups: number }[]): number | null {
  if (rows.length === 0) return null
  return rows.reduce((sum, r) => sum + Number(r.signups || 0), 0)
}

/**
 * The newest day the data describes: today, or a lead/daily row from the seed
 * snapshot that is ahead of the clock. The demo seed is dated 2026-12-15 while
 * the machine clock is earlier, so a plain wall-clock window would ignore every
 * seeded sign-up.
 */
export function latestDataDay(now: Date, ...timestamps: (string | null | undefined)[]): string {
  let latest = now.toISOString().slice(0, 10)
  for (const raw of timestamps) {
    const day = isoDay(raw)
    if (day && day > latest) latest = day
  }
  return latest
}

/** First day of the seven-day window ending on `asOf` (inclusive). */
export function paceWindowStart(asOf: string, days = PACE_WINDOW_DAYS): string {
  return addDays(asOf, -(days - 1))
}

function inWindow(day: string, asOf: string, days = PACE_WINDOW_DAYS): boolean {
  return day >= paceWindowStart(asOf, days) && day <= asOf
}

/** Average daily sign-ups from `metrics_daily` over the window ending `asOf`. */
export function paceFromDaily(rows: { day: string; signups: number }[], asOf: string): number {
  const total = rows
    .filter((r) => {
      const day = isoDay(r.day)
      return day !== null && inWindow(day, asOf)
    })
    .reduce((sum, r) => sum + Number(r.signups || 0), 0)
  return total / PACE_WINDOW_DAYS
}

/** Average daily sign-ups from captured leads over the window ending `asOf`. */
export function paceFromLeads(leads: { created_at: string }[], asOf: string): number {
  let count = 0
  for (const lead of leads) {
    const day = isoDay(lead.created_at)
    if (day && inWindow(day, asOf)) count += 1
  }
  return count / PACE_WINDOW_DAYS
}

/** Projection health: on track at goal, at risk from 80% of it, else off track. */
export function healthFromProjection(projected: number, goal: number): ForecastHealth {
  if (projected >= goal) return "On track"
  if (projected >= goal * 0.8) return "At risk"
  return "Off track"
}

/** "Jan 15" → the next such day on or after `asOf` (the plan fallback). */
export function launchDayFor(by: string, asOf: string): string | null {
  const m = by.match(/^([A-Za-z]{3})[a-z]*\s+(\d{1,2})$/)
  if (!m) return null
  const month = MONTHS.findIndex((name) => name.toLowerCase() === m[1].toLowerCase())
  const day = Number(m[2])
  if (month === -1 || day < 1 || day > 31) return null
  const year = Number(asOf.slice(0, 4))
  let candidate = new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10)
  if (candidate < asOf) candidate = new Date(Date.UTC(year + 1, month, day)).toISOString().slice(0, 10)
  return candidate
}

/** Days between two `YYYY-MM-DD` days, never negative. */
export function daysBetween(asOf: string, launch: string): number {
  return Math.max(0, Math.round((Date.parse(`${launch}T00:00:00Z`) - Date.parse(`${asOf}T00:00:00Z`)) / DAY_MS))
}

/** Assemble the forecast from already-known numbers. */
export function buildForecast(input: {
  signups: number
  goal: number
  by: string
  launch: string | null
  asOf: string
  pacePerDay: number
}): CampaignForecast {
  const launch = isoDay(input.launch) ?? launchDayFor(input.by, input.asOf)
  const daysLeft = launch ? daysBetween(input.asOf, launch) : 0
  const remaining = Math.max(0, input.goal - input.signups)
  const neededPerDay = remaining === 0 ? 0 : daysLeft > 0 ? Math.ceil(remaining / daysLeft) : remaining
  const projected = Math.round(input.signups + input.pacePerDay * daysLeft)
  return {
    goal: input.goal,
    by: input.by,
    asOf: input.asOf,
    daysLeft,
    neededPerDay,
    pacePerDay: input.pacePerDay,
    projected,
    // No sign-ups and no pace yet (a campaign's first days): nothing to judge, so not "Off track".
    health: input.signups === 0 && input.pacePerDay === 0 ? "On track" : healthFromProjection(projected, input.goal),
  }
}

/** The whole forecast from one campaign row plus its leads and daily metrics. */
export function forecastFromRows(input: {
  metrics: Json
  plan: Json
  updatedAt?: string | null
  leads: { created_at: string }[]
  daily: { day: string; signups: number }[]
  now?: Date
}): CampaignForecast {
  const { goal, by, launch } = parseSignupGoal(input.plan)
  const signups = sumDailySignups(input.daily) ?? parseCampaignSignups(input.metrics)
  const asOf = latestDataDay(
    input.now ?? new Date(),
    input.updatedAt,
    ...input.leads.map((l) => l.created_at),
    ...input.daily.map((d) => d.day),
  )
  const pacePerDay = input.daily.length > 0 ? paceFromDaily(input.daily, asOf) : paceFromLeads(input.leads, asOf)
  return buildForecast({ signups, goal, by, launch, asOf, pacePerDay })
}

/** The mock campaign's own simulated pace (75 sign-ups a day) as a forecast. */
export function mockForecast(data: CampaignData, now: Date = new Date()): CampaignForecast {
  const pacePerDay = data.running && data.day > 0 ? data.planned / data.day : 0
  return buildForecast({
    signups: data.signups,
    goal: DEFAULT_SIGNUP_GOAL,
    by: "Jan 15",
    launch: null,
    asOf: now.toISOString().slice(0, 10),
    pacePerDay,
  })
}

/**
 * The same forecast for the live campaign: one campaign row, its leads
 * (`created_at`) and its daily metrics, or null while the first fetch runs.
 * Mock mode follows the prototype's simulated pace.
 */
export function useCampaignForecast(mock: CampaignData): CampaignForecast | null {
  const client = getClient()
  const openId = useOpenCampaignId()
  const [live, setLive] = React.useState<CampaignForecast | null>(null)

  React.useEffect(() => {
    if (!client) return
    let active = true
    void (async () => {
      const pick = client.from("campaigns").select("id, metrics, plan, updated_at")
      const { data: campaigns } = await (openId ? pick.eq("id", openId) : pick.order("created_at", { ascending: false }).limit(1))
      const campaign = campaigns?.[0] ?? null
      if (!active) return
      // No sign-up target in the plan (e.g. a content page): no made-up goal.
      if (!campaign || !hasSignupGoal(campaign.plan)) {
        setLive(null)
        return
      }
      const [{ data: leads }, { data: daily }] = await Promise.all([
        client.from("leads").select("created_at").eq("campaign_id", campaign.id),
        client.from("metrics_daily").select("day, signups").eq("campaign_id", campaign.id),
      ])
      if (!active) return
      setLive(
        forecastFromRows({
          metrics: campaign.metrics,
          plan: campaign.plan,
          updatedAt: campaign.updated_at,
          leads: leads ?? [],
          daily: daily ?? [],
        }),
      )
    })()
    return () => {
      active = false
    }
  }, [client, openId])

  if (IS_MOCK || !client) return mockForecast(mock)
  return live
}
