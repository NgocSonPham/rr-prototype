import { initialVoice } from "./personality"
import { randomUUID } from "node:crypto"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { ConnectError } from "../../connect/oauth"
import type { Caller } from "../../connect/server"

const auth = vi.hoisted(() => ({ caller: vi.fn(), read: vi.fn(), write: vi.fn() }))

vi.mock("../../connect/server", async (original) => ({
  ...(await original<typeof import("../../connect/server")>()),
  callerFromToken: auth.caller,
  resolveWorkspace: auth.read,
  resolveActiveWorkspace: auth.write,
  adminClient: () => null,
}))

const { handleBehaviour } = await import("./http")
const { memoryState, memoryStore } = await import("../knowledge/memory-store.test-helper")

const workspaceId = randomUUID()
const agentId = randomUUID()
const caller = { user: { id: randomUUID() }, client: {}, name: "Lan" } as unknown as Caller

function post(body: Record<string, unknown>, token: string | null = "token"): Request {
  return new Request("http://localhost/api/website-agent/behaviour", {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ workspace_id: workspaceId, agent_id: agentId, ...body }),
  })
}

function setup(options: { canWrite?: boolean } = {}) {
  const state = memoryState([], options)
  state.live!.snapshot.skills = [{ name: "short-replies", markdown: "# Short replies\n\nKeep replies to three sentences." }]
  const call = (body: Record<string, unknown>, token?: string | null) => handleBehaviour(post(body, token), () => memoryStore(state))
  return { state, call }
}

beforeEach(() => {
  auth.caller.mockReset().mockResolvedValue(caller)
  auth.read.mockReset().mockResolvedValue(workspaceId)
  auth.write.mockReset().mockResolvedValue(workspaceId)
})

describe("behaviour API auth", () => {
  it("needs a bearer token and membership", async () => {
    const { call } = setup()
    expect((await call({ action: "get" }, null)).status).toBe(401)
    expect(auth.caller).not.toHaveBeenCalled()
    auth.read.mockRejectedValueOnce(new ConnectError("not_member", "not a member"))
    const response = await call({ action: "get" })
    expect(response.status).toBe(403)
    expect(await response.json()).toMatchObject({ error: "not_member" })
  })

  it("reads with membership but writes only in the signed active project", async () => {
    const { call, state } = setup()
    const read = await (await call({ action: "get" })).json()
    expect(auth.read).toHaveBeenCalled()
    auth.write.mockRejectedValueOnce(new ConnectError("not_active_workspace", "switched"))
    const response = await call({ action: "settings", revision: read.revision, settings: { tone: "warm" } })
    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ error: "not_active_workspace" })
    expect(state.saves).toHaveLength(0)
  })

  it("lets a viewer read but not write", async () => {
    const { call, state } = setup({ canWrite: false })
    const read = await (await call({ action: "get" })).json()
    expect(read).toMatchObject({ can_write: false, has_draft: false })
    const response = await call({ action: "rule_toggle", revision: read.revision, name: "short-replies", on: false })
    expect(response.status).toBe(403)
    expect(await response.json()).toMatchObject({ error: "forbidden", message: expect.stringContaining("not change") })
    expect(state.saves).toHaveLength(0)
  })
})

describe("behaviour API writes", () => {
  it("writes settings and rules to the draft snapshot, chaining revisions", async () => {
    const { call, state } = setup()
    let current = await (await call({ action: "get" })).json()
    expect(current.revision).toBe(`live:${state.agent.live_version_id}`)
    expect(current.rules).toEqual([expect.objectContaining({ name: "short-replies", title: "Short replies", summary: "Keep replies to three sentences.", on: true })])

    current = await (await call({ action: "settings", revision: current.revision, settings: { tone: "professional", always_ask: ["Wholesale"] } })).json()
    expect(current).toMatchObject({ changed: true, has_draft: true, behaviour: { tone: "professional", always_ask: ["Wholesale"] } })

    current = await (await call({ action: "rule_save", revision: current.revision, rule: { title: "Bulk orders", when: "asks for 10 copies", steps: "ask for their email" } })).json()
    expect(current).toMatchObject({ changed: true, name: "bulk-orders" })
    expect(current.rules.map((rule: { name: string; status: string }) => [rule.name, rule.status])).toEqual([["short-replies", "unchanged"], ["bulk-orders", "new"]])

    current = await (await call({ action: "rule_toggle", revision: current.revision, name: "short-replies", on: false })).json()
    expect(current.rules[0]).toMatchObject({ on: false, status: "edited" })

    // The stored snapshot keeps the persona and knowledge and adds the new fields.
    const saved = state.draft!.snapshot
    expect(saved).toMatchObject({
      persona: "Persona",
      brain_item_ids: [],
      behaviour: { tone: "professional", tone_note: "", language: "match", always_ask: ["Wholesale"], when_unsure: "offer_contact", handoff_message: "" },
    })
    expect(saved.skills).toEqual([
      { name: "short-replies", markdown: "# Short replies\n\nKeep replies to three sentences.", off: true },
      { name: "bulk-orders", markdown: expect.stringMatching(/^---\nname: bulk-orders\n[\s\S]*## Steps\nThe assistant should ask for their email\.\n$/) },
    ])
    expect(state.saves.every((save) => save.newRows.length === 0 && save.actor.name === "Lan")).toBe(true)
  })

  it("answers a stale revision with 409 and the fresh state, without writing", async () => {
    const { call, state } = setup()
    const first = await (await call({ action: "get" })).json()
    await call({ action: "settings", revision: first.revision, settings: { language: "vi" } })
    const response = await call({ action: "settings", revision: first.revision, settings: { language: "en" } })
    expect(response.status).toBe(409)
    const body = await response.json()
    expect(body).toMatchObject({ error: "draft_conflict", state: { behaviour: { language: "vi" }, revision: state.draft!.revision } })
    expect(state.saves).toHaveLength(1)
  })

  it("answers a race caught by the transaction with 409", async () => {
    const { call, state } = setup()
    const first = await (await call({ action: "get" })).json()
    state.beforeSave = () => { state.agent.live_version_id = randomUUID() }
    const response = await call({ action: "rule_delete", revision: first.revision, name: "short-replies" })
    expect(response.status).toBe(409)
    expect(state.saves).toHaveLength(0)
  })

  it("does not write when nothing changes", async () => {
    const { call, state } = setup()
    const first = await (await call({ action: "get" })).json()
    const same = await (await call({ action: "settings", revision: first.revision, settings: { language: "match" } })).json()
    expect(same).toMatchObject({ changed: false, revision: first.revision })
    expect(state.saves).toHaveLength(0)
  })

  it("refuses bad input, a missing revision and unknown actions", async () => {
    const { call } = setup()
    const { revision } = await (await call({ action: "get" })).json()
    expect((await call({ action: "settings", revision, settings: { tone: "angry" } })).status).toBe(400)
    expect((await call({ action: "rule_save", revision, rule: { title: "", when: "a", steps: "b" } })).status).toBe(400)
    expect((await call({ action: "rule_toggle", revision, name: "short-replies" })).status).toBe(400)
    expect((await call({ action: "rule_toggle", revision, name: "missing", on: false })).status).toBe(404)
    expect((await call({ action: "settings", settings: { tone: "warm" } })).status).toBe(400)
    expect((await call({ action: "publish", revision })).status).toBe(400)
  })
})

it("round-trips voice and examples through draft revisions without changing live or allowing viewers", async () => {
  const { state, call } = setup()
  const first = await (await call({ action: "get" })).json()
  const settings = {
    personality: initialVoice("warm"), tone: "warm", language: "vi", tone_note: "Be kind.",
    examples: [{ visitor: "Hi", preferred: "Welcome!", avoid: "" }],
  }
  const body = { action: "settings", revision: first.revision, settings }
  const saved = await (await call(body)).json()
  expect(saved.behaviour).toMatchObject(settings)
  expect(state.live!.snapshot.behaviour?.personality).toBeUndefined()
  expect((await call(body)).status).toBe(409)
  const read = await (await call({ action: "get" })).json()
  expect(read.behaviour).toEqual(saved.behaviour)
  expect((await call({ ...body, revision: read.revision, settings: { examples: [{ visitor: "", preferred: "Hi", avoid: "" }] } })).status).toBe(400)
  expect((await setup({ canWrite: false }).call(body)).status).toBe(403)
})
