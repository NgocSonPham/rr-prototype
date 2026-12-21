import { describe, expect, it } from "vitest"
import type { CampaignData } from "./derive"
import {
  buildForecast,
  daysBetween,
  forecastFromRows,
  healthFromProjection,
  latestDataDay,
  launchDayFor,
  mockForecast,
  paceFromDaily,
  paceFromLeads,
  parseCampaignSignups,
  parseSignupGoal,
  sumDailySignups,
} from "./metrics-forecast"

// The seeded "Book launch · Jan 15" campaign (supabase/seed.sql): the campaign
// row carries 642 sign-ups, the plan targets 2,000 by Jan 15, and the leads
// table holds five captured sign-ups on Dec 14–15. metrics_daily is empty.
const SEEDED_PLAN = {
  title: "Launch plan · The Ten Commandments of Investing",
  kpis: [
    { k: "Email sign-ups", v: "2,000", by: "Jan 15" },
    { k: "Pre-orders", v: "500", by: "Jan 22" },
  ],
  days: 69,
  launch: "2027-01-15",
}

const SEEDED_METRICS = {
  kpis: [
    { k: "Sign-ups", v: "642", d: "+18% vs last week", goal: "of 2,000" },
    { k: "Reach", v: "48.2k", d: "FB 31k · IG 17k", goal: "" },
  ],
}

const SEEDED_LEADS = [
  { created_at: "2026-12-15T14:02:00+00:00" },
  { created_at: "2026-12-15T13:40:00+00:00" },
  { created_at: "2026-12-15T11:15:00+00:00" },
  { created_at: "2026-12-14T09:30:00+00:00" },
  { created_at: "2026-12-14T15:20:00+00:00" },
]

const MOCK_CAMPAIGN: CampaignData = {
  running: true,
  day: 2,
  signups: 200,
  planned: 150,
  items: [],
  stuck: [],
  spend: 4,
  health: "On track",
  phaseIdx: 0,
  personas: [],
  plan: { title: "", phases: [], steps: [], kpis: [], budget: { ai: 0, ads: 0 } },
}

describe("parseSignupGoal", () => {
  it("reads the goal, deadline and launch date from the seeded plan", () => {
    expect(parseSignupGoal(SEEDED_PLAN)).toEqual({ goal: 2000, by: "Jan 15", launch: "2027-01-15" })
  })

  it("falls back to 2,000 by Jan 15 when the plan is missing", () => {
    expect(parseSignupGoal({})).toEqual({ goal: 2000, by: "Jan 15", launch: null })
  })
})

describe("campaign sign-ups", () => {
  it("reads the total from metrics.kpis", () => {
    expect(parseCampaignSignups(SEEDED_METRICS)).toBe(642)
    expect(parseCampaignSignups({})).toBe(0)
  })

  it("sums daily rows and returns null while there are none", () => {
    expect(sumDailySignups([])).toBeNull()
    expect(sumDailySignups([{ signups: 20 }, { signups: 30 }])).toBe(50)
  })
})

describe("latestDataDay", () => {
  it("follows a seed snapshot that is ahead of the clock", () => {
    expect(
      latestDataDay(new Date("2026-12-09T00:00:00Z"), "2026-12-15T08:00:00+00:00", ...SEEDED_LEADS.map((l) => l.created_at)),
    ).toBe("2026-12-15")
  })

  it("stays on today when the data is older", () => {
    expect(latestDataDay(new Date("2027-01-01T00:00:00Z"), "2026-12-15T14:02:00+00:00")).toBe("2027-01-01")
  })
})

describe("seven-day pace", () => {
  it("counts the five seeded leads over the seven days ending Dec 15", () => {
    expect(paceFromLeads(SEEDED_LEADS, "2026-12-15")).toBeCloseTo(5 / 7)
  })

  it("ignores leads and daily rows outside the window", () => {
    const leads = [{ created_at: "2026-12-08T23:59:00+00:00" }, { created_at: "2026-12-09T00:00:00+00:00" }]
    expect(paceFromLeads(leads, "2026-12-15")).toBeCloseTo(1 / 7)
    expect(paceFromDaily([{ day: "2026-12-08", signups: 100 }, { day: "2026-12-09", signups: 20 }], "2026-12-15")).toBeCloseTo(20 / 7)
  })

  it("sums every sign-up in the daily window", () => {
    expect(paceFromDaily([{ day: "2026-12-15", signups: 15 }, { day: "2026-12-14", signups: 20 }], "2026-12-15")).toBe(5)
  })
})

describe("launch math", () => {
  it("parses the plan label and counts whole days", () => {
    expect(launchDayFor("Jan 15", "2026-12-15")).toBe("2027-01-15")
    expect(launchDayFor("Dec 20", "2026-12-15")).toBe("2026-12-20")
    expect(daysBetween("2026-12-15", "2027-01-15")).toBe(31)
    expect(daysBetween("2027-01-16", "2027-01-15")).toBe(0)
  })
})

describe("healthFromProjection", () => {
  it("is on track at the goal and at risk from 80% of it", () => {
    expect(healthFromProjection(2000, 2000)).toBe("On track")
    expect(healthFromProjection(2100, 2000)).toBe("On track")
    expect(healthFromProjection(1600, 2000)).toBe("At risk")
    expect(healthFromProjection(1640, 2000)).toBe("At risk")
    expect(healthFromProjection(1599, 2000)).toBe("Off track")
  })
})

describe("forecastFromRows on the seeded data", () => {
  const forecast = forecastFromRows({
    metrics: SEEDED_METRICS,
    plan: SEEDED_PLAN,
    updatedAt: "2026-12-15T08:00:00+00:00",
    leads: SEEDED_LEADS,
    daily: [],
    now: new Date("2026-12-09T00:00:00Z"),
  })

  it("uses the seed snapshot as the forecast day", () => {
    expect(forecast.asOf).toBe("2026-12-15")
    expect(forecast.daysLeft).toBe(31)
  })

  it("needs 44 sign-ups a day to reach 2,000 by Jan 15", () => {
    expect(forecast.goal).toBe(2000)
    expect(forecast.by).toBe("Jan 15")
    expect(forecast.neededPerDay).toBe(44)
  })

  it("projects 664 at launch from the 0.7/day pace of the seeded leads", () => {
    expect(forecast.pacePerDay).toBeCloseTo(5 / 7)
    expect(forecast.projected).toBe(664)
    expect(forecast.health).toBe("Off track")
  })
})

describe("forecastFromRows with metrics_daily", () => {
  const daily = Array.from({ length: 8 }, (_, i) => ({
    day: `2026-12-${String(8 + i).padStart(2, "0")}`,
    signups: i === 0 ? 100 : 20,
  }))

  it("takes the total and the pace from the daily rows, not the campaign kpis", () => {
    const forecast = forecastFromRows({
      metrics: SEEDED_METRICS,
      plan: SEEDED_PLAN,
      updatedAt: "2026-12-15T08:00:00+00:00",
      leads: SEEDED_LEADS,
      daily,
      now: new Date("2026-12-09T00:00:00Z"),
    })
    // 240 total (Dec 8 included), 20/day pace (Dec 9–15 only), 31 days left.
    expect(forecast.pacePerDay).toBe(20)
    expect(forecast.projected).toBe(860)
    expect(forecast.neededPerDay).toBe(57)
  })
})

describe("buildForecast edge cases", () => {
  it("needs nothing once the goal is met", () => {
    const forecast = buildForecast({ signups: 2100, goal: 2000, by: "Jan 15", launch: "2027-01-15", asOf: "2026-12-15", pacePerDay: 30 })
    expect(forecast.neededPerDay).toBe(0)
    expect(forecast.health).toBe("On track")
  })

  it("keeps the projection at the current total after launch", () => {
    const forecast = buildForecast({ signups: 900, goal: 2000, by: "Jan 15", launch: "2027-01-15", asOf: "2027-01-20", pacePerDay: 30 })
    expect(forecast.daysLeft).toBe(0)
    expect(forecast.projected).toBe(900)
    expect(forecast.neededPerDay).toBe(1100)
    expect(forecast.health).toBe("Off track")
  })
})

describe("mockForecast", () => {
  it("uses the prototype's simulated 75 sign-ups a day", () => {
    const forecast = mockForecast(MOCK_CAMPAIGN, new Date("2026-12-09T12:00:00Z"))
    expect(forecast.asOf).toBe("2026-12-09")
    expect(forecast.daysLeft).toBe(37)
    expect(forecast.pacePerDay).toBe(75)
    expect(forecast.projected).toBe(2975)
    expect(forecast.health).toBe("On track")
  })
})
