// Project-level Conversations and Leads against the disposable local stack.
// Run with NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and
// SUPABASE_SERVICE_ROLE_KEY (apps/web/.env.local). With CRM_SYSTEM_URL set to a
// running app (http://127.0.0.1:<port>) it also drives the public widget API.
// Proves: a chat keeps the assistant that took it; a visitor email becomes one
// project lead (case-insensitive); a manual duplicate in another case is
// rejected and a viewer cannot add; auto-reply off holds the visitor's message
// (nothing for the assistant to answer); a deleted assistant's chats are still
// listed. Everything it creates is deleted at the end.
import { randomUUID } from "node:crypto"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@rr/db"
import { expect, it } from "vitest"
import { isPausedAcknowledgement } from "../website-agent/paused-ack"
import {
  addLeads, ALL_LEADS, assistantLabel, deleteMatchingLeads, LEADS_PAGE_SIZE, readLeadCounts, readLeadTags, readProjectDirectory, readProjectLead,
  readProjectLeadsPage, updateLead,
} from "./project-crm"
import { readWebsiteInboxPage, readWebsiteInboxSummary } from "./website-inbox"

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const service = process.env.SUPABASE_SERVICE_ROLE_KEY
const api = process.env.CRM_SYSTEM_URL
const origin = "https://crm-qa.example"

function local(target: string) {
  return ["localhost", "127.0.0.1"].includes(new URL(target).hostname)
}

it.skipIf(!url || !anon || !service)("keeps chats and leads at project level: email → one lead, dedupe, auto-reply off, deleted assistant", async () => {
  if (!url || !anon || !service || !local(url) || (api && !local(api))) throw new Error("A disposable local stack is required.")
  const auth = { persistSession: false, autoRefreshToken: false }
  const admin = createClient<Database>(url, service, { auth })
  const tag = randomUUID().slice(0, 8)
  const ws = randomUUID()
  const agent = randomUUID()
  const site = randomUUID()
  const userIds: string[] = []
  const signIn = async (role: "owner" | "viewer") => {
    const email = `${role}-${tag}@example.com`
    const password = randomUUID()
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true })
    if (!created.data.user) throw new Error("Could not create a local QA user.")
    userIds.push(created.data.user.id)
    expect((await admin.from("members").insert({ workspace_id: ws, user_id: created.data.user.id, role })).error).toBeNull()
    const client = createClient<Database>(url, anon, { auth })
    expect((await client.auth.signInWithPassword({ email, password })).error).toBeNull()
    return { client, id: created.data.user.id }
  }

  try {
    expect((await admin.from("workspaces").insert({ id: ws, name: "CRM QA", slug: `crm-qa-${tag}` })).error).toBeNull()
    expect((await admin.from("website_agents").insert({ id: agent, workspace_id: ws, name: "Book helper" })).error).toBeNull()
    expect((await admin.from("chat_widgets").insert({ id: site, workspace_id: ws, agent_id: agent, allowed_origins: [origin], allowed_patterns: ["crm-qa.example"] })).error).toBeNull()
    const owner = await signIn("owner")
    const viewer = await signIn("viewer")

    // A new chat records the assistant that took it.
    const start = async (visitor: string, body: string) => {
      const id = randomUUID()
      const { error } = await admin.rpc("start_widget_conversation", {
        p_conversation_id: id, p_widget_id: site, p_workspace_id: ws, p_visitor_id: visitor, p_body: body,
      })
      expect(error).toBeNull()
      return id
    }
    const first = await start("v-1", "Is the ebook out?")
    const second = await start("v-2", "Do you ship to Hanoi?")
    const chat = await admin.from("widget_conversations").select("agent_id, agent_name").eq("id", first).single()
    expect(chat.data).toEqual({ agent_id: agent, agent_name: "Book helper" })

    // The widget saves the visitor's email (as POST /api/widget contact does): one lead, linked.
    const leave = async (id: string, email: string, name: string) =>
      expect((await admin.from("widget_conversations").update({ visitor_email: email, visitor_name: name })
        .eq("id", id).is("visitor_email", null).select("id").single()).error).toBeNull()
    await leave(first, "alex@example.com", "Alex")
    await leave(second, "ALEX@Example.com", "Alex again")
    const leads = await admin.from("leads").select("email, name, source, conversation_id, widget_id, agent_id, campaign_id").eq("workspace_id", ws)
    expect(leads.data).toEqual([{ email: "alex@example.com", name: "Alex", source: "Website chat", conversation_id: first, widget_id: site, agent_id: agent, campaign_id: null }])

    // Manual add: the same email in another case is a duplicate; a new one is added. Viewers read but cannot write.
    expect(await addLeads(owner.client, ws, [{ email: "Alex@EXAMPLE.com", name: "" }], "Manual")).toMatchObject({ added: 0, duplicates: 1, invalid: 0 })
    const sam = await addLeads(owner.client, ws, [{ email: "sam@example.com", name: "Sam" }, { email: "SAM@example.com", name: "" }, { email: "nope", name: "" }], "Import")
    expect(sam).toMatchObject({ added: 1, duplicates: 1, invalid: 1 })
    await expect(addLeads(viewer.client, ws, [{ email: "viewer@example.com", name: "" }], "Manual")).rejects.toThrow("Your role can see leads but not add them.")
    const listed = await readProjectLeadsPage(viewer.client, ws, ALL_LEADS)
    expect(listed.items.map((lead) => lead.email).sort()).toEqual(["alex@example.com", "sam@example.com"])
    await expect(updateLead(viewer.client, sam.firstId!, { stage: "won" })).rejects.toThrow()
    await updateLead(owner.client, sam.firstId!, { stage: "engaged", tags: ["vip"] })
    expect((await admin.from("leads").select("stage, tags").eq("id", sam.firstId!).single()).data).toEqual({ stage: "engaged", tags: ["vip"] })
    expect((await admin.from("leads").insert({ workspace_id: ws, email: "SAM@EXAMPLE.COM" })).error?.code).toBe("23505")
    expect((await viewer.client.from("leads").delete().eq("id", sam.firstId!).select("id")).data).toEqual([])

    // Auto-reply off (the operator "hold"): the visitor's next message is held, so nothing is pending for the assistant.
    const hold = await admin.rpc("operate_website_conversation", {
      p_actor_id: owner.id, p_workspace_id: ws, p_agent_id: agent, p_widget_id: site, p_conversation_id: first, p_action: "hold",
    })
    expect(hold.data).toBe("ok")
    const held = await admin.rpc("append_widget_visitor_message", {
      p_workspace_id: ws, p_widget_id: site, p_conversation_id: first, p_visitor_id: "v-1", p_message_id: randomUUID(), p_body: "Hello?",
    }).single()
    expect(held.data).toMatchObject({ status: "held", conversation_status: "needs_human" })
    const pending = await admin.from("widget_messages").select("id", { count: "exact", head: true })
      .eq("conversation_id", first).eq("sender", "visitor").in("status", ["pending", "working"])
    expect(pending.count).toBe(0)

    if (api) {
      // Through the public widget API: the send is acknowledged as held and no assistant answer is written.
      const call = async (action: string, fields: Record<string, unknown> = {}) => {
        const response = await fetch(new URL(`/api/widget?key=${site}`, api), {
          method: "POST", headers: { "Content-Type": "application/json", origin }, body: JSON.stringify({ action, ...fields }),
        })
        return { status: response.status, body: await response.json() }
      }
      const config = await call("config")
      expect(config.status).toBe(200)
      const visitorToken = String(config.body.visitorToken)
      const opened = await call("send", { visitorToken, text: "Can a person help me?" })
      expect(opened.status).toBe(201)
      const routeChat = String(opened.body.conversation)
      expect((await admin.from("widget_conversations").select("agent_id").eq("id", routeChat).single()).data).toEqual({ agent_id: agent })
      expect((await admin.rpc("operate_website_conversation", {
        p_actor_id: owner.id, p_workspace_id: ws, p_agent_id: agent, p_widget_id: site, p_conversation_id: routeChat, p_action: "hold",
      })).data).toBe("ok")
      const sent = await call("send", { visitorToken, conversation: routeChat, text: "Anyone there?" })
      expect(sent.status).toBe(201)
      expect(sent.body.replyState).toBe("held")
      const polled = await call("poll", { visitorToken, conversation: routeChat })
      expect(polled.body.handedOver).toBe(true)
      const replies = await admin.from("widget_messages").select("body").eq("conversation_id", routeChat).eq("sender", "coco")
      expect((replies.data ?? []).every((reply) => isPausedAcknowledgement(reply.body))).toBe(true)
      const contact = await call("contact", { visitorToken, conversation: routeChat, email: "Route.Visitor@Example.com", name: "Route" })
      expect(contact.status).toBe(200)
      expect((await admin.from("leads").select("email, conversation_id").eq("workspace_id", ws).eq("email", "route.visitor@example.com")).data)
        .toEqual([{ email: "route.visitor@example.com", conversation_id: routeChat }])
    }

    // The assistant is deleted: its chats stay listed, with the name it had; the lead keeps its chat.
    expect((await admin.from("website_agents").delete().eq("id", agent)).error).toBeNull()
    const directory = await readProjectDirectory(owner.client, ws)
    expect(directory).toMatchObject({ sites: [{ id: site, label: "crm-qa.example", agentId: null }], assistants: [] })
    const all = await readWebsiteInboxPage(owner.client, { workspaceId: ws }, "needsHuman")
    expect(all.conversations.map((c) => c.id)).toContain(first)
    const orphaned = await readWebsiteInboxPage(owner.client, { workspaceId: ws, agentId: null }, "answered")
    expect(orphaned.conversations.map((c) => c.id)).toEqual([second])
    expect(assistantLabel(orphaned.conversations[0], directory.assistants)).toEqual({ name: "No assistant", deleted: true, was: "Book helper" })
    expect(await readWebsiteInboxSummary(owner.client, { workspaceId: ws, agentId: null })).toMatchObject({ needsHuman: api ? 2 : 1, answered: 1 })
    expect((await admin.from("leads").select("agent_id, conversation_id").eq("email", "alex@example.com").eq("workspace_id", ws).single()).data)
      .toEqual({ agent_id: null, conversation_id: first })
  } finally {
    await admin.from("workspaces").delete().eq("id", ws)
    for (const id of userIds) await admin.auth.admin.deleteUser(id)
  }
}, 60_000)

it.skipIf(!url || !anon || !service)("pages, searches, counts and deletes leads on the server past the 1000-row cap", async () => {
  if (!url || !anon || !service || !local(url)) throw new Error("A disposable local stack is required.")
  const auth = { persistSession: false, autoRefreshToken: false }
  const admin = createClient<Database>(url, service, { auth })
  const tag = randomUUID().slice(0, 8)
  const ws = randomUUID()
  const userIds: string[] = []
  try {
    expect((await admin.from("workspaces").insert({ id: ws, name: "Leads QA", slug: `leads-qa-${tag}` })).error).toBeNull()
    const signIn = async (role: "owner" | "viewer") => {
      const email = `${role}-leads-${tag}@example.com`
      const password = randomUUID()
      const created = await admin.auth.admin.createUser({ email, password, email_confirm: true })
      if (!created.data.user) throw new Error("Could not create a local QA user.")
      userIds.push(created.data.user.id)
      expect((await admin.from("members").insert({ workspace_id: ws, user_id: created.data.user.id, role })).error).toBeNull()
      const client = createClient<Database>(url, anon, { auth })
      expect((await client.auth.signInWithPassword({ email, password })).error).toBeNull()
      return client
    }
    const owner = await signIn("owner")
    const viewer = await signIn("viewer")
    // 1,200 leads: every 10th is won and tagged vip, every 100th is named Zed. Oldest is lead-0000.
    const rows = Array.from({ length: 1200 }, (_, i) => ({
      workspace_id: ws, email: `lead-${String(i).padStart(4, "0")}@example.com`, source: i % 2 ? "Import" : "Manual",
      stage: i % 10 === 0 ? "won" : "new", tags: i % 10 === 0 ? ["vip"] : [], name: i % 100 === 0 ? `Zed ${i}` : null,
      created_at: new Date(Date.UTC(2026, 0, 1) + i * 60_000).toISOString(),
    }))
    for (let from = 0; from < rows.length; from += 500) {
      expect((await admin.from("leads").insert(rows.slice(from, from + 500))).error).toBeNull()
    }

    // Every page reads on the server; the total is the real count, not the 1000-row cap.
    const first = await readProjectLeadsPage(viewer, ws, ALL_LEADS)
    expect(first.total).toBe(1200)
    expect(first.items).toHaveLength(LEADS_PAGE_SIZE)
    expect(first.items[0].email).toBe("lead-1199@example.com")
    const seen = new Set<string>()
    for (let offset: number | undefined = 0; offset !== undefined;) {
      const page: Awaited<ReturnType<typeof readProjectLeadsPage>> = await readProjectLeadsPage(viewer, ws, { ...ALL_LEADS, sort: "oldest" }, offset)
      page.items.forEach((lead) => seen.add(lead.id))
      offset = page.next
    }
    expect(seen.size).toBe(1200)
    const last = await readProjectLeadsPage(viewer, ws, { ...ALL_LEADS, sort: "email" }, 1150)
    expect(last.items.at(-1)?.email).toBe("lead-1199@example.com")
    expect(last.next).toBeUndefined()

    // Search (email, name, a whole tag), filters and counts, all past row 1000.
    expect((await readProjectLeadsPage(viewer, ws, { ...ALL_LEADS, search: "lead-1123" })).items.map((l) => l.email)).toEqual(["lead-1123@example.com"])
    expect((await readProjectLeadsPage(viewer, ws, { ...ALL_LEADS, search: "zed" })).total).toBe(12)
    expect((await readProjectLeadsPage(viewer, ws, { ...ALL_LEADS, search: "VIP" })).total).toBe(120)
    expect((await readProjectLeadsPage(viewer, ws, { ...ALL_LEADS, search: "100%" })).total).toBe(0)
    expect((await readProjectLeadsPage(viewer, ws, { ...ALL_LEADS, stage: "won", source: "Manual" })).total).toBe(120)
    expect((await readProjectLeadsPage(viewer, ws, { ...ALL_LEADS, stage: "new", tags: ["vip"] })).total).toBe(0)
    const counts = await readLeadCounts(viewer, ws, { ...ALL_LEADS, source: "Import", stage: "won" })
    expect(counts).toEqual({ project: 1200, anyStage: 600, stages: { new: 600, engaged: 0, offered: 0, won: 0, lost: 0 } })
    expect(await readLeadTags(viewer, ws)).toEqual([{ tag: "vip", leads: 120 }])
    expect((await readProjectLead(viewer, ws, first.items[10].id))?.email).toBe(first.items[10].email)

    // "Delete all matching": viewers can't; the owner deletes every match on the server, nothing else.
    await expect(deleteMatchingLeads(viewer, ws, { ...ALL_LEADS, stage: "new", source: "Import" })).rejects.toThrow()
    expect(await deleteMatchingLeads(owner, ws, { ...ALL_LEADS, stage: "new", source: "Import" })).toBe(600)
    expect((await readProjectLeadsPage(viewer, ws, ALL_LEADS)).total).toBe(600)
  } finally {
    await admin.from("workspaces").delete().eq("id", ws)
    for (const id of userIds) await admin.auth.admin.deleteUser(id)
  }
}, 120_000)
