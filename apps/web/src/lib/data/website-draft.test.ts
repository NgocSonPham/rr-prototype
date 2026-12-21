import { describe, expect, it } from "vitest"
import { duplicateSources, type AgentRow, type VersionRow } from "./website-draft"

const agent = (id: string, name: string, live: string | null = null): AgentRow => ({ id, name, setup_locale: "en", live_version_id: live })
const version = (id: string, agentId: string, number: number, state: string): VersionRow => ({ id, agent_id: agentId, number, state, revision: `rev-${id}` })

describe("duplicateSources", () => {
  it("lists each assistant once, with its draft, else its live version", () => {
    const rows = duplicateSources(
      [agent("a", "Alpha", "a1"), agent("b", "Beta", "b2"), agent("c", "Empty")],
      [version("a3", "a", 3, "draft"), version("a1", "a", 1, "published"), version("a2", "a", 2, "published"),
        version("b2", "b", 2, "published"), version("b1", "b", 1, "published")],
    )
    expect(rows).toEqual([
      { agentId: "a", agentName: "Alpha", versionId: "a3", number: 3, revision: "rev-a3", from: "draft" },
      { agentId: "b", agentName: "Beta", versionId: "b2", number: 2, revision: "rev-b2", from: "live" },
    ])
  })
})
