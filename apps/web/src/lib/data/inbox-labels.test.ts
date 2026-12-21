import { describe, expect, it } from "vitest"
import type { InboxItem } from "../campaign"
import { campaignFromHash, checklistOf, formatDue, formatWhen, groupFacts, humanTitle, scrubIds, sortByUrgency, toolLabel, toolOf, urgencyOf, inboxHash, waitingSummary } from "./inbox-labels"

const base: InboxItem = { id: "1", kind: "approval", agent: "zip", title: "Approve facebook.page.post", detail: "", due: "", urgency: "today" }
const item = (o: Partial<InboxItem>): InboxItem => ({ ...base, ...o })
// Sun 13 Dec 2026 21:15 in Vietnam (UTC+7)
const SUN = "2026-12-13T14:15:00.000Z"

describe("toolLabel", () => {
  it("maps known tools to human labels", () => {
    expect(toolLabel("facebook.page.post")).toBe("Facebook post")
    expect(toolLabel("linkedin.profile.post")).toBe("LinkedIn post")
    expect(toolLabel("instagram.publish")).toBe("Instagram post")
    expect(toolLabel("facebook.messenger")).toBe("Messenger message")
  })
  it("reads unknown tools by platform and action", () => {
    expect(toolLabel("tiktok.video.publish")).toBe("TikTok post")
    expect(toolLabel("zalo.oa.send")).toBe("Zalo oa send")
  })
  it("finds the tool in an approval title", () => {
    expect(toolOf("Approve facebook.page.post")).toBe("facebook.page.post")
    expect(toolOf("Approve the plan")).toBeUndefined()
  })
})

describe("scrubIds", () => {
  it("removes hex ids, uuids and task codes", () => {
    expect(scrubIds("Kit cũ e9b1b6fa vẫn mở")).toBe("Kit cũ vẫn mở")
    expect(scrubIds("See d9d72c2d-a3aa-4a19-ac4b-9b52dc8d3a93 now")).toBe("See now")
    expect(scrubIds("Paused #T17 until you answer")).toBe("Paused until you answer")
  })
  it("keeps ordinary words", () => {
    expect(scrubIds("Facebook decade feedback")).toBe("Facebook decade feedback")
  })
})

describe("time", () => {
  it("formats in Vietnam time", () => {
    expect(formatWhen(SUN)).toBe("Sun 13 Dec 21:15")
    expect(formatDue(SUN)).toBe("21:15 Sun")
  })
})

describe("humanTitle", () => {
  it("names a post approval by channel and time", () => {
    expect(humanTitle(item({ post: { text: "x", channel: "facebook", publishAt: SUN } }))).toBe("Facebook post · Sun 13 Dec 21:15")
    expect(humanTitle(item({ title: "Approve linkedin.profile.post" }))).toBe("LinkedIn post")
  })
  it("tidies kits and ids", () => {
    expect(humanTitle(item({ title: "Share kit: 3 groups" }))).toBe("Share kit · 3 groups")
    expect(humanTitle(item({ title: "Comment kit: 6 group posts" }))).toBe("Comment kit · 6 group posts")
    expect(humanTitle(item({ kind: "question", title: "Kit cũ e9b1b6fa vẫn mở?" }))).toBe("Kit cũ vẫn mở?")
  })
})

describe("urgencyOf and sortByUrgency", () => {
  const now = Date.parse("2026-12-13T02:00:00.000Z")
  it("dates posts and flags soon ones", () => {
    const u = urgencyOf(item({ post: { text: "x", publishAt: SUN } }), "Zip", now)
    expect(u).toMatchObject({ level: "high", hint: "Due 21:15 Sun" })
    expect(urgencyOf(item({ post: { text: "x", publishAt: "2026-12-20T14:15:00.000Z" } }), "Zip", now).level).toBe("none")
  })
  it("marks questions as blocking", () => {
    expect(urgencyOf(item({ kind: "question", agent: "inky" }), "Inky", now)).toEqual({ level: "medium", hint: "Blocking: Inky's task" })
  })
  it("sorts high, then sooner due, then newest", () => {
    const a = item({ id: "a", createdAt: "2026-12-10T00:00:00Z" })
    const b = item({ id: "b", kind: "question", createdAt: "2026-12-09T00:00:00Z" })
    const c = item({ id: "c", post: { text: "x", publishAt: SUN } })
    const d = item({ id: "d", post: { text: "x", publishAt: "2026-12-13T05:00:00Z" } })
    expect(sortByUrgency([a, b, c, d], (i) => urgencyOf(i, "X", now)).map((i) => i.id)).toEqual(["d", "c", "b", "a"])
  })
})

describe("share kit helpers", () => {
  it("splits rules into bullets", () => {
    expect(checklistOf("Xem luật group: page có được đăng không; bài có phải chờ duyệt không. Nên đăng bằng tài khoản cá nhân.")).toEqual([
      "Xem luật group: page có được đăng không",
      "Bài có phải chờ duyệt không",
      "Nên đăng bằng tài khoản cá nhân",
    ])
    expect(checklistOf(undefined)).toEqual([])
  })
  it("reads fit and members, drops unknowns", () => {
    expect(groupFacts("Vietnamese · members unknown · activity unknown · fit 8/10 · for Mẹ bỉm")).toEqual({ fit: "8/10", rest: ["Vietnamese", "for Mẹ bỉm"] })
    expect(groupFacts("English · 85,000 members · fit 7/10").members).toBe("85,000")
  })
})

describe("inbox link and strip", () => {
  it("round-trips the campaign filter through the hash", () => {
    expect(inboxHash("c-1")).toBe("inbox:campaign=c-1")
    expect(inboxHash(null)).toBe("inbox")
    expect(campaignFromHash("#inbox:campaign=c-1")).toBe("c-1")
    expect(campaignFromHash("#inbox")).toBeUndefined()
  })
  it("summarizes what waits", () => {
    expect(waitingSummary(0, 0)).toBe("")
    expect(waitingSummary(1, 0)).toBe("1 item waiting for you")
    expect(waitingSummary(7, 3)).toBe("7 items waiting for you · 3 blocking")
  })
})
