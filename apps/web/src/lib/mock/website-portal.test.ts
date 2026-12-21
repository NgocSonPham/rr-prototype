import { describe, expect, it } from "vitest"
import { demoAssistant, demoKnowledge, demoTests, demoVersion } from "./website-portal"

describe("Website assistant samples", () => {
  it("starts on the same Consultant for missing or stale selections", () => {
    for (const id of [null, "iki", "consultant"]) {
      const sample = demoAssistant(id)
      expect(sample.agent.id).toBe("consultant")
      expect(sample.demo.site?.agent_id).toBe(sample.agent.id)
      expect(sample.demo.site?.name).toBe(sample.agent.name)
      expect(sample).not.toHaveProperty("live")
      expect(sample.agent.live.version).toBe("v" + demoVersion("live").number)
      expect(sample.publish.version).toBe("v" + demoVersion("draft").number)
      expect(demoTests().target?.versionId).toBe(demoKnowledge(sample.agent.id).draft?.version_id)
    }
  })
  it("never gives the unconnected assistant Consultant's versions or knowledge", () => {
    const sample = demoAssistant("moozie")
    expect(sample.agent.name).toBe("Moozie FAQ")
    expect(sample.demo.scope.agentId).toBe("moozie")
    expect(sample.demo.site).toBeNull()
    expect(sample.agent.live.version).toBe("")
    expect(sample.publish.version).toBe("")
    expect(sample.versions.rows).toEqual([])
    expect(demoKnowledge(sample.agent.id).items).toEqual([])
    expect(demoAssistant("consultant").versions.rows).toHaveLength(4)
  })
})
