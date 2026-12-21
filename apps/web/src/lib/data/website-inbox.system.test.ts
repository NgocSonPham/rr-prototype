// Local Supabase system test for "Mark done" on a chat the assistant could not
// fully answer. Skipped by default (and in CI): run it against a running local
// Supabase with
//
//   RUN_SYSTEM_TESTS=1 NEXT_PUBLIC_SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… \
//     pnpm --filter @rr/web exec vitest run src/lib/data/website-inbox.system.test.ts
//
// It closes and reopens a chat the way the inbox does (a status update, so the
// widget_conversations_clear_unanswered trigger runs) and reads it back through
// the inbox summary, the filters and Home's weekly numbers.

import { randomUUID } from "node:crypto"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@rr/db"
import { weekNumbers } from "../../components/views/website-agents/home/logic"
import { readWebsiteInboxPage, readWebsiteInboxSummary } from "./website-inbox"

const RUN = process.env.RUN_SYSTEM_TESTS === "1"
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""
const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""

const workspaceId = randomUUID()
const widgetId = randomUUID()
const scope = { workspaceId, widgetId }

describe.skipIf(!RUN || !url || !key)("website inbox: Done keeps the unanswered record (local Supabase)", () => {
  let client!: SupabaseClient<Database>

  beforeAll(async () => {
    client = createClient<Database>(url, key, { auth: { persistSession: false } })
    expect((await client.from("workspaces").insert({ id: workspaceId, name: "Done probe", slug: `done-probe-${workspaceId}` })).error).toBeNull()
    expect((await client.from("chat_widgets").insert({ id: widgetId, workspace_id: workspaceId })).error).toBeNull()
  })

  // Only the rows this test created: the workspace cascades to its widget and chats.
  afterAll(async () => {
    await client.from("workspaces").delete().eq("id", workspaceId)
  })

  const ids = async (tab: Parameters<typeof readWebsiteInboxPage>[2]) =>
    (await readWebsiteInboxPage(client, scope, tab)).conversations.map((c) => c.id)

  it("keeps the count, clears only the waiting flag, and never turns the chat into answered", async () => {
    const at = new Date().toISOString()
    const answered = randomUUID()
    const missed = randomUUID()
    const insert = await client.from("widget_conversations").insert([
      { id: answered, workspace_id: workspaceId, widget_id: widgetId, visitor_id: "v-answered", unanswered_at: null, unanswered_count: 0 },
      { id: missed, workspace_id: workspaceId, widget_id: widgetId, visitor_id: "v-missed", unanswered_at: at, unanswered_count: 2 },
    ])
    expect(insert.error).toBeNull()
    const setStatus = async (status: "open" | "closed") =>
      expect((await client.from("widget_conversations").update({ status }).eq("id", missed)).error).toBeNull()
    const row = async () => (await client.from("widget_conversations").select("status, unanswered_at, unanswered_count").eq("id", missed).single()).data
    const week = async () => {
      const rows = (await client.from("widget_conversations").select("id, status, created_at, unanswered_count, unanswered_at").eq("widget_id", widgetId)).data ?? []
      return weekNumbers(rows, [], at, "2000-01-01T00:00:00Z")
    }

    expect(await readWebsiteInboxSummary(client, scope)).toMatchObject({ unanswered: 1, answered: 1, closed: 0 })
    expect(await ids("unanswered")).toEqual([missed])

    // Mark done: the waiting flag goes, the record stays.
    await setStatus("closed")
    expect(await row()).toEqual({ status: "closed", unanswered_at: null, unanswered_count: 2 })
    expect(await readWebsiteInboxSummary(client, scope)).toMatchObject({ unanswered: 0, answered: 1, closed: 1 })
    expect(await ids("answered")).toEqual([answered])
    expect(await ids("closed")).toEqual([missed])
    expect(await week()).toMatchObject({ conversations: 2, rated: 2, answered: 1, answeredPercent: 50 })

    // Reopen: back under "Couldn't answer", not "Answered by assistant".
    await setStatus("open")
    expect(await row()).toEqual({ status: "open", unanswered_at: null, unanswered_count: 2 })
    expect(await readWebsiteInboxSummary(client, scope)).toMatchObject({ unanswered: 1, answered: 1, closed: 0 })
    expect(await ids("answered")).toEqual([answered])
    expect(await ids("unanswered")).toEqual([missed])
    expect((await readWebsiteInboxPage(client, scope, "unanswered")).conversations[0]).toMatchObject({ unanswered: true })
    expect(await week()).toMatchObject({ answered: 1, answeredPercent: 50 })
  })
})
