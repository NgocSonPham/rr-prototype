// Conversations read state (and "Mark all as read"), spam, manual takeover, the held-message requeue,
// assistant name rules and the project logo, against the disposable local
// stack (20261213270000_conversation_read_spam.sql). Run with
// NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and
// SUPABASE_SERVICE_ROLE_KEY (apps/web/.env.local). With CRM_SYSTEM_URL set to a
// running app it also asks the assistant to answer a held message through
// POST /api/website-agent/inbox. Everything it creates is deleted at the end.
import { randomUUID } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import type { Database } from "@rr/db"
import { expect, it } from "vitest"
import { markAllConversationsSeen, markConversation, readUnreadCount, readWebsiteInboxPage, readWebsiteInboxSummary } from "./website-inbox"

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const service = process.env.SUPABASE_SERVICE_ROLE_KEY
const api = process.env.CRM_SYSTEM_URL

function local(target: string) {
  return ["localhost", "127.0.0.1"].includes(new URL(target).hostname)
}

it.skipIf(!url || !anon || !service)("reads, spam, takeover, held-message answer, name rules and project logo", async () => {
  if (!url || !anon || !service || !local(url) || (api && !local(api))) throw new Error("A disposable local stack is required.")
  const auth = { persistSession: false, autoRefreshToken: false }
  const admin = createClient<Database>(url, service, { auth })
  const tag = randomUUID().slice(0, 8)
  const ws = randomUUID()
  const agent = randomUUID()
  const site = randomUUID()
  const userIds: string[] = []
  const logoPaths: string[] = []
  const signIn = async (role: "owner" | "viewer") => {
    const email = `${role}-read-${tag}@example.com`
    const password = randomUUID()
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: `QA ${role}` } })
    if (!created.data.user) throw new Error("Could not create a local QA user.")
    userIds.push(created.data.user.id)
    expect((await admin.from("members").insert({ workspace_id: ws, user_id: created.data.user.id, role })).error).toBeNull()
    const client = createClient<Database>(url, anon, { auth })
    const session = await client.auth.signInWithPassword({ email, password })
    expect(session.error).toBeNull()
    return { client, id: created.data.user.id, token: session.data.session!.access_token }
  }
  const ids = (page: { conversations: { id: string }[] }) => page.conversations.map((c) => c.id).sort()

  try {
    expect((await admin.from("workspaces").insert({ id: ws, name: "Read QA", slug: `read-qa-${tag}` })).error).toBeNull()
    expect((await admin.from("website_agents").insert({ id: agent, workspace_id: ws, name: "  Book   helper " })).error).toBeNull()
    expect((await admin.from("chat_widgets").insert({ id: site, workspace_id: ws, agent_id: agent, allowed_origins: ["https://read-qa.example"] })).error).toBeNull()
    const owner = await signIn("owner")
    const viewer = await signIn("viewer")
    const scope = { workspaceId: ws }

    // Name rules: trimmed, one space between words, 1 to 40 characters, checked only when the name is written.
    expect((await admin.from("website_agents").select("name").eq("id", agent).single()).data?.name).toBe("Book helper")
    expect((await admin.from("website_agents").update({ name: "x".repeat(41) }).eq("id", agent)).error?.code).toBe("22023")
    expect((await admin.from("website_agents").update({ name: "   " }).eq("id", agent)).error?.code).toBe("22023")
    expect((await admin.from("website_agents").update({ name: "y".repeat(40) }).eq("id", agent)).error).toBeNull()
    expect((await admin.from("website_agents").update({ name: "Book helper" }).eq("id", agent)).error).toBeNull()

    const start = async (visitor: string, body: string) => {
      const id = randomUUID()
      expect((await admin.rpc("start_widget_conversation", {
        p_conversation_id: id, p_widget_id: site, p_workspace_id: ws, p_visitor_id: visitor, p_body: body,
      })).error).toBeNull()
      return id
    }
    const first = await start("v-1", "Is the ebook out?")
    const second = await start("v-2", "Cheap pills here")

    // New until a team member opens the chat; any member may mark it seen.
    expect(ids(await readWebsiteInboxPage(owner.client, scope, "new"))).toEqual([first, second].sort())
    expect(await readUnreadCount(owner.client, ws)).toBe(2)
    await markConversation(viewer.client, first, "seen")
    const seen = await admin.from("widget_conversations").select("seen_at, seen_by").eq("id", first).single()
    expect(seen.data?.seen_by).toBe(viewer.id)
    expect(ids(await readWebsiteInboxPage(owner.client, scope, "new"))).toEqual([second])
    // A new visitor message makes it New again; "Mark as unread" too.
    expect((await admin.rpc("append_widget_visitor_message", {
      p_workspace_id: ws, p_widget_id: site, p_conversation_id: first, p_visitor_id: "v-1", p_message_id: randomUUID(), p_body: "Hello?",
    })).error).toBeNull()
    expect(await readUnreadCount(owner.client, ws)).toBe(2)
    await markConversation(owner.client, first, "seen")
    await markConversation(owner.client, first, "unread")
    expect((await admin.from("widget_conversations").select("seen_at").eq("id", first).single()).data?.seen_at).toBeNull()
    await markConversation(owner.client, first, "seen")

    // Spam: an Editor or owner only; out of All and every other filter, listed under Spam; no new lead from it.
    await expect(markConversation(viewer.client, second, "spam")).rejects.toThrow("Your role can read chats but not change them.")
    await markConversation(owner.client, second, "spam")
    expect(ids(await readWebsiteInboxPage(owner.client, scope, "all"))).toEqual([first])
    expect(ids(await readWebsiteInboxPage(owner.client, scope, "spam"))).toEqual([second])
    expect(ids(await readWebsiteInboxPage(owner.client, scope, "answered"))).toEqual([first])
    expect(await readWebsiteInboxSummary(owner.client, scope)).toMatchObject({ all: 1, spam: 1, new: 0, answered: 1 })
    expect(await readUnreadCount(owner.client, ws)).toBe(0)
    expect((await admin.from("widget_conversations").update({ visitor_email: "spammer@example.com" }).eq("id", second)).error).toBeNull()
    expect((await admin.from("leads").select("id").eq("workspace_id", ws)).data).toEqual([])
    await markConversation(owner.client, second, "not_spam")
    expect(ids(await readWebsiteInboxPage(owner.client, scope, "all"))).toEqual([first, second].sort())

    // "Mark all as read": every unread chat of the project, by any member; spam stays as it is.
    const third = await start("v-3", "Do you ship?")
    const fourth = await start("v-4", "Buy followers")
    await markConversation(owner.client, fourth, "spam")
    // Unread: the second chat (never opened, back from spam) and the third.
    expect(await readUnreadCount(owner.client, ws)).toBe(2)
    expect(await readWebsiteInboxSummary(owner.client, scope)).toMatchObject({ new: 2, closed: 0 })
    expect(await markAllConversationsSeen(viewer.client, ws)).toBe(2)
    expect(await readUnreadCount(owner.client, ws)).toBe(0)
    expect((await admin.from("widget_conversations").select("seen_by").eq("id", third).single()).data?.seen_by).toBe(viewer.id)
    expect((await admin.from("widget_conversations").select("seen_at").eq("id", fourth).single()).data?.seen_at).toBeNull()
    expect(await markAllConversationsSeen(owner.client, ws)).toBe(0)
    // Not for anon or another project.
    expect((await createClient<Database>(url, anon, { auth }).rpc("mark_all_conversations_seen", { p_workspace_id: ws })).error).not.toBeNull()
    await expect(markAllConversationsSeen(owner.client, randomUUID())).rejects.toThrow("could not be marked as read")
    expect((await admin.from("widget_conversations").delete().in("id", [third, fourth])).error).toBeNull()

    // No direct writes and no anon calls: the RPC is the only way.
    const visitor = createClient<Database>(url, anon, { auth })
    expect((await visitor.rpc("mark_conversation", { p_conversation_id: first, p_action: "seen" })).error).not.toBeNull()
    expect((await owner.client.from("widget_conversations").update({ spam_at: new Date().toISOString() }).eq("id", first).select("id")).data).toEqual([])
    const outsider = await admin.rpc("mark_conversation", { p_conversation_id: first, p_action: "seen" })
    expect(outsider.error).not.toBeNull()

    // Manual takeover: turning auto-reply off on an answering chat records who; on again clears it.
    const operate = (conversation: string, action: string) => admin.rpc("operate_website_conversation", {
      p_actor_id: owner.id, p_workspace_id: ws, p_agent_id: agent, p_widget_id: site, p_conversation_id: conversation, p_action: action,
    })
    expect((await operate(first, "hold")).data).toBe("ok")
    const taken = await readWebsiteInboxPage(owner.client, scope, "needsHuman")
    expect(taken.conversations.find((c) => c.id === first)?.takenOverBy).toBe(owner.id)
    // A chat the assistant handed off is not a takeover, even when a person holds it again.
    expect((await admin.from("widget_conversations").update({ status: "needs_human" }).eq("id", second)).error).toBeNull()
    expect((await operate(second, "hold")).data).toBe("ok")
    expect((await admin.from("widget_conversations").select("taken_over_by").eq("id", second).single()).data?.taken_over_by).toBeNull()

    // While auto-reply was off the visitor wrote; on again, that message can be put back for the assistant.
    const heldId = randomUUID()
    const held = await admin.rpc("append_widget_visitor_message", {
      p_workspace_id: ws, p_widget_id: site, p_conversation_id: first, p_visitor_id: "v-1", p_message_id: heldId, p_body: "What does the ebook cost?",
    }).single()
    expect(held.data).toMatchObject({ status: "held" })
    // The pause note that answered it automatically does not count as an answer.
    expect((await admin.from("widget_messages").insert({
      conversation_id: first, workspace_id: ws, sender: "coco", body: "Thanks, I’ve added this to your request. The team will reply here.",
      status: "answered", reply_to_visitor_id: heldId,
    })).error).toBeNull()
    const requeue = (actor: string) => admin.rpc("requeue_held_visitor_message", {
      p_actor_id: actor, p_workspace_id: ws, p_widget_id: site, p_conversation_id: first,
    }).single()
    expect((await requeue(owner.id)).data).toMatchObject({ result: "paused" })
    expect((await operate(first, "resume")).data).toBe("ok")
    expect((await admin.from("widget_conversations").select("taken_over_by, taken_over_at").eq("id", first).single()).data)
      .toEqual({ taken_over_by: null, taken_over_at: null })
    expect((await requeue(viewer.id)).data).toMatchObject({ result: "forbidden" })

    if (api) {
      const response = await fetch(new URL("/api/website-agent/inbox", api), {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${owner.token}` },
        body: JSON.stringify({ workspace_id: ws, agent_id: agent, widget_id: site, conversation_id: first, action: "answer" }),
      })
      expect(response.status).toBe(200)
      const reply = await admin.from("widget_messages").select("sender").eq("reply_to_visitor_id", heldId)
      expect(reply.data).toEqual([{ sender: "coco" }])
      expect((await admin.from("widget_messages").select("status").eq("id", heldId).single()).data?.status).not.toBe("held")
    } else {
      expect((await requeue(owner.id)).data).toMatchObject({ result: "ok", message_id: heldId, visitor_id: "v-1" })
      expect((await admin.from("widget_messages").select("status").eq("id", heldId).single()).data?.status).toBe("pending")
      // The pause note no longer holds the message's one reply slot.
      expect((await admin.from("widget_messages").select("id").eq("reply_to_visitor_id", heldId)).data).toEqual([])
    }
    // Answered or queued: nothing is left to requeue.
    expect((await requeue(owner.id)).data).toMatchObject({ result: "nothing" })

    // Project logo: owner uploads under the project's folder and saves its URL; a viewer cannot; another folder is refused.
    const path = `${ws}/logo-${tag}.png`
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64")
    expect((await viewer.client.storage.from("project-logos").upload(`${ws}/viewer.png`, png, { contentType: "image/png" })).error).not.toBeNull()
    expect((await owner.client.storage.from("project-logos").upload(`${randomUUID()}/x.png`, png, { contentType: "image/png" })).error).not.toBeNull()
    expect((await owner.client.storage.from("project-logos").upload(path, png, { contentType: "image/png" })).error).toBeNull()
    logoPaths.push(path)
    const publicUrl = owner.client.storage.from("project-logos").getPublicUrl(path).data.publicUrl
    expect((await fetch(publicUrl)).status).toBe(200)
    expect((await viewer.client.rpc("set_project_logo", { p_url: publicUrl })).error).not.toBeNull()
    expect((await owner.client.rpc("set_project_logo", { p_url: publicUrl.replace(ws, randomUUID()) })).error?.code).toBe("22023")
    expect((await owner.client.rpc("set_project_logo", { p_url: publicUrl })).error).toBeNull()
    const meta = async () => ((await admin.from("workspaces").select("*").eq("id", ws).single()).data as unknown as { meta: Record<string, unknown> }).meta
    expect(await meta()).toMatchObject({ logo_url: publicUrl })
    expect((await owner.client.rpc("set_project_logo", { p_url: null })).error).toBeNull()
    expect(await meta()).not.toHaveProperty("logo_url")
  } finally {
    if (logoPaths.length) await admin.storage.from("project-logos").remove(logoPaths)
    await admin.from("workspaces").delete().eq("id", ws)
    for (const id of userIds) await admin.auth.admin.deleteUser(id)
  }
}, 120_000)
