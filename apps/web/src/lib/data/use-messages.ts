"use client"

import * as React from "react"
import { IS_MOCK } from "./client"
import { useLiveRows } from "./realtime"
import type { Row } from "@rr/db"
import type { Message } from "./types"

function mapMessage(row: Row<"messages">): Message {
  return {
    id: row.id,
    sender: row.sender,
    kind: row.kind,
    body: row.body ?? "",
    createdAt: row.created_at,
  }
}

/**
 * Messages, live via realtime. `chatId` filters to one chat when given.
 * Returns [] in mock mode (the mock chat lives in the store, not here).
 */
export function useMessages(chatId?: string): Message[] {
  const { rows } = useLiveRows("messages")
  const messages = React.useMemo(
    () =>
      rows
        .filter((r) => !chatId || r.chat_id === chatId)
        .map(mapMessage)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [rows, chatId],
  )
  return IS_MOCK ? [] : messages
}
