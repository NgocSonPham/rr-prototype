"use client"

// Project settings: General · Members · Usage & limits · AI tools · Danger zone
// (the release shows General, AI tools and Danger zone, see settingsTabs). One tab at a time; the body scrolls inside the view, never the
// page. Every write is checked again by the server.

import * as React from "react"
import { ArrowUpRightIcon, CheckIcon, CopyIcon, GlobeIcon, LinkIcon, LogOutIcon, MailIcon, PlusIcon, ShieldCheckIcon, Trash2Icon, UserMinusIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { useSyncExternalStore } from "react"
import {
  createInvite,
  deleteProject,
  loadUsage,
  removeMember,
  removeProjectLogo,
  revokeInvite,
  saveGeneral,
  setMemberRole,
  uploadProjectLogo,
  useProjectSettings,
  type AssistantUsage,
  type ProjectSettingsData,
} from "@/lib/data/project-settings"
import { rememberWebsiteAgent, waitForWebsiteAgent } from "@/lib/data/website-agents"
import {
  ASSIGNABLE_ROLES,
  PROJECT_LANGUAGES,
  ROLE_HELP,
  ROLE_LABEL,
  canDeleteProject,
  canEditGeneral,
  canManageMembers,
  confirmMatches,
  expiresIn,
  generalDirty,
  generalErrors,
  inviteLink,
  leaveLock,
  memberLock,
  timeZoneOptions,
  validateInviteEmail,
  type AssignableRole,
  type GeneralForm,
  type Member,
  type ProjectLanguage,
} from "@/lib/project-settings"
import { IS_RELEASE, parseSettingsTab, settingsHash, settingsTabs, showsProjectWebsite, type ProjectSettingsTab } from "@/lib/release"
import { useStore } from "@/lib/store"
import { CompanyContext } from "../shell/project-switcher"
import { useCocoWebsites } from "../agent-team/coco-websites-store"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { navigateWebsite } from "./website-agents/routes"
import { usageSentence } from "./website-agents/websites/logic"
import { Btn, Card, CardTitle, Pill, Sub } from "./website-agents/ui"
import { Skeleton, SkeletonList } from "./website-agents/shell/skeleton"
import { ProjectLogo } from "../shell/project-logo"
import { AiToolsTab } from "./project-ai-tools"

const TAB_LABEL: Record<ProjectSettingsTab, string> = {
  general: "General",
  members: "Members",
  usage: "Usage & limits",
  "ai-tools": "AI tools",
  danger: "Danger zone",
}
/** Phone widths: short labels, so the tabs fit without scrolling. */
const TAB_SHORT: Record<ProjectSettingsTab, string> = { general: "General", members: "Members", usage: "Usage", "ai-tools": "AI tools", danger: "Danger zone" }

function subscribe(listener: () => void) {
  window.addEventListener("hashchange", listener)
  window.addEventListener("popstate", listener)
  return () => {
    window.removeEventListener("hashchange", listener)
    window.removeEventListener("popstate", listener)
  }
}

function useSettingsTab(): [ProjectSettingsTab, (t: ProjectSettingsTab) => void] {
  const tab = useSyncExternalStore(subscribe, () => parseSettingsTab(window.location.hash), () => "general" as const)
  return [tab, (t) => { window.location.hash = settingsHash(t) }]
}

const field = "h-11 w-full min-w-0 rounded-[10px] border border-border-strong bg-card px-3 text-[14px] text-foreground outline-none placeholder:text-faint focus:border-primary disabled:bg-muted disabled:text-muted-foreground sm:h-10"

export function ProjectSettingsView() {
  const [tab, setTab] = useSettingsTab()
  const settings = useProjectSettings()
  const data = settings.data
  return (
    <div className="flex h-full min-h-0 flex-col bg-background" data-testid="project-settings">
      <div className="shrink-0 border-b bg-card px-4 pt-4 sm:px-6">
        <div className="mx-auto max-w-[880px]">
          <h1 className={IS_RELEASE ? "m-0 text-[20px] font-semibold" : "m-0 truncate text-[18px] font-semibold tracking-tight text-foreground"}>Project settings</h1>
          <p className="m-0 mt-0.5 h-5 truncate text-[13px] text-muted-foreground">
            {data?.project ? data.project.name : settings.error ? "" : <Skeleton height={13} width={160} className="mt-1" />}
          </p>
          <div role="tablist" aria-label="Project settings" className="-mx-2.5 -mb-px mt-3 flex sm:mx-0 sm:gap-1 overflow-x-auto [scrollbar-width:none]">
            {settingsTabs().map((t) => (
              <button
                key={t}
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={cn(
                  "h-11 shrink-0 border-b-2 px-2.5 text-[13.5px] sm:px-3 font-medium whitespace-nowrap transition-colors",
                  tab === t ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                  t === "danger" && tab !== t && "text-muted-foreground",
                )}
              >
                <span className="sm:hidden">{TAB_SHORT[t]}</span>
                <span className="hidden sm:inline">{TAB_LABEL[t]}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 [scrollbar-width:thin] sm:px-6">
        <div className="mx-auto flex max-w-[880px] flex-col gap-4" role="tabpanel" aria-label={TAB_LABEL[tab]}>
          {settings.error ? (
            <Card>
              <CardTitle>Project settings could not be loaded</CardTitle>
              <Sub>{settings.error} Check your connection and try again.</Sub>
              <div><Btn onClick={settings.reload}>Try again</Btn></div>
            </Card>
          ) : !data ? (
            <Card><SkeletonList rows={4} /></Card>
          ) : !data.project ? (
            <Card>
              <CardTitle>No project yet</CardTitle>
              <Sub>Create a project to set up your first website assistant.</Sub>
              <div><a href="/onboarding?new=1" className="inline-flex h-10 items-center rounded-[10px] bg-primary px-4 text-[13.5px] font-medium text-white">Create a project</a></div>
            </Card>
          ) : tab === "general" ? (
            <GeneralTab data={data} onSaved={settings.reload} />
          ) : tab === "members" ? (
            <MembersTab data={data} reload={settings.reload} />
          ) : tab === "usage" ? (
            <UsageTab workspaceId={data.project.id} editable={canEditGeneral(data.myRole)} />
          ) : tab === "ai-tools" ? (
            <AiToolsTab key={data.project.id} workspaceId={data.project.id} editable={canEditGeneral(data.myRole)} />
          ) : (
            <DangerTab data={data} />
          )}
        </div>
      </div>
    </div>
  )
}

// --- General ---------------------------------------------------------------------------

function GeneralTab({ data, onSaved }: { data: ProjectSettingsData; onSaved: () => void }) {
  const project = data.project!
  const saved: GeneralForm = React.useMemo(() => ({
    name: project.name,
    website: project.website ?? "",
    timeZone: project.timeZone ?? "",
    language: (project.language === "vi" ? "vi" : "en") as ProjectLanguage,
  }), [project])
  const [form, setForm] = React.useState<GeneralForm>(saved)
  const [status, setStatus] = React.useState<{ kind: "idle" | "saving" | "saved" } | { kind: "error"; text: string }>({ kind: "idle" })
  const [zones, setZones] = React.useState<string[]>([])
  React.useEffect(() => {
    const supported = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : []
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the list is only known in the browser
    setZones(timeZoneOptions(saved.timeZone || undefined, supported))
  }, [saved.timeZone])
  const editable = canEditGeneral(data.myRole)
  const errors = generalErrors(form)
  const dirty = generalDirty(saved, form)
  const set = <K extends keyof GeneralForm>(key: K, value: GeneralForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }))
    if (status.kind !== "saving") setStatus({ kind: "idle" })
  }
  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!dirty || Object.keys(errors).length || status.kind === "saving") return
    setStatus({ kind: "saving" })
    const r = await saveGeneral(form)
    if (!r.ok) return setStatus({ kind: "error", text: r.error })
    setStatus({ kind: "saved" })
    onSaved()
  }
  const browserZone = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : ""
  return (
    <form onSubmit={save} className="contents">
      <Card className="gap-4 p-5">
        <div>
          <CardTitle>General</CardTitle>
          <Sub>Your business details. Assistants use the time zone for opening hours and dates.</Sub>
        </div>
        {!editable && <p className="m-0 rounded-lg bg-muted px-3 py-2 text-[13px] text-muted-foreground">Only an owner can change these settings.</p>}
        <LogoField projectId={project.id} name={project.name} logoUrl={project.logoUrl} editable={editable} onSaved={onSaved} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Project name" error={errors.name} htmlFor="ps-name">
            <input id="ps-name" className={field} value={form.name} maxLength={80} disabled={!editable} onChange={(e) => set("name", e.target.value)} />
          </Field>
          {showsProjectWebsite() && (
            <Field label="Website" error={errors.website} htmlFor="ps-website" hint="The site your assistants answer on.">
              <input id="ps-website" className={field} value={form.website} placeholder="https://yourbusiness.com" inputMode="url" disabled={!editable} onChange={(e) => set("website", e.target.value)} />
            </Field>
          )}
          <Field label="Time zone" htmlFor="ps-zone" hint={!form.timeZone && browserZone ? `Not set. Yours is ${browserZone}.` : undefined}>
            <select id="ps-zone" className={field} value={form.timeZone} disabled={!editable} onChange={(e) => set("timeZone", e.target.value)}>
              <option value="">Not set</option>
              {zones.map((z) => <option key={z} value={z}>{z.replaceAll("_", " ")}</option>)}
            </select>
          </Field>
          <Field label="Default language" htmlFor="ps-lang" hint="New assistants start in this language.">
            <select id="ps-lang" className={field} value={form.language} disabled={!editable} onChange={(e) => set("language", e.target.value as ProjectLanguage)}>
              {PROJECT_LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
            </select>
          </Field>
        </div>
        {editable && (
          <div className="flex flex-wrap items-center gap-3 border-t pt-4">
            <Btn type="submit" className="h-10 px-4" disabled={!dirty || Object.keys(errors).length > 0 || status.kind === "saving"}>
              {status.kind === "saving" ? "Saving…" : "Save changes"}
            </Btn>
            {dirty && status.kind !== "saving" && <Btn variant="secondary" className="h-10 px-4" onClick={() => { setForm(saved); setStatus({ kind: "idle" }) }}>Discard</Btn>}
            <span role="status" className="text-[13px]">
              {status.kind === "saved" && !dirty && <span className="inline-flex items-center gap-1 text-success"><CheckIcon className="size-4" /> Saved</span>}
              {status.kind === "error" && <span className="text-destructive">{status.text}</span>}
            </span>
          </div>
        )}
      </Card>
    </form>
  )
}

/** Project logo: upload, change or remove. Saved at once; the top bar and the project list show it. */
function LogoField({ projectId, name, logoUrl, editable, onSaved }: { projectId: string; name: string; logoUrl?: string; editable: boolean; onSaved: () => void }) {
  const file = React.useRef<HTMLInputElement>(null)
  const [busy, setBusy] = React.useState<"upload" | "remove" | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const run = async (kind: "upload" | "remove", write: () => Promise<{ ok: true } | { ok: false; error: string }>) => {
    setBusy(kind)
    setError(null)
    const r = await write()
    setBusy(null)
    if (file.current) file.current.value = ""
    if (!r.ok) return setError(r.error)
    onSaved()
  }
  return (
    <div className="flex flex-wrap items-center gap-3" data-testid="project-logo-field">
      <ProjectLogo name={name} src={logoUrl} size="lg" />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="text-[13px] font-medium">Project logo</span>
        {editable && (
          <div className="flex flex-wrap items-center gap-2">
            <input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" id="ps-logo" aria-label="Project logo file"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void run("upload", () => uploadProjectLogo(projectId, f)) }} />
            <Btn variant="secondary" className="h-9 px-3" disabled={busy !== null} onClick={() => file.current?.click()}>
              {busy === "upload" ? "Uploading…" : logoUrl ? "Change logo" : "Upload logo"}
            </Btn>
            {logoUrl && <Btn variant="secondary" className="h-9 px-3" disabled={busy !== null} onClick={() => void run("remove", () => removeProjectLogo(projectId))}>{busy === "remove" ? "Removing…" : "Remove"}</Btn>}
          </div>
        )}
        <span role={error ? "alert" : undefined} className={cn("text-[12px]", error ? "text-destructive" : "text-faint")}>
          {error ?? (logoUrl ? "Shown in the top bar and the project list." : "PNG, JPG, WebP or GIF, up to 2 MB. Until then the project shows its initials.")}
        </span>
      </div>
    </div>
  )
}

function Field({ label, htmlFor, hint, error, children }: { label: string; htmlFor: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-[13px] font-medium">{label}</label>
      {children}
      <span className={cn("min-h-4 text-[12px]", error ? "text-destructive" : "text-faint")}>{error ?? hint ?? ""}</span>
    </div>
  )
}

// --- Members ---------------------------------------------------------------------------

function MembersTab({ data, reload }: { data: ProjectSettingsData; reload: () => void }) {
  // Optimistic edits on top of the last load; a new load replaces them.
  const [members, setMembers] = React.useState(data.members)
  const [loaded, setLoaded] = React.useState(data.members)
  if (loaded !== data.members) {
    setLoaded(data.members)
    setMembers(data.members)
  }
  const [error, setError] = React.useState<string | null>(null)
  const [removing, setRemoving] = React.useState<Member | null>(null)
  const manage = canManageMembers(data.myRole)

  const changeRole = async (m: Member, role: AssignableRole) => {
    setError(null)
    const before = members
    setMembers((list) => list.map((x) => (x.userId === m.userId ? { ...x, role } : x)))
    const r = await setMemberRole(m.userId, role)
    if (!r.ok) {
      setMembers(before)
      setError(r.error)
    } else reload()
  }

  return (
    <>
      <Card className="gap-0 p-0">
        <div className="flex flex-wrap items-center gap-2 border-b px-5 py-4">
          <div className="min-w-0 flex-1">
            <CardTitle>People</CardTitle>
            <Sub>{members.length === 1 ? "Just you so far." : `${members.length} people can open this project.`}</Sub>
          </div>
        </div>
        {error && <p role="alert" className="m-0 border-b bg-danger-soft px-5 py-2.5 text-[13px] text-destructive">{error}</p>}
        <ul className="m-0 list-none p-0" data-testid="members-list">
          {members.map((m) => {
            const lock = memberLock(m, members, data.myRole)
            return (
              <li key={m.userId} className="flex flex-wrap items-center gap-3 border-b px-5 py-3 last:border-b-0">
                <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-[12px] font-semibold">{(m.name ?? m.email).slice(0, 1).toUpperCase()}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-[14px] font-medium">
                    <span className="truncate">{m.name ?? m.email}</span>
                    {m.isYou && <Pill tone="info">You</Pill>}
                  </span>
                  {m.name && <span className="block truncate text-[12.5px] text-muted-foreground">{m.email}</span>}
                </span>
                {manage && !lock && !m.isYou ? (
                  <>
                    <select aria-label={`Role of ${m.name ?? m.email}`} value={m.role === "admin" ? "member" : m.role} onChange={(e) => void changeRole(m, e.target.value as AssignableRole)} className="h-10 rounded-[10px] border border-border-strong bg-card px-2.5 text-[13.5px]">
                      {ASSIGNABLE_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                    </select>
                    <button onClick={() => setRemoving(m)} aria-label={`Remove ${m.name ?? m.email}`} className="grid size-10 place-items-center rounded-[10px] text-muted-foreground hover:bg-danger-soft hover:text-destructive">
                      <UserMinusIcon className="size-4" />
                    </button>
                  </>
                ) : (
                  <span title={manage && lock ? lock : undefined}><Pill tone={m.role === "owner" ? "info" : "plain"}>{ROLE_LABEL[m.role]}</Pill></span>
                )}
              </li>
            )
          })}
        </ul>
      </Card>

      {manage ? <InviteCard invites={data.invites} reload={reload} /> : (
        <Card>
          <CardTitle>Invite people</CardTitle>
          <Sub>Only an owner can invite people or change roles. Ask an owner of this project.</Sub>
        </Card>
      )}

      <Card className="gap-1.5">
        <CardTitle className="text-[14px]">What each role can do</CardTitle>
        <dl className="m-0 grid gap-1.5 text-[13px] sm:grid-cols-[90px_1fr]">
          {ASSIGNABLE_ROLES.map((r) => (
            <React.Fragment key={r}>
              <dt className="font-medium">{ROLE_LABEL[r]}</dt>
              <dd className="m-0 text-muted-foreground">{ROLE_HELP[r]}</dd>
            </React.Fragment>
          ))}
        </dl>
      </Card>

      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={`Remove ${removing?.name ?? removing?.email ?? ""}?`}
        description="They lose access to this project right away. You can invite them again later."
        action="Remove"
        onConfirm={async () => {
          if (!removing) return null
          const r = await removeMember(removing.userId)
          if (!r.ok) return r.error
          setMembers((list) => list.filter((x) => x.userId !== removing.userId))
          setRemoving(null)
          reload()
          return null
        }}
      />
    </>
  )
}

function InviteCard({ invites, reload }: { invites: ProjectSettingsData["invites"]; reload: () => void }) {
  const [email, setEmail] = React.useState("")
  const [role, setRole] = React.useState<AssignableRole>("member")
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [created, setCreated] = React.useState<{ email: string; link: string } | null>(null)
  const [copied, setCopied] = React.useState(false)
  const [open, setOpen] = React.useState(invites)
  const [loaded, setLoaded] = React.useState(invites)
  if (loaded !== invites) {
    setLoaded(invites)
    setOpen(invites)
  }
  const [now] = React.useState(() => Date.now())

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    const problem = validateInviteEmail(email)
    if (problem) return setError(problem)
    setBusy(true)
    setError(null)
    const r = await createInvite(email, role)
    setBusy(false)
    if (!r.ok) return setError(r.error)
    setCreated({ email: email.trim().toLowerCase(), link: inviteLink(window.location.origin, r.token) })
    setCopied(false)
    setEmail("")
    reload()
  }
  const copy = async () => {
    if (!created) return
    try {
      await navigator.clipboard.writeText(created.link)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }
  const cancel = async (id: string) => {
    const before = open
    setOpen((list) => list.filter((i) => i.id !== id))
    const r = await revokeInvite(id)
    if (!r.ok) {
      setOpen(before)
      setError(r.error)
    }
  }

  return (
    <Card className="gap-3 p-5">
      <div>
        <CardTitle>Invite people</CardTitle>
        <Sub>Create an invite link for one email address. It works once, only for that address, for 7 days.</Sub>
      </div>
      <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row">
        <label className="sr-only" htmlFor="invite-email">Email address</label>
        <input id="invite-email" type="email" autoComplete="off" value={email} onChange={(e) => { setEmail(e.target.value); setError(null) }} placeholder="name@company.com" className={cn(field, "sm:flex-1")} />
        <label className="sr-only" htmlFor="invite-role">Role</label>
        <select id="invite-role" value={role} onChange={(e) => setRole(e.target.value as AssignableRole)} className={cn(field, "sm:w-36")}>
          {ASSIGNABLE_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
        </select>
        <Btn type="submit" className="h-11 px-4 sm:h-10" disabled={busy || !email.trim()}>
          <PlusIcon className="size-4" /> {busy ? "Creating…" : "Create invite"}
        </Btn>
      </form>
      {error && <p role="alert" className="m-0 text-[13px] text-destructive">{error}</p>}
      {created && (
        <div className="flex flex-col gap-2 rounded-[10px] border border-primary/40 bg-primary-soft/50 p-3" data-testid="invite-created">
          <p className="m-0 text-[13px]">Send this link to <b className="font-medium">{created.email}</b>. We don&apos;t email it for you, and it is shown only once.</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input readOnly value={created.link} aria-label="Invite link" onFocus={(e) => e.currentTarget.select()} className={cn(field, "font-mono text-[12.5px] sm:flex-1")} />
            <Btn onClick={() => void copy()} className="h-11 px-4 sm:h-10">
              {copied ? <><CheckIcon className="size-4" /> Copied</> : <><CopyIcon className="size-4" /> Copy link</>}
            </Btn>
            <a href={`mailto:${created.email}?subject=${encodeURIComponent("Join our project")}&body=${encodeURIComponent(`Here is your invite: ${created.link}`)}`} className="inline-flex h-11 items-center justify-center gap-1.5 rounded-[10px] border border-border bg-card px-4 text-[13.5px] font-medium hover:border-border-strong sm:h-10">
              <MailIcon className="size-4" /> Email it
            </a>
          </div>
        </div>
      )}
      <div className="border-t pt-3">
        <p className="m-0 mb-1.5 text-[12px] font-semibold tracking-[0.04em] text-faint uppercase">Waiting to join</p>
        {open.length === 0 ? (
          <p className="m-0 text-[13px] text-muted-foreground">No open invites.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col p-0" data-testid="invites-list">
            {open.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-2 py-1.5">
                <LinkIcon className="size-4 shrink-0 text-faint" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-[13.5px]">{i.email}</span>
                <Pill>{ROLE_LABEL[i.role]}</Pill>
                <span className="text-[12px] text-faint">{expiresIn(i.expiresAt, now)}</span>
                <button onClick={() => void cancel(i.id)} className="h-10 rounded-[10px] px-3 text-[13px] text-muted-foreground hover:bg-accent hover:text-foreground">Cancel</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  )
}

// --- Usage & limits ----------------------------------------------------------------------

export function OperationalQuotasCard({
  orgSlug,
  projectName,
  onOpenWebsiteChat,
}: {
  orgSlug?: string
  projectName?: string
  onOpenWebsiteChat?: () => void
}) {
  const slug = orgSlug ?? "workoptional"
  const websites = useCocoWebsites(slug)
  const connectorsHref = `/${slug}?section=admin-connectors`

  return (
    <div className="space-y-4" data-testid="project-operational-quotas">
      <Card className="gap-0 p-0">
        <div className="border-b px-5 py-4">
          <CardTitle>Operational Quotas &amp; Limits</CardTitle>
          <Sub>
            Count-based daily reply quotas and concurrency limits for{" "}
            {projectName ?? "this project"}. No billing or currency limits are configured here.
          </Sub>
        </div>

        <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-3">
          <div className="rounded-xl border border-border/80 bg-muted/25 p-3.5">
            <div className="text-[11.5px] font-medium text-muted-foreground">
              Automated replies today
            </div>
            <div className="mt-1.5 text-[20px] font-semibold text-foreground tabular-nums">
              142 <span className="text-[13px] font-normal text-muted-foreground">/ 500</span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div className="h-full w-[28%] rounded-full bg-emerald-500" />
            </div>
          </div>

          <div className="rounded-xl border border-border/80 bg-muted/25 p-3.5">
            <div className="text-[11.5px] font-medium text-muted-foreground">
              Parallel workflow runs
            </div>
            <div className="mt-1.5 text-[20px] font-semibold text-foreground tabular-nums">
              2 <span className="text-[13px] font-normal text-muted-foreground">/ 5 max</span>
            </div>
            <p className="mt-1.5 text-[11.5px] text-muted-foreground">
              Queue throttles automatically above cap.
            </p>
          </div>

          <div className="rounded-xl border border-border/80 bg-muted/25 p-3.5">
            <div className="text-[11.5px] font-medium text-muted-foreground">
              External publish guard
            </div>
            <div className="mt-1.5 inline-flex items-center gap-1.5 text-[14px] font-semibold text-emerald-700 dark:text-emerald-400">
              <ShieldCheckIcon className="size-4" aria-hidden="true" />
              GO Approval Active
            </div>
            <p className="mt-1.5 text-[11.5px] text-muted-foreground">
              Every social post and campaign publish requires human GO.
            </p>
          </div>
        </div>
      </Card>

      <Card className="gap-0 p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-4">
          <div>
            <CardTitle>Bound Coco Website Profiles</CardTitle>
            <Sub>Website chat profiles routing visitor chats and consented leads into this project.</Sub>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenWebsiteChat ? (
              <button
                type="button"
                data-testid="quotas-open-website-chat-btn"
                onClick={onOpenWebsiteChat}
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border-strong bg-background px-3 text-[12px] font-medium text-foreground hover:bg-muted"
              >
                Website chat
                <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
              </button>
            ) : (
              <a
                href="#widget"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-border-strong bg-background px-3 text-[12px] font-medium text-foreground hover:bg-muted"
              >
                Website chat
                <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
              </a>
            )}
            <a
              href={connectorsHref}
              data-testid="quotas-open-admin-connectors-link"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-border-strong bg-background px-3 text-[12px] font-medium text-foreground hover:bg-muted"
            >
              Administration → Connectors
              <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>

        <ul className="m-0 list-none divide-y p-0">
          {websites.map((profile) => (
            <li
              key={profile.id}
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className="grid size-8 shrink-0 place-items-center rounded-lg text-white"
                  style={{ backgroundColor: profile.look.accentColor }}
                >
                  <GlobeIcon className="size-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13.5px] font-semibold text-foreground">
                      {profile.name}
                    </span>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10.5px] font-semibold capitalize",
                        profile.status === "live"
                          ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      {profile.status}
                    </span>
                  </div>
                  <p className="m-0 truncate text-[12px] text-muted-foreground">
                    {profile.domains.join(" · ")}
                  </p>
                </div>
              </div>
              <span className="text-[12px] text-muted-foreground tabular-nums">
                Daily reply quota: 500 msgs
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}

function UsageTab({ workspaceId, editable }: { workspaceId: string; editable: boolean }) {
  const companyOrg = React.useContext(CompanyContext)
  const { setView } = useStore()
  const [rows, setRows] = React.useState<AssistantUsage[] | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [opening, setOpening] = React.useState<string | null>(null)
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    if (!IS_RELEASE) return
    let live = true
    loadUsage(workspaceId).then((r) => { if (live) { setRows(r); setError(null) } }, (e: unknown) => { if (live) setError(e instanceof Error ? e.message : "Usage could not be loaded.") })
    return () => { live = false }
  }, [workspaceId, tick])

  if (!IS_RELEASE) {
    const project = companyOrg?.projects.find((p) => p.id === workspaceId)
    return (
      <OperationalQuotasCard
        orgSlug={companyOrg?.slug}
        projectName={project?.name}
        onOpenWebsiteChat={() => setView("widget")}
      />
    )
  }

  const open = async (agentId: string) => {
    setOpening(agentId)
    try {
      await rememberWebsiteAgent(workspaceId, agentId)
      await waitForWebsiteAgent(workspaceId, agentId, 8_000)
      navigateWebsite("website")
    } finally {
      setOpening(null)
    }
  }

  return (
    <Card className="gap-0 p-0">
      <div className="border-b px-5 py-4">
        <CardTitle>Usage & limits</CardTitle>
        <Sub>Each website has a daily spending limit for automatic replies. When it runs out, replies pause until tomorrow.</Sub>
      </div>
      {error ? (
        <div className="flex flex-col items-start gap-2 px-5 py-4">
          <p className="m-0 text-[13px] text-destructive">{error}</p>
          <Btn variant="secondary" onClick={() => setTick((t) => t + 1)}>Try again</Btn>
        </div>
      ) : !rows ? (
        <div className="px-5 py-2"><SkeletonList rows={3} rowHeight={64} /></div>
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-start gap-2 px-5 py-5">
          <p className="m-0 text-[14px] font-medium">No assistants yet</p>
          <Sub>Limits appear here once you create a website assistant and add it to a website.</Sub>
          <Btn onClick={() => navigateWebsite("create")} className="h-10 px-4"><PlusIcon className="size-4" /> New assistant</Btn>
        </div>
      ) : (
        <ul className="m-0 list-none p-0" data-testid="usage-list">
          {rows.map((a) => (
            <li key={a.agentId} className="flex flex-col gap-2 border-b px-5 py-4 last:border-b-0 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="m-0 truncate text-[14px] font-medium">{a.name}</p>
                {a.sites.length === 0 ? (
                  <Sub>Not on a website yet, so nothing is spent.</Sub>
                ) : (
                  a.sites.map((s) => (
                    <p key={s.id} className="m-0 text-[13px] text-muted-foreground"><span className="text-foreground">{s.name}:</span> {usageSentence(s.used, s.cap, s.replies)}</p>
                  ))
                )}
              </div>
              {editable && (
                <Btn variant="secondary" className="h-10 shrink-0 px-4" disabled={opening !== null} onClick={() => void open(a.agentId)}>
                  {opening === a.agentId ? "Opening…" : a.sites.length ? "Change limit" : "Add to a website"}
                </Btn>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

// --- Danger zone -------------------------------------------------------------------------

function DangerTab({ data }: { data: ProjectSettingsData }) {
  const project = data.project!
  const me = data.members.find((m) => m.isYou)
  const leaveReason = leaveLock(data.members, me)
  const [leaving, setLeaving] = React.useState(false)
  const [deleting, setDeleting] = React.useState(false)
  const owner = canDeleteProject(data.myRole)
  return (
    <>
      <Card className="gap-0 border-destructive/30 p-0">
        <div className={cn("flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center", owner && "border-b")}>
          <div className="min-w-0 flex-1">
            <CardTitle>Leave project</CardTitle>
            <Sub>{leaveReason ?? "You lose access to this project. An owner can invite you again."}</Sub>
          </div>
          <Btn variant="secondary" className="h-10 shrink-0 px-4" disabled={!!leaveReason} onClick={() => setLeaving(true)}>
            <LogOutIcon className="size-4" /> Leave project
          </Btn>
        </div>
        {/* Only an owner deletes the project; everyone else sees Leave project alone. */}
        {owner && (
          <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <CardTitle>Delete project</CardTitle>
              <Sub>Deletes the project, its assistants, conversations and knowledge for everyone. This cannot be undone.</Sub>
            </div>
            <button onClick={() => setDeleting(true)} className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-[10px] bg-destructive px-4 text-[13.5px] font-medium text-white hover:opacity-90">
              <Trash2Icon className="size-4" /> Delete project
            </button>
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={leaving}
        onOpenChange={setLeaving}
        title={`Leave ${project.name}?`}
        description="You lose access right away. If you have other projects, the app opens one of them."
        action="Leave project"
        onConfirm={async () => {
          if (!me) return "Your membership could not be read."
          const r = await removeMember(me.userId)
          if (!r.ok) return r.error
          window.location.replace("/")
          return null
        }}
      />
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete ${project.name}?`}
        description="Every assistant, conversation, knowledge item and member of this project is removed. This cannot be undone."
        action="Delete forever"
        confirmText={project.name}
        onConfirm={async (typed) => {
          const r = await deleteProject(typed)
          if (!r.ok) return r.error
          window.location.replace("/")
          return null
        }}
      />
    </>
  )
}

type ConfirmProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  action: string
  confirmText?: string
  onConfirm: (typed: string) => Promise<string | null>
}

/** A confirm dialog; with `confirmText`, the person types it first. Its state starts fresh each time it opens. */
function ConfirmDialog(props: ConfirmProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      {props.open && <ConfirmBody {...props} />}
    </Dialog>
  )
}

/** onConfirm returns an error to show, or null. */
function ConfirmBody({ onOpenChange, title, description, action, confirmText, onConfirm }: ConfirmProps) {
  const [typed, setTyped] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const ready = confirmText === undefined || confirmMatches(typed, confirmText)
  const run = async () => {
    if (!ready || busy) return
    setBusy(true)
    setError(null)
    const problem = await onConfirm(typed)
    setBusy(false)
    if (problem) setError(problem)
  }
  return (
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle className="text-[17px]">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {confirmText !== undefined && (
          <label className="flex flex-col gap-1.5 text-[13px]">
            <span>Type <b className="font-semibold">{confirmText}</b> to confirm</span>
            <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" aria-label="Project name" className={field} />
          </label>
        )}
        {error && <p role="alert" className="m-0 text-[13px] text-destructive">{error}</p>}
        <DialogFooter>
          <Btn variant="secondary" className="h-10 px-4" onClick={() => onOpenChange(false)}>Cancel</Btn>
          <button onClick={() => void run()} disabled={!ready || busy} className="inline-flex h-10 items-center justify-center rounded-[10px] bg-destructive px-4 text-[13.5px] font-medium text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? "Working…" : action}
          </button>
        </DialogFooter>
      </DialogContent>
  )
}
