"use client"

// One lead, compact: a header (back, who they are, email with copy, status,
// a menu with Delete) and a meta line with their chats; then Details and Tags
// on the left and their website chats (Activity) on the right, each with a
// link to open it in Conversations. Stacks to one column on a phone.

import * as React from "react"
import { ArrowLeftIcon, CheckIcon, ChevronRightIcon, CopyIcon, EllipsisIcon, MessagesSquareIcon, Trash2Icon, XIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { formatDate, formatDateTime } from "@/lib/time"
import { demoContacts } from "@/lib/data/widget"
import { getClient, IS_MOCK } from "@/lib/data/client"
import { IS_RELEASE } from "@/lib/release"
import { clearPinScreenContext, publishPinScreenContext } from "@/lib/pin-widget"
import { deriveLeadSmartIntel } from "@/lib/project-os"
import { CompanyContext } from "@/components/shell/project-switcher"
import { LeadSmartDossierCard } from "@/components/project-os/lead-smart-intel-card"
import {
  assistantLabel,
  cleanTags,
  LEAD_STAGE_LABEL,
  LEAD_STAGES,
  readLeadConsent,
  readLeadConversations,
  type LeadConversation,
  type LeadStage,
  type ProjectDirectory,
  type ProjectLead,
} from "@/lib/data/project-crm"
import { AgentAvatar } from "@/components/agent-avatar"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "../website-agents/shell/skeleton"
import { Btn, Pill } from "../website-agents/ui"
import { useCopy } from "../website-agents/websites/shared"
import { formatAgo, previewText } from "../website-agents/conversations/logic"
import { conversationsHash } from "../conversations/route"
import { goTo, StageChip } from "./lead-ui"
import { changeLead, removeLeads } from "./use-leads"

const STATUS_LABEL: Record<string, string> = { open: "Assistant answering", needs_human: "Taken over", closed: "Done" }
const ICON_BTN = "inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"

export function LeadProfile({ lead, loading, workspaceId, directory, canWrite, onChanged }: {
  lead?: ProjectLead
  loading: boolean
  workspaceId?: string
  directory: ProjectDirectory
  canWrite: boolean
  onChanged: () => void
}) {
  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-background [scrollbar-width:thin]" data-testid="lead-profile">
      {lead ? <Profile key={lead.id} lead={lead} workspaceId={workspaceId} directory={directory} canWrite={canWrite} onChanged={onChanged} />
        : (
          <div className="flex flex-col gap-3 px-4 py-4 md:px-6">
            <BackLink />
            {loading ? <Skeleton height={240} className="rounded-xl" />
              : <p role="alert" className="m-0 text-[13.5px]">This lead was not found. It may have been deleted. <a href="#leads" className="text-primary hover:underline">See all leads</a></p>}
          </div>
        )}
    </div>
  )
}

function BackLink() {
  return (
    <a href="#leads" title="All leads" aria-label="All leads" className={ICON_BTN}>
      <ArrowLeftIcon className="size-4" aria-hidden />
    </a>
  )
}

function Profile({ lead, workspaceId, directory, canWrite, onChanged }: {
  lead: ProjectLead
  workspaceId?: string
  directory: ProjectDirectory
  canWrite: boolean
  onChanged: () => void
}) {
  const companyOrg = React.useContext(CompanyContext)
  const [busy, setBusy] = React.useState<string>()
  const [error, setError] = React.useState<string>()
  const [confirmDelete, setConfirmDelete] = React.useState(false)
  const chats = useLeadConversations(workspaceId, lead)
  const consent = useLeadConsent(lead.id)
  const { copied, copy } = useCopy()
  const assistant = lead.agentId || lead.source === "Website chat" ? assistantLabel({ agentId: lead.agentId }, directory.assistants) : undefined
  const site = lead.widgetId ? directory.sites.find((s) => s.id === lead.widgetId)?.label : undefined
  const title = lead.name || lead.email
  const smartIntel = React.useMemo(
    () =>
      IS_RELEASE
        ? null
        : deriveLeadSmartIntel({
            email: lead.email,
            name: lead.name,
            source: lead.source,
            note: lead.tags.join(" "),
            createdAt: consent ?? lead.createdAt,
          }),
    [consent, lead.createdAt, lead.email, lead.name, lead.source, lead.tags],
  )

  React.useEffect(() => {
    if (IS_RELEASE || !smartIntel) return
    publishPinScreenContext({
      section: "Project Lead Profile",
      entityId: lead.id,
      entityTitle: title,
      summary: `${title} (${lead.email}) · ICP ${smartIntel.icpScore} · ${smartIntel.intentSignal}.`,
      highlights: [`ICP ${smartIntel.icpScore}`, smartIntel.intentSignal],
    })
    return () => clearPinScreenContext()
  }, [lead.email, lead.id, smartIntel, title])
  const last = chats.list[0]
  // Deleting a conversation clears the link, including on an existing lead
  // that later shared its email in chat. There is no deletion reason.
  const missingChat = !lead.conversationId && (lead.source === "Website chat" || !!lead.widgetId)

  async function save(what: string, run: () => Promise<void>) {
    setBusy(what)
    setError(undefined)
    try {
      await run()
      onChanged()
      return true
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "That did not work. Try again.")
      return false
    } finally {
      setBusy(undefined)
    }
  }

  const meta = [
    `Added ${formatDate(lead.createdAt)}`,
    chats.loading ? null : `${chats.list.length} ${chats.list.length === 1 ? "chat" : "chats"}`,
    last ? `last chat ${formatDate(last.last_message_at)}` : null,
  ].filter(Boolean).join(" · ")

  const copyButton = (
    <button type="button" onClick={() => void copy("email", lead.email)} title="Copy email" aria-label={copied === "email" ? "Email copied" : "Copy email"}
      className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary">
      {copied === "email" ? <CheckIcon className="size-3.5 text-success" aria-hidden /> : <CopyIcon className="size-3.5" aria-hidden />}
    </button>
  )

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-4 py-4 md:px-6">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <BackLink />
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft text-[16px] font-semibold text-primary uppercase" aria-hidden>
          {Array.from(title)[0]}
        </span>
        <div className="min-w-0 flex-1 basis-[14rem]">
          <div className="flex min-w-0 items-center gap-1">
            <h1 className="m-0 truncate text-[17px] leading-6 font-semibold" title={title}>{title}</h1>
            {!lead.name && copyButton}
          </div>
          {/* One line from sm up; on a phone the meta takes its own line. */}
          <p className="m-0 flex min-w-0 flex-wrap items-center gap-x-1 text-[13px] text-muted-foreground">
            {lead.name && (
              <>
                <span className="flex min-w-0 max-w-full items-center gap-1">
                  <a href={`mailto:${lead.email}`} className="min-w-0 truncate hover:text-foreground hover:underline">{lead.email}</a>
                  {copyButton}
                </span>
                <span aria-hidden className="mr-0.5 max-sm:hidden">·</span>
              </>
            )}
            <span className="min-w-0 truncate max-sm:basis-full">{meta}</span>
          </p>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {canWrite ? (
            <select
              aria-label="Status"
              value={lead.stage}
              disabled={Boolean(busy)}
              onChange={(event) => void save("stage", () => changeLead(lead.id, { stage: event.target.value as LeadStage }))}
              className="h-8 rounded-lg border border-border-strong bg-card px-2 text-[13px] font-medium outline-none focus:border-primary"
            >
              {LEAD_STAGES.map((stage) => <option key={stage} value={stage}>{LEAD_STAGE_LABEL[stage]}</option>)}
            </select>
          ) : <StageChip stage={lead.stage} />}
          {canWrite && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild disabled={Boolean(busy)}>
                <button type="button" aria-label="More actions" title="More actions" className={ICON_BTN}><EllipsisIcon className="size-4" aria-hidden /></button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="rounded-xl p-1.5">
                <DropdownMenuItem variant="destructive" onSelect={() => setConfirmDelete(true)} className="min-h-10 rounded-lg px-3">
                  <Trash2Icon className="size-4" aria-hidden />Delete lead
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </header>

      {error && <p role="alert" className="m-0 text-[13px] text-destructive">{error}</p>}

      <div className="grid items-start gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          {IS_MOCK && <Card title="Notes">
            <textarea aria-label="Lead notes" className="block min-h-28 w-full resize-y p-4 text-sm"
              defaultValue={localStorage.getItem(`wo.notes.${workspaceId}.${lead.id}`) ?? demoContacts.find(c => c.name === lead.name)?.question ?? ""}
              onChange={event => localStorage.setItem(`wo.notes.${workspaceId}.${lead.id}`,event.target.value)} />
          </Card>}
          <Card title="Details">
            <dl className="m-0 grid grid-cols-[88px_minmax(0,1fr)] gap-x-3 gap-y-2 px-4 py-3 text-[13px]">
              <dt className="text-muted-foreground">Source</dt>
              <dd className="m-0 truncate">{lead.source || "Unknown"}</dd>
              <dt className="text-muted-foreground">Website</dt>
              <dd className="m-0 truncate">{site ?? "—"}</dd>
              <dt className="text-muted-foreground">Assistant</dt>
              <dd className={cn("m-0 flex min-w-0 items-center gap-1.5", assistant?.deleted && "text-faint italic")}>
                {assistant?.assistant && <AgentAvatar {...assistant.assistant} size="xs" />}
                <span className="truncate">{assistant?.name ?? "—"}</span>
              </dd>
              <dt className="text-muted-foreground">Added on</dt>
              <dd className="m-0">{formatDateTime(lead.createdAt)}</dd>
              <dt className="text-muted-foreground">Consent</dt>
              <dd className="m-0">{consent === undefined ? "…" : consent ? `Agreed ${formatDate(consent)}` : "Not recorded"}</dd>
            </dl>
          </Card>
          {!IS_RELEASE && smartIntel && (
            <LeadSmartDossierCard
              intel={smartIntel}
              consentAt={consent === undefined ? smartIntel.consentAt : consent}
              orgSlug={companyOrg?.slug}
            />
          )}
          <TagsCard lead={lead} canWrite={canWrite} onChanged={onChanged} />
        </div>

        <Card title="Activity" id="lead-chats">
          {chats.loading ? (
            <div className="flex flex-col gap-2 p-4"><Skeleton height={48} className="rounded-lg" /><Skeleton height={48} className="rounded-lg" /></div>
          ) : chats.error ? (
            <p role="alert" className="m-0 p-4 text-[13px] text-destructive">{chats.error}</p>
          ) : chats.list.length === 0 ? (
            <div className="flex flex-col items-center gap-1 px-4 py-8 text-center">
              <MessagesSquareIcon className="size-5 text-faint" aria-hidden />
              <p className="m-0 text-[13.5px] font-medium">
                {missingChat ? "Chat history expired or unavailable" : "No chats with this email yet"}
              </p>
              <p className="m-0 max-w-xs text-[12.5px] text-muted-foreground">
                {missingChat ? "This lead’s details and tags are still available." : "When this person leaves their email in a website chat, the chat shows up here."}
              </p>
            </div>
          ) : (
            <ul className="m-0 divide-y p-0">
              {chats.list.map((chat) => <ActivityRow key={chat.id} chat={chat} directory={directory} />)}
            </ul>
          )}
        </Card>
      </div>

      <Dialog open={confirmDelete} onOpenChange={(open) => { if (!busy) setConfirmDelete(open) }}>
        <DialogContent className="sm:max-w-[400px]" showCloseButton={!busy}>
          <DialogHeader>
            <DialogTitle>Delete this lead?</DialogTitle>
            <DialogDescription>{lead.email} is removed from Leads. Their chats stay in Conversations.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Btn variant="secondary" disabled={Boolean(busy)} onClick={() => setConfirmDelete(false)} className="h-9">Cancel</Btn>
            <Btn disabled={Boolean(busy)} className="h-9 bg-destructive hover:bg-destructive/90"
              onClick={() => void save("delete", async () => { await removeLeads([lead.id]); goTo("#leads") }).then((done) => { if (!done) setConfirmDelete(false) })}>
              <Trash2Icon className="size-4" aria-hidden />Delete lead
            </Btn>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function Card({ title, id, children }: { title: string; id?: string; children: React.ReactNode }) {
  const headingId = React.useId()
  return (
    <section aria-labelledby={id ?? headingId} className="min-w-0 overflow-hidden rounded-xl border bg-card">
      <h2 id={id ?? headingId} className="m-0 border-b px-4 py-2.5 text-[13.5px] font-semibold">{title}</h2>
      {children}
    </section>
  )
}

/** Tags as chips: Enter (or a comma) adds, × removes; each change saves at once and is undone if it fails. */
function TagsCard({ lead, canWrite, onChanged }: { lead: ProjectLead; canWrite: boolean; onChanged: () => void }) {
  const [tags, setTags] = React.useState(lead.tags)
  const [draft, setDraft] = React.useState("")
  const [error, setError] = React.useState<string>()
  const saved = React.useRef(lead.tags)

  async function commit(next: string[]) {
    if (next.join(",") === tags.join(",")) return
    setTags(next)
    setError(undefined)
    try {
      await changeLead(lead.id, { tags: next })
      saved.current = next
      onChanged()
    } catch (caught) {
      setTags(saved.current)
      setError(caught instanceof Error ? caught.message : "The tags could not be saved. Try again.")
    }
  }

  function add() {
    if (!draft.trim()) return
    setDraft("")
    void commit(cleanTags([...tags, draft].join(",")))
  }

  return (
    <Card title="Tags">
      <div className="flex flex-col gap-2 px-4 py-3">
        <ul aria-label="Tags" className="m-0 flex flex-wrap items-center gap-1.5 p-0">
          {tags.map((tag) => (
            <li key={tag} className="inline-flex h-7 items-center gap-0.5 rounded-full bg-primary-soft pr-0.5 pl-2.5 text-[12.5px] font-medium text-primary">
              {tag}
              {canWrite && (
                <button type="button" aria-label={`Remove tag ${tag}`} title="Remove" onClick={() => void commit(tags.filter((t) => t !== tag))}
                  className="inline-flex size-6 items-center justify-center rounded-full hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-primary">
                  <XIcon className="size-3" aria-hidden />
                </button>
              )}
            </li>
          ))}
          {canWrite && (
            <li className="min-w-[8rem] flex-1">
              <input
                aria-label="Add a tag"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === ",") {
                    event.preventDefault()
                    add()
                  } else if (event.key === "Backspace" && !draft && tags.length) {
                    void commit(tags.slice(0, -1))
                  }
                }}
                onBlur={add}
                placeholder={tags.length ? "Add tag…" : "Add a tag, press Enter"}
                className="h-7 w-full min-w-0 rounded-md border-0 bg-transparent px-1 text-[13px] outline-none placeholder:text-faint focus-visible:bg-accent/60"
              />
            </li>
          )}
          {!canWrite && tags.length === 0 && <li className="text-[12.5px] text-muted-foreground">No tags.</li>}
        </ul>
        {error && <p role="alert" className="m-0 text-[12.5px] text-destructive">{error}</p>}
      </div>
    </Card>
  )
}

function ActivityRow({ chat, directory }: { chat: LeadConversation; directory: ProjectDirectory }) {
  const who = assistantLabel({ agentId: chat.agent_id, agentName: chat.agent_name ?? undefined }, directory.assistants)
  const where = directory.sites.find((s) => s.id === chat.widget_id)?.label
  const ago = formatAgo(chat.last_message_at)
  return (
    <li>
      <a href={conversationsHash({ chat: { widgetId: chat.widget_id, conversationId: chat.id } })}
        aria-label={`Open the chat on ${where ?? "the website"} in Conversations`}
        className="group flex items-center gap-3 px-4 py-3 hover:bg-accent/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary">
        {who.assistant ? <AgentAvatar {...who.assistant} size="md" />
          : <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"><MessagesSquareIcon className="size-3.5" /></span>}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-2">
            <span className={cn("truncate text-[13.5px] font-medium", who.deleted && "text-faint italic")}>
              {who.deleted ? `No assistant${who.was ? ` (was ${who.was})` : ""}` : who.name}
            </span>
            {where && <span className="truncate text-[12.5px] text-muted-foreground">· {where}</span>}
          </span>
          <span className="truncate text-[12.5px] text-muted-foreground">{chat.preview ? previewText(chat.preview) : "No messages yet"}</span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          {chat.status === "open" && chat.needs_person_at ? <Pill tone="bad">Needs a person</Pill>
            : <Pill tone={chat.status === "needs_human" ? "info" : chat.status === "closed" ? "plain" : "ok"}>{STATUS_LABEL[chat.status] ?? chat.status}</Pill>}
          <span className="text-[12px] text-faint" title={formatDateTime(chat.last_message_at)}>{ago ? `${ago} ago` : formatDate(chat.last_message_at)}</span>
        </span>
        <ChevronRightIcon className="size-4 shrink-0 text-faint group-hover:text-foreground" aria-hidden />
      </a>
    </li>
  )
}

function useLeadConversations(workspaceId: string | undefined, lead: ProjectLead) {
  const [result, setResult] = React.useState<{ list: LeadConversation[]; error?: string }>()
  const { email, conversationId } = lead
  React.useEffect(() => {
    const client = getClient()
    if (!client || !workspaceId) return
    let cancelled = false
    void readLeadConversations(client, workspaceId, { email, conversationId }).then(
      (list) => { if (!cancelled) setResult({ list }) },
      (error: Error) => { if (!cancelled) setResult({ list: [], error: error.message }) },
    )
    return () => { cancelled = true }
  }, [workspaceId, email, conversationId])
  if (!getClient()) return { list: [], loading: false, error: undefined }
  return { list: result?.list ?? [], loading: !result, error: result?.error }
}

/** When the lead agreed to be contacted: undefined while loading, null when not recorded. */
function useLeadConsent(leadId: string) {
  const [consent, setConsent] = React.useState<string | null>()
  React.useEffect(() => {
    const client = getClient()
    if (!client) return
    let cancelled = false
    void readLeadConsent(client, leadId).then((at) => { if (!cancelled) setConsent(at) }, () => { if (!cancelled) setConsent(null) })
    return () => { cancelled = true }
  }, [leadId])
  return getClient() ? consent : null
}
