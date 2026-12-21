import { describe, expect, it } from "vitest"
import type { ChannelRef, ContentRef, LeadRow } from "./leads-core"
import {
  channelKindFor,
  cleanUtm,
  leadSource,
  leadViews,
  mapLead,
  normalizeEmail,
  pickChannel,
  pickContentItem,
  relativeWhen,
} from "./leads-core"

const CHANNELS: ChannelRef[] = [
  { id: "ch-fb", kind: "facebook", category: "social" },
  { id: "ch-ig", kind: "instagram", category: "social" },
  { id: "ch-site", kind: "landing", category: "capture" },
  { id: "ch-mail", kind: "email", category: "email" },
]

const ITEMS: ContentRef[] = [
  { id: "11111111-1111-4111-8111-111111111111", title: "Rule 1 card", external_id: "rule-1-card" },
  { id: "22222222-2222-4222-8222-222222222222", title: "Free chapter", external_id: "free-chapter" },
]

// Times in Vietnam time (+07:00): the app shows every time in Asia/Ho_Chi_Minh, whatever the machine zone.
const NOW = new Date("2026-12-15T14:30:00+07:00")

function lead(overrides: Partial<LeadRow>): LeadRow {
  return {
    id: "lead-1",
    name: "Bao Nguyen",
    email: "bao@example.com",
    source: "Website · free chapter",
    persona: null,
    score: 0,
    created_at: NOW.toISOString(),
    ...overrides,
  }
}

describe("normalizeEmail", () => {
  it("trims and lowercases a valid address", () => {
    expect(normalizeEmail("  Bao@Example.COM ")).toBe("bao@example.com")
  })

  it("rejects empty, malformed and over-long values", () => {
    expect(normalizeEmail("")).toBeNull()
    expect(normalizeEmail("nope")).toBeNull()
    expect(normalizeEmail("a@b")).toBeNull()
    expect(normalizeEmail(42)).toBeNull()
    expect(normalizeEmail(`${"a".repeat(250)}@example.com`)).toBeNull()
  })
})

describe("cleanUtm", () => {
  it("reads the flat utm_* names the sandbox URL carries", () => {
    expect(
      cleanUtm({
        utm_source: "facebook",
        utm_medium: "social",
        utm_campaign: "free-chapter",
        utm_content: "rule-1-card",
        utm_term: "investing",
      }),
    ).toEqual({
      source: "facebook",
      medium: "social",
      campaign: "free-chapter",
      content: "rule-1-card",
      term: "investing",
    })
  })

  it("reads a nested utm object and drops blanks and over-long values", () => {
    const utm = cleanUtm({ utm: { source: "instagram", medium: " ", campaign: "x".repeat(300) } })
    expect(utm.source).toBe("instagram")
    expect(utm.medium).toBeUndefined()
    expect(utm.campaign).toHaveLength(200)
  })

  it("returns an empty object for junk input", () => {
    expect(cleanUtm(null)).toEqual({})
    expect(cleanUtm("facebook")).toEqual({})
  })
})

describe("channel attribution", () => {
  it("maps aliases to channel kinds", () => {
    expect(channelKindFor("IG")).toBe("instagram")
    expect(channelKindFor("fb")).toBe("facebook")
    expect(channelKindFor("website")).toBe("landing")
    expect(channelKindFor(undefined)).toBeUndefined()
  })

  it("prefers utm_medium, then utm_source", () => {
    expect(pickChannel(CHANNELS, { medium: "instagram", source: "facebook" })).toBe("ch-ig")
    expect(pickChannel(CHANNELS, { source: "facebook", medium: "cpc" })).toBe("ch-fb")
  })

  it("falls back to the landing channel for an untagged website sign-up", () => {
    expect(pickChannel(CHANNELS, {})).toBe("ch-site")
    expect(pickChannel(CHANNELS, { source: "newsletter-friend" })).toBe("ch-site")
  })

  it("returns null when the campaign has no channels", () => {
    expect(pickChannel([], {})).toBeNull()
  })
})

describe("content attribution", () => {
  it("matches a content item id", () => {
    expect(pickContentItem(ITEMS, "11111111-1111-4111-8111-111111111111")).toBe(
      "11111111-1111-4111-8111-111111111111",
    )
  })

  it("matches an external id or title in any case", () => {
    expect(pickContentItem(ITEMS, "RULE-1-CARD")).toBe(
      "11111111-1111-4111-8111-111111111111",
    )
    expect(pickContentItem(ITEMS, "Free Chapter")).toBe(
      "22222222-2222-4222-8222-222222222222",
    )
  })

  it("does not invent a content item", () => {
    expect(pickContentItem(ITEMS, "unknown-post")).toBeNull()
    expect(pickContentItem(ITEMS, undefined)).toBeNull()
    expect(pickContentItem(ITEMS, "33333333-3333-4333-8333-333333333333")).toBeNull()
  })
})

describe("leadSource", () => {
  it("reads Website · <content, campaign or source>", () => {
    expect(leadSource({ content: "free-chapter", campaign: "launch" })).toBe("Website · free-chapter")
    expect(leadSource({ content: "11111111-1111-4111-8111-111111111111", campaign: "launch" })).toBe(
      "Website · launch",
    )
    expect(leadSource({ campaign: "launch" })).toBe("Website · launch")
    expect(leadSource({ source: "facebook" })).toBe("Website · facebook")
    expect(leadSource({})).toBe("Website · sign-up")
  })
})

describe("relativeWhen", () => {
  it("formats today, yesterday and older days like the prototype", () => {
    expect(relativeWhen(NOW.toISOString(), NOW)).toBe("Today 14:30")
    expect(relativeWhen("2026-12-14T11:15:00+07:00", NOW)).toBe("Yesterday")
    expect(relativeWhen("2026-12-07T09:00:00+07:00", NOW)).toBe("Dec 7")
  })

  it("returns an empty string for missing or invalid dates", () => {
    expect(relativeWhen(null, NOW)).toBe("")
    expect(relativeWhen("not a date", NOW)).toBe("")
  })
})

describe("mapLead / leadViews", () => {
  it("fills the table defaults", () => {
    expect(mapLead(lead({ name: null, source: null, persona: null }), NOW)).toEqual({
      id: "lead-1",
      name: "—",
      email: "bao@example.com",
      source: "Website",
      persona: "Unscored",
      when: "Today 14:30",
      score: 0,
      stage: "new",
    })
  })

  it("lists the newest lead first", () => {
    const rows = [
      lead({ id: "old", created_at: "2026-12-14T00:00:00+07:00" }),
      lead({ id: "new", created_at: "2026-12-15T12:00:00+07:00" }),
      lead({ id: "mid", created_at: "2026-12-15T09:00:00+07:00" }),
    ]
    expect(leadViews(rows, NOW).map((row) => row.id)).toEqual(["new", "mid", "old"])
  })
})

describe("lead stage (#127)", () => {
  it("maps the stage and counts leads per stage", async () => {
    const { stageCounts, leadStage } = await import("./leads-core")
    expect(leadStage("offered")).toBe("offered")
    expect(leadStage("weird")).toBe("new")
    expect(leadStage(null)).toBe("new")
    const views = leadViews([lead({ id: "a", stage: "engaged" }), lead({ id: "b", stage: "won" }), lead({ id: "c" })], NOW)
    expect(views.map((v) => v.stage).sort()).toEqual(["engaged", "new", "won"])
    expect(stageCounts(views)).toEqual({ new: 1, engaged: 1, offered: 0, won: 1, lost: 0 })
  })
})
