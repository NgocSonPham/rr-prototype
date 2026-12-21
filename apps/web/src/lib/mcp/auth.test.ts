import { createClient } from "@supabase/supabase-js"
import type { Database } from "@rr/db"
import { describe, expect, it, vi } from "vitest"
import { authenticate, bearerToken, clientName, hashToken, isProjectToken, OAUTH_ACCESS_TOKEN_PREFIX } from "./auth"

describe("hashToken", () => {
  it("is the SHA-256 hex the mcp_tokens.token_hash column stores", () => {
    expect(hashToken("rr_mcp_test")).toBe("772ad5128824b6a6f1bf1a02e4443163e5ca2e722d5e47aa58ea2a02f7ef96ea")
    expect(hashToken("rr_mcp_test")).not.toBe(hashToken("rr_mcp_test2"))
  })
})

describe("bearerToken", () => {
  it("reads a Bearer header case-insensitively", () => {
    expect(bearerToken("Bearer rr_mcp_abcdefghijklmnop")).toBe("rr_mcp_abcdefghijklmnop")
    expect(bearerToken("  bearer\trr_mcp_abcdefghijklmnop  ")).toBe("rr_mcp_abcdefghijklmnop")
  })

  it("refuses other schemes", () => {
    expect(bearerToken("Basic abc")).toBeNull()
    expect(bearerToken(null)).toBeNull()
    expect(bearerToken("Bearer")).toBeNull()
  })
})

describe("isProjectToken", () => {
  it("requires the rr_mcp_ prefix and a reasonable length", () => {
    expect(isProjectToken("rr_mcp_abcdefghijklmnop")).toBe(true)
    expect(isProjectToken("rr_at_abcdefghijklmnop")).toBe(false)
    expect(isProjectToken("rr_mcp_short")).toBe(false)
  })
})

describe("clientName", () => {
  it("turns a token label into a safe mcp:<client> suffix", () => {
    expect(clientName("Grok Bot")).toBe("Grok Bot")
    expect(clientName("  bad/name<script>  ")).toBe("bad name script")
    expect(clientName("")).toBe("mcp-client")
  })
})
describe("authenticate", () => {
  const resource = "https://app.example.test/api/mcp"
  const oauthToken = OAUTH_ACCESS_TOKEN_PREFIX + "a".repeat(32)
  const syncKey = "rr_mcp_" + "b".repeat(32)
  const now = new Date("2026-12-12T00:00:00Z")

  function database(overrides: Partial<{
    is_oauth: boolean
    expires_at: string | null
    revoked_at: string | null
    mcp_oauth_grants: { resource: string } | null
  }> = {}) {
    const token = {
      id: "oauth-token-row",
      workspace_id: "workspace-id",
      agent_id: "agent-id",
      name: "Test client",
      is_oauth: true,
      revoked_at: null,
      expires_at: "2026-12-12T01:00:00Z",
      mcp_oauth_grants: { resource },
      ...overrides,
    }
    const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "PATCH") return new Response(null, { status: 204 })
      const url = new URL(input instanceof Request ? input.url : input)
      return Response.json(url.searchParams.get("is_oauth") === `eq.${token.is_oauth}` ? [token] : [])
    })
    const client = createClient<Database>("https://database.example.test", "fixture-key", {
      global: { fetch },
    })
    return { client, fetch }
  }

  it("uses the scope of the protected OAuth row for the configured resource", async () => {
    const { client, fetch } = database()
    expect(await authenticate(client, "Bearer " + oauthToken, resource, now)).toMatchObject({
      ok: true,
      principal: { tokenId: "oauth-token-row", tokenName: "Test client", workspaceId: "workspace-id", agentId: "agent-id" },
    })
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it.each([
    ["a different resource", { mcp_oauth_grants: { resource: "https://other.example.test/api/mcp" } }],
    ["no grant", { mcp_oauth_grants: null }],
    ["the Sync key kind", { is_oauth: false, mcp_oauth_grants: null }],
  ] as const)("denies an OAuth token with %s before touching last_used_at", async (_, overrides) => {
    const { client, fetch } = database(overrides)
    expect(await authenticate(client, "Bearer " + oauthToken, resource, now)).toEqual({ ok: false, reason: "invalid_token" })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it.each([
    ["revoked", { revoked_at: now.toISOString() }],
    ["expired", { expires_at: now.toISOString() }],
  ] as const)("denies a %s OAuth row before touching last_used_at", async (reason, overrides) => {
    const { client, fetch } = database(overrides)
    expect(await authenticate(client, "Bearer " + oauthToken, resource, now)).toMatchObject({
      ok: false,
      reason,
      token: { id: "oauth-token-row", workspace_id: "workspace-id", agent_id: "agent-id" },
    })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it("accepts an existing Sync key without an OAuth grant or expiry", async () => {
    const { client } = database({ is_oauth: false, mcp_oauth_grants: null, expires_at: null })
    expect(await authenticate(client, "Bearer " + syncKey, resource, now)).toMatchObject({ ok: true })
  })
})
