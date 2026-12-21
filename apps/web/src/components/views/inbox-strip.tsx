"use client"

// The campaign Overview's "Needs you" strip (owner 12/2026): one line with how
// many items wait and how many are blocking or due soon, and a button to the
// campaign's Needs you tab. Hidden when nothing waits.

import * as React from "react"
import { AlertTriangleIcon, ArrowRightIcon } from "lucide-react"
import { useStore } from "@/lib/store"
import type { InboxItem } from "@/lib/campaign"
import { waitingSummary } from "@/lib/data/inbox-labels"
import { cn } from "@/lib/utils"
import { urgencyFor } from "./inbox-detail"

export function NeedsYouStrip({ items, className }: { items: readonly InboxItem[]; className?: string }) {
  const { setCampaignTab } = useStore()
  const open = items.filter((i) => (i.status ?? "open") === "open")
  if (open.length === 0) return null
  const blocking = open.filter((i) => urgencyFor(i).level !== "none").length
  return (
    <div
      role="status"
      data-testid="needs-you-strip"
      className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-warning/30 bg-warning-soft/50 px-4 py-2.5", className)}
    >
      <AlertTriangleIcon className="size-4 shrink-0 text-warning" />
      <p className="min-w-0 flex-1 text-[13.5px] font-medium">
        {waitingSummary(open.length, 0)}
        {blocking > 0 && <span className="text-destructive"> · {blocking} blocking</span>}
      </p>
      <button onClick={() => setCampaignTab("needs")} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border bg-card px-3 text-[13px] font-medium hover:border-border-strong" data-testid="review-needs-you">
        Review<ArrowRightIcon className="size-3.5" />
      </button>
    </div>
  )
}
