"use client"

import * as React from "react"
import {
  ArrowUpRightIcon,
  GlobeIcon,
  ShieldCheckIcon,
  UserCheckIcon,
  WorkflowIcon,
} from "lucide-react"
import type {
  ConversationChannelKind,
  ConversationHandlerMode,
  ConversationIntel,
} from "../../lib/project-os"
import { cn } from "../../lib/utils"
import { AgentArt } from "../agent-art"
import { ConnectorBrandIcon } from "../connectors/connector-brand-icon"

export type OmnichannelFilter = "all" | ConversationChannelKind
export type HandlerFilter = "all" | ConversationHandlerMode

const CHANNEL_PILLS: ReadonlyArray<{ id: OmnichannelFilter; label: string }> = [
  { id: "all", label: "All Channels" },
  { id: "website", label: "Website" },
  { id: "facebook", label: "Facebook Page" },
  { id: "email", label: "Email" },
  { id: "linkedin", label: "LinkedIn" },
  { id: "telegram", label: "Telegram" },
]

const HANDLER_PILLS: ReadonlyArray<{ id: HandlerFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "coco_auto", label: "Coco (Auto-FAQ)" },
  { id: "cleo_handoff", label: "Cleo (Warm Lead)" },
  { id: "human_takeover", label: "Human Takeover" },
]

function ChannelPillIcon({ id }: { id: OmnichannelFilter }) {
  if (id === "all") return null
  if (id === "website") {
    return <GlobeIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
  }
  return <ConnectorBrandIcon provider={id} size={16} className="rounded-sm" />
}

export function OmnichannelFilterBar({
  channel,
  onChannelChange,
  handler,
  onHandlerChange,
}: {
  channel: OmnichannelFilter
  onChannelChange: (next: OmnichannelFilter) => void
  handler: HandlerFilter
  onHandlerChange: (next: HandlerFilter) => void
}) {
  return (
    <div
      data-testid="omnichannel-filter-bar"
      className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-border/80 bg-card/95 px-4 py-2.5"
    >
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by channel">
        {CHANNEL_PILLS.map((pill) => {
          const active = channel === pill.id
          return (
            <button
              key={pill.id}
              type="button"
              data-testid={`channel-filter-${pill.id}`}
              aria-pressed={active}
              onClick={() => onChannelChange(pill.id)}
              className={cn(
                "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium transition-colors",
                active
                  ? "border-foreground/35 bg-foreground text-background shadow-2xs"
                  : "border-border/80 bg-background text-foreground/80 hover:border-border-strong hover:text-foreground",
              )}
            >
              <ChannelPillIcon id={pill.id} />
              <span>{pill.label}</span>
            </button>
          )
        })}
      </div>

      <div
        className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border/80 bg-muted/45 p-0.5"
        role="group"
        aria-label="Filter by handler"
      >
        {HANDLER_PILLS.map((pill) => {
          const active = handler === pill.id
          return (
            <button
              key={pill.id}
              type="button"
              data-testid={`handler-filter-${pill.id}`}
              aria-pressed={active}
              onClick={() => onHandlerChange(pill.id)}
              className={cn(
                "cursor-pointer rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors",
                active
                  ? "bg-card text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {pill.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function ConversationIntelStrip({
  intel,
  effectiveHandler,
  orgSlug,
  onToggleTakeover,
}: {
  intel: ConversationIntel
  effectiveHandler: ConversationHandlerMode
  orgSlug?: string
  onToggleTakeover: () => void
}) {
  const isHuman = effectiveHandler === "human_takeover"
  const isCleo = effectiveHandler === "cleo_handoff"
  const salesWorkflowHref = orgSlug
    ? `/${orgSlug}?section=workflows&workflow=wf-lead-convert-sales`
    : "?section=workflows&workflow=wf-lead-convert-sales"

  return (
    <div
      data-testid="conversation-intel-strip"
      className="shrink-0 border-b border-border/80 bg-muted/35 px-4 py-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {/* Active Handler Badge with real SVG AgentArt */}
          <span
            data-testid="conversation-handler-badge"
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-semibold",
              isHuman
                ? "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                : isCleo
                  ? "border-primary/30 bg-primary/10 text-primary"
                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
            )}
          >
            {isHuman ? (
              <UserCheckIcon className="size-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <span className="size-4 shrink-0 overflow-hidden rounded-full">
                <AgentArt id={isCleo ? "closer" : "coco"} size={16} />
              </span>
            )}
            <span>
              {isHuman
                ? "Human Takeover"
                : isCleo
                  ? `Handed off to Cleo · Score ${intel.cleoScore}`
                  : "Coco · Public Brain only"}
            </span>
          </span>

          <span
            data-testid="conversation-intent-tag"
            className="rounded-full border border-border/80 bg-card px-2.5 py-0.5 text-[11.5px] font-medium text-foreground"
          >
            {intel.intentTag}
          </span>

          <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            <ShieldCheckIcon className="size-3 text-emerald-600" aria-hidden="true" />
            Blocked {intel.blockedInternalCount} internal{" "}
            {intel.blockedInternalCount === 1 ? "item" : "items"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="conversation-takeover-btn"
            onClick={onToggleTakeover}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-border-strong bg-card px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
          >
            {isHuman ? "Hand back to Coco" : "Take over"}
          </button>

          <a
            href={salesWorkflowHref}
            data-testid="conversation-launch-sales-wf"
            className="inline-flex h-7 items-center gap-1 rounded-lg bg-foreground px-2.5 text-[12px] font-medium text-background hover:bg-foreground/90"
          >
            <WorkflowIcon className="size-3" aria-hidden="true" />
            Launch Sales Workflow
            <ArrowUpRightIcon className="size-3" aria-hidden="true" />
          </a>
        </div>
      </div>

      {intel.citedPublicSources.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted-foreground">
          <span className="font-medium text-foreground/80">Public sources cited:</span>
          {intel.citedPublicSources.map((src) => (
            <span
              key={src}
              className="rounded-md border border-border/70 bg-card px-2 py-0.5 text-[11px] text-foreground/80"
            >
              {src}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
