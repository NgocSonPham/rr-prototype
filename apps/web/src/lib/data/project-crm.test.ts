import { describe, expect, it } from "vitest"
import { ALL_LEADS, applyLeadQuery, filterLeads, NO_ASSISTANT, type LeadFilterBuilder, type ProjectLead } from "./project-crm"

/** Records the filter calls a Supabase builder would get. */
function recorder() {
  const calls: unknown[][] = []
  const builder: LeadFilterBuilder = {
    eq: (...args) => calls.push(["eq", ...args]),
    is: (...args) => calls.push(["is", ...args]),
    or: (...args) => calls.push(["or", ...args]),
    overlaps: (...args) => calls.push(["overlaps", ...args]),
  }
  return { builder, calls }
}

describe("leads server query", () => {
  it("always scopes to the project", () => {
    const { builder, calls } = recorder()
    applyLeadQuery(builder, "ws-1", ALL_LEADS)
    expect(calls).toEqual([["eq", "workspace_id", "ws-1"]])
  })

  it("adds status, source, assistant and tags", () => {
    const { builder, calls } = recorder()
    applyLeadQuery(builder, "ws", { ...ALL_LEADS, stage: "won", source: "Import", assistant: "a-1", tags: ["vip", "book"] })
    expect(calls).toEqual([
      ["eq", "workspace_id", "ws"], ["eq", "stage", "won"], ["eq", "source", "Import"], ["eq", "agent_id", "a-1"], ["overlaps", "tags", ["vip", "book"]],
    ])
  })

  it("New also matches leads with no or an unknown stage; No assistant matches null", () => {
    const { builder, calls } = recorder()
    applyLeadQuery(builder, "ws", { ...ALL_LEADS, stage: "new", assistant: NO_ASSISTANT })
    expect(calls).toContainEqual(["or", "stage.is.null,stage.not.in.(engaged,offered,won,lost)"])
    expect(calls).toContainEqual(["is", "agent_id", null])
  })

  it("leaves the status out for the status counts", () => {
    const { builder, calls } = recorder()
    applyLeadQuery(builder, "ws", { ...ALL_LEADS, stage: "won" }, "stage")
    expect(calls).toEqual([["eq", "workspace_id", "ws"]])
  })

  it("searches email and name with escaped, quoted patterns and tags whole", () => {
    const { builder, calls } = recorder()
    applyLeadQuery(builder, "ws", { ...ALL_LEADS, search: ' 50%_off,"VIP" ' })
    expect(calls[1]).toEqual(["or", String.raw`email.ilike."%50\\%\\_off,\"VIP\"%",name.ilike."%50\\%\\_off,\"VIP\"%",tags.cs.{"50%_off,\"vip\""}`])
  })
})

describe("filterLeads (mock mode)", () => {
  const lead = (id: string, patch: Partial<ProjectLead>): ProjectLead => ({
    id, email: `${id}@example.com`, name: "", stage: "new", source: "Manual", widgetId: null, agentId: null, conversationId: null, tags: [], createdAt: "2026-12-01", ...patch,
  })
  const leads = [
    lead("a", { stage: "won", tags: ["vip"], createdAt: "2026-12-03" }),
    lead("b", { source: "Website chat", agentId: "x", createdAt: "2026-12-02" }),
    lead("c", { name: "Carla", tags: ["book"], createdAt: "2026-12-01" }),
  ]
  it("follows the same rules as the server query", () => {
    expect(filterLeads(leads, { ...ALL_LEADS, stage: "won" }).map((l) => l.id)).toEqual(["a"])
    expect(filterLeads(leads, { ...ALL_LEADS, assistant: NO_ASSISTANT }).map((l) => l.id)).toEqual(["a", "c"])
    expect(filterLeads(leads, { ...ALL_LEADS, tags: ["book", "vip"], sort: "oldest" }).map((l) => l.id)).toEqual(["c", "a"])
    expect(filterLeads(leads, { ...ALL_LEADS, search: "carla" }).map((l) => l.id)).toEqual(["c"])
    expect(filterLeads(leads, { ...ALL_LEADS, search: "vip" }).map((l) => l.id)).toEqual(["a"])
  })
})
