"use client"

import { runDemo } from "@/lib/mock/demo-runner"

// The Behaviour tab's connection to POST /api/website-agent/behaviour.
// Writes run one at a time, each with the newest revision; the screen shows
// every change at once (optimistic) and re-applies the ones still waiting on
// top of each answer, so a slow reply never flashes an older value.

import * as React from "react"
import { DEFAULT_BEHAVIOUR } from "@/lib/website-agent/behaviour/types"
import { demoWebsite } from "@/lib/mock/demo-website"
import { planRuleDelete, planRuleSave, planRuleToggle, planSettings, rulesOf } from "@/lib/website-agent/behaviour/plan"
import { getClient, IS_MOCK } from "@/lib/data/client"
import { refreshWebsiteAgent } from "@/lib/data/website-agents"
import type { RuleInput } from "@/lib/website-agent/behaviour/plan"
import type { BehaviourState, BehaviourWrite } from "@/lib/website-agent/behaviour/service"
import type { Behaviour } from "@/lib/website-agent/behaviour/types"

export type { BehaviourState }
export type Scope = { workspaceId: string; agentId: string }
export type SaveStatus = "idle" | "saving" | "saved" | "error"

type Body = Record<string, unknown>
type Answer = { ok: true; data: BehaviourWrite } | { ok: false; error: string; message: string; state?: BehaviourState }

export async function behaviourRequest(scope: Scope, body: Body, report?: (label: string) => void): Promise<Answer> {
  if (IS_MOCK) {
    if (body.action !== "get") await runDemo(["Validating Coco instructions…", "Saving draft…"], report)
    const state = demoWebsite(scope)
    const live = state.history.get(state.live)!
    const base = state.draft ?? live
    try {
      const edit = body.action === "settings" ? planSettings(base, body.settings as Partial<Behaviour>)
        : body.action === "rule_save" ? planRuleSave(base, body.rule as RuleInput)
        : body.action === "rule_toggle" ? planRuleToggle(base, String(body.name), !!body.on)
        : body.action === "rule_delete" ? planRuleDelete(base, String(body.name)) : null
      if (edit) {
        state.draft = edit.snapshot
        state.revision++
      }
      const current = state.draft ?? live
      return { ok: true, data: {
        behaviour: current.behaviour ?? DEFAULT_BEHAVIOUR, can_write: true, revision: String(state.revision),
        rules: rulesOf(current, live), has_draft: !!state.draft, changed: !!edit, name: edit?.name,
      } }
    } catch {
      return { ok: false, error: "invalid_rule", message: "Check the rule and try again." }
    }
  }
  try {
    const { data } = (await getClient()?.auth.getSession()) ?? { data: null }
    const token = data?.session?.access_token
    if (!token) return { ok: false, error: "not_signed_in", message: "Sign in again to continue." }
    const response = await fetch("/api/website-agent/behaviour", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ workspace_id: scope.workspaceId, agent_id: scope.agentId, ...body }),
    })
    const json = await response.json().catch(() => ({}))
    return response.ok ? { ok: true, data: json } : { ok: false, error: json.error ?? "behaviour_failed", message: json.message ?? "The change could not be saved. Try again.", state: json.state }
  } catch {
    return { ok: false, error: "network", message: "The change could not be saved. Check your connection and try again." }
  }
}

type Pending = { apply: (state: BehaviourState) => BehaviourState }

export function useBehaviour(scope?: Scope) {
  const [progress, report] = React.useState("")
  const [server, setServer] = React.useState<BehaviourState | null>(null)
  const [pending, setPending] = React.useState<Pending[]>([])
  const [loadError, setLoadError] = React.useState("")
  const [status, setStatus] = React.useState<SaveStatus>("idle")
  const [error, setError] = React.useState("")
  const latest = React.useRef<BehaviourState | null>(null)
  const queue = React.useRef(Promise.resolve())
  const refresh = React.useRef<ReturnType<typeof setTimeout>>(undefined)
  const { workspaceId = "", agentId = "" } = scope ?? {}

  const loaded = React.useCallback((answer: Answer) => {
    setLoadError(answer.ok ? "" : answer.message)
    if (answer.ok) {
      latest.current = answer.data
      setServer(answer.data)
    }
  }, [])
  const load = React.useCallback(() => behaviourRequest({ workspaceId, agentId }, { action: "get" }).then(loaded), [workspaceId, agentId, loaded])

  React.useEffect(() => {
    if (!workspaceId || !agentId) return
    let current = true
    void behaviourRequest({ workspaceId, agentId }, { action: "get" }).then((answer) => { if (current) loaded(answer) })
    return () => { current = false }
  }, [workspaceId, agentId, loaded])
  React.useEffect(() => () => clearTimeout(refresh.current), [])

  /** Queue one write. Resolves with the answer (null when it failed). */
  const run = React.useCallback((body: Body, apply: Pending["apply"]): Promise<BehaviourWrite | null> => {
    const op: Pending = { apply }
    setPending((list) => [...list, op])
    setStatus("saving")
    setError("")
    const done = queue.current.then(async () => {
      const revision = latest.current?.revision
      const answer = revision ? await behaviourRequest({ workspaceId, agentId }, { ...body, revision }, report) : null
      report("")
      setPending((list) => list.filter((entry) => entry !== op))
      if (answer?.ok) {
        latest.current = answer.data
        setServer(answer.data)
        setStatus("saved")
        // The header's publish bar counts the draft's changes.
        if (answer.data.changed) {
          clearTimeout(refresh.current)
          refresh.current = setTimeout(() => void refreshWebsiteAgent(), 400)
        }
        return answer.data
      }
      if (answer?.state) {
        latest.current = answer.state
        setServer(answer.state)
      }
      setStatus("error")
      setError(answer?.message ?? "The change could not be saved. Try again.")
      return null
    })
    queue.current = done.then(() => undefined)
    return done
  }, [workspaceId, agentId])

  const state = React.useMemo(() => server && pending.reduce((current, op) => op.apply(current), server), [server, pending])

  const saveSettings = React.useCallback((patch: Partial<Behaviour>) => run({ action: "settings", settings: patch },
    (current) => ({ ...current, behaviour: { ...current.behaviour, ...patch } })), [run])

  const saveRule = React.useCallback((rule: RuleInput) => run({ action: "rule_save", rule },
    (current) => rule.name ? { ...current, rules: current.rules.map((entry) => entry.name === rule.name ? { ...entry, title: rule.title ?? entry.title } : entry) } : current), [run])

  const toggleRule = React.useCallback((name: string, on: boolean) => run({ action: "rule_toggle", name, on },
    (current) => ({ ...current, rules: current.rules.map((entry) => entry.name === name ? { ...entry, on } : entry) })), [run])

  const deleteRule = React.useCallback((name: string) => run({ action: "rule_delete", name },
    (current) => ({ ...current, rules: current.rules.filter((entry) => entry.name !== name) })), [run])

  const savedBehaviour = React.useCallback(() => latest.current?.behaviour, [])
  return { progress, savedBehaviour, state, loadError, reload: load, status, error, saveSettings, saveRule, toggleRule, deleteRule }
}

export type BehaviourApi = ReturnType<typeof useBehaviour>
