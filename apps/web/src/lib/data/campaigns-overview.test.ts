import { describe, expect, it } from "vitest"
import type { Row } from "@rr/db"
import type { CampaignData } from "./derive"
import {
  applyDailyMetrics,
  countLeadsByChannel,
  mapChannel,
  orderChannels,
  parseDays,
  parseLaunch,
  parseTaskPhases,
  sumDailyMetrics,
} from "./campaigns-overview"

const WS = "11111111-1111-4111-8111-111111111111"
const CAMPAIGN_ID = "33333333-3333-4333-8333-333333333333"

const channelRow: Row<"campaign_channels"> = {
  id: "44444444-4444-4444-8444-444444444401",
  workspace_id: WS,
  campaign_id: CAMPAIGN_ID,
  kind: "facebook",
  category: "social",
  name: "Facebook Page",
  handle: "WorkOptional",
  role: "Publishes and listens",
  cadence: "2 posts a day · 07:30, 20:30",
  status: "live",
  jobs: [
    { text: "Posts", agent: "bea" },
    { text: "Replies to comments", agent: "coco" },
  ],
  share: 0.48,
  next: "20:30 · Ambitious Anh",
  server: "facebook",
  created_at: "2026-12-08T00:00:00Z",
  updated_at: "2026-12-08T00:00:00Z",
}

describe("parseTaskPhases", () => {
  it("reads the phase cards from plan.task_phases", () => {
    const phases = parseTaskPhases({
      task_phases: [
        { name: "Setup", when: "Dec 8 – Dec 14", tasks: ["T1"] },
        { name: "Warm-up", when: "Dec 15 – Jan 4", tasks: ["T7"] },
      ],
    })
    expect(phases).toEqual([
      { name: "Setup", when: "Dec 8 – Dec 14" },
      { name: "Warm-up", when: "Dec 15 – Jan 4" },
    ])
  })

  it("is empty for a plan without task_phases (no prototype phases)", () => {
    expect(parseTaskPhases({})).toEqual([])
  })
})

describe("parseDays / parseLaunch", () => {
  it("reads days and the launch label", () => {
    expect(parseDays({ days: 69 })).toBe(69)
    expect(parseLaunch({ launch: "2027-01-15" })).toBe("Jan 15")
  })

  it("is unknown (0 / empty) when the plan is empty", () => {
    expect(parseDays({})).toBe(0)
    expect(parseLaunch({})).toBe("")
  })
})

describe("mapChannel", () => {
  it("maps a channel row with its jobs, status and attributed sign-ups", () => {
    const ch = mapChannel(channelRow, 2)
    expect(ch.id).toBe("facebook")
    expect(ch.kind).toBe("social")
    expect(ch.name).toBe("Facebook Page")
    expect(ch.status).toBe("live")
    expect(ch.signups).toBe(2)
    expect(ch.jobs).toEqual([
      { text: "Posts", agent: "bea" },
      { text: "Replies to comments", agent: "coco" },
    ])
  })

  it("keeps the capture and email kinds from the DB category", () => {
    expect(mapChannel({ ...channelRow, kind: "landing", category: "capture" }).kind).toBe("capture")
    expect(mapChannel({ ...channelRow, kind: "email", category: "email" }).kind).toBe("email")
    expect(mapChannel({ ...channelRow, status: "paused" }).status).toBe("paused")
  })
})

describe("countLeadsByChannel", () => {
  it("counts leads per channel uuid and ignores leads with no channel", () => {
    const counts = countLeadsByChannel([
      { channel_id: "a" },
      { channel_id: "a" },
      { channel_id: "b" },
      { channel_id: null },
    ])
    expect(counts.get("a")).toBe(2)
    expect(counts.get("b")).toBe(1)
    expect(counts.size).toBe(2)
  })
})

describe("orderChannels", () => {
  it("sorts into the prototype order", () => {
    const ch = (id: string) => ({ ...mapChannel(channelRow), id })
    expect(orderChannels([ch("email"), ch("landing"), ch("facebook"), ch("instagram")]).map((c) => c.id)).toEqual([
      "facebook",
      "instagram",
      "landing",
      "email",
    ])
  })
})

describe("sumDailyMetrics / applyDailyMetrics", () => {
  const base: CampaignData = {
    running: true,
    day: 1,
    signups: 642,
    planned: 75,
    items: [],
    stuck: [],
    spend: 38.4,
    health: "On track",
    phaseIdx: 0,
    personas: [],
    plan: { title: "", phases: [], steps: [], kpis: [], budget: { ai: 0, ads: 0 } },
  }

  it("returns null when there is no daily data", () => {
    expect(sumDailyMetrics([])).toBeNull()
    expect(applyDailyMetrics(base, null)).toBe(base)
  })

  it("sums daily rows and recomputes sign-ups, spend and health", () => {
    const daily = sumDailyMetrics([
      { signups: 20, spend: 1.5 },
      { signups: 30, spend: 2.5 },
    ])
    expect(daily).toEqual({ signups: 50, spend: 4 })
    const item = { id: "1", kind: "question", agent: "inky", title: "", detail: "", due: "", urgency: "today" } as const
    const data = applyDailyMetrics({ ...base, planned: 50, items: [item, item, item] }, daily)
    expect(data.signups).toBe(50)
    expect(data.spend).toBe(4)
    expect(data.health).toBe("At risk")
    expect(applyDailyMetrics({ ...base, planned: 100, day: 10 }, daily).health).toBe("Off track")
    // The first week is set-up: behind pace is not "Off track" yet.
    expect(applyDailyMetrics({ ...base, planned: 100, day: 1 }, daily).health).toBe("On track")
  })
})
