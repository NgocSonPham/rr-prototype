"use client"

import * as React from "react"
import { getClient } from "@/lib/data/client"
import { useProjects } from "@/lib/data/projects"
import { readProjectDirectory, type ProjectDirectory } from "@/lib/data/project-crm"
import { readUnreadCount } from "@/lib/data/website-inbox"

/** The active project's id (undefined while loading). */
export function useActiveProjectId(): string | undefined {
  return useProjects().projects.find((project) => project.active)?.id
}

const EMPTY: ProjectDirectory = { sites: [], assistants: [] }

/** The project's sites and assistants, for filters and labels. */
export function useProjectDirectory(workspaceId: string | undefined): ProjectDirectory & { loading: boolean } {
  const [result, setResult] = React.useState<{ workspaceId: string; directory: ProjectDirectory }>()
  React.useEffect(() => {
    const client = getClient()
    if (!client || !workspaceId) return
    let cancelled = false
    void readProjectDirectory(client, workspaceId).then(
      (directory) => { if (!cancelled) setResult({ workspaceId, directory }) },
      () => { if (!cancelled) setResult({ workspaceId, directory: EMPTY }) },
    )
    return () => { cancelled = true }
  }, [workspaceId])
  const mine = result?.workspaceId === workspaceId ? result?.directory : undefined
  return { ...(mine ?? EMPTY), loading: Boolean(getClient()) && !mine }
}

/** The project's members by user id: their name (or email), and "You" for the signed-in person. */
export function useMemberNames(workspaceId: string | undefined): Map<string, string> {
  const [result, setResult] = React.useState<{ workspaceId: string; names: Map<string, string> }>()
  React.useEffect(() => {
    const client = getClient()
    if (!client || !workspaceId) return
    let cancelled = false
    void (client.rpc("list_project_members" as never) as unknown as Promise<{ data: unknown }>).then(({ data }) => {
      const rows = (Array.isArray(data) ? data : []) as { user_id?: unknown; name?: unknown; email?: unknown; is_you?: unknown }[]
      const names = new Map(rows.flatMap((row) => typeof row.user_id === "string"
        ? [[row.user_id, row.is_you === true ? "You" : String(row.name || row.email || "A team member")] as const] : []))
      if (!cancelled) setResult({ workspaceId, names })
    }, () => undefined)
    return () => { cancelled = true }
  }, [workspaceId])
  return result && result.workspaceId === workspaceId ? result.names : EMPTY_NAMES
}

const EMPTY_NAMES = new Map<string, string>()
const CONVERSATIONS_CHANGED = "rr:conversations-changed"

/** Tell the nav that a chat was read, marked unread or marked as spam. */
export function conversationsChanged() {
  window.dispatchEvent(new Event(CONVERSATIONS_CHANGED))
}

/** Chats nobody has opened since the visitor last wrote, for the nav badge. Polls, and follows changes made here. */
export function useUnreadConversations(): number {
  const workspaceId = useActiveProjectId()
  const [result, setResult] = React.useState<{ workspaceId: string; count: number }>()
  React.useEffect(() => {
    const client = getClient()
    if (!client || !workspaceId) return
    let cancelled = false
    const load = () => {
      if (document.hidden) return
      void readUnreadCount(client, workspaceId).then((count) => { if (!cancelled) setResult({ workspaceId, count }) }, () => undefined)
    }
    load()
    const timer = window.setInterval(load, 30_000)
    window.addEventListener(CONVERSATIONS_CHANGED, load)
    window.addEventListener("focus", load)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      window.removeEventListener(CONVERSATIONS_CHANGED, load)
      window.removeEventListener("focus", load)
    }
  }, [workspaceId])
  return result && result.workspaceId === workspaceId ? result.count : 0
}
