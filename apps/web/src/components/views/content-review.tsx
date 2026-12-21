"use client"

// The campaign's Content tab, "To approve": a grid of posts and profile kits
// with platform and status filters, and a large detail view that draws each
// item exactly as the platform will show it, with Approve / Request changes /
// Skip (the `content_item_decide` RPC). Rows update live through realtime.

import * as React from "react"
import { CheckIcon, ImagePlusIcon, ChevronLeftIcon, ChevronRightIcon, Loader2Icon, MessageSquareIcon, ShieldCheckIcon, SkipForwardIcon } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { AgentAvatar } from "@/components/agent"
import { PostPreview, type PostPreviewInput } from "@/components/post-preview"
import { ProfileFields, ProfilePreview } from "@/components/profile-preview"
import { AGENTS, agent, type AgentId } from "@/lib/mock"
import { NEW_BRAND, useBrandIdentity } from "@/lib/data/brand-identity"
import { useProjects } from "@/lib/data/projects"
import { GENERATE_IMAGE_NOTE, contentPlatform, decideContentItem, missingImage, type ContentDecision, type ContentItemView } from "@/lib/data/content-items"
import { formatDateTime } from "@/lib/time"
import { cn } from "@/lib/utils"

/* ---------------- Filters ---------------- */

export const STATUS_FILTERS = ["pending", "approved", "skipped"] as const
export type StatusFilter = (typeof STATUS_FILTERS)[number]

/** "Pending" also covers a draft (not reviewed yet); "approved" also a post that moved on to scheduled/published. */
export function matchesStatus(status: string, f: StatusFilter): boolean {
  if (f === "approved") return ["approved", "scheduled", "published"].includes(status)
  if (f === "pending") return status === "pending" || status === "draft"
  return status === f
}

export const PLATFORM_FILTERS = [
  { id: "all", label: "All" },
  { id: "facebook", label: "Facebook Page" },
  { id: "instagram", label: "Instagram" },
  { id: "linkedin", label: "LinkedIn" },
  { id: "profile", label: "Profiles" },
  { id: "other", label: "Other" },
] as const
export type PlatformFilter = (typeof PLATFORM_FILTERS)[number]["id"]

const platformOf = contentPlatform

function matchesPlatform(item: ContentItemView, p: PlatformFilter): boolean {
  return p === "all" || platformOf(item) === p
}

const STATUS_STYLE: Record<string, string> = {
  draft: "bg-muted text-muted-foreground",
  pending: "bg-warning-soft text-warning",
  approved: "bg-success-soft text-success",
  scheduled: "bg-primary-soft text-primary",
  published: "bg-success-soft text-success",
  skipped: "bg-muted text-muted-foreground",
}

function isAgentId(id: string): id is AgentId {
  return AGENTS.some((a) => a.id === id)
}

function initialsOf(name: string): string {
  return name.split(/\s+/).filter(Boolean).map((w) => w[0]!.toUpperCase()).join("").slice(0, 2)
}

/** Narrow screens get a bottom sheet instead of the centred dialog. */
function useIsMobile(): boolean {
  return React.useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia("(max-width: 767px)")
      mq.addEventListener("change", cb)
      return () => mq.removeEventListener("change", cb)
    },
    () => window.matchMedia("(max-width: 767px)").matches,
    () => false,
  )
}

/** The names the previews show: the Page's and Sonny's on LinkedIn. */
function useNames(item: ContentItemView | undefined) {
  const brand = useBrandIdentity()
  const { projects } = useProjects()
  // The brand kit's name; an empty kit ("New brand") falls back to the project's own name.
  const project = projects.find((p) => p.active)?.name
  const workspace = (brand.name && brand.name !== NEW_BRAND.name ? brand.name : project) || brand.name || "Your Page"
  // Facebook / Instagram: the connected Page itself, then the channel's own name, then the brand.
  const social = item?.channel === "facebook" || item?.channel === "instagram"
  const page = (social && item?.postsFrom) || (item?.channelName && item.channel !== "linkedin" ? item.channelName : workspace)
  const person = item?.channel === "linkedin" && item.channelName ? item.channelName : "Author not set"
  return { page, person, headline: workspace, workspace, handle: item?.channel === "instagram" ? item.channelName ?? brand.handle : brand.handle }
}

/** The post as the shared preview takes it: the same input for the grid's card and the detail. */
function previewInput(item: ContentItemView, names: ReturnType<typeof useNames>, platform: PostPreviewInput["platform"]): PostPreviewInput {
  const ig = platform === "instagram"
  return {
    platform,
    name: platform === "linkedin" ? names.person : names.page,
    ...(platform !== "linkedin" && item.postsFromAvatar ? { avatarUrl: item.postsFromAvatar } : {}),
    ...(platform === "linkedin" ? { headline: names.headline } : {}),
    // An Instagram handle has no spaces or dots at the end: keep the channel's own handle when it has one.
    ...(ig && names.handle ? { handle: names.handle.replace(/\.(ai|com|vn)$/i, "").replace(/\s+/g, "") } : {}),
    text: item.text,
    ...(item.imageUrl ? { imageUrl: item.imageUrl } : {}),
    ...(item.images ? { images: item.images } : {}),
    ...(item.format ? { format: item.format } : {}),
    ...(item.slides ? { slides: item.slides } : {}),
    ...(item.scheduledAt ? { publishAt: item.scheduledAt } : {}),
    visual: item.visual && item.visual !== item.title ? item.visual : item.title,
    presigned: true,
  }
}

/* ---------------- Grid ---------------- */

export function ContentReview({ items, footer }: { items: ContentItemView[]; footer?: (item: ContentItemView) => React.ReactNode }) {
  const [status, setStatus] = React.useState<StatusFilter>("pending")
  const [platform, setPlatform] = React.useState<PlatformFilter>("all")
  const [openId, setOpenId] = React.useState<string | null>(null)
  const list = items.filter((i) => matchesStatus(i.status, status) && matchesPlatform(i, platform))

  return (
    <div className="h-full overflow-y-auto">
      <div className="px-4 pt-5 pb-6 md:px-6">
        <h1 className="text-xl font-semibold">Approvals</h1>
        <p className="mt-0.5 text-[13.5px] text-muted-foreground">Bea queues every post and profile kit here. Zip only publishes what you approve. Ollie&apos;s brand score is shown on each one.</p>
        <div className="mt-5 flex gap-1 overflow-x-auto overflow-y-hidden border-b [scrollbar-width:none]">
          {STATUS_FILTERS.map((x) => (
            <button key={x} onClick={() => setStatus(x)} aria-pressed={status === x} className={cn("-mb-px shrink-0 border-b-2 px-3 py-2 text-[13.5px] font-medium capitalize", status === x ? "border-primary text-foreground" : "border-transparent text-muted-foreground")}>
              {x} <span className="text-faint">{items.filter((i) => matchesStatus(i.status, x) && matchesPlatform(i, platform)).length}</span>
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Platform">
          {PLATFORM_FILTERS.map((p) => {
            const n = items.filter((i) => matchesStatus(i.status, status) && matchesPlatform(i, p.id)).length
            return (
              <button
                key={p.id}
                onClick={() => setPlatform(p.id)}
                aria-pressed={platform === p.id}
                className={cn("inline-flex h-7 items-center gap-1 rounded-full border px-3 text-[12.5px] font-medium", platform === p.id ? "border-primary bg-primary-soft text-primary" : "bg-card text-muted-foreground hover:border-border-strong hover:text-foreground")}
              >
                {p.label} <span className={cn(platform === p.id ? "text-primary/70" : "text-faint")}>{n}</span>
              </button>
            )
          })}
        </div>
        <div className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(min(100%,340px),1fr))] gap-4" data-testid="content-grid">
          {list.map((item) => <ContentCard key={item.id} item={item} onOpen={() => setOpenId(item.id)} footer={footer?.(item)} />)}
          {list.length === 0 && <p className="text-[13.5px] text-muted-foreground">Nothing here.</p>}
        </div>
      </div>
      <ContentDetail items={items} list={list} openId={openId} onOpenId={setOpenId} />
    </div>
  )
}

function StatusPill({ status }: { status: string }) {
  return <span className={cn("inline-flex h-5 shrink-0 items-center rounded-full px-2 text-[11.5px] font-medium capitalize", STATUS_STYLE[status] ?? "bg-muted text-muted-foreground")}>{status}</span>
}

function PlatformBadge({ item }: { item: ContentItemView }) {
  const p = platformOf(item)
  if (p === "profile") {
    const li = item.profile?.platform === "linkedin"
    return <span className={cn("inline-flex shrink-0 items-center rounded px-1.5 py-px text-[11px] font-semibold text-white", li ? "bg-[#0a66c2]" : "bg-fb")}>{li ? "LinkedIn profile" : "Facebook Page profile"}</span>
  }
  if (p === "facebook") return <span className="inline-flex shrink-0 items-center rounded bg-fb px-1.5 py-px text-[11px] font-semibold text-white">Facebook</span>
  if (p === "instagram") return <span className="inline-flex shrink-0 items-center rounded bg-[linear-gradient(45deg,#f58529,#dd2a7b,#8134af)] px-1.5 py-px text-[11px] font-semibold text-white">Instagram</span>
  if (p === "linkedin") return <span className="inline-flex shrink-0 items-center rounded bg-[#0a66c2] px-1.5 py-px text-[11px] font-semibold text-white">LinkedIn</span>
  return <span className="shrink-0 rounded bg-muted px-1.5 py-px text-[11px] font-semibold capitalize text-muted-foreground">{item.channel || item.kind}</span>
}

function Score({ value }: { value: number | null }) {
  if (value === null) return null
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 text-[12px] font-medium", value >= 90 ? "text-success" : "text-warning")} title="Ollie's brand score">
      <ShieldCheckIcon className="size-3.5" aria-hidden />{value}
    </span>
  )
}

/** The item on its platform, at the card's width: the same drawing as the detail view. */
function Thumbnail({ item }: { item: ContentItemView }) {
  const names = useNames(item)
  const p = platformOf(item)
  if (p === "profile" && item.profile) {
    const kit = item.profile
    const name = kit.name ?? (kit.platform === "linkedin" ? names.person : names.page)
    return (
      <div className="overflow-hidden rounded-lg border bg-white text-[#080809]">
        <div className="relative aspect-[3/1] w-full" style={{ background: kit.coverImageUrl ? "#e4e6eb" : "linear-gradient(135deg, var(--primary), color-mix(in oklab, var(--primary) 45%, #0f172a))" }}>
          {kit.coverImageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={kit.coverImageUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
          )}
        </div>
        <div className="px-3 pb-3">
          {kit.profileImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={kit.profileImageUrl} alt="" className="relative z-10 -mt-6 size-12 rounded-full object-cover ring-[3px] ring-white" />
          ) : (
            <span className="relative z-10 -mt-6 grid size-12 place-items-center rounded-full bg-[#1c2b33] text-[14px] font-bold text-white ring-[3px] ring-white">{initialsOf(name)}</span>
          )}
          <div className="mt-1 truncate text-[14px] font-bold">{name}</div>
          <div className="truncate text-[12px] text-[#65686c]">{kit.headline ?? kit.category ?? (kit.platform === "linkedin" ? "LinkedIn profile" : "Facebook Page")}</div>
          {(kit.bio ?? kit.about) && <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-[17px]">{kit.bio ?? kit.about}</p>}
          {kit.cta && <span className={cn("mt-2 inline-flex h-6 items-center rounded px-2 text-[11.5px] font-semibold", kit.platform === "linkedin" ? "rounded-full border border-[#0a66c2] text-[#0a66c2]" : "bg-[#0866ff] text-white")}>{kit.cta.label}</span>}
        </div>
      </div>
    )
  }
  if (p === "other" || p === "profile") {
    return (
      <div className="rounded-lg border bg-muted/30 p-3">
        <div className="text-[13px] font-medium">{item.title}</div>
        <p className="mt-1 line-clamp-6 whitespace-pre-wrap text-[13px] text-foreground/90">{item.text}</p>
      </div>
    )
  }
  return <PostPreview compact post={previewInput(item, names, p)} />
}

function ContentCard({ item, onOpen, footer }: { item: ContentItemView; onOpen: () => void; footer?: React.ReactNode }) {
  const label = item.kind === "profile" ? item.title || "Profile kit" : item.title || "Post"
  return (
    <div className="flex flex-col rounded-xl border bg-card transition-colors hover:border-border-strong" data-testid="content-card">
      <button onClick={onOpen} aria-label={`Open ${label}`} className="flex flex-1 flex-col text-left outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-t-xl">
        <div className="flex w-full min-w-0 items-center gap-2 border-b px-3 py-2 text-[12.5px]">
          <PlatformBadge item={item} />
          {item.when && <span className="shrink-0 text-muted-foreground">{item.when}</span>}
          {(item.segment ?? item.persona) && item.kind !== "profile" && <span className="min-w-0 truncate text-faint">· {item.segment ?? item.persona}</span>}
          {item.ab && <span className="shrink-0 rounded bg-primary-soft px-1.5 py-px text-[11px] font-semibold text-primary" title={`A/B test: ${item.ab.test}`}>A/B · {item.ab.variant}</span>}
          <span className="ml-auto" />
          <Score value={item.brandScore} />
        </div>
        {item.quality && !item.quality.pass && (
          <div className="w-full border-b bg-warning-soft px-3 py-1.5 text-[12px] text-warning">
            <span className="font-semibold">Ollie {item.quality.average}/5 · below the bar</span>
          </div>
        )}
        <div className="w-full p-3"><Thumbnail item={item} /></div>
      </button>
      {footer}
      <div className="mt-auto flex items-center gap-1.5 border-t px-3 py-2">
        {isAgentId(item.author) ? (
          <><AgentAvatar id={item.author} size={18} /><span className="text-[12px] text-faint">by {agent(item.author).name}</span></>
        ) : (
          <span className="text-[12px] text-faint">by {item.author || "the crew"}</span>
        )}
        <span className="ml-auto" />
        <StatusPill status={item.status} />
      </div>
    </div>
  )
}

/* ---------------- Detail ---------------- */

const DONE_TEXT: Record<string, string> = { approved: "Approved", skipped: "Skipped", queued: "Change request sent" }

function ContentDetail({ items, list, openId, onOpenId }: { items: ContentItemView[]; list: ContentItemView[]; openId: string | null; onOpenId: (id: string | null) => void }) {
  const mobile = useIsMobile()
  const [lastIdx, setLastIdx] = React.useState(0)
  const item = openId ? items.find((i) => i.id === openId) : undefined
  const idx = item ? list.findIndex((i) => i.id === item.id) : -1
  if (idx >= 0 && idx !== lastIdx) setLastIdx(idx)
  // A decided item leaves the filtered list: the one after it took its place.
  const prev = idx >= 0 ? list[idx - 1] : list[lastIdx - 1]
  const next = idx >= 0 ? list[idx + 1] : list[lastIdx]
  const open = Boolean(item)

  const navRef = React.useRef({ prev, next })
  React.useEffect(() => {
    navRef.current = { prev, next }
  })
  React.useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return
      const to = e.key === "ArrowLeft" ? navRef.current.prev : e.key === "ArrowRight" ? navRef.current.next : undefined
      if (to) {
        e.preventDefault()
        onOpenId(to.id)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, onOpenId])

  const onOpenChange = (o: boolean) => {
    if (!o) onOpenId(null)
  }
  const body = item ? (
    <DetailBody
      key={item.id}
      item={item}
      position={idx >= 0 ? `${idx + 1} / ${list.length}` : ""}
      onPrev={prev ? () => onOpenId(prev.id) : undefined}
      onNext={next ? () => onOpenId(next.id) : undefined}
      onDecided={() => next && onOpenId(next.id)}
    />
  ) : null

  if (mobile) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="bottom" className="h-[94dvh] gap-0 rounded-t-2xl p-0" data-testid="content-detail">
          <SheetTitle className="sr-only">{item?.title || "Content item"}</SheetTitle>
          <SheetDescription className="sr-only">Preview and decide on this item.</SheetDescription>
          {body}
        </SheetContent>
      </Sheet>
    )
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[min(92vh,980px)] max-w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[1180px]" data-testid="content-detail">
        <DialogTitle className="sr-only">{item?.title || "Content item"}</DialogTitle>
        <DialogDescription className="sr-only">Preview and decide on this item. Use the left and right arrow keys to move between items.</DialogDescription>
        {body}
      </DialogContent>
    </Dialog>
  )
}

function DetailBody({ item, position, onPrev, onNext, onDecided }: { item: ContentItemView; position: string; onPrev?: () => void; onNext?: () => void; onDecided: () => void }) {
  const names = useNames(item)
  const [busy, setBusy] = React.useState<ContentDecision | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [done, setDone] = React.useState<string | null>(null)
  const [notReady, setNotReady] = React.useState<string | null>(null)
  const [noteOpen, setNoteOpen] = React.useState(false)
  const [note, setNote] = React.useState("")
  const noteRef = React.useRef<HTMLTextAreaElement>(null)
  const decidable = item.status === "pending" || item.status === "draft"
  const noImage = missingImage(item)

  async function decide(decision: ContentDecision, preset?: string) {
    if (busy) return
    const text = preset ?? note
    if (decision === "request_changes" && text.trim() === "") {
      setError("Write what should change.")
      noteRef.current?.focus()
      return
    }
    setBusy(decision)
    setError(null)
    const r = await decideContentItem(item.id, decision, decision === "request_changes" ? text : undefined)
    setBusy(null)
    if (r.ok) {
      setDone(`${DONE_TEXT[r.status] ?? "Saved"}${r.via === "inbox" ? " (through the Inbox)" : ""}.`)
      setNoteOpen(false)
      setNote("")
      onDecided()
      return
    }
    if (r.status === "not_ready") setNotReady(r.detail ?? "The publish approval opens after the review step.")
    else setError(r.error ?? "Could not save the decision. Try again.")
  }

  const openNote = () => {
    setNoteOpen(true)
    window.setTimeout(() => noteRef.current?.focus(), 0)
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Header */}
      <div className="flex shrink-0 items-center gap-2 border-b py-2.5 pr-12 pl-4">
        <PlatformBadge item={item} />
        <span className="min-w-0 truncate text-[14px] font-semibold">{item.title || (item.kind === "profile" ? "Profile kit" : "Post")}</span>
        <StatusPill status={item.status} />
        <div className="ml-auto flex items-center gap-1">
          {position && <span className="mr-1 text-[12px] text-faint tabular-nums">{position}</span>}
          <button onClick={onPrev} disabled={!onPrev} aria-label="Previous item" title="Previous (←)" className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40">
            <ChevronLeftIcon className="size-4" />
          </button>
          <button onClick={onNext} disabled={!onNext} aria-label="Next item" title="Next (→)" className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40">
            <ChevronRightIcon className="size-4" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex flex-col lg:flex-row lg:items-start">
          <div className="flex min-w-0 flex-1 flex-col gap-5 bg-muted/40 p-4 md:p-6">
            <PlatformRender item={item} names={names} />
            {item.profile && <ProfileFields kit={item.profile} storageKey={`rr:profile-kit:${item.id}`} />}
          </div>
          <MetaPanel item={item} />
        </div>
      </div>

      {/* Actions */}
      <div className="shrink-0 border-t bg-card px-4 py-2.5" data-testid="content-actions">
        {noteOpen && decidable && (
          <div className="mb-2.5">
            <textarea
              ref={noteRef}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              placeholder="What should change?"
              aria-label="What should change"
              disabled={busy !== null}
              className="w-full rounded-lg border bg-card p-2.5 text-[13.5px] leading-6 outline-none focus:border-primary disabled:opacity-60"
            />
          </div>
        )}
        {notReady && <p className="mb-2 text-[12.5px] text-warning" role="status">{notReady}</p>}
        {error && <p className="mb-2 text-[12.5px] text-destructive" role="alert">{error}</p>}
        {done && <p className="mb-2 text-[12.5px] text-success" role="status">{done}</p>}
        {decidable ? (
          <div className="flex flex-wrap items-center gap-2">
            {noteOpen ? (
              <>
                <button onClick={() => void decide("request_changes")} disabled={busy !== null || note.trim() === ""} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-[13px] font-medium text-white disabled:opacity-60">
                  {busy === "request_changes" ? <Loader2Icon className="size-3.5 animate-spin" /> : <MessageSquareIcon className="size-3.5" />}Send change request
                </button>
                <button onClick={() => { setNoteOpen(false); setError(null) }} className="inline-flex h-8 items-center rounded-lg border px-3 text-[13px] font-medium hover:bg-accent">Cancel</button>
                <span className="text-[12px] text-faint">The author redoes it with your note.</span>
              </>
            ) : (
              <>
                {noImage && (
                  <button onClick={() => void decide("request_changes", GENERATE_IMAGE_NOTE)} disabled={busy !== null} title="Ask the author to make the image now; the caption stays" className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-[13px] font-medium text-white disabled:opacity-60" data-testid="generate-image">
                    {busy === "request_changes" ? <Loader2Icon className="size-3.5 animate-spin" /> : <ImagePlusIcon className="size-3.5" />}Generate image
                  </button>
                )}
                <button onClick={() => void decide("approve")} disabled={busy !== null || notReady !== null || noImage} title={noImage ? "This post has no image yet: generate it first" : undefined} className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium disabled:opacity-60", noImage ? "border text-muted-foreground" : "bg-primary text-white")}>
                  {busy === "approve" ? <Loader2Icon className="size-3.5 animate-spin" /> : <CheckIcon className="size-3.5" />}Approve
                </button>
                {noImage && <span className="text-[12px] text-warning">No image yet: generate it before approving.</span>}
                <button onClick={openNote} disabled={busy !== null} className="inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[13px] font-medium hover:bg-accent disabled:opacity-60">
                  <MessageSquareIcon className="size-3.5" />Request changes
                </button>
                <button onClick={() => void decide("skip")} disabled={busy !== null} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-60">
                  {busy === "skip" ? <Loader2Icon className="size-3.5 animate-spin" /> : <SkipForwardIcon className="size-3.5" />}Skip
                </button>
                <span className="ml-auto hidden text-[11.5px] text-faint md:inline">← → to move · Esc to close</span>
              </>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
            <span>This item is <span className="font-medium capitalize text-foreground">{item.status}</span>.</span>
            <span className="ml-auto hidden text-[11.5px] text-faint md:inline">← → to move · Esc to close</span>
          </div>
        )}
      </div>
    </div>
  )
}

function PlatformRender({ item, names }: { item: ContentItemView; names: ReturnType<typeof useNames> }) {
  const p = platformOf(item)
  if (p === "profile" && item.profile) {
    return <ProfilePreview kit={item.profile} fallbackName={item.profile.platform === "linkedin" ? names.person : names.page} />
  }
  if (p === "facebook" || p === "instagram" || p === "linkedin") {
    const bg = p === "facebook" ? "bg-[#f0f2f5]" : p === "linkedin" ? "bg-[#f4f2ee]" : "bg-white"
    return (
      <div className={cn("rounded-xl px-2 py-3", bg)}>
        <PostPreview post={previewInput(item, names, p)} />
      </div>
    )
  }
  return (
    <div className="mx-auto w-full max-w-[640px] rounded-xl border bg-card p-4">
      <div className="text-[15px] font-semibold">{item.title}</div>
      <p className="mt-2 text-[14px] leading-6 whitespace-pre-wrap">{item.text}</p>
    </div>
  )
}

function MetaRow({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 py-1.5 text-[13px]">
      <span className="w-[104px] shrink-0 text-faint">{k}</span>
      <span className="min-w-0 flex-1 break-words">{children}</span>
    </div>
  )
}

function MetaPanel({ item }: { item: ContentItemView }) {
  const scheduled = item.scheduledAt ? new Date(item.scheduledAt) : null
  return (
    <aside className="flex w-full shrink-0 flex-col gap-4 border-t p-4 lg:w-[320px] lg:border-t-0 lg:border-l" data-testid="content-meta">
      <div className="divide-y">
        {item.task && <MetaRow k="Task">{item.task}</MetaRow>}
        <MetaRow k="Author">
          {isAgentId(item.author) ? (
            <span className="inline-flex items-center gap-1.5"><AgentAvatar id={item.author} size={18} />{agent(item.author).name}</span>
          ) : (
            item.author || "The crew"
          )}
        </MetaRow>
        <MetaRow k="Channel"><span className="capitalize">{item.channel || item.kind}</span>{item.channelName ? ` · ${item.channelName}` : ""}</MetaRow>
        {item.postsFrom ? (
          <MetaRow k="Posts from">
            {item.postsFrom}
            {item.channelName && item.channel === "linkedin" && item.postsFrom !== item.channelName ? <span className="text-muted-foreground"> (test account, speaks as {item.channelName})</span> : null}
          </MetaRow>
        ) : null}
        {(scheduled && !Number.isNaN(scheduled.getTime())) ? (
          <MetaRow k="Scheduled">{formatDateTime(scheduled)} <span className="text-faint">(Vietnam time)</span></MetaRow>
        ) : item.when ? <MetaRow k="When">{item.when}</MetaRow> : null}
        {item.segment && <MetaRow k="Segment">{item.segment}</MetaRow>}
        {item.persona && item.persona !== item.author && <MetaRow k="Persona">{item.persona}</MetaRow>}
        {item.hook && <MetaRow k="Hook">{item.hook}</MetaRow>}
        {item.language && <MetaRow k="Language">{item.language}</MetaRow>}
        {item.ab && <MetaRow k="A/B test">{item.ab.test} · variant {item.ab.variant}</MetaRow>}
        {item.approvedClaims !== undefined && <MetaRow k="Approved claims">{item.approvedClaims}</MetaRow>}
        {item.brandScore !== null && <MetaRow k="Brand score"><Score value={item.brandScore} /></MetaRow>}
      </div>
      {item.quality && (
        <div className={cn("rounded-lg px-3 py-2 text-[12.5px] leading-5", item.quality.pass ? "bg-success/5 text-success" : "bg-warning-soft text-warning")}>
          <span className="font-semibold">Ollie {item.quality.average}/5 {item.quality.pass ? "· passed" : "· below the bar"}</span>
          {item.quality.rewritten && <span> · rewritten by Ollie</span>}
          {item.quality.problem && <span className="block text-foreground/70">{item.quality.problem}</span>}
        </div>
      )}
      {item.changeRequest && (
        <div className="rounded-lg border border-dashed px-3 py-2 text-[12.5px] leading-5">
          <div className="font-medium text-muted-foreground">Your last change request</div>
          <p className="mt-0.5 whitespace-pre-wrap">{item.changeRequest}</p>
        </div>
      )}
      {item.permalink && (
        <a href={item.permalink} target="_blank" rel="noopener noreferrer" className="text-[13px] font-medium text-primary hover:underline">View the published post</a>
      )}
    </aside>
  )
}
