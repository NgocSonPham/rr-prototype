"use client"

import * as React from "react"
import { CompassIcon, FilmIcon, GlobeIcon } from "lucide-react"
import type { AgentId } from "../../lib/mock"
import type {
  CampaignDeliverableArtifact,
  CampaignDeliverableStatus,
  CampaignGanttAgentId,
  CampaignGanttChannel,
  ChannelPublicationStatus,
  ProjectCampaignChannel,
  ProjectCampaignHealth,
} from "../../lib/project-os"
import { getOrgSignalBus, type SignalLevel, type SignalTopic } from "../../lib/realtime-bus"
import { cn } from "../../lib/utils"
import { AgentArt } from "../agent-art"
import type { ApprovalArtifact } from "../approvals/approvals-types"
import { ConnectorBrandIcon } from "../connectors/connector-brand-icon"

export const CAMPAIGN_AGENT_META: Record<
  CampaignGanttAgentId,
  { artId: AgentId; name: string; role: string }
> = {
  inky: { artId: "inky", name: "Inky", role: "Content Creator" },
  milo: { artId: "chief", name: "Ikigai", role: "Campaign Orchestrator" },
  cleo: { artId: "closer", name: "Cleo", role: "Lead Closer" },
  scout: { artId: "scout", name: "Scout", role: "Research & Analyst" },
  ollie: { artId: "ollie", name: "Ollie", role: "Brand Keeper" },
  coco: { artId: "coco", name: "Coco", role: "Public Replies" },
  vero: { artId: "bea", name: "Bea", role: "Campaign Ops" },
  pixel: { artId: "zip", name: "Zip", role: "Media & QA" },
}

export function CampaignAgentAvatar({
  id,
  size = 22,
  className,
}: {
  id: CampaignGanttAgentId
  size?: number
  className?: string
}) {
  const meta = CAMPAIGN_AGENT_META[id] ?? CAMPAIGN_AGENT_META.inky
  return (
    <span
      className={cn("relative inline-block shrink-0 overflow-hidden rounded-full", className)}
      style={{ width: size, height: size }}
      title={`${meta.name} · ${meta.role}`}
      role="img"
      aria-label={meta.name}
    >
      <AgentArt id={meta.artId} size={size} />
    </span>
  )
}

export const CHANNEL_LABEL: Record<CampaignGanttChannel, string> = {
  website: "Website",
  facebook: "Facebook",
  linkedin: "LinkedIn",
  email: "Email",
  telegram: "Telegram",
  video: "Video",
  strategy: "Strategy",
}

export function CampaignChannelIcon({
  channel,
  size = 18,
}: {
  channel: CampaignGanttChannel
  size?: number
}) {
  if (channel === "website") {
    return (
      <span
        className="inline-flex shrink-0 items-center justify-center rounded-md border border-border/80 bg-muted/60 text-foreground/80"
        style={{ width: size, height: size }}
        title="Website"
      >
        <GlobeIcon className="size-3" aria-hidden="true" />
      </span>
    )
  }
  if (channel === "video") {
    return (
      <span
        className="inline-flex shrink-0 items-center justify-center rounded-md border border-border/80 bg-muted/60 text-foreground/80"
        style={{ width: size, height: size }}
        title="Video"
      >
        <FilmIcon className="size-3" aria-hidden="true" />
      </span>
    )
  }
  if (channel === "strategy") {
    return (
      <span
        className="inline-flex shrink-0 items-center justify-center rounded-md border border-border/80 bg-muted/60 text-foreground/80"
        style={{ width: size, height: size }}
        title="Strategy"
      >
        <CompassIcon className="size-3" aria-hidden="true" />
      </span>
    )
  }
  return <ConnectorBrandIcon provider={channel} size={size} className="shrink-0 rounded-md" />
}

export function healthMeta(health: ProjectCampaignHealth): {
  label: string
  badgeCls: string
  dotCls: string
} {
  if (health === "on_track") {
    return {
      label: "On track",
      badgeCls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
      dotCls: "bg-emerald-500",
    }
  }
  if (health === "needs_attention") {
    return {
      label: "Needs attention",
      badgeCls: "bg-amber-500/10 text-amber-800 dark:text-amber-300",
      dotCls: "bg-amber-500",
    }
  }
  return {
    label: "At risk",
    badgeCls: "bg-danger-soft text-destructive",
    dotCls: "bg-destructive",
  }
}

export function deliverableStatusMeta(status: CampaignDeliverableStatus | ChannelPublicationStatus): {
  label: string
  cls: string
  dot: string
} {
  switch (status) {
    case "published":
      return {
        label: "Published",
        cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
        dot: "bg-emerald-500",
      }
    case "scheduled":
      return {
        label: "Scheduled",
        cls: "bg-sky-500/10 text-sky-700 dark:text-sky-400",
        dot: "bg-sky-500",
      }
    case "waiting_go":
      return {
        label: "Waiting GO",
        cls: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
        dot: "bg-amber-500",
      }
    case "changes_requested":
    case "failed":
      return {
        label: status === "failed" ? "Failed" : "Changes requested",
        cls: "bg-danger-soft text-destructive",
        dot: "bg-destructive",
      }
    default:
      return {
        label: "Draft",
        cls: "bg-muted text-muted-foreground",
        dot: "bg-muted-foreground",
      }
  }
}

export function formatShortDateTime(iso?: string): string {
  if (!iso) return "—"
  const parsed = Date.parse(iso)
  if (!Number.isFinite(parsed)) return iso
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(new Date(parsed))
}

export function formatShortDate(iso?: string): string {
  if (!iso) return "—"
  const parsed = Date.parse(iso)
  if (!Number.isFinite(parsed)) return iso
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(parsed))
}

export function formatCompactNumber(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (value >= 10_000) return `${(value / 1_000).toFixed(1)}k`
  return value.toLocaleString("en-US")
}

/** Adapts CampaignDeliverableArtifact to ApprovalArtifact for ArtifactPreviewCard reuse. */
export function toApprovalArtifact(artifact: CampaignDeliverableArtifact): ApprovalArtifact {
  switch (artifact.kind) {
    case "post": {
      const lower = artifact.platform.toLowerCase()
      const platform: "Facebook" | "LinkedIn" | "Instagram" = lower.includes("linkedin")
        ? "LinkedIn"
        : lower.includes("instagram")
          ? "Instagram"
          : "Facebook"
      const bodyWithTags =
        artifact.hashtags && artifact.hashtags.length > 0
          ? `${artifact.body}\n\n${artifact.hashtags.join(" ")}`
          : artifact.body
      return {
        kind: "post",
        platform,
        accountName: artifact.accountName,
        body: bodyWithTags,
        ...(artifact.mediaNote ? { visualSummary: artifact.mediaNote } : {}),
        ...(artifact.previewUrl ? { imageUrl: artifact.previewUrl } : {}),
      }
    }
    case "email":
      return {
        kind: "email",
        from: artifact.from,
        to: artifact.to,
        subject: artifact.subject,
        body: artifact.previewText ? `${artifact.previewText}\n\n${artifact.body}` : artifact.body,
        ...(artifact.signature ? { signature: artifact.signature } : {}),
      }
    case "script":
      return {
        kind: "script",
        filename: artifact.filename,
        markdown: artifact.markdown,
      }
    case "image":
      return {
        kind: "image",
        filename: artifact.filename,
        dimensions: artifact.dimensions,
        alt: artifact.alt,
        ...(artifact.caption ? { caption: artifact.caption } : {}),
        ...(artifact.previewUrl ? { imageUrl: artifact.previewUrl } : {}),
      }
    case "video":
      return {
        kind: "video",
        filename: artifact.filename,
        duration: artifact.duration,
        aspectRatio: artifact.aspectRatio,
        caption: artifact.caption,
        storyboardFrames: (artifact.storyboard ?? []).map((line, index) => ({
          time: `Scene ${index + 1}`,
          visual: line,
          voiceover: index === 0 ? artifact.caption : line,
        })),
        ...(artifact.previewUrl ? { posterUrl: artifact.previewUrl } : {}),
        ...(artifact.scriptMarkdown ? { scriptMarkdown: artifact.scriptMarkdown } : {}),
      }
  }
}

export function emitCampaignSignal(
  orgSlug: string,
  input: {
    topic: SignalTopic
    level: SignalLevel
    projectId: string
    title: string
    body: string
    href: string
    dedupeKey: string
  },
): void {
  try {
    const bus = getOrgSignalBus(orgSlug)
    const now = new Date().toISOString()
    bus.emit({
      eventId: `sig-camp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      orgId: orgSlug,
      projectId: input.projectId,
      topic: input.topic,
      type: input.topic === "approvals" ? "campaign.approval" : "campaign.run",
      level: input.level,
      title: input.title,
      body: input.body,
      source: {
        kind: "workflow",
        id: input.dedupeKey,
      },
      entityRef: {
        kind: input.topic === "approvals" ? "approval" : "run",
        id: input.dedupeKey,
        href: input.href,
      },
      dedupeKey: input.dedupeKey,
      createdAt: now,
    })
  } catch {
    // Non-blocking notification bus emission
  }
}

export const ALL_PROJECT_CHANNELS: readonly ProjectCampaignChannel[] = [
  "linkedin",
  "facebook",
  "website",
  "email",
  "telegram",
]
