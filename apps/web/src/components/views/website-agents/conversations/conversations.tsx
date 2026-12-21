"use client"

import * as React from "react"
import { getClient } from "@/lib/data/client"
import { readMyRole } from "@/lib/data/project-role"
import { canEditContent } from "@/lib/project-settings"
import { readWebsiteInboxPage, readWebsiteThread, type WebsiteInboxCursor } from "@/lib/data/website-inbox"
import { useInfiniteList } from "@/lib/use-infinite-list"
import type { WidgetConversation, WidgetMessage } from "@/lib/data/widget"
import { lastMessageByConversation, type ConversationTab } from "./logic"

const EMPTY_MESSAGES: WidgetMessage[] = []

type InboxRow = { id: string; conversation: WidgetConversation; preview?: WidgetMessage }

/**
 * The chats, page after page as the list scrolls (shared infinite list). With
 * a widgetId: that site's chats (the assistant's Inbox). With `project`: every
 * chat of the project, narrowed by the optional site and assistant (null: chats
 * whose assistant was deleted). Page one is re-read every 10 s and on focus
 * (not while searching); `refresh` does it now, keeping the pages past it.
 */
export function useInboxList(
  workspaceId: string | undefined, widgetId: string | undefined, tab: ConversationTab, query: string,
  project?: { agentId?: string | null },
) {
  const agentId = project?.agentId
  const scoped = Boolean(project) || Boolean(widgetId)
  const enabled = Boolean(workspaceId && scoped && getClient())
  // Search reads several batches: wait for a pause in typing.
  const [search, setSearch] = React.useState(query)
  React.useEffect(() => {
    const timer = window.setTimeout(() => setSearch(query), query ? 250 : 0)
    return () => window.clearTimeout(timer)
  }, [query])
  const list = useInfiniteList<InboxRow, WebsiteInboxCursor>({
    key: JSON.stringify([workspaceId, widgetId, agentId, scoped, tab, search]),
    enabled,
    errorMessage: "The chats could not be loaded.",
    fetchPage: async (after, signal) => {
      const client = getClient()
      if (!client || !workspaceId) throw new Error("The chats could not be loaded.")
      const page = await readWebsiteInboxPage(client, { workspaceId, widgetId, agentId }, tab, { after, search, signal }).catch(() => {
        throw new Error("The chats could not be loaded.")
      })
      const previews = lastMessageByConversation(page.previews)
      return { items: page.conversations.map((c) => ({ id: c.id, conversation: c, preview: previews.get(c.id) })), next: page.next }
    },
  })
  const { refresh } = list
  React.useEffect(() => {
    if (!enabled || search) return
    const poll = () => { if (!document.hidden) refresh() }
    const interval = window.setInterval(poll, 10_000)
    window.addEventListener("focus", poll)
    document.addEventListener("visibilitychange", poll)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener("focus", poll)
      document.removeEventListener("visibilitychange", poll)
    }
  }, [enabled, search, refresh])
  const conversations = React.useMemo(() => list.items.map((row) => row.conversation), [list.items])
  const previews = React.useMemo(() => list.items.flatMap((row) => row.preview ? [row.preview] : []), [list.items])
  return { conversations, previews, loading: list.loading, error: list.error, refresh, reload: list.reload, control: list.control, enabled }
}

/** The messages of one chat, reloaded when the chat moves. Without a widgetId any chat of the project. */
export function useThreadMessages(workspaceId: string | undefined, widgetId: string | undefined, conversation: WidgetConversation | undefined, mock?: WidgetMessage[]) {
  const id = conversation?.id
  const [result, setResult] = React.useState<{ id: string; messages?: WidgetMessage[]; error?: string }>()
  const [revision, reload] = React.useReducer((value: number) => value + 1, 0)
  const stamp = conversation && `${conversation.lastMessageAt}|${conversation.status}`
  React.useEffect(() => {
    const client = getClient()
    if (!client || !id || !workspaceId) return
    let cancelled = false
    void readWebsiteThread(client, { workspaceId, widgetId }, id).then(
      (messages) => { if (!cancelled) setResult({ id, messages }) },
      () => { if (!cancelled) setResult((previous) => ({ id, messages: previous?.id === id ? previous.messages : undefined, error: "This chat could not be loaded." })) },
    )
    return () => { cancelled = true }
  }, [workspaceId, widgetId, id, stamp, revision])
  if (mock) return { messages: id ? mock.filter((m) => m.conversationId === id) : EMPTY_MESSAGES, loading: false, error: undefined, reload }
  const mine = result?.id === id ? result : undefined
  return { messages: mine?.messages ?? EMPTY_MESSAGES, loading: Boolean(id) && !mine, error: mine?.error, reload }
}

export function useCanOperate(workspaceId: string | undefined) {
  const [state, setState] = React.useState<{ workspaceId: string; ok: boolean }>()
  React.useEffect(() => {
    const client = getClient()
    if (!client || !workspaceId) return
    let cancelled = false
    void readMyRole(client, workspaceId).then(
      (role) => { if (!cancelled) setState({ workspaceId, ok: canEditContent(role) }) },
      () => { if (!cancelled) setState({ workspaceId, ok: false }) },
    )
    return () => { cancelled = true }
  }, [workspaceId])
  return state && state.workspaceId === workspaceId ? state.ok : undefined
}
