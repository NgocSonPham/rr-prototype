"use client"

import * as React from "react"
import { ChevronRightIcon, XIcon } from "lucide-react"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { cn } from "@/lib/utils"
import { STEPS_PREFIX, WHEN_PREFIX, type Rule } from "@/lib/website-agent/behaviour/rules"
import { BEHAVIOUR_LIMITS } from "@/lib/website-agent/behaviour/types"
import { Btn } from "../ui"
import type { BehaviourApi } from "./api"

type Draft = { title: string; when: string; steps: string; body: string }
type Save = "idle" | "saving" | "saved" | "error"

const docField = "w-full resize-none rounded-lg border border-transparent bg-transparent px-2 py-1.5 text-[15px] leading-relaxed text-foreground outline-none placeholder:text-faint hover:border-border focus:border-primary focus:bg-card disabled:hover:border-transparent"

/** A textarea that grows with its text, so the editor reads like a page. */
function Grow(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = React.useRef<HTMLTextAreaElement>(null)
  React.useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    element.style.height = "auto"
    element.style.height = `${element.scrollHeight + 2}px`
  }, [props.value])
  return <textarea ref={ref} rows={1} {...props} className={cn(docField, props.className)} />
}

const valid = (draft: Draft, structured: boolean) => !!draft.title.trim() && (structured ? !!draft.when.trim() && !!draft.steps.trim() : !!draft.body.trim())

/**
 * The side editor for one rule. Plain sentences, saved to the draft as you
 * type. The rule file itself is only shown under "Advanced".
 */
export function RuleEditor({ open, rule, api, readOnly, onClose, onDelete }: {
  open: boolean
  /** Null for a new rule. */
  rule: Rule | null
  api: BehaviourApi
  readOnly: boolean
  onClose: () => void
  onDelete: (rule: Rule) => void
}) {
  const structured = !rule || rule.structured
  const [draft, setDraft] = React.useState<Draft>(() => ({
    title: rule?.title ?? "", when: rule?.when.replace(/\.$/, "") ?? "", steps: rule?.steps.replace(/\.$/, "") ?? "", body: rule?.body ?? "",
  }))
  const [raw, setRaw] = React.useState(rule?.markdown ?? "")
  const [save, setSave] = React.useState<Save>("idle")
  const name = React.useRef(rule?.name ?? null)
  const creating = React.useRef<Promise<string | null> | null>(null)
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined)
  // The newest text, for the timer and blur saves (kept in step by change()).
  const latest = React.useRef(draft)

  const persist = React.useCallback(async (next: Draft) => {
    if (!valid(next, structured)) return
    setSave("saving")
    // A new rule is created once; later saves wait for its name and update it.
    if (!name.current && creating.current) await creating.current
    const fields = structured
      ? { title: next.title.trim(), when: next.when.trim(), steps: next.steps.trim() }
      : { title: next.title.trim(), body: next.body.trim() }
    const call = api.saveRule(name.current ? { name: name.current, ...fields } : fields).then((answer) => answer?.name ?? name.current)
    if (!name.current) creating.current = call
    const result = await call
    if (result) {
      name.current = result
      setSave("saved")
    } else {
      setSave("error")
    }
  }, [api, structured])

  const change = (patch: Partial<Draft>) => {
    const next = { ...latest.current, ...patch }
    latest.current = next
    setDraft(next)
    setSave("idle")
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void persist(next), 800)
  }
  const flush = () => {
    clearTimeout(timer.current)
    if (save === "idle" && valid(latest.current, structured)) void persist(latest.current)
  }
  React.useEffect(() => () => clearTimeout(timer.current), [])

  const close = () => {
    flush()
    onClose()
  }
  const saveRaw = async () => {
    if (!name.current || !raw.trim()) return
    setSave("saving")
    const answer = await api.saveRule({ name: name.current, markdown: raw })
    setSave(answer ? "saved" : "error")
  }

  const incomplete = !valid(draft, structured) && (draft.title || draft.when || draft.steps || draft.body)
  const status = save === "saving" ? "Saving…" : save === "saved" ? "Saved to draft" : save === "error" ? (api.error || "Not saved. Try again.")
    : incomplete ? (structured ? "Fill in the title and both sentences to save" : "Add a title and the instructions to save") : ""

  return (
    <Sheet open={open} onOpenChange={(value) => { if (!value) close() }}>
      <SheetContent showCloseButton={false} className="w-full gap-0 bg-card p-0 sm:max-w-[560px]">
        <div className="flex min-h-14 shrink-0 items-center gap-2 border-b px-4">
          <SheetTitle className="min-w-0 flex-1 truncate text-[14.5px]">{rule ? "Edit rule" : "New rule"}</SheetTitle>
          <SheetDescription className="sr-only">Changes are saved to the draft as you type.</SheetDescription>
          <button type="button" onClick={close} aria-label="Close"
            className="grid size-11 place-items-center rounded-[10px] text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary">
            <XIcon aria-hidden className="size-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6">
          <div className="mx-auto flex max-w-[480px] flex-col gap-5">
            <input aria-label="Rule title" value={draft.title} disabled={readOnly} autoFocus={!rule} maxLength={BEHAVIOUR_LIMITS.ruleTitle}
              placeholder="Rule title, e.g. Bulk orders" onChange={(e) => change({ title: e.target.value })} onBlur={flush}
              className={cn(docField, "text-[22px] leading-tight font-semibold")} />
            {structured ? <>
              <label className="flex flex-col gap-1">
                <span className="px-2 text-[13px] font-semibold text-muted-foreground">{WHEN_PREFIX}…</span>
                <Grow value={draft.when} disabled={readOnly} maxLength={BEHAVIOUR_LIMITS.ruleWhen} placeholder="asks to buy 10 or more copies"
                  onChange={(e) => change({ when: e.target.value })} onBlur={flush} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="px-2 text-[13px] font-semibold text-muted-foreground">…{STEPS_PREFIX.toLowerCase()}</span>
                <Grow value={draft.steps} disabled={readOnly} maxLength={BEHAVIOUR_LIMITS.ruleSteps}
                  placeholder="ask for their email and say the team will send a quote within a day"
                  onChange={(e) => change({ steps: e.target.value })} onBlur={flush} />
              </label>
            </> : (
              <label className="flex flex-col gap-1">
                <span className="px-2 text-[13px] font-semibold text-muted-foreground">What the assistant should do</span>
                <Grow value={draft.body} disabled={readOnly} maxLength={BEHAVIOUR_LIMITS.ruleMarkdown} className="min-h-40"
                  onChange={(e) => change({ body: e.target.value })} onBlur={flush} />
              </label>
            )}

            {rule && !readOnly && (
              <details className="group mt-2 rounded-lg border px-3 py-2 text-[13px]">
                <summary className="flex min-h-9 cursor-pointer list-none items-center gap-1.5 font-medium text-muted-foreground">
                  <ChevronRightIcon aria-hidden className="size-4 transition-transform group-open:rotate-90" />
                  Advanced: the rule file
                </summary>
                <p className="mt-1 mb-2 text-[12.5px] text-muted-foreground">The exact text the assistant reads (a SKILL.md file). Edit it only if you know the format.</p>
                <textarea aria-label="Rule file" value={raw} onChange={(e) => setRaw(e.target.value)} rows={10} maxLength={BEHAVIOUR_LIMITS.ruleMarkdown}
                  className="w-full rounded-lg border bg-muted/40 p-2.5 font-mono text-[12.5px] leading-relaxed outline-none focus:border-primary" />
                <Btn variant="secondary" className="mt-2 h-9" disabled={!raw.trim() || raw === rule.markdown} onClick={() => void saveRaw()}>Save file</Btn>
              </details>
            )}
          </div>
        </div>

        <div className="flex min-h-16 shrink-0 items-center gap-2 border-t px-4 py-3">
          <span role="status" className={cn("min-w-0 flex-1 text-[12.5px]", save === "error" ? "text-destructive" : "text-muted-foreground")}>{status}</span>
          {rule && !readOnly && <Btn variant="secondary" className="h-11 px-4 text-destructive" onClick={() => onDelete(rule)}>Delete</Btn>}
          <Btn className="h-11 px-5" onClick={close}>Done</Btn>
        </div>
      </SheetContent>
    </Sheet>
  )
}
