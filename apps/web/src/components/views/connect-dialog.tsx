"use client"

// The connect / manage modal of one platform (LinkedIn, Facebook, Google
// Drive). It first says what the crew can and cannot do with the platform,
// lets the member tick capabilities (each maps to OAuth scopes), then posts to
// /api/connect/<provider>/start. Connected accounts get Reconnect and
// Disconnect; "For developers: use your own <Provider> app" saves the workspace's own app keys
// (or a Facebook Page token). Saved values never come back to the browser.

import * as React from "react"
import {
  AlertTriangleIcon,
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  ExternalLinkIcon,
  HandIcon,
  KeyRoundIcon,
  Loader2Icon,
  ShieldCheckIcon,
  XIcon,
} from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Checkbox } from "@/components/ui/checkbox"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { PROVIDERS_INFO, connectErrorText, type Capability, type ConsoleLink, type ConnectProvider } from "@/lib/connect/catalog"
import { disconnectConnection, removeOwnKeys, saveOwnKeys, startConnect } from "@/lib/connect/client"
import type { CredentialKind } from "@/lib/connect/keys"
import { STATE_LABEL, savedLabel, type ProviderCard, type SavedCredential } from "@/lib/connect/view"
import { DrivePicker } from "./drive-picker"

export type ConnectDialogProps = {
  card: ProviderCard
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Saved own keys of the workspace (metadata only). */
  credentials: SavedCredential[]
  redirectUri: string | null
  workspaceId: string | null
  /** Mock mode: nothing to connect to. */
  demo: boolean
  /** Open with "For developers: use your own app" expanded (also automatic in "Setup needed"). */
  advancedFirst?: boolean
  /** Where the OAuth flow comes back to (onboarding's connect step or Connections). */
  returnTo?: "connections" | "onboarding"
  onChanged: () => void
}

export function ProviderMark({ provider, className }: { provider: ConnectProvider; className?: string }) {
  const m = {
    linkedin: { t: "in", c: "bg-[#0a66c2] text-white" },
    facebook: { t: "f", c: "bg-[#1877f2] text-white" },
    google: { t: "G", c: "border bg-background text-[#1a73e8]" },
  }[provider]
  return <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg text-[15px] font-bold", m.c, className)} aria-hidden>{m.t}</span>
}

export function ConnectDialog(props: ConnectDialogProps) {
  const { card, open, onOpenChange, demo } = props
  const info = PROVIDERS_INFO[card.provider]
  const connected = card.accounts.length > 0
  // Mounted fresh each time it opens (see ConnectionsView). Reconnect keeps what
  // the accounts may do now; a first connect starts from the defaults.
  const [picked, setPicked] = React.useState<string[]>(() => {
    const current = card.capabilities.filter((id) => info.capabilities.some((c) => c.id === id && c.available))
    return current.length ? [...new Set([...current, ...required(info.capabilities)])] : info.capabilities.filter((c) => c.available && c.defaultOn).map((c) => c.id)
  })
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [advanced, setAdvanced] = React.useState(Boolean(props.advancedFirst) || card.state === "setup_needed")

  const toggle = (id: string, on: boolean) => setPicked((p) => (on ? [...new Set([...p, id])] : p.filter((x) => x !== id)))
  const optional = info.capabilities.filter((c) => c.available && c.scopes.length > 0)
  const nothingPicked = optional.length > 0 && !optional.some((c) => picked.includes(c.id))

  async function onContinue() {
    if (demo) {
      setError("This is the demo data. Connecting works in the live app, signed in to your project.")
      return
    }
    setBusy(true)
    setError(null)
    const failed = await startConnect(card.provider, picked, props.workspaceId ?? undefined, props.returnTo)
    if (failed) {
      setBusy(false)
      setError(connectErrorText(failed))
    }
    // Otherwise the browser is on its way to the provider.
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[640px]">
        <DialogHeader className="border-b px-5 py-4 text-left">
          <div className="flex items-center gap-3 pr-6">
            <ProviderMark provider={card.provider} />
            <div className="min-w-0">
              <DialogTitle className="text-[16px]">{connected ? `Manage ${info.name}` : `Connect ${info.name}`}</DialogTitle>
              <DialogDescription className="text-[12.5px]">Connect {info.account}. {STATE_LABEL[card.state]}.</DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="@container min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {connected && <Accounts card={card} demo={demo} onChanged={props.onChanged} />}
          {connected && card.provider === "google" && card.capabilities.includes("drive_read") && (
            <DrivePicker workspaceId={props.workspaceId} chooseCampaign demo={demo} />
          )}
          {card.pastedPageToken && !connected && (
            <p className="mb-4 rounded-lg border bg-muted/40 px-3 py-2 text-[12.5px]">
              Zip posts with the Page token saved under <b>For developers</b>. Connect with Facebook to also read insights and comments.
            </p>
          )}

          <h3 className="text-[13.5px] font-semibold">What the crew can do with {info.name}</h3>
          <p className="mt-0.5 text-[12.5px] text-muted-foreground">Tick what the crew may do. Fewer is safer; you can change it later by reconnecting.</p>
          <div className="mt-3 grid gap-3 @lg:grid-cols-2">
            {(["analyze", "manage"] as const).map((group) => {
              const caps = info.capabilities.filter((c) => c.group === group)
              if (caps.length === 0) return null
              return (
                <section key={group} className="rounded-xl border">
                  <h4 className="border-b px-3 py-2 text-[11.5px] font-semibold tracking-wide text-faint uppercase">{group === "analyze" ? "Analyze" : "Manage"}</h4>
                  <ul className="divide-y">
                    {caps.map((c) => (
                      <CapabilityRow key={c.id} cap={c} checked={picked.includes(c.id)} onChange={(on) => toggle(c.id, on)} granted={card.capabilities.includes(c.id)} connected={connected} />
                    ))}
                  </ul>
                </section>
              )
            })}
          </div>

          {info.manual.length > 0 && (
            <ul className="mt-3 space-y-2">
              {info.manual.map((m) => (
                <li key={m.label} className="flex gap-2.5 rounded-xl border border-dashed px-3 py-2.5">
                  <HandIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 text-[12.5px]">
                    <div className="font-medium">{m.label} <span className="ml-1 rounded-full bg-muted px-1.5 py-px text-[11px] font-medium text-muted-foreground">You post by hand</span></div>
                    <p className="text-muted-foreground">{m.detail} <span className="text-faint">({m.agents.join(", ")})</span></p>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <h3 className="mt-5 text-[13.5px] font-semibold">What the crew will not do</h3>
          <ul className="mt-2 space-y-1.5">
            {info.wontDo.map((w) => (
              <li key={w} className="flex gap-2 text-[12.5px] text-muted-foreground"><XIcon className="mt-0.5 size-3.5 shrink-0 text-destructive" />{w}</li>
            ))}
          </ul>

          {!card.ready && !demo && (
            <div className="mt-4 flex gap-2 rounded-lg border border-warning/40 bg-warning-soft px-3 py-2.5 text-[12.5px]">
              <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-warning" />
              <p>
                <b>Setup needed:</b> the app owner must add the {info.name} app keys to the server, or a member can add the project&apos;s own keys under <b>For developers</b> below.
              </p>
            </div>
          )}

          <OwnKeys {...props} open={advanced} onToggle={() => setAdvanced((a) => !a)} />
        </div>

        <div className="border-t px-5 py-3">
          {error && <p role="alert" className="mb-2 text-[12.5px] text-destructive">{error}</p>}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
            <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground sm:mr-auto"><ShieldCheckIcon className="size-3.5 text-success" />We never post without your approval.</p>
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button size="sm" disabled={busy || nothingPicked || (!card.ready && !demo)} onClick={onContinue}>
              {busy && <Loader2Icon className="animate-spin" />}
              {connected ? `Reconnect with ${info.name}` : `Continue to ${info.name}`}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** Capabilities with no scope of their own (identity) are always on. */
function required(caps: Capability[]): string[] {
  return caps.filter((c) => c.available && c.scopes.length === 0).map((c) => c.id)
}

function CapabilityRow({ cap, checked, onChange, granted, connected }: { cap: Capability; checked: boolean; onChange: (on: boolean) => void; granted: boolean; connected: boolean }) {
  const always = cap.available && cap.scopes.length === 0
  const id = `cap-${cap.id}`
  return (
    <li className={cn("flex gap-2.5 px-3 py-2.5", !cap.available && "opacity-70")}>
      <Checkbox id={id} className="mt-0.5" checked={cap.available && (checked || always)} disabled={!cap.available || always} onCheckedChange={(v) => onChange(v === true)} />
      <div className="min-w-0 text-[12.5px]">
        <label htmlFor={id} className="font-medium">{cap.label}</label>
        <p className="text-muted-foreground">{cap.detail}</p>
        <div className="mt-1 flex flex-wrap items-center gap-1">
          {cap.agents.map((a) => <span key={a} className="rounded-full bg-muted px-1.5 py-px text-[11px] font-medium">{a}</span>)}
          {cap.approval && cap.available && <span className="rounded-full bg-success-soft px-1.5 py-px text-[11px] font-medium text-success">Always waits for your approval</span>}
          {!cap.available && <span className="rounded-full bg-muted px-1.5 py-px text-[11px] text-muted-foreground">{cap.note ?? "Coming later"}</span>}
          {connected && cap.available && (
            <span className={cn("text-[11px]", granted ? "text-success" : "font-medium text-warning")}>{granted ? "· granted" : "· Reconnect to turn on"}</span>
          )}
        </div>
        {cap.available && cap.note && <p className="mt-1 text-[11.5px] text-faint">{cap.note}</p>}
      </div>
    </li>
  )
}

function Accounts({ card, demo, onChanged }: { card: ProviderCard; demo: boolean; onChanged: () => void }) {
  const info = PROVIDERS_INFO[card.provider]
  const [confirm, setConfirm] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  async function onDisconnect(id: string) {
    if (demo) return setError("This is the demo data: nothing to disconnect.")
    setBusy(true)
    setError(null)
    const r = await disconnectConnection(card.provider, id)
    setBusy(false)
    if (!r.ok) return setError(connectErrorText(r.error))
    setConfirm(null)
    onChanged()
  }

  return (
    <section className="mb-5">
      <h3 className="text-[13.5px] font-semibold">Connected {card.accounts.length > 1 ? "accounts" : "account"}</h3>
      <ul className="mt-2 divide-y rounded-xl border">
        {card.accounts.map((a) => (
          <li key={a.id} className="px-3 py-2.5">
            <div className="flex items-center gap-2.5">
              {a.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={a.avatarUrl} alt="" className="size-8 shrink-0 rounded-full object-cover" referrerPolicy="no-referrer" />
              ) : (
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-[12px] font-semibold">{a.name.slice(0, 1)}</span>
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium">{a.name}</div>
                <div className="truncate text-[12px] text-muted-foreground">{[a.sub, STATE_LABEL[a.status]].filter(Boolean).join(" · ")}</div>
              </div>
              {confirm === a.id ? null : (
                <Button variant="ghost" size="xs" className="text-destructive" onClick={() => setConfirm(a.id)}>Disconnect</Button>
              )}
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1 pl-[42px]">
              {a.capabilities.map((id) => {
                const c = info.capabilities.find((x) => x.id === id)
                return c ? <span key={id} className="inline-flex items-center gap-0.5 rounded-full bg-muted px-1.5 py-px text-[11px]"><CheckIcon className="size-3 text-success" />{c.label}</span> : null
              })}
            </div>
            {a.daysLeft !== null && (
              <p className={cn("mt-1.5 pl-[42px] text-[12px]", a.daysLeft <= info.warnDays ? "text-warning" : "text-muted-foreground")}>
                {a.daysLeft === 0 ? `Expired: reconnect ${info.name} to keep posting.` : `${info.name} asks you to reconnect every ${info.tokenDays ?? 60} days: ${a.daysLeft} days left.`}
              </p>
            )}
            {confirm === a.id && (
              <div className="mt-2 ml-[42px] rounded-lg border border-destructive/30 bg-danger-soft px-3 py-2 text-[12.5px]">
                <p>Disconnect <b>{a.name}</b>? The crew stops using it right away and we delete its token. Posts waiting in the Inbox for this account will not go out.</p>
                <div className="mt-2 flex justify-end gap-2">
                  <Button variant="outline" size="xs" onClick={() => setConfirm(null)} disabled={busy}>Keep it</Button>
                  <Button variant="destructive" size="xs" onClick={() => onDisconnect(a.id)} disabled={busy}>{busy && <Loader2Icon className="animate-spin" />}Disconnect</Button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="mt-2 text-[12.5px] text-destructive">{error}</p>}
    </section>
  )
}

type KeyField = { name: string; label: string; placeholder: string; hint?: string }

function OwnKeys(props: ConnectDialogProps & { open: boolean; onToggle: () => void }) {
  const { card, credentials, open, onToggle } = props
  const info = PROVIDERS_INFO[card.provider]
  const kinds: { kind: CredentialKind; title: string; help: string; links: ConsoleLink[]; fields: KeyField[] }[] = [
    {
      kind: "oauth_app",
      title: `Your own ${info.name} app`,
      help: info.byo.oauthApp.help,
      links: info.byo.oauthApp.links,
      fields: [
        { name: "client_id", label: info.byo.oauthApp.idLabel, placeholder: info.byo.oauthApp.idLabel },
        { name: "client_secret", label: info.byo.oauthApp.secretLabel, placeholder: info.byo.oauthApp.secretLabel },
      ],
    },
    ...(info.byo.pageToken
      ? [
          {
            kind: "page_token" as const,
            title: "Or a Page access token",
            help: info.byo.pageToken.help,
            links: info.byo.pageToken.links,
            fields: [
              { name: "page_id", label: "Page ID", placeholder: "Page ID", hint: info.byo.pageToken.pageIdHint },
              { name: "page_token", label: "Page access token", placeholder: "Page access token" },
            ],
          },
        ]
      : []),
  ]
  return (
    <section className="mt-5 rounded-xl border">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-[13px] font-medium">
        <KeyRoundIcon className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0">
          <span className="block">For developers: use your own {info.name} app</span>
          <span className="block text-[12px] font-normal text-muted-foreground">Most people don&apos;t need this.</span>
        </span>
        <ChevronDownIcon className={cn("ml-auto size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="space-y-4 border-t px-3 py-3">
          <p className="text-[12px] text-muted-foreground">
            Keys are encrypted on our server and never shown again, not even to you. Only this project uses them; they take priority over the app&apos;s own keys.
          </p>
          {props.redirectUri && (
            <div className="text-[12px]">
              <div className="text-muted-foreground">Redirect URL to add in your {info.name} app:</div>
              <CopyLine value={props.redirectUri} />
              <div className="mt-1 text-muted-foreground">{info.byo.redirectHint}</div>
            </div>
          )}
          {kinds.map((k) => (
            <KeyForm key={k.kind} {...props} kind={k.kind} title={k.title} help={k.help} links={k.links} fields={k.fields} saved={credentials.find((c) => c.provider === card.provider && c.kind === k.kind) ?? null} />
          ))}
        </div>
      )}
    </section>
  )
}

function CopyLine({ value }: { value: string }) {
  const [copied, setCopied] = React.useState(false)
  return (
    <div className="mt-1 flex items-center gap-1.5">
      <code className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1 font-mono text-[11.5px]">{value}</code>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label="Copy"
        onClick={() => {
          void navigator.clipboard?.writeText(value).then(() => setCopied(true))
          window.setTimeout(() => setCopied(false), 1500)
        }}
      >
        {copied ? <CheckIcon /> : <CopyIcon />}
      </Button>
    </div>
  )
}

/** Links to the provider's developer console, each in a new tab. */
function ConsoleLinks({ links }: { links: ConsoleLink[] }) {
  if (links.length === 0) return null
  return (
    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[12px]">
      {links.map((l) => (
        <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
          {l.label}
          <ExternalLinkIcon className="size-3" />
        </a>
      ))}
    </div>
  )
}

function KeyForm(props: ConnectDialogProps & { kind: CredentialKind; title: string; help: string; links: ConsoleLink[]; fields: KeyField[]; saved: SavedCredential | null }) {
  const { card, kind, saved, demo } = props
  const [editing, setEditing] = React.useState(false)
  const [values, setValues] = React.useState<Record<string, string>>({})
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<{ field?: string; text: string } | null>(null)
  const showForm = !saved || editing

  const reset = () => {
    setValues({})
    setEditing(false)
    setError(null)
  }

  async function onSave(e: React.FormEvent) {
    e.preventDefault()
    if (demo) return setError({ text: "This is the demo data: keys are saved in the live app." })
    setBusy(true)
    setError(null)
    const r = await saveOwnKeys(card.provider, kind, values, props.workspaceId ?? undefined)
    setBusy(false)
    if (!r.ok) {
      return setError({ ...(r.field ? { field: r.field } : {}), text: r.message ?? connectErrorText(r.error) })
    }
    reset()
    props.onChanged()
  }

  async function onRemove() {
    if (demo) return
    setBusy(true)
    const r = await removeOwnKeys(card.provider, kind, props.workspaceId ?? undefined)
    setBusy(false)
    if (!r.ok) return setError({ text: connectErrorText(r.error) })
    reset()
    props.onChanged()
  }

  return (
    <div>
      <div className="text-[12.5px] font-medium">{props.title}</div>
      <p className="text-[12px] text-muted-foreground">{props.help}</p>
      <ConsoleLinks links={props.links} />
      {saved && !editing && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-muted/50 px-2.5 py-2 text-[12px]">
          <CheckIcon className="size-3.5 text-success" />
          <span><b>Set</b> · {savedLabel(saved)}</span>
          <span className="ml-auto flex gap-1.5">
            <Button variant="outline" size="xs" onClick={() => setEditing(true)} disabled={busy}>Replace</Button>
            <Button variant="ghost" size="xs" className="text-destructive" onClick={onRemove} disabled={busy}>Remove</Button>
          </span>
        </div>
      )}
      {showForm && (
        <form onSubmit={onSave} className="mt-2 grid gap-2 @md:grid-cols-2" autoComplete="off">
          {props.fields.map((f) => (
            <div key={f.name} className="grid gap-1">
              <Label htmlFor={`${kind}-${f.name}`} className="text-[12px]">{f.label}</Label>
              <Input
                id={`${kind}-${f.name}`}
                type="password"
                autoComplete="new-password"
                spellCheck={false}
                placeholder={f.placeholder}
                value={values[f.name] ?? ""}
                aria-invalid={error?.field === f.name || undefined}
                onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
                className="h-8 text-[12.5px]"
              />
              {f.hint && <span className="text-[11.5px] text-muted-foreground">{f.hint}</span>}
            </div>
          ))}
          {error && <p role="alert" className="text-[12px] text-destructive @md:col-span-2">{error.text}</p>}
          <div className="flex justify-end gap-2 @md:col-span-2">
            {editing && <Button type="button" variant="ghost" size="xs" onClick={reset}>Cancel</Button>}
            <Button type="submit" size="xs" disabled={busy || props.fields.some((f) => !(values[f.name] ?? "").trim())}>
              {busy && <Loader2Icon className="animate-spin" />}Save keys
            </Button>
          </div>
        </form>
      )}
      {!showForm && error && <p role="alert" className="mt-1 text-[12px] text-destructive">{error.text}</p>}
    </div>
  )
}
