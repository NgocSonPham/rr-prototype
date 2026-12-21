import { describe, expect, it } from "vitest"
import { agentPatch, grantedToolRows, skillRows } from "./agents"
import type { AgentConfig } from "./agents"

const NOW = new Date("2026-12-08T17:00:00Z")

const config = (over: Partial<AgentConfig> = {}): AgentConfig => ({
  provider: "Anthropic",
  model: "claude-sonnet-5-5",
  runtime: "claude-agent-sdk",
  effort: "medium",
  budgetPerDay: 2.5,
  tools: ["blackboard.read", "brand.check"],
  skills: ["brand-voice-review"],
  needsApproval: ["content.publish"],
  off: [],
  ...over,
})

describe("grantedToolRows", () => {
  it("copies description, risk and server from the catalogue", () => {
    const [row] = grantedToolRows("ollie", ["brand.check"])
    expect(row).toEqual({
      agent_id: "ollie",
      name: "brand.check",
      description: "Score a draft against the voice guide",
      risk: "read",
      server: "crew",
    })
  })

  it("keeps publish risk, so the worker asks before publishing", () => {
    const [row] = grantedToolRows("zip", ["facebook.page.post"])
    expect(row.risk).toBe("publish")
    expect(row.server).toBe("facebook")
  })

  it("drops tools switched Off: the schema has no per-tool deny column", () => {
    const rows = grantedToolRows("inky", ["media.generate", "web.build"], ["web.build"])
    expect(rows.map((r) => r.name)).toEqual(["media.generate"])
  })

  it("keeps tools that are not in the catalogue with the fallback description", () => {
    const [row] = grantedToolRows("chief", ["custom.thing"])
    expect(row.description).toBe("Custom tool")
    expect(row.risk).toBe("read")
  })
})

describe("skillRows", () => {
  it("makes one row per skill in the editor's order", () => {
    expect(skillRows("inky", ["post-facebook", "landing-page"])).toEqual([
      { agent_id: "inky", skill_id: "post-facebook" },
      { agent_id: "inky", skill_id: "landing-page" },
    ])
  })

  it("makes no rows for an empty list, so the save can clear the set", () => {
    expect(skillRows("bea", [])).toEqual([])
  })
})

describe("agentPatch", () => {
  it("saves the model columns and stamps updated_at", () => {
    expect(agentPatch(config(), NOW)).toEqual({
      provider: "Anthropic",
      model: "claude-sonnet-5-5",
      runtime: "claude-agent-sdk",
      effort: "medium",
      budget_per_day: 2.5,
      needs_approval: ["content.publish"],
      updated_at: "2026-12-08T17:00:00.000Z",
    })
  })

  it("keeps non-tool approval rules that the editor never shows", () => {
    const patch = agentPatch(config({ needsApproval: ["plan.run", "budget.change", "media.generate"] }), NOW)
    expect(patch.needs_approval).toEqual(["plan.run", "budget.change", "media.generate"])
  })

  it("does not mutate the config it is given", () => {
    const cfg = config()
    const patch = agentPatch(cfg, NOW)
    patch.needs_approval.push("x")
    expect(cfg.needsApproval).toEqual(["content.publish"])
  })
})
