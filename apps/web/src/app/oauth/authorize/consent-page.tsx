"use client"

import { useEffect, useState } from "react"
import { getClient } from "@/lib/data/client"
import styles from "./consent.module.css"

type ConsentDetails = {
  clientName: string
  issuerHost: string
  callbackHost: string
  signedInAs: string
  userId: string
  /** The user's projects they may connect, the active one first. */
  projects: { id: string; name: string; agents: { id: string; name: string }[] }[]
}

type Decision =
  | { action: "inspect" }
  | { action: "allow"; userId: string; projectId: string; agentId: string | null }
  | { action: "deny"; userId: string }

type ConsentResult =
  | ConsentDetails
  | { redirect: string }
  | { error: string; error_description: string }

function authorizationQuery(): string {
  const params = new URLSearchParams(window.location.search)
  const resume = params.get("resume")
  if (resume && /^[a-zA-Z0-9_-]+$/.test(resume) && resume.length <= 11000) {
    return atob(resume.replace(/-/g, "+").replace(/_/g, "/"))
  }
  return params.toString()
}

function signIn(query: string) {
  const resume = btoa(query).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
  const next = "/oauth/authorize?resume=" + resume
  window.location.replace("/sign-in?" + new URLSearchParams({ next }))
}

async function sendDecision(query: string, decision: Decision, signal?: AbortSignal) {
  const client = getClient()
  if (!client) throw new Error("WorkOptional sign-in is unavailable.")
  const { data } = await client.auth.getSession()
  const token = data.session?.access_token
  const response = await fetch("/oauth/authorize/decision", {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify({ query, ...decision }),
  })
  const result: ConsentResult = await response.json()
  if ("redirect" in result) window.location.replace(result.redirect)
  else if ("error" in result) {
    if (result.error === "login_required") signIn(query)
    else throw new Error(result.error_description)
  } else return result
}

export default function ConsentPage() {
  const [details, setDetails] = useState<ConsentDetails | null>(null)
  const [query, setQuery] = useState("")
  const [selected, setSelected] = useState(false)
  const [projectId, setProjectId] = useState("")
  const [agentId, setAgentId] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    const controller = new AbortController()
    async function inspect() {
      try {
        // This static page does not present consent inside an embedding frame.
        if (window.top !== window.self) throw new Error("Open the connection in its own tab.")
        const currentQuery = authorizationQuery()
        const result = await sendDecision(currentQuery, { action: "inspect" }, controller.signal)
        if (!result || controller.signal.aborted) return
        setQuery(currentQuery)
        setDetails(result)
        setProjectId(result.projects[0]?.id ?? "")
        setAgentId(result.projects[0]?.agents[0]?.id ?? "")
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Could not open the connection.")
      }
    }
    void inspect()
    return () => controller.abort()
  }, [])

  async function decide(action: "allow" | "deny") {
    if (!details || busy) return
    setBusy(true)
    setError("")
    try {
      await sendDecision(query, action === "allow"
        ? { action, userId: details.userId, projectId, agentId: selected ? agentId : null }
        : { action, userId: details.userId })
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not complete the connection.")
      setBusy(false)
    }
  }

  function chooseProject(id: string) {
    setProjectId(id)
    setSelected(false)
    setAgentId(details?.projects.find(project => project.id === id)?.agents[0]?.id ?? "")
  }

  async function changeAccount() {
    setBusy(true)
    setError("")
    const result = await getClient()?.auth.signOut({ scope: "local" })
    if (result?.error) {
      setError(result.error.message)
      setBusy(false)
      return
    }
    signIn(query)
  }

  if (!details) {
    return <main className={styles.screen}>
      <div className={styles.card} role={error ? "alert" : "status"}>
        {error || "Opening WorkOptional consent…"}
      </div>
    </main>
  }

  const project = details.projects.find(item => item.id === projectId) ?? details.projects[0]
  const agents = project?.agents ?? []

  return (
    <main className={styles.screen}>
      <div className={styles.badge}>{details.issuerHost}/oauth/authorize · opened by {details.clientName}</div>
      <div className={styles.card}>
        <div className={styles.icons} aria-hidden="true">
          <span>{Array.from(details.clientName)[0]?.toUpperCase()}</span><b>⇄</b><span>W</span>
        </div>
        <div className={styles.identity}>
          <h1>{details.clientName} wants to connect to WorkOptional</h1>
          <p>Signed in as {details.signedInAs} · <button type="button" disabled={busy} onClick={changeAccount}>Not you?</button></p>
        </div>
        <fieldset className={styles.scopes} disabled={busy}>
          <legend>What can it access?</legend>
          {details.projects.length > 1 && <select aria-label="Project" value={project?.id} onChange={event => chooseProject(event.target.value)}>
            {details.projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>}
          <label className={styles.option}>
            <input type="radio" name="scope" checked={!selected} onChange={() => setSelected(false)} />
            <span><b>The whole project {project?.name}</b><small>All current and future website assistants</small></span>
          </label>
          {agents.length > 0 && <>
            <label className={styles.option}>
              <input type="radio" name="scope" checked={selected} onChange={() => setSelected(true)} />
              <span><b>Only one assistant</b><small>{agents.slice(0, 2).map(agent => agent.name).join(", ")}</small></span>
            </label>
            {selected && <select aria-label="Assistant" value={agentId} onChange={event => setAgentId(event.target.value)}>
              {agents.map(agent => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
            </select>}
          </>}
        </fieldset>
        <div className={styles.permissions}>
          <div>
            <b>It can</b>
            <span>✓ List website assistants</span>
            <span>✓ Push drafts to allowed assistants</span>
            <span>✓ Read versions and draft changes</span>
          </div>
          <div>
            <b>It cannot</b>
            <span>✕ Publish or go live</span>
            <span>✕ Read visitor chats</span>
            <span>✕ Change project settings</span>
          </div>
        </div>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <div className={styles.actions}>
          <button type="button" disabled={busy} onClick={() => decide("deny")}>Cancel</button>
          <button type="button" disabled={busy || (selected && !agentId)} onClick={() => decide("allow")}>Allow</button>
        </div>
        <p className={styles.footer}>
          Continue to <strong>{details.callbackHost}</strong>.
        </p>
      </div>
    </main>
  )
}
