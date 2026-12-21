import { randomUUID } from "node:crypto"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { ConnectError } from "../../connect/oauth"
import type { Caller } from "../../connect/server"

const auth = vi.hoisted(() => ({
  caller: vi.fn(),
  read: vi.fn(),
  write: vi.fn(),
  rpc: vi.fn(),
}))

vi.mock("../../connect/server", async (original) => ({
  ...(await original<typeof import("../../connect/server")>()),
  callerFromToken: auth.caller,
  resolveWorkspace: auth.read,
  resolveActiveWorkspace: auth.write,
  adminClient: () => ({ rpc: auth.rpc }),
}))

const { handleKnowledge, isRevisionToken } = await import("./http")
const { handleKnowledgeUploads } = await import("./uploads-http")
const { memoryState, memoryStore, row } = await import("./memory-store.test-helper")

const workspaceId = randomUUID()
const agentId = randomUUID()
const caller = { user: { id: randomUUID() }, client: {}, name: "Lan" } as unknown as Caller

function post(body: Record<string, unknown>, token: string | null = "token"): Request {
  return new Request("http://localhost/api/website-agent/knowledge", {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ workspace_id: workspaceId, agent_id: agentId, ...body }),
  })
}

beforeEach(() => {
  auth.caller.mockReset().mockResolvedValue(caller)
  auth.read.mockReset().mockResolvedValue(workspaceId)
  auth.write.mockReset().mockResolvedValue(workspaceId)
})

describe("knowledge API auth", () => {
  it("needs a bearer token", async () => {
    const response = await handleKnowledge(post({ action: "list" }, null))
    expect(response.status).toBe(401)
    expect(await response.json()).toMatchObject({ error: "not_signed_in" })
    expect(auth.caller).not.toHaveBeenCalled()
  })

  it("maps an invalid session to 401 and a non-member to 403", async () => {
    auth.caller.mockRejectedValueOnce(new ConnectError("not_signed_in", "invalid session"))
    expect((await handleKnowledge(post({ action: "list" }))).status).toBe(401)
    auth.read.mockRejectedValueOnce(new ConnectError("not_member", "not a member"))
    const response = await handleKnowledge(post({ action: "list" }))
    expect(response.status).toBe(403)
    expect(await response.json()).toMatchObject({ error: "not_member", message: "You do not have access to this project." })
  })

  it("reads with membership but writes only in the signed active project", async () => {
    const state = memoryState([row(randomUUID())])
    const storeFor = () => memoryStore(state)
    expect((await handleKnowledge(post({ action: "list" }), storeFor)).status).toBe(200)
    expect(auth.read).toHaveBeenCalledWith(caller, workspaceId)
    expect(auth.write).not.toHaveBeenCalled()

    auth.write.mockRejectedValueOnce(new ConnectError("not_active_workspace", "changed"))
    const response = await handleKnowledge(post({ action: "create", revision: `live:${state.agent.live_version_id}`,
      item: { kind: "note", title: "T", body: "B" } }), storeFor)
    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ error: "not_active_workspace" })
    expect(state.saves).toHaveLength(0)
  })

  it("refuses a viewer's write with 403", async () => {
    const state = memoryState([], { canWrite: false })
    const response = await handleKnowledge(post({ action: "create", revision: `live:${state.agent.live_version_id}`,
      item: { kind: "note", title: "T", body: "B" } }), () => memoryStore(state))
    expect(response.status).toBe(403)
    expect(await response.json()).toMatchObject({ error: "forbidden" })
  })

  it("validates scope, ids and revision tokens before touching the store", async () => {
    const storeFor = vi.fn()
    expect((await handleKnowledge(post({ action: "list", agent_id: "../x" }), storeFor)).status).toBe(400)
    expect((await handleKnowledge(post({ action: "get", id: "1; drop" }), storeFor)).status).toBe(400)
    expect((await handleKnowledge(post({ action: "delete", id: randomUUID(), revision: "nope" }), storeFor)).status).toBe(400)
    expect((await handleKnowledge(post({ action: "explode" }), storeFor)).status).toBe(400)
    expect(isRevisionToken("live:none")).toBe(true)
    expect(isRevisionToken(`live:${randomUUID()}`)).toBe(true)
    expect(isRevisionToken("live:x")).toBe(false)
  })

  it("returns 409 with the fresh state on a stale revision", async () => {
    const state = memoryState([row(randomUUID())])
    const response = await handleKnowledge(post({ action: "create", revision: randomUUID(),
      item: { kind: "note", title: "T", body: "B" } }), () => memoryStore(state))
    expect(response.status).toBe(409)
    const body = await response.json()
    expect(body).toMatchObject({ error: "draft_conflict", state: { revision: `live:${state.agent.live_version_id}` } })
    expect(body.state.items).toHaveLength(1)
  })

  it("guards the upload routes the same way", async () => {
    expect((await handleKnowledgeUploads(post({ action: "list" }, null), { model: () => null })).status).toBe(401)
    expect((await handleKnowledgeUploads(post({ action: "get", upload_id: "x" }), { model: () => null })).status).toBe(400)
    auth.write.mockRejectedValueOnce(new ConnectError("not_member", "no"))
    expect((await handleKnowledgeUploads(post({ action: "start", file_name: "a.md", size: 10 }), { model: () => null })).status).toBe(403)
    expect(auth.write).toHaveBeenCalled()
  })
})

it("syncs only selected current lineages from the signed draft, never submitted text or restored removals", async () => {
  const [id, unchecked, held, removed] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()] as const
  const state = memoryState([
    row(id, { kind: "faq", title: "When?", body: "Today" }),
    row(unchecked, { kind: "faq" }), row(held, { kind: "faq", title: "Q52" }),
  ], { draft: { persona: "", skills: [], brain_item_ids: [id, unchecked, held] } })
  const request = () => post({ action: "sync_tests", ids: [id, held, id], removed: [unchecked, removed], question: "Forged" })
  auth.rpc.mockResolvedValueOnce({ data: { created: 1 } })
  expect((await handleKnowledge(request(), () => memoryStore(state))).status).toBe(200)
  expect(auth.write).toHaveBeenCalledWith(caller, workspaceId)
  expect(auth.rpc).toHaveBeenCalledWith("sync_knowledge_tests", {
    p_workspace_id: workspaceId, p_agent_id: agentId, p_actor_id: caller.user.id, p_revision: state.draft!.revision,
    p_items: [{ id, question: "When?", expectation: "Gives this answer: Today" }, { id: removed, removed: true }],
  })
  state.canWrite = false
  expect((await handleKnowledge(request(), () => memoryStore(state))).status).toBe(403)
  expect(auth.rpc).toHaveBeenCalledTimes(1)
})
