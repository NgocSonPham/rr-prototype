"use client"

import { runDemo } from "@/lib/mock/demo-runner"

// Onboarding step 1: the project (one brand, page or book). Creating it
// queues Ollie's company-profile draft (trigger queue_brand_kit_on_create).
// The typed draft is kept in sessionStorage so a refresh does not lose it
// (text the person typed only, no secrets).

import * as React from "react"
import { ArrowRightIcon, Loader2Icon, PlusIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { IS_MOCK } from "@/lib/data/client"
import { createProject } from "@/lib/data/projects"
import {
  CHANNELS,
  DRAFT_KEY,
  EMPTY_FORM,
  BRAND_STYLES,
  MAX_LINKS,
  MAX_STYLES,
  formMeta,
  parseLinkList,
  validateProjectForm,
  type BrandStyleId,
  type Channel,
  type FormErrors,
  type ProjectForm,
} from "@/lib/onboarding/state"
import { cn } from "@/lib/utils"

import { demoProject } from "@/lib/mock/demo-onboarding"

type Draft = { form: ProjectForm; requestId: string }

const newRequestId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`)

function loadDraft(): Draft {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY)
    if (raw) {
      const d = JSON.parse(raw) as Partial<Draft>
      if (d.form && typeof d.requestId === "string") return { form: { ...EMPTY_FORM, ...d.form }, requestId: d.requestId }
    }
  } catch {
    // A broken draft starts over.
  }
  return { form: IS_MOCK ? demoProject : EMPTY_FORM, requestId: newRequestId() }
}

export function StepProject({ isNew, onCreated, onCancel }: { isNew: boolean; onCreated: (form: ProjectForm) => void; onCancel?: () => void }) {
  const [draft, setDraft] = React.useState<Draft>(() => (typeof window === "undefined" ? { form: EMPTY_FORM, requestId: "" } : loadDraft()))
  const [errors, setErrors] = React.useState<FormErrors>({})
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState("")
  const [progress, report] = React.useState("")
  const form = draft.form

  React.useEffect(() => {
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
  }, [draft])

  const set = <K extends keyof ProjectForm>(key: K, value: ProjectForm[K]) => setDraft((d) => ({ ...d, form: { ...d.form, [key]: value } }))
  const text = (key: "name" | "website" | "references" | "brandText" | "description") => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(key, e.target.value)
  const toggleChannel = (id: Channel, on: boolean) => set("channels", on ? [...new Set([...form.channels, id])] : form.channels.filter((c) => c !== id))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    const found = validateProjectForm(form)
    setErrors(found)
    if (Object.keys(found).length > 0) return
    setBusy(true)
    setError("")
    if (IS_MOCK) await runDemo(["Saving project…", "Preparing launch brief…"], report)
    else {
      const r = await createProject(form.name, formMeta(form), draft.requestId)
      if (!r.ok) {
        setBusy(false)
        setError(r.error ?? "Could not create the project.")
        return
      }
    }
    window.sessionStorage.removeItem(DRAFT_KEY)
    onCreated(form)
  }

  return (
    <form onSubmit={(e) => void submit(e)} noValidate data-testid="onboarding-project">
      <h1 className="font-serif text-[26px] font-medium tracking-tight sm:text-[30px]">{isNew ? "Set up a new project" : "Set up your first project"}</h1>
      <p className="mt-1 text-[14px] text-muted-foreground">One brand, page or book. Your crew, campaigns and Inbox live here.</p>

      <div className="mt-6 flex flex-col gap-5 rounded-xl border bg-card p-4 sm:p-6">
        <Field id="ob-name" label="Project name" required error={errors.name}>
          <Input id="ob-name" autoFocus value={form.name} onChange={text("name")} placeholder="Your brand, page or book" aria-invalid={!!errors.name} />
        </Field>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-[13px] font-medium">Where should Ollie start?</legend>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup">
            {([
              [false, "I have a website or a page", "Ollie reads it and drafts your brand kit."],
              [true, "Brand new, nothing yet", "Pick the styles you like; Ollie builds the brand from zero."],
            ] as const).map(([scratch, title, sub]) => (
              <label key={title} className={cn("flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5", form.fromScratch === scratch ? "border-primary bg-primary-soft" : "hover:border-border-strong")} data-testid={scratch ? "ob-from-scratch" : "ob-has-site"}>
                <input type="radio" name="ob-start" checked={form.fromScratch === scratch} onChange={() => set("fromScratch", scratch)} className="mt-1 accent-[var(--primary)]" />
                <span className="flex flex-col">
                  <span className="text-[13.5px] font-medium">{title}</span>
                  <span className="text-[12.5px] text-muted-foreground">{sub}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {form.fromScratch ? (
          <>
            <Field id="ob-styles" label={`Brand styles you like (up to ${MAX_STYLES})`} optional hint="Ollie turns them into your positioning, voice, colours, fonts and a logo. You can change everything later in Brand kit.">
              <StylePicker value={form.styles} onChange={(v) => set("styles", v)} />
            </Field>
            <Field id="ob-notes" label="Anything else?" optional>
              <Textarea id="ob-notes" rows={3} value={form.brandText} onChange={text("brandText")} placeholder="Brands or pages you admire, words to avoid, who you want to reach…" />
            </Field>
          </>
        ) : !form.useNotes ? (
          <Field id="ob-website" label="Website" optional error={errors.website ?? errors.sources} hint="Ollie reads it to draft your company profile.">
            <Input id="ob-website" type="url" inputMode="url" value={form.website} onChange={text("website")} placeholder="https://yourbrand.com" aria-invalid={!!(errors.website ?? errors.sources)} />
            <button type="button" onClick={() => set("useNotes", true)} className="self-start text-[12.5px] text-primary hover:underline" data-testid="ob-use-notes">
              No website? Paste links or notes instead
            </button>
          </Field>
        ) : (
          <>
            <Field id="ob-website" label="Website" optional error={errors.website}>
              <Input id="ob-website" type="url" inputMode="url" value={form.website} onChange={text("website")} placeholder="https://yourbrand.com" />
            </Field>
            <Field id="ob-refs" label="Reference links" error={errors.sources} hint="Facebook page, author profile, posts, articles. Pages that need a sign-in (LinkedIn) can't be read: paste the key text in About the brand.">
              <LinkRows value={form.references} onChange={(v) => set("references", v)} />
            </Field>
            <Field id="ob-notes" label="About the brand" optional>
              <Textarea id="ob-notes" rows={4} value={form.brandText} onChange={text("brandText")} placeholder="Author bio, book blurb, how it should sound, words to avoid…" />
            </Field>
          </>
        )}

        <Field id="ob-sell" label="What do you sell?" optional error={errors.description} hint="A line helps Ollie, above all for a new brand. Leave it empty and he works it out from your links.">
          <Textarea id="ob-sell" rows={2} value={form.description} onChange={text("description")} placeholder="What the brand is about, or what it sells" aria-invalid={!!errors.description} />
        </Field>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-[13px] font-medium">
            Where do you talk to customers today? <span className="font-normal text-faint">(optional)</span>
          </legend>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            {CHANNELS.map((c) => (
              <label key={c.id} className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-[13.5px] hover:border-border-strong">
                <Checkbox checked={form.channels.includes(c.id)} onCheckedChange={(v) => toggleChannel(c.id, v === true)} />
                {c.label}
              </label>
            ))}
          </div>
          <label className="mt-1 flex cursor-pointer items-center gap-2 text-[13.5px]">
            <Checkbox checked={form.hasDriveDocs} onCheckedChange={(v) => set("hasDriveDocs", v === true)} />I keep brand docs in Google Drive
          </label>
        </fieldset>
      </div>

      {error && <p className="mt-3 text-[13px] text-destructive" role="alert">{error}</p>}

      <div className="fixed inset-x-0 bottom-0 z-10 flex items-center gap-2 border-t bg-background/95 p-3 backdrop-blur md:static md:mt-6 md:justify-end md:border-0 md:bg-transparent md:p-0">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
        )}
        <Button type="submit" disabled={busy} className="flex-1 md:flex-none" data-testid="ob-create">
          {busy ? <Loader2Icon className="animate-spin" /> : null}
          {busy ? progress || "Creating…" : "Create project"}
          {!busy && <ArrowRightIcon />}
        </Button>
      </div>
    </form>
  )
}

function Field({ id, label, required, optional, error, hint, children }: { id: string; label: string; required?: boolean; optional?: boolean; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="text-[13px]">
        {label}
        {required && <span className="text-destructive">*</span>}
        {optional && <span className="font-normal text-faint">(optional)</span>}
      </Label>
      {children}
      {error ? <p className="text-[12.5px] text-destructive">{error}</p> : hint ? <p className="text-[12px] text-faint">{hint}</p> : null}
    </div>
  )
}

/** One URL per row (up to MAX_LINKS), stored as newline-separated text in the form. */
function LinkRows({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const rows = value.split("\n")
  const list = rows.length > 0 ? rows : [""]
  const update = (next: string[]) => onChange(next.join("\n"))
  const placeholders = ["https://facebook.com/yourpage", "https://www.linkedin.com/in/you", "https://medium.com/@you/…"]
  return (
    <div className="flex flex-col gap-2" id="ob-refs">
      {list.map((row, i) => (
        <div key={i} className="flex items-center gap-2">
          <Input
            type="url"
            inputMode="url"
            value={row}
            aria-label={`Reference link ${i + 1}`}
            placeholder={placeholders[i] ?? "https://…"}
            onChange={(e) => update(list.map((r, j) => (j === i ? e.target.value.trim() : r)))}
            onPaste={(e) => {
              const pasted = parseLinkList(e.clipboardData.getData("text"))
              if (pasted.length > 1) {
                e.preventDefault()
                update([...list.slice(0, i), ...pasted, ...list.slice(i + 1)].filter((r, j, a) => r || j === a.length - 1).slice(0, MAX_LINKS))
              }
            }}
          />
          {list.length > 1 && (
            <Button type="button" variant="ghost" size="icon" aria-label={`Remove link ${i + 1}`} onClick={() => update(list.filter((_, j) => j !== i))}>
              <XIcon className="size-4" />
            </Button>
          )}
        </div>
      ))}
      {list.length < MAX_LINKS && (
        <button type="button" onClick={() => update([...list, ""])} className="flex items-center gap-1.5 self-start text-[12.5px] font-medium text-primary hover:underline" data-testid="ob-add-link">
          <PlusIcon className="size-3.5" />Add link
        </button>
      )}
    </div>
  )
}

/** Brand style cards: colours, the mood and a sample line. Up to MAX_STYLES. */
function StylePicker({ value, onChange }: { value: BrandStyleId[]; onChange: (v: BrandStyleId[]) => void }) {
  const toggle = (id: BrandStyleId) => {
    if (value.includes(id)) onChange(value.filter((v) => v !== id))
    else onChange([...value, id].slice(-MAX_STYLES))
  }
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" data-testid="ob-style-picker">
      {BRAND_STYLES.map((st) => {
        const on = value.includes(st.id)
        return (
          <button
            key={st.id}
            type="button"
            aria-pressed={on}
            onClick={() => toggle(st.id)}
            className={cn("flex flex-col gap-2 rounded-lg border p-3 text-left transition-colors", on ? "border-primary bg-primary-soft ring-1 ring-primary" : "hover:border-border-strong")}
          >
            <span className="flex h-6 overflow-hidden rounded-md border">
              {st.colours.map((c) => (
                <span key={c} className="flex-1" style={{ background: c }} />
              ))}
            </span>
            <span className="text-[13.5px] font-medium">{st.name}</span>
            <span className="text-[12.5px] text-muted-foreground">{st.line}</span>
            <span className="rounded-md bg-muted/60 px-2 py-1.5 text-[12.5px] italic" style={{ borderLeft: `3px solid ${st.colours[1]}` }}>
              “{st.sample}”
            </span>
          </button>
        )
      })}
    </div>
  )
}
