import { describe, expect, it } from "vitest"
import { brandDiff } from "@rr/tools/brain"
import { normalizeProfile } from "@rr/tools/brand-profile"
import { canApproveDraft, decideChange, isBusy, mockChat, startChat, matchesQuery, MOCK_CHANGES, previewRetrieval, requestChange, requestProblem } from "./brain"

describe("company brain (web)", () => {
  it("filters by every word of the query", () => {
    const item = { title: "Refund policy", body: "Ebook refunds within 14 days", tags: ["money"] }
    expect(matchesQuery(item, "refund ebook")).toBe(true)
    expect(matchesQuery(item, "money")).toBe(true)
    expect(matchesQuery(item, "refund print")).toBe(false)
  })

  it("asks for a real request", () => {
    expect(requestProblem("fix")).not.toBeNull()
    expect(requestProblem("The price is now $24 from January")).toBeNull()
  })

  it("knows which statuses are still with Ollie or the worker", () => {
    expect(isBusy("planning")).toBe(true)
    expect(isBusy("proposed")).toBe(false)
    expect(isBusy("applied")).toBe(false)
  })

  it("previews retrieval inside the token budget (offline demo)", async () => {
    const { hits } = await previewRetrieval("refund ebook", 1200)
    expect(hits.length).toBeGreaterThan(0)
    expect(hits[0].heading).toContain("Refund")
    expect(hits.reduce((n, h) => n + h.tokens, 0)).toBeLessThanOrEqual(1200)
  })

  it("files a request and only decides a proposed plan (offline demo)", async () => {
    expect((await requestChange("edit", "Add the shipping policy: Vietnam in 5 days")).ok).toBe(true)
    expect((await decideChange("ch-2", true)).ok).toBe(false)
    expect((await decideChange(MOCK_CHANGES[0].id, true)).ok).toBe(true)
  })

  it("turns Brand kit edits into field patches", () => {
    const before = normalizeProfile({ identity: { name: "WorkOptional" }, product: { price: "$19" } }, { version: 2, updatedAt: "2026-12-09T00:00:00Z", url: null, hasText: false })
    const after = { ...before, product: { ...before.product, price: "$24" }, locked: ["product.price"] }
    expect(brandDiff(before, after)).toEqual([
      { path: "product.price", value: "$24" },
      { path: "locked", value: ["product.price"] },
    ])
    expect(brandDiff(before, before)).toEqual([])
  })
})

describe("chat with Ollie", () => {
  const base = { status: "chatting" as const, replyDue: false, plan: { summary: "s", ops: [], brand: [], impacts: [], questions: [], checks: [] } }
  it("a draft is approvable only after Ollie answered and when it changes something", () => {
    expect(canApproveDraft(base)).toBe(false)
    const withOp = { ...base, plan: { ...base.plan, brand: [{ path: "product.price", value: "$24", reason: "" }] } }
    expect(canApproveDraft(withOp)).toBe(true)
    expect(canApproveDraft({ ...withOp, replyDue: true })).toBe(false)
    expect(canApproveDraft({ ...withOp, status: "applied" })).toBe(false)
    expect(canApproveDraft({ status: "proposed", replyDue: false, plan: null })).toBe(true)
  })
  it("mock mode: a chat gets Ollie's analysis and a draft plan", async () => {
    const r = await startChat("Our refund window for ebooks is now 30 days")
    expect(r.ok).toBe(true)
    await new Promise((resolve) => setTimeout(resolve, 1000))
    const { change, messages } = mockChat(r.id!)
    expect(change?.status).toBe("chatting")
    expect(change?.replyDue).toBe(false)
    expect(change?.plan?.ops[0]).toMatchObject({ op: "update", title: "Refund policy" })
    expect(messages.map((m) => m.role)).toEqual(["you", "ollie"])
    expect(messages[1].text).toContain("Refund policy")
    expect(await decideChange(r.id!, true)).toEqual({ ok: true })
  })
})
