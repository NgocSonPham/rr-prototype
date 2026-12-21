"use client"

import { chatSteps, runDemo } from "@/lib/mock/demo-runner"

import { visibleInRehearsal } from "../../lib/data/rehearsal-projects"
import { navigateWorkspaceClient, WORKSPACE_NAVIGATE_EVENT } from "../loading-overlay"
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import type { Company } from "@/lib/entry-path"
import { useSession } from "@/lib/auth"
import { getClient, IS_MOCK } from "@/lib/data/client"
import { currentScreen, demoAssistantRequest } from "@/lib/mock/demo-assistant"
import { Welcome, ProfileDialog } from "./profile"
import "./assistant.css"

export type Profile = { name: string; avatar: number; bio: string; revision: number }
export type PostBrief = {
  campaignId?: string | null
  campaignName?: string
  media?: string | null
  platform?: import("@/lib/content-os/types").ContentPlatform | null
  date?: string | null
  text?: string
}
export type Thread = { postBrief?: PostBrief; id: string; title: string; starred: boolean; project_id: string | null; label: string }
type List = { profile: Profile | null; threads: Thread[]; selected: Thread | null; total: number }
type Scope = { org: Company; project: string | null; home: boolean }
type State = ReturnType<typeof usePersonal>
export const AssistantContext = createContext<State | null>(null)
export const useAssistant = () => useContext(AssistantContext)

/**
 * In-memory snapshot of the last loaded assistant list per (user, org).
 * Prevents the sidebar Chats list and main chat pane from collapsing/flashing
 * a loading spinner when switching between Org and Project chats.
 */
const lastAssistantListByOrg = new Map<string, List>()

function resolveCachedList(cacheKey: string | null, threadId?: string): List | undefined {
  if (!cacheKey) return undefined
  const cached = lastAssistantListByOrg.get(cacheKey)
  if (!cached) return undefined
  if (!threadId) return { ...cached, selected: null }
  const matched =
    cached.selected?.id === threadId
      ? cached.selected
      : (cached.threads.find((t) => t.id === threadId) ?? cached.selected)
  return { ...cached, selected: matched }
}

function usePersonal({ org, project, home }: Scope) {
  const { user, loading: sessionLoading } = useSession()
  const uid = IS_MOCK ? "demo" : user?.id
  const cacheKey = uid ? `${uid}:${org.id}` : null
  const name = (user?.user_metadata?.full_name ||
    user?.user_metadata?.name ||
    user?.email?.split("@")[0] ||
    "there") as string
  function urlThread() {
    if (typeof window === "undefined") return undefined
    const value = new URLSearchParams(location.search).get("thread")
    return value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value : undefined
  }
  const [thread, setThread] = useState(urlThread)
  useEffect(() => {
    if (!IS_MOCK) return
    const syncThread = () => setThread(urlThread())
    window.addEventListener(WORKSPACE_NAVIGATE_EVENT, syncThread)
    window.addEventListener("popstate", syncThread)
    return () => {
      window.removeEventListener(WORKSPACE_NAVIGATE_EVENT, syncThread)
      window.removeEventListener("popstate", syncThread)
    }
  }, [])
  const [data, setData] = useState<List | undefined>(() => resolveCachedList(cacheKey, thread))
  const resolvedData = data ?? resolveCachedList(cacheKey, thread)
  const [loadedThread, setLoadedThread] = useState<string>()
  const [q, search] = useState("")
  const [limit, more] = useState(3)
  const [tick, refresh] = useState(0)
  const [error, setError] = useState("")
  const [editing, edit] = useState(false)
  const [draftTick, mark] = useState(0)
  const seq = useRef(0)
  const threadProjectRef = useRef<Map<string, string | null>>(new Map())
  const prefix = "rr-assistant:" + uid + ":" + org.id + ":"
  const draftKey = (id?: string, scope = project) => prefix + (scope ?? "org") + ":" + (id ?? "start")

  useEffect(() => {
    if (!sessionLoading && !uid) {
      lastAssistantListByOrg.clear()
    }
  }, [sessionLoading, uid])

  const [thinking, setThinking] = useState("")
  const request = useCallback(
    async <T,>(action: object, signal?: AbortSignal): Promise<T> => {
      const act = action as { op?: string; thread?: string }
      const isThreadScoped =
        act.op === "conversation" || act.op === "open" || act.op === "edit" || act.op === "send"
      let effectiveProject = project
      if (isThreadScoped && typeof act.thread === "string") {
        if (threadProjectRef.current.has(act.thread)) {
          effectiveProject = threadProjectRef.current.get(act.thread) ?? null
        } else {
          const cachedList = cacheKey ? lastAssistantListByOrg.get(cacheKey) : undefined
          const cachedMatch =
            cachedList?.selected?.id === act.thread
              ? cachedList.selected
              : cachedList?.threads.find((t) => t.id === act.thread)
          if (cachedMatch) {
            effectiveProject = cachedMatch.project_id ?? null
          }
        }
      }
      if (IS_MOCK) {
        if (act.op === "send" || (act.op === "conversation" && "kind" in action && action.kind === "send")) {
          const screen = "prompt" in action && typeof action.prompt === "string" && currentScreen(action.prompt)
          if (!("postIds" in action)) await runDemo(screen ? [`Reading ${screen}…`, "Drafting recommendation…"] : chatSteps, setThinking, signal)
        }
        return demoAssistantRequest<T>({ org: org.id, project: effectiveProject }, action as Record<string, unknown>)
      }
      const session = (await getClient()?.auth.getSession())?.data.session
      if (!session || session.user.id !== uid) throw Error("Sign in again.")
      const r = await fetch("/api/assistant", {
        signal,
        method: "POST",
        headers: { Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" },
        body: JSON.stringify({ org: org.id, project: effectiveProject, action }),
      })
      if (r.status === 403 || r.status === 401) {
        seq.current += 1
        if (cacheKey) lastAssistantListByOrg.delete(cacheKey)
        setData(undefined)
        setLoadedThread(undefined)
        setError("Access changed. Please reopen your company.")
      }
      const body = await r.json()
      if (!r.ok) throw Error(body.error || "Please try again.")
      return body as T
    },
    [uid, org.id, project, cacheKey],
  )

  const reload = useCallback(() => refresh((v) => v + 1), [])
  useEffect(() => {
    if (!uid) return
    let live = true
    const load = async () => {
      const current = ++seq.current
      try {
        const next = await request<List>({ op: "list", q, limit, thread })
        if (!live || current !== seq.current) return
        if (!Array.isArray(next.threads)) throw Error("Unable to load your assistant.")
        const threads = next.threads.filter((t) => visibleInRehearsal(t.project_id))
        for (const item of threads) {
          threadProjectRef.current.set(item.id, item.project_id ?? null)
        }
        if (next.selected) {
          threadProjectRef.current.set(next.selected.id, next.selected.project_id ?? null)
        }
        const filtered: List = {
          ...next,
          threads,
          total: next.total - (next.threads.length - threads.length),
        }
        if (cacheKey) lastAssistantListByOrg.set(cacheKey, filtered)
        setData(filtered)
        setLoadedThread(thread)
        setError("")
      } catch (e) {
        if (live && current === seq.current) {
          if (cacheKey) lastAssistantListByOrg.delete(cacheKey)
          setData(undefined)
          setLoadedThread(undefined)
          setError((e as Error).message)
        }
      }
    }
    const timer = setTimeout(load, q ? 160 : 0)
    const interval = setInterval(() => {
      if (!document.hidden) void load()
    }, 30000)
    window.addEventListener("focus", load)
    return () => {
      live = false
      clearInterval(interval)
      clearTimeout(timer)
      window.removeEventListener("focus", load)
    }
  }, [limit, q, thread, tick, uid, request, cacheKey])

  function open(id?: string, scope?: string | null, force = false) {
    // Chats are user-scoped: switching threads NEVER jumps the workspace/project UI.
    // Any project context belonging to the thread stays inside the chat itself.
    const currentProject = project ? org.projects.find((p) => p.id === project) : null
    if (id && scope !== undefined) {
      threadProjectRef.current.set(id, scope)
    }
    const nextSelected =
      id && resolvedData
        ? (resolvedData.selected?.id === id
            ? resolvedData.selected
            : (resolvedData.threads.find((t) => t.id === id) ?? resolvedData.selected))
        : null
    if (nextSelected) {
      threadProjectRef.current.set(nextSelected.id, nextSelected.project_id ?? null)
    }
    if (resolvedData && cacheKey) {
      lastAssistantListByOrg.set(cacheKey, { ...resolvedData, selected: nextSelected })
    }
    const path = "/" + org.slug + (currentProject ? "/" + currentProject.slug : "") + (id ? "?thread=" + id : "")
    if (force || !home) {
      navigateWorkspaceClient(path)
      return
    }
    history.replaceState(history.state, "", path)
    setData((old) => (old ? { ...old, selected: nextSelected } : old))
    setThread(id)
    search("")
    more(3)
    reload()
  }
  async function save(profile: Profile) {
    const updated = await request<Profile>({ op: "profile", ...profile })
    setData((old) => (old ? { ...old, profile: updated } : old))
    edit(false)
    reload()
  }
  const getToken = async (): Promise<string> => {
    if (IS_MOCK) return "demo-token"
    const session = (await getClient()?.auth.getSession())?.data.session
    if (!session || session.user.id !== uid) throw new Error("Not signed in")
    return session.access_token
  }
  return {
    getToken,
    org,
    project,
    home,
    name,
    thread,
    data: resolvedData,
    loadedThread,
    q,
    search,
    limit,
    more,
    reload,
    error,
    editing,
    edit,
    thinking,
    request,
    save,
    open,
    draftKey,
    draftTick,
    mark,
  }
}

export function PersonalProvider({ children, ...scope }: Scope & { children: ReactNode }) {
  const state = usePersonal(scope)
  const { data, editing, home, error } = state
  return (
    <AssistantContext.Provider value={state}>
      {!data && error ? (
        <div className="grid h-dvh place-content-center" role="alert">
          <p>{error}</p>
          <button onClick={state.reload}>Retry</button>
          <a href="/app">Companies</a>
        </div>
      ) : home && data && !data.profile ? (
        <Welcome />
      ) : (
        children
      )}
      {editing && data?.profile && <ProfileDialog profile={data.profile} />}
    </AssistantContext.Provider>
  )
}
