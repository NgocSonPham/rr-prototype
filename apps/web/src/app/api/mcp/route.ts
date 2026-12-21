// POST /api/mcp — the website-agent MCP server (Streamable HTTP).
//
// Auth: OAuth bearer tokens bound to this resource, or project Sync keys.
// The database stores only token hashes. Every tool call is written to mcp_calls.
//
// The transport runs stateless with JSON responses: production is Vercel +
// Supabase only, so there is no long-lived session to keep. Each POST builds
// the four tools for the authenticated workspace and answers one JSON-RPC
// message (or batch). GET/DELETE are refused: this server sends no unsolicited
// stream and has no session to terminate.

import { createClient } from "@supabase/supabase-js"
import type { Database } from "@rr/db"
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"
import { authenticate, clientName } from "../../../lib/mcp/auth"
import { issuer, resource, resourceMetadataUrl } from "../../../lib/mcp/auth/protocol"
import { createWebsiteAgentServer } from "../../../lib/mcp/server"
import { supabaseStore } from "../../../lib/mcp/store"

export const runtime = "nodejs"

type Client = ReturnType<typeof createClient<Database>>

function serviceClient(): Client | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_KEY
  if (!url || !key) return null
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}

function json(body: unknown, status: number, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  })
}

/**
 * 401 with the RFC 9728 pointer to the protected resource metadata: OAuth
 * clients (Grok, Claude, ChatGPT) follow it to discovery and sign-in. A
 * missing token carries no error code (RFC 6750 §3.1).
 */
function unauthorized(reason: string): Response {
  const metadata = `resource_metadata="${resourceMetadataUrl(issuer())}"`
  return json(
    { jsonrpc: "2.0", error: { code: -32001, message: `unauthorized: ${reason}` }, id: null },
    401,
    { "WWW-Authenticate": `Bearer realm="rr-mcp", ${metadata}${reason === "missing_token" ? "" : ', error="invalid_token"'}` },
  )
}

/** The tool named in a JSON-RPC body, for the audit row of a refused token. */
async function peekTool(request: Request): Promise<string> {
  try {
    const body: unknown = await request.clone().json()
    const first = Array.isArray(body) ? body[0] : body
    if (!first || typeof first !== "object") return "unknown"
    const params = (first as { params?: unknown }).params
    if (params && typeof params === "object" && typeof (params as { name?: unknown }).name === "string") {
      return (params as { name: string }).name
    }
    const method = (first as { method?: unknown }).method
    return typeof method === "string" ? method : "unknown"
  } catch {
    return "unknown"
  }
}

export async function POST(request: Request): Promise<Response> {
  const client = serviceClient()
  if (!client) return json({ jsonrpc: "2.0", error: { code: -32000, message: "mcp_not_configured" }, id: null }, 503)

  const auth = await authenticate(client, request.headers.get("authorization"), resource(issuer()))
  if (!auth.ok) {
    if (auth.token) {
      // The token is real but may not be used: keep the audit row.
      const store = supabaseStore(client)
      await store.logCall({
        principal: {
          tokenId: auth.token.id,
          tokenName: clientName(auth.token.name),
          workspaceId: auth.token.workspace_id,
          agentId: auth.token.agent_id,
        },
        tool: await peekTool(request),
        status: "denied",
        request: {},
        error: auth.reason,
      })
    }
    return unauthorized(auth.reason)
  }

  const server = createWebsiteAgentServer(auth.principal, { store: supabaseStore(client) })
  const transport = new WebStandardStreamableHTTPServerTransport({
    // Stateless: no session id, and JSON (not SSE) because a serverless
    // function must finish within one response.
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  })

  try {
    await server.connect(transport)
    return await transport.handleRequest(request)
  } catch (error) {
    console.error(`[mcp] ${error instanceof Error ? error.stack : String(error)}`)
    return json({ jsonrpc: "2.0", error: { code: -32603, message: "internal_error" }, id: null }, 500)
  }
}

export function DELETE(): Response {
  return json({ jsonrpc: "2.0", error: { code: -32000, message: "method_not_allowed" }, id: null }, 405, {
    Allow: "POST, OPTIONS",
  })
}

export function OPTIONS(): Response {
  return new Response(null, {
    status: 204,
    headers: {
      Allow: "POST, OPTIONS",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type, Mcp-Session-Id, MCP-Protocol-Version",
      "Access-Control-Max-Age": "600",
    },
  })
}