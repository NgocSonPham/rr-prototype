// Run with NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and
// SUPABASE_SERVICE_ROLE_KEY against the disposable local stack. Proves the
// release project settings functions: release onboarding completion, general
// settings, members (owner-only, last owner kept, leave) and invites (owner
// only, single use, the invited confirmed email only, expiry, no table access),
// and deleting a project that has a website assistant. Everything it creates
// is deleted at the end.
import { randomUUID } from "node:crypto"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@rr/db"
import { expect, it } from "vitest"

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const service = process.env.SUPABASE_SERVICE_ROLE_KEY

function local(target: string) {
  return ["localhost", "127.0.0.1"].includes(new URL(target).hostname)
}

type Rpc = (name: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>
const rpcOf = (client: SupabaseClient<Database>): Rpc => (name, args) => client.rpc(name as never, args as never) as never

it.skipIf(!url || !anon || !service)("runs release onboarding, settings, members and single-use invites with owner-only writes", async () => {
  if (!url || !anon || !service || !local(url)) throw new Error("A disposable local stack is required.")
  const auth = { persistSession: false, autoRefreshToken: false }
  const admin = createClient<Database>(url, service, { auth })
  const tag = randomUUID().slice(0, 8)
  const people = {
    owner: { email: `owner-${tag}@example.com`, password: randomUUID(), confirm: true },
    editor: { email: `editor-${tag}@example.com`, password: randomUUID(), confirm: true },
    stranger: { email: `stranger-${tag}@example.com`, password: randomUUID(), confirm: true },
  }
  const ids: string[] = []
  const workspaces: string[] = []
  const clients = {} as Record<keyof typeof people, Rpc>
  const raw = {} as Record<keyof typeof people, SupabaseClient<Database>>

  try {
    for (const [key, p] of Object.entries(people) as [keyof typeof people, (typeof people)["owner"]][]) {
      const created = await admin.auth.admin.createUser({ email: p.email, password: p.password, email_confirm: p.confirm })
      if (!created.data.user) throw new Error("Could not create a local QA user.")
      ids.push(created.data.user.id)
      const client = createClient<Database>(url, anon, { auth })
      expect((await client.auth.signInWithPassword({ email: p.email, password: p.password })).error).toBeNull()
      clients[key] = rpcOf(client)
      raw[key] = client
    }
    const [ownerId, editorId] = ids
    const owner = clients.owner

    // Release onboarding: no project → create → set up → finish.
    expect(((await owner("onboarding_state")).data as { state: string }).state).toBe("no_project")
    const created = await owner("create_project", { project_name: "Settings QA", project_meta: { language: "en" }, client_request_id: `qa-${tag}` })
    expect(created.error).toBeNull()
    const ws = created.data as string
    workspaces.push(ws)
    expect(((await owner("onboarding_state")).data as { state: string }).state).toBe("profile_pending")
    expect((await owner("update_project_meta", { patch: { website: "https://settings-qa.example", release_setup: { website_skipped: false, assistant_skipped: true } } })).error).toBeNull()
    expect((await owner("finish_release_onboarding")).error).toBeNull()
    expect(((await owner("onboarding_state")).data as { state: string }).state).toBe("ready")

    // General settings, validated on the server.
    expect((await owner("update_project_settings", { p_name: "Settings QA Co", p_website: "https://qa.example", p_time_zone: "Asia/Ho_Chi_Minh", p_language: "vi" })).error).toBeNull()
    const row = (await admin.from("workspaces" as never).select("name, meta").eq("id", ws).single()) as { data: { name: string; meta: unknown } | null }
    expect(row.data?.name).toBe("Settings QA Co")
    expect(row.data?.meta).toMatchObject({ website: "https://qa.example", time_zone: "Asia/Ho_Chi_Minh", language: "vi" })
    expect((await owner("update_project_settings", { p_name: "x", p_website: "javascript:alert(1)", p_time_zone: null, p_language: "en" })).error?.message).toMatch(/website/)
    expect((await owner("update_project_settings", { p_name: "x", p_website: null, p_time_zone: "Mars/Base", p_language: "en" })).error?.message).toMatch(/time zone/)

    // A website assistant, so the members table refuses direct writes.
    expect((await admin.from("website_agents").insert({ workspace_id: ws, name: "QA assistant" })).error).toBeNull()

    // Invites: table closed to clients; owner creates; the wrong account cannot accept.
    expect((await raw.owner.from("project_invites" as never).select("*")).error).not.toBeNull()
    const invite = await owner("create_project_invite", { p_email: people.editor.email.toUpperCase(), p_role: "member" })
    expect(invite.error).toBeNull()
    const token = (invite.data as { token: string }[])[0]!.token
    expect(token).toMatch(/^[0-9a-f]{64}$/)
    const stored = await admin.from("project_invites" as never).select("email, token_hash").eq("workspace_id", ws)
    expect(JSON.stringify(stored.data)).not.toContain(token)
    expect((await clients.stranger("accept_project_invite", { p_token: token })).error?.message).toMatch(/different email/)

    // The editor accepts once; the link does not work twice.
    const accepted = await clients.editor("accept_project_invite", { p_token: token })
    expect(accepted.error).toBeNull()
    expect((accepted.data as { workspace_name: string; role: string }[])[0]).toMatchObject({ workspace_name: "Settings QA Co", role: "member" })
    expect((await clients.editor("accept_project_invite", { p_token: token })).error?.message).toMatch(/already used/)
    expect((await clients.editor("create_project_invite", { p_email: "x@example.com", p_role: "viewer" })).error?.message).toMatch(/owner/)
    expect((await owner("create_project_invite", { p_email: people.editor.email, p_role: "viewer" })).error?.message).toMatch(/already a member/)

    // An expired invite is refused.
    const late = await owner("create_project_invite", { p_email: people.stranger.email, p_role: "viewer" })
    const lateToken = (late.data as { token: string }[])[0]!.token
    expect((await admin.from("project_invites" as never).update({ expires_at: "2026-01-01T00:00:00Z" } as never).eq("workspace_id", ws).eq("email", people.stranger.email)).error).toBeNull()
    expect((await clients.stranger("accept_project_invite", { p_token: lateToken })).error?.message).toMatch(/expired/)
    // A new invite cancels the old one for the same address.
    const again = await owner("create_project_invite", { p_email: people.stranger.email, p_role: "viewer" })
    expect(((await owner("list_project_invites")).data as unknown[]).length).toBe(1)
    const againId = (again.data as { invite_id: string }[])[0]!.invite_id
    expect((await owner("revoke_project_invite", { p_invite: againId })).error).toBeNull()
    expect(((await owner("list_project_invites")).data as unknown[]).length).toBe(0)
    expect(((await clients.editor("list_project_invites")).data as unknown[]).length).toBe(0)

    // Members: listed with email; only an owner changes roles; the last owner stays.
    const members = (await clients.editor("list_project_members")).data as { email: string; role: string; is_you: boolean }[]
    expect(members.map((m) => [m.email, m.role, m.is_you])).toEqual([[people.owner.email, "owner", false], [people.editor.email, "member", true]])
    expect((await clients.editor("set_project_member_role", { p_user: editorId, p_role: "owner" })).error?.message).toMatch(/Only an owner/)
    expect((await clients.editor("remove_project_member", { p_user: ownerId })).error?.message).toMatch(/Only an owner/)
    expect((await clients.editor("delete_project", { p_confirm: "Settings QA Co" })).error?.message).toMatch(/Only an owner/)
    expect((await owner("set_project_member_role", { p_user: ownerId, p_role: "viewer" })).error?.message).toMatch(/at least one owner/)
    expect((await owner("remove_project_member", { p_user: ownerId })).error?.message).toMatch(/only owner/)
    // Direct writes stay closed (the project has a website assistant).
    await raw.editor.from("members").update({ role: "owner" }).eq("workspace_id", ws).eq("user_id", editorId)
    expect((await admin.from("members").select("role").eq("workspace_id", ws).eq("user_id", editorId).single()).data?.role).toBe("member")
    expect((await owner("set_project_member_role", { p_user: editorId, p_role: "viewer" })).error).toBeNull()

    // The editor (now viewer) leaves.
    expect((await clients.editor("remove_project_member", { p_user: editorId })).error).toBeNull()
    expect(((await clients.editor("onboarding_state")).data as { state: string }).state).toBe("no_project")

    // Delete: owner, typed name, cascades through the website assistant.
    expect((await owner("delete_project", { p_confirm: "Settings QA" })).error?.message).toMatch(/exactly/)
    expect((await owner("delete_project", { p_confirm: "Settings QA Co" })).error).toBeNull()
    expect((await admin.from("workspaces").select("id").eq("id", ws)).data).toEqual([])
    expect((await admin.from("website_agents").select("id").eq("workspace_id", ws)).data).toEqual([])
    expect(((await owner("onboarding_state")).data as { state: string }).state).toBe("no_project")
  } finally {
    if (workspaces.length) await admin.from("workspaces").delete().in("id", workspaces)
    for (const id of ids) await admin.auth.admin.deleteUser(id)
  }
}, 60_000)
