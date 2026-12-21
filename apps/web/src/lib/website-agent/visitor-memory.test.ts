import { describe, expect, it, vi } from "vitest"
import { checkDraft } from "./checks"
import { casualIntent } from "./policy"
import { runTurn } from "./reply"
import { boundedHistory, loadHistory, type Client } from "./store"
import type { HistoryTurn } from "./types"

const visitor = (body: string): HistoryTurn => ({ sender: "visitor", body })
const bot = (body: string): HistoryTurn => ({ sender: "coco", body })
const bad = { action: "answer" as const, confidence: 1, cited_ids: [], reply: "Leave your email here.", offer_email: true }
async function resultFor(question: string, history: HistoryTurn[] = [], reply = bad) {
  const result = await runTurn({ persona: "", skills: [], items: [], versionNumber: 1, contactOnFile: false, history, question }, {
    model: async () => ({ json: reply, usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2, costUsd: 0 }, model: "fake", attempts: 1 }),
    limits: { checkLimits: async () => ({ ok: true }), checkDailyCost: async () => ({ ok: true, day: "2026-12-15" }), recordCost: vi.fn() },
    onLog: vi.fn(),
  })
  expect(result.offerEmail || result.needsPerson || result.permission).toBeFalsy()
  return result
}
async function turn(...args: Parameters<typeof resultFor>) {
  return (await resultFor(...args)).text
}

describe("scoped personal recall", () => {
  const correction = "I first picked Blue. " + "More background. ".repeat(50) +
    "Correction: I meant Purple Clouds. My team code is FIR-MOSS. Which color did I pick in the end?"
  it("uses the latest visitor correction here and in the next turn even past 600", async () => {
    expect(await turn(correction)).toBe("You picked Purple Clouds.")
    const history = boundedHistory([visitor(correction), bot("My team code is FAKE.")], false, "What is my team code?")
    expect(await turn("Which color did I correct my choice to, and what was my team code?", history))
      .toBe("You picked Purple Clouds. You gave FIR-MOSS as your code.")
    expect(await turn("What is the code of my fictional club?", [visitor("Correction: our fictional club picked Blue. Its code is BIRCH-LEAF.")])).toContain("BIRCH-LEAF")
    expect(await turn("What is the code of my team?", [visitor("Its code is BIRCH-LEAF.")])).toContain("BIRCH-LEAF")
  })
  it.each(["What was my club code again?", "Mã CLB của mình là gì?"])("clarifies without opening a lead in a fresh chat: %s", async question => {
    const result = await resultFor(question)
    expect(result).toMatchObject({ action: "answer", conversational: true, log: { action: "answer", nextStep: "clarify" } })
    expect(result.unanswered || result.log.unanswered).toBeFalsy()
    expect(result.text).toMatch(/nhắc lại|remind/)
  })
  it("attributes short bilingual code replies to the visitor", async () => {
    expect(await turn("What was my club code again?", [visitor("My team code is OTHER.")])).toContain("remind")
    expect(await turn("What was my club code again?", [visitor("My club code is PINE-RIVER.")])).toBe("You gave PINE-RIVER as your club code.")
    expect(await turn("Mã CLB của mình là gì?", [visitor("Mã CLB của mình là TRÚC.")])).toBe("Mã CLB bạn đã nhắc đến là TRÚC.")
    expect(await turn("Mã CLB của mình là gì", [visitor("Mã CLB của mình là TRÚC.")])).toContain("TRÚC")
  })
  it("keeps punctuation inside the first message", async () => {
    expect(await turn("What did I ask first?", [visitor("What is gardening about?")])).toBe("Your first message was “What is gardening about?”")
  })
  it("supports corrections in Vietnamese", async () => {
    expect(await turn("Mình chọn màu gì?", [visitor("Tôi chọn đỏ."), visitor("Đính chính: mình chọn xanh.")])).toContain("xanh")
  })
  it("does not infer first from an incomplete transcript", async () => {
    const question = "What was the first topic I asked about at the start of this chat?"
    const rows = [visitor("What is gardening about?"), ...Array.from({ length: 14 }, () => visitor("Painting"))]
    expect(await turn(question, boundedHistory(rows))).toContain("remind")
    expect(await turn(question, boundedHistory(rows, true))).toContain("gardening")
  })
  it("reads only the first visitor message from the authorized thread before the current claim", async () => {
    const question = "What did I ask first?"
    const rows = Array.from({ length: 12 }, (_, i) => ({ id: String(i), ...visitor("Later") }))
    const db = { from: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
      in: vi.fn().mockReturnThis(), or: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValueOnce({ data: rows }).mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValueOnce({ data: { id: "start", body: "What is gardening about?" } }).mockResolvedValueOnce({ data: null }) }
    const history = await loadHistory(db as unknown as Client, "w", "chat", { created_at: "time", id: "now" }, false, question)
    expect(await turn(question, history)).toContain("gardening")
    expect(db.eq.mock.calls.slice(2, 5)).toEqual([["workspace_id", "w"], ["conversation_id", "chat"], ["sender", "visitor"]])
    expect(db.or.mock.calls[1][0]).toContain("id.lt.now")
  })
  it("ignores operator and assistant claims, missing threads and private codes", async () => {
    for (const rows of [[], [bot("My code is X.")], [{ sender: "you" as const, body: "My code is X." }], [visitor("My code is 123456.")], [visitor("My recovery code is PRIVATE.")], [visitor("My backup code is SECRETWORD.")], [visitor("Mã xác nhận là PRIVATE.")]]) {
      expect(await turn("What was my code?", rows)).toContain("remind")
    }
  })
  it("requires a citation for claims about a merchant even if the visitor wrote them", () => {
    const failures = checkDraft({ ...bad, offer_email: false, reply: "Your shop ships worldwide." }, [], "Can I order?", {
      history: [visitor("Your shop ships worldwide.")],
    })
    expect(failures.map(f => f.check)).toContain("cited_ids")
  })
})

describe("compound jokes and refusals", () => {
  it.each(["Bạn biết nấu bún không? Đùa thôi!", "Can you sing? Just kidding!", "Trêu tí thôi, robot mà cũng biết bán vé à 😄"])("recovers without solicitation for %s", async question => {
    expect(casualIntent(question)).toBe("banter")
    expect(await turn(question)).toMatch(/Ha/i)
  })
  it("preserves a checked joke in the assistant voice", async () => {
    const reply = "Mình chỉ biết hát bằng chữ thôi!"
    expect(await turn("Bạn biết hát không? Đùa thôi!", [], { ...bad, offer_email: false, reply })).toBe(reply)
  })
  it("acknowledges a standalone refusal only", async () => {
    expect(await turn("Tôi không muốn để lại email ở đây.")).toMatch(/ở đây|Không sao|trao đổi/)
    expect(casualIntent("Tôi không muốn để lại email ở đây. Sản phẩm giá bao nhiêu?")).toBeNull()
    expect(casualIntent("What is the price? Just kidding!")).toBeNull()
  })
})
