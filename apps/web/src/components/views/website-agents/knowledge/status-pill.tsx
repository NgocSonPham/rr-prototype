import { cn } from "@/lib/utils"
import type { StatusChip } from "./logic"

const TONE: Record<StatusChip["tone"], string> = {
  new: "bg-[#E6EEFD] text-[#1E40AF]",
  edited: "bg-[#FEF3C7] text-[#8A3B0B]",
  deleted: "bg-[#FBE9E9] text-[#9B1C1C]",
}

/** New / Edited / Deleted: how the draft differs from what visitors see. */
export function StatusPill({ chip, className }: { chip: StatusChip; className?: string }) {
  return (
    <span title={chip.hint} className={cn("inline-flex shrink-0 items-center rounded-full px-2 text-[12px] leading-[20px] font-medium whitespace-nowrap", TONE[chip.tone], className)}>
      {chip.label}
    </span>
  )
}
