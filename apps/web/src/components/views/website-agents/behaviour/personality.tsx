"use client"

import { LoadingState } from "../../../ui/loading-state"
import * as React from "react"
import { renameWebsiteAgent, type WebsiteAgentData } from "@/lib/data/website-agents"
import { BEHAVIOUR_LIMITS, type ReplyLanguageSetting } from "@/lib/website-agent/behaviour/types"
import { BriefcaseBusiness, ChevronDown, GraduationCap, HeartHandshake, Laugh, Smile, Sun, Trash2 } from "lucide-react"
import { exampleChars, exampleLimit, initialVoice, presetFor, presets, switches, traits, type Example, type Personality } from "@/lib/website-agent/behaviour/personality"
import type { PersonalityEditor } from "./use-personality"
import styles from "./personality.module.css"
import { inputClass, useAutosaveText } from "./fields"
import { AGENT_NAME_MAX, agentNameError, normalizeAgentName } from "@/lib/website-agent/agent-name"

/** The assistant's own name, the one visitors see. It saves at once (the header's pencil edits it too). */
export function AssistantNameField({ data, readOnly = false }: { data: WebsiteAgentData; readOnly?: boolean }) {
  const live = data.live!
  const [error, setError] = React.useState("")
  const name = useAutosaveText(data.agent.name, (next) => {
    const problem = agentNameError(next)
    if (problem) return setError(problem)
    const value = normalizeAgentName(next)
    setError("")
    if (value !== data.agent.name) renameWebsiteAgent(live.scope, value).catch((e: unknown) => setError(e instanceof Error ? e.message : "The name could not be saved."))
  })
  return (
    <div className="flex min-w-0 flex-col gap-1.5 text-[13px]">
      <label htmlFor="assistant-name" className="font-medium">Assistant name</label>
      <input id="assistant-name" className={`${inputClass} h-11`} value={name.text} maxLength={AGENT_NAME_MAX} disabled={readOnly}
        onChange={(e) => name.change(e.target.value)} onBlur={name.blur} />
      {error ? <span role="alert" className="text-[12px] text-destructive">{error}</span>
        : <span className="text-[12px] text-muted-foreground">Visitors see this name. It saves when you leave the field.</span>}
    </div>
  )
}

const colors = { Friendly: "#157467", Professional: "#425b85", Witty: "#ad5b19", Empathetic: "#b83c61", Expert: "#7154a5", Warm: "#ba6507" }
const icons = { Friendly: Smile, Professional: BriefcaseBusiness, Witty: Laugh, Empathetic: HeartHandshake, Expert: GraduationCap, Warm: Sun }
const fields = [["visitor", "Visitor says"], ["preferred", "Preferred response"], ["avoid", "Avoid (optional)"]] as const
const summary = "flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 font-semibold [&::-webkit-details-marker]:hidden"
const chevron = <ChevronDown aria-hidden size={16} className="text-muted-foreground group-open:rotate-180" />

export function PersonalityTab({ editor }: { editor: PersonalityEditor }) {
  const { behaviour, edit, state, status, error, saving, invalid } = editor
  if (!state || !behaviour) return editor.loadError
    ? <p role="alert">{editor.loadError} <button onClick={() => void editor.reload()} className="text-primary">Try again</button></p>
    : <LoadingState label="Loading personality" size="compact" />

  const voice = behaviour.personality ?? initialVoice(behaviour.tone)
  const examples = behaviour.examples ?? []
  const tune = (patch: Partial<Personality>) => {
    const next = { ...voice, ...patch }
    edit({ personality: { ...next, preset: presetFor(next) } })
  }
  const changeExample = (index: number, patch: Partial<Example>) =>
    edit({ examples: examples.map((entry, i) => i === index ? { ...entry, ...patch } : entry) })
  const message = !state.can_write ? "View only" : error ? "Not saved" : invalid ? "Incomplete example" : saving ? "Saving…" : status === "saved" ? "Saved to draft" : "Draft only"

  return (
    <div className="@container text-[13px]">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[17px] font-semibold tracking-tight">Voice preset</h2>
        <span role="status" className="text-[12px] text-muted-foreground">{message}</span>
      </div>
      <p className="mt-1 mb-4 text-[12.5px] text-muted-foreground">{state.can_write ? "Autosaves to draft. Publish to update visitor replies." : "Your role can view this personality but cannot edit it."}</p>
      {error && <p role="alert" className="mb-3 rounded-lg bg-danger-soft p-3 text-destructive">
        {error.includes("changed the draft") ? "The draft changed elsewhere. Your edits are still here. Retry to apply them to the latest draft." : error}
        <button type="button" onClick={editor.retry} className="ml-2 font-semibold underline">Retry</button>
      </p>}
      <fieldset disabled={!state.can_write} className="min-w-0">
        <div role="group" aria-label="Tone" className="grid grid-cols-3 gap-2 @min-[580px]:grid-cols-6">
          {(Object.keys(icons) as (keyof typeof icons)[]).map(name => {
            const Icon = icons[name]
            return <button key={name} type="button" aria-pressed={voice.preset === name} onClick={() => tune(presets[name])}
              className="flex min-h-16 flex-col items-center justify-center gap-1.5 rounded-xl border bg-card text-[12px] font-medium enabled:hover:border-primary aria-pressed:border-primary aria-pressed:bg-primary-soft aria-pressed:text-primary aria-pressed:ring-1 aria-pressed:ring-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
              <Icon size={20} color={voice.preset === name ? "currentColor" : colors[name]} aria-hidden />{name}
            </button>
          })}
        </div>
        <details open className="group mt-4 border-t">
          <summary className={summary}>
            <span className="flex items-center gap-2"><span>Fine-tune the voice</span>
              {voice.preset === "Custom" && <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[11px] text-primary">Custom</span>}
            </span>
            {chevron}
          </summary>
          <div className="grid gap-x-8 gap-y-5 pt-1 pb-5 @min-[465px]:grid-cols-2">
            {traits.map(([key, label, low, high]) => (
              <div key={key} className="min-w-0">
                <div className="flex items-center justify-between font-medium">
                  <label htmlFor={"voice-" + key}>{label}</label>
                  <span className="min-w-9 rounded-md bg-primary-soft px-1.5 py-0.5 text-center text-[12px] font-semibold text-primary tabular-nums">{voice[key]}</span>
                </div>
                <input id={"voice-" + key} aria-describedby={key + "-anchors"} type="range" min={0} max={100} step={1} value={voice[key]}
                  className={styles.range} style={{ "--level": voice[key] + "%" } as React.CSSProperties}
                  onPointerDown={editor.startDrag}
                  onChange={e => tune({ [key]: e.currentTarget.valueAsNumber })} />
                <div id={key + "-anchors"} className="flex justify-between text-[11.5px] text-muted-foreground"><span>{low}</span><span>{high}</span></div>
              </div>
            ))}
          </div>
        </details>
        <label className="flex min-h-16 items-center justify-between gap-2 border-t font-medium">Reply language
          <select className={inputClass + " max-w-[60%]"} value={behaviour.language} onChange={e => edit({ language: e.target.value as ReplyLanguageSetting })}>
            <option value="match">Match the visitor</option><option value="en">Always English</option><option value="vi">Always Vietnamese</option>
          </select>
        </label>
        <details className="group border-t">
          <summary className={summary}>Advanced settings {chevron}</summary>
          <div className="flex flex-col gap-3 pb-4">
            {switches.map(([key, label]) => <label key={key} className="flex min-h-10 items-center justify-between">{label}
              <input className="size-5 accent-primary" type="checkbox" checked={voice[key]} onChange={e => edit({ personality: { ...voice, [key]: e.target.checked } })} />
            </label>)}
            <label className="flex items-center justify-between">Response length
              <select className={inputClass + " max-w-[55%]"} value={voice.length} onChange={e => edit({ personality: { ...voice, length: e.target.value as Personality["length"] } })}>
                <option>Brief</option><option>Balanced</option><option>Detailed</option>
              </select>
            </label>
            <label className="grid gap-1.5">Custom instructions
              <textarea rows={3} className={inputClass} maxLength={BEHAVIOUR_LIMITS.toneNote} placeholder="Say “we” when talking about the team."
                value={behaviour.tone_note} onChange={e => edit({ tone_note: e.target.value })} />
            </label>
          </div>
        </details>
        <details className="group border-t">
          <summary className={summary}>Conversation examples ({examples.length}) {chevron}</summary>
          <p className="text-[12px] text-muted-foreground">Examples guide phrasing only. Add facts and FAQs in Knowledge.</p>
          {examples.map((entry, i) => <fieldset key={i} className="mt-3 grid min-w-0 gap-2 rounded-xl bg-muted p-3">
            <div className="flex items-center justify-between font-medium">Example {i + 1}
              <button type="button" aria-label={"Remove example " + (i + 1)} className="grid size-10 place-items-center text-muted-foreground hover:text-destructive"
                onClick={() => edit({ examples: examples.filter((_, index) => index !== i) })}><Trash2 size={16} /></button>
            </div>
            {fields.map(([key, label]) => <label key={key} className="grid gap-1">{label}
              <textarea className={inputClass} rows={2} required={key !== "avoid"} maxLength={exampleChars} value={entry[key]}
                onChange={e => changeExample(i, { [key]: e.target.value })} />
            </label>)}
          </fieldset>)}
          {invalid && <p role="alert" className="mt-2 text-[12px] text-destructive">Enter a visitor message and preferred response for each example to save.</p>}
          <button type="button" disabled={examples.length >= exampleLimit || invalid} className="min-h-11 font-medium text-primary disabled:text-muted-foreground"
            onClick={() => edit({ examples: [...examples, { visitor: "", preferred: "", avoid: "" }] })}>+ Add example ({examples.length}/{exampleLimit})</button>
        </details>
      </fieldset>
    </div>
  )
}
