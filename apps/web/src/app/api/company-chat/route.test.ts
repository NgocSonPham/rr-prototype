import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { GET, POST } from "./route"

const { client, complete } = vi.hoisted(() => ({ client: vi.fn(), complete: vi.fn() }))
vi.mock("@supabase/supabase-js", () => ({ createClient: client }))
vi.mock("@rr/llm", () => ({ complete, loadConfig: () => ({ apiKey: "test" }) }))
vi.mock("@/lib/release", () => ({ IS_RELEASE: false }))

const org = "e0e071f7-680b-4933-ac30-2e7e4fa3084d"
const id = "3f28158a-bd38-4da2-9ddd-06a46621e946"
const user = "qa"
const rpc = vi.fn()
const query = {
  select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  neq: vi.fn().mockReturnThis(),
  order: vi.fn().mockReturnThis(),
  maybeSingle: vi.fn(),
  limit: vi.fn(),
  insert: vi.fn(),
}
const from = vi.fn(() => query)
function request(prompt = "Plan my week") {
  const body = JSON.stringify({ id, prompt })
  const headers = { "X-Company": org, Authorization: "Bearer synthetic", "Content-Length": String(body.length) }
  return new Request("http://localhost/api/company-chat", { method: "POST", headers, body })
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.invalid")
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test")
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-server")
  client.mockReturnValue({ auth: { getUser: async () => ({ data: { user: { id: user } } }) }, rpc, from })
  rpc.mockResolvedValue({ data: true })
  query.maybeSingle.mockResolvedValue({ data: null })
  query.limit.mockResolvedValue({ data: [] })
  query.insert.mockResolvedValue({ error: null })
  complete.mockResolvedValue({ text: "Start here." })
})
afterEach(() => vi.unstubAllEnvs())

it("denies nonmembers before reading history or contacting the model", async () => {
  rpc.mockResolvedValue({ data: false })
  expect((await GET(request())).status).toBe(403)
  expect((await POST(request())).status).toBe(403)
  expect(from).not.toHaveBeenCalled()
  expect(complete).not.toHaveBeenCalled()
})

it("reads only this user's company history, without triggering a reply", async () => {
  expect((await GET(request())).status).toBe(200)
  expect(from).toHaveBeenCalledWith("company_chat_turns")
  expect(query.eq.mock.calls).toEqual([["org_id", org], ["user_id", user]])
  expect(complete).not.toHaveBeenCalled()
})

it("never persists a reply if access was revoked during generation", async () => {
  rpc.mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ data: false })
  expect((await POST(request())).status).toBe(403)
  expect(complete).toHaveBeenCalledOnce()
  expect(query.insert).not.toHaveBeenCalled()
})

it("returns an already saved reply on retry without a second inference", async () => {
  const turn = { id, prompt: "Plan my week", answer: "Start here." }
  query.maybeSingle.mockResolvedValue({ data: turn })
  expect(await (await POST(request())).json()).toEqual({ turn })
  expect(query.insert).not.toHaveBeenCalled()
  expect(complete).not.toHaveBeenCalled()
})

it("rejects empty input and never saves a failed generation", async () => {
  expect((await POST(request("  "))).status).toBe(400)
  complete.mockRejectedValueOnce(new Error("provider"))
  expect((await POST(request())).status).toBe(502)
  expect(query.insert).not.toHaveBeenCalled()
})
