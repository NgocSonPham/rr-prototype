import { describe, expect, it } from "vitest"
import {
  decodeMultiAgentAnswer,
  encodeMultiAgentAnswer,
  formatMultiAgentForContext,
  formatMultiAgentForCopy,
  formatMultiAgentForPreview,
  type AgentContribution,
} from "./multi-agent-utils"

describe("multi-agent-utils codec", () => {
  it("round-trips summary and specialist contributions including Vietnamese Unicode and comment markers", () => {
    const contributions: AgentContribution[] = [
      {
        id: "inky",
        name: "Inky",
        role: "Copywriter",
        answer: "Tiêu đề nổi bật: **WorkOptional** --> hành trình tự do tài chính <!-- draft -->.",
      },
      {
        id: "ollie",
        name: "Ollie",
        role: "Operations lead",
        answer: "Lịch đăng bài 2 tuần: Thứ 3 & Thứ 5 lúc 9:00 sáng.",
      },
    ]
    const summary = "Inky chốt hook mở đầu và Ollie khóa lịch xuất bản; bước tiếp theo là chọn 3 ảnh bìa."

    const encoded = encodeMultiAgentAnswer(summary, contributions)
    expect(encoded.startsWith(summary)).toBe(true)
    expect(encoded).toContain("<!--rr:agents:v1:")
    expect(encoded.endsWith("-->")).toBe(true)
    // Inner raw comment sequences must be escaped so HTML comment framing cannot break
    const payloadStart = encoded.lastIndexOf("<!--rr:agents:v1:") + "<!--rr:agents:v1:".length
    const innerJson = encoded.slice(payloadStart, -3)
    expect(innerJson).not.toContain("-->")
    expect(innerJson).not.toContain("<!--")

    const decoded = decodeMultiAgentAnswer(encoded)
    expect(decoded.summary).toBe(summary)
    expect(decoded.contributions).toEqual(contributions)
  })

  it("returns raw summary unchanged when contributions list is empty", () => {
    const raw = "Single assistant response without specialists."
    expect(encodeMultiAgentAnswer(raw, [])).toBe(raw)
    expect(decodeMultiAgentAnswer(raw)).toEqual({ summary: raw, contributions: [] })
  })

  it("enforces strict maxChars <= 11800 budget for oversized 4-agent payloads while remaining decodable", () => {
    const oversizedContributions: AgentContribution[] = [
      { id: "inky", name: "Inky", role: "Copywriter", answer: "I".repeat(4200) },
      { id: "ollie", name: "Ollie", role: "Operations", answer: "O".repeat(4200) },
      { id: "scout", name: "Scout", role: "Researcher", answer: "S".repeat(4200) },
      { id: "closer", name: "Cleo", role: "Sales", answer: "C".repeat(4200) },
      { id: "extra", name: "Ignored", role: "5th agent", answer: "X".repeat(1000) },
    ]
    const longSummary = "Wrap-up: " + "W".repeat(3500)

    const encoded = encodeMultiAgentAnswer(longSummary, oversizedContributions, 11_800)
    expect(encoded.length).toBeLessThanOrEqual(11_800)

    const decoded = decodeMultiAgentAnswer(encoded)
    expect(decoded.contributions).toHaveLength(4)
    expect(decoded.contributions.map((c) => c.id)).toEqual(["inky", "ollie", "scout", "closer"])
    expect(decoded.summary.length).toBeGreaterThan(100)
    for (const c of decoded.contributions) {
      expect(c.answer.length).toBeGreaterThan(100)
    }
  })

  it("gracefully falls back on malformed or corrupted envelope markers", () => {
    const malformed = "Plain answer\n\n<!--rr:agents:v1:{broken json-->"
    expect(decodeMultiAgentAnswer(malformed)).toEqual({ summary: malformed, contributions: [] })

    const wrongShape = "Plain answer\n\n<!--rr:agents:v1:{\"not\":\"array\"}-->"
    expect(decodeMultiAgentAnswer(wrongShape)).toEqual({ summary: wrongShape, contributions: [] })

    const midTextComment = "Mentioning <!--rr:agents:v1:[]--> in the middle of text."
    expect(decodeMultiAgentAnswer(midTextComment)).toEqual({ summary: midTextComment, contributions: [] })
  })

  it("formats decoded multi-agent answers cleanly for LLM context and clipboard copy without raw markers", () => {
    const encoded = encodeMultiAgentAnswer("Aligned on hook + schedule.", [
      { id: "inky", name: "Inky", role: "Copywriter", answer: "Hook: Stop trading hours for money." },
      { id: "ollie", name: "Ollie", role: "Ops", answer: "Ship Tuesday at 9am." },
    ])

    const ctxText = formatMultiAgentForContext(encoded, "Pin")
    expect(ctxText).not.toContain("<!--rr:agents:v1:")
    expect(ctxText).toContain("[Inky (Copywriter)]: Hook: Stop trading hours for money.")
    expect(ctxText).toContain("[Ollie (Ops)]: Ship Tuesday at 9am.")
    expect(ctxText).toContain("[Pin]: Aligned on hook + schedule.")

    const copyText = formatMultiAgentForCopy(encoded, "Pin")
    expect(copyText).not.toContain("<!--rr:agents:v1:")
    expect(copyText).toContain("Inky (Copywriter):\nHook: Stop trading hours for money.")
    expect(copyText).toContain("Ollie (Ops):\nShip Tuesday at 9am.")
    expect(copyText).toContain("Pin:\nAligned on hook + schedule.")

    // Plain single-agent turns pass through untouched
    expect(formatMultiAgentForContext("Just Pin.", "Pin")).toBe("Just Pin.")
    expect(formatMultiAgentForCopy("Just Pin.", "Pin")).toBe("Just Pin.")
  })

  it("round-trips a direct single-specialist answer with an empty summary", () => {
    const contribution: AgentContribution = {
      id: "scout",
      name: "Scout",
      role: "Analyst & Optimizer",
      answer: "9/12 is 75% — strong engagement, up 12 points week over week.",
    }

    const encoded = encodeMultiAgentAnswer("", [contribution])
    expect(encoded.startsWith("<!--rr:agents:v1:")).toBe(true)
    expect(encoded.endsWith("-->")).toBe(true)
    expect(encoded.length).toBeLessThanOrEqual(11_800)
    expect(encoded).not.toMatch(/^\s/)

    const decoded = decodeMultiAgentAnswer(encoded)
    expect(decoded.summary).toBe("")
    expect(decoded.contributions).toEqual([contribution])

    const ctxText = formatMultiAgentForContext(encoded, "Pin")
    expect(ctxText).toBe(`[Scout (Analyst & Optimizer)]: ${contribution.answer}`)
    expect(ctxText).not.toContain("<!--rr:agents:v1:")
    expect(ctxText).not.toContain("[Pin]")
    expect(ctxText.trim()).toBe(ctxText)

    const copyText = formatMultiAgentForCopy(encoded, "Pin")
    expect(copyText).toBe(`Scout (Analyst & Optimizer):\n${contribution.answer}`)
    expect(copyText).not.toContain("Pin:")
    expect(copyText).not.toContain("<!--rr:agents:v1:")

    const preview = formatMultiAgentForPreview(encoded, 100)
    expect(preview).toBe(`[Scout]: ${contribution.answer}`)
    expect(preview).not.toContain("<!--rr:agents:v1:")
  })

  it("keeps an oversized empty-summary single-specialist payload strictly <= 11800 chars and decodable", () => {
    const huge: AgentContribution = {
      id: "scout",
      name: "Scout",
      role: "Analyst & Optimizer",
      answer: "Data point < > & \"quote\" -- ".repeat(800),
    }

    const encoded = encodeMultiAgentAnswer("", [huge], 11_800)
    expect(encoded.length).toBeLessThanOrEqual(11_800)
    expect(encoded.startsWith("<!--rr:agents:v1:")).toBe(true)
    expect(encoded.endsWith("-->")).toBe(true)

    const decoded = decodeMultiAgentAnswer(encoded)
    expect(decoded.summary).toBe("")
    expect(decoded.contributions).toHaveLength(1)
    expect(decoded.contributions[0].id).toBe("scout")
    expect(decoded.contributions[0].answer.length).toBeGreaterThan(100)
  })
})
