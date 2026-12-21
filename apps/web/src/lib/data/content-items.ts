"use client"

// Content tab data: `content_items` (posts, emails, ads) with the status and the
// preview fields the prototype's approval cards show. Reads Supabase through the
// shared live-rows hook so the list updates on realtime; falls back to the mock
// POSTS while loading or when the app runs on mock data.

import { publicStorageUrl } from "../message-text"
import { formatSlot } from "../time"
import * as React from "react"
import type { Json, Row } from "@rr/db"
import { getClient, IS_MOCK } from "./client"
import { useLiveRows } from "./realtime"
import { POSTS } from "../mock"
import type { Post, PostStatus } from "../mock"

/** One row of the Content tab, in the shape the cards render. */
export type ContentItemView = {
  id: string
  /** `content_items.kind`: post, email, ad (comments live in their own subtab). */
  kind: string
  /** `content_items.status`: draft, pending, approved, scheduled, published, skipped. */
  status: string
  /** `campaign_channels.kind` (facebook, instagram, linkedin, email, landing) or "". */
  channel: string
  persona: string
  text: string
  /** The visual the post carries, shown on the mock image in the preview. */
  visual: string
  hue: number
  when: string
  brandScore: number | null
  author: string
  title: string
  /** The rendered post image (meta.image_url), not a placeholder. */
  imageUrl?: string
  /** A carousel's images in order (meta.image_urls), the first being imageUrl. */
  images?: string[]
  /** Single image, carousel, reel or story (meta.format, else read from the visual). */
  format?: PostFormat
  /** How many slides a carousel has, when known. */
  slides?: number
  /** Ollie's quality review: average of the rubric (1-5), pass, the biggest problem, and whether Ollie rewrote it. */
  quality?: { average: number; pass: boolean; problem: string; rewritten: boolean }
  /** Who the post is for and in which language. */
  segment?: string
  language?: string
  /** A/B pair: the shared topic and this post's variant ("A" or "B"). */
  ab?: { test: string; variant: string }
  /** The published post's public URL (content_items.permalink). */
  permalink?: string
  /** LinkedIn numbers the owner typed in (LinkedIn returns none for a personal profile). */
  linkedinStats?: LinkedInStats
  /** A profile kit's proposed fields (kind = 'profile', `meta.profile`). */
  profile?: ProfileKit
  /** The plan task that wrote it (`meta.task`, e.g. "T11"). */
  task?: string
  /** ISO time it goes out (content_items.scheduled_at). */
  scheduledAt?: string
  hook?: string
  /** How many claims Ollie approved for it (`meta.approved_claims`). */
  approvedClaims?: number
  /** The owner's last change request (`meta.change_request`). */
  changeRequest?: string
  /** The channel's own name (campaign_channels.name / handle): the Page name in the preview. */
  channelName?: string
  /** The connected account the channel publishes from (may be a test stand-in for the author). */
  postsFrom?: string
  /** That account's picture (the Page's profile photo), for the preview's avatar. */
  postsFromAvatar?: string
  /** The author planned a visual (meta.visual), so the post is not finished without its image. */
  wantsImage?: boolean
}

/** A proposed Facebook Page or LinkedIn profile (content_items.meta.profile). Every field is optional. */
export type ProfileKit = {
  platform: "facebook" | "linkedin"
  name?: string
  handle?: string
  category?: string
  headline?: string
  bio?: string
  about?: string
  cta?: { label: string; url: string }
  website?: string
  location?: string
  pinnedPost?: string
  featured?: { title: string; url?: string; description?: string }[]
  profileImageNote?: string
  coverImageNote?: string
  profileImageUrl?: string
  coverImageUrl?: string
  checklist?: string[]
}

/** `meta.profile` → ProfileKit; undefined when it is not an object. `fallback` is the platform when the kit has none. */
export function parseProfile(value: Json | null | undefined, fallback?: string): ProfileKit | undefined {
  if (!isRecord(value)) return undefined
  const str = (k: string) => {
    const v = value[k]
    return typeof v === "string" && v.trim() !== "" ? v : undefined
  }
  const platformRaw = str("platform") ?? fallback ?? ""
  const platform: ProfileKit["platform"] = platformRaw.toLowerCase() === "linkedin" ? "linkedin" : "facebook"
  const cta = isRecord(value.cta) && typeof value.cta.label === "string" && value.cta.label.trim() !== "" ? { label: value.cta.label, url: typeof value.cta.url === "string" ? value.cta.url : "" } : undefined
  const featured = Array.isArray(value.featured)
    ? value.featured.filter(isRecord).filter((f) => typeof f.title === "string" && f.title.trim() !== "").map((f) => ({
        title: f.title as string,
        ...(typeof f.url === "string" && f.url ? { url: f.url } : {}),
        ...(typeof f.description === "string" && f.description ? { description: f.description } : {}),
      }))
    : undefined
  const checklist = Array.isArray(value.checklist) ? value.checklist.filter((c): c is string => typeof c === "string" && c.trim() !== "") : undefined
  const url = (k: string) => {
    const v = str(k)
    return v && /^https?:\/\//.test(v) ? publicStorageUrl(v) : undefined
  }
  const out: ProfileKit = { platform }
  const set = <K extends keyof ProfileKit>(k: K, v: ProfileKit[K] | undefined) => {
    if (v !== undefined) out[k] = v
  }
  set("name", str("name"))
  set("handle", str("handle"))
  set("category", str("category"))
  set("headline", str("headline"))
  set("bio", str("bio"))
  set("about", str("about"))
  set("cta", cta)
  set("website", str("website"))
  set("location", str("location"))
  set("pinnedPost", str("pinned_post"))
  set("featured", featured && featured.length > 0 ? featured : undefined)
  set("profileImageNote", str("profile_image_note"))
  set("coverImageNote", str("cover_image_note"))
  set("profileImageUrl", url("profile_image_url"))
  set("coverImageUrl", url("cover_image_url"))
  set("checklist", checklist && checklist.length > 0 ? checklist : undefined)
  return out
}

/** The platform limits the copy fields are checked against. */
export const PROFILE_LIMITS = {
  facebookIntro: 101,
  facebookAbout: 255,
  linkedinHeadline: 220,
  linkedinAbout: 2600,
} as const

export type ProfileField = { key: string; label: string; value: string; limit?: number }

/** The fields to copy, in the order the platform's edit screens ask for them. Empty fields are left out. */
export function profileFields(kit: ProfileKit): ProfileField[] {
  const fb = kit.platform === "facebook"
  const rows: (ProfileField | null)[] = [
    kit.name ? { key: "name", label: fb ? "Page name" : "Name", value: kit.name } : null,
    kit.handle ? { key: "handle", label: fb ? "Username" : "Public profile URL", value: kit.handle } : null,
    kit.category ? { key: "category", label: "Category", value: kit.category } : null,
    kit.headline ? { key: "headline", label: "Headline", value: kit.headline, ...(fb ? {} : { limit: PROFILE_LIMITS.linkedinHeadline }) } : null,
    kit.bio ? { key: "bio", label: fb ? "Intro (bio)" : "Bio", value: kit.bio, ...(fb ? { limit: PROFILE_LIMITS.facebookIntro } : {}) } : null,
    kit.about ? { key: "about", label: fb ? "About (description)" : "About", value: kit.about, limit: fb ? PROFILE_LIMITS.facebookAbout : PROFILE_LIMITS.linkedinAbout } : null,
    kit.cta ? { key: "cta_label", label: fb ? "Action button" : "Custom button", value: kit.cta.label } : null,
    kit.cta?.url ? { key: "cta_url", label: "Button link", value: kit.cta.url } : null,
    kit.website ? { key: "website", label: "Website", value: kit.website } : null,
    kit.location ? { key: "location", label: "Location", value: kit.location } : null,
    kit.pinnedPost ? { key: "pinned_post", label: "Pinned post", value: kit.pinnedPost } : null,
    ...(kit.featured ?? []).map((f, i) => ({ key: `featured_${i}`, label: `Featured ${i + 1}`, value: [f.title, f.description, f.url].filter(Boolean).join("\n") })),
    kit.profileImageNote ? { key: "profile_image_note", label: "Profile photo", value: kit.profileImageNote } : null,
    kit.coverImageNote ? { key: "cover_image_note", label: fb ? "Cover photo" : "Banner", value: kit.coverImageNote } : null,
  ]
  return rows.filter((r): r is ProfileField => r !== null)
}

/** Which platform chip of the Content tab an item belongs to. */
/**
 * A post that still needs its image (owner 10 Dec): Instagram always shows
 * one, and a Facebook post whose author planned a visual is not finished
 * without it. Such a post cannot be approved until the image is there.
 */
export function missingImage(item: Pick<ContentItemView, "kind" | "channel" | "wantsImage" | "imageUrl" | "images">): boolean {
  const platform = contentPlatform(item)
  if (platform !== "facebook" && platform !== "instagram") return false
  if (item.imageUrl || (item.images?.length ?? 0) > 0) return false
  // Same rule as the server (content_item_needs_image): Instagram, or a planned visual.
  return platform === "instagram" || item.wantsImage === true
}

/** The change request "Generate image" sends: the author makes the image and keeps the text. */
export const GENERATE_IMAGE_NOTE =
  "Generate the image for this post now with media.generate, from its visual brief and in the brand kit's look. Keep the caption as it is."

export function contentPlatform(item: Pick<ContentItemView, "kind" | "channel">): "facebook" | "instagram" | "linkedin" | "profile" | "other" {
  if (item.kind === "profile") return "profile"
  if (item.channel === "facebook") return "facebook"
  if (item.channel === "instagram") return "instagram"
  if (item.channel === "linkedin") return "linkedin"
  return "other"
}

export type ContentDecision = "approve" | "skip" | "request_changes"

/** What `content_item_decide` answered. `ok` for approved / skipped / queued. */
export type ContentDecisionResult = { ok: boolean; status: string; detail?: string; via?: string; error?: string }

const DECISION_ERRORS: Record<string, string> = {
  not_ready: "The publish approval opens after the review step.",
  needs_image: "This post has no image yet: generate it before approving.",
  already_decided: "This item was already decided.",
  missing_note: "Write what should change.",
  forbidden: "You cannot decide on this item.",
  not_found: "This item is gone.",
  invalid_decision: "Unknown decision.",
}

/** Approve, skip or send back one content item (the `content_item_decide` RPC). Mock mode resolves ok. */
export async function decideContentItem(id: string, decision: ContentDecision, note?: string): Promise<ContentDecisionResult> {
  const okStatus = decision === "approve" ? "approved" : decision === "skip" ? "skipped" : "queued"
  if (decision === "request_changes" && (note ?? "").trim() === "") return { ok: false, status: "missing_note", error: DECISION_ERRORS.missing_note }
  const client = getClient()
  if (IS_MOCK || !client) return { ok: true, status: okStatus }
  const { data, error } = await client.rpc("content_item_decide" as never, {
    p_id: id,
    p_decision: decision,
    p_note: note?.trim() ? note.trim() : null,
  } as never)
  if (error) return { ok: false, status: "error", error: error.message }
  const res = (data ?? {}) as { status?: string; detail?: string; via?: string }
  const status = res.status ?? "unknown"
  const ok = status === "approved" || status === "skipped" || status === "queued"
  return {
    ok,
    status,
    ...(res.detail ? { detail: res.detail } : {}),
    ...(res.via ? { via: res.via } : {}),
    ...(ok ? {} : { error: res.detail ?? DECISION_ERRORS[status] ?? `Could not save the decision (${status}).` }),
  }
}

export type LinkedInStats = { impressions?: number; reactions?: number; comments?: number; enteredAt?: string }

function linkedinStatsOf(meta: Record<string, Json>): LinkedInStats | undefined {
  const s = meta.linkedin_stats
  if (!isRecord(s)) return undefined
  const n = (k: string) => (typeof s[k] === "number" ? { [k]: s[k] as number } : {})
  return { ...n("impressions"), ...n("reactions"), ...n("comments"), ...(typeof s.entered_at === "string" ? { enteredAt: s.entered_at } : {}) }
}

/** "View on LinkedIn" / "View on Facebook" for a published post's link. */
export function viewLabel(channel: string): string {
  if (channel === "linkedin") return "View on LinkedIn"
  if (channel === "instagram") return "View on Instagram"
  return "View on Facebook"
}

/** The three numbers from the form, or the problem to show. Empty fields are left out. */
export function parseLinkedInStats(form: { impressions: string; reactions: string; comments: string }): { ok: true; stats: { impressions: number | null; reactions: number | null; comments: number | null } } | { ok: false; error: string } {
  const read = (v: string): number | null | undefined => {
    const t = v.replace(/[,\s]/g, "")
    if (t === "") return null
    return /^\d+$/.test(t) ? Number(t) : undefined
  }
  const impressions = read(form.impressions)
  const reactions = read(form.reactions)
  const comments = read(form.comments)
  if (impressions === undefined || reactions === undefined || comments === undefined) return { ok: false, error: "Use whole numbers (0 or more)." }
  if (impressions === null && reactions === null && comments === null) return { ok: false, error: "Add at least one number." }
  return { ok: true, stats: { impressions, reactions, comments } }
}

/** Save the owner's LinkedIn numbers on the post (content_items.meta.linkedin_stats). */
export async function saveLinkedInStats(id: string, stats: { impressions: number | null; reactions: number | null; comments: number | null }): Promise<{ ok: boolean; error?: string }> {
  const client = getClient()
  if (!client) return { ok: true }
  const { data, error } = await client.rpc("set_linkedin_post_stats" as never, {
    p_content_item_id: id,
    p_impressions: stats.impressions,
    p_reactions: stats.reactions,
    p_comments: stats.comments,
  } as never)
  if (error) return { ok: false, error: error.message }
  const status = (data as { status?: string } | null)?.status
  return status === "ok" ? { ok: true } : { ok: false, error: status === "not_published" ? "Only a published LinkedIn post can have stats." : "Could not save the numbers." }
}

function isRecord(v: Json | null | undefined): v is Record<string, Json> {
  return typeof v === "object" && v !== null && !Array.isArray(v)
}

function textMeta(meta: Record<string, Json>, key: string): string | undefined {
  const v = meta[key]
  return typeof v === "string" ? v : undefined
}

function numberMeta(meta: Record<string, Json>, key: string): number | undefined {
  const v = meta[key]
  return typeof v === "number" ? v : undefined
}

/** "Mon 20:30" in Vietnam time: the form the prototype shows next to a post. */
export function formatWhen(iso: string | null): string {
  return formatSlot(iso)
}

export type PostFormat = "single" | "carousel" | "reel" | "story"

/** The post's format from `meta.format`, else its visual ("Carousel · 5 slides", "Reel · 30s"). */
export function postFormatOf(format: string | undefined, visual: string): { format: PostFormat; slides?: number } {
  const text = `${format ?? ""} ${visual}`.toLowerCase()
  const n = /(\d+)\s*(slides?|ảnh|images?)/.exec(text)
  if (/reel|video/.test(text)) return { format: "reel" }
  if (/story/.test(text)) return { format: "story" }
  if (/carousel|slides?\b/.test(text)) return { format: "carousel", ...(n ? { slides: Math.min(20, Math.max(2, Number(n[1]))) } : {}) }
  return { format: "single" }
}

function qualityOf(meta: Record<string, Json>): ContentItemView["quality"] {
  const q = meta.quality
  if (!isRecord(q) || typeof q.average !== "number") return undefined
  return {
    average: q.average,
    pass: q.pass === true,
    problem: typeof q.problem === "string" ? q.problem : "",
    rewritten: meta.revised_by === "ollie",
  }
}

/** A `content_items` row → the card shape. `channelKind` comes from campaign_channels. */
export function mapContentItem(row: Row<"content_items">, channelKind?: string, channelName?: string): ContentItemView {
  const meta = isRecord(row.meta) ? row.meta : {}
  const quality = qualityOf(meta)
  const firstImage = Array.isArray(meta.image_urls) ? meta.image_urls.find((u): u is string => typeof u === "string") : undefined
  const image = textMeta(meta, "image_url") ?? firstImage
  const profile = row.kind === "profile" ? parseProfile(meta.profile, channelKind ?? textMeta(meta, "channel")) ?? { platform: (channelKind ?? textMeta(meta, "channel")) === "linkedin" ? "linkedin" as const : "facebook" as const } : undefined
  const claims = meta.approved_claims
  const images = (Array.isArray(meta.image_urls) ? meta.image_urls : [])
    .filter((u): u is string => typeof u === "string" && /^https?:\/\//.test(u) && !u.startsWith("https://placehold.co"))
    .map((u) => publicStorageUrl(u))
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    channel: channelKind ?? textMeta(meta, "channel") ?? "",
    persona: textMeta(meta, "persona") ?? (row.author ?? ""),
    text: row.body ?? "",
    visual: textMeta(meta, "visual") ?? (row.title ?? "Post"),
    ...(textMeta(meta, "visual") ? { wantsImage: true } : {}),
    hue: numberMeta(meta, "hue") ?? 210,
    // The real schedule wins over a label an agent wrote; both read in Vietnam time.
    when: row.scheduled_at ? formatWhen(row.scheduled_at) : (textMeta(meta, "when") ?? formatWhen(row.created_at)),
    brandScore: numberMeta(meta, "brand_score") ?? (quality ? Math.round(quality.average * 20) : null),
    author: row.author ?? "",
    title: row.title ?? "",
    ...(image && /^https?:\/\//.test(image) && !image.startsWith("https://placehold.co") ? { imageUrl: publicStorageUrl(image) } : {}),
    ...(images.length > 1 ? { images } : {}),
    ...(row.kind === "post" ? postFormatOf(textMeta(meta, "format"), textMeta(meta, "visual") ?? row.title ?? "") : {}),
    ...(quality ? { quality } : {}),
    ...(textMeta(meta, "segment") ? { segment: textMeta(meta, "segment") } : {}),
    ...(textMeta(meta, "language") ? { language: textMeta(meta, "language") } : {}),
    ...(textMeta(meta, "ab_test") && textMeta(meta, "variant") ? { ab: { test: textMeta(meta, "ab_test")!, variant: textMeta(meta, "variant")! } } : {}),
    ...(row.permalink && /^https:\/\//.test(row.permalink) ? { permalink: row.permalink } : {}),
    ...(linkedinStatsOf(meta) ? { linkedinStats: linkedinStatsOf(meta) } : {}),
    ...(profile ? { profile } : {}),
    ...(textMeta(meta, "task") ? { task: textMeta(meta, "task") } : {}),
    ...(row.scheduled_at ? { scheduledAt: row.scheduled_at } : {}),
    ...(textMeta(meta, "hook") ? { hook: textMeta(meta, "hook") } : {}),
    ...(Array.isArray(claims) ? { approvedClaims: claims.length } : {}),
    ...(textMeta(meta, "change_request") ? { changeRequest: textMeta(meta, "change_request") } : {}),
    ...(channelName ? { channelName } : {}),
  }
}

/** The mock POSTS in the same shape, so mock mode renders the same cards. */
export function cardFromPost(post: Post): ContentItemView {
  return {
    id: post.id,
    kind: "post",
    status: post.status,
    channel: post.channel,
    persona: post.persona,
    text: post.text,
    visual: post.visual,
    hue: post.hue,
    when: post.when,
    brandScore: post.brandScore,
    author: "inky",
    title: post.visual,
  }
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

/** Calendar row (Monday = 0) from a "Mon 20:30" label; -1 when it has no weekday. */
export function weekdayIndex(when: string): number {
  return WEEKDAYS.indexOf(when.split(" ")[0])
}

/**
 * A social content item as the calendar's `Post`; null for items the calendar
 * cannot place (email, landing, no weekday in the label).
 */
export function calendarPost(item: ContentItemView): Post | null {
  if (item.channel !== "facebook" && item.channel !== "instagram" && item.channel !== "linkedin") return null
  const day = weekdayIndex(item.when)
  if (day < 0) return null
  const known: Post["status"][] = ["draft", "pending", "approved", "scheduled", "published", "skipped"]
  return {
    id: item.id,
    channel: item.channel,
    persona: item.persona,
    text: item.text,
    visual: item.visual,
    hue: item.hue,
    when: item.when,
    day,
    status: known.find((s) => s === item.status) ?? "pending",
    brandScore: item.brandScore ?? 0,
  }
}

/**
 * The rows the Content tab lists: every kind except comments (those have their
 * own subtab), oldest scheduled first, with the channel kind resolved.
 */
export function contentItems(
  rows: readonly Row<"content_items">[],
  channelKinds: ReadonlyMap<string, string>,
  channelNames?: ReadonlyMap<string, string>,
): ContentItemView[] {
  return rows
    .filter((row) => row.kind !== "comment")
    .slice()
    .sort((a, b) => (a.scheduled_at ?? a.created_at).localeCompare(b.scheduled_at ?? b.created_at))
    .map((row) => mapContentItem(row, row.channel_id ? channelKinds.get(row.channel_id) : undefined, row.channel_id ? channelNames?.get(row.channel_id) : undefined))
}

/** The name a channel shows as its author: its own name unless that is only the platform's ("Facebook Page"), else the handle. */
export function channelDisplayName(c: { name: string | null; handle: string | null; speaks_as?: string | null }): string | undefined {
  // Who the channel speaks as wins: a personal profile shows its author, not the connected test account.
  const voice = (c.speaks_as ?? "").split(/,| - | — /)[0]!.trim()
  if (voice) return voice
  const name = (c.name ?? "").trim()
  if (name && !/^((facebook|linkedin|instagram)( page| profile| company page)?|page|profile)$/i.test(name)) return name
  const handle = (c.handle ?? "").trim().replace(/^@/, "")
  return handle || undefined
}

/** Live content items for the campaign's Content tab; the mock POSTS only in mock mode (empty while loading). */
export function useContentItems(): ContentItemView[] {
  const client = getClient()
  const mock = React.useMemo(() => POSTS.map(cardFromPost), [])
  const { rows, loading } = useLiveRows("content_items")
  const [channelKinds, setChannelKinds] = React.useState<Map<string, string> | null>(null)
  const [channelNames, setChannelNames] = React.useState<Map<string, string>>(() => new Map())
  const [accounts, setAccounts] = React.useState<Map<string, string>>(() => new Map())
  const [avatars, setAvatars] = React.useState<Map<string, string>>(() => new Map())

  React.useEffect(() => {
    if (!client) return
    let active = true
    void (async () => {
      // speaks_as (20261211010000) is not in the generated types yet.
      const { data } = (await client.from("campaign_channels").select("*")) as unknown as { data: { id: string; kind: string; name: string | null; handle: string | null; speaks_as?: string | null }[] | null }
      if (!active) return
      setChannelKinds(new Map((data ?? []).map((c) => [c.id, c.kind])))
      const names = new Map<string, string>()
      for (const c of data ?? []) {
        const n = channelDisplayName(c)
        if (n) names.set(c.id, n)
      }
      // The account each provider publishes from: Facebook's primary Page, else the latest connection.
      const { data: conns } = await client.from("connections").select("provider, display_name, external_account_id, status, meta, updated_at, avatar_url")
      if (!active) return
      setAccounts(accountsByProvider(conns ?? []))
      setAvatars(avatarsByProvider(conns ?? []))
      // A Page with no speaks_as shows its real name, not the workspace.
      for (const c of data ?? []) {
        const acc = c.kind === "facebook" && !c.speaks_as ? accountsByProvider(conns ?? []).get("facebook") : undefined
        if (acc && !names.has(c.id)) names.set(c.id, acc)
      }
      setChannelNames(names)
    })()
    return () => {
      active = false
    }
  }, [client])

  const mapped = React.useMemo(
    () =>
      contentItems(rows, channelKinds ?? new Map(), channelNames).map((i) => {
        const from = accounts.get(i.channel)
        const avatar = avatars.get(i.channel)
        return from ? { ...i, postsFrom: from, ...(avatar ? { postsFromAvatar: avatar } : {}) } : i
      }),
    [rows, channelKinds, channelNames, accounts, avatars],
  )
  const signed = useSignedImages(mapped.map((i) => i.imageUrl))
  const items = React.useMemo(() => mapped.map((i) => (i.imageUrl && signed.has(i.imageUrl) ? { ...i, imageUrl: signed.get(i.imageUrl) } : i)), [mapped, signed])

  if (IS_MOCK) return mock
  return loading || !channelKinds ? [] : items
}

type ConnectionRow = { provider: string; display_name: string | null; external_account_id: string; status: string; meta: unknown; updated_at: string; avatar_url?: string | null }

/** provider → the connected account's name the crew publishes from (Facebook: the primary Page). */
export function accountsByProvider(rows: readonly ConnectionRow[]): Map<string, string> {
  const isPrimary = (m: unknown) => typeof m === "object" && m !== null && (m as Record<string, unknown>).primary === true
  const sorted = rows
    .filter((r) => r.status === "connected")
    .slice()
    .sort((a, b) => Number(isPrimary(b.meta)) - Number(isPrimary(a.meta)) || b.updated_at.localeCompare(a.updated_at))
  const out = new Map<string, string>()
  for (const r of sorted) if (!out.has(r.provider)) out.set(r.provider, r.display_name || r.external_account_id)
  return out
}

/** provider → that same account's picture (the Page's profile photo), when it has one. */
export function avatarsByProvider(rows: readonly ConnectionRow[]): Map<string, string> {
  const isPrimary = (m: unknown) => typeof m === "object" && m !== null && (m as Record<string, unknown>).primary === true
  const sorted = rows
    .filter((r) => r.status === "connected")
    .slice()
    .sort((a, b) => Number(isPrimary(b.meta)) - Number(isPrimary(a.meta)) || b.updated_at.localeCompare(a.updated_at))
  const out = new Map<string, string>()
  const seen = new Set<string>()
  for (const r of sorted) {
    if (seen.has(r.provider)) continue
    seen.add(r.provider)
    if (r.avatar_url) out.set(r.provider, r.avatar_url)
  }
  return out
}

/** The bucket object behind a Supabase Storage URL (signed or public) in campaign-files, or null. */
export function campaignFileOf(url: string | undefined): string | null {
  const m = /\/storage\/v1\/object\/(?:sign|public|authenticated)\/campaign-files\/([^?#]+)/.exec(url ?? "")
  return m ? decodeURIComponent(m[1]) : null
}

/** One image URL, signed again when it points at a campaign file (see useSignedImages). */
export function useSignedImage(url: string | undefined): string | undefined {
  const map = useSignedImages([url])
  return url ? (map.get(url) ?? url) : url
}

/**
 * Post images are stored as signed URLs that expire (and agents sometimes copy
 * them with the token cut). Sign them again for the viewer: url → fresh url.
 */
function useSignedImages(urls: (string | undefined)[]): Map<string, string> {
  const client = getClient()
  const key = [...new Set(urls.filter((u): u is string => !!campaignFileOf(u)))].sort().join("\n")
  const [signed, setSigned] = React.useState<Map<string, string>>(() => new Map())
  React.useEffect(() => {
    if (!client || !key) return
    let active = true
    const list = key.split("\n")
    void (async () => {
      const { data } = await client.storage.from("campaign-files").createSignedUrls(list.map((u) => campaignFileOf(u)!), 3600)
      if (!active || !data) return
      const next = new Map<string, string>()
      data.forEach((d, i) => { if (d.signedUrl) next.set(list[i]!, publicStorageUrl(d.signedUrl)) })
      setSigned(next)
    })()
    return () => { active = false }
  }, [client, key])
  return signed
}

/** The posts of one campaign, in the Content tab's card order (#135: the canvas Posts tab). */
export function campaignPosts(
  rows: readonly Row<"content_items">[],
  campaignId: string,
  channelKinds: ReadonlyMap<string, string>,
): ContentItemView[] {
  return contentItems(
    rows.filter((row) => row.campaign_id === campaignId && row.kind === "post"),
    channelKinds,
  )
}

/**
 * The canvas Posts tab (#135): live, the open campaign's real posts (an empty
 * list until Inky writes them); mock mode keeps the prototype's posts. `null`
 * while loading.
 */
export function useCampaignPosts(campaignId: string | null): ContentItemView[] | null {
  const client = getClient()
  const { rows, loading } = useLiveRows("content_items")
  const [channelKinds, setChannelKinds] = React.useState<Map<string, string> | null>(null)
  React.useEffect(() => {
    if (!client) return
    let active = true
    void client
      .from("campaign_channels")
      .select("id, kind")
      .then(({ data }) => {
        if (active) setChannelKinds(new Map((data ?? []).map((c) => [c.id, c.kind])))
      })
    return () => {
      active = false
    }
  }, [client])
  return React.useMemo(() => {
    if (loading || !channelKinds) return null
    if (!campaignId) return []
    return campaignPosts(rows, campaignId, channelKinds)
  }, [rows, loading, channelKinds, campaignId])
}

const POST_STATUSES: PostStatus[] = ["draft", "pending", "approved", "scheduled", "published", "skipped"]

/** A content item in the shape `PostPreview` draws. */
export function postFromItem(item: ContentItemView): Post {
  return {
    id: item.id,
    channel: (item.channel || "facebook") as Post["channel"],
    persona: item.persona,
    text: item.text,
    visual: item.visual,
    hue: item.hue,
    when: item.when,
    day: 0,
    status: POST_STATUSES.find((s) => s === item.status) ?? "pending",
    brandScore: item.brandScore ?? 0,
  }
}

/**
 * One content item read by id (the Inbox's profile kit card): `undefined` while
 * loading, `null` when it cannot be read. `channelKind` is the platform the
 * Inbox payload names, used when the row has no channel.
 */
export function useContentItem(id: string | undefined, channelKind?: string): ContentItemView | null | undefined {
  const client = getClient()
  const [state, setState] = React.useState<{ id?: string; view: ContentItemView | null }>({ view: null })
  React.useEffect(() => {
    if (!client || !id) return
    let active = true
    void client
      .from("content_items")
      .select("*")
      .eq("id", id)
      .maybeSingle()
      .then(({ data }) => {
        if (active) setState({ id, view: data ? mapContentItem(data, channelKind) : null })
      })
    return () => {
      active = false
    }
  }, [client, id, channelKind])
  if (!id || !client) return null
  return state.id === id ? state.view : undefined
}
