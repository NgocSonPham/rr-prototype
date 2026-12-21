import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { loadAgents } from "../src/definitions.js"
import { SKILLS, skillSection, skillsFirstFor, skillsForTurn } from "../src/skills.js"
// @ts-expect-error plain ESM script without types
import { render } from "../scripts/gen-skills.mjs"

describe("skill library", () => {
  it("skills.generated.ts is in sync with skills/*.md (run pnpm --filter @rr/agents gen:skills)", () => {
    expect(readFileSync(new URL("../src/skills.generated.ts", import.meta.url), "utf8")).toBe(render())
  })

  it("every skill an agent lists exists, and lists that agent", () => {
    for (const agent of loadAgents()) {
      for (const name of agent.skills) {
        const s = SKILLS.find((x) => x.name === name)
        expect(s, `${agent.id} → ${name}`).toBeDefined()
        expect(s!.agents, `${name} should list ${agent.id}`).toContain(agent.id)
      }
    }
  })

  it("each skill is small enough to load (under ~900 tokens)", () => {
    for (const s of SKILLS) expect(s.tokens, s.name).toBeLessThan(900)
  })

  it("loads skills in order within the budget and lists the rest by name", () => {
    const scout = loadAgents().find((a) => a.id === "scout")!
    const all = skillsForTurn(scout.skills)
    // Loaded in order while they fit the budget; the rest are listed by name.
    expect([...all.loaded, ...all.listed].map((s) => s.name).sort()).toEqual([...scout.skills].sort())
    expect(all.loaded.map((s) => s.name)).toEqual(scout.skills.filter((n) => all.loaded.some((s) => s.name === n)))
    expect(skillsForTurn(scout.skills, undefined, skillsFirstFor("T2 Niche scorecard")).loaded[0]!.name).toBe("niche-finder")
    const tight = skillsForTurn(scout.skills, 700, ["facebook-group-vetting"])
    expect(tight.loaded[0].name).toBe("facebook-group-vetting")
    expect(tight.listed.length).toBeGreaterThan(0)
    expect(skillSection(scout.skills)).toContain("# Facebook group vetting")
  })

  it("has the platform playbooks for the writer and the publisher", () => {
    for (const name of ["facebook-page-playbook", "linkedin-post-playbook"]) {
      const s = SKILLS.find((x) => x.name === name)
      expect(s, name).toBeDefined()
      expect(s!.agents).toEqual(["inky", "zip"])
    }
    const linkedin = SKILLS.find((x) => x.name === "linkedin-post-playbook")!.body
    expect(linkedin).toContain("see more")
    expect(linkedin).toContain("first comment")
    expect(SKILLS.find((x) => x.name === "facebook-page-playbook")!.body).toContain("tag a friend")
  })
})
