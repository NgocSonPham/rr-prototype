// Route-level checks that need no database: method handling on /api/mcp and
// the copy-prompt endpoint. The authenticated tool calls are covered by
// server.test.ts (in-memory) and mcp.system.test.ts (local Supabase).

import { afterEach, describe, expect, it, vi } from "vitest"
import { DELETE, OPTIONS, POST } from "../../app/api/mcp/route"
import { POST as promptPOST } from "../../app/api/mcp/prompt/route"

describe("/api/mcp methods", () => {
  it("refuses DELETE with 405", async () => {
    const response = DELETE()
    expect(response.status).toBe(405)
    expect(response.headers.get("allow")).toContain("POST")
  })

  it("answers OPTIONS for connector preflights", () => {
    const response = OPTIONS()
    expect(response.status).toBe(204)
    expect(response.headers.get("access-control-allow-headers")).toContain("Authorization")
  })
})

describe("POST /api/mcp without a valid token", () => {
  afterEach(() => vi.unstubAllEnvs())

  it("points OAuth clients to the protected resource metadata", async () => {
    vi.stubEnv("APP_URL", "https://app.rr")
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:1")
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-key")
    const missing = await POST(new Request("https://app.rr/api/mcp", { method: "POST", body: "{}" }))
    expect(missing.status).toBe(401)
    expect(missing.headers.get("www-authenticate")).toBe(
      'Bearer realm="rr-mcp", resource_metadata="https://app.rr/.well-known/oauth-protected-resource"',
    )
    const malformed = await POST(new Request("https://app.rr/api/mcp", { method: "POST", body: "{}", headers: { Authorization: "Bearer nope" } }))
    expect(malformed.status).toBe(401)
    expect(malformed.headers.get("www-authenticate")).toContain('resource_metadata="https://app.rr/.well-known/oauth-protected-resource", error="invalid_token"')
  })
})

function promptRequest(body: unknown): Request {
  return new Request("https://app.rr/api/mcp/prompt", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
}

describe("POST /api/mcp/prompt", () => {
  it("returns the copy-ready prompt with the URL and agent name", async () => {
    const response = await promptPOST(promptRequest({ platform: "grok", agent: "Consultant [Client]" }))
    expect(response.status).toBe(200)
    const body = (await response.json()) as { ok: boolean; url: string; prompt: string; platform: string }
    expect(body).toMatchObject({ ok: true, platform: "grok", url: "https://app.rr/api/mcp" })
    expect(body.prompt).toContain("Consultant [Client]")
    expect(body.prompt).toContain("https://app.rr/api/mcp")
  })

  it("rejects an unknown platform or a missing agent", async () => {
    expect((await promptPOST(promptRequest({ platform: "telegram", agent: "X" }))).status).toBe(400)
    expect((await promptPOST(promptRequest({ platform: "claude" }))).status).toBe(400)
  })
})