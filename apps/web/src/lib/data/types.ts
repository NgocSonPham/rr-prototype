// Shared shapes for the typed data layer. These mirror what the views already
// consume from lib/mock.ts and lib/campaign.ts, so the hooks can return the
// same shapes whether they read from Supabase or fall back to the mock data.

import type { Agent, AgentId } from "../mock"
import type { InboxItem } from "../campaign"

export type { Agent, AgentId, InboxItem }

/** A chat as the Chats list shows it (shape of `CHATS` in lib/campaign.ts). */
export type Chat = {
  id: string
  title: string
  preview: string
  campaign: boolean
  /** The campaign the chat is about (chats started from a campaign page). */
  campaignId?: string | null
  when: string
}

/** One append-only event from the crew lane / activity feed (activity_events). */
export type ActivityEvent = {
  id: string
  actor: string
  kind: string
  recipients: string[]
  text: string
  artifact: { title?: string; type?: string; options?: string[] } | null
  createdAt: string
  /** The task code (T3) the event is about, when known. */
  task?: string
}

/** A chat message (messages table). */
export type Message = {
  id: string
  sender: string
  kind: string
  body: string
  createdAt: string
}
