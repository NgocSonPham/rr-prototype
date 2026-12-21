"use client"

import * as React from "react"
import { LockIcon, PlusIcon, XIcon } from "lucide-react"
import { BEHAVIOUR_LIMITS, BUILT_IN_TOPICS, cleanTopics, type Behaviour } from "@/lib/website-agent/behaviour/types"
import type { BehaviourApi } from "./api"
import { Field, Heading, inputClass, OptionCard, useAutosaveText } from "./fields"

/** Topics always handed to a person, what to do when unsure, and the handoff wording. */
export function HandoffTab({ api, behaviour, readOnly }: { api: BehaviourApi; behaviour: Behaviour; readOnly: boolean }) {
  const [adding, setAdding] = React.useState(false)
  const [topic, setTopic] = React.useState("")
  const [note, setNote] = React.useState("")
  const input = React.useRef<HTMLInputElement>(null)
  const message = useAutosaveText(behaviour.handoff_message, (next) => void api.saveSettings({ handoff_message: next.trim() }))
  const full = behaviour.always_ask.length >= BEHAVIOUR_LIMITS.topics

  React.useEffect(() => { if (adding) input.current?.focus() }, [adding])

  const add = () => {
    const next = cleanTopics([...behaviour.always_ask, topic])
    if (!topic.trim()) return setAdding(false)
    if (next.length === behaviour.always_ask.length) {
      setNote(`“${topic.trim()}” is already on the list.`)
      return
    }
    setNote("")
    setTopic("")
    void api.saveSettings({ always_ask: next })
  }
  const remove = (value: string) => void api.saveSettings({ always_ask: behaviour.always_ask.filter((entry) => entry !== value) })

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3">
        <Heading title="Always hand off when a visitor talks about"
          description="The assistant does not answer these. It offers the email form so your team can follow up." />
        <ul aria-label="Hand-off topics" className="m-0 flex list-none flex-wrap items-center gap-2 p-0">
          {BUILT_IN_TOPICS.map((value) => (
            <li key={value} title="Always on, for every assistant"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-muted px-3 text-[13px] font-medium text-foreground">
              <LockIcon aria-hidden className="size-3 text-faint" />{value}<span className="sr-only"> (always on)</span>
            </li>
          ))}
          {behaviour.always_ask.map((value) => (
            <li key={value} className="inline-flex min-h-9 items-center gap-0.5 rounded-full bg-primary-soft pl-3 text-[13px] font-medium text-primary">
              {value}
              {!readOnly && <button type="button" aria-label={`Remove ${value}`} onClick={() => remove(value)}
                className="grid size-9 place-items-center rounded-full hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-primary">
                <XIcon aria-hidden className="size-3.5" />
              </button>}
            </li>
          ))}
          {!readOnly && !full && (adding ? (
            <li className="inline-flex items-center gap-1">
              <input ref={input} value={topic} maxLength={BEHAVIOUR_LIMITS.topic} aria-label="New topic" placeholder="e.g. wholesale"
                onChange={(e) => { setTopic(e.target.value); setNote("") }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") { e.preventDefault(); add() }
                  if (e.key === "Escape") { setTopic(""); setAdding(false) }
                }}
                onBlur={() => { if (!topic.trim()) setAdding(false) }}
                className="h-9 w-44 rounded-full border border-primary bg-card px-3 text-[13px] outline-none" />
              <button type="button" onClick={add} className="h-9 rounded-full px-3 text-[13px] font-medium text-primary hover:bg-primary-soft">Add</button>
            </li>
          ) : (
            <li>
              <button type="button" onClick={() => setAdding(true)}
                className="inline-flex min-h-9 items-center gap-1 rounded-full border border-dashed border-border-strong px-3 text-[13px] font-medium text-primary hover:border-primary focus-visible:outline-2 focus-visible:outline-primary">
                <PlusIcon aria-hidden className="size-3.5" />Add topic
              </button>
            </li>
          ))}
        </ul>
        {note && <p role="status" className="m-0 text-[12.5px] text-muted-foreground">{note}</p>}
        {full && !readOnly && <p className="m-0 text-[12.5px] text-muted-foreground">That is the most topics you can add. Remove one to add another.</p>}
      </section>

      <section className="flex flex-col gap-3">
        <Heading title="When the assistant is not sure" description="If your knowledge does not answer the question." />
        <div role="radiogroup" aria-label="When the assistant is not sure" className="grid grid-cols-1 gap-2 @md:grid-cols-2">
          <OptionCard name="behaviour-unsure" checked={behaviour.when_unsure === "offer_contact"} disabled={readOnly}
            title="Offer the email form" description="Visitors are never left with “I don’t know”. You see the question in the Inbox."
            onSelect={() => void api.saveSettings({ when_unsure: "offer_contact" })} />
          <OptionCard name="behaviour-unsure" checked={behaviour.when_unsure === "clarify_first"} disabled={readOnly}
            title="Ask one question first" description="Good when visitors write short, unclear questions. Then it offers the email form."
            onSelect={() => void api.saveSettings({ when_unsure: "clarify_first" })} />
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <Field label="What the assistant says when handing off (optional)" htmlFor="behaviour-handoff-message"
          hint="It adapts the wording to the visitor’s language.">
          <input id="behaviour-handoff-message" className={inputClass} value={message.text} maxLength={BEHAVIOUR_LIMITS.handoffMessage} disabled={readOnly}
            placeholder="I’ll pass this to our team. Leave your email below and they’ll get back to you."
            onChange={(e) => message.change(e.target.value)} onBlur={message.blur} />
        </Field>
      </section>
    </div>
  )
}
