"use client"

import * as React from "react"
import { CheckCircle2Icon } from "lucide-react"
import { cn } from "@/lib/utils"

/**
 * A text the person is typing: kept locally while they type, saved after a
 * short pause and on blur, and replaced from the server only when it is not
 * being edited.
 */
export function useAutosaveText(value: string, save: (next: string) => void, delay = 700) {
  const [text, setText] = React.useState(value)
  const dirty = React.useRef(false)
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined)
  const saveRef = React.useRef(save)
  React.useEffect(() => { saveRef.current = save })
  React.useEffect(() => { if (!dirty.current) setText(value) }, [value])
  React.useEffect(() => () => clearTimeout(timer.current), [])
  const flush = React.useCallback((next: string) => {
    clearTimeout(timer.current)
    if (!dirty.current) return
    dirty.current = false
    saveRef.current(next)
  }, [])
  const change = (next: string) => {
    setText(next)
    dirty.current = true
    clearTimeout(timer.current)
    timer.current = setTimeout(() => flush(next), delay)
  }
  return { text, change, blur: () => flush(text) }
}

export const inputClass = "w-full min-w-0 rounded-[10px] border border-border-strong bg-card px-3 py-2.5 text-[14px] leading-normal text-foreground outline-none placeholder:text-faint focus:border-primary focus-visible:ring-2 focus-visible:ring-primary/20 disabled:cursor-not-allowed disabled:bg-muted"

export function Field({ label, hint, htmlFor, children, className }: {
  label: string
  hint?: React.ReactNode
  htmlFor?: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      {htmlFor ? <label htmlFor={htmlFor} className="text-[13px] font-semibold">{label}</label> : <span className="text-[13px] font-semibold">{label}</span>}
      {children}
      {hint && <span className="text-[12px] text-muted-foreground">{hint}</span>}
    </div>
  )
}

/** A selectable card (tone, language, when unsure): a radio with a title and one line under it. */
export function OptionCard({ name, checked, title, description, disabled, onSelect }: {
  name: string
  checked: boolean
  title: string
  description?: string
  disabled?: boolean
  onSelect: () => void
}) {
  return (
    <label className={cn(
      "relative flex min-h-11 min-w-0 cursor-pointer items-start gap-2.5 rounded-[10px] border px-3 py-2.5 text-left transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/30",
      checked ? "border-primary bg-primary-soft/50" : "border-border bg-card hover:border-border-strong",
      disabled && "cursor-not-allowed opacity-60",
    )}>
      <input type="radio" name={name} checked={checked} disabled={disabled} onChange={onSelect} className="sr-only" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[14px] font-semibold">{title}</span>
        {description && <span className="text-[12px] leading-snug text-muted-foreground">{description}</span>}
      </span>
      <CheckCircle2Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0 text-primary", !checked && "invisible")} />
    </label>
  )
}

/** A section heading inside a tab. */
export function Heading({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h3 className="m-0 text-[15px] font-semibold">{title}</h3>
        {description && <p className="m-0 text-[13px] text-muted-foreground">{description}</p>}
      </div>
      {actions}
    </div>
  )
}
