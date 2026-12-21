// Local Supabase system test for POST /api/mcp. Skipped by default (and in
// CI): run it against a running local Supabase with
//
//   RUN_SYSTEM_TESTS=1 NEXT_PUBLIC_SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… \
//     pnpm --filter @rr/web test
//
// It exercises the real route with the official MCP SDK client over a local
// HTTP server: the client lists the tools, calls each one, sync_agent creates a
// draft while the live version stays byte-for-byte the same, a revoked token is
// refused with 401, and a token with 60 recent writes is rate limited.

import { createServer, type Server } from "node:http"
import { randomBytes, randomUUID } from "node:crypto"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createClient } from "@supabase/supabase-js"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@rr/db"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import { hashToken } from "./auth"
import { POST } from "../../app/api/mcp/route"

const RUN = process.env.RUN_SYSTEM_TESTS === "1"
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""
const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""

const WS = randomUUID()
const AGENT = randomUUID()
const LIVE_VERSION = randomUUID()
const LIVE_ITEM = randomUUID()

const liveSnapshot = {
  persona: "Live persona — warm and short.",
  skills: [{ name: "pricing", markdown: "---\nname: pricing\n---\n# Pricing\n\nPlans start at $19." }],
  brain_item_ids: [LIVE_ITEM],
}

function newToken(): { raw: string; hash: string } {
  const raw = `rr_mcp_${randomBytes(24).toString("base64url")}`
  return { raw, hash: hashToken(raw) }
}

/** IncomingMessage → the Web Request the route handler takes. */
async function toRequest(req: import("node:http").IncomingMessage, base: string): Promise<Request> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  const headers = new Headers()
  for (const [name, value] of Object.entries(req.headers)) {
    if (typeof value === "string") headers.set(name, value)
    else if (Array.isArray(value)) headers.set(name, value.join(", "))
  }
  const body = chunks.length ? Buffer.concat(chunks) : undefined
  return new Request(`${base}${req.url ?? "/api/mcp"}`, {
    method: req.method,
    headers,
    ...(body ? { body } : {}),
  })
}

async function call(transport: StreamableHTTPClientTransport): Promise<Client> {
  const client = new Client({ name: "rr-mcp-system-test", version: "1.0.0" })
  await client.connect(transport)
  return client
}

function text(result: { content: unknown }): string {
  const content = result.content as { type: string; text?: string }[]
  return content[0]?.text ?? ""
}

function json(result: { content: unknown }): unknown {
  return JSON.parse(text(result))
}

describe.skipIf(!RUN || !url || !key)("POST /api/mcp (local Supabase system test)", () => {
  let supabase!: SupabaseClient<Database>
  let http!: Server
  let base = ""
  const tokens: Record<"ok" | "revoked" | "limited", { raw: string; hash: string; id: string }> = {} as never

  beforeAll(async () => {
    supabase = createClient<Database>(url, key, { auth: { persistSession: false } })
    await supabase.from("workspaces").delete().eq("id", WS)
    expect((await supabase.from("workspaces").insert({ id: WS, name: "MCP probe", slug: `mcp-probe-${WS.slice(0, 8)}` })).error).toBeNull()
    expect(
      (
        await supabase.from("website_agents").insert({
          id: AGENT,
          workspace_id: WS,
          name: "Consultant [MCP probe]",
          persona: "Agent persona (not the live version).",
        })
      ).error,
    ).toBeNull()
    expect(
      (
        await supabase.from("brain_items").insert({
          id: LIVE_ITEM,
          workspace_id: WS,
          agent_id: AGENT,
          kind: "fact",
          title: "Pricing facts",
          body: "Plans start at $19.",
        })
      ).error,
    ).toBeNull()
    expect(
      (
        await supabase.from("website_agent_versions").insert({
          id: LIVE_VERSION,
          workspace_id: WS,
          agent_id: AGENT,
          number: 1,
          state: "published",
          snapshot: liveSnapshot,
          source: "rr",
          published_at: new Date().toISOString(),
        })
      ).error,
    ).toBeNull()
    expect((await supabase.from("website_agents").update({ live_version_id: LIVE_VERSION }).eq("id", AGENT)).error).toBeNull()

    for (const [label, name] of [
      ["ok", "Grok Bot"],
      ["revoked", "Revoked token"],
      ["limited", "Busy token"],
    ] as const) {
      const token = newToken()
      const { data, error } = await supabase
        .from("mcp_tokens")
        .insert({ workspace_id: WS, name, token_hash: token.hash, agent_id: AGENT, created_by: "system test" })
        .select("id")
        .single()
      expect(error).toBeNull()
      tokens[label] = { ...token, id: data!.id }
    }
    await supabase.from("mcp_tokens").update({ revoked_at: new Date().toISOString() }).eq("id", tokens.revoked.id)

    http = createServer(async (req, res) => {
      try {
        const response = await POST(await toRequest(req, base))
        res.writeHead(response.status, Object.fromEntries(response.headers.entries()))
        res.end(Buffer.from(await response.arrayBuffer()))
      } catch (error) {
        res.writeHead(500).end(String(error))
      }
    })
    await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve))
    const address = http.address()
    if (!address || typeof address === "string") throw new Error("no port")
    base = `http://127.0.0.1:${address.port}`
  })

  afterAll(async () => {
    if (http) await new Promise<void>((resolve) => http.close(() => resolve()))
    if (supabase) await supabase.from("workspaces").delete().eq("id", WS)
  })

  it("lists the tools, calls each, and creates a draft the live version does not see", async () => {
    const transport = new StreamableHTTPClientTransport(new URL(`${base}/api/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${tokens.ok.raw}` } },
    })
    const client = await call(transport)
    try {
      const { tools } = await client.listTools()
      expect(tools.map((tool) => tool.name).sort()).toEqual(["get_agent", "get_draft_status", "list_agents", "sync_agent"])

      const listed = (await client.callTool({ name: "list_agents", arguments: {} })) as { content: unknown }
      const agents = json(listed) as { id: string; live: { number: number } | null; draft: unknown }[]
      expect(agents).toHaveLength(1)
      expect(agents[0]).toMatchObject({ id: AGENT, live: { number: 1 }, draft: null })

      const detail = (await client.callTool({ name: "get_agent", arguments: {} })) as { content: unknown }
      const agent = json(detail) as {
        live: { snapshot: typeof liveSnapshot }
        brain: { id: string; in_live: boolean }[]
      }
      expect(agent.live.snapshot).toEqual(liveSnapshot)
      expect(agent.brain).toEqual([expect.objectContaining({ id: LIVE_ITEM, in_live: true })])

      expect(json((await client.callTool({ name: "get_draft_status", arguments: {} })) as { content: unknown })).toEqual(
        expect.objectContaining({ draft: null, changes: null }),
      )

      const synced = (await client.callTool({
        name: "sync_agent",
        arguments: {
          persona: "Draft persona — friendlier.",
          skills: [
            { name: "hours", markdown: "---\nname: hours\n---\n# Opening hours\n\nOpen 9–5 every day." },
          ],
          brain_items: [{ title: "Opening hours", body: "Open Sunday too.", kind: "faq", asks: ["open sunday?"] }],
          remove_item_ids: [LIVE_ITEM],
        },
      })) as { content: unknown; isError?: boolean }
      expect(synced.isError).toBeFalsy()
      const sync = json(synced) as { version: number; created: boolean; brain_item_ids: string[]; warnings: string[] }
      expect(sync).toMatchObject({ version: 2, created: true })
      expect(sync.brain_item_ids).toHaveLength(1)
      const newItem = sync.brain_item_ids[0]
      expect(sync.warnings).toEqual([])

      // Live is untouched: same version id, same snapshot, same brain rows.
      const { data: agentAfter } = await supabase.from("website_agents").select("live_version_id").eq("id", AGENT).single()
      expect(agentAfter?.live_version_id).toBe(LIVE_VERSION)
      const { data: liveAfter } = await supabase
        .from("website_agent_versions")
        .select("snapshot")
        .eq("id", LIVE_VERSION)
        .single()
      expect(liveAfter?.snapshot).toEqual(liveSnapshot)
      const { data: draftRow } = await supabase
        .from("website_agent_versions")
        .select("number, state, source, snapshot")
        .eq("agent_id", AGENT)
        .eq("state", "draft")
        .single()
      expect(draftRow?.number).toBe(2)
      expect(draftRow?.source).toBe("mcp:Grok Bot")
      expect(draftRow?.snapshot).toMatchObject({
        persona: "Draft persona — friendlier.",
        brain_item_ids: [newItem],
      })
      expect(JSON.stringify(draftRow?.snapshot)).toContain("Open 9–5 every day.")

      const { data: newBrain } = await supabase
        .from("brain_items")
        .select("title, kind, asks, agent_id")
        .eq("id", newItem)
        .single()
      expect(newBrain).toMatchObject({ title: "Opening hours", kind: "faq", asks: ["open sunday?"], agent_id: AGENT })

      const status = json((await client.callTool({ name: "get_draft_status", arguments: {} })) as { content: unknown })
      expect(status).toMatchObject({
        draft: { number: 2 },
        changes: {
          persona_changed: true,
          skills_added: ["hours"],
          brain_added: [newItem],
          brain_removed: [LIVE_ITEM],
        },
      })

      // Every call is in the audit log.
      const { data: calls } = await supabase
        .from("mcp_calls")
        .select("tool, status, token_id")
        .eq("token_id", tokens.ok.id)
      const summary = (calls ?? []).map((row) => `${row.tool}:${row.status}`)
      expect(summary).toEqual(
        expect.arrayContaining(["list_agents:ok", "get_agent:ok", "get_draft_status:ok", "sync_agent:ok"]),
      )
      expect((calls ?? []).every((row) => row.token_id === tokens.ok.id)).toBe(true)
    } finally {
      await client.close()
    }
  })

  it("refuses a revoked or unknown token with 401", async () => {
    for (const authorization of [`Bearer ${tokens.revoked.raw}`, "Bearer rr_mcp_not_a_real_token_000000", "Bearer nope"]) {
      const response = await fetch(`${base}/api/mcp`, {
        method: "POST",
        headers: {
          Authorization: authorization,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
      })
      expect(response.status).toBe(401)
      expect(response.headers.get("www-authenticate")).toContain("Bearer")
      const body = (await response.json()) as { error?: { message?: string } }
      expect(body.error?.message).toContain("unauthorized")
    }

    // The revoked token's refusal is logged against its workspace.
    const { data: refused } = await supabase
      .from("mcp_calls")
      .select("tool, status, error")
      .eq("token_id", tokens.revoked.id)
    expect(refused).toEqual([expect.objectContaining({ tool: "tools/list", status: "denied", error: "revoked" })])
  })

  it("limits a token to 60 sync writes per minute", async () => {
    const rows = Array.from({ length: 60 }, () => ({
      workspace_id: WS,
      token_id: tokens.limited.id,
      agent_id: AGENT,
      tool: "sync_agent",
      status: "ok",
      request: {},
    }))
    expect((await supabase.from("mcp_calls").insert(rows)).error).toBeNull()

    const transport = new StreamableHTTPClientTransport(new URL(`${base}/api/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${tokens.limited.raw}` } },
    })
    const client = await call(transport)
    try {
      const result = (await client.callTool({ name: "sync_agent", arguments: { persona: "too much" } })) as {
        content: unknown
        isError?: boolean
      }
      expect(result.isError).toBe(true)
      expect(text(result)).toContain("rate_limited")
      const { data: denied } = await supabase
        .from("mcp_calls")
        .select("tool, status, error")
        .eq("token_id", tokens.limited.id)
        .eq("status", "denied")
      expect(denied).toEqual([expect.objectContaining({ tool: "sync_agent", error: expect.stringContaining("writes in a minute") })])
    } finally {
      await client.close()
    }
  })
})