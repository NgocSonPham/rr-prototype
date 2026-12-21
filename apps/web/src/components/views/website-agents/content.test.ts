import { describe, expect, it } from "vitest"
import { WEBSITE_AGENT } from "../../../lib/mock/website-agent"

const text = JSON.stringify(WEBSITE_AGENT)

describe("Website agents content (#192)", () => {
  it("is WorkOptional, with no [Client] placeholder left", () => {
    expect(text).not.toContain("[Client]")
    expect(WEBSITE_AGENT.agent.live.label).toBe("landing.workoptional.ai")
  })

  it("has one website and the agent page's mock content", () => {
    expect(WEBSITE_AGENT.site.name).toBe("WorkOptional")
    expect(WEBSITE_AGENT.brain.items.length).toBeGreaterThan(0)
    expect(WEBSITE_AGENT.skills.items).toHaveLength(4)
    expect(WEBSITE_AGENT.versions.rows.map((r) => r.version)).toEqual(["v4", "v3", "v2", "v1"])
    expect(WEBSITE_AGENT.tests.stats).toHaveLength(3)
  })

  it("does not name a model or use the opencode provider", () => {
    expect(text.toLowerCase()).not.toContain("deepseek")
    expect(text.toLowerCase()).not.toContain("gpt-")
    expect(text.toLowerCase()).not.toContain("opencode")
    expect(WEBSITE_AGENT.settings.provider).toBe("vcodex")
    expect(WEBSITE_AGENT.settings.model).toBe("Default")
  })

  it("labels the first-sync voice line as the design does", () => {
    expect(WEBSITE_AGENT.firstSync.voiceFrom).toBe("Grok")
  })
})