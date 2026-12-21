// Knowledge categories against the disposable local stack (migration
// 20261213280000 applied). Run with NEXT_PUBLIC_SUPABASE_URL,
// NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY
// (apps/web/.env.local). With KNOWLEDGE_SYSTEM_URL set to a running app it also
// edits through the Knowledge API. Proves: RLS (members read, Editors write,
// viewers and outsiders can't, no anon), names unique ignoring case, filing a
// whole lineage, a new assistant starting with the default categories, a new
// revision inheriting its category, a deleted category
// leaving items uncategorized, no cross-assistant categories, and that filing
// is organisation only (the draft does not change). Cleans up after itself.
import { randomUUID } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import type { Database } from "@rr/db"
import { expect, it } from "vitest"

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const service = process.env.SUPABASE_SERVICE_ROLE_KEY
const app = process.env.KNOWLEDGE_SYSTEM_URL

it.skipIf(!url || !anon || !service)("knowledge categories: RLS, filing a lineage, inheritance, delete, organisation only", async () => {
  if (!url || !anon || !service || !["localhost", "127.0.0.1"].includes(new URL(url).hostname)) throw new Error("A disposable local stack is required.")
  const auth = { auth: { persistSession: false, autoRefreshToken: false } }
  const admin = createClient<Database>(url, service, auth)
  const tag = randomUUID().slice(0, 8)
  const ws = randomUUID()
  const other = randomUUID()
  const agent = randomUUID()
  const agent2 = randomUUID()
  const item = randomUUID()
  const live = randomUUID()
  const userIds: string[] = []
  const signIn = async (role: "owner" | "member" | "viewer", workspace = ws) => {
    const email = `cat-${role}-${userIds.length}-${tag}@example.com`
    const password = randomUUID()
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true })
    if (!created.data.user) throw new Error("Could not create a local QA user.")
    userIds.push(created.data.user.id)
    expect((await admin.from("members").insert({ workspace_id: workspace, user_id: created.data.user.id, role })).error).toBeNull()
    const client = createClient<Database>(url, anon, auth)
    const session = (await client.auth.signInWithPassword({ email, password })).data.session
    if (!session) throw new Error("Could not sign in.")
    return { client, token: session.access_token }
  }

  try {
    expect((await admin.from("workspaces").insert([{ id: ws, name: "Cat QA", slug: `cat-qa-${tag}` }, { id: other, name: "Other", slug: `cat-other-${tag}` }])).error).toBeNull()
    expect((await admin.from("website_agents").insert([
      { id: agent, workspace_id: ws, name: "Helper", persona: "P" }, { id: agent2, workspace_id: ws, name: "Second", persona: "P" },
    ])).error).toBeNull()
    expect((await admin.from("brain_items").insert({ id: item, workspace_id: ws, agent_id: agent, kind: "faq", title: "Price?", body: "$19.", source: "manual" })).error).toBeNull()
    expect((await admin.from("website_agent_versions").insert({
      id: live, workspace_id: ws, agent_id: agent, number: 1, state: "published",
      snapshot: { persona: "P", skills: [], brain_item_ids: [item] }, published_at: new Date().toISOString(),
    })).error).toBeNull()
    expect((await admin.from("website_agents").update({ live_version_id: live }).eq("id", agent)).error).toBeNull()

    // A new assistant starts with the default categories (trigger, 20261213290000); this test starts from none.
    expect((await admin.from("knowledge_categories").select("name").eq("agent_id", agent).order("position")).data?.map(({ name }) => name))
      .toEqual(["Q&A", "Products & prices", "Policies", "Notes"])
    expect((await admin.from("knowledge_categories").delete().in("agent_id", [agent, agent2])).error).toBeNull()

    const owner = await signIn("owner")
    const editor = await signIn("member")
    const viewer = await signIn("viewer")
    const outsider = await signIn("owner", other)
    const anonymous = createClient<Database>(url, anon, auth)

    // Editors add; names are unique ignoring case; viewers, outsiders and anon can't write.
    const added = await editor.client.from("knowledge_categories").insert({ workspace_id: ws, agent_id: agent, name: "Pricing", position: 0 }).select("id").single()
    expect(added.error).toBeNull()
    const pricing = added.data!.id
    expect((await owner.client.from("knowledge_categories").insert({ workspace_id: ws, agent_id: agent, name: "PRICING" })).error?.code).toBe("23505")
    expect((await owner.client.from("knowledge_categories").insert({ workspace_id: ws, agent_id: agent, name: " padded " })).error?.code).toBe("23514")
    expect((await viewer.client.from("knowledge_categories").insert({ workspace_id: ws, agent_id: agent, name: "Viewer" })).error?.code).toBe("42501")
    expect((await outsider.client.from("knowledge_categories").insert({ workspace_id: ws, agent_id: agent, name: "Outsider" })).error?.code).toBe("42501")
    expect((await anonymous.from("knowledge_categories").insert({ workspace_id: ws, agent_id: agent, name: "Anon" })).error).not.toBeNull()

    // Members read; others see nothing.
    expect((await viewer.client.from("knowledge_categories").select("name").eq("agent_id", agent)).data).toEqual([{ name: "Pricing" }])
    expect((await outsider.client.from("knowledge_categories").select("name").eq("agent_id", agent)).data).toEqual([])
    expect((await anonymous.from("knowledge_categories").select("name").eq("agent_id", agent)).data ?? []).toEqual([])
    expect((await viewer.client.from("knowledge_categories").update({ name: "Nope" }, { count: "exact" }).eq("id", pricing)).count).toBe(0)
    expect((await viewer.client.from("knowledge_categories").delete({ count: "exact" }).eq("id", pricing)).count).toBe(0)

    // Filing: Editors yes, viewers no; another assistant's category is refused.
    const file = (client: typeof owner.client, category: string | null, itemId = item) =>
      client.rpc("set_knowledge_category", { p_workspace_id: ws, p_agent_id: agent, p_item_id: itemId, p_category_id: category })
    expect((await file(viewer.client, pricing)).error?.code).toBe("42501")
    expect((await file(outsider.client, pricing)).error?.code).toBe("42501")
    const foreign = (await admin.from("knowledge_categories").insert({ workspace_id: ws, agent_id: agent2, name: "Elsewhere" }).select("id").single()).data!.id
    expect((await file(editor.client, foreign)).error?.code).toBe("P0002")
    expect((await file(editor.client, pricing, randomUUID())).error?.code).toBe("P0002")
    expect((await file(editor.client, pricing)).data).toBe(1)

    // A new revision on the lineage (an edit, a sync, an import) keeps the category; filing covers every revision.
    const revision = randomUUID()
    expect((await admin.from("brain_items").insert({
      id: revision, workspace_id: ws, agent_id: agent, website_lineage_id: item, kind: "faq", title: "Price?", body: "$21.", source: "rr",
    })).error).toBeNull()
    const rows = async () => (await admin.from("brain_items").select("id, category_id").eq("workspace_id", ws).order("created_at")).data
    expect(await rows()).toEqual([{ id: item, category_id: pricing }, { id: revision, category_id: pricing }])
    const moved = (await owner.client.from("knowledge_categories").insert({ workspace_id: ws, agent_id: agent, name: "Books", position: 1 }).select("id").single()).data!.id
    expect((await file(owner.client, moved)).data).toBe(2)
    expect((await rows())?.every((row) => row.category_id === moved)).toBe(true)

    // A category can't be pointed at another assistant's rows (composite key), and deleting one leaves items uncategorized.
    expect((await admin.from("brain_items").update({ category_id: foreign }).eq("id", item)).error?.code).toBe("23503")
    expect((await editor.client.from("knowledge_categories").delete({ count: "exact" }).eq("id", moved)).count).toBe(1)
    expect((await rows())?.every((row) => row.category_id === null)).toBe(true)

    if (app) {
      // Through the Knowledge API: items carry their category; filing makes no draft; an edit keeps the category.
      const call = async (body: Record<string, unknown>) => {
        const response = await fetch(new URL("/api/website-agent/knowledge", app), {
          method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${owner.token}` },
          body: JSON.stringify({ workspace_id: ws, agent_id: agent, ...body }),
        })
        expect(response.status).toBe(200)
        return response.json()
      }
      expect((await admin.from("brain_items").delete().eq("id", revision)).error).toBeNull()
      expect((await file(owner.client, pricing)).data).toBe(1)
      const before = await call({ action: "list" })
      expect(before.draft).toBeNull()
      expect(before.items[0]).toMatchObject({ id: item, category_id: pricing, status: "unchanged" })
      const edited = await call({ action: "update", revision: before.revision, id: item, item: { kind: "faq", title: "Price?", body: "Now $21." } })
      expect(edited.item).toMatchObject({ id: item, category_id: pricing, status: "edited" })
      const after = await call({ action: "list" })
      expect(after.items[0]).toMatchObject({ category_id: pricing, status: "edited" })
      // Filing again changes no draft revision.
      expect((await file(owner.client, null)).data).toBe(2)
      const filed = await call({ action: "list" })
      expect(filed.revision).toBe(after.revision)
      expect(filed.items[0]).toMatchObject({ category_id: null, status: "edited" })
    }
  } finally {
    await admin.from("workspaces").delete().in("id", [ws, other])
    for (const id of userIds) await admin.auth.admin.deleteUser(id)
  }
}, 60_000)
