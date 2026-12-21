"use client"

import * as React from "react"
import {
  ArrowUpRightIcon,
  CalendarDaysIcon,
  CheckCircle2Icon,
  FileSpreadsheetIcon,
  GlobeIcon,
  ShieldAlertIcon,
  WorkflowIcon,
} from "lucide-react"
import { formatDate } from "../../lib/time"
import type { LeadSmartIntel, LeadSourceChannel } from "../../lib/project-os"
import { cn } from "../../lib/utils"
import { AgentArt } from "../agent-art"
import { ConnectorBrandIcon } from "../connectors/connector-brand-icon"

export function LeadSourceChannelIcon({
  channel,
  size = 16,
}: {
  channel: LeadSourceChannel
  size?: number
}) {
  if (channel === "facebook" || channel === "email" || channel === "telegram") {
    return <ConnectorBrandIcon provider={channel} size={size} className="shrink-0 rounded-sm" />
  }
  if (channel === "speaking_event") {
    return (
      <span
        className="inline-flex shrink-0 items-center justify-center rounded-sm bg-muted text-muted-foreground"
        style={{ width: size, height: size }}
        title="Speaking event"
      >
        <CalendarDaysIcon className="size-3" aria-hidden="true" />
      </span>
    )
  }
  if (channel === "csv_import") {
    return (
      <span
        className="inline-flex shrink-0 items-center justify-center rounded-sm bg-muted text-muted-foreground"
        style={{ width: size, height: size }}
        title="CSV import"
      >
        <FileSpreadsheetIcon className="size-3" aria-hidden="true" />
      </span>
    )
  }
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-sm bg-muted text-muted-foreground"
      style={{ width: size, height: size }}
      title="Website"
    >
      <GlobeIcon className="size-3" aria-hidden="true" />
    </span>
  )
}

export function LeadIcpBadge({
  intel,
  compact = false,
}: {
  intel: LeadSmartIntel
  compact?: boolean
}) {
  const tone =
    intel.icpScore >= 75
      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
      : intel.icpScore >= 60
        ? "bg-amber-500/10 text-amber-800 dark:text-amber-300"
        : "bg-muted text-foreground/75"

  return (
    <span
      data-testid="lead-icp-badge"
      title={`Cleo ICP Score ${intel.icpScore} · ${intel.intentSignal}`}
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
        tone,
      )}
    >
      <span>ICP {intel.icpScore}</span>
      {!compact && <span className="max-w-[160px] truncate font-medium">· {intel.intentSignal}</span>}
    </span>
  )
}

export function LeadConsentBadge({
  consentAt,
}: {
  consentAt: string | null
}) {
  if (consentAt) {
    return (
      <span
        data-testid="lead-consent-badge"
        className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400"
      >
        <CheckCircle2Icon className="size-3 shrink-0" aria-hidden="true" />
        Consent logged · {formatDate(consentAt)}
      </span>
    )
  }
  return (
    <span
      data-testid="lead-consent-badge"
      className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-300"
    >
      <ShieldAlertIcon className="size-3 shrink-0" aria-hidden="true" />
      No consent
    </span>
  )
}

export function LeadSmartDossierCard({
  intel,
  consentAt,
  orgSlug,
}: {
  intel: LeadSmartIntel
  consentAt?: string | null
  orgSlug?: string
}) {
  const effectiveConsentAt = consentAt !== undefined ? consentAt : intel.consentAt
  const workflowId = "wf-lead-convert-sales"
  const workflowHref = orgSlug
    ? `/${orgSlug}?section=workflows&workflow=${workflowId}`
    : `?section=workflows&workflow=${workflowId}`

  return (
    <section
      aria-label="Cleo and Scout Lead Dossier"
      data-testid="lead-smart-dossier-card"
      className="min-w-0 overflow-hidden rounded-xl border border-border/85 bg-card shadow-2xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/75 bg-muted/35 px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex -space-x-1.5">
            <span className="inline-flex size-6 overflow-hidden rounded-full border border-card bg-card">
              <AgentArt id="closer" size={24} />
            </span>
            <span className="inline-flex size-6 overflow-hidden rounded-full border border-card bg-card">
              <AgentArt id="scout" size={24} />
            </span>
          </div>
          <h2 className="m-0 text-[13.5px] font-semibold text-foreground">
            Cleo &amp; Scout Lead Dossier
          </h2>
        </div>
        <LeadIcpBadge intel={intel} compact />
      </div>

      <div className="space-y-3 px-4 py-3.5 text-[12.5px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-full border border-border/80 bg-background px-2.5 py-0.5 text-[11.5px] font-medium text-foreground">
            {intel.intentSignal}
          </span>
          <LeadConsentBadge consentAt={effectiveConsentAt} />
        </div>

        <dl className="m-0 space-y-2.5">
          <div>
            <dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              Credibility check
            </dt>
            <dd className="m-0 mt-0.5 leading-relaxed text-foreground/90">{intel.credibilityNote}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              Recommended outreach tone
            </dt>
            <dd className="m-0 mt-0.5 leading-relaxed text-foreground/90">{intel.recommendedTone}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              Consent audit (beehiiv compliance)
            </dt>
            <dd className="m-0 mt-0.5 text-foreground/85">
              {effectiveConsentAt
                ? `${intel.consentSource} · Logged ${formatDate(effectiveConsentAt)}`
                : "No explicit consent timestamp recorded — verify opt-in before newsletter sync."}
            </dd>
          </div>
        </dl>

        <div className="border-t border-border/70 pt-3">
          <a
            href={workflowHref}
            data-testid="lead-run-sales-workflow-btn"
            className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-foreground px-3 text-[12.5px] font-medium text-background hover:bg-foreground/90"
          >
            <WorkflowIcon className="size-3.5" aria-hidden="true" />
            Run Lead Convert / Sales Workflow
            <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  )
}
