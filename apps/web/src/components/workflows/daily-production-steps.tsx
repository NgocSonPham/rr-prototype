import { ChevronRight } from "lucide-react"
import { IS_MOCK } from "@/lib/data/client"

const steps = [
  "Daily Trends + Static Files",
  "Approve Shortlist",
  "Draft Posts",
  "Approve Final Posts",
  "Publish",
]

export function DailyProductionSteps({ workflowId }: { workflowId: string }) {
  if (!IS_MOCK || !["wf-daily-trend-20-posts", "wf-book2-weekly-campaign"].includes(workflowId)) return null
  return (
    <ol aria-label="Daily content workflow" className="flex w-full flex-wrap items-center gap-1 text-[11px] font-medium">
      {steps.map((step, index) => (
        <li key={step} className="flex items-center gap-1">
          {index > 0 && <ChevronRight size={12} className="text-muted-foreground" aria-hidden />}
          <span className={step.startsWith("Approve")
            ? "rounded-md bg-amber-50 px-2 py-1 text-amber-900"
            : "rounded-md bg-muted px-2 py-1 text-muted-foreground"}>
            {step}
          </span>
        </li>
      ))}
    </ol>
  )
}
