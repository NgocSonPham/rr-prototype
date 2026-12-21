import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { agent, instructionsFor, loadAgents, turnEndings } from "../src"
import { AGENT_IDS, AgentDefinitionSchema } from "../src/schema"

describe("agent definitions", () => {
  it("loads and validates all eight definitions against the schema", () => {
    const agents = loadAgents()
    expect(agents).toHaveLength(8)
    expect(agents.map((a) => a.id).sort()).toEqual([...AGENT_IDS].sort())
    for (const definition of agents) {
      expect(AgentDefinitionSchema.safeParse(definition).success, definition.id).toBe(true)
      expect(definition.tools.length, `${definition.id} needs at least one tool`).toBeGreaterThan(0)
      expect(definition.skills.length, `${definition.id} needs at least one skill`).toBeGreaterThan(0)
    }
  })

  it("rejects a definition with an unknown agent id, tool or effort", () => {
    const chief = agent("chief")
    expect(AgentDefinitionSchema.safeParse({ ...chief, id: "nobody" }).success).toBe(false)
    expect(AgentDefinitionSchema.safeParse({ ...chief, tools: ["tools.makeCoffee"] }).success).toBe(false)
    expect(AgentDefinitionSchema.safeParse({ ...chief, effort: "maximum" }).success).toBe(false)
    expect(AgentDefinitionSchema.safeParse({ ...chief, handoffs: [{ to: "nobody", when: "never" }] }).success).toBe(false)
  })

  it("ends every turn with done, handoff or ask_human", () => {
    expect(turnEndings()).toEqual(["done", "handoff", "ask_human"])
    for (const definition of loadAgents()) {
      expect(definition.turnEndings, definition.id).toEqual(["done", "handoff", "ask_human"])
    }
    // The contract is not optional: a definition without it does not validate.
    const { turnEndings: _dropped, ...chiefWithoutTurnEndings } = agent("chief")
    expect(AgentDefinitionSchema.safeParse(chiefWithoutTurnEndings).success).toBe(false)
  })

  it("gives each agent one markdown prompt under 40 lines that states the contract", () => {
    for (const id of AGENT_IDS) {
      const prompt = instructionsFor(id)
      expect(prompt.length, `${id} has an empty prompt`).toBeGreaterThan(0)
      expect(prompt.trim().split("\n").length, `${id}.md is over 40 lines`).toBeLessThanOrEqual(40)
      for (const ending of ["done", "handoff", "ask_human"]) {
        expect(prompt, `${id}.md must name ${ending}`).toContain(ending)
      }
      expect(agent(id).instructions, `${id} should load its own prompt file`).toBe(prompt)
    }
  })

  it("matches the prototype crew's approvals", () => {
    // Copied from apps/prototype/src/lib/mock.ts (AGENTS[].needsApproval).
    const expected: Record<string, string[]> = {
      chief: ["plan.run", "budget.change"],
      ollie: [],
      inky: ["content.publish"],
      bea: [],
      zip: ["facebook.page.post", "instagram.publish", "linkedin.profile.post"],
      coco: ["reply.off_template"],
      closer: ["messenger.send"],
      scout: [],
    }
    for (const definition of loadAgents()) {
      expect(
        definition.needsApproval.map((rule) => rule.action).sort(),
        definition.id,
      ).toEqual(expected[definition.id].slice().sort())
    }
  })

  it("keeps each prompt plain markdown, not a template with placeholders", () => {
    for (const id of AGENT_IDS) {
      const prompt = instructionsFor(id)
      expect(prompt, `${id}.md needs a title`).toMatch(/^# /)
      expect(prompt, `${id}.md should not contain placeholders`).not.toMatch(/\{\{|\$\{/)
    }
  })

  it("reads the prompt files from disk", () => {
    const chief = readFileSync(new URL("../prompts/chief.md", import.meta.url), "utf8").trim()
    expect(agent("chief").instructions).toBe(chief)
  })
})
