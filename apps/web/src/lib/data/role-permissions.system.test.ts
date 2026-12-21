// Role permissions through the REST API (20261214020000_role_permissions.sql),
// against the disposable local stack. Owner, admin, member and viewer of a
// throwaway project each try the writes of every table class with their own
// session. Run with NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and
// SUPABASE_SERVICE_ROLE_KEY (apps/web/.env.local). Everything it creates is
// deleted at the end (the owner deletes the project itself).
import { createHash, randomUUID } from "node:crypto"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@rr/db"
import { expect, it } from "vitest"

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const service = process.env.SUPABASE_SERVICE_ROLE_KEY

type Role = "owner" | "admin" | "member" | "viewer"
const ROLES: Role[] = ["owner", "admin", "member", "viewer"]
const hash = (value: string) => createHash("sha256").update(value).digest("hex")

it.skipIf(!url || !anon || !service)("each role writes only what it may", async () => {
  if (!url || !anon || !service || !["localhost", "127.0.0.1"].includes(new URL(url).hostname)) {
    throw new Error("A disposable local stack is required.")
  }
  const auth = { persistSession: false, autoRefreshToken: false }
  const admin = createClient<Database>(url, service, { auth })
  const tag = randomUUID().slice(0, 8)
  const ws = randomUUID()
  const agent = randomUUID()
  const site = randomUUID()
  const legacySite = randomUUID()
  const conversation = randomUUID()
  const userIds: string[] = []
  const as = {} as Record<Role, SupabaseClient<Database>>

  try {
    expect((await admin.from("workspaces").insert({ id: ws, name: "Roles QA", slug: `roles-qa-${tag}` })).error).toBeNull()
    expect((await admin.from("website_agents").insert({ id: agent, workspace_id: ws, name: "Roles helper" })).error).toBeNull()
    expect((await admin.from("website_agent_versions").insert({ workspace_id: ws, agent_id: agent, number: 1 })).error).toBeNull()
    expect((await admin.from("chat_widgets").insert([
      { id: site, workspace_id: ws, agent_id: agent, allowed_origins: ["https://roles-qa.example"] },
      { id: legacySite, workspace_id: ws, allowed_origins: ["https://legacy-roles-qa.example"] },
    ])).error).toBeNull()
    expect((await admin.from("widget_conversations").insert({ id: conversation, workspace_id: ws, widget_id: legacySite, visitor_id: "v-1" })).error).toBeNull()
    expect((await admin.from("mcp_tokens").insert({ workspace_id: ws, token_hash: hash(`seed-${tag}`), token_hint: "rr_mcp_…seed" })).error).toBeNull()
    for (const role of ROLES) {
      const email = `${role}-roles-${tag}@example.com`
      const password = randomUUID()
      const created = await admin.auth.admin.createUser({ email, password, email_confirm: true })
      if (!created.data.user) throw new Error("Could not create a local QA user.")
      userIds.push(created.data.user.id)
      expect((await admin.from("members").insert({ workspace_id: ws, user_id: created.data.user.id, role })).error).toBeNull()
      const client = createClient<Database>(url, anon, { auth })
      expect((await client.auth.signInWithPassword({ email, password })).error).toBeNull()
      as[role] = client
    }

    // A write that RLS refuses either errors or touches no row; `changed` is the rows it touched.
    const changed = async (query: PromiseLike<{ data: unknown[] | null; error: unknown }>) => {
      const { data, error } = await query
      return error ? 0 : data?.length ?? 0
    }
    const may = (...roles: Role[]) => Object.fromEntries(ROLES.map((role) => [role, roles.includes(role) ? 1 : 0]))
    // One role after the other, so no write races another.
    const each = async (write: (client: SupabaseClient<Database>, role: Role) => PromiseLike<{ data: unknown[] | null; error: unknown }>) => {
      const result: Record<string, number> = {}
      for (const role of ROLES) result[role] = await changed(write(as[role], role))
      return result
    }

    // Everyone reads the project's assistant, site and chats.
    for (const role of ROLES) {
      expect((await as[role].from("website_agents").select("id").eq("id", agent)).data).toHaveLength(1)
      expect((await as[role].from("chat_widgets").select("id").eq("workspace_id", ws)).data).toHaveLength(2)
      expect((await as[role].from("widget_conversations").select("id").eq("id", conversation)).data).toHaveLength(1)
    }

    // Assistant content: owner, admin and member.
    expect(await each((c, role) => c.from("website_agents").update({ name: `Roles ${role}` }).eq("id", agent).select("id"))).toEqual(may("owner", "admin", "member"))
    // Versions and drafts are written by the server only.
    expect(await each((c) => c.from("website_agent_versions").update({ revision: randomUUID() }).eq("agent_id", agent).select("id"))).toEqual(may())
    // The chat's look: owner, admin and member. Where it shows, on/off and the limit: owner and admin.
    expect(await each((c, role) => c.from("chat_widgets").update({ greeting: `Hi from ${role}` }).eq("id", site).select("id"))).toEqual(may("owner", "admin", "member"))
    expect(await each((c, role) => c.from("chat_widgets").update({ enabled: role === "admin" }).eq("id", site).select("id"))).toEqual(may("owner", "admin"))
    expect(await each((c, role) => c.from("chat_widgets").update({ daily_cost_cap_usd: ROLES.indexOf(role) + 2 }).eq("id", site).select("id"))).toEqual(may("owner", "admin"))
    expect(await each((c, role) => c.from("chat_widgets").update({ allowed_patterns: [`${role}.roles-qa.example`], allowed_origins: [] }).eq("id", site).select("id"))).toEqual(may("owner", "admin"))
    const member = await as.member.from("chat_widgets").update({ enabled: false }).eq("id", site).select("id")
    expect(member.error).toMatchObject({ code: "42501" })
    expect((await admin.from("chat_widgets").update({ allowed_patterns: [], allowed_origins: ["https://roles-qa.example"] }).eq("id", site)).error).toBeNull()
    // Adding or removing a website: owner and admin.
    expect(await each((c) => c.from("chat_widgets").insert({ workspace_id: ws, allowed_origins: ["https://new-roles-qa.example"] }).select("id"))).toEqual(may("owner", "admin"))
    expect(await each(async (c, role) => {
      const spare = randomUUID()
      expect((await admin.from("chat_widgets").insert({ id: spare, workspace_id: ws, name: `Spare ${role}` })).error).toBeNull()
      return c.from("chat_widgets").delete().eq("id", spare).select("id")
    })).toEqual(may("owner", "admin"))

    // Conversations and messages (an agentless site's chat is written directly) and leads: not the viewer.
    expect(await each((c, role) => c.from("widget_messages").insert({ workspace_id: ws, conversation_id: conversation, sender: "you", body: `Reply by ${role}` }).select("id"))).toEqual(may("owner", "admin", "member"))
    expect(await each((c, role) => c.from("widget_conversations").update({ visitor_name: role }).eq("id", conversation).select("id"))).toEqual(may("owner", "admin", "member"))
    expect(await each((c, role) => c.from("leads").insert({ workspace_id: ws, email: `${role}-${tag}@lead.example` }).select("id"))).toEqual(may("owner", "admin", "member"))
    // Older modules' content: same as the assistant's content.
    expect(await each((c, role) => c.from("activity_events").insert({ workspace_id: ws, text: role }).select("id"))).toEqual(may("owner", "admin", "member"))

    // Tokens: owner and admin list and create them; nobody reads a hash through the API.
    for (const role of ROLES) {
      expect((await as[role].from("mcp_tokens").select("token_hash").eq("workspace_id", ws)).error).toMatchObject({ code: "42501" })
      expect((await as[role].from("mcp_tokens").select("*").eq("workspace_id", ws)).error).toMatchObject({ code: "42501" })
    }
    expect(Object.fromEntries(await Promise.all(ROLES.map(async (role) => [role,
      (await as[role].from("mcp_tokens").select("id, name, token_hint").eq("workspace_id", ws)).data?.length ?? 0])))).toEqual(may("owner", "admin"))
    expect(await each((c, role) => c.from("mcp_tokens").insert({ workspace_id: ws, token_hash: hash(`${role}-${tag}`), token_hint: "rr_mcp_…test" }).select("id"))).toEqual(may("owner", "admin"))
    expect(await each((c, role) => c.from("mcp_tokens").update({ name: `Seed ${role}` }).eq("workspace_id", ws).eq("token_hint", "rr_mcp_…seed").select("id"))).toEqual(may("owner", "admin"))

    // Project settings: owner and admin.
    expect(await each((c, role) => c.from("workspaces").update({ name: `Roles QA ${role}` }).eq("id", ws).select("id"))).toEqual(may("owner", "admin"))
    for (const role of ROLES) {
      expect((await as[role].rpc("set_active_project", { ws })).error).toBeNull()
      const meta = await as[role].rpc("update_project_meta", { patch: { website: `https://${role}.example`, logo_url: "https://evil.example/x.png" } })
      expect(meta.error?.code ?? null).toBe(role === "owner" || role === "admin" ? null : "42501")
    }
    const saved = (await admin.from("workspaces").select("*").eq("id", ws).single()).data as { meta?: Record<string, unknown> } | null
    expect(saved?.meta?.website).toBe("https://admin.example")
    expect(saved?.meta).not.toHaveProperty("logo_url")

    // Deleting the project: owner only, and last.
    for (const role of ["viewer", "member", "admin"] as const) {
      expect(await changed(as[role].from("workspaces").delete().eq("id", ws).select("id"))).toBe(0)
      expect((await admin.from("workspaces").select("id").eq("id", ws)).data).toHaveLength(1)
    }
    expect(await changed(as.owner.from("workspaces").delete().eq("id", ws).select("id"))).toBe(1)
    expect((await admin.from("workspaces").select("id").eq("id", ws)).data).toHaveLength(0)
  } finally {
    await admin.from("workspaces").delete().eq("id", ws)
    for (const id of userIds) await admin.auth.admin.deleteUser(id)
  }
}, 60_000)
