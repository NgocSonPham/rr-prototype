"use client"

import { cn } from "@/lib/utils"
import { LEAD_STAGE_LABEL, type LeadStage, type ProjectDirectory, type ProjectLead } from "@/lib/data/project-crm"

const STAGE_STYLE: Record<LeadStage, string> = {
  new: "bg-primary-soft text-primary",
  engaged: "bg-warning-soft text-warning",
  offered: "bg-[#f3e8ff] text-[#7e22ce]",
  won: "bg-success-soft text-success",
  lost: "bg-muted text-muted-foreground",
}

/** Opens a hash route (a lead's profile, the list). */
export function goTo(hash: string) {
  window.location.hash = hash
}

export function StageChip({ stage }: { stage: LeadStage }) {
  return <span data-testid="lead-stage" className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[12px] font-medium whitespace-nowrap", STAGE_STYLE[stage])}>{LEAD_STAGE_LABEL[stage]}</span>
}

/** "Website chat · example.com", "Manual", "Import". */
export function sourceLabel(lead: ProjectLead, directory: ProjectDirectory): string {
  const site = lead.widgetId ? directory.sites.find((s) => s.id === lead.widgetId)?.label : undefined
  return [lead.source || "Unknown", site].filter(Boolean).join(" · ")
}

