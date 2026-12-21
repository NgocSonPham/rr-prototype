import { describe, expect, it } from "vitest"
import { CAMPAIGN } from "../campaign"
import {
  campaignStatusPatch,
  channelStatusPatch,
  isPausable,
  parseReplyMode,
  pausedBannerText,
  parsePlanSettings,
  planProblem,
  planUpdate,
} from "./campaigns-settings"

const SEEDED_PLAN = {
  title: "Launch plan · The Ten Commandments of Investing",
  days: 69,
  launch: "2027-01-15",
  kpis: [
    { k: "Email sign-ups", v: "2,000", by: "Jan 15" },
    { k: "Pre-orders", v: "500", by: "Jan 22" },
  ],
  phases: [{ name: "Warm-up", when: "Dec 15 – Jan 4", items: [] }],
  budget: { ai: 40, ads: 0 },
}

const CHANGE = {
  title: "Launch plan · The Ten Commandments of Investing",
  days: 75,
  launch: "2027-02-01",
  signupTarget: "2,500",
}

describe("campaignStatusPatch / channelStatusPatch", () => {
  it("pauses and resumes the campaign and one channel", () => {
    expect(campaignStatusPatch(true)).toEqual({ status: "paused" })
    expect(campaignStatusPatch(false)).toEqual({ status: "running" })
    expect(channelStatusPatch(true)).toEqual({ status: "paused" })
    expect(channelStatusPatch(false)).toEqual({ status: "live" })
  })

  it("only running and paused campaigns can be paused or resumed", () => {
    expect(isPausable("running")).toBe(true)
    expect(isPausable("paused")).toBe(true)
    expect(isPausable("completed")).toBe(false)
    expect(isPausable(null)).toBe(false)
  })
})

describe("parsePlanSettings", () => {
  it("reads the title, days, launch date and the email sign-up KPI", () => {
    expect(parsePlanSettings(SEEDED_PLAN)).toEqual({
      title: SEEDED_PLAN.title,
      days: 69,
      launch: "2027-01-15",
      signupTarget: "2,000",
    })
  })

  it("keeps only the date of a timestamp and falls back when the plan is empty", () => {
    expect(parsePlanSettings({ launch: "2027-01-15T09:00:00Z" }).launch).toBe("2027-01-15")
    expect(parsePlanSettings({}).days).toBe(CAMPAIGN.days)
    expect(parsePlanSettings(null).signupTarget).toBe("2,000")
    expect(parsePlanSettings(undefined).launch).toBe("2027-01-15")
  })
})

describe("planUpdate", () => {
  it("saves the budget column and the changed plan keys, keeping the rest", () => {
    const update = planUpdate(SEEDED_PLAN, CHANGE, 18)
    expect(update.budget_per_day).toBe(18)
    const plan = update.plan as Record<string, unknown>
    expect(plan.days).toBe(75)
    expect(plan.launch).toBe("2027-02-01")
    expect(plan.title).toBe(SEEDED_PLAN.title)
    expect(plan.phases).toEqual(SEEDED_PLAN.phases)
    expect(plan.budget).toEqual({ ai: 40, ads: 0 })
    expect(plan.kpis).toEqual([
      { k: "Email sign-ups", v: "2,500", by: "Jan 15" },
      { k: "Pre-orders", v: "500", by: "Jan 22" },
    ])
  })

  it("adds the email sign-up KPI when the plan has none", () => {
    const update = planUpdate({}, CHANGE, 5)
    expect((update.plan as Record<string, unknown>).kpis).toEqual([{ k: "Email sign-ups", v: "2,500" }])
  })

  it("keeps the stored title when the change has none and refuses a bad budget", () => {
    const update = planUpdate(SEEDED_PLAN, { ...CHANGE, title: " " }, -3)
    expect((update.plan as Record<string, unknown>).title).toBe(SEEDED_PLAN.title)
    expect(update.budget_per_day).toBe(0)
  })
})

describe("planProblem", () => {
  it("accepts a filled-in plan", () => {
    expect(planProblem(CHANGE, 12)).toBe("")
  })

  it("explains what is missing", () => {
    expect(planProblem(CHANGE, 0)).toMatch(/Budget/)
    expect(planProblem({ ...CHANGE, days: 0 }, 12)).toMatch(/length/)
    expect(planProblem({ ...CHANGE, days: 2.5 }, 12)).toMatch(/length/)
    expect(planProblem({ ...CHANGE, launch: "" }, 12)).toMatch(/launch date/)
    expect(planProblem({ ...CHANGE, signupTarget: "  " }, 12)).toMatch(/target/)
  })
})

describe("parseReplyMode", () => {
  it("keeps the three modes and falls back to approve", () => {
    expect(parseReplyMode("auto")).toBe("auto")
    expect(parseReplyMode("template_only")).toBe("template_only")
    expect(parseReplyMode("approve")).toBe("approve")
    expect(parseReplyMode(undefined)).toBe("approve")
    expect(parseReplyMode("send_everything")).toBe("approve")
  })
})

describe("pausedBannerText", () => {
  const now = new Date("2026-12-10T12:00:00Z")
  it("says how long ago the campaign was paused", () => {
    expect(pausedBannerText("2026-12-10T11:55:00Z", now)).toBe("Paused since 5 min ago · the crew is not working on this campaign")
    expect(pausedBannerText("2026-12-10T09:00:00Z", now)).toBe("Paused since 3 h ago · the crew is not working on this campaign")
    expect(pausedBannerText("2026-12-08T12:00:00Z", now)).toBe("Paused since 2 d ago · the crew is not working on this campaign")
    expect(pausedBannerText("2026-12-10T12:00:00Z", now)).toBe("Paused since just now · the crew is not working on this campaign")
  })
  it("drops the time when it is unknown", () => {
    expect(pausedBannerText(null, now)).toBe("Paused · the crew is not working on this campaign")
    expect(pausedBannerText("not a date", now)).toBe("Paused · the crew is not working on this campaign")
  })
})
