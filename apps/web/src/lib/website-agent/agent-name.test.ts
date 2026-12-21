import { describe, expect, it } from "vitest"
import { AGENT_NAME_MAX, agentNameError, copyName, normalizeAgentName } from "./agent-name"
import { parseCreateAgent } from "./create/service"

describe("assistant names", () => {
  it("trims and keeps one space between words", () => {
    expect(normalizeAgentName("  Book   helper \t bot ")).toBe("Book helper bot")
  })

  it("rejects empty, whitespace-only and over-40-character names", () => {
    expect(agentNameError("")).toMatch(/Enter a name/)
    expect(agentNameError("   \n ")).toMatch(/Enter a name/)
    expect(agentNameError("x".repeat(AGENT_NAME_MAX))).toBeNull()
    expect(agentNameError("x".repeat(AGENT_NAME_MAX + 1))).toMatch(/40 characters/)
    // Inner spaces collapse before counting.
    expect(agentNameError(`${"x".repeat(20)}      ${"y".repeat(19)}`)).toBeNull()
  })

  it("shortens a copy's name so it fits", () => {
    expect(copyName("Consultant")).toBe("Consultant (copy)")
    const long = copyName("y".repeat(40))
    expect([...long].length).toBeLessThanOrEqual(AGENT_NAME_MAX)
    expect(long.endsWith("… (copy)")).toBe(true)
  })

  it("is checked by the create route too", () => {
    const body = { request_id: "11111111-1111-4111-8111-111111111111", template: "sales", setup_locale: "en" }
    expect(() => parseCreateAgent({ ...body, name: "x".repeat(41) })).toThrowError("invalid_name")
    expect(parseCreateAgent({ ...body, name: "  Book   helper " }).name).toBe("Book helper")
  })
})
