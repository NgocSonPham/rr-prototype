"use client"

import * as React from "react"
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"
import type { Rule } from "@/lib/website-agent/behaviour/rules"
import { BEHAVIOUR_LIMITS } from "@/lib/website-agent/behaviour/types"
import { Btn, Pill } from "../ui"
import type { BehaviourApi } from "./api"
import { Heading } from "./fields"
import { RuleEditor } from "./rule-editor"

type Deleted = { rule: Rule; at: number }

/** The rules list: plain cards with an on/off switch, edit, delete with undo, and add. */
export function RulesTab({ api, rules, readOnly }: { api: BehaviourApi; rules: Rule[]; readOnly: boolean }) {
  const [editing, setEditing] = React.useState<Rule | "new" | null>(null)
  const [deleted, setDeleted] = React.useState<Deleted | null>(null)
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined)
  React.useEffect(() => () => clearTimeout(timer.current), [])
  const full = rules.length >= BEHAVIOUR_LIMITS.rules

  const remove = (rule: Rule) => {
    const at = rules.findIndex((entry) => entry.name === rule.name)
    setEditing(null)
    setDeleted({ rule, at })
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setDeleted(null), 10_000)
    void api.deleteRule(rule.name)
  }
  const undo = () => {
    if (!deleted) return
    clearTimeout(timer.current)
    setDeleted(null)
    void api.saveRule({ name: deleted.rule.name, markdown: deleted.rule.markdown, on: deleted.rule.on, at: deleted.at })
  }

  return (
    <div className="flex flex-col gap-4">
      <Heading title="Rules" description="Write each rule like a note to a new team member: one job per rule. Switch a rule off instead of deleting it."
        actions={!readOnly && <Btn className="h-11 px-4" disabled={full} onClick={() => setEditing("new")}><PlusIcon aria-hidden className="size-4" />Add rule</Btn>} />
      {full && !readOnly && <p className="m-0 text-[12.5px] text-muted-foreground">An assistant can have up to {BEHAVIOUR_LIMITS.rules} rules. Delete or merge one to add another.</p>}

      {rules.length === 0 ? (
        <div className="flex flex-col items-start gap-2 rounded-xl border border-dashed p-5">
          <p className="m-0 text-[14px] font-medium">No rules yet</p>
          <p className="m-0 text-[13px] text-muted-foreground">Rules tell the assistant what to do in a situation, for example: when a visitor asks for 10 or more copies, ask for their email and tell them the team will reply.</p>
          {!readOnly && <Btn className="mt-1 h-11 px-4" onClick={() => setEditing("new")}><PlusIcon aria-hidden className="size-4" />Add your first rule</Btn>}
        </div>
      ) : (
        <ul aria-label="Rules" className="m-0 flex list-none flex-col gap-2.5 p-0">
          {rules.map((rule) => (
            <RuleCard key={rule.name} rule={rule} readOnly={readOnly}
              onToggle={(on) => void api.toggleRule(rule.name, on)} onEdit={() => setEditing(rule)} onDelete={() => remove(rule)} />
          ))}
        </ul>
      )}

      {deleted && (
        <div role="status" className="sticky bottom-0 flex items-center gap-3 rounded-xl bg-foreground px-4 py-2.5 text-[13.5px] text-background shadow-lg">
          <span className="min-w-0 flex-1 truncate">Rule deleted: {deleted.rule.title}</span>
          <button type="button" onClick={undo} className="min-h-9 rounded-md px-3 font-semibold text-[#93B4FF] hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white">Undo</button>
        </div>
      )}

      <RuleEditor key={editing === "new" ? "new" : editing?.name ?? "closed"} open={editing !== null}
        rule={editing === "new" ? null : editing ? rules.find((entry) => entry.name === editing.name) ?? editing : null}
        api={api} readOnly={readOnly} onClose={() => setEditing(null)} onDelete={remove} />
    </div>
  )
}

function RuleCard({ rule, readOnly, onToggle, onEdit, onDelete }: {
  rule: Rule
  readOnly: boolean
  onToggle: (on: boolean) => void
  onEdit: () => void
  onDelete: () => void
}) {
  const id = React.useId()
  return (
    <li className="flex items-start gap-2 rounded-xl border bg-card py-2 pr-1.5 pl-3">
      <span className="grid size-11 shrink-0 place-items-center">
        <Switch checked={rule.on} disabled={readOnly} onCheckedChange={onToggle} aria-labelledby={`${id}-title`} className="data-[size=default]:h-[22px] data-[size=default]:w-10 [&_[data-slot=switch-thumb]]:size-[18px]" />
      </span>
      <button type="button" onClick={onEdit} className="flex min-w-0 flex-1 flex-col gap-1 rounded-md py-2 text-left focus-visible:outline-2 focus-visible:outline-primary">
        <span className={cn("flex min-w-0 flex-wrap items-center gap-2", !rule.on && "opacity-70")}>
          <span id={`${id}-title`} className="min-w-0 text-[14px] leading-snug font-semibold">{rule.title}</span>
          {rule.status === "new" && <Pill tone="warn">New in draft</Pill>}
          {rule.status === "edited" && <Pill tone="warn">Edited in draft</Pill>}
        </span>
        <span className={cn("line-clamp-2 text-[13px] leading-snug text-muted-foreground", !rule.on && "opacity-70")}>
          {rule.on ? "" : "Off · "}{rule.summary || "No instructions yet."}
        </span>
      </button>
      {!readOnly && <>
        <button type="button" onClick={onEdit} aria-label={`Edit rule: ${rule.title}`}
          className="grid size-11 shrink-0 place-items-center rounded-[10px] text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary">
          <PencilIcon aria-hidden className="size-4" />
        </button>
        <button type="button" onClick={onDelete} aria-label={`Delete rule: ${rule.title}`}
          className="grid size-11 shrink-0 place-items-center rounded-[10px] text-muted-foreground hover:bg-danger-soft hover:text-destructive focus-visible:outline-2 focus-visible:outline-primary">
          <Trash2Icon aria-hidden className="size-4" />
        </button>
      </>}
    </li>
  )
}
