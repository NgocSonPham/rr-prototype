"use client"

import * as React from "react"
import type { Behaviour } from "@/lib/website-agent/behaviour/types"
import { examplesSchema } from "@/lib/website-agent/behaviour/personality"
import type { PracticeTransport } from "../practice-transport"
import { changes } from "./personality-changes"
import { useBehaviour, type Scope } from "./api"

const DEBOUNCE_MS = 1000

// The website screen is keyed by workspace, agent and site. Keep edits here,
// above its tabs, so changing tabs or stacking the preview never drops a save.
export function usePersonality(scope?: Scope) {
  const api = useBehaviour(scope)
  const { saveSettings, savedBehaviour } = api
  const [edits, setEdits] = React.useState<Partial<Behaviour>>({})
  const staged = React.useRef<Partial<Behaviour>>({})
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined)
  const draftTransport = React.useRef<PracticeTransport | null>(null)
  const attachDraftTransport = React.useCallback((transport: PracticeTransport) => {
    draftTransport.current = transport
  }, [])
  const due = React.useRef(0)
  const dragging = React.useRef(false)
  const writing = React.useRef(false)
  const failed = React.useRef(false)
  const [showError, setShowError] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  React.useEffect(() => {
    if (api.status !== "saving") return
    const delay = setTimeout(() => setSaving(true), 250)
    return () => { clearTimeout(delay); setSaving(false) }
  }, [api.status])

  const flush = React.useCallback(async function save() {
    clearTimeout(timer.current)
    if (writing.current || failed.current) return
    function defer() {
      if (dragging.current || !Object.keys(staged.current).length) return true
      const remaining = due.current - Date.now()
      if (remaining <= 0) return false
      timer.current = setTimeout(save, remaining)
      return true
    }
    if (defer()) return
    // The QA finish RPC rejects a revision that changes mid-turn. New sends
    // are already paused. Let the current turn finish, then save the latest edit.
    writing.current = true
    await draftTransport.current?.whenIdle()
    // The deadline can move while waiting for a stream or earlier write.
    if (defer()) {
      writing.current = false
      return
    }
    const patch = changes(savedBehaviour(), staged.current)
    // An unfinished example must never enter the prompt or block other edits.
    if (patch.examples && !examplesSchema.safeParse(patch.examples).success) delete patch.examples
    if (!Object.keys(patch).length) {
      writing.current = false
      return
    }
    const result = await saveSettings(patch)
    writing.current = false
    if (!result) {
      failed.current = !!Object.keys(changes(savedBehaviour(), staged.current)).length
      setShowError(failed.current)
      return
    }
    // Only acknowledge fields that have not been edited during this request.
    const next = { ...staged.current }
    for (const key of Object.keys(patch) as (keyof Behaviour)[]) {
      if (next[key] === patch[key]) delete next[key]
    }
    staged.current = changes(result.behaviour, next, true)
    setEdits(staged.current)
    void save()
  }, [saveSettings, savedBehaviour])

  function edit(patch: Partial<Behaviour>) {
    const base = savedBehaviour()
    const current = base && { ...base, ...staged.current }
    if (!Object.keys(changes(current, patch, true)).length) return
    const next = { ...staged.current, ...patch }
    // While writing, retain even a revert to the original server value.
    staged.current = writing.current ? next : changes(base, next, true)
    setEdits(staged.current)
    if (!Object.keys(changes(current, patch)).length) return
    due.current = Date.now() + DEBOUNCE_MS
    if (!writing.current && !Object.keys(changes(base, staged.current)).length) {
      clearTimeout(timer.current)
      failed.current = false
      setShowError(false)
      return
    }
    void flush()
  }

  React.useEffect(() => {
    const release = () => {
      if (!dragging.current) return
      dragging.current = false
      void flush()
    }
    window.addEventListener("pointerup", release, true)
    window.addEventListener("pointercancel", release, true)
    window.addEventListener("blur", release)
    return () => {
      window.removeEventListener("pointerup", release, true)
      window.removeEventListener("pointercancel", release, true)
      window.removeEventListener("blur", release)
      dragging.current = false
      due.current = 0
      void flush()
    }
  }, [flush])
  const dirty = api.status === "saving" || Object.keys(changes(api.state?.behaviour, edits)).length > 0
  React.useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault() }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])

  return {
    ...api, edit, dirty, saving, attachDraftTransport, error: showError ? api.error : "",
    startDrag: () => { dragging.current = true },
    retry: () => { failed.current = false; due.current = 0; void flush() },
    invalid: !!edits.examples && !examplesSchema.safeParse(edits.examples).success,
    behaviour: api.state && { ...api.state.behaviour, ...edits },
  }
}

export type PersonalityEditor = ReturnType<typeof usePersonality>
