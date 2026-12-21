"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import type { WebsiteAgentData } from "@/lib/data/website-agents"
import { rememberWebsiteAgent, waitForWebsiteAgent } from "@/lib/data/website-agents"
import { createWebsiteAgent, readActiveWorkspaceId, WebsiteRequestError } from "@/lib/data/website-create"
import { duplicateAgent, listDuplicateSources, type DuplicateSource } from "@/lib/data/website-draft"
import { getClient, IS_MOCK } from "@/lib/data/client"
import type { ReplyLanguageSetting } from "@/lib/website-agent/behaviour/types"
import { ASSISTANT_LANGUAGES, WEBSITE_TEMPLATES, type TemplateId } from "@/lib/website-agent/templates"
import { AGENT_NAME_MAX, agentNameError, copyName, NAME_TAKEN, normalizeAgentName } from "@/lib/website-agent/agent-name"
import { Btn } from "./ui"
import type { WebsiteRoute } from "./routes"
import { TemplateOptions } from "./template-options"

type Mode = "template" | "duplicate"

const FIELD = "h-10 w-full min-w-0 rounded-[10px] border border-border-strong bg-card px-3 text-[14px] text-foreground outline-none placeholder:text-faint focus:border-primary aria-[invalid=true]:border-destructive disabled:opacity-60"
const NEEDS_SIGN_IN = "Creating an assistant needs the signed-in app."

/**
 * New assistant: pick a template (the same cards as onboarding) or an
 * assistant to copy, give it a name and press Create. Opens the new assistant.
 */
export function CreateScreen({ data, mode, go }: { data: WebsiteAgentData; mode: Mode; go: (r: WebsiteRoute) => void }) {
  const [templateId, setTemplateId] = React.useState<TemplateId>(WEBSITE_TEMPLATES[0]!.id)
  const [language, setLanguage] = React.useState<ReplyLanguageSetting>("match")
  const [sources, setSources] = React.useState<DuplicateSource[] | null>(null)
  const [sourceId, setSourceId] = React.useState("")
  const [name, setName] = React.useState("")
  // One request id per form: a retry after a lost answer returns the same assistant.
  const [requestId, setRequestId] = React.useState(() => crypto.randomUUID())
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState<{ text: string; name?: boolean } | null>(null)
  const workspaceRef = React.useRef<string | null>(null)
  const inFlight = React.useRef(false)
  // The open assistant is the suggested one to copy (read once, when the list loads).
  const currentAgent = React.useRef(data.live?.scope.agentId)
  const agentId = data.live?.scope.agentId
  React.useEffect(() => { currentAgent.current = agentId }, [agentId])
  const touched = React.useRef(false)

  const source = sources?.find((row) => row.agentId === sourceId)

  // The project this form writes into, and the assistants it can copy.
  React.useEffect(() => {
    const client = getClient()
    if (!client) return
    let alive = true
    void (async () => {
      try {
        const ws = await readActiveWorkspaceId(client)
        if (!alive) return
        workspaceRef.current = ws
        if (mode !== "duplicate" || !ws) return
        const rows = await listDuplicateSources(client, ws)
        if (!alive) return
        setSources(rows)
        const first = rows.find((row) => row.agentId === currentAgent.current) ?? rows[0]
        if (first) {
          setSourceId(first.agentId)
          if (!touched.current) setName(copyName(first.agentName))
        }
      } catch (caught) {
        if (alive) setError({ text: caught instanceof Error ? caught.message : "Your assistants could not be loaded." })
      }
    })()
    return () => { alive = false }
  }, [mode])

  const switchMode = (next: Mode) => {
    if (next === mode) return
    setError(null)
    setName("")
    touched.current = false
    setRequestId(crypto.randomUUID())
    go(next === "template" ? "create" : "duplicate")
  }

  const chooseSource = (agentId: string) => {
    setSourceId(agentId)
    setError(null)
    setRequestId(crypto.randomUUID())
    const next = sources?.find((row) => row.agentId === agentId)
    if (next && !touched.current) setName(copyName(next.agentName))
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (inFlight.current) return
    const client = getClient()
    if (IS_MOCK || !client) return setError({ text: NEEDS_SIGN_IN })
    const problem = agentNameError(name)
    if (problem) return setError({ text: problem, name: true })
    if (mode === "duplicate" && !source) return setError({ text: "Choose the assistant to copy." })
    const clean = normalizeAgentName(name)
    inFlight.current = true
    setSaving(true)
    setError(null)
    try {
      // The signed active project decides where this lands: if another tab
      // switched project since the form opened, stop and let the person look again.
      const ws = await readActiveWorkspaceId(client)
      if (!ws) throw new Error("There is no active project.")
      if (workspaceRef.current && workspaceRef.current !== ws) {
        workspaceRef.current = ws
        setRequestId(crypto.randomUUID())
        setError({ text: "You switched project in another tab. Check the form and press Create again." })
        return
      }
      const result = mode === "template"
        ? await createWebsiteAgent(client, { workspaceId: ws, requestId, name: clean, template: templateId, language })
        : await duplicateAgent(client, {
          workspaceId: ws, requestId, name: clean,
          sourceAgentId: source!.agentId, sourceVersionId: source!.versionId, sourceRevision: source!.revision,
        })
      await rememberWebsiteAgent(ws, result.agentId)
      if (!(await waitForWebsiteAgent(ws, result.agentId))) {
        // It exists, but opening it now would show the previous assistant.
        go("agents")
        return
      }
      go("home")
    } catch (caught) {
      const code = caught instanceof WebsiteRequestError ? caught.code : undefined
      if (code === "name_taken") setError({ text: NAME_TAKEN, name: true })
      else if (code === "source_revision_stale") {
        // The assistant changed while the form was open: copy its newest content.
        setError({ text: "That assistant just changed. Press Create again to copy its latest version." })
        setRequestId(crypto.randomUUID())
        const rows = await listDuplicateSources(client, workspaceRef.current ?? "").catch(() => null)
        if (rows) setSources(rows)
      } else setError({ text: caught instanceof Error ? caught.message : "The assistant could not be created. Try again." })
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }

  const loadingSources = mode === "duplicate" && sources === null && !IS_MOCK && !error
  const noSources = mode === "duplicate" && sources?.length === 0

  return (
    <form onSubmit={submit} noValidate className="mx-auto flex w-full max-w-[640px] flex-col gap-5 rounded-xl border bg-card p-5 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="m-0 text-[20px] font-semibold">New assistant</h1>
        <span role="tablist" aria-label="Start from" className="inline-flex rounded-[10px] bg-accent p-[3px]">
          {([["template", "From a template"], ["duplicate", "Copy an assistant"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={mode === id} onClick={() => switchMode(id)}
              className={cn("min-h-9 rounded-[8px] px-3 text-[13px]", mode === id ? "bg-card font-medium text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "text-muted-foreground hover:text-foreground")}>
              {label}
            </button>
          ))}
        </span>
      </div>

      {mode === "template" ? (
        <TemplateOptions value={templateId} onChange={(id) => { setTemplateId(id); setRequestId(crypto.randomUUID()) }} />
      ) : (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="copy-source" className="text-[13.5px] font-medium">Assistant to copy</label>
          <select id="copy-source" value={sourceId} onChange={(event) => chooseSource(event.target.value)}
            disabled={loadingSources || noSources || !sources} className={FIELD}>
            {loadingSources && <option value="">Loading…</option>}
            {noSources && <option value="">You have no assistant to copy yet</option>}
            {sources?.map((row) => <option key={row.agentId} value={row.agentId}>{row.agentName}</option>)}
          </select>
          <p className="m-0 min-h-[40px] text-[13px] text-muted-foreground">
            {source
              ? `The copy gets ${source.agentName}'s knowledge, rules and settings${source.from === "draft" ? ", including changes you haven't published" : ""}. Its website, chats, leads and tests are not copied.`
              : noSources ? "Create one from a template first." : ""}
          </p>
        </div>
      )}

      <div className={cn("grid gap-4", mode === "template" && "sm:grid-cols-[minmax(0,1fr)_200px]")}>
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor="assistant-name" className="text-[13.5px] font-medium">Name</label>
          <input id="assistant-name" value={name} maxLength={AGENT_NAME_MAX} placeholder="Mia" autoComplete="off"
            disabled={mode === "duplicate" && !source}
            onChange={(event) => { setName(event.target.value); touched.current = true; if (error) setError(null) }}
            aria-invalid={!!error?.name} aria-describedby="new-assistant-error" className={FIELD} />
        </div>
        {mode === "template" && (
          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor="assistant-language" className="text-[13.5px] font-medium">Replies in</label>
            <select id="assistant-language" value={language} onChange={(event) => setLanguage(event.target.value as ReplyLanguageSetting)} className={FIELD}>
              {ASSISTANT_LANGUAGES.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
            </select>
          </div>
        )}
      </div>

      <p id="new-assistant-error" role={error ? "alert" : undefined} className="-mt-3 m-0 min-h-5 text-[13px] text-destructive">{error?.text ?? ""}</p>

      <div className="-mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
        <Btn variant="secondary" className="h-10 px-4" onClick={() => go("agents")}>Cancel</Btn>
        <Btn type="submit" className="h-10 px-4" disabled={saving || loadingSources || noSources}>{saving ? "Creating…" : "Create assistant"}</Btn>
      </div>
    </form>
  )
}
