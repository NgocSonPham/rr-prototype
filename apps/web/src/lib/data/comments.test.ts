import { describe, expect, it } from "vitest"
import type { Row } from "@rr/db"
import { agoLabel, commentViews, mapComment } from "./comments"

function row(o: Partial<Row<"content_items">> = {}): Row<"content_items"> {
  return {
    id: "c1", workspace_id: "w", campaign_id: "k", channel_id: "ch1", kind: "comment", status: "new",
    title: null, body: "Is the first chapter free?", author: "Linh", meta: { intent: "question", suggested: "Yes, it is free.", on: "Rule 1" },
    scheduled_at: null, published_at: null, external_id: null, permalink: null, error: null,
    created_at: "2026-12-09T10:00:00+00:00", updated_at: "2026-12-09T10:00:00+00:00", ...o,
  }
}
const NOW = new Date("2026-12-09T10:12:00+00:00")

describe("mapComment", () => {
  it("maps the comment fields", () => {
    expect(mapComment(row(), "instagram", NOW)).toEqual({
      id: "c1", channel: "instagram", who: "Linh", text: "Is the first chapter free?", on: "Rule 1",
      intent: "Question", suggested: "Yes, it is free.", status: "new", ago: "12m",
    })
  })
  it("treats awaiting_approval and escalated as needing a person", () => {
    expect(mapComment(row({ status: "awaiting_approval" })).status).toBe("escalated")
    expect(mapComment(row({ status: "escalated" })).status).toBe("escalated")
    expect(mapComment(row({ status: "replied" })).status).toBe("replied")
  })
  it("leaves unknown intent empty and does not invent a reply", () => {
    const c = mapComment(row({ meta: {} }))
    expect(c.intent).toBe("")
    expect(c.suggested).toBe("")
  })
})

describe("commentViews", () => {
  it("keeps only comments, newest first", () => {
    const rows = [row({ id: "a" }), row({ id: "b", created_at: "2026-12-09T11:00:00+00:00" }), row({ id: "p", kind: "post" })]
    expect(commentViews(rows, new Map([["ch1", "facebook"]]), NOW).map((c) => [c.id, c.channel])).toEqual([["b", "facebook"], ["a", "facebook"]])
  })
})

describe("agoLabel", () => {
  it("formats minutes, hours and days", () => {
    expect(agoLabel("2026-12-09T09:00:00+00:00", NOW)).toBe("1h")
    expect(agoLabel("2026-12-07T10:00:00+00:00", NOW)).toBe("2d")
    expect(agoLabel("nope", NOW)).toBe("")
  })
})
