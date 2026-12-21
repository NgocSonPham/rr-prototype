"use client"

import { chatSteps, runDemo } from "@/lib/mock/demo-runner"

import { LoadingState } from "../ui/loading-state"
import { useCallback, useEffect, useRef, useState } from "react"
import { HomeChat } from "./home"
import { buildSmartDemoReply } from "@/lib/mock/demo-assistant"
import { getClient, IS_MOCK } from "@/lib/data/client"

type Turn = { id: string; prompt: string; answer: string }
type Message = Pick<Turn, "id" | "prompt">

const SUGGESTIONS = [
  "Plan my week around our biggest priority",
  "Turn our quarterly goals into a checklist",
  "Outline next week's launch tasks",
]

// Entry remounts on account or company change. Never reuse a draft under a new session.
export function CompanyChat({ orgId, uid }: { orgId: string; uid: string }) {
  const [thinking, setThinking] = useState("")
  const [turns, setTurns] = useState<Turn[]>([])
  const [state, setState] = useState<"loading" | "unavailable" | "ready" | "sending">("loading")
  const [pending, setPending] = useState<Message | null>(null)
  const [error, setError] = useState<string | null>(null)
  const active = useRef<AbortController | null>(null)

  const request = useCallback(async (message?: Message) => {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    const { signal } = controller
    try {
      if (IS_MOCK) {
        if (message) {
          await runDemo(chatSteps, setThinking, signal)
          setTurns(prev => [...prev, { ...message, answer: buildSmartDemoReply(message.prompt) }])
          setPending(null)
        }
        setState("ready")
        return
      }
      const session = (await getClient()?.auth.getSession())?.data.session
      if (signal.aborted) return
      if (!session || session.user.id !== uid) {
        setError("Sign in again to use this chat.")
        setState("unavailable")
        return
      }

      const res = await fetch("/api/company-chat", {
        method: message ? "POST" : "GET",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          "X-Company": orgId,
          "Content-Type": "application/json",
        },
        body: message ? JSON.stringify(message) : undefined,
        cache: "no-store",
        signal,
      })
      if (res.status === 429) {
        setError("Please wait a minute before trying again.")
        setState("ready")
        return
      }
      if (!res.ok) throw Error()
      const data: { turn?: Turn; turns?: Turn[] } = await res.json()
      if (signal.aborted) return
      if (message) {
        const turn = data.turn
        if (!turn || turn.id !== message.id) throw Error()
        setTurns((prev) => [...prev, turn])
      } else {
        if (!Array.isArray(data.turns)) throw Error()
        setTurns(data.turns)
      }
      setPending(null)
      setState("ready")
    } catch {
      if (signal.aborted) return
      setError(message ? "Couldn’t get a reply. Retry your message below." : "Couldn’t load your private chat.")
      setState(message ? "ready" : "unavailable")
    } finally {
      if (active.current === controller) active.current = null
    }
  }, [orgId, uid])

  useEffect(() => {
    // Skip an initial load if the route is already unmounted (including Strict Mode remounts).
    let live = true
    queueMicrotask(() => {
      if (live) void request()
    })
    return () => {
      live = false
      active.current?.abort()
      active.current = null
    }
  }, [request])

  function retry(message?: Message) {
    if (active.current) return
    setError(null)
    setState(message ? "sending" : "loading")
    setPending(message ?? null)
    void request(message)
  }

  function submit(prompt: string) {
    if (state !== "ready" || active.current) return false
    if (prompt.length > 4000) {
      setError("Keep messages to 4,000 characters or fewer.")
      return false
    }
    retry({ id: pending?.prompt === prompt ? pending.id : crypto.randomUUID(), prompt })
    return true
  }

  return (
    <HomeChat
      suggestions={SUGGESTIONS}
      busy={state === "sending"}
      disabled={state === "loading" || state === "unavailable"}
      error={error}
      onSubmit={submit}
    >
      <div className="mt-6 space-y-4 text-center text-sm text-muted-foreground">
        {state === "loading" ? (
          <LoadingState label="Loading chat history" size="compact" />
        ) : state === "unavailable" ? (
          <button className="underline" onClick={() => retry()}>Retry</button>
        ) : (
          <>
            <p className="text-xs">Private to you in this company. The assistant can suggest actions but cannot carry them out.</p>
            <ul className="space-y-5 text-left">
              {[...(pending ? [pending] : []), ...turns.slice().reverse()].map((item) => (
                <li key={item.id} className="space-y-2 whitespace-pre-wrap [overflow-wrap:anywhere]">
                  <p className="ml-auto w-fit max-w-[85%] rounded-2xl bg-muted px-4 py-2.5 text-foreground">{item.prompt}</p>
                  {"answer" in item ? (
                    <p className="max-w-[95%] leading-relaxed text-foreground">{String(item.answer)}</p>
                  ) : state === "sending" ? (
                    <span role="status">{thinking || "Thinking…"}</span>
                  ) : (
                    <button className="underline" onClick={() => retry(item)}>Retry</button>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </HomeChat>
  )
}
