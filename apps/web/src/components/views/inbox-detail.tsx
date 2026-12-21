"use client"

// Inbox v2: the compact list row and the detail pane (with its sticky action
// bar) every Inbox item opens in. The Inbox page and the campaign Overview's
// "Needs you" sheet both render these, so the decision logic lives here once.

import { LoadingState } from "../ui/loading-state"
import * as React from "react"
import {
  AlertTriangleIcon, ArrowLeftIcon, BrainIcon, CheckIcon, ChevronDownIcon, ExternalLinkIcon, FileDiffIcon, GlobeIcon, HelpCircleIcon, ImagesIcon,
  MessageCircleReplyIcon, MessageSquareIcon, MessagesSquareIcon, PencilIcon, RotateCwIcon, Share2Icon, ShieldCheckIcon, XIcon,
  PaletteIcon, ImagePlusIcon, DownloadIcon,
} from "lucide-react"
import { FacebookPreview } from "@/components/facebook-preview"
import { ProfileFields, ProfilePreview } from "@/components/profile-preview"
import { GENERATE_IMAGE_NOTE, missingImage, useContentItem } from "@/lib/data/content-items"
import { AgentAvatar } from "@/components/agent"
import { Checkbox } from "@/components/ui/checkbox"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { useBrandIdentity } from "@/lib/data/brand-identity"
import { useStore } from "@/lib/store"
import { agent, LANE } from "@/lib/mock"
import type { InboxItem } from "@/lib/campaign"
import { IS_MOCK } from "@/lib/data"
import { SHARE_KIT_PREFIX, inboxGroup, isShareKit, parseShareKit as parseKitEntries, parseVideoItem, relativeTime, stripMarkdown } from "@/lib/data/inbox-groups"
import { checklistOf, groupFacts, humanTitle, scrubIds, toolLabel, toolOf, urgencyOf, type Urgency } from "@/lib/data/inbox-labels"
import {
  answerInboxItem, approveInboxItem, approveReplyWithText, approveShareKit, dismissInboxItem, markShareKitPosted, rejectReply, rejectShareKit, requestInboxChanges, retryInboxItem,
} from "@/lib/data/inbox-actions"
import type { ShareSchedule } from "@/lib/data/share-schedule"
import { parseDroppedGroups, parseShareKit as parseKitGroups, sourceOf, type InboxSource, type ShareGroup } from "@/lib/inbox-view"
import { cn } from "@/lib/utils"
import { DocMarkdown } from "./doc-markdown"
import { CopyButton, DiffView, LinkedInPreview, PostPreview, useImageOk, useLocalSet } from "./inbox-renderers"
import { ShareSchedulePopover, ShareScheduleSummary } from "./share-kit-schedule"

/* ---------------- Type ---------------- */

export type InboxType = { label: string; icon: React.ElementType; tone: string }

const TONE = {
  primary: "bg-primary-soft text-primary",
  warning: "bg-warning-soft text-warning",
  success: "bg-success-soft text-success",
  danger: "bg-danger-soft text-destructive",
  pink: "bg-[#fbe7f2] text-[#b4237a]",
}

/** What kind of decision this is, in the words of the row's icon and the detail's chip. */
export function inboxType(item: InboxItem): InboxType {
  if (item.diff) return { label: item.diff.kind === "brand_change" ? "Brand change" : "Knowledge change", icon: FileDiffIcon, tone: TONE.success }
  const group = inboxGroup(item)
  if (group === "share_kits") {
    return item.title.trim().toLowerCase().startsWith(SHARE_KIT_PREFIX.toLowerCase())
      ? { label: "Share kit", icon: Share2Icon, tone: TONE.primary }
      : { label: "Comment kit", icon: MessagesSquareIcon, tone: TONE.primary }
  }
  if (item.kind === "failed") return { label: "Failure", icon: AlertTriangleIcon, tone: TONE.danger }
  if (item.kind === "question") return { label: "Question", icon: HelpCircleIcon, tone: TONE.warning }
  if (item.kind === "reply") return { label: "Comment", icon: MessageCircleReplyIcon, tone: TONE.pink }
  if (item.kind === "plan") return { label: "Plan change", icon: FileDiffIcon, tone: TONE.success }
  return item.post || toolOf(item.title) ? { label: "Approve post", icon: ImagesIcon, tone: TONE.primary } : { label: "Approval", icon: CheckIcon, tone: TONE.primary }
}

export function urgencyFor(item: InboxItem, now?: number): Urgency {
  return urgencyOf(item, agent(item.agent)?.name ?? "The agent", now)
}

const HINT_TONE: Record<Urgency["level"], string> = { high: "text-destructive", medium: "text-warning", none: "text-faint" }
const DOT_TONE: Record<Urgency["level"], string> = { high: "bg-destructive", medium: "bg-warning", none: "bg-transparent" }

/* ---------------- Row ---------------- */

/** A compact 2-line row: type icon, title and time; agent, campaign and the urgency hint. */
export function InboxRow({
  item,
  campaignName,
  selected,
  onOpen,
}: {
  item: InboxItem
  campaignName?: string
  selected?: boolean
  onOpen: () => void
}) {
  const T = inboxType(item)
  const u = urgencyFor(item)
  const done = item.status === "done"
  return (
    <button
      id={`inbox-${item.id}`}
      onClick={onOpen}
      aria-current={selected ? "true" : undefined}
      data-testid="inbox-row"
      className={cn(
        "group relative flex w-full items-start gap-2.5 px-3 py-2.5 text-left transition-colors",
        selected ? "bg-primary-soft/70" : "hover:bg-accent/60",
        done && "opacity-70",
      )}
    >
      {selected && <span className="absolute inset-y-0 left-0 w-0.5 bg-primary" />}
      <span className={cn("relative mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg", T.tone)} title={T.label}>
        <T.icon className="size-3.5" />
        {!done && u.level !== "none" && <span className={cn("absolute -top-0.5 -right-0.5 size-2 rounded-full ring-2 ring-card", DOT_TONE[u.level])} aria-label={u.level === "high" ? "Urgent" : "Soon"} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className={cn("min-w-0 flex-1 truncate text-[13.5px]", selected ? "font-semibold" : "font-medium")} title={humanTitle(item)}>{humanTitle(item)}</span>
          <span className="shrink-0 text-[11.5px] text-faint tabular-nums">{relativeTime(item.createdAt)}</span>
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 text-[12px] text-muted-foreground">
          <AgentAvatar id={item.agent} size={14} />
          <span className="shrink-0">{agent(item.agent)?.name}</span>
          {campaignName && (
            <>
              <span className="text-faint">·</span>
              <span className="min-w-0 flex-1 truncate text-faint" title={campaignName}>{campaignName}</span>
            </>
          )}
          {!campaignName && <span className="flex-1" />}
          {!done && u.hint && <span className={cn("max-w-[50%] min-w-0 shrink truncate font-medium", HINT_TONE[u.level])} title={u.hint}>{u.hint}</span>}
        </span>
      </span>
    </button>
  )
}

/* ---------------- Buttons ---------------- */

const BTN = "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium disabled:opacity-60"
const PRIMARY = cn(BTN, "bg-primary text-white hover:bg-primary-hover")
const SECONDARY = cn(BTN, "border bg-card hover:border-border-strong")
const DANGER = cn(BTN, "border bg-card text-destructive hover:border-border-strong")

/* ---------------- Detail ---------------- */

export type DecisionOutcome = { ok: boolean; error?: string }

export function InboxDetail({
  item,
  campaignName,
  onDecided,
  onBack,
  hotkeys,
  onOpenSource,
}: {
  item: InboxItem
  campaignName?: string
  /** Told when a decision finished, so the list can drop the item or show the error. */
  onDecided?: (r: DecisionOutcome) => void
  /** Shows a back button (narrow Inbox). */
  onBack?: () => void
  /** `a` approves and `r` rejects or sends back, where that applies. */
  hotkeys?: boolean
  onOpenSource?: (source: InboxSource) => void
}) {
  const { setCampaignTab, setOpenTask, laneAnswer, posts, setPostStatus, comments, setCommentStatus, setPlanChange } = useStore()
  const brand = useBrandIdentity()
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [sendBackOpen, setSendBackOpen] = React.useState(false)
  const [note, setNote] = React.useState("")
  const [choice, setChoice] = React.useState<string>((item.options ?? []).length === 0 ? "__other" : "")
  const [other, setOther] = React.useState("")
  const [editing, setEditing] = React.useState(false)
  const [draft, setDraft] = React.useState(item.reply?.draft ?? "")
  const [savedSchedule, setSchedule] = React.useState<ShareSchedule | undefined>(undefined)
  const noteRef = React.useRef<HTMLTextAreaElement>(null)

  const T = inboxType(item)
  const u = urgencyFor(item)
  const group = inboxGroup(item)
  const isDone = item.status === "done"
  const name = agent(item.agent)?.name ?? "The agent"
  const options = item.options ?? []
  const source = sourceOf(item)
  const pointer = source === "website" || source === "brain" || source === "brand"
  // Scout's vetted kits and Inky's comment kits carry facts, why and checks; plain kits only name, link and text.
  const vetted = item.reply ? null : parseKitGroups(item.detail)
  const plain = !vetted && group === "share_kits" && isShareKit(item) ? parseKitEntries(item.detail).map((g, i): ShareGroup => ({ n: i + 1, name: g.name, url: g.url, text: g.text })) : null
  const kit = vetted ?? plain
  const scheduleKit = !item.reply && item.title.trim().toLowerCase().startsWith(SHARE_KIT_PREFIX.toLowerCase())
  const kitGroups: { name: string }[] = scheduleKit ? (kit ?? []) : []
  const schedule = item.shareRejected ? undefined : (savedSchedule ?? item.shareSchedule)
  const tool = toolOf(item.title)
  const isProfile = Boolean(item.profile)
  // A video from video.render: watch it here, then the owner posts it (nothing is published for them).
  const video = parseVideoItem(item)
  const isPostApproval = !kit && !isProfile && item.kind === "approval" && Boolean(item.post || tool)
  // A post that still needs its image is not approved here either (the server refuses it too).
  const postItem = useContentItem(isPostApproval ? item.post?.contentItemId : undefined, item.post?.channel)
  const noImage = isPostApproval && !isDone && !!postItem && missingImage(postItem)
  const canSendBack = Boolean(item.task || item.profile)
  const quickApprove = !isDone && !pointer && !kit && !item.reply && (item.kind !== "question" || !!video) && item.kind !== "failed"

  /* ---- actions ---- */

  // The demo's own state (nav badge, campaign tabs) still runs on the mock campaign.
  const applyToDemo = (answerText?: string) => {
    if (!IS_MOCK || item.id.startsWith("fx-")) return
    if (item.kind === "plan") setPlanChange("approved")
    if (item.kind === "approval") posts.filter((p) => p.status === "pending").forEach((p) => setPostStatus(p.id, "approved"))
    if (item.kind === "reply") {
      const r = comments.find((c) => c.status === "escalated")
      if (r) setCommentStatus(r.id, "replied")
    }
    if (item.kind === "question") {
      const ask = LANE.find((l) => l.kind === "ask")
      if (ask) laneAnswer(`lane-${ask.t}`, answerText ?? ask.options?.[0] ?? "Answered")
    }
  }

  const finish = (result: DecisionOutcome, demoAnswer?: string) => {
    setBusy(false)
    if (result.ok) {
      setError(null)
      applyToDemo(demoAnswer)
    } else setError(result.error ?? "Could not save the decision. Try again.")
    onDecided?.(result)
  }
  const run = async (fn: () => Promise<DecisionOutcome>, demoAnswer?: string) => {
    if (busy) return
    setBusy(true)
    finish(await fn(), demoAnswer)
  }

  const approve = () => run(() => approveInboxItem(item))
  const retry = () => run(() => retryInboxItem(item))
  const sendReply = () => {
    const edited = editing && draft.trim() !== (item.reply?.draft ?? "").trim()
    return run(() => (edited ? approveReplyWithText(item, draft) : approveInboxItem(item)))
  }
  const rejectDraft = () => run(() => rejectReply(item))
  const answerText = choice === "__other" ? other : choice
  const sendAnswer = () => (answerText.trim() === "" ? undefined : run(() => answerInboxItem(item, answerText), answerText))
  const sendChanges = async () => {
    const text = note.trim()
    if (text === "" || !canSendBack || busy) return
    setBusy(true)
    const result = await requestInboxChanges(item, text)
    // Mock mode has no database: open the task drawer so the note has somewhere to go.
    if (result.ok && !result.persisted && item.task) setOpenTask(item.task)
    finish(result)
  }
  const dismiss = () => run(() => dismissInboxItem(item))
  const generateImage = () => run(() => requestInboxChanges(item, GENERATE_IMAGE_NOTE))
  const scheduleShareKit = async (start: string, spacingMin: number): Promise<boolean> => {
    setBusy(true)
    const result = await approveShareKit(item, start, spacingMin)
    setBusy(false)
    if (result.ok) setSchedule({ start, spacingMin, approvedAt: new Date().toISOString() })
    else setError(result.error ?? "Could not save the schedule.")
    return result.ok
  }
  const rejectKit = () => run(() => rejectShareKit(item))
  const markPosted = () => run(() => markShareKitPosted(item))
  const openSendBack = () => {
    setSendBackOpen(true)
    window.setTimeout(() => noteRef.current?.focus(), 0)
  }

  // Keyboard: a approves, r rejects (reply, share kit) or opens Send back.
  const canA = quickApprove
  const canR = !(isDone || pointer) && Boolean(item.reply || scheduleKit || canSendBack)
  const keys: { a?: () => void; r?: () => void } = {
    a: video && quickApprove ? () => void dismiss() : quickApprove && !noImage ? () => void approve() : undefined,
    r: isDone || pointer ? undefined : item.reply ? () => void rejectDraft() : scheduleKit ? () => void rejectKit() : canSendBack ? openSendBack : undefined,
  }
  const keyRef = React.useRef(keys)
  React.useEffect(() => {
    keyRef.current = keys
  })
  React.useEffect(() => {
    if (!hotkeys) return
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return
      if (document.querySelector("[role=dialog]")) return
      const fn = e.key === "a" ? keyRef.current.a : e.key === "r" ? keyRef.current.r : undefined
      if (fn) {
        e.preventDefault()
        fn()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [hotkeys])

  /* ---- body ---- */

  const context = item.reply || kit || item.diff || isPostApproval || isProfile || video ? "" : stripMarkdown(scrubIds(item.detail))

  return (
    <div className="flex h-full min-h-0 flex-col bg-card" data-testid="inbox-detail">
      {/* Header */}
      <div className="shrink-0 border-b px-4 py-3 @3xl:px-5">
        <div className="flex items-center gap-2 text-[12px]">
          {onBack && (
            <button onClick={onBack} aria-label="Back to the list" className="-ml-1.5 grid size-7 @4xl:hidden place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
              <ArrowLeftIcon className="size-4" />
            </button>
          )}
          <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium", T.tone)}><T.icon className="size-3.5" />{T.label}</span>
          {!isDone && u.hint && <span className={cn("font-medium", HINT_TONE[u.level])}>{u.hint}</span>}
          {isDone && <span className="rounded-full bg-muted px-2 py-0.5 font-medium text-muted-foreground">Done</span>}
        </div>
        <h2 className={cn("mt-2 text-[16px] leading-snug font-semibold", item.kind === "question" && !kit && "text-[17px]")}>{humanTitle(item)}</h2>
        <div className="mt-1.5 flex min-w-0 items-center gap-1.5 text-[12.5px] text-muted-foreground">
          <AgentAvatar id={item.agent} size={18} />
          <span className="shrink-0 font-medium text-foreground">{name}</span>
          {campaignName && <><span className="text-faint">·</span><span className="min-w-0 truncate" title={campaignName}>{campaignName}</span></>}
          {item.createdAt && <><span className="text-faint">·</span><span className="shrink-0">{relativeTime(item.createdAt)}</span></>}
        </div>
      </div>

      {/* Body */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 @3xl:px-5">
        <div className="flex flex-col gap-4">
          {context && <p className={cn("text-[13.5px] leading-6 text-muted-foreground", item.kind !== "failed" && "line-clamp-4")}>{context}</p>}

          {item.profile && <ProfileKitBody contentItemId={item.profile.contentItemId} platform={item.profile.platform} fallbackName={brand.name} />}
          {isPostApproval && item.post && <PostBody item={item} brandName={brand.name} brandInitials={brand.initials} />}
          {isPostApproval && !item.post && (
            <button onClick={() => setCampaignTab("content")} className={cn(SECONDARY, "self-start")}>Review posts</button>
          )}

          {video && <VideoReviewBody url={video.url} title={video.title} body={video.body} />}

          {kit && <ShareKitBody itemId={item.id} groups={kit} dropped={parseDroppedGroups(item.detail)} />}
          {scheduleKit && schedule && <ShareScheduleSummary schedule={schedule} groups={kitGroups} done={isDone} />}

          {item.reply && (
            <div className="flex flex-col gap-3 text-[13.5px] leading-6">
              <div className="rounded-lg bg-muted px-3 py-2">
                <div className="text-[12px] font-medium text-muted-foreground">{item.reply.author || "A reader"} on {item.reply.channel}</div>
                {item.reply.comment}
              </div>
              <div className="rounded-lg border px-3 py-2">
                <div className="text-[12px] font-medium text-muted-foreground">{name}&apos;s draft reply</div>
                {editing ? (
                  <textarea autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} rows={4} aria-label="Edit the reply" disabled={busy} className="mt-1 w-full rounded-lg border bg-card p-2 text-[13.5px] leading-6 outline-none focus:border-primary disabled:opacity-60" />
                ) : (
                  item.reply.draft
                )}
              </div>
              {item.reply.reason !== "" && <p className="text-[12.5px] text-faint">Waiting because {item.reply.reason}.</p>}
            </div>
          )}

          {item.diff && <DiffView diff={item.diff} />}

          {IS_MOCK && item.kind === "plan" && !item.diff && (
            <div className="w-full rounded-lg border text-[12.5px]">
              <div className="flex gap-2 border-b px-3 py-1.5"><span className="w-10 font-medium text-destructive">− v1</span>Week 3 hooks: “Rule N of 10” (8 posts)</div>
              <div className="flex gap-2 px-3 py-1.5"><span className="w-10 font-medium text-success">+ v2</span>Week 3 hooks: “The mistake that cost me…” (8 posts) + 1 post for Founders</div>
            </div>
          )}

          {item.kind === "question" && !isDone && !scheduleKit && !pointer && !video && (
            <RadioGroup value={choice} onValueChange={setChoice} className="gap-2" aria-label="Your answer">
              {options.map((o, i) => (
                <label key={o} htmlFor={`opt-${item.id}-${i}`} className={cn("flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 text-[13.5px] leading-5 transition-colors", choice === o ? "border-primary bg-primary-soft/50" : "hover:border-border-strong")}>
                  <RadioGroupItem id={`opt-${item.id}-${i}`} value={o} className="mt-0.5" disabled={busy} />
                  <span>{scrubIds(o)}</span>
                </label>
              ))}
              <label htmlFor={`opt-${item.id}-other`} className={cn("flex cursor-pointer flex-col gap-2 rounded-lg border px-3 py-2.5 text-[13.5px] transition-colors", choice === "__other" ? "border-primary bg-primary-soft/50" : "hover:border-border-strong")}>
                <span className="flex items-center gap-3">
                  {options.length > 0 && <RadioGroupItem id={`opt-${item.id}-other`} value="__other" disabled={busy} />}
                  {options.length > 0 ? "Other answer" : "Your answer"}
                </span>
                {(choice === "__other" || options.length === 0) && (
                  <textarea
                    value={other}
                    onChange={(e) => { setOther(e.target.value); setChoice("__other") }}
                    onFocus={() => setChoice("__other")}
                    rows={3}
                    placeholder={`Tell ${name} what to do`}
                    aria-label="Other answer"
                    disabled={busy}
                    className="w-full rounded-lg border bg-card p-2 text-[13.5px] leading-6 outline-none focus:border-primary disabled:opacity-60"
                  />
                )}
              </label>
            </RadioGroup>
          )}

          <DetailsFold item={item} tool={tool} onOpenTask={item.task ? () => setOpenTask(item.task!) : undefined} />
        </div>
      </div>

      {/* Sticky action bar: the same place for every type */}
      {!isDone && (
        <div className="shrink-0 border-t bg-card px-4 py-2.5 @3xl:px-5" data-testid="inbox-actions">
          {sendBackOpen && canSendBack && (
            <div className="mb-2.5">
              <textarea
                ref={noteRef}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={3}
                placeholder={`What should ${name} change?`}
                aria-label="What should change"
                disabled={busy}
                className="w-full rounded-lg border bg-card p-2.5 text-[13.5px] leading-6 outline-none focus:border-primary disabled:opacity-60"
              />
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <button onClick={() => void sendChanges()} disabled={busy || note.trim() === ""} className={PRIMARY}><MessageSquareIcon className="size-3.5" />Send change request</button>
                <button onClick={() => setSendBackOpen(false)} className={SECONDARY}>Cancel</button>
                <span className="text-[12px] text-faint">{name} gets a revision turn with this note.</span>
              </div>
            </div>
          )}
          {error && <p className="mb-2 text-[12.5px] text-destructive">{error}</p>}
          <div className={cn("flex flex-wrap items-center gap-2", sendBackOpen && "hidden")}>
            {pointer ? (
              <>
                <button onClick={() => onOpenSource?.(source)} className={PRIMARY}>
                  {source === "brain" ? <BrainIcon className="size-3.5" /> : source === "brand" ? <PaletteIcon className="size-3.5" /> : <GlobeIcon className="size-3.5" />}
                  {source === "brain" ? "Review in Company brain" : source === "brand" ? "Open Brand kit" : "Open the conversation"}
                </button>
                <button onClick={() => void dismiss()} disabled={busy} className={SECONDARY}><CheckIcon className="size-3.5" />{source === "brand" ? "Looks good" : "Mark as done"}</button>
              </>
            ) : scheduleKit ? (
              <>
                <ShareSchedulePopover groups={kitGroups} current={schedule} busy={busy} primary={!schedule} label={schedule ? "Change time" : "Approve & schedule"} onConfirm={scheduleShareKit} />
                <button onClick={() => void markPosted()} disabled={busy} className={schedule ? PRIMARY : SECONDARY}><CheckIcon className="size-3.5" />Mark posted</button>
                <button onClick={() => void rejectKit()} disabled={busy} className={DANGER} aria-label="Reject" title="Reject"><XIcon className="size-3.5" /><span className="hidden @lg:inline">Reject</span></button>
              </>
            ) : video ? (
              <>
                <button onClick={() => void dismiss()} disabled={busy} className={PRIMARY} data-testid="inbox-video-approve"><CheckIcon className="size-3.5" />Approve, I&apos;ll post it</button>
                <a href={video.url} download target="_blank" rel="noopener noreferrer" className={SECONDARY}><DownloadIcon className="size-3.5" />Download MP4</a>
              </>
            ) : item.kind === "question" ? (
              <button onClick={() => void sendAnswer()} disabled={busy || answerText.trim() === ""} className={PRIMARY}><CheckIcon className="size-3.5" />Answer</button>
            ) : item.reply ? (
              <>
                <button onClick={() => void sendReply()} disabled={busy || draft.trim() === ""} className={PRIMARY}><CheckIcon className="size-3.5" />{editing ? "Send edited reply" : "Approve and send"}</button>
                <button onClick={() => setEditing((on) => !on)} aria-pressed={editing} disabled={busy} className={SECONDARY}><PencilIcon className="size-3.5" />Edit</button>
                <button onClick={() => void rejectDraft()} disabled={busy} className={DANGER}><XIcon className="size-3.5" />Reject</button>
              </>
            ) : item.kind === "failed" ? (
              <>
                {/* #151: a failed step is retried, not approved into an empty success. */}
                <button onClick={() => void retry()} disabled={busy} className={PRIMARY}><RotateCwIcon className="size-3.5" />Try again</button>
                <button onClick={() => void approve()} disabled={busy} className={SECONDARY}><CheckIcon className="size-3.5" />Approve output</button>
              </>
            ) : (
              noImage ? (
                <>
                  <button onClick={() => void generateImage()} disabled={busy} className={PRIMARY} data-testid="inbox-generate-image"><ImagePlusIcon className="size-3.5" />Generate image</button>
                  <button disabled title="This post has no image yet: generate it first" className={SECONDARY}><CheckIcon className="size-3.5" />{approveLabel(item, isPostApproval)}</button>
                  <span className="text-[12px] text-warning">No image yet: generate it before approving.</span>
                </>
              ) : (
                <button onClick={() => void approve()} disabled={busy} className={PRIMARY}><CheckIcon className="size-3.5" />{approveLabel(item, isPostApproval)}</button>
              )
            )}
            {canSendBack && !pointer && (
              <button onClick={openSendBack} disabled={busy} className={SECONDARY} aria-label="Send back" title="Send back"><MessageSquareIcon className="size-3.5" /><span className={cn(scheduleKit && "hidden @lg:inline")}>Send back</span></button>
            )}
            {hotkeys && (canA || canR) && (
              <span className="ml-auto hidden items-center gap-2 text-[11.5px] text-faint @3xl:inline-flex">
                {canA && <span><Kb>a</Kb> approve</span>}
                {canR && <span><Kb>r</Kb> {item.reply || scheduleKit ? "reject" : "send back"}</span>}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/** The rendered video (9:16) with its caption and sources, for review before the owner posts it. */
function VideoReviewBody({ url, title, body }: { url: string; title: string; body: string }) {
  return (
    <div className="flex flex-col gap-3" data-testid="inbox-video">
      <video src={url} controls playsInline preload="metadata" aria-label={title} className="aspect-[9/16] max-h-[70vh] w-full max-w-[360px] self-center rounded-lg border bg-black object-contain" />
      {body && <div className="text-[13.5px] leading-6"><DocMarkdown text={body} /></div>}
    </div>
  )
}

function Kb({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded border bg-muted px-1 font-sans text-[11px] text-muted-foreground">{children}</kbd>
}

function approveLabel(item: InboxItem, post: boolean): string {
  if (item.diff) return "Approve changes"
  if (item.kind === "plan") return "Approve plan"
  if (inboxGroup(item) === "share_kits") return "Done sharing"
  return post ? "Approve post" : "Approve"
}

/* ---------------- Profile kit ---------------- */

/** A profile kit's preview and its fields to copy, read from the content item the card points at. */
function ProfileKitBody({ contentItemId, platform, fallbackName }: { contentItemId: string; platform: string; fallbackName: string }) {
  const view = useContentItem(contentItemId, platform)
  if (view === undefined) return <LoadingState label="Loading the profile kit" size="compact" />
  const kit = view?.profile ?? (IS_MOCK ? { platform: platform === "linkedin" ? ("linkedin" as const) : ("facebook" as const) } : undefined)
  if (!kit) return <p className="text-[13px] text-muted-foreground">The profile kit could not be read. Open it under the campaign&apos;s Content tab.</p>
  const name = kit.platform === "linkedin" ? (view?.channelName ?? "Sonny Pham") : (view?.channelName ?? (fallbackName || "Work Optional"))
  return (
    <div className="flex flex-col gap-4" data-testid="inbox-profile-kit">
      <div className="rounded-xl bg-muted/50 p-3"><ProfilePreview kit={kit} fallbackName={name} /></div>
      <ProfileFields kit={kit} storageKey={`rr:profile-kit:${contentItemId}`} />
    </div>
  )
}

/* ---------------- Post ---------------- */

function PostBody({ item, brandName, brandInitials }: { item: InboxItem; brandName: string; brandInitials: string }) {
  const post = item.post!
  // A missing or broken image leaves no empty frame in the preview.
  const image = useImageOk(post.imageUrl)
  const channel = (post.channel ?? toolOf(item.title)?.split(".")[0] ?? "").toLowerCase()
  const score = post.brandScore
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-muted-foreground">
        {channel && <span><span className="text-faint">Channel</span> <span className="font-medium text-foreground">{toolLabel(`${channel}.post`).replace(/ post$/, "")}</span></span>}
        {post.publishAt && <span><span className="text-faint">Goes out</span> <span className="font-medium text-foreground">{humanTitle(item).split(" · ")[1] ?? ""}</span> <span className="text-faint">(Vietnam time)</span></span>}
        {score !== undefined && (
          <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium", score >= 85 ? "bg-success-soft text-success" : score >= 70 ? "bg-warning-soft text-warning" : "bg-danger-soft text-destructive")}>
            <ShieldCheckIcon className="size-3.5" />Brand score {score}
          </span>
        )}
      </div>
      {channel === "linkedin" ? (
        <div className="rounded-xl bg-[#f4f2ee] p-3">
          <LinkedInPreview name={brandName} initials={brandInitials} text={post.text} {...(image ? { imageUrl: image } : {})} {...(post.link ? { link: post.link } : {})} />
        </div>
      ) : post.channel ? (
        <div className="rounded-xl bg-[#f0f2f5] py-3">
          <FacebookPreview post={{ pageName: brandName, pageInitials: brandInitials, text: post.text, ...(post.link ? { link: post.link } : {}), ...(image ? { imageUrl: image } : {}) }} />
        </div>
      ) : (
        <PostPreview post={{ ...post, brandScore: undefined }} />
      )}
    </div>
  )
}

/* ---------------- Share kit ---------------- */

function ShareKitBody({ itemId, groups, dropped }: { itemId: string; groups: ShareGroup[]; dropped: { name: string; url: string; reason: string }[] }) {
  const [at, setAt] = React.useState(0)
  const [shared, toggleShared] = useLocalSet(`rr:share-kit:${itemId}`)
  const g = groups[Math.min(at, groups.length - 1)]
  if (!g) return null
  return (
    <div className="flex flex-col gap-3" data-testid="share-kit">
      <div className="flex items-center justify-between text-[12px] text-muted-foreground">
        <span className="font-medium">{groups.length} {groups.length === 1 ? "group" : "groups"}</span>
        <span>{shared.size} of {groups.length} posted</span>
      </div>
      <div role="tablist" aria-label="Groups" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {groups.map((x, i) => {
          const f = groupFacts(x.facts)
          const on = i === at
          const done = shared.has(x.name)
          return (
            <button
              key={`${x.n}-${x.name}`}
              role="tab"
              aria-selected={on}
              onClick={() => setAt(i)}
              className={cn("flex max-w-[15rem] shrink-0 items-start gap-2 rounded-lg border px-2.5 py-1.5 text-left", on ? "border-primary bg-primary-soft/50" : "bg-card hover:border-border-strong")}
            >
              <span className={cn("mt-px grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold", done ? "bg-success text-white" : on ? "bg-primary text-white" : "bg-muted text-muted-foreground")}>
                {done ? <CheckIcon className="size-3" /> : i + 1}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[12.5px] font-medium">{x.name}</span>
                {(f.fit || f.members) && (
                  <span className="block truncate text-[11px] text-faint">{[f.fit && `fit ${f.fit}`, f.members && `${f.members} members`].filter(Boolean).join(" · ")}</span>
                )}
              </span>
            </button>
          )
        })}
      </div>
      <GroupPanel key={`${itemId}-${g.n}`} itemId={itemId} group={g} posted={shared.has(g.name)} onPosted={(v) => toggleShared(g.name, v)} />
      {dropped.length > 0 && (
        <details className="group rounded-lg border px-3 py-2 text-[12.5px]">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 font-medium text-muted-foreground">
            <ChevronDownIcon className="size-3.5 transition-transform group-open:rotate-180" />Dropped groups ({dropped.length})
          </summary>
          <ul className="mt-1.5 flex flex-col gap-1 text-muted-foreground">
            {dropped.map((d, i) => (
              <li key={i}>{d.url ? <a href={d.url} target="_blank" rel="noreferrer" className="font-medium text-foreground hover:underline">{d.name}</a> : <span className="font-medium text-foreground">{d.name}</span>}: {d.reason}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

function GroupPanel({ itemId, group, posted, onPosted }: { itemId: string; group: ShareGroup; posted: boolean; onPosted: (on: boolean) => void }) {
  const checks = checklistOf(group.check)
  const [ticked, tick] = useLocalSet(`rr:share-check:${itemId}:${group.n}`)
  const f = groupFacts(group.facts)
  const postId = `posted-${itemId}-${group.n}`.replace(/\W+/g, "-")
  return (
    <div className="flex flex-col gap-3 rounded-xl border p-3">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-[14px] font-semibold">{group.name}</div>
          {(f.fit || f.members || f.rest.length > 0) && (
            <div className="mt-1 flex flex-wrap gap-1 text-[11.5px]">
              {f.fit && <span className="rounded-full bg-success-soft px-1.5 py-px font-medium text-success">Fit {f.fit}</span>}
              {f.members && <span className="rounded-full bg-muted px-1.5 py-px text-muted-foreground">{f.members} members</span>}
              {f.rest.map((r) => <span key={r} className="max-w-full truncate rounded-full bg-muted px-1.5 py-px text-muted-foreground">{r}</span>)}
            </div>
          )}
        </div>
        {group.url && (
          <a href={group.url} target="_blank" rel="noreferrer" className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border bg-card px-2.5 text-[12px] font-medium hover:border-border-strong">
            Open group<ExternalLinkIcon className="size-3" />
          </a>
        )}
      </div>

      <div className="relative rounded-lg border bg-background">
        <div className="flex items-center justify-between border-b px-3 py-1.5">
          <span className="text-[11.5px] font-medium tracking-wide text-faint uppercase">Post text</span>
          <CopyButton text={group.text} />
        </div>
        <p className="max-h-72 overflow-y-auto px-3 py-2.5 text-[13.5px] leading-6 whitespace-pre-wrap">{group.text}</p>
      </div>

      {checks.length > 0 && (
        <div>
          <div className="mb-1 text-[12px] font-medium text-muted-foreground">Before posting · {ticked.size}/{checks.length}</div>
          <ul className="flex flex-col gap-1">
            {checks.map((c, i) => {
              const id = `chk-${itemId}-${group.n}-${i}`.replace(/\W+/g, "-")
              const on = ticked.has(String(i))
              return (
                <li key={i}>
                  <label htmlFor={id} className="flex cursor-pointer items-start gap-2 text-[12.5px] leading-5">
                    <Checkbox id={id} checked={on} onCheckedChange={(v) => tick(String(i), v === true)} className="mt-0.5" />
                    <span className={cn(on ? "text-faint line-through" : "text-muted-foreground")}>{c}</span>
                  </label>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {group.why && (
        <details className="group text-[12.5px]">
          <summary className="flex cursor-pointer list-none items-center gap-1 font-medium text-muted-foreground hover:text-foreground">
            <ChevronDownIcon className="size-3.5 transition-transform group-open:rotate-180" />Why this group
          </summary>
          <p className="mt-1 pl-4.5 leading-5 text-muted-foreground">{group.why}</p>
        </details>
      )}

      <label htmlFor={postId} className="flex cursor-pointer items-center gap-2 border-t pt-2.5 text-[12.5px] text-muted-foreground">
        <Checkbox id={postId} checked={posted} onCheckedChange={(v) => onPosted(v === true)} />
        I posted in this group
      </label>
    </div>
  )
}

/* ---------------- Details (technical) ---------------- */

function DetailsFold({ item, tool, onOpenTask }: { item: InboxItem; tool?: string; onOpenTask?: () => void }) {
  const raw = item.detail.trim()
  const showRaw = raw !== "" && !item.diff && !item.reply
  return (
    <details className="group rounded-lg border bg-muted/30 px-3 py-2 text-[12.5px]" data-testid="inbox-tech-details">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 font-medium text-muted-foreground hover:text-foreground">
        <ChevronDownIcon className="size-3.5 transition-transform group-open:rotate-180" />Details
      </summary>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12px]">
        {item.task && (
          <>
            <dt className="text-faint">Task</dt>
            <dd>{onOpenTask ? <button onClick={onOpenTask} className="font-mono text-primary hover:underline">#{item.task}</button> : <span className="font-mono">#{item.task}</span>}</dd>
          </>
        )}
        {tool && (<><dt className="text-faint">Tool</dt><dd className="font-mono">{tool}</dd></>)}
        <dt className="text-faint">Item</dt><dd className="font-mono break-all">{item.id}</dd>
        {item.due && (<><dt className="text-faint">Note</dt><dd>{item.due}</dd></>)}
      </dl>
      {showRaw && <div className="mt-2 max-h-80 overflow-y-auto rounded-md border bg-card px-3 py-2"><DocMarkdown text={raw} dividers /></div>}
    </details>
  )
}
