import { describe, expect, it } from "vitest"
import type { InboxItem } from "./campaign"
import { ageOf, campaignTags, parseDroppedGroups, parseShareKit, previewOf, sourceOf } from "./inbox-view"

const item = (over: Partial<InboxItem>): InboxItem => ({
  id: "i", kind: "question", agent: "scout", title: "Share kit: 10 groups", detail: "", due: "", urgency: "today", ...over,
})

const KIT =
  "## 1. Nghiện chứng khoán\nhttps://www.facebook.com/groups/799181217655278/\n\nTen rules to write down.\n\n---\n\n## 2. Cộng Đồng Chứng Khoán Việt Nam\nhttps://www.facebook.com/groups/1978945002151603/\n\nA question for the long-term investors here."
// The same kit as it arrives flattened on one line.
const FLAT = "## 1. Nghiện chứng khoán https://www.facebook.com/groups/799181217655278/ Ten rules to write down. --- ## 2. Đầu Tư Chứng Khoán https://www.facebook.com/groups/DauTu682/ Discipline is boring."

describe("Inbox sources", () => {
  it("tells sources apart from agent, kind and title", () => {
    expect(sourceOf(item({ agent: "ollie", title: "Company brain: Ollie has a change plan to review" }))).toBe("brain")
    expect(sourceOf(item({ agent: "coco", title: "Website chat: a visitor needs a person" }))).toBe("website")
    expect(sourceOf(item({ agent: "closer", kind: "approval", title: "Send a Messenger follow-up" }))).toBe("messenger")
    expect(sourceOf(item({ agent: "coco", kind: "reply", title: "Reply to Lan" }))).toBe("comments")
    expect(sourceOf(item({}))).toBe("campaign")
  })

  it("tags items by campaign, most items first", () => {
    const tags = campaignTags([
      item({ id: "a", campaignId: "c1", campaign: "Book launch" }),
      item({ id: "b", campaignId: "c2", campaign: "Webinar" }),
      item({ id: "c", campaignId: "c2", campaign: "Webinar" }),
      item({ id: "d" }),
    ])
    expect(tags).toEqual([
      { id: "c2", name: "Webinar", count: 2 },
      { id: "c1", name: "Book launch", count: 1 },
    ])
  })
})

describe("share kit", () => {
  it("reads groups with name, link and post", () => {
    expect(parseShareKit(KIT)).toEqual([
      { n: 1, name: "Nghiện chứng khoán", url: "https://www.facebook.com/groups/799181217655278/", text: "Ten rules to write down." },
      { n: 2, name: "Cộng Đồng Chứng Khoán Việt Nam", url: "https://www.facebook.com/groups/1978945002151603/", text: "A question for the long-term investors here." },
    ])
  })
  it("reads a flattened kit too, and ignores ordinary text", () => {
    const groups = parseShareKit(FLAT)!
    expect(groups.map((g) => g.name)).toEqual(["Nghiện chứng khoán", "Đầu Tư Chứng Khoán"])
    expect(groups[1].text).toBe("Discipline is boring.")
    expect(parseShareKit("Can I quote the bestseller line?")).toBeNull()
  })
  it("previews a kit by its group names, other text without links", () => {
    expect(previewOf(item({ detail: KIT }))).toBe("2 groups: Nghiện chứng khoán, Cộng Đồng Chứng Khoán Việt Nam")
    expect(previewOf(item({ detail: "See https://x.com/a now" }))).toBe("See now")
  })
})

describe("ageOf", () => {
  it("gives a short age", () => {
    const now = Date.parse("2026-12-09T12:00:00Z")
    expect(ageOf("2026-12-09T11:55:00Z", now)).toBe("5m")
    expect(ageOf("2026-12-09T09:00:00Z", now)).toBe("3h")
    expect(ageOf("2026-12-07T12:00:00Z", now)).toBe("2d")
    expect(ageOf(undefined, now)).toBe("")
  })
})

describe("vetted share kit", () => {
  const detail = [
    "## 1. Cộng đồng F0\nhttps://www.facebook.com/groups/f0\n> Vietnamese · 85,000 members · ~40 posts a day · public · fit 8/10 · for Burned F0\n> Why: Beginners ask every day\n> Check: No links in posts\n\nAi từng bán sạch đúng đáy?",
    "## 2. Value investors\nhttps://www.facebook.com/groups/vi\n> English · members unknown\n\nWhat is your one rule?",
    "## Dropped\n- Spam group (https://www.facebook.com/groups/spam): only link dumps\n- Dead group: no posts since 2023",
  ].join("\n\n---\n\n")

  it("reads each group's facts, why, check and its own post", () => {
    const groups = parseShareKit(detail)!
    expect(groups).toHaveLength(2)
    expect(groups[0]).toMatchObject({ name: "Cộng đồng F0", facts: expect.stringContaining("85,000 members"), why: "Beginners ask every day", check: "No links in posts", text: "Ai từng bán sạch đúng đáy?" })
    expect(groups[1].text).toBe("What is your one rule?")
  })

  it("reads the dropped groups with their reasons", () => {
    expect(parseDroppedGroups(detail)).toEqual([
      { name: "Spam group", url: "https://www.facebook.com/groups/spam", reason: "only link dumps" },
      { name: "Dead group", url: "", reason: "no posts since 2023" },
    ])
  })
})
