import { describe, expect, it } from "vitest"
import type { Row } from "@rr/db"
import { calendarPost, campaignPosts, weekdayIndex, cardFromPost, contentItems, formatWhen, mapContentItem, parseLinkedInStats, postFromItem, viewLabel } from "./content-items"
import { POSTS } from "../mock"

const WS = "11111111-1111-4111-8111-111111111111"
const CAMPAIGN = "33333333-3333-4333-8333-333333333333"
const FB = "44444444-4444-4444-8444-444444444401"

function row(overrides: Partial<Row<"content_items">> = {}): Row<"content_items"> {
  return {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01",
    workspace_id: WS,
    campaign_id: CAMPAIGN,
    channel_id: FB,
    kind: "post",
    status: "pending",
    title: "Rule 1 card",
    body: "Rule 1: Never invest money you'll need in the next 3 years.",
    author: "inky",
    meta: {
      persona: "Ambitious Anh",
      visual: "Rule 1 card",
      hue: 210,
      when: "Mon 20:30",
      brand_score: 94,
    },
    scheduled_at: "2026-12-14T20:30:00+07:00",
    published_at: null,
    external_id: null,
    permalink: null,
    error: null,
    created_at: "2026-12-13T08:00:00+00:00",
    updated_at: "2026-12-13T08:00:00+00:00",
    ...overrides,
  }
}

describe("mapContentItem", () => {
  it("maps the preview fields and the resolved channel kind", () => {
    const item = mapContentItem(row(), "facebook")
    expect(item.channel).toBe("facebook")
    expect(item.kind).toBe("post")
    expect(item.status).toBe("pending")
    expect(item.persona).toBe("Ambitious Anh")
    expect(item.visual).toBe("Rule 1 card")
    expect(item.hue).toBe(210)
    expect(item.when).toBe("Mon 20:30")
    expect(item.brandScore).toBe(94)
    expect(item.author).toBe("inky")
  })

  it("falls back to the scheduled time and the title when meta is empty", () => {
    const item = mapContentItem(row({ meta: {}, author: null, title: "Launch email" }), "email")
    expect(item.channel).toBe("email")
    expect(item.persona).toBe("")
    expect(item.visual).toBe("Launch email")
    expect(item.brandScore).toBeNull()
    expect(item.when).toMatch(/^\w{3} \d{2}:\d{2}$/)
  })

  it("reads the schedule in Vietnam time and lets it win over a stale label", () => {
    // 20:30 UTC on Monday is 03:30 on Tuesday in Vietnam: the grid and the detail must agree.
    const item = mapContentItem(row({ scheduled_at: "2026-12-14T20:30:00+00:00", meta: { when: "Mon 20:30" } }), "facebook")
    expect(item.when).toBe("Tue 03:30")
  })

  it("reads the Instagram format from the visual", () => {
    expect(mapContentItem(row({ meta: { visual: "Carousel · 5 slides" } }), "instagram")).toMatchObject({ format: "carousel", slides: 5 })
    expect(mapContentItem(row({ meta: { visual: "Reel · 30s" } }), "instagram").format).toBe("reel")
    expect(mapContentItem(row({ meta: { visual: "Quote card" } }), "instagram").format).toBe("single")
    expect(mapContentItem(row({ meta: { format: "carousel", image_urls: ["https://x.test/1.png", "https://x.test/2.png"] } }), "instagram")).toMatchObject({ imageUrl: "https://x.test/1.png", images: ["https://x.test/1.png", "https://x.test/2.png"] })
  })
})

describe("formatWhen", () => {
  it("returns an empty string for a missing or invalid date", () => {
    expect(formatWhen(null)).toBe("")
    expect(formatWhen("not a date")).toBe("")
  })
})

describe("contentItems", () => {
  it("drops comments and orders by scheduled time", () => {
    const late = row({ id: "late", scheduled_at: "2026-12-16T07:30:00+00:00", created_at: "2026-12-13T08:00:00+00:00" })
    const early = row({ id: "early", scheduled_at: "2026-12-14T20:30:00+00:00", created_at: "2026-12-13T08:00:00+00:00" })
    const comment = row({ id: "comment", kind: "comment", scheduled_at: null })
    const channels = new Map([
      [FB, "facebook"],
      ["44444444-4444-4444-8444-444444444402", "instagram"],
    ])
    const items = contentItems([late, comment, early], channels)
    expect(items.map((i) => i.id)).toEqual(["early", "late"])
    expect(items[0].channel).toBe("facebook")
  })

  it("keeps an item whose channel is unknown or unset", () => {
    const items = contentItems([row({ channel_id: null })], new Map())
    expect(items).toHaveLength(1)
    expect(items[0].channel).toBe("")
  })
})

describe("cardFromPost", () => {
  it("turns the mock posts into the same card shape", () => {
    const cards = POSTS.map(cardFromPost)
    expect(cards).toHaveLength(POSTS.length)
    expect(cards[0]).toMatchObject({ kind: "post", channel: "facebook", author: "inky", status: "pending" })
  })
})

describe("canvas Posts from the open campaign (#135)", () => {
  const A = "aaaaaaaa-0000-4000-8000-000000000001"
  const B = "bbbbbbbb-0000-4000-8000-000000000002"
  const rows = [
    row({ id: "p1", campaign_id: A, kind: "post", body: "Post of A" }),
    row({ id: "p2", campaign_id: B, kind: "post", body: "Post of B" }),
    row({ id: "c1", campaign_id: A, kind: "comment", body: "A comment" }),
    row({ id: "d1", campaign_id: A, kind: "dm", body: "A DM" }),
  ]
  it("keeps only that campaign's posts", () => {
    expect(campaignPosts(rows, A, new Map()).map((p) => p.id)).toEqual(["p1"])
  })
  it("is empty for a campaign with no posts yet", () => {
    expect(campaignPosts(rows, "cccccccc-0000-4000-8000-000000000003", new Map())).toEqual([])
  })
  it("draws an item with no channel as a Facebook post and an unknown status as pending", () => {
    const post = postFromItem({ ...campaignPosts(rows, A, new Map())[0], status: "weird" })
    expect(post.channel).toBe("facebook")
    expect(post.status).toBe("pending")
    expect(post.text).toBe("Post of A")
  })
})

describe("calendarPost", () => {
  const base = mapContentItem(row(), "facebook")
  it("places a social item on its weekday", () => {
    const p = calendarPost({ ...base, when: "Wed 07:30" })
    expect(p?.day).toBe(2)
    expect(p?.channel).toBe("facebook")
  })
  it("skips email, landing and items without a weekday", () => {
    expect(calendarPost({ ...base, channel: "email" })).toBeNull()
    expect(calendarPost({ ...base, when: "" })).toBeNull()
  })
  it("weekdayIndex reads the label", () => {
    expect(weekdayIndex("Sun 20:30")).toBe(6)
    expect(weekdayIndex("")).toBe(-1)
  })
})

describe("Ollie's quality and the real image on a post", () => {
  it("maps the quality average to the score, the problem, the rewrite flag, segment, language and image", () => {
    const view = mapContentItem({
      id: "c1", kind: "post", status: "pending", body: "x", title: "t", author: "inky", created_at: "2026-12-09T10:00:00Z", scheduled_at: null,
      meta: { quality: { average: 3.4, pass: false, problem: "Wrong language" }, revised_by: "ollie", segment: "F0", language: "vi", image_url: "https://x.supabase.co/storage/v1/object/sign/a.png", ab_test: "ai-junior", variant: "B" },
    } as never, "facebook")
    expect(view).toMatchObject({ brandScore: 68, quality: { average: 3.4, pass: false, problem: "Wrong language", rewritten: true }, segment: "F0", language: "vi", imageUrl: "https://x.supabase.co/storage/v1/object/sign/a.png", ab: { test: "ai-junior", variant: "B" } })
    const placeholder = mapContentItem({ id: "c2", kind: "post", status: "pending", body: "", title: "", author: null, created_at: null, scheduled_at: null, meta: { image_url: "https://placehold.co/1080x1350/png" } } as never)
    expect(placeholder.imageUrl).toBeUndefined()
    expect(placeholder.quality).toBeUndefined()
  })
})

describe("published posts: link and LinkedIn stats", () => {
  it("keeps the permalink, the meta channel and the owner's LinkedIn numbers", () => {
    const item = mapContentItem(
      row({
        status: "published",
        permalink: "https://www.linkedin.com/feed/update/urn:li:share:7001/",
        meta: { channel: "linkedin", linkedin_stats: { impressions: 1200, reactions: 40, comments: 6, source: "manual", entered_at: "2026-12-10T10:00:00Z" } },
      }),
    )
    expect(item.channel).toBe("linkedin")
    expect(item.permalink).toBe("https://www.linkedin.com/feed/update/urn:li:share:7001/")
    expect(item.linkedinStats).toEqual({ impressions: 1200, reactions: 40, comments: 6, enteredAt: "2026-12-10T10:00:00Z" })
    expect(viewLabel("linkedin")).toBe("View on LinkedIn")
    expect(viewLabel("facebook")).toBe("View on Facebook")
  })

  it("reads the stats form: whole numbers, empty fields left out", () => {
    expect(parseLinkedInStats({ impressions: "1,200", reactions: "", comments: "6" })).toEqual({ ok: true, stats: { impressions: 1200, reactions: null, comments: 6 } })
    expect(parseLinkedInStats({ impressions: "-3", reactions: "", comments: "" })).toEqual({ ok: false, error: "Use whole numbers (0 or more)." })
    expect(parseLinkedInStats({ impressions: "", reactions: "", comments: "" })).toEqual({ ok: false, error: "Add at least one number." })
  })
})

describe("missingImage", () => {
  const base = { kind: "post", channel: "facebook", wantsImage: false, imageUrl: undefined, images: undefined }
  it("asks for an image on Instagram, and on Facebook when a visual was planned", async () => {
    const { missingImage } = await import("./content-items")
    expect(missingImage({ ...base, channel: "instagram" })).toBe(true)
    expect(missingImage({ ...base, wantsImage: true })).toBe(true)
    expect(missingImage(base)).toBe(false)
    expect(missingImage({ ...base, channel: "instagram", imageUrl: "https://x/a.png" })).toBe(false)
    expect(missingImage({ ...base, channel: "linkedin", wantsImage: true })).toBe(false)
  })
})
