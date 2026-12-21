"use client"

import * as React from "react"
import { getClient, IS_MOCK } from "./client"
import { mapChat } from "./mappers"
import { CHATS } from "../campaign"
import type { Chat } from "./types"

/** The chat list (shape of `CHATS`). Reads `chats` when live, newest first. */
export function useChats(): Chat[] {
  const client = getClient()
  const [chats, setChats] = React.useState<Chat[]>(CHATS)

  React.useEffect(() => {
    if (!client) return
    let active = true
    void (async () => {
      const { data, error } = await client.from("chats").select("*").order("updated_at", { ascending: false })
      if (active && !error && data) setChats(data.map(mapChat))
    })()
    return () => {
      active = false
    }
  }, [client])

  return IS_MOCK ? CHATS : chats
}
