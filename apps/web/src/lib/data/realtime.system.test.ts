// Local Supabase system test for realtime. Skipped by default (and in CI):
// run it against a running local Supabase with:
//
//   RUN_SYSTEM_TESTS=1 NEXT_PUBLIC_SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… \
//     pnpm --filter @rr/web test
//
// It exercises subscribeToTable (the same channel setup the hooks use) and
// asserts an activity_events insert is delivered in under 2 seconds.

import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createClient } from "@supabase/supabase-js"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@rr/db"
import { subscribeToTable } from "./realtime"

const RUN = process.env.RUN_SYSTEM_TESTS === "1"
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""
const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""

const WS = "aaaaaaaa-1111-4111-8111-111111111111"

describe.skipIf(!RUN || !url || !key)("realtime (local Supabase system test)", () => {
  let client!: SupabaseClient<Database>

  beforeAll(async () => {
    client = createClient<Database>(url, key, { auth: { persistSession: false } })
    await client.from("workspaces").upsert({ id: WS, name: "Realtime probe", slug: "realtime-probe" })
  })

  afterAll(async () => {
    await client.from("activity_events").delete().eq("workspace_id", WS)
    await client.from("workspaces").delete().eq("id", WS)
  })

  it("delivers an activity_events insert in under 2 s", async () => {
    let subscribed!: () => void
    const ready = new Promise<void>((res) => {
      subscribed = res
    })

    const seen: { at: number; text: string | null }[] = []
    const unsubscribe = subscribeToTable(
      client,
      "activity_events",
      (event, row) => {
        if (event === "INSERT" && row.workspace_id === WS) seen.push({ at: Date.now(), text: row.text })
      },
      (status) => {
        if (status === "SUBSCRIBED") subscribed()
      },
    )

    // Wait for the channel to actually reach SUBSCRIBED before inserting.
    await Promise.race([
      ready,
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("channel never subscribed")), 5000)),
    ])

    // Local Supabase's realtime WAL listener can miss the first event right after
    // a fresh subscription, so retry the insert a few times and measure the
    // latency of the one that lands.
    let latency = -1
    for (let attempt = 0; attempt < 5 && latency < 0; attempt++) {
      const text = `realtime probe ${attempt}`
      const startedAt = Date.now()
      const { error } = await client
        .from("activity_events")
        .insert({ workspace_id: WS, actor: "test", kind: "message", text })
      expect(error).toBeNull()

      const deadline = Date.now() + 2500
      while (Date.now() < deadline && latency < 0) {
        const hit = seen.find((e) => e.text === text && e.at >= startedAt)
        if (hit) latency = hit.at - startedAt
        else await new Promise((r) => setTimeout(r, 50))
      }
    }
    unsubscribe()

    expect(latency).toBeGreaterThanOrEqual(0)
    expect(latency).toBeLessThan(2000)
  }, 30000)

  it("delivers one insert to two subscriptions on the same table", async () => {
    // The board and the drawer both watch `tasks` on one page (#13); the same
    // shape here: two live channels on one table, one insert to both.
    const ready: (() => void)[] = []
    const onStatus = (status: string): void => {
      if (status === "SUBSCRIBED") ready.shift()?.()
    }
    const subscribed = (): Promise<void> =>
      new Promise<void>((resolve, reject) => {
        ready.push(resolve)
        setTimeout(() => reject(new Error("channel never subscribed")), 5000)
      })

    const first: string[] = []
    const second: string[] = []
    const offFirst = subscribeToTable(
      client,
      "activity_events",
      (event, row) => {
        if (event === "INSERT" && row.workspace_id === WS) first.push(row.text ?? "")
      },
      onStatus,
    )
    const offSecond = subscribeToTable(
      client,
      "activity_events",
      (event, row) => {
        if (event === "INSERT" && row.workspace_id === WS) second.push(row.text ?? "")
      },
      onStatus,
    )

    try {
      await Promise.all([subscribed(), subscribed()])

      // Same retry as above: a fresh socket can drop the first WAL event.
      const deadline = Date.now() + 15000
      while (Date.now() < deadline) {
        const text = `two-channel probe ${Date.now()}`
        const { error } = await client
          .from("activity_events")
          .insert({ workspace_id: WS, actor: "test", kind: "message", text })
        expect(error).toBeNull()

        const until = Date.now() + 2500
        while (Date.now() < until && !second.includes(text)) await new Promise((r) => setTimeout(r, 50))
        if (second.includes(text)) break
      }
    } finally {
      offFirst()
      offSecond()
    }

    // Both hooks received the same insert, each on its own channel.
    expect(first.find((text) => second.includes(text))).toBeDefined()
  }, 30000)
})
