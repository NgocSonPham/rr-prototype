import { describe, expect, it } from "vitest"
import { CAP_NOTE, liveAgentSettings, PROTECTED_NOTE, PROTECTED_TOPICS, PUBLISH_POLICY, validCostCap } from "./website-settings"

describe("signed agent settings", () => {
  it("shows the bound widget's real daily cap and no simulated per-agent values", () => {
    const settings = liveAgentSettings({ daily_cost_cap_usd: 5 })
    expect(settings).toMatchObject({
      provider: "vcodex",
      model: "Default",
      effort: null,
      confidence: null,
      wait: null,
      budget: 5,
      budgetStatus: "",
    })
    expect(settings.protectedTopics).toEqual(PROTECTED_TOPICS)
  })

  it("passes an Unlimited (null) cap through for a bound website", () => {
    expect(liveAgentSettings({ daily_cost_cap_usd: null })).toMatchObject({ budget: null, budgetStatus: "", editGeneral: true })
  })

  it("distinguishes loading from a workspace with no bound website", () => {
    expect(liveAgentSettings(undefined, true).budgetStatus).toBe("loading")
    expect(liveAgentSettings(null).budgetStatus).toBe("no-site")
  })

  it("describes the cap and protected topics without promising contact or transfer", () => {
    const settings = liveAgentSettings({ daily_cost_cap_usd: 5 })
    expect(settings.capNote).toBe(CAP_NOTE)
    expect(settings.protectedNote).toBe(PROTECTED_NOTE)
    for (const note of [settings.capNote, settings.protectedNote]) {
      expect(note).not.toMatch(/reach your team/i)
      expect(note).not.toMatch(/contact form/i)
      expect(note).not.toMatch(/always go(?:es)? to a person/i)
    }
    expect(settings.capNote).toMatch(/can't answer right now/i)
    expect(settings.protectedNote).toMatch(/clarifying question or hands off/i)
  })

  it("offers the General edit route only for a bound website", () => {
    expect(liveAgentSettings({ daily_cost_cap_usd: 5 }).editGeneral).toBe(true)
    expect(liveAgentSettings(null).editGeneral).toBe(false)
    expect(liveAgentSettings(undefined, true).editGeneral).toBe(false)
  })

  it("states the enforced publish rule and the real protected topics", () => {
    expect(PUBLISH_POLICY).toContain("Only an owner can publish with a QA override")
    expect(PUBLISH_POLICY).toContain("MCP tools cannot publish")
    expect(PROTECTED_TOPICS).toEqual(["Refunds and returns", "Price promises", "Complaints", "Custom orders"])
  })
})
describe("validCostCap", () => {
  it("accepts Unlimited (null) and USD amounts in cents from 0 to the column maximum", () => {
    for (const ok of [null, 0, 5, 12.5, 0.29, 99_999_999.99]) expect(validCostCap(ok)).toBe(true)
  })
  it("refuses negatives, fractions of a cent, too large and non-numbers", () => {
    for (const bad of [-1, 1.234, 100_000_000, Number.NaN, Number.POSITIVE_INFINITY, "5", undefined]) expect(validCostCap(bad)).toBe(false)
  })
})
