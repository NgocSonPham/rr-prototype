// Run with NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and
// SUPABASE_SERVICE_ROLE_KEY against the disposable local stack. Proves direct
// writes to `members` in a project without a website assistant: every member
// reads the list, a plain member cannot change any row (their own role
// included), an admin cannot make anyone owner, only the role column changes,
// and the last owner is never demoted or removed. Everything it creates is
// deleted at the end.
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

it.skipIf(!url || !anon || !service)("lets only owners and admins write members and keeps the last owner", async () => {
  if (!url || !anon || !service || !local(url)) throw new Error("A disposable local stack is required.")
  const auth = { persistSession: false, autoRefreshToken: false }
  const admin = createClient<Database>(url, service, { auth })
  const tag = randomUUID().slice(0, 8)
  const ids: string[] = []
  const clients: SupabaseClient<Database>[] = []
  let ws: string | undefined

  try {
    for (const name of ["owner", "member", "other"]) {
      const email = `${name}-${tag}@example.com`
      const password = randomUUID()
      const created = await admin.auth.admin.createUser({ email, password, email_confirm: true })
      if (!created.data.user) throw new Error("Could not create a local QA user.")
      ids.push(created.data.user.id)
      const client = createClient<Database>(url, anon, { auth })
      expect((await client.auth.signInWithPassword({ email, password })).error).toBeNull()
      clients.push(client)
    }
    const [ownerId, memberId, otherId] = ids as [string, string, string]
    const [owner, member] = clients as [SupabaseClient<Database>, SupabaseClient<Database>]

    const created = await owner.rpc("create_project" as never, { project_name: "Members QA", project_meta: {}, client_request_id: `qa-${tag}` } as never)
    expect(created.error).toBeNull()
    ws = created.data as unknown as string
    expect((await admin.from("members").insert({ workspace_id: ws, user_id: memberId, role: "member" })).error).toBeNull()
    const roleOf = async (userId: string) =>
      (await admin.from("members").select("role").eq("workspace_id", ws!).eq("user_id", userId).maybeSingle()).data?.role ?? null

    // A plain member reads the list but cannot raise their own role, add or remove anyone.
    expect((await member.from("members").select("user_id").eq("workspace_id", ws)).data).toHaveLength(2)
    await member.from("members").update({ role: "owner" }).eq("workspace_id", ws).eq("user_id", memberId)
    await member.from("members").update({ role: "admin" }).eq("workspace_id", ws).eq("user_id", memberId)
    expect(await roleOf(memberId)).toBe("member")
    expect((await member.from("members").insert({ workspace_id: ws, user_id: otherId, role: "owner" })).error).not.toBeNull()
    await member.from("members").delete().eq("workspace_id", ws).eq("user_id", ownerId)
    expect(await roleOf(ownerId)).toBe("owner")
    expect(await roleOf(otherId)).toBeNull()

    // An admin manages members but cannot make anyone owner, themselves included.
    expect((await owner.from("members").update({ role: "admin" }).eq("workspace_id", ws).eq("user_id", memberId)).error).toBeNull()
    expect(await roleOf(memberId)).toBe("admin")
    expect((await member.from("members").update({ role: "owner" }).eq("workspace_id", ws).eq("user_id", memberId)).error).not.toBeNull()
    expect((await member.from("members").insert({ workspace_id: ws, user_id: otherId, role: "owner" })).error).not.toBeNull()
    await member.from("members").update({ role: "viewer" }).eq("workspace_id", ws).eq("user_id", ownerId)
    expect(await roleOf(memberId)).toBe("admin")
    expect(await roleOf(ownerId)).toBe("owner")
    expect((await member.from("members").insert({ workspace_id: ws, user_id: otherId, role: "viewer" })).error).toBeNull()
    expect((await member.from("members").delete().eq("workspace_id", ws).eq("user_id", otherId)).error).toBeNull()
    expect(await roleOf(otherId)).toBeNull()
    // Only the role changes directly, never whose row it is.
    expect((await member.from("members").update({ user_id: otherId }).eq("workspace_id", ws).eq("user_id", memberId)).error).not.toBeNull()

    // The last owner is never demoted or removed.
    expect((await owner.from("members").update({ role: "admin" }).eq("workspace_id", ws).eq("user_id", ownerId)).error).not.toBeNull()
    await owner.from("members").delete().eq("workspace_id", ws).eq("user_id", ownerId)
    expect(await roleOf(ownerId)).toBe("owner")
    // With a second owner, the first can step down.
    expect((await owner.from("members").update({ role: "owner" }).eq("workspace_id", ws).eq("user_id", memberId)).error).toBeNull()
    expect((await owner.from("members").update({ role: "admin" }).eq("workspace_id", ws).eq("user_id", ownerId)).error).toBeNull()
    expect(await roleOf(ownerId)).toBe("admin")
  } finally {
    if (ws) await admin.from("workspaces").delete().eq("id", ws)
    for (const id of ids) await admin.auth.admin.deleteUser(id)
  }
}, 60_000)
