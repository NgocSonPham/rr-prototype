"use client"

// What the assistant knows and how it acts, in one place (owner 12/2026:
// "Knowledge/rule/handoff gom vào 1 chỗ"): the Knowledge tab opens on the
// items, and this bar at the top of its first column switches to Rules and
// Handing off (the Behaviour screen). Both screens draw the bar in the same
// spot, so switching never moves it.

import * as React from "react"
import { cn } from "@/lib/utils"

export type KnowledgePart = "knowledge" | "rules" | "handoff"

export const KNOWLEDGE_PARTS: { id: KnowledgePart; label: string; hash: string }[] = [
  { id: "knowledge", label: "Knowledge", hash: "#website-agents:knowledge" },
  { id: "rules", label: "Rules", hash: "#website-agents:behaviour:rules" },
  { id: "handoff", label: "Handing off", hash: "#website-agents:behaviour:handoff" },
]

export function KnowledgeSwitch({ current, status }: {
  current: KnowledgePart
  /** Right end of the bar, e.g. "Saved to draft". */
  status?: React.ReactNode
}) {
  return (
    <div className="flex h-11 shrink-0 items-center gap-2 border-b pr-4">
      <nav aria-label="Knowledge sections" className="flex min-w-0 flex-1 gap-1 overflow-x-auto px-2 [scrollbar-width:none]">
        {KNOWLEDGE_PARTS.map((part) => {
          const on = part.id === current
          return (
            <a key={part.id} href={part.hash} aria-current={on ? "page" : undefined}
              className={cn("inline-flex h-11 items-center border-b-2 px-2.5 text-[13.5px] font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary",
                on ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
              {part.label}
            </a>
          )
        })}
      </nav>
      {status}
    </div>
  )
}
