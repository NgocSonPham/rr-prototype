import { describe, expect, it } from "vitest"
import type { InboxItem } from "../campaign"
import {
  applyFilters, campaignTag, changeVerb, groupCounts, hashHue, inboxGroup, moveSelection, parseDiff, parsePostPreview, parseShareKit, relativeTime, stripMarkdown, summarize,
} from "./inbox-groups"
import { MOCK_SHARE_KIT_BODY, mockInboxFixtures } from "./mock-inbox"

const base: InboxItem = { id: "1", kind: "approval", agent: "bea", title: "Approve facebook.post", detail: "", due: "", urgency: "today" }
const item = (o: Partial<InboxItem>): InboxItem => ({ ...base, ...o })

describe("inboxGroup", () => {
  it("derives the group from kind, title prefix and diff", () => {
    expect(inboxGroup(item({}))).toBe("approvals")
    expect(inboxGroup(item({ kind: "plan" }))).toBe("approvals")
    expect(inboxGroup(item({ kind: "question" }))).toBe("questions")
    expect(inboxGroup(item({ kind: "reply" }))).toBe("comments")
    expect(inboxGroup(item({ kind: "failed" }))).toBe("failures")
    expect(inboxGroup(item({ title: "Share kit: 10 groups" }))).toBe("share_kits")
    expect(inboxGroup(item({ title: "share kit: 1 group" }))).toBe("share_kits")
    expect(inboxGroup(item({ kind: "plan", diff: { kind: "brand_change", changes: [], reason: "" } }))).toBe("changes")
  })
})

describe("groupCounts and applyFilters", () => {
  const items = mockInboxFixtures()
  it("counts open items per group", () => {
    const c = groupCounts(items, { agent: "all", campaign: "all", status: "open" })
    expect(c).toMatchObject({ all: 7, approvals: 1, questions: 1, share_kits: 1, comments: 1, changes: 2, failures: 1 })
  })
  it("filters by done, agent and campaign", () => {
    expect(applyFilters(items, { group: "all", agent: "all", campaign: "all", status: "done" })).toHaveLength(2)
    expect(applyFilters(items, { group: "all", agent: "ollie", campaign: "all", status: "open" })).toHaveLength(2)
    expect(applyFilters(items, { group: "all", agent: "all", campaign: "workspace", status: "open" }).map((i) => i.id)).toEqual(["fx-brand-diff"])
    expect(applyFilters(items, { group: "failures", agent: "all", campaign: "mock-book-launch", status: "open" })).toHaveLength(1)
  })
})

describe("campaignTag", () => {
  it("names the campaign and keeps a stable hue", () => {
    const a = campaignTag({ campaignId: "abc" }, { abc: "Book launch" })
    expect(a.name).toBe("Book launch")
    expect(a.hue).toBe(hashHue("abc"))
    expect(campaignTag({ campaignId: "abc" }, {}).hue).toBe(a.hue)
    expect(hashHue("abc")).not.toBe(hashHue("abd"))
  })
  it("shows Workspace when there is no campaign", () => {
    expect(campaignTag({ campaignId: null }, {}).name).toBe("Workspace")
    expect(campaignTag({}, {}).key).toBe("workspace")
  })
})

describe("parseShareKit", () => {
  it("reads the share kit body, one entry per group", () => {
    const groups = parseShareKit(MOCK_SHARE_KIT_BODY)
    expect(groups).toHaveLength(10)
    expect(groups[0]).toMatchObject({ name: "Founders & Operators Hub", url: "https://www.facebook.com/groups/foundersoperatorshub" })
    expect(groups[0].text).toContain("workoptional.ai/book")
    expect(groups[0].text).not.toContain("#")
  })
  it("returns nothing for prose", () => {
    expect(parseShareKit("Just some text.")).toEqual([])
  })
})

describe("parseDiff", () => {
  it("reads a brand change", () => {
    const d = parseDiff({ kind: "brand_change", reason: "Why", changes: [{ path: "voice", label: "Voice", before: "A", after: "B" }] })
    expect(d).toEqual({ kind: "brand_change", reason: "Why", changes: [{ label: "Voice", before: "A", after: "B" }] })
  })
  it("reads a knowledge change and its op", () => {
    const d = parseDiff({ kind: "knowledge_change", changes: [{ op: "add", itemId: "k1", title: "New fact", after: "X" }] })
    expect(d?.changes[0]).toEqual({ label: "New fact", op: "add", after: "X" })
    expect(changeVerb(d!.changes[0])).toBe("Added")
    expect(changeVerb({ label: "x", before: "a" })).toBe("Removed")
    expect(changeVerb({ label: "x", before: "a", after: "b" })).toBe("Changed")
  })
  it("ignores other payloads", () => {
    expect(parseDiff({ type: "comment_reply" })).toBeUndefined()
    expect(parseDiff(null)).toBeUndefined()
    expect(parseDiff([])).toBeUndefined()
  })
})

describe("parsePostPreview", () => {
  it("reads the post text, image and score", () => {
    expect(parsePostPreview({ post: { text: "Hi", image_url: "https://x/y.png" }, brand_score: 91 })).toEqual({ text: "Hi", imageUrl: "https://x/y.png", brandScore: 91 })
    expect(parsePostPreview({})).toBeUndefined()
  })
})

describe("summary", () => {
  it("never shows raw markdown", () => {
    const s = summarize(item({ detail: "## Heading\n- a [link](https://x.io)\n\n---\n**bold** https://raw.link/x" }))
    expect(s).toBe("Heading a link bold")
    expect(stripMarkdown("## 1. A\nhttps://x.io\n\n---\n\ntext")).toBe("A text")
  })
  it("describes a share kit by its groups", () => {
    const s = summarize(item({ title: "Share kit: 10 groups", detail: MOCK_SHARE_KIT_BODY }))
    expect(s).toBe("Share by hand in 10 groups: Founders & Operators Hub, Indie Authors Collective, Startup Reading Club, and more.")
    expect(s).not.toMatch(/##|---|https?:/)
  })
  it("truncates long text", () => {
    expect(summarize(item({ detail: "word ".repeat(100) }), 50).length).toBeLessThanOrEqual(50)
  })
})

describe("relativeTime and moveSelection", () => {
  const now = new Date("2026-12-09T12:00:00Z")
  it("says how long ago", () => {
    expect(relativeTime("2026-12-09T11:59:40Z", now)).toBe("just now")
    expect(relativeTime("2026-12-09T11:20:00Z", now)).toBe("40 min ago")
    expect(relativeTime("2026-12-09T09:00:00Z", now)).toBe("3 h ago")
    expect(relativeTime("2026-12-08T09:00:00Z", now)).toBe("Yesterday")
    expect(relativeTime(undefined, now)).toBe("")
  })
  it("moves j/k inside the list", () => {
    expect(moveSelection(-1, 1, 3)).toBe(0)
    expect(moveSelection(-1, -1, 3)).toBe(2)
    expect(moveSelection(2, 1, 3)).toBe(2)
    expect(moveSelection(0, -1, 3)).toBe(0)
    expect(moveSelection(0, 1, 0)).toBe(-1)
  })
})
