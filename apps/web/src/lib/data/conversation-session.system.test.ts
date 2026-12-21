// Session info and "Needs a person" against the disposable local stack
// (20261213300000_conversation_session_needs_person.sql). Run with
// NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and
// SUPABASE_SERVICE_ROLE_KEY (apps/web/.env.local). With SESSION_SYSTEM_URL set
// to a local app started with VERCEL=1 (as on Vercel, which sets the geo
// headers itself) it also starts a chat through POST /api/widget with
// simulated geo headers. Everything it creates is deleted at the end.
import { randomUUID } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import type { Database, Json } from "@rr/db"
import { expect, it } from "vitest"
import { readWebsiteInboxPage, readWebsiteInboxSummary } from "./website-inbox"

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const service = process.env.SUPABASE_SERVICE_ROLE_KEY
const api = process.env.SESSION_SYSTEM_URL

function local(target: string) {
  return ["localhost", "127.0.0.1"].includes(new URL(target).hostname)
}

it.skipIf(!url || !anon || !service)("stores the session once and keeps auto-reply on after a handoff", async () => {
  if (!url || !anon || !service || !local(url) || (api && !local(api))) throw new Error("A disposable local stack is required.")
  const auth = { persistSession: false, autoRefreshToken: false }
  const admin = createClient<Database>(url, service, { auth })
  const tag = randomUUID().slice(0, 8)
  const ws = randomUUID()
  const agent = randomUUID()
  const site = randomUUID()
  const origin = "https://session-qa.example"
  let userId: string | undefined

  try {
    expect((await admin.from("workspaces").insert({ id: ws, name: "Session QA", slug: `session-qa-${tag}` })).error).toBeNull()
    expect((await admin.from("website_agents").insert({ id: agent, workspace_id: ws, name: "Book helper" })).error).toBeNull()
    expect((await admin.from("chat_widgets").insert({ id: site, workspace_id: ws, agent_id: agent, allowed_origins: [origin] })).error).toBeNull()
    const email = `owner-session-${tag}@example.com`
    const password = randomUUID()
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true })
    userId = created.data.user!.id
    expect((await admin.from("members").insert({ workspace_id: ws, user_id: userId, role: "owner" })).error).toBeNull()
    const owner = createClient<Database>(url, anon, { auth })
    expect((await owner.auth.signInWithPassword({ email, password })).error).toBeNull()
    const scope = { workspaceId: ws }

    // The session is stored once, with the first message; members read it back through the inbox.
    const session = { referrer: "https://www.google.com/search", utmSource: "google", browser: "Chrome", os: "macOS", device: "Desktop", language: "en-US" }
    const start = async (visitor: string, body: string, info?: Json) => {
      const id = randomUUID()
      expect((await admin.rpc("start_widget_conversation", {
        p_conversation_id: id, p_widget_id: site, p_workspace_id: ws, p_visitor_id: visitor, p_body: body, p_page_url: "/book",
        ...(info && { p_session_info: info }),
      })).error).toBeNull()
      return id
    }
    const chat = await start("v-1", "Can I talk to a person?", session)
    const old = await start("v-2", "Hello")
    const page = await readWebsiteInboxPage(owner, scope, "all")
    expect(page.conversations.find((c) => c.id === chat)?.session).toEqual(session)
    expect(page.conversations.find((c) => c.id === old)?.session).toBeUndefined()
    // At most 4 KB of JSON object.
    const tooBig = await admin.rpc("start_widget_conversation", {
      p_conversation_id: randomUUID(), p_widget_id: site, p_workspace_id: ws, p_visitor_id: "v-3", p_body: "x",
      p_session_info: { referrer: "x".repeat(5000) },
    })
    expect(tooBig.error?.code).toBe("23514")

    // The assistant hands off: the reply answers the message, the chat is flagged and stays open (auto-reply on).
    const turn = async (conversation: string, visitor: string, message: string, handoff: boolean) => {
      const claimed = await admin.rpc("claim_website_visitor_turn", {
        p_workspace_id: ws, p_widget_id: site, p_agent_id: agent, p_conversation_id: conversation, p_message_id: message, p_visitor_id: visitor,
      })
      expect(claimed.error).toBeNull()
      expect(claimed.data).toHaveLength(1)
      const finished = await admin.rpc("finish_widget_agent_reply", {
        p_widget_id: site, p_workspace_id: ws, p_agent_id: agent, p_visitor_id: visitor, p_conversation_id: conversation,
        p_message_id: message, p_body: handoff ? "I've passed this to the team." : "Here it is.", p_sources: [], p_cited_ids: [],
        p_confidence: 0.9, p_checks: [], p_handoff: handoff, p_note: null, p_acknowledgment: null,
      })
      expect(finished.error).toBeNull()
      expect(finished.data).toHaveLength(1)
    }
    await turn(chat, "v-1", chat, true)
    const flagged = (await admin.from("widget_conversations").select("status, needs_person_at, taken_over_by").eq("id", chat).single()).data
    expect(flagged).toMatchObject({ status: "open", taken_over_by: null })
    expect(flagged?.needs_person_at).not.toBeNull()
    expect((await admin.from("widget_messages").select("status").eq("id", chat).single()).data?.status).toBe("answered")
    expect(ids(await readWebsiteInboxPage(owner, scope, "needsHuman"))).toEqual([chat])
    expect(ids(await readWebsiteInboxPage(owner, scope, "answered"))).toEqual([old])
    expect(await readWebsiteInboxSummary(owner, scope)).toMatchObject({ needsHuman: 1, answered: 1, open: 2 })
    const mapped = (await readWebsiteInboxPage(owner, scope, "all")).conversations.find((c) => c.id === chat)
    expect(mapped).toMatchObject({ status: "open", needsPerson: true })

    // The visitor's next message waits for the assistant (not held) and gets an answer; the flag stays.
    const next = randomUUID()
    const appended = await admin.rpc("append_widget_visitor_message", {
      p_workspace_id: ws, p_widget_id: site, p_conversation_id: chat, p_visitor_id: "v-1", p_message_id: next, p_body: "Also, how much is it?",
    }).single()
    expect(appended.data).toMatchObject({ status: "pending", conversation_status: "open" })
    await turn(chat, "v-1", next, false)
    expect((await admin.from("widget_messages").select("status").eq("id", next).single()).data?.status).toBe("answered")
    expect((await admin.from("widget_conversations").select("needs_person_at").eq("id", chat).single()).data?.needs_person_at).not.toBeNull()

    // Only a person turns auto-reply off; replying takes the chat over and clears the flag.
    const operate = (conversation: string, action: string, body?: string) => admin.rpc("operate_website_conversation", {
      p_actor_id: userId!, p_workspace_id: ws, p_agent_id: agent, p_widget_id: site, p_conversation_id: conversation, p_action: action,
      ...(body && { p_body: body, p_request_id: randomUUID() }),
    })
    expect((await operate(chat, "reply", "Hi, Sonny here.")).data).toBe("ok")
    expect((await admin.from("widget_conversations").select("status, needs_person_at, taken_over_by").eq("id", chat).single()).data)
      .toEqual({ status: "needs_human", needs_person_at: null, taken_over_by: userId })
    // Taken over still lists under Needs a person (auto-reply off), not as answered.
    expect(ids(await readWebsiteInboxPage(owner, scope, "needsHuman"))).toEqual([chat])

    // Mark done and turning auto-reply off clear the flag too; turning it back on keeps nothing flagged.
    for (const action of ["close", "hold"]) {
      const other = await start(`v-${action}`, "Talk to a person")
      await turn(other, `v-${action}`, other, true)
      expect((await operate(other, action)).data).toBe("ok")
      expect((await admin.from("widget_conversations").select("needs_person_at").eq("id", other).single()).data?.needs_person_at).toBeNull()
    }

    if (api) {
      // A real chat start through the widget API, with simulated Vercel geo headers.
      const call = async (body: object, headers: Record<string, string> = {}) => {
        const response = await fetch(new URL(`/api/widget?key=${site}`, api), {
          method: "POST",
          headers: { "Content-Type": "application/json", origin, ...headers },
          body: JSON.stringify(body),
        })
        return { status: response.status, body: await response.json() }
      }
      const config = await call({ action: "config" })
      expect(config.status).toBe(200)
      const sent = await call({
        action: "send", visitorToken: config.body.visitorToken, text: "Where can I buy the book?", page: "/book?utm_source=x",
        visit: { referrer: "https://l.facebook.com/l.php?u=private", utmSource: "facebook", utmMedium: "paid", utmCampaign: "launch", language: "vi-VN", timeZone: "Asia/Ho_Chi_Minh" },
      }, {
        "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
        "x-vercel-ip-country": "VN", "x-vercel-ip-country-region": "SG", "x-vercel-ip-city": "Ho%20Chi%20Minh%20City", "x-vercel-ip-timezone": "Asia/Ho_Chi_Minh",
      })
      expect(sent.status).toBe(201)
      const stored = (await admin.from("widget_conversations").select("page_url, session_info").eq("id", sent.body.conversation).single()).data
      expect(stored).toEqual({
        page_url: "/book",
        session_info: {
          referrer: "https://l.facebook.com/l.php", utmSource: "facebook", utmMedium: "paid", utmCampaign: "launch",
          country: "VN", region: "SG", city: "Ho Chi Minh City", geoTimeZone: "Asia/Ho_Chi_Minh",
          browser: "Safari", os: "iOS", device: "Mobile", language: "vi-VN", timeZone: "Asia/Ho_Chi_Minh",
        },
      })
    }
  } finally {
    await admin.from("workspaces").delete().eq("id", ws)
    if (userId) await admin.auth.admin.deleteUser(userId)
  }
}, 60_000)

function ids(page: { conversations: { id: string }[] }) {
  return page.conversations.map((c) => c.id).sort()
}
