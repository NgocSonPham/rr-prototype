"use client"

import * as React from "react"
import { Camera, ChevronDown, Hash, Plus, X } from "lucide-react"
import { Separator } from "@/components/ui/separator"
import { LookColor } from "./look-color"
import { Switch } from "@/components/ui/switch"
import { SelectMenu } from "@/components/ui/select-menu"
import { MAX_GREETING_PAGES, REMEMBER_MINUTES } from "@/lib/widget-greeting-rules"
import { greetingFor } from "@/lib/website-agent/greeting"
import { PANEL_FONTS, panelPreviewFont } from "@/lib/widget-panel-style"
import { readLookImage } from "@/lib/data/websites"
import type { SiteRow } from "@/lib/data/website-site"
import { Btn, Pill, TextInput } from "../ui"
import type { InstallationState } from "@/lib/data/website-installation"
import { loadUsage, type AssistantUsage } from "@/lib/data/project-settings"
import { cn } from "@/lib/utils"
import { IS_MOCK } from "@/lib/data/client"
import { MAX_CHAT_LINKS, MAX_QUESTIONS, dailyLimitSummary, defaultChatLinks, greetingStayOptions, lookDirty, lookPatch, parseLimit, type LookDraft } from "./logic"
import { validateAllowedDomain } from "./domains"
import { useCopy } from "./shared"

export type SaveState = "idle" | "saving" | "saved" | "error"

const NOW_HINT = "Changes apply to your website immediately."

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5 text-[13px]">
      <span className="font-medium">{label}</span>
      {children}
      {hint && <span className="text-[12px] text-muted-foreground">{hint}</span>}
    </label>
  )
}

/** The Save button(s) with the note and result beside them. */
function SaveBarContent({ state, error, children }: { state: SaveState; error?: string; children: React.ReactNode }) {
  return (
    <>
      {children}
      <span role="status" className="text-[12.5px] text-muted-foreground">
        {state === "saving" ? "Saving…" : state === "saved" ? "Saved. Your website is up to date." : error ? "" : NOW_HINT}
      </span>
      {error && <span role="alert" className="text-[12.5px] text-destructive">{error}</span>}
    </>
  )
}

/** The note and result that sit beside every Save button. */
export function SaveBar({ state, error, children }: { state: SaveState; error?: string; children: React.ReactNode }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-4 -mb-4 mt-1 flex flex-wrap items-center gap-3 border-t bg-card px-4 py-3">
      <SaveBarContent state={state} error={error}>{children}</SaveBarContent>
    </div>
  )
}

/* ------------------------------------------------------------------ Install */

export function InstallSection({ snippet, observation, origin, refresh }: {
  snippet: string
  observation: InstallationState
  origin?: string
  /** "Check again"; left out for a viewer. */
  refresh?: () => void
}) {
  const { copied, copy } = useCopy()
  const host = origin ? new URL(origin).host : ""
  return (
    <div className="flex flex-col gap-4">
      <div role="status" className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border bg-background px-3 py-2 text-[13px]">
        {observation.status === "observed" || observation.status === "stale" ? (
          <>
            <Pill tone={observation.status === "observed" ? "ok" : "warn"}>{observation.status === "observed" ? "Installed ✓" : "Not seen lately"}</Pill>
            <span className="text-muted-foreground">
              Seen <time dateTime={observation.seenAt}>{new Date(observation.seenAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</time> on {host}
            </span>
          </>
        ) : observation.status === "loading" ? (
          <span className="text-muted-foreground">Checking your website…</span>
        ) : observation.status === "origin-needed" ? (
          <><Pill>Not detected yet</Pill><span className="text-muted-foreground">Add your website address under Domains first.</span></>
        ) : observation.status === "unavailable" ? (
          <><Pill tone="warn">Check unavailable</Pill><span className="text-muted-foreground">Try again in a moment.</span></>
        ) : (
          <><Pill>Not detected yet</Pill><span className="text-muted-foreground">Add the code below to your site, open a page, then check again.</span></>
        )}
        {refresh && (
          <Btn variant="secondary" className="ml-auto h-11 min-w-11" onClick={refresh} disabled={observation.status === "loading" || observation.status === "origin-needed"}>
            Check again
          </Btn>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="m-0 text-[13px] font-semibold">Paste this code on every page of your website</h3>
        <p className="m-0 text-[12.5px] text-muted-foreground">Put it just before the closing &lt;/body&gt; tag. You only need to do this once.</p>
        <pre className="m-0 overflow-x-auto rounded-xl bg-muted p-3 font-mono text-[12px] leading-relaxed whitespace-pre-wrap break-all"><code>{snippet}</code></pre>
        <div className="flex flex-wrap gap-2">
          <Btn className="h-11" onClick={() => copy("snippet", snippet)}>{copied === "snippet" ? "Copied ✓" : "Copy code"}</Btn>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ Domains */

export function DomainsSection({ domains, enabled, onDomains, onEnabled, state, error }: {
  domains: string[]
  enabled: boolean
  onDomains: (next: string[]) => void
  onEnabled: (next: boolean) => void
  state: SaveState
  error?: string
}) {
  const [draft, setDraft] = React.useState("")
  const [problem, setProblem] = React.useState("")
  const add = () => {
    const check = validateAllowedDomain(draft)
    if (!check.ok) return setProblem(check.message)
    if (domains.some((d) => d.toLowerCase() === check.domain)) return setProblem(`${check.domain} is already on the list.`)
    onDomains([...domains, check.domain])
    setDraft("")
    setProblem("")
  }
  return (
    <div className="flex flex-col gap-5">
      <div className="flex min-h-11 items-center justify-between gap-3 rounded-xl border bg-background px-3">
        <div className="min-w-0">
          <div className="text-[13px] font-medium">Show the assistant on my website</div>
          <div className="text-[12px] text-muted-foreground">{enabled ? "The chat button is visible to visitors." : "The chat button is hidden from visitors."}</div>
        </div>
        <Switch checked={enabled} onCheckedChange={onEnabled} aria-label="Show the assistant on my website" />
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="m-0 text-[13px] font-semibold">Websites that may show the assistant</h3>
        <p className="m-0 text-[12.5px] text-muted-foreground">The assistant only appears on these addresses, for example <span className="font-medium">www.yourbusiness.com</span>.</p>
        {domains.length === 0 ? (
          <p className="m-0 rounded-xl border border-dashed p-3 text-[12.5px] text-muted-foreground">No website added yet. Add your address below so the assistant can appear.</p>
        ) : (
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {domains.map((d) => (
              <li key={d} className="inline-flex min-h-9 max-w-full items-center gap-1 rounded-full border bg-card py-1 pr-1 pl-3 text-[13px]">
                <span className="truncate">{d}</span>
                <button type="button" aria-label={`Remove ${d}`} onClick={() => onDomains(domains.filter((x) => x !== d))}
                  className="grid size-7 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
                  <X className="size-3.5" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); add() }}>
          <TextInput value={draft} onChange={(e) => { setDraft(e.target.value); setProblem("") }} placeholder="www.yourbusiness.com"
            aria-label="Add a website address" aria-invalid={!!problem} className="h-11 min-w-[200px] flex-1" />
          <Btn type="submit" variant="secondary" className="h-11" disabled={!draft.trim()}>Add website</Btn>
        </form>
        {problem && <p role="alert" className="m-0 text-[12.5px] text-destructive">{problem}</p>}
      </div>
      <SaveBar state={state} error={error}><span /></SaveBar>
    </div>
  )
}

/* --------------------------------------------------------------------- Look */

export function LookSection({ draft, setDraft, assistantName, nameField, children }: {
  draft: LookDraft
  setDraft: (next: LookDraft) => void
  /** The name visitors see when the website is connected to an assistant (the assistant's own name). */
  assistantName?: string
  /** The assistant's own name field, in place of the site's fallback name. */
  nameField?: React.ReactNode
  /** More settings after the look fields (the assistant's personality). */
  children?: React.ReactNode
}) {
  const file = React.useRef<HTMLInputElement>(null)
  const [imageError, setImageError] = React.useState("")
  const set = (patch: Partial<LookDraft>) => setDraft({ ...draft, ...patch })
  const [activePage, setActivePage] = React.useState(-1)
  const rules = draft.greetingRules
  const update = (patch: Partial<typeof rules>) => set({ greetingRules: { ...rules, ...patch } })
  const editPage = (index: number, patch: Partial<typeof rules.pages[number]>) =>
    update({ pages: rules.pages.map((row, i) => i === index ? { ...row, ...patch } : row) })
  const sample = rules.pages[activePage]?.text.trim() || greetingFor(draft.greeting, assistantName || draft.name, null)
  const width = draft.panel.avatarStrokeWidth ?? 0
  const stroke = draft.panel.avatarStrokeColor ?? "#FFFFFF"
  const font = draft.panel.font
  const previewFont = panelPreviewFont(font)
  const legacy = !!font && !previewFont
  const initial = ((assistantName || draft.name).trim()[0] ?? "A").toUpperCase()
  const { copied, copy } = useCopy()
  const links = draft.chatLinks ?? defaultChatLinks(assistantName || draft.name)
  const setLinks = (next: typeof links) => set({ chatLinks: next })
  return (
    <div className="@container flex min-w-0 flex-col gap-5 text-[13px] [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-offset-2 [&_button:focus-visible]:outline-ring">
      <section className="flex flex-col gap-3">
        <h2 className="text-[17px] font-semibold tracking-tight">Assistant profile</h2>
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-4">
          <button type="button" onClick={() => file.current?.click()} aria-label={draft.avatarUrl ? "Change picture" : "Upload picture"}
            title={draft.avatarUrl ? "Change picture" : "Upload picture"}
            className="group relative mt-2 grid size-16 place-items-center rounded-full bg-cover bg-center text-xl font-semibold text-white"
            style={{ backgroundColor: draft.color, backgroundImage: draft.avatarUrl ? `url("${draft.avatarUrl}")` : undefined }}>
            {!draft.avatarUrl && initial}
            <span className="absolute -right-1 -bottom-1 grid size-7 place-items-center rounded-full border bg-card text-foreground shadow-sm group-hover:text-primary">
              <Camera aria-hidden size={15} />
            </span>
          </button>
          {nameField ?? (
            <Field label="Assistant name">
              <TextInput value={draft.name} onChange={(e) => set({ name: e.target.value })} maxLength={60} className="h-11" />
            </Field>
          )}
        </div>
        <div className="-mt-1 flex flex-wrap items-center gap-x-3 text-[12px] text-muted-foreground">
          <span>Select the profile picture to upload a square image up to 128 KB.</span>
          {draft.avatarUrl && <button type="button" onClick={() => set({ avatarUrl: null })} className="min-h-11 font-medium text-destructive hover:underline">Remove</button>}
          <input ref={file} type="file" hidden accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={async (e) => {
            const picked = e.currentTarget.files?.[0]
            e.currentTarget.value = ""
            if (!picked) return
            try { set({ avatarUrl: await readLookImage(picked) }); setImageError("") } catch (err) { setImageError(err instanceof Error ? err.message : "The picture could not be loaded.") }
          }} />
        </div>
        <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-end gap-3 @min-[400px]:grid-cols-[auto_minmax(0,1fr)_144px]">
          <div className="flex h-11 items-center gap-1" aria-hidden>
            {["bg-white", "bg-zinc-900"].map(bg => (
              <div key={bg} className={cn("grid size-11 place-items-center rounded-[10px] border", bg)}>
                <span className="grid size-8 place-items-center rounded-full bg-cover bg-center font-semibold text-white"
                  style={{ backgroundColor: draft.color, backgroundImage: draft.avatarUrl ? `url("${draft.avatarUrl}")` : undefined,
                    boxShadow: `inset 0 0 0 ${width}px ${stroke}` }}>{!draft.avatarUrl && initial}</span>
              </div>
            ))}
          </div>
          <label className="flex min-w-0 flex-col gap-1.5">
            <span className="flex justify-between gap-1 font-medium">Avatar stroke <span className="shrink-0 tabular-nums text-muted-foreground">{width} px</span></span>
            <input type="range" aria-label="Avatar stroke" min={0} max={4} step={1} value={width} className="h-11 w-full accent-primary"
              onChange={(e) => set({ panel: { ...draft.panel, avatarStrokeWidth: Number(e.target.value) } })} />
          </label>
          <div className="col-span-2 @min-[400px]:col-span-1">
            <LookColor label="Stroke color" value={stroke} onChange={avatarStrokeColor => set({ panel: { ...draft.panel, avatarStrokeColor } })} />
          </div>
        </div>
        {imageError && <p role="alert" className="m-0 text-[12.5px] text-destructive">{imageError}</p>}
      </section>

      <Separator />
      <section className="flex min-w-0 flex-col gap-3">
        <h2 className="text-[17px] font-semibold tracking-tight">Chat panel</h2>
        <LookColor label="Color" value={draft.color} onChange={(color) => set({ color })} />
        <div className="grid gap-3 @min-[275px]:grid-cols-2">
          <LookColor label="Background" value={draft.panel.background} onChange={(background) => set({ panel: { ...draft.panel, background } })} />
          <LookColor label="Border" value={draft.panel.border} onChange={(border) => set({ panel: { ...draft.panel, border } })} />
        </div>
        <div className="grid items-end gap-3 @min-[435px]:grid-cols-[minmax(145px,32%)_1fr]">
          <label className="flex min-w-0 flex-col gap-1.5 font-medium">
            Font
            <select aria-label="Font" value={font} onChange={(e) => set({ panel: { ...draft.panel, font: e.target.value } })}
              className="h-11 w-full rounded-[10px] border border-border-strong bg-card px-3 outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20">
              {legacy && <option disabled value={font}>Saved font (unsupported)</option>}
              <option value="">Default</option>
              {PANEL_FONTS.map((name) => <option key={name}>{name}</option>)}
            </select>
          </label>
          <div className="flex min-h-11 min-w-0 items-center rounded-[10px] bg-muted px-3 py-2 text-[15px] leading-snug"
            style={{ fontFamily: previewFont?.family ?? '"Be Vietnam Pro", Inter, system-ui, -apple-system, "Segoe UI", sans-serif' }}>
            <span className="sr-only">Font preview</span>
            <span className="line-clamp-3 min-w-0 wrap-anywhere">{sample}</span>
          </div>
        </div>
        {legacy && (
          <p role="status" className="m-0 text-[12px] wrap-anywhere">
            “{font}” is unavailable. The chat uses the default font until you choose another. Other edits keep your saved font.
          </p>
        )}
        <label className="-my-1 flex min-h-11 cursor-pointer items-center justify-between gap-3 font-medium">
          Shadow around the chat
          <Switch checked={draft.panel.shadow} onCheckedChange={(shadow) => set({ panel: { ...draft.panel, shadow } })} />
        </label>
      </section>

      <Separator />
      <section className="flex min-w-0 flex-col gap-3">
        <h2 className="text-[17px] font-semibold tracking-tight">Welcome message</h2>
        <Field label="Greeting" hint="Default when no page greeting matches.">
          <textarea onFocus={() => setActivePage(-1)} value={draft.greeting} onChange={(e) => set({ greeting: e.target.value })} rows={3} maxLength={400}
            className="min-h-[60px] max-h-[480px] resize-y rounded-[10px] border border-border-strong bg-card px-3 py-2 text-[13px] outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary/20" />
        </Field>
        <details className="rounded-xl border px-3">
          <summary className="cursor-pointer py-3 font-medium">Page greetings ({rules.pages.length})</summary>
          <div className="flex flex-col gap-3 pb-3">
            <p className="text-xs text-muted-foreground">The most specific path wins. /pricing also matches /pricing/plans. Queries and fragments are ignored.</p>
            {rules.pages.map((page, i) => (
              <div key={i} className="grid min-w-0 gap-2" onFocus={() => setActivePage(i)}>
                <div className="flex gap-1">
                  <TextInput aria-label={`Page path ${i + 1}`} placeholder="/pricing" maxLength={240} value={page.path}
                    onChange={e => editPage(i, { path: e.target.value })} className="h-11 min-w-0 flex-1" />
                  <button type="button" aria-label={`Remove page greeting ${i + 1}`} className="grid size-11 place-items-center rounded-lg hover:bg-muted"
                    onClick={() => { setActivePage(-1); update({ pages: rules.pages.filter((_, j) => i !== j) }) }}><X size={16} /></button>
                </div>
                <textarea aria-label={`Page greeting ${i + 1}`} rows={2} maxLength={400} placeholder="Greeting for this page" value={page.text}
                  onChange={e => editPage(i, { text: e.target.value })} className="min-w-0 resize-y rounded-[10px] border border-border-strong bg-card px-3 py-2" />
              </div>
            ))}
            {rules.pages.length < MAX_GREETING_PAGES && <Btn variant="secondary" className="h-11 self-start"
              onClick={() => update({ pages: [...rules.pages, { path: "", text: "" }] })}><Plus size={15} />Add page greeting</Btn>}
          </div>
        </details>
        <div className="grid gap-3 @min-[350px]:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="font-medium">Greeting bubble stays</span>
            <SelectMenu label="Greeting bubble stays" value={String(draft.greetingSeconds)} options={greetingStayOptions(draft.greetingSeconds)}
              onChange={(value) => set({ greetingSeconds: Number(value) })} className="h-11 w-full" />
            <span className="text-[12px] text-muted-foreground">Visitors can close it sooner.</span>
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="font-medium">Remember dismissal</span>
            <SelectMenu label="Remember dismissal" value={String(rules.rememberMinutes)} className="h-11 w-full"
              options={REMEMBER_MINUTES.map(m => ({ value: String(m), label: !m ? "Off" : m < 60 ? `${m} minutes` : m === 60 ? "1 hour" : `${m / 60} hours` }))}
              onChange={value => update({ rememberMinutes: Number(value) })} />
            <span className="text-xs text-muted-foreground">Across all pages after close or timeout.</span>
          </div>
        </div>
        <details className="rounded-xl border px-3">
          <summary className="cursor-pointer py-3 font-medium">AI notice {rules.notice.trim() ? "· On" : "· Off"}</summary>
          <div className="grid gap-3 pb-3">
            <Field label="Notice" hint="Shown once after the first message is sent. Leave blank to turn off.">
              <textarea value={rules.notice} rows={2} maxLength={300} onChange={e => update({ notice: e.target.value })}
                className="min-w-0 resize-y rounded-[10px] border border-border-strong bg-card px-3 py-2" />
            </Field>
            <Field label="Privacy policy link (optional)">
              <TextInput value={rules.privacyUrl} placeholder="/privacy" maxLength={1024} onChange={e => update({ privacyUrl: e.target.value })} className="h-11" />
            </Field>
          </div>
        </details>
        <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 font-medium">
          Show text beside chat icon
          <Switch aria-label="Show text beside chat icon" checked={draft.showLauncherLabel} onCheckedChange={showLauncherLabel => set({ showLauncherLabel })} />
        </label>
        {draft.showLauncherLabel && <Field label="Chat button text">
          <TextInput value={draft.launcherLabel} onChange={e => set({ launcherLabel: e.target.value })} maxLength={60} className="h-11" />
        </Field>}
        <div className="flex flex-col gap-2 text-[13px]">
          <span className="font-medium">Suggested questions <span className="font-normal text-muted-foreground">(up to {MAX_QUESTIONS})</span></span>
          {draft.questions.map((q, i) => (
            <div key={i} className="flex gap-2">
              <TextInput value={q} onChange={(e) => set({ questions: draft.questions.map((x, j) => (j === i ? e.target.value : x)) })}
                aria-label={`Suggested question ${i + 1}`} maxLength={80} placeholder="A question visitors often ask" className="h-11 flex-1" />
              <button type="button" aria-label={`Remove suggested question ${i + 1}`} onClick={() => set({ questions: draft.questions.filter((_, j) => j !== i) })}
                className="grid size-11 shrink-0 place-items-center rounded-[10px] text-muted-foreground hover:bg-muted"><X className="size-4" aria-hidden /></button>
            </div>
          ))}
          {draft.questions.length < MAX_QUESTIONS && (
            <div><Btn variant="secondary" className="h-11" onClick={() => set({ questions: [...draft.questions, ""] })}><Plus size={15} aria-hidden />Add a question</Btn></div>
          )}
        </div>
      </section>

      <Separator />
      <details className="group -mt-2">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md font-semibold focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
          <Hash aria-hidden size={16} /> Trigger ID
          <ChevronDown aria-hidden size={16} className="ml-auto text-muted-foreground group-open:rotate-180" />
        </summary>
        <div className="flex flex-col gap-3 pt-1">
          <span className="-mt-1 text-[12px] text-muted-foreground">
            Copy a trigger ID, including the #, into a button or link on your website to open chat. Add an optional question for visitors to send.
          </span>
          {links.map((link, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2 @min-[490px]:grid-cols-[minmax(110px,30%)_1fr_auto_auto]">
              <div className="flex h-11 min-w-0 items-center rounded-[10px] border border-border-strong bg-card pl-2.5 focus-within:border-primary">
                <span className="text-muted-foreground" aria-hidden>#</span>
                <input value={link.hash} aria-label={`Trigger ID ${i + 1}`} maxLength={40} placeholder="chat" spellCheck={false}
                  onChange={(e) => setLinks(links.map((x, j) => (j === i ? { ...x, hash: e.target.value.replace(/^#/, "").toLowerCase() } : x)))}
                  className="h-full min-w-0 flex-1 bg-transparent pr-2.5 font-mono text-[13px] outline-none" />
              </div>
              <TextInput value={link.ask} aria-label={`First question for trigger ID ${i + 1}`} maxLength={200} placeholder="First question (optional)"
                onChange={(e) => setLinks(links.map((x, j) => (j === i ? { ...x, ask: e.target.value } : x)))} className="col-span-full row-start-2 h-11 @min-[490px]:col-auto @min-[490px]:row-auto" />
              <Btn variant="secondary" className="h-11" onClick={() => void copy(`link-${i}`, `#${link.hash}`)} disabled={!link.hash}>
                {copied === `link-${i}` ? "Copied ✓" : "Copy ID"}
              </Btn>
              <button type="button" aria-label={`Remove trigger ID ${i + 1}`} onClick={() => setLinks(links.filter((_, j) => j !== i))}
                className="grid size-11 shrink-0 place-items-center rounded-[10px] text-muted-foreground hover:bg-muted"><X className="size-4" aria-hidden /></button>
            </div>
          ))}
          {!links.length && <span className="text-[12px] text-muted-foreground">No trigger IDs. Visitors can open chat with the chat button.</span>}
          {links.length < MAX_CHAT_LINKS && (
            <div><Btn variant="secondary" className="h-11" onClick={() => setLinks([...links, { hash: "", ask: "" }])}><Plus size={15} aria-hidden />Add trigger ID</Btn></div>
          )}
        </div>
      </details>

      {children && <div className="border-t pt-4">{children}</div>}
    </div>
  )
}

/**
 * Save and Discard for the Look form. It sits in the panel's fixed footer, not
 * in the scrolling form, so it is always on screen while there are changes.
 */
export function LookSaveBar({ site, draft, onSave, onDiscard, state, error }: {
  site: Pick<SiteRow, "name" | "accent" | "avatar_url" | "launcher_label" | "greeting" | "suggested_questions" | "greeting_rules" | "greeting_seconds" | "chat_links" | "panel_style">
  draft: LookDraft
  onSave: () => void
  onDiscard: () => void
  state: SaveState
  error?: string
}) {
  const result = lookPatch(site, draft)
  const dirty = lookDirty(site, draft)
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <SaveBarContent state={state} error={error ?? ("error" in result ? result.error : undefined)}>
        <Btn className="h-11" onClick={onSave} disabled={!dirty || state === "saving" || "error" in result}>Save look</Btn>
        <Btn variant="secondary" className="h-11" onClick={onDiscard} disabled={!dirty || state === "saving"}>Discard changes</Btn>
      </SaveBarContent>
    </div>
  )
}

/* ----------------------------------------------------------------- Advanced */

export function AdvancedSection({ cap, onSave, state, error }: {
  /** null: Unlimited. */
  cap: number | null
  onSave: (value: number | null) => void
  state: SaveState
  error?: string
}) {
  const [unlimited, setUnlimited] = React.useState(cap === null)
  const [text, setText] = React.useState(String(cap ?? 5))
  const parsed = parseLimit(unlimited, text)
  const dirty = "value" in parsed ? parsed.value !== cap : true
  const option = (selected: boolean) => cn("flex min-h-11 flex-wrap items-center gap-x-2.5 gap-y-1.5 rounded-[10px] border px-3 py-1.5 text-[13px]",
    selected ? "border-primary bg-primary/5" : "border-border-strong bg-card")
  return (
    <details open className="group rounded-xl border bg-background">
      <summary className="flex min-h-11 cursor-pointer items-center px-3 text-[13px] font-semibold">Daily spending limit</summary>
      <div className="flex flex-col gap-3 border-t p-3">
        <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
          <legend className="mb-1.5 p-0 text-[13px] font-medium">How much may automatic replies spend per day?</legend>
          <label className={cn(option(unlimited), "cursor-pointer")}>
            <input type="radio" name="daily-limit" id={unlimited ? LIMIT_INPUT : undefined} checked={unlimited}
              onChange={() => setUnlimited(true)} className="size-4 cursor-pointer accent-primary" />
            <span className="font-medium">Unlimited</span>
            <span className="text-muted-foreground">Automatic replies never pause for cost.</span>
          </label>
          <div className={option(!unlimited)}>
            <label className="flex cursor-pointer items-center gap-2.5">
              <input type="radio" name="daily-limit" checked={!unlimited} onChange={() => setUnlimited(false)} className="size-4 cursor-pointer accent-primary" />
              <span className="font-medium">Up to</span>
            </label>
            <span className={cn("inline-flex h-9 w-32 items-center gap-1.5 rounded-[8px] border border-border-strong bg-card px-2.5 focus-within:border-primary",
              unlimited && "opacity-50")}>
              <span className="text-muted-foreground">$</span>
              <input id={unlimited ? undefined : LIMIT_INPUT} aria-label="Spend at most this much per day (USD)" value={text} disabled={unlimited}
                onChange={(e) => setText(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal"
                className="w-full bg-transparent text-[13px] outline-none disabled:cursor-not-allowed" />
            </span>
            <span className="text-muted-foreground">per day</span>
          </div>
        </fieldset>
        <SaveBar state={state} error={error ?? ("error" in parsed && dirty && text !== String(cap) ? parsed.error : undefined)}>
          <Btn className="h-11" disabled={!dirty || "error" in parsed || state === "saving"} onClick={() => "value" in parsed && onSave(parsed.value)}>Save limit</Btn>
        </SaveBar>
      </div>
    </details>
  )
}

/** The limit choice in Advanced (the amount, or Unlimited when chosen), focused by the Daily limit card's "Change limit". */
export const LIMIT_INPUT = "daily-limit-input"

/**
 * The assistant's Daily limit card: today's spend against the website's daily
 * limit (the same numbers as Project settings › Usage & limits), and the way
 * to change it.
 */
export function DailyLimitCard({ workspaceId, widgetId, cap, fallbackUsed, onChange }: {
  workspaceId: string
  widgetId: string
  /** null: Unlimited. */
  cap: number | null
  /** Today's spend from the assistant's own load, until the usage arrives. */
  fallbackUsed: number
  /** Opens the limit field; the button hides without it (already there). */
  onChange?: () => void
}) {
  const [usage, setUsage] = React.useState<AssistantUsage["sites"][number] | null>(null)
  const [failed, setFailed] = React.useState(false)
  React.useEffect(() => {
    let live = true
    if (IS_MOCK) return
    loadUsage(workspaceId).then((rows) => {
      if (live) setUsage(rows.flatMap(({ sites }) => sites).find(({ id }) => id === widgetId) ?? null)
    }, () => { if (live) setFailed(true) })
    return () => { live = false }
  }, [workspaceId, widgetId])
  const summary = dailyLimitSummary(usage?.used ?? fallbackUsed, cap, usage?.replies ?? 0)
  return (
    <section aria-label="Daily limit" className="flex flex-col gap-2 rounded-xl border bg-background px-3.5 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <div className="flex min-w-0 flex-[1_1_220px] flex-col">
          <h3 className="m-0 text-[13px] font-semibold">Daily limit</h3>
          <p className="m-0 text-[13px] text-muted-foreground tabular-nums">{failed ? "Today's usage could not be loaded." : summary.line}</p>
        </div>
        {onChange && <Btn variant="secondary" className="h-9 shrink-0" onClick={onChange}>Change limit</Btn>}
      </div>
      {summary.share !== null && !failed && (
        <div role="img" aria-label={`${Math.round(summary.share * 100)}% of the daily limit used`} className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div className={cn("h-full rounded-full", summary.share >= 1 ? "bg-destructive" : "bg-primary")} style={{ width: `${summary.share * 100}%` }} />
        </div>
      )}
      {summary.hint && !failed && <p className="m-0 text-[12px] text-muted-foreground">{summary.hint}</p>}
    </section>
  )
}
