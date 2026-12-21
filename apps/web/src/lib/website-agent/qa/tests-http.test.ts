import { randomUUID } from "node:crypto"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { ConnectError } from "../../connect/oauth"
import { QaError } from "./errors"

const auth = vi.hoisted(() => ({ caller: vi.fn(), read: vi.fn(), write: vi.fn(), scope: vi.fn() }))
const service = vi.hoisted(() => ({
  list: vi.fn(), add: vi.fn(), update: vi.fn(), remove: vi.fn(), removeMany: vi.fn(), tag: vi.fn(),
  start: vi.fn(), run: vi.fn(), finish: vi.fn(),
}))

vi.mock("../../connect/server", async (original) => ({
  ...(await original<typeof import("../../connect/server")>()),
  callerFromToken: auth.caller,
  resolveWorkspace: auth.read,
  resolveActiveWorkspace: auth.write,
  adminClient: () => ({}),
}))
vi.mock("./service", () => ({ resolveQaScope: auth.scope, qaVersions: async () => ({ live: null, draft: null }) }))
vi.mock("./tests-service", () => ({
  listTests: service.list, addTest: service.add, updateTest: service.update, removeTest: service.remove,
  removeTests: service.removeMany, tagTests: service.tag,
  startTestRun: service.start, runTestCase: service.run, finishTestRun: service.finish,
}))

const { handleTests } = await import("./tests-http")

const scope = { workspaceId: randomUUID(), agentId: randomUUID(), widgetId: randomUUID() }
const deps = { agent: null, judge: null }

function post(body: Record<string, unknown>, token: string | null = "token") {
  return new Request("http://localhost/api/website-agent/tests", {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ ...scope, ...body }),
  })
}

beforeEach(() => {
  auth.caller.mockReset().mockResolvedValue({ user: { id: randomUUID() }, client: {} })
  auth.read.mockReset().mockResolvedValue(scope.workspaceId)
  auth.write.mockReset().mockResolvedValue(scope.workspaceId)
  auth.scope.mockReset().mockImplementation(async (_caller, value) => ({ ...value, canWrite: true }))
  for (const fn of Object.values(service)) fn.mockReset().mockResolvedValue({ ok: true })
})

describe("tests API", () => {
  it("needs a session and a valid body", async () => {
    expect((await handleTests(post({ action: "list" }, null), deps)).status).toBe(401)
    expect((await handleTests(post({ action: "nope" }), deps)).status).toBe(400)
    expect((await handleTests(post({ action: "add", question: " ", expectation: "x" }), deps)).status).toBe(400)
    expect((await handleTests(post({ action: "add", question: "q", expectation: "x".repeat(501) }), deps)).status).toBe(400)
    expect(auth.caller).not.toHaveBeenCalled()
  })

  it("reads with membership and writes only in the signed active project", async () => {
    expect((await handleTests(post({ action: "list" }), deps)).status).toBe(200)
    expect(auth.read).toHaveBeenCalledOnce()
    expect(auth.write).not.toHaveBeenCalled()
    expect((await handleTests(post({ action: "add", question: "Do you ship?", expectation: "Say yes, worldwide." }), deps)).status).toBe(200)
    expect(auth.write).toHaveBeenCalledOnce()
    expect(service.add).toHaveBeenCalledWith({}, expect.objectContaining({ canWrite: true }), "Do you ship?", "Say yes, worldwide.", undefined)

    auth.write.mockRejectedValueOnce(new ConnectError("not_active_workspace", "changed"))
    const moved = await handleTests(post({ action: "start" }), deps)
    expect(moved.status).toBe(409)
    expect(service.start).not.toHaveBeenCalled()
  })

  it("updates a test's wording in the signed active project, with the same limits as adding", async () => {
    const testId = randomUUID()
    expect((await handleTests(post({ action: "update", testId: "nope", question: "q", expectation: "e" }), deps)).status).toBe(400)
    expect((await handleTests(post({ action: "update", testId, question: " ", expectation: "e" }), deps)).status).toBe(400)
    expect((await handleTests(post({ action: "update", testId, question: "q", expectation: "x".repeat(501) }), deps)).status).toBe(400)
    expect(service.update).not.toHaveBeenCalled()

    expect((await handleTests(post({ action: "update", testId, question: " Do you ship? ", expectation: "Say yes." }), deps)).status).toBe(200)
    expect(auth.write).toHaveBeenCalledOnce()
    expect(auth.read).not.toHaveBeenCalled()
    expect(service.update).toHaveBeenCalledWith({}, expect.objectContaining({ canWrite: true }), testId, "Do you ship?", "Say yes.", undefined)
    expect((await handleTests(post({ action: "update", testId, question: "q", expectation: "e", tags: [" Pricing ", "faq"] }), deps)).status).toBe(200)
    expect(service.update).toHaveBeenLastCalledWith({}, expect.anything(), testId, "q", "e", ["Pricing", "faq"])
    expect((await handleTests(post({ action: "update", testId, question: "q", expectation: "e", tags: ["x".repeat(41)] }), deps)).status).toBe(400)
    expect((await handleTests(post({ action: "update", testId, question: "q", expectation: "e", tags: Array.from({ length: 21 }, (_, i) => `t${i}`) }), deps)).status).toBe(400)

    service.update.mockRejectedValueOnce(new QaError("tests_forbidden", 403))
    expect((await handleTests(post({ action: "update", testId, question: "q", expectation: "e" }), deps)).status).toBe(403)
    service.update.mockRejectedValueOnce(new QaError("test_not_found", 404))
    expect((await handleTests(post({ action: "update", testId, question: "q", expectation: "e" }), deps)).status).toBe(404)
  })

  it("removes and tags many tests, as a writer in the active project", async () => {
    const ids = [randomUUID(), randomUUID()]
    expect((await handleTests(post({ action: "removeMany", testIds: [] }), deps)).status).toBe(400)
    expect((await handleTests(post({ action: "removeMany", testIds: ["nope"] }), deps)).status).toBe(400)
    expect((await handleTests(post({ action: "removeMany", testIds: ids }), deps)).status).toBe(200)
    expect(service.removeMany).toHaveBeenCalledWith({}, expect.objectContaining({ canWrite: true }), ids)
    expect((await handleTests(post({ action: "tag", testIds: ids, add: ["vip"] }), deps)).status).toBe(400)
    expect((await handleTests(post({ action: "tag", testIds: ids, add: ["vip"], remove: [""] }), deps)).status).toBe(400)
    expect((await handleTests(post({ action: "tag", testIds: ids, add: ["vip"], remove: ["old"] }), deps)).status).toBe(200)
    expect(service.tag).toHaveBeenCalledWith({}, expect.anything(), ids, ["vip"], ["old"])
    expect((await handleTests(post({ action: "restore" }), deps)).status).toBe(400)
    expect(auth.write).toHaveBeenCalledTimes(2)
    expect(auth.read).not.toHaveBeenCalled()
  })

  it("maps a non-member to 403 and a hidden scope to 404 with a plain message", async () => {
    auth.read.mockRejectedValueOnce(new ConnectError("not_member", "no"))
    expect((await handleTests(post({ action: "list" }), deps)).status).toBe(403)
    auth.scope.mockRejectedValueOnce(new QaError("scope_not_found", 404))
    const hidden = await handleTests(post({ action: "list" }), deps)
    expect(hidden.status).toBe(404)
    expect(await hidden.json()).toMatchObject({ error: "scope_not_found", message: "This assistant is unavailable." })
  })

  it("passes the models to a case and reports the hourly limit and stale draft plainly", async () => {
    const runId = randomUUID()
    const models = { agent: vi.fn(), judge: vi.fn() }
    await handleTests(post({ action: "case", runId, key: "book2:about-en" }), models)
    expect(service.run).toHaveBeenCalledWith({}, expect.anything(), runId, "book2:about-en", models)

    service.start.mockRejectedValueOnce(new QaError("test_limit", 429))
    const limited = await handleTests(post({ action: "start" }), deps)
    expect(limited.status).toBe(429)
    expect((await limited.json()).message).toMatch(/6 times an hour/)

    service.run.mockRejectedValueOnce(new QaError("test_stale", 409))
    expect((await handleTests(post({ action: "case", runId, key: "own:x" }), deps)).status).toBe(409)
    expect((await handleTests(post({ action: "finish", runId, outcome: "maybe" }), deps)).status).toBe(400)
  })

  it("hides unexpected failures behind a retryable 503", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {})
    service.list.mockRejectedValueOnce(new Error("db down"))
    const response = await handleTests(post({ action: "list" }), deps)
    expect(response.status).toBe(503)
    expect(await response.json()).toMatchObject({ error: "tests_unavailable" })
    quiet.mockRestore()
  })
})
