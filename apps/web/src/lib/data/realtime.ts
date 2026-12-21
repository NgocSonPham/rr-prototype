"use client"

// Realtime plumbing shared by the data hooks. `subscribeToTable` opens a
// postgres_changes subscription on one table; `useLiveRows` wraps it with the
// initial fetch so a hook can return rows that update without a reload.

import * as React from "react"
import type { RealtimePostgresChangesPayload, SupabaseClient } from "@supabase/supabase-js"
import type { Database, Row, TableName } from "@rr/db"
import { getClient, IS_MOCK } from "./client"

export type LiveEvent = "INSERT" | "UPDATE" | "DELETE"

/** One channel per subscription, so two hooks can watch the same table. */
let channelSeq = 0

/** A postgres_changes filter, for example `task_id=eq.<uuid>`. */
export type LiveFilter = string

function nextChannelName(table: TableName): string {
  channelSeq += 1
  return `rr:${String(table)}:${channelSeq}:${Math.random().toString(36).slice(2, 8)}`
}

/**
 * Subscribe to INSERT/UPDATE/DELETE on one table. Returns an unsubscribe fn.
 * Callers own the channel lifetime (usually via a React effect).
 *
 * Each call gets its own channel name: supabase-js keys channels by topic, so a
 * second `rr:<table>` would reuse the first (already subscribed) channel and
 * throw `cannot add postgres_changes callbacks ... after subscribe()`. The
 * channel is removed from the client on unsubscribe, not just torn down, so a
 * remounted hook starts clean.
 */
export function subscribeToTable<T extends TableName>(
  client: SupabaseClient<Database>,
  table: T,
  onEvent: (event: LiveEvent, row: Row<T>) => void,
  onStatus?: (status: string) => void,
  filter?: LiveFilter,
): () => void {
  const channel = client
    .channel(nextChannelName(table))
    .on<Row<T>>(
      "postgres_changes",
      { event: "*", schema: "public", table: String(table), ...(filter ? { filter } : {}) },
      (payload: RealtimePostgresChangesPayload<Row<T>>) => {
        if (payload.eventType === "DELETE") onEvent("DELETE", payload.old as Row<T>)
        else onEvent(payload.eventType, payload.new as Row<T>)
      },
    )
    .subscribe((status) => onStatus?.(status))
  return () => {
    void client.removeChannel(channel)
  }
}

function rowId(row: unknown): string {
  const id = (row as { id?: string | number } | null)?.id
  return id === undefined || id === null ? "" : String(id)
}

export type LiveRows<T extends TableName> = {
  rows: Row<T>[]
  loading: boolean
}

/**
 * Fetch all rows of a table once, then keep them live via realtime. Callers
 * sort the rows to taste. Returns `rows: []` while loading; in mock mode it
 * never loads and always returns an empty list (hooks fall back to mock).
 */
export function useLiveRows<T extends TableName>(table: T): LiveRows<T> {
  const client = getClient()
  const [rows, setRows] = React.useState<Row<T>[]>([])
  const [loading, setLoading] = React.useState(!IS_MOCK)

  React.useEffect(() => {
    if (!client) return
    let active = true
    let unsubscribe: (() => void) | undefined

    void (async () => {
      const { data, error } = await client.from(table).select("*")
      if (active && !error && data) setRows(data as unknown as Row<T>[])
      if (active) setLoading(false)
      if (active) {
        unsubscribe = subscribeToTable(client, table, (event, row) => {
          setRows((prev) => {
            // The first fetch may already hold a row whose INSERT arrives just after it.
            if (event === "INSERT") return [row, ...prev.filter((r) => rowId(r) !== rowId(row))]
            if (event === "DELETE") return prev.filter((r) => rowId(r) !== rowId(row))
            return prev.map((r) => (rowId(r) === rowId(row) ? row : r))
          })
        })
      }
    })()

    return () => {
      active = false
      unsubscribe?.()
    }
  }, [client, table])

  return { rows, loading }
}
