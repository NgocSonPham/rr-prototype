// Set VERSIONS_SYSTEM_URL to a running Next.js server on an isolated local
// Supabase stack. The MCP SDK and signed-in versions API use that server.
// The production widget turn runs with a deterministic model fake.
import { randomBytes, randomUUID } from "node:crypto"
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import { createClient } from "@supabase/supabase-js"
import type { Database } from "@rr/db"
import { expect, it } from "vitest"
import { hashToken } from "../../mcp/auth"
import type { SyncInput, SyncResult } from "../../mcp/types"
import { loadAgentContext, loadWidget } from "../store"
import { answerVisitorMessage } from "../turn"
import type { AgentModel } from "../types"

const base = process.env.VERSIONS_SYSTEM_URL
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ""
const adminKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""
const localAuth = { auth: { persistSession: false, autoRefreshToken: false } }

function checked<T extends { data: unknown; error: { message: string } | null }>(result: T): NonNullable<T["data"]> {
  if (result.error) throw new Error(result.error.message)
  if (result.data === null || result.data === undefined) throw new Error("Expected row")
  return result.data
}

function skill(name: string, markdown: string) {
  return { name, markdown: `---\nname: ${name}\n---\n${markdown}` }
}

it.skipIf(!base || !url || !anonKey || !adminKey)("syncs, confirms, serves the next reply and rolls back with the draft intact", async () => {
  const admin = createClient<Database>(url, adminKey, localAuth)
  const owner = createClient<Database>(url, anonKey, localAuth)
  const viewer = createClient<Database>(url, anonKey, localAuth)
  const ownerSession = checked(await owner.auth.signInWithPassword({ email: "demo@workoptional.ai", password: "demo-password" })).session
  const workspaceId = randomUUID()
  const agentId = randomUUID()
  const otherAgentId = randomUUID()
  const oldId = randomUUID()
  const removedId = randomUUID()
  const originalVersion = randomUUID()
  const widgetId = randomUUID()
  const conversationId = randomUUID()
  const visitorId = "visitor_versions_system"
  const token = `rr_mcp_${randomBytes(24).toString("base64url")}`
  const mcp = new McpClient({ name: "Grok Bot system test", version: "1.0.0" })
  let viewerId: string | undefined
  const liveSnapshot = { persona: "Seeded persona", skills: ["pricing", "seeded skill"], brain_item_ids: [oldId, removedId] }

  function versions(action: string, fields: Record<string, unknown> = {}, token = ownerSession?.access_token) {
    return fetch(new URL("/api/website-agent/versions", base), {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ action, workspace_id: workspaceId, agent_id: agentId, ...fields }),
    })
  }

  async function request(action: string, fields?: Record<string, unknown>) {
    const response = await versions(action, fields)
    const body = await response.json()
    expect(response.status, JSON.stringify(body)).toBe(200)
    return body
  }

  async function sync(input: SyncInput): Promise<SyncResult> {
    const result = await mcp.callTool({ name: "sync_agent", arguments: input })
    expect(result.isError, JSON.stringify(result.content)).toBeFalsy()
    const [content] = result.content as { text: string }[]
    return JSON.parse(content.text)
  }

  try {
    checked(await admin.from("workspaces")
      .insert({ id: workspaceId, name: "Versions system test", slug: `versions-test-${workspaceId}` }).select().single())
    const viewerEmail = `versions-viewer-${randomUUID()}@example.com`
    const password = randomUUID()
    const viewerUser = checked(await admin.auth.admin.createUser({ email: viewerEmail, password, email_confirm: true })).user
    viewerId = viewerUser!.id
    const viewerSession = checked(await viewer.auth.signInWithPassword({ email: viewerEmail, password })).session
    checked(await admin.from("members").insert([
      { workspace_id: workspaceId, user_id: ownerSession!.user.id, role: "owner" },
      { workspace_id: workspaceId, user_id: viewerId, role: "viewer" },
    ]).select())
    checked(await admin.from("website_agents").insert([
      { id: agentId, workspace_id: workspaceId, name: "Versions fixture", persona: "Agent fallback" },
      { id: otherAgentId, workspace_id: workspaceId, name: "Other agent", persona: "" },
    ]).select())
    checked(await admin.from("brain_items").insert([
      { id: oldId, workspace_id: workspaceId, agent_id: agentId, kind: "fact", title: "Book price", body: "The book costs $19.", asks: ["book price"] },
      { id: removedId, workspace_id: workspaceId, agent_id: agentId, kind: "faq", title: "Old hours", body: "Open on Sunday.", asks: [] },
    ]).select())
    checked(await admin.from("website_agent_versions").insert({
      id: originalVersion, workspace_id: workspaceId, agent_id: agentId, number: 1, state: "published",
      snapshot: liveSnapshot, published_by: "Original publisher", published_at: "2026-12-05T07:20:00Z",
    }).select().single())
    checked(await admin.from("website_agents").update({ live_version_id: originalVersion }).eq("id", agentId).select().single())
    checked(await admin.from("chat_widgets").insert({ id: widgetId, workspace_id: workspaceId, agent_id: agentId, enabled: true }).select().single())
    checked(await admin.from("widget_conversations").insert({
      id: conversationId, widget_id: widgetId, workspace_id: workspaceId, visitor_id: visitorId,
    }).select().single())
    checked(await admin.from("mcp_tokens").insert({
      workspace_id: workspaceId, agent_id: agentId, name: "Grok Bot", token_hash: hashToken(token),
    }).select().single())
    await mcp.connect(new StreamableHTTPClientTransport(new URL("/api/mcp", base), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }))

    const widget = await loadWidget(admin, widgetId)
    if (!widget) throw new Error("Missing widget fixture")
    async function reply(version: number, price: number, itemId: string, expectedSkill: string) {
      const message = checked(await admin.from("widget_messages").insert({
        conversation_id: conversationId, workspace_id: workspaceId, sender: "visitor",
        body: "What is the book price?", status: "pending",
      }).select().single())
      const model: AgentModel = async ({ messages }) => {
        const prompt = messages[0]?.content
        expect(prompt).toContain(expectedSkill)
        expect(prompt).toContain(`[${itemId}]`)
        expect(prompt).toContain(`The book costs $${price}.`)
        return {
          json: { action: "answer", reply: `The book costs $${price}.`, cited_ids: [itemId], confidence: 0.98 },
          usage: { promptTokens: 12, completionTokens: 6, totalTokens: 18, costUsd: 0 },
          model: "fake/versions-system",
          attempts: 1,
        }
      }
      const outcome = await answerVisitorMessage(admin, widget!, conversationId, message.id, model, {
        visitorId, ip: null, secret: "local-versions-system-test",
      })
      expect(outcome?.row.body).toBe(`The book costs $${price}.`)
      expect(outcome?.result?.log).toMatchObject({ version, citedIds: [itemId], action: "answer" })
      console.log(`Widget reply from v${version} cited the expected revision and answered $${price}.`)
    }

    expect((await versions("list", {}, "")).status).toBe(401)
    expect((await versions("list", { workspace_id: randomUUID() })).status).toBe(403)
    expect(await request("list")).toMatchObject({ versions: [{ id: originalVersion, number: 1, is_live: true }] })
    expect(await request("diff")).toMatchObject({ draft: null, diff: null, confirmation: null })

    await sync({
      persona: "New persona",
      skills: [skill("pricing", "Use the current book price."), skill("returns", "Refer to the returns policy.")],
      brain_items: [{ id: oldId, title: "Book price", body: "The book costs $21." }, { title: "Newsletter", body: "Subscribe to receive updates." }],
      remove_item_ids: [removedId],
    })
    const first = await request("diff")
    await reply(1, 19, oldId, "seeded skill")
    const [second] = await Promise.all([
      sync({ brain_items: [{ id: oldId, title: "Book price", body: "The book costs $25." }] }),
      sync({ brain_items: [{ title: "Formats", body: "The book is available as an ebook." }] }),
    ])
    const revisedId = second.changes.brain_changed[0].after_id
    const current = await request("diff")
    expect(current.draft.id).toBe(first.draft.id)
    expect(current.confirmation.expected_draft_revision).not.toBe(first.confirmation.expected_draft_revision)
    expect(current.diff).toMatchObject({
      persona: { before: "Seeded persona", after: "New persona" },
      skills: {
        added: [{ name: "returns" }],
        changed: [{ before: { name: "pricing", markdown: "" }, after: { name: "pricing" } }],
        removed: [],
      },
      brain: {
        added: expect.arrayContaining([
          expect.objectContaining({ title: "Formats" }),
          expect.objectContaining({ title: "Newsletter" }),
        ]),
        changed: [{ before: { id: oldId, body: "The book costs $19." }, after: { id: revisedId, body: "The book costs $25." } }],
        removed: [{ id: removedId, title: "Old hours" }],
      },
    })
    expect((await versions("publish", first.confirmation)).status).toBe(409)
    expect((await versions("publish", { ...current.confirmation, override_qa: true })).status).toBe(400)
    expect((await versions("publish", current.confirmation, viewerSession?.access_token)).status).toBe(403)
    await viewer.from("members").update({ role: "owner" }).eq("workspace_id", workspaceId).eq("user_id", viewerId)
    expect(checked(await admin.from("members").select("role").eq("workspace_id", workspaceId).eq("user_id", viewerId).single()).role).toBe("viewer")
    expect((await viewer.from("website_agent_versions").update({ snapshot: {} }).eq("id", originalVersion)).error).not.toBeNull()
    expect((await versions("rollback", {
      agent_id: otherAgentId, version_id: originalVersion, expected_live_version_id: null,
    })).status).toBe(404)
    console.log("Grok Bot diff grouped both edits under one item, kept both concurrent additions and rejected stale confirmation.")

    const publishFields = { ...current.confirmation, override_qa: true, reason: "Approved demo release" }
    const confirmations = await Promise.all([versions("publish", publishFields), versions("publish", publishFields)])
    expect(confirmations.map(({ status }) => status).sort()).toEqual([200, 409])
    const published = await confirmations.find(({ ok }) => ok)!.json()
    expect(published).toMatchObject({ live_version_id: current.draft.id, version: { state: "published", publish_reason: "Approved demo release" } })
    await reply(2, 25, revisedId, "Use the current book price.")
    expect(checked(await admin.from("website_agent_versions").select("snapshot").eq("id", originalVersion).single()).snapshot).toEqual(liveSnapshot)

    await sync({ remove_item_ids: (await loadAgentContext(admin, widget))!.items.map(({ id }) => id) })
    const staged = await request("diff")
    expect(staged.diff.brain.removed).toHaveLength(3)
    expect(await request("publish", { ...staged.confirmation, make_live: false })).toMatchObject({ live_version_id: current.draft.id })
    await reply(2, 25, revisedId, "Use the current book price.")
    await request("rollback", { version_id: staged.draft.id, expected_live_version_id: current.draft.id })
    expect(await loadAgentContext(admin, widget)).toMatchObject({ versionNumber: 3, items: [] })
    console.log("Staging preserved the live reply and activating an empty brain loaded no unpublished items.")

    await sync({ persona: "Next draft" })
    const open = await request("diff")
    await request("rollback", { version_id: originalVersion, expected_live_version_id: staged.draft.id })
    const restored = await request("list")
    expect(restored.versions).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: originalVersion, is_live: true, published_by: "Original publisher" }),
      expect.objectContaining({ id: staged.draft.id, state: "rolled_back", is_live: false }),
      expect.objectContaining({ id: open.draft.id, state: "draft", revision: open.draft.revision }),
    ]))
    await reply(1, 19, oldId, "seeded skill")
    console.log("One rollback restored v1, kept its publication metadata and preserved the open draft revision.")
  } finally {
    await mcp.close()
    await admin.from("workspaces").delete().eq("id", workspaceId)
    if (viewerId) await admin.auth.admin.deleteUser(viewerId)
  }
}, 45_000)
