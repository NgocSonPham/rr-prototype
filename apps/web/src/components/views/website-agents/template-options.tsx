"use client"

import { CheckIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { WEBSITE_TEMPLATES, type TemplateId } from "@/lib/website-agent/templates"

/**
 * The three templates as radio cards: the same cards and words on the
 * onboarding step and on the New assistant page (lib/website-agent/templates.ts).
 */
export function TemplateOptions({ value, onChange, label = "It mainly helps with" }: {
  value: TemplateId
  onChange: (id: TemplateId) => void
  label?: string
}) {
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="mb-2 text-[13.5px] font-medium">{label}</legend>
      <div className="grid gap-2" role="radiogroup" aria-label={label}>
        {WEBSITE_TEMPLATES.map((t) => {
          const on = t.id === value
          return (
            <button key={t.id} type="button" role="radio" aria-checked={on} onClick={() => onChange(t.id)}
              className={cn("flex min-h-14 items-start gap-3 rounded-[10px] border bg-card px-3.5 py-3 text-left transition-colors", on ? "border-primary ring-1 ring-primary" : "hover:border-border-strong")}>
              <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border", on ? "border-primary bg-primary text-white" : "border-border-strong")}>{on && <CheckIcon className="size-3" />}</span>
              <span className="min-w-0">
                <span className="block text-[14.5px] font-medium">{t.name}</span>
                <span className="block text-[13px] text-muted-foreground">{t.description}</span>
              </span>
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}
