"use client"

import { LoadingState } from "../ui/loading-state"
import { regenerateBrandKit, useProjects } from "../../lib/data/projects"
import * as React from "react"
import { BrandAssetsSection } from "./brand-assets"
import {
  AlertCircleIcon,
  CheckCircle2Icon,
  ImagePlusIcon,
  Loader2Icon,
  LockIcon,
  LockOpenIcon,
  PlusIcon,
  StarIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react"
import { getAt, LOGO_VARIANTS, missingFields, setAt, type BrandCustomSection, type SectionId } from "@rr/tools/brand-profile"
import {
  addLogo,
  deleteLogoObject,
  makePrimary,
  removeLogo,
  saveBrandKit,
  editsGoThroughOllie,
  requestBrandEdits,
  uploadLogo,
  useBrandKit,
  useLogoUrls,
  type BrandProfile,
  type LogoVariant,
} from "@/lib/data/brand-kit"
import { useBrainChanges } from "@/lib/data/brain"
import { IS_RELEASE } from "@/lib/release"
import { useStore } from "@/lib/store"
import { cn } from "@/lib/utils"
import { ProjectBrandInheritanceBar } from "../project-os/project-brand-inheritance-bar"
import { CompanyContext } from "../shell/project-switcher"

// The Brand kit screen: the brand profile every agent writes with, shown by
// category so people can review what Ollie learnt and correct it. Sections are
// described by data (SECTIONS below): each field says where it lives in the
// profile and how to edit it, so a new field is one line, not a new form.

type FieldKind = "text" | "textarea" | "url" | "number" | "list" | "colours" | "example"

type Field = {
  label: string
  kind: FieldKind
  /** Dotted path into the profile, e.g. "voice.tone". */
  path: string
  hint?: string
  placeholder?: string
}

type Section = { id: SectionId; title: string; blurb: string; fields: Field[] }

const SECTIONS: Section[] = [
  {
    id: "identity",
    title: "Identity",
    blurb: "Name, tagline and logos. Agents use the main logo on images and landing pages.",
    fields: [
      { label: "Brand name", kind: "text", path: "identity.name", placeholder: "Your brand name" },
      { label: "Tagline", kind: "text", path: "identity.tagline" },
      { label: "Website", kind: "url", path: "identity.website", placeholder: "https://" },
      { label: "About the brand", kind: "textarea", path: "identity.description" },
    ],
  },
  {
    id: "audience",
    title: "Audience",
    blurb: "Who every post and reply is written for.",
    fields: [{ label: "Audience", kind: "textarea", path: "audience" }],
  },
  {
    id: "product",
    title: "Product and offer",
    blurb: "The facts agents may state. Anything not here, they must not claim.",
    fields: [
      { label: "Title", kind: "text", path: "product.title" },
      { label: "Price", kind: "text", path: "product.price" },
      { label: "Launch date", kind: "text", path: "product.launchDate" },
      { label: "Offer", kind: "textarea", path: "product.offer" },
      { label: "CTA link", kind: "url", path: "product.ctaLink", hint: "Posts, ads and emails without it lose 10 points in the brand check." },
    ],
  },
  {
    id: "voice",
    title: "Voice and tone",
    blurb: "How the brand sounds. Ollie scores every draft against this before it reaches your Inbox.",
    fields: [
      { label: "Tone", kind: "textarea", path: "voice.tone" },
      { label: "Sentence length", kind: "text", path: "voice.sentenceLength" },
      { label: "Max words per sentence", kind: "number", path: "voice.maxSentenceWords", hint: "0 = no limit." },
      { label: "Words to use", kind: "list", path: "voice.wordsToUse" },
      { label: "Words to avoid", kind: "list", path: "voice.wordsToAvoid", hint: "Banned: the publish gate blocks any post that uses them." },
    ],
  },
  {
    id: "visual",
    title: "Visual style",
    blurb: "Colours, fonts and layout notes for images and pages.",
    fields: [
      { label: "Colours", kind: "colours", path: "visualStyle.colours" },
      { label: "Fonts", kind: "list", path: "visualStyle.fonts" },
      { label: "Notes", kind: "textarea", path: "visualStyle.notes" },
    ],
  },
  {
    id: "examples",
    title: "Examples per channel",
    blurb: "One good and one bad example each. Agents copy the good one's shape.",
    fields: [
      { label: "Facebook post", kind: "example", path: "examples.facebookPost" },
      { label: "Comment reply", kind: "example", path: "examples.commentReply" },
      { label: "DM reply", kind: "example", path: "examples.dmReply" },
    ],
  },
]

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

// --- the view ----------------------------------------------------------------------------

/** Onboarding: Ollie drafting this project's brand kit from its sources, or done and waiting for review. */
function DraftStatus({ onReady }: { onReady: () => void }) {
  // Poll while Ollie drafts; the first read and a fresh request start it.
  const [requested, setRequested] = React.useState(true)
  const [drafting, setDrafting] = React.useState(false)
  const { projects } = useProjects(requested || drafting ? 5000 : 0)
  const project = projects.find((p) => p.active)
  const kit = project?.brandKit
  const status = kit?.status
  const nowDrafting = status === "queued" || status === "running"
  if (nowDrafting !== drafting) {
    setDrafting(nowDrafting)
    if (!nowDrafting && status === "ready") onReady()
  }
  if (requested && (nowDrafting || (projects.length > 0 && status !== undefined && status !== "ready" && status !== "failed") || (projects.length > 0 && !kit))) setRequested(false)
  if (requested && projects.length > 0 && (status === "ready" || status === "failed") && !drafting) setRequested(false)
  const [busy, setBusy] = React.useState(false)
  if (!project || !kit || status === "skipped") return null
  const sources = [project.references.length ? `${project.references.length} link${project.references.length === 1 ? "" : "s"}` : ""].filter(Boolean).join(" and ") || "your notes"
  const again = async () => {
    setBusy(true)
    const r = await regenerateBrandKit()
    setBusy(false)
    // A fresh read picks up the queued draft and polls until it is ready.
    if (r.ok) window.location.reload()
  }
  return (
    <div data-testid="brand-draft-status" className={cn("mb-5 flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 text-[13.5px]", status === "failed" ? "border-destructive/40 bg-destructive/5" : status === "ready" ? "border-success/40 bg-success/5" : "border-primary/30 bg-primary-soft")}>
      <span className="min-w-0 flex-1">
        {status === "queued" || status === "running"
          ? `Ollie is drafting the brand kit from ${sources}. This takes a minute or two; the page updates by itself.`
          : status === "ready"
            ? `Drafted from ${sources}. Review each section below, change anything that is off, then save.${kit.unreadable.length ? ` Could not read: ${kit.unreadable.join(", ")} (sign-in pages). Paste what matters from them into the fields.` : ""}`
            : `The draft failed${kit.error ? `: ${kit.error}` : ""}.`}
      </span>
      {(status === "ready" || status === "failed") && (
        <button onClick={() => void again()} disabled={busy} className="h-8 rounded-lg border bg-card px-3 text-[13px] font-medium hover:border-border-strong disabled:opacity-60">{busy ? "Queuing…" : "Draft again from sources"}</button>
      )}
    </div>
  )
}

export function BrandKitView() {
  const { saved, error, setSaved, reload } = useBrandKit()
  const { setView } = useStore()
  const companyOrg = React.useContext(CompanyContext)
  // Null until the first edit; the screen shows the saved profile until then.
  const [edits, setEdits] = React.useState<BrandProfile | null>(null)
  const [saving, setSaving] = React.useState(false)
  const [notice, setNotice] = React.useState<{ ok: boolean; text: string } | null>(null)
  const [active, setActive] = React.useState<string>("identity")
  // Logos taken out of the draft; their objects are deleted once the save lands.
  const removed = React.useRef<string[]>([])

  const changes = useBrainChanges()
  const brandChanges = (changes ?? []).filter((c) => c.kind === "brand")
  const waiting = brandChanges.filter((c) => c.status !== "applied" && c.status !== "rejected" && c.status !== "failed")
  const appliedCount = brandChanges.filter((c) => c.status === "applied").length
  const seenApplied = React.useRef<number | null>(null)
  React.useEffect(() => {
    // A brand change Ollie just applied: show the new version.
    if (changes === null) return
    if (seenApplied.current !== null && appliedCount > seenApplied.current) reload()
    seenApplied.current = appliedCount
  }, [appliedCount, changes, reload])

  const draft = edits ?? saved
  const setDraft = (next: BrandProfile | null | ((d: BrandProfile | null) => BrandProfile | null)) =>
    setEdits((current) => (typeof next === "function" ? next(current ?? saved) : next))
  const dirty = !!saved && !!edits && !same(saved, edits)

  if (error) {
    return <Centered><AlertCircleIcon className="size-5 text-destructive" /><span>{error}</span></Centered>
  }
  if (!saved || !draft) {
    return <LoadingState label="Loading Brand Kit" size="page" />
  }

  const missing = missingFields(draft)
  const todo = Object.values(missing).reduce((n, list) => n + list.length, 0)
  const update = (path: string, value: unknown) => setDraft((d) => (d ? setAt(d, path, value) : d))

  async function save() {
    if (!draft || !saved) return
    setSaving(true)
    setNotice(null)
    try {
      if (editsGoThroughOllie()) {
        // Live: the brand kit is never written from here. Ollie plans the edit together
        // with every Company brain item that still says the old value; you approve it there.
        const fields = await requestBrandEdits(saved, draft)
        removed.current = []
        setEdits(null)
        setNotice({
          ok: true,
          text: fields.length === 0 ? "Nothing changed." : `Sent ${fields.length} ${fields.length === 1 ? "change" : "changes"} to Ollie. Approve his plan in Company brain; the brand kit updates right after.`,
        })
        return
      }
      const next = await saveBrandKit(draft, saved.version)
      const gone = removed.current
      removed.current = []
      await Promise.all(gone.map((path) => deleteLogoObject(path).catch(() => undefined)))
      setSaved(next)
      setEdits(null)
      setNotice({ ok: true, text: `Saved as version ${next.version}. Agents use it from their next task.` })
    } catch (caught) {
      setNotice({ ok: false, text: caught instanceof Error ? caught.message : "Could not save the brand kit." })
    } finally {
      setSaving(false)
    }
  }

  function discard() {
    removed.current = []
    setEdits(null)
    setNotice(null)
  }

  const nav = [
    ...SECTIONS.map((s) => ({ id: s.id as string, title: s.title, count: missing[s.id].length })),
    ...draft.custom.map((s) => ({ id: `custom-${s.id}`, title: s.title || "Untitled section", count: 0 })),
    { id: "assets", title: "Generated assets", count: 0 },
  ]

  const jump = (id: string) => {
    setActive(id)
    document.getElementById(`brand-${id}`)?.scrollIntoView({ behavior: "instant", block: "start", inline: "nearest" })
  }

  return (
    <div className="flex h-full flex-col">
      <header className="shrink-0 border-b bg-card">
        <div className="mx-auto flex max-w-[1080px] flex-wrap items-center justify-between gap-2 px-4 py-3 md:px-6">
          <h1 className={IS_RELEASE ? "text-xl font-semibold" : "truncate text-[18px] font-semibold tracking-tight text-foreground"}>Brand kit</h1>
          <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-muted-foreground">
            <span className="rounded-full border px-2.5 py-0.5">
              {saved.version > 0 ? `Version ${saved.version}` : "Not saved yet"}
              {saved.updatedAt && ` · ${saved.updatedBy === "you" ? "edited by you" : "by Ollie"} ${new Date(saved.updatedAt).toLocaleDateString()}`}
            </span>
            <span className={cn("rounded-full px-2.5 py-0.5 font-medium", todo === 0 ? "bg-success/10 text-success" : "bg-warning/10 text-warning")}>
              {todo === 0 ? "Complete" : `${todo} to fill`}
            </span>
          </div>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto scroll-pt-13 lg:scroll-pt-0">
        <div className="mx-auto max-w-[1080px] px-4 py-4 md:px-6">
          <DraftStatus onReady={reload} />
          <p className="text-[13.5px] text-muted-foreground">
            Agents use these guidelines when writing. Lock fields to keep them unchanged. Ollie updates the Company brain after you save.
          </p>

          {!IS_RELEASE && <ProjectBrandInheritanceBar profile={draft} org={companyOrg} />}

          {waiting.length > 0 && (
            <button
              onClick={() => setView("knowledge")}
              className="mt-4 flex w-full items-center gap-2 rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-left text-[13px] text-warning"
            >
              <Loader2Icon className={cn("size-4 shrink-0", waiting.some((c) => c.status !== "proposed") && "animate-spin")} />
              <span className="min-w-0 flex-1">
                {waiting.some((c) => c.status === "proposed")
                  ? "Ollie has a plan for your Brand kit edits. Review and approve it in Company brain."
                  : "Ollie is checking your Brand kit edits against the Company brain…"}
              </span>
            </button>
          )}

          {notice && (
            <div
              role="status"
              className={cn(
                "mt-4 flex items-center gap-2 rounded-lg border px-3 py-2 text-[13px]",
                notice.ok ? "border-success/30 bg-success/5 text-success" : "border-destructive/30 bg-destructive/5 text-destructive",
              )}
            >
              {notice.ok ? <CheckCircle2Icon className="size-4 shrink-0" /> : <AlertCircleIcon className="size-4 shrink-0" />}
              <span className="min-w-0 flex-1">{notice.text}</span>
              <button aria-label="Dismiss" onClick={() => setNotice(null)}><XIcon className="size-4" /></button>
            </div>
          )}

          <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[200px_minmax(0,1fr)]">
            <nav aria-label="Brand kit sections" className="sticky top-0 z-10 h-13 min-w-0 self-start bg-background py-2 lg:top-4 lg:h-auto lg:max-h-[calc(100dvh-15rem)] lg:overflow-y-auto lg:bg-transparent lg:py-0">
              <ul className="-mx-1 flex gap-1 overflow-x-auto pb-1 lg:mx-0 lg:flex-col lg:overflow-visible">
                {nav.map((item) => (
                  <li key={item.id} className="shrink-0">
                    <button
                      aria-current={active === item.id ? "location" : undefined}
                      onClick={() => jump(item.id)}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px]",
                        active === item.id ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:bg-accent/60",
                      )}
                    >
                      <span className="truncate">{item.title}</span>
                      {item.count > 0 && <span className="rounded-full bg-warning/15 px-1.5 text-[11px] font-medium text-warning">{item.count}</span>}
                    </button>
                  </li>
                ))}
                <li className="shrink-0">
                  <button
                    onClick={() => {
                      const section: BrandCustomSection = { id: `s${Date.now()}`, title: "", fields: [{ id: "f1", label: "", value: "" }] }
                      update("custom", [...draft.custom, section])
                      setTimeout(() => jump(`custom-${section.id}`), 50)
                    }}
                    className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] text-primary hover:bg-accent/60"
                  >
                    <PlusIcon className="size-3.5" /> Add section
                  </button>
                </li>
              </ul>
            </nav>

            <div className="min-w-0 space-y-4 pb-24">
              {SECTIONS.map((section) => (
                <SectionCard key={section.id} id={section.id} title={section.title} blurb={section.blurb} missing={missing[section.id]}>
                  {section.id === "identity" && (
                    <LogosField
                      profile={draft}
                      onChange={setDraft}
                      onRemoved={(path) => {
                        // A logo that was never saved can go at once; a saved one waits for the save.
                        if (saved.identity.logos.some((logo) => logo.path === path)) removed.current.push(path)
                        else void deleteLogoObject(path)
                      }}
                    />
                  )}
                  {section.fields.map((field) => (
                    <FieldEditor
                      key={field.path}
                      field={field}
                      value={getAt(draft, field.path)}
                      onChange={(v) => update(field.path, v)}
                      changed={!same(getAt(draft, field.path), getAt(saved, field.path))}
                      locked={draft.locked.includes(field.path)}
                      onLock={(on) => update("locked", on ? [...draft.locked, field.path] : draft.locked.filter((p) => p !== field.path))}
                    />
                  ))}
                </SectionCard>
              ))}
              {draft.custom.map((section, index) => (
                <CustomSectionCard
                  key={section.id}
                  section={section}
                  onChange={(next) => update("custom", draft.custom.map((s, i) => (i === index ? next : s)))}
                  onDelete={() => update("custom", draft.custom.filter((_, i) => i !== index))}
                />
              ))}
              <BrandAssetsSection />
            </div>
          </div>
        </div>
      </div>

      {dirty && (
        <div className="border-t bg-card/95 backdrop-blur">
          <div className="mx-auto flex max-w-[1080px] flex-wrap items-center gap-2 px-4 py-2.5 md:px-6">
            <span className="min-w-0 flex-1 text-[13px] text-muted-foreground">Unsaved changes. Saving makes version {saved.version + 1}; the current one stays in history.</span>
            <button onClick={discard} disabled={saving} className="rounded-lg border px-3 py-1.5 text-[13px] hover:bg-accent">Discard</button>
            <button onClick={save} disabled={saving} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-[13px] font-medium text-primary-foreground disabled:opacity-60">
              {saving && <Loader2Icon className="size-3.5 animate-spin" />} Save brand kit
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full items-center justify-center gap-2 text-[13.5px] text-muted-foreground">{children}</div>
}

function SectionCard({ id, title, blurb, missing, children }: { id: string; title: string; blurb: string; missing: string[]; children: React.ReactNode }) {
  return (
    <section id={`brand-${id}`} className="scroll-mt-4 rounded-xl border bg-card">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          <p className="text-[12.5px] text-muted-foreground">{blurb}</p>
        </div>
        {missing.length === 0 ? (
          <span className="inline-flex items-center gap-1 text-[12px] font-medium text-success"><CheckCircle2Icon className="size-3.5" />Complete</span>
        ) : (
          <span className="text-[12px] font-medium text-warning">Missing: {missing.join(", ")}</span>
        )}
      </div>
      <div className="space-y-4 px-4 py-4">{children}</div>
    </section>
  )
}

const inputClass =
  "w-full rounded-lg border bg-background px-3 py-2 text-[13.5px] outline-none placeholder:text-faint focus:border-primary focus:ring-2 focus:ring-primary/15"

function Label({ text, changed, hint, htmlFor, locked, onLock }: { text: string; changed?: boolean; hint?: string; htmlFor?: string; locked?: boolean; onLock?: (on: boolean) => void }) {
  return (
    <div className="mb-1.5">
      <div className="flex items-center gap-1.5">
        <label htmlFor={htmlFor} className="flex items-center gap-1.5 text-[12.5px] font-medium">
          {text}
          {changed && <span className="rounded bg-primary/10 px-1 text-[10.5px] font-medium text-primary">edited</span>}
        </label>
        {onLock && (
          <button
            type="button"
            aria-pressed={!!locked}
            aria-label={locked ? `Unlock ${text}` : `Lock ${text}`}
            title={locked ? "Locked: Ollie will not change this when it re-reads the website" : "Lock so Ollie never changes it"}
            onClick={() => onLock(!locked)}
            className={cn("ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px]", locked ? "bg-warning/10 font-medium text-warning" : "text-faint hover:text-foreground")}
          >
            {locked ? <LockIcon className="size-3" /> : <LockOpenIcon className="size-3" />}
            {locked ? "Locked" : "Lock"}
          </button>
        )}
      </div>
      {hint && <p className="text-[12px] text-faint">{hint}</p>}
    </div>
  )
}

function FieldEditor({ field, value, onChange, changed, locked, onLock }: { field: Field; value: unknown; onChange: (v: unknown) => void; changed: boolean; locked: boolean; onLock: (on: boolean) => void }) {
  const id = `field-${field.path}`
  const label = <Label text={field.label} changed={changed} hint={field.hint} htmlFor={id} locked={locked} onLock={onLock} />
  switch (field.kind) {
    case "text":
    case "url":
      return <div>{label}<input id={id} type={field.kind === "url" ? "url" : "text"} className={inputClass} value={String(value ?? "")} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} /></div>
    case "number":
      return <div>{label}<input id={id} type="number" min={0} className={cn(inputClass, "max-w-[140px]")} value={Number(value ?? 0)} onChange={(e) => onChange(Math.max(0, Math.round(Number(e.target.value) || 0)))} /></div>
    case "textarea":
      return <div>{label}<textarea id={id} rows={3} className={cn(inputClass, "resize-y")} value={String(value ?? "")} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} /></div>
    case "list":
      return <div>{label}<ChipList id={id} items={(value as string[]) ?? []} onChange={onChange} danger={field.path === "voice.wordsToAvoid"} /></div>
    case "colours":
      return <div>{label}<ColourList id={id} items={(value as string[]) ?? []} onChange={onChange} /></div>
    case "example": {
      const ex = (value as { do: string; dont: string }) ?? { do: "", dont: "" }
      return (
        <div>
          {label}
          <div className="grid gap-2 md:grid-cols-2">
            <div className="rounded-lg border border-success/30 bg-success/5 p-2">
              <div className="mb-1 text-[11.5px] font-semibold text-success">Do</div>
              <textarea aria-label={`${field.label}: do`} rows={3} className={cn(inputClass, "resize-y bg-background")} value={ex.do} onChange={(e) => onChange({ ...ex, do: e.target.value })} />
            </div>
            <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-2">
              <div className="mb-1 text-[11.5px] font-semibold text-destructive">Don&apos;t</div>
              <textarea aria-label={`${field.label}: don't`} rows={3} className={cn(inputClass, "resize-y bg-background")} value={ex.dont} onChange={(e) => onChange({ ...ex, dont: e.target.value })} />
            </div>
          </div>
        </div>
      )
    }
  }
}

function ChipList({ id, items, onChange, danger }: { id: string; items: string[]; onChange: (v: string[]) => void; danger?: boolean }) {
  const [text, setText] = React.useState("")
  const add = () => {
    const parts = text.split(",").map((s) => s.trim()).filter((s) => s && !items.includes(s))
    if (parts.length) onChange([...items, ...parts])
    setText("")
  }
  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-lg border bg-background p-1.5">
      {items.map((item) => (
        <span key={item} className={cn("inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[12.5px]", danger ? "bg-destructive/10 text-destructive" : "bg-accent")}>
          {item}
          <button aria-label={`Remove ${item}`} onClick={() => onChange(items.filter((x) => x !== item))}><XIcon className="size-3" /></button>
        </span>
      ))}
      <input
        id={id}
        className="min-w-[120px] flex-1 bg-transparent px-1 py-0.5 text-[13px] outline-none placeholder:text-faint"
        placeholder="Type and press Enter"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault()
            add()
          } else if (e.key === "Backspace" && text === "" && items.length) onChange(items.slice(0, -1))
        }}
        onBlur={add}
      />
    </div>
  )
}

const HEX = /^#[0-9a-f]{3}([0-9a-f]{3})?$/i

function ColourList({ id, items, onChange }: { id: string; items: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {items.map((colour, i) => (
        <div key={i} className="flex items-center gap-1.5 rounded-lg border bg-background py-1 pr-1.5 pl-1">
          <input
            type="color"
            aria-label={`Colour ${i + 1}`}
            className="size-7 cursor-pointer rounded border-0 bg-transparent p-0"
            value={HEX.test(colour) && colour.length === 7 ? colour : "#000000"}
            onChange={(e) => onChange(items.map((c, j) => (j === i ? e.target.value.toUpperCase() : c)))}
          />
          <input
            aria-label={`Colour ${i + 1} value`}
            className="w-[86px] bg-transparent font-mono text-[12.5px] outline-none"
            value={colour}
            onChange={(e) => onChange(items.map((c, j) => (j === i ? e.target.value : c)))}
          />
          <button aria-label={`Remove colour ${colour}`} onClick={() => onChange(items.filter((_, j) => j !== i))} className="text-faint hover:text-foreground"><XIcon className="size-3.5" /></button>
        </div>
      ))}
      <button id={id} onClick={() => onChange([...items, "#000000"])} className="inline-flex items-center gap-1 rounded-lg border border-dashed px-2.5 py-1.5 text-[12.5px] text-muted-foreground hover:border-border-strong">
        <PlusIcon className="size-3.5" /> Add colour
      </button>
    </div>
  )
}

function LogosField({ profile, onChange, onRemoved }: { profile: BrandProfile; onChange: (p: BrandProfile) => void; onRemoved: (path: string) => void }) {
  const logos = profile.identity.logos
  const urls = useLogoUrls(logos)
  const input = React.useRef<HTMLInputElement>(null)
  const [busy, setBusy] = React.useState(false)
  const [errors, setErrors] = React.useState<string[]>([])
  // Latest profile for the async upload loop, so several files add up.
  const latest = React.useRef(profile)
  React.useEffect(() => {
    latest.current = profile
  }, [profile])

  async function upload(files: FileList | null) {
    if (!files || files.length === 0) return
    setBusy(true)
    const problems: string[] = []
    for (const file of Array.from(files)) {
      const variant: LogoVariant = latest.current.identity.logos.length === 0 ? "primary" : "other"
      const { logo, error } = await uploadLogo(file, variant)
      if (logo) {
        latest.current = addLogo(latest.current, logo)
        onChange(latest.current)
      } else if (error) problems.push(error)
    }
    setErrors(problems)
    setBusy(false)
    if (input.current) input.current.value = ""
  }

  const setLogo = (id: string, patch: { variant: LogoVariant }) =>
    onChange({ ...profile, identity: { ...profile.identity, logos: logos.map((l) => (l.id === id ? { ...l, ...patch } : l)) } })

  return (
    <div>
      <Label text="Logos" hint="Upload every version you use: main, icon, light and dark backgrounds. PNG, JPG, SVG or WebP, up to 5 MB each." />
      <div
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          void upload(e.dataTransfer.files)
        }}
      >
        {logos.map((logo) => (
          <figure key={logo.id} className={cn("group relative flex flex-col overflow-hidden rounded-xl border bg-background", logo.isPrimary && "border-primary ring-2 ring-primary/15")}>
            <div className={cn("flex aspect-[4/3] items-center justify-center p-3", logo.variant === "dark" ? "bg-neutral-900" : "bg-[repeating-conic-gradient(var(--color-accent)_0_25%,transparent_0_50%)] bg-[length:16px_16px]")}>
              {urls[logo.path] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={urls[logo.path]} alt={logo.name} className="max-h-full max-w-full object-contain" />
              ) : (
                <Loader2Icon className="size-4 animate-spin text-faint" />
              )}
            </div>
            <figcaption className="space-y-1.5 border-t px-2 py-2">
              <div className="truncate text-[12px] font-medium" title={logo.name}>{logo.name}</div>
              <div className="flex items-center gap-1">
                <select
                  aria-label={`Kind of ${logo.name}`}
                  value={logo.variant}
                  onChange={(e) => setLogo(logo.id, { variant: e.target.value as LogoVariant })}
                  className="min-w-0 flex-1 rounded-md border bg-background px-1.5 py-1 text-[12px] capitalize"
                >
                  {LOGO_VARIANTS.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
                <button
                  aria-label={logo.isPrimary ? `${logo.name} is the main logo` : `Make ${logo.name} the main logo`}
                  title={logo.isPrimary ? "Main logo" : "Make main logo"}
                  onClick={() => onChange(makePrimary(profile, logo.id))}
                  className={cn("rounded-md border p-1", logo.isPrimary ? "border-primary text-primary" : "text-faint hover:text-foreground")}
                >
                  <StarIcon className={cn("size-3.5", logo.isPrimary && "fill-current")} />
                </button>
                <button
                  aria-label={`Remove ${logo.name}`}
                  onClick={() => {
                    onRemoved(logo.path)
                    onChange(removeLogo(profile, logo.id))
                  }}
                  className="rounded-md border p-1 text-faint hover:text-destructive"
                >
                  <Trash2Icon className="size-3.5" />
                </button>
              </div>
            </figcaption>
            {logo.isPrimary && <span className="absolute top-1.5 left-1.5 rounded bg-primary px-1.5 text-[10.5px] font-medium text-primary-foreground">Main</span>}
          </figure>
        ))}
        <button
          onClick={() => input.current?.click()}
          disabled={busy}
          className="flex aspect-[4/3] flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed text-[12.5px] text-muted-foreground hover:border-border-strong hover:text-foreground disabled:opacity-60"
        >
          {busy ? <Loader2Icon className="size-5 animate-spin" /> : <ImagePlusIcon className="size-5" />}
          {busy ? "Uploading…" : logos.length ? "Add logos" : "Upload logos"}
          <span className="text-[11px] text-faint">or drop files here</span>
        </button>
      </div>
      <input ref={input} type="file" multiple accept="image/png,image/jpeg,image/svg+xml,image/webp,image/gif" className="hidden" aria-label="Upload logos" onChange={(e) => void upload(e.target.files)} />
      {errors.length > 0 && <ul className="mt-2 space-y-0.5 text-[12.5px] text-destructive">{errors.map((e) => <li key={e}>{e}</li>)}</ul>}
    </div>
  )
}

function CustomSectionCard({ section, onChange, onDelete }: { section: BrandCustomSection; onChange: (s: BrandCustomSection) => void; onDelete: () => void }) {
  const setField = (i: number, patch: Partial<{ label: string; value: string }>) =>
    onChange({ ...section, fields: section.fields.map((f, j) => (j === i ? { ...f, ...patch } : f)) })
  return (
    <section id={`brand-custom-${section.id}`} className="scroll-mt-4 rounded-xl border bg-card">
      <div className="flex items-center gap-2 border-b px-4 py-3">
        <input
          aria-label="Section title"
          className="min-w-0 flex-1 bg-transparent text-[15px] font-semibold outline-none placeholder:text-faint"
          placeholder="Section title, e.g. Policies, Spokesperson, FAQ"
          value={section.title}
          onChange={(e) => onChange({ ...section, title: e.target.value })}
        />
        <button aria-label="Delete section" onClick={onDelete} className="rounded-md p-1 text-faint hover:text-destructive"><Trash2Icon className="size-4" /></button>
      </div>
      <div className="space-y-3 px-4 py-4">
        {section.fields.map((field, i) => (
          <div key={field.id} className="grid gap-2 md:grid-cols-[180px_minmax(0,1fr)_auto] md:items-start">
            <input aria-label="Field name" className={inputClass} placeholder="Field name" value={field.label} onChange={(e) => setField(i, { label: e.target.value })} />
            <textarea aria-label="Field value" rows={2} className={cn(inputClass, "resize-y")} placeholder="Value" value={field.value} onChange={(e) => setField(i, { value: e.target.value })} />
            <button aria-label="Remove field" onClick={() => onChange({ ...section, fields: section.fields.filter((_, j) => j !== i) })} className="justify-self-end rounded-md p-2 text-faint hover:text-destructive"><XIcon className="size-4" /></button>
          </div>
        ))}
        <button
          onClick={() => onChange({ ...section, fields: [...section.fields, { id: `f${Date.now()}`, label: "", value: "" }] })}
          className="inline-flex items-center gap-1 text-[12.5px] font-medium text-primary"
        >
          <PlusIcon className="size-3.5" /> Add field
        </button>
      </div>
    </section>
  )
}
