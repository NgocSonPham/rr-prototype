import { describe, expect, it } from "vitest"
import {
  clicksOf,
  deriveFunnel,
  deriveLeadRows,
  deriveReport,
  deriveTopPosts,
  emptyReport,
  formatLeadWhen,
  parseAb,
  parseKpis,
  parsePersonas,
} from "./metrics"
import type { Row } from "@rr/db"

const WS = "11111111-1111-4111-8111-111111111111"
const CAMPAIGN = "33333333-3333-4333-8333-333333333333"
const FB = "44444444-4444-4444-8444-444444444401"
const IG = "44444444-4444-4444-8444-444444444402"
const LANDING = "44444444-4444-4444-8444-444444444403"

function channel(id: string, kind: string, name: string, over: Partial<Row<"campaign_channels">> = {}): Row<"campaign_channels"> {
  return {
    id,
    workspace_id: WS,
    campaign_id: CAMPAIGN,
    kind,
    category: "social",
    name,
    handle: null,
    role: null,
    cadence: null,
    status: "live",
    jobs: [],
    share: 0.3,
    next: null,
    server: null,
    created_at: "2026-12-08T08:00:00Z",
    updated_at: "2026-12-08T08:00:00Z",
    ...over,
  }
}

function daily(
  id: string,
  channelId: string | null,
  day: string,
  reach: number,
  clicks: number | null,
  over: Partial<Row<"metrics_daily">> = {},
): Row<"metrics_daily"> {
  return {
    id,
    workspace_id: WS,
    campaign_id: CAMPAIGN,
    channel_id: channelId,
    day,
    signups: 0,
    reach,
    engagement: 0,
    spend: 0,
    meta: clicks === null ? {} : { clicks },
    created_at: "2026-12-15T08:00:00Z",
    ...over,
  }
}

function lead(
  id: string,
  channelId: string | null,
  contentItemId: string | null,
  createdAt = "2026-12-15T14:02:00Z",
  over: Partial<Row<"leads">> = {},
): Row<"leads"> {
  return {
    id,
    workspace_id: WS,
    campaign_id: CAMPAIGN,
    channel_id: channelId,
    content_item_id: contentItemId,
    name: `Lead ${id}`,
    email: `${id}@example.com`,
    source: "Facebook comment",
    persona: "Ambitious Anh",
    score: 80,
    utm: {},
    consent_at: createdAt,
    created_at: createdAt,
    closer_note: null,
    last_inbound_at: null,
    psid: null,
    stage: "new",
    step: 0,
    agent_id: null,
    conversation_id: null,
    widget_id: null,
    tags: [],
    ...over,
  }
}

function post(id: string, title: string, channelId: string | null, over: Partial<Row<"content_items">> = {}): Row<"content_items"> {
  return {
    id,
    workspace_id: WS,
    campaign_id: CAMPAIGN,
    channel_id: channelId,
    kind: "post",
    status: "published",
    title,
    body: "Body",
    author: "inky",
    meta: {},
    scheduled_at: "2026-12-14T20:30:00Z",
    published_at: null,
    external_id: null,
    permalink: null,
    error: null,
    created_at: "2026-12-13T08:00:00Z",
    updated_at: "2026-12-13T08:00:00Z",
    ...over,
  }
}

describe("clicksOf", () => {
  it("reads clicks from meta, preferring link_clicks", () => {
    expect(clicksOf({ clicks: 12 })).toBe(12)
    expect(clicksOf({ link_clicks: 7, clicks: 12 })).toBe(7)
    expect(clicksOf({})).toBe(0)
    expect(clicksOf(null)).toBe(0)
  })
})

describe("parseKpis / parsePersonas / parseAb", () => {
  const metrics = {
    kpis: [
      { k: "Sign-ups", v: "642", d: "+18% vs last week", goal: "of 2,000" },
      { k: "Reach", v: "48.2k", d: "FB 31k · IG 17k", goal: "" },
    ],
    byPersona: [{ p: "Ambitious Anh", signups: 318, rate: 5.8 }],
    ab: [{ v: "A", reach: 9200, clicks: 412, signups: 96 }],
  }

  it("parses the campaign metrics jsonb", () => {
    expect(parseKpis(metrics)).toHaveLength(2)
    expect(parseKpis(metrics)[0]).toEqual({ k: "Sign-ups", v: "642", d: "+18% vs last week", goal: "of 2,000" })
    expect(parsePersonas(metrics)).toEqual([{ p: "Ambitious Anh", signups: 318, rate: 5.8 }])
    expect(parseAb(metrics)).toEqual([{ v: "A", reach: 9200, clicks: 412, signups: 96 }])
  })

  it("returns empty lists for missing or malformed metrics", () => {
    expect(parseKpis({})).toEqual([])
    expect(parseKpis(null)).toEqual([])
    expect(parsePersonas({ byPersona: "nope" })).toEqual([])
    expect(parseAb({ ab: "nope" })).toEqual([])
  })
})

describe("deriveFunnel", () => {
  const channels = [channel(FB, "facebook", "Facebook Page"), channel(IG, "instagram", "Instagram"), channel(LANDING, "landing", "Landing page")]

  it("sums reach and clicks per channel and counts sign-ups from leads", () => {
    const dailyRows = [
      daily("m1", FB, "2026-12-14", 1000, 40),
      daily("m2", FB, "2026-12-15", 500, 10),
      daily("m3", IG, "2026-12-15", 800, null),
    ]
    const leads = [lead("l1", FB, null), lead("l2", FB, null), lead("l3", IG, null)]
    const rows = deriveFunnel(channels, dailyRows, leads)

    expect(rows.map((r) => [r.kind, r.reach, r.clicks, r.signups])).toEqual([
      ["facebook", 1500, 50, 2],
      ["instagram", 800, 0, 1],
    ])
    expect(rows.every((r) => r.measured)).toBe(true)
  })

  it("keeps a channel with leads but no daily rows, marked unmeasured", () => {
    const rows = deriveFunnel(channels, [], [lead("l1", LANDING, null)])
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: "landing", reach: 0, clicks: 0, signups: 1, measured: false })
  })

  it("leaves out channels with no numbers and ignores campaign-wide daily rows", () => {
    const rows = deriveFunnel(channels, [daily("m1", null, "2026-12-15", 9000, 300)], [])
    expect(rows).toEqual([])
  })
})

describe("deriveTopPosts", () => {
  const channels = [channel(FB, "facebook", "Facebook Page"), channel(IG, "instagram", "Instagram")]

  it("ranks posts by the leads they captured, highest first", () => {
    const items = [post("p1", "Rule 1 card", FB), post("p2", "Carousel", IG), post("p3", "Survey chart", FB)]
    const leads = [lead("l1", FB, "p1"), lead("l2", FB, "p1"), lead("l3", IG, "p2"), lead("l4", FB, null)]
    const rows = deriveTopPosts(items, leads, channels)

    expect(rows.map((r) => [r.title, r.kind, r.channel, r.signups])).toEqual([
      ["Rule 1 card", "facebook", "Facebook Page", 2],
      ["Carousel", "instagram", "Instagram", 1],
    ])
  })

  it("caps the list at five and falls back to the visual for a title", () => {
    const items = Array.from({ length: 7 }, (_, i) => post(`p${i}`, "", FB, { meta: { visual: `Visual ${i}` } }))
    const leads = items.map((item, i) => lead(`l${i}`, FB, item.id))
    const rows = deriveTopPosts(items, leads, channels)
    expect(rows).toHaveLength(5)
    expect(rows[0].title).toBe("Visual 0")
  })
})

describe("formatLeadWhen / deriveLeadRows", () => {
  it("labels today's leads with a time and older ones with the date", () => {
    const now = Date.parse("2026-12-15T16:00:00Z")
    expect(formatLeadWhen("2026-12-15T14:02:00Z", now)).toContain("Today")
    expect(formatLeadWhen("2026-12-14T09:30:00Z", now)).toBe("Dec 14")
    expect(formatLeadWhen(null, now)).toBe("")
  })

  it("lists leads newest first", () => {
    const rows = deriveLeadRows(
      [lead("l1", FB, null, "2026-12-14T09:30:00Z"), lead("l2", FB, null, "2026-12-15T14:02:00Z")],
      Date.parse("2026-12-15T16:00:00Z"),
    )
    expect(rows.map((r) => r.id)).toEqual(["l2", "l1"])
    expect(rows[0].when).toContain("Today")
  })
})

describe("deriveReport", () => {
  it("keeps only the running campaign's rows and its metrics", () => {
    const campaign: Row<"campaigns"> = {
      id: CAMPAIGN,
      workspace_id: WS,
      name: "Book launch · Jan 15",
      goal: "2,000 email sign-ups before Jan 15",
      status: "running",
      phase: "running",
      reply_mode: "approve",
      metrics: { kpis: [{ k: "Sign-ups", v: "642", d: "", goal: "of 2,000" }] },
      plan: {},
      start_date: "2026-12-08",
      end_date: "2027-02-15",
      budget_per_day: 12,
      created_at: "2026-12-08T08:00:00Z",
      updated_at: "2026-12-15T08:00:00Z",
    }
    const other: Row<"campaigns"> = { ...campaign, id: "other", status: "paused", created_at: "2026-12-01T08:00:00Z" }
    const report = deriveReport(
      [other, campaign],
      [channel(FB, "facebook", "Facebook Page")],
      [daily("m1", FB, "2026-12-15", 1000, 40)],
      [lead("l1", FB, "p1")],
      [post("p1", "Rule 1 card", FB)],
      Date.parse("2026-12-15T16:00:00Z"),
    )

    expect(report.kpis).toHaveLength(1)
    expect(report.hasDailyMetrics).toBe(true)
    expect(report.funnel[0]).toMatchObject({ kind: "facebook", reach: 1000, signups: 1 })
    expect(report.topPosts[0]).toMatchObject({ title: "Rule 1 card", signups: 1 })
    expect(report.leads).toHaveLength(1)
  })

  it("has an empty report when there is no campaign", () => {
    const report = deriveReport([], [], [], [], [])
    expect(report.kpis).toEqual([])
    expect(report.funnel).toEqual([])
    expect(report.topPosts).toEqual([])
    expect(report.leads).toEqual([])
    expect(report.hasDailyMetrics).toBe(false)
  })
})

describe("emptyReport", () => {
  it("has no rows and no sample numbers", () => {
    const r = emptyReport()
    expect(r.kpis).toEqual([])
    expect(r.byPersona).toEqual([])
    expect(r.ab).toEqual([])
    expect(r.funnel).toEqual([])
    expect(r.leads).toEqual([])
    expect(r.hasDailyMetrics).toBe(false)
  })
})
