"use client"

// Per-campaign channel switches (Settings → Channels and the plan card): which
// channels a campaign posts to. A switch is only offered when the project has
// connected that channel; otherwise the row links to Connections. Instagram is
// listed as "coming soon". The worker plans and publishes only to channels
// whose `campaign_channels` row is live.

import * as React from "react"
import { useLiveRows } from "./realtime"
import { useProjects } from "./projects"
import { IS_MOCK } from "./client"
import { pickFacebookPage } from "../connect/page-match"

export type SwitchKind = "facebook" | "linkedin" | "instagram" | "landing"

export type ChannelOption = {
  kind: SwitchKind
  label: string
  /** The project has this channel connected, so the switch may be used. */
  available: boolean
  comingSoon: boolean
  /** One line under the label: the account it posts as, or why it is off. */
  detail: string
  /** Facebook with several Pages connected: the Pages to pick from (the owner picks; never the first one silently). */
  pages?: { id: string; name: string }[]
  /** The Page it will post to (picked, the only one, or the one named like the brand); null = the owner must pick. */
  pageId?: string | null
  /** The Page is the owner's saved pick (meta.primary); false = chosen by name or as the only one, save it on create. */
  pageSaved?: boolean
}

export const SWITCH_KINDS: readonly SwitchKind[] = ["facebook", "linkedin", "instagram", "landing"]

const LABELS: Record<SwitchKind, string> = {
  facebook: "Facebook Page",
  linkedin: "LinkedIn profile",
  instagram: "Instagram",
  landing: "Landing page",
}

/** The `campaign_channels` columns for a new row of this kind (same names as the database function). */
export function channelRowFor(kind: SwitchKind): { kind: SwitchKind; category: "social" | "capture"; name: string; role: string } {
  return kind === "landing"
    ? { kind, category: "capture", name: LABELS.landing, role: "Captures sign-ups" }
    : { kind, category: "social", name: LABELS[kind], role: "Publishes and listens" }
}

type ConnectionLike = {
  id?: string
  provider: string
  kind: string
  status: string
  capabilities: string[] | null
  display_name: string | null
  meta?: unknown
}

const USABLE = new Set(["connected", "limited", "needs_attention"])

/**
 * The four switches for a project: Facebook when a Page with publishing is
 * connected (the primary Page named), LinkedIn when a profile with publishing
 * is connected, Instagram coming soon, the landing page when the project has
 * a website.
 */
export function channelOptions(connections: readonly ConnectionLike[], website: string | undefined, brand?: string | null): ChannelOption[] {
  const usable = connections.filter((c) => USABLE.has(c.status) && (c.capabilities ?? []).includes("publish"))
  const pages = usable.filter((c) => c.provider === "facebook" && c.kind === "page")
  const pick = pickFacebookPage(pages, brand)
  const page = pick.page
  const linkedin = usable.find((c) => c.provider === "linkedin")
  const site = (website ?? "").trim()
  return [
    {
      kind: "facebook",
      label: LABELS.facebook,
      available: pages.length > 0,
      comingSoon: false,
      detail: page ? `Posts as ${page.display_name ?? "your Page"}` : pages.length > 0 ? "Choose the Page to post to" : "Not connected",
      ...(pages.length > 1
        ? { pages: pages.flatMap((c) => (c.id ? [{ id: c.id, name: c.display_name ?? "Page" }] : [])), pageId: page?.id ?? null, pageSaved: pick.how === "primary" }
        : page?.id ? { pageId: page.id, pageSaved: pick.how !== "name" } : {}),
    },
    {
      kind: "linkedin",
      label: LABELS.linkedin,
      available: Boolean(linkedin),
      comingSoon: false,
      detail: linkedin ? `Posts as ${linkedin.display_name ?? "you"}` : "Not connected",
    },
    { kind: "instagram", label: LABELS.instagram, available: false, comingSoon: true, detail: "Publishing is not available yet" },
    {
      kind: "landing",
      label: LABELS.landing,
      available: site !== "",
      comingSoon: false,
      detail: site !== "" ? site.replace(/^https?:\/\//, "").replace(/\/$/, "") : "No website yet",
    },
  ]
}

/** A new campaign starts with every connected channel on. */
export function defaultChannelSelection(options: readonly ChannelOption[], planned?: readonly string[] | null): SwitchKind[] {
  const usable = options.filter((o) => o.available && !o.comingSoon).map((o) => o.kind)
  // Chief chose channels from the conversation ("Facebook only"): those, not every connected one.
  if (planned && planned.length > 0) return usable.filter((k) => planned.includes(k))
  return usable
}

/**
 * The channel rows a proposal shows: the ones Chief planned plus any the owner
 * switched on; the rest wait behind "+ Add a channel" (owner 10 Dec). With no
 * planned channels every option shows, as before.
 */
export function shownChannelOptions(options: readonly ChannelOption[], planned: readonly string[] | null | undefined, selected: readonly SwitchKind[], showAll: boolean): ChannelOption[] {
  if (showAll || !planned || planned.length === 0) return [...options]
  return options.filter((o) => planned.includes(o.kind) || selected.includes(o.kind))
}

/** "All channels: …" reads wrong when the plan has one channel: drop the prefix then. */
export function stepTitleFor(title: string, channelCount: number): string {
  if (channelCount > 1) return title
  // One channel: its name before every step ("Facebook Page: …") says nothing either.
  const rest = title.replace(/^(All channels|Facebook Page|Facebook|LinkedIn profile|LinkedIn|Instagram|Landing page):\s*/i, "")
  return rest === title ? title : rest.charAt(0).toUpperCase() + rest.slice(1)
}

/**
 * The plan sent to `create_campaign_from_plan`: with the owner's switches as
 * `channels_selected`. Nothing connected → the plan is sent unchanged and the
 * database keeps its default (the plan's channels, Facebook first).
 */
export function withSelectedChannels<T extends object>(plan: T, options: readonly ChannelOption[], selected: readonly SwitchKind[]): T {
  if (!options.some((o) => o.available)) return plan
  const allowed = new Set(options.filter((o) => o.available).map((o) => o.kind))
  return { ...plan, channels_selected: SWITCH_KINDS.filter((k) => selected.includes(k) && allowed.has(k)) }
}

const MOCK_OPTIONS: ChannelOption[] = channelOptions(
  [{ provider: "facebook", kind: "page", status: "connected", capabilities: ["publish"], display_name: "WorkOptional", meta: { primary: true } }],
  "https://workoptional.ai",
)

/** The switches for the active project, live from `connections` and the project's website. */
export function useChannelOptions(): { options: ChannelOption[]; loading: boolean } {
  const { rows, loading } = useLiveRows("connections")
  const { projects, loading: projectsLoading } = useProjects()
  const active = projects.find((p) => p.active) ?? projects[0]
  const website = active?.website
  const brand = active?.name ?? null
  // Only this project's connections: another project's Pages must never show here.
  const workspaceId = active?.id ?? null
  const options = React.useMemo(() => {
    const own = (rows as unknown as (ConnectionLike & { workspace_id?: string })[]).filter((r) => !workspaceId || !r.workspace_id || r.workspace_id === workspaceId)
    return channelOptions(own, website, brand)
  }, [rows, website, brand, workspaceId])
  if (IS_MOCK) return { options: MOCK_OPTIONS, loading: false }
  return { options, loading: loading || projectsLoading }
}
