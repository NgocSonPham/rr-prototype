import { describe, expect, it } from "vitest"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@rr/db"
import { subscribeToTable } from "./realtime"

// Minimal stand-in for the supabase-js channel API: records the channel name,
// the postgres_changes filter and the callback, so the test can play the part
// of the realtime server and push one payload to every live channel.
type Payload = { eventType: string; new: Record<string, unknown>; old: Record<string, unknown> }
type Handler = (payload: Payload) => void

class FakeChannel {
  handlers: { table: string; filter?: string; handler: Handler }[] = []

  constructor(public name: string) {}

  on(_type: string, config: { table: string; filter?: string }, handler: Handler): this {
    this.handlers.push({ table: config.table, filter: config.filter, handler })
    return this
  }

  subscribe(callback?: (status: string) => void): this {
    callback?.("SUBSCRIBED")
    return this
  }
}

class FakeClient {
  channels: FakeChannel[] = []
  removed: FakeChannel[] = []

  channel(name: string): FakeChannel {
    const channel = new FakeChannel(name)
    this.channels.push(channel)
    return channel
  }

  removeChannel(channel: FakeChannel): Promise<"ok"> {
    if (!this.removed.includes(channel)) this.removed.push(channel)
    this.channels = this.channels.filter((c) => c !== channel)
    return Promise.resolve("ok")
  }
}

function clientOf(fake: FakeClient): SupabaseClient<Database> {
  return fake as unknown as SupabaseClient<Database>
}

describe("subscribeToTable", () => {
  it("gives two subscriptions on one table their own channel and delivers an insert to both", () => {
    const fake = new FakeClient()
    const client = clientOf(fake)
    const board: string[] = []
    const drawer: string[] = []

    const offBoard = subscribeToTable(client, "tasks", (event, row) => board.push(`${event}:${row.id}`))
    const offDrawer = subscribeToTable(client, "tasks", (event, row) => drawer.push(`${event}:${row.id}`))

    // Two live channels on `tasks`, each named after the table plus its own suffix.
    expect(fake.channels).toHaveLength(2)
    expect(fake.channels[0].name).toMatch(/^rr:tasks:/)
    expect(fake.channels[1].name).toMatch(/^rr:tasks:/)
    expect(fake.channels[0].name).not.toBe(fake.channels[1].name)

    // Both callbacks get the same server insert.
    const insert: Payload = { eventType: "INSERT", new: { id: "T3" }, old: {} }
    for (const channel of fake.channels) for (const { handler } of channel.handlers) handler(insert)

    expect(board).toEqual(["INSERT:T3"])
    expect(drawer).toEqual(["INSERT:T3"])
    offBoard()
    offDrawer()
  })

  it("passes the table filter and reports the channel status", () => {
    const fake = new FakeClient()
    const statuses: string[] = []

    const unsubscribe = subscribeToTable(
      clientOf(fake),
      "messages",
      () => {},
      (status) => statuses.push(status),
      "task_id=eq.task-1",
    )

    expect(statuses).toEqual(["SUBSCRIBED"])
    expect(fake.channels[0].handlers[0]).toMatchObject({ table: "messages", filter: "task_id=eq.task-1" })
    unsubscribe()
  })

  it("removes each channel from the client on unsubscribe", () => {
    const fake = new FakeClient()
    const client = clientOf(fake)

    const first = subscribeToTable(client, "tasks", () => {})
    const second = subscribeToTable(client, "task_runs", () => {})
    const [firstChannel, secondChannel] = fake.channels

    first()
    expect(fake.removed).toEqual([firstChannel])
    expect(fake.channels).toEqual([secondChannel])

    second()
    expect(fake.removed).toEqual([firstChannel, secondChannel])
    expect(fake.channels).toEqual([])
  })

  it("hands a DELETE payload's old row to the callback", () => {
    const fake = new FakeClient()
    const seen: string[] = []

    const unsubscribe = subscribeToTable(clientOf(fake), "leads", (event, row) => seen.push(`${event}:${row.id}`))
    fake.channels[0].handlers[0].handler({ eventType: "DELETE", new: {}, old: { id: "L1" } })
    unsubscribe()

    expect(seen).toEqual(["DELETE:L1"])
  })
})
