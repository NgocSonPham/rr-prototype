// Local Supabase system test for the chat writes: a sent message, its reply,
// a reaction and a soft delete must land in `messages` and read back the way a
// reload does. Skipped by default (and in CI): run it against a running local
// Supabase with
//
//   RUN_SYSTEM_TESTS=1 NEXT_PUBLIC_SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… \
//     pnpm --filter @rr/web test
//
// It writes the same columns `sendChatMessage`, `saveChatReactions` and
// `setChatMessageDeleted` write, and maps the rows back through mapChatMessage.
// (Realtime delivery itself is covered by realtime.system.test.ts.)

import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createClient } from "@supabase/supabase-js"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@rr/db"
import { mapChatMessage } from "./chats"

const RUN = process.env.RUN_SYSTEM_TESTS === "1"
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""
const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""

const WS = "aaaaaaaa-1111-4111-8111-11111111111c"
const CHAT = "77777777-7777-4777-8777-7777777777c1"

describe.skipIf(!RUN || !url || !key)("chats (local Supabase system test)", () => {
  let client!: SupabaseClient<Database>

  beforeAll(async () => {
    client = createClient<Database>(url, key, { auth: { persistSession: false } })
    await client.from("workspaces").delete().eq("id", WS)
    await client.from("workspaces").upsert({ id: WS, name: "Chats probe", slug: "chats-probe" })
    const { error } = await client.from("chats").insert({ id: CHAT, workspace_id: WS, title: "Chats probe" })
    expect(error).toBeNull()
    const agent = await client.from("agents").insert({
      workspace_id: WS,
      id: "inky",
      name: "Inky",
      role: "Content & Web Creator",
    })
    expect(agent.error).toBeNull()
  })

  afterAll(async () => {
    await client.from("workspaces").delete().eq("id", WS)
  })

  it("persists a send, its reply, a reaction and a delete across a reload", async () => {
    // A message as sendChatMessage writes it.
    const { data: sent, error: sendError } = await client
      .from("messages")
      .insert({ workspace_id: WS, chat_id: CHAT, sender: "you", kind: "message", body: "Plan the book launch" })
      .select("*")
      .single()
    expect(sendError).toBeNull()
    if (!sent) throw new Error("message insert returned no row")

    // A reply to it, as a second send with reply_to carries it.
    const { data: reply, error: replyError } = await client
      .from("messages")
      .insert({
        workspace_id: WS,
        chat_id: CHAT,
        sender: "you",
        kind: "message",
        body: "Two thousand sign-ups",
        reply_to: sent.id,
      })
      .select("*")
      .single()
    expect(replyError).toBeNull()
    if (!reply) throw new Error("reply insert returned no row")
    expect(mapChatMessage(reply).replyTo).toBe(sent.id)

    // A reaction and a soft delete, as the message actions write them.
    expect((await client.from("messages").update({ reactions: { "👍": 1 } }).eq("id", sent.id)).error).toBeNull()
    expect((await client.from("messages").update({ deleted_at: new Date().toISOString() }).eq("id", sent.id)).error).toBeNull()

    // A reload: read the chat back and map it the way the view does.
    const { data: reloaded, error: reloadError } = await client
      .from("messages")
      .select("*")
      .eq("chat_id", CHAT)
      .order("created_at", { ascending: true })
    expect(reloadError).toBeNull()
    const [first, second] = (reloaded ?? []).map(mapChatMessage)
    expect(first.body).toBe("Plan the book launch")
    expect(first.reactions).toEqual(["👍"])
    expect(first.deleted).toBe(true)
    expect(second.body).toBe("Two thousand sign-ups")
    expect(second.replyTo).toBe(sent.id)
  }, 30000)

  it("adds an agent once across tabs and queues one chat_reply job", async () => {
    type EnsureChatAgent = (
      fn: "ensure_chat_agent",
      args: { p_chat_id: string; p_agent_id: string; p_message_id: string | null },
    ) => Promise<{
      data: { status?: string; agent_id?: string; joined?: boolean; message?: string } | null
      error: { message: string } | null
    }>
    const rpc = client.rpc.bind(client) as unknown as EnsureChatAgent

    // Both tabs press "Add agent" for Inky at the same time.
    const first = await rpc("ensure_chat_agent", { p_chat_id: CHAT, p_agent_id: "inky", p_message_id: null })
    const second = await rpc("ensure_chat_agent", { p_chat_id: CHAT, p_agent_id: "inky", p_message_id: null })
    expect(first.error).toBeNull()
    expect(second.error).toBeNull()
    expect(first.data?.status).toBe("queued")
    expect(first.data?.joined).toBe(true)
    expect(second.data?.status).toBe("already_queued")

    // A mention on a sent message is its own request, not a duplicate of the add.
    const { data: sent, error: sendError } = await client
      .from("messages")
      .insert({ workspace_id: WS, chat_id: CHAT, sender: "you", kind: "message", body: "@Inky draft it" })
      .select("id")
      .single()
    expect(sendError).toBeNull()
    const mention = await rpc("ensure_chat_agent", { p_chat_id: CHAT, p_agent_id: "inky", p_message_id: sent?.id ?? null })
    expect(mention.error).toBeNull()
    expect(mention.data?.status).toBe("queued")

    // Reload: the participant exists once, one joined line, two queued requests.
    const participants = await client.from("chat_participants").select("agent_id").eq("chat_id", CHAT)
    expect(participants.data?.map((row) => row.agent_id)).toEqual(["inky"])
    const joined = await client.from("messages").select("kind").eq("chat_id", CHAT).eq("kind", "joined")
    expect(joined.data).toHaveLength(1)
    // `chat_reply_requests` is added by the #8 migration; the generated @rr/db
    // types are refreshed separately, so the ledger read is typed narrowly here.
    const table = client.from.bind(client) as unknown as (name: string) => {
      select: (columns: string) => {
        eq: (column: string, value: string) => Promise<{ data: Record<string, unknown>[] | null; error: { message: string } | null }>
      }
    }
    const requests = await table("chat_reply_requests").select("message_id").eq("chat_id", CHAT)
    expect(requests.data).toHaveLength(2)
  }, 30000)
})
