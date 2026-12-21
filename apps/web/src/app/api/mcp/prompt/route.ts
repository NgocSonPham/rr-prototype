// POST /api/mcp/prompt — the copy-ready connect text for one AI tool.
// Body: { platform: "grok" | "claude" | "chatgpt" | "other", agent: "<name>" }.
// The URL is this app's own /api/mcp endpoint. No workspace data is read here,
// so the route needs no token: the output is a template. It is a POST (not a
// GET) so the local static export can keep building; the app fetches it from
// the client.

import { copyPrompt, MCP_PLATFORMS, normalizePlatform } from "../../../../lib/mcp/prompt"

export const runtime = "nodejs"

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  })
}

export async function POST(request: Request): Promise<Response> {
  let body: Record<string, unknown> = {}
  try {
    const parsed: unknown = await request.json()
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) body = parsed as Record<string, unknown>
  } catch {
    return json({ ok: false, error: "invalid_json" }, 400)
  }

  const platform = normalizePlatform(typeof body.platform === "string" ? body.platform : null)
  if (!platform) return json({ ok: false, error: "unknown_platform", platforms: MCP_PLATFORMS }, 400)

  const agentName = (typeof body.agent === "string" ? body.agent : "").trim()
  if (!agentName) return json({ ok: false, error: "agent_required" }, 400)
  if (agentName.length > 120) return json({ ok: false, error: "agent_too_long" }, 400)

  const url = new URL(request.url)
  const base = process.env.APP_URL ? process.env.APP_URL.replace(/\/+$/, "") : url.origin
  const mcpUrl = `${base}/api/mcp`
  return json({ ok: true, platform, url: mcpUrl, prompt: copyPrompt(platform, { url: mcpUrl, agentName }) }, 200)
}