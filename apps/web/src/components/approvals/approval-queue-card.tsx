"use client"

import * as React from "react"
import { cn } from "../../lib/utils"
import { AgentArt } from "../agent-art"
import { AssetImg } from "../content-os/shared"

export type ApprovalQueueCardProps = {
  selected: boolean
  onSelect: () => void
  badge: string
  badgeTone?: "neutral" | "amber" | "rose" | "sky" | "emerald"
  secondaryBadge?: string
  metaRight?: React.ReactNode
  title: string
  subtitle: string
  mediaUrl?: string | null
  agentId: "chief" | "scout" | "ollie" | "inky" | "bea" | "zip" | "coco" | "closer"
  clampTitle?: boolean
}

const BADGE_TONE_CLASS: Record<NonNullable<ApprovalQueueCardProps["badgeTone"]>, string> = {
  neutral: "bg-zinc-100 text-zinc-700",
  amber: "bg-amber-50 text-amber-800",
  rose: "bg-rose-50 text-rose-700",
  sky: "bg-sky-50 text-sky-800",
  emerald: "bg-emerald-50 text-emerald-800",
}

export function ApprovalQueueCard({
  selected,
  onSelect,
  badge,
  badgeTone = "neutral",
  secondaryBadge,
  metaRight,
  title,
  subtitle,
  mediaUrl,
  agentId,
  clampTitle = false,
}: ApprovalQueueCardProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        "flex w-full cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition outline-none focus-visible:ring-2 focus-visible:ring-primary/30",
        selected
          ? "border-zinc-300 bg-white shadow-2xs ring-1 ring-zinc-900/5"
          : "border-transparent bg-card/70 hover:border-border/80 hover:bg-card",
      )}
    >
      {mediaUrl ? (
        <AssetImg
          src={mediaUrl}
          alt=""
          className="size-10 shrink-0 rounded-lg object-cover ring-1 ring-border/40"
        />
      ) : (
        <span className="shrink-0 pt-0.5">
          <AgentArt size={30} id={agentId} />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={cn(
              "inline-flex items-center rounded px-1.5 py-0.5 text-[10.5px] font-medium",
              BADGE_TONE_CLASS[badgeTone],
            )}
          >
            {badge}
          </span>
          {secondaryBadge ? (
            <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10.5px] font-medium text-emerald-700">
              {secondaryBadge}
            </span>
          ) : null}
          {metaRight}
        </div>
        <p
          className={cn(
            "mt-1 text-[13px] font-semibold text-foreground",
            clampTitle ? "line-clamp-2 leading-snug" : "truncate",
          )}
        >
          {title}
        </p>
        <p className="mt-0.5 truncate text-[11.5px] text-muted-foreground">{subtitle}</p>
      </div>
    </button>
  )
}
