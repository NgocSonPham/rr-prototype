import { useScoutPlan } from "@/lib/mock/scout-workflow"
import styles from "./campaign-running.module.css"
import { Check, Clock3 } from "lucide-react"
import {
  requestingWorkflow,
  pendingRequests,
  runFor,
  useCampaignRuns,
  waitingForReview,
} from "@/lib/content-os/campaign-requests"
import { trends, type ContentItem } from "@/lib/content-os"
import type { ProjectCampaign } from "@/lib/project-os"
import type { WorkflowDefinition } from "@/lib/workflows/index"
import { AgentArt } from "../agent-art"
const steps = [
  ["scout", "Research"],
  ["chief", "Approve shortlist"],
  ["inky", "Draft"],
  ["ollie", "Approve outputs"],
  ["bea", "Publish"],
] as const
export function CampaignRunningPanel({
  orgSlug,
  campaign,
  posts,
  workflows,
  review,
}: {
  orgSlug: string
  campaign: ProjectCampaign
  posts: ContentItem[]
  workflows: readonly WorkflowDefinition[]
  review: (id: string) => void
}) {
  const plan = useScoutPlan(campaign.id)
  const runs = useCampaignRuns(orgSlug)
  const requests = pendingRequests(campaign, posts, runs)
  const ids = campaign.attachedWorkflowIds
  const active = campaign.status === "active"
  return (
    <section className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-6 py-3">
      <h2 className="sr-only">Campaign workflows</h2>
      {!ids.length && (
        <p className="text-sm text-muted-foreground">No workflows attached to this campaign.</p>
      )}
      {ids.map((wfId, id) => {
        const wf = workflows.find((w) => w.id === wfId)
        if (!wf) return null
        const job = runFor(runs, campaign.id, id)
        const mine = posts.filter(p=> {
          const origin = requestingWorkflow(p).id
          return ids.includes(origin) ? origin===wfId : id===0
        })
        const revising = mine.find((p) => p.approvalStatus === "changes_requested")
        const pending = mine.find(waitingForReview)
        const request = requests.find((r) => r.id === id)
        const target = request ? String(id) : pending?.id
        const drafting = job?.step === "drafting" || job?.step === "revising"
        const running = active && (drafting || !!revising || !target)
        const stage = drafting || revising ? 2 : request ? 1 : pending ? 3 : id >= 2 ? 0 : 4
        const amount = job?.decisions?.filter((d) => d.kind === "approved").length ?? 2
        const monitoring = /lead|comment|mail/.test(wfId)
          ? "Monitoring comments and messages"
          : /video/.test(wfId)
            ? "Checking the video queue"
            : "Monitoring campaign activity"
        const status = job?.step === "revising" ? "Ollie revising the script" : revising
          ? "Inky revising " + revising.title
          : drafting
            ? amount
              ? "Inky drafting " + amount + (amount === 1 ? " post" : " posts")
              : "Scout collecting review notes"
            : request
              ? request.name
              : (pending?.title ?? (id >= 2 ? monitoring : "Monitoring the publishing schedule"))
        return (
          <article
            key={wfId}
            data-testid={"detail-workflow-row-" + wf.id}
            className="@container space-y-2 rounded-2xl border bg-card p-4 shadow-xs"
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <div className="mr-auto min-w-0 flex-1 basis-60">
                <h3 className="text-sm font-semibold">
                  {wfId === "wf-daily-trend-20-posts" ? "Daily 20-Trend Research" : wf.name}
                </h3>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <Clock3 size={12} />
                    {id === 0 ? "Daily "+(plan?.time || "07:00")+" ICT" : wf.triggers.find((t) => t.enabled)?.label || "On demand"}
                  </span>
                  {active && (
                    <span role="status" className="min-w-0 flex-1 basis-44 truncate">
                      Step {stage + 1}/5 · {status}
                    </span>
                  )}
                </div>
              </div>
              <span
                className={
                  "inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-xs font-medium " +
                  (running
                    ? "bg-emerald-50 text-emerald-800"
                    : active && target
                      ? "bg-amber-50 text-amber-900"
                      : "bg-muted text-muted-foreground")
                }
              >
                <i
                  className={"size-2 rounded-full bg-current " + (running ? "motion-safe:animate-pulse" : "")}
                />
                {!active
                  ? campaign.status === "draft"
                    ? "Planning"
                    : campaign.status[0].toUpperCase() + campaign.status.slice(1)
                  : running
                    ? "Running"
                    : "Waiting for approval"}
              </span>
              {active && !running && target && (
                <button
                  className="rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-white"
                  onClick={() => review(target)}
                >
                  Review now →
                </button>
              )}
            </div>
            {id===0 && plan && <p className="text-xs text-muted-foreground">Scout v{plan.version} · {plan.sources} · {plan.keywords}</p>}
            <ol className="grid grid-cols-5 gap-1">
              {steps.map(([owner, label], i) => (
                <li
                  key={label}
                  aria-current={i === stage ? "step" : undefined}
                  className={
                    "flex flex-col items-center justify-center gap-1 text-[10px] @min-[630px]:flex-row @min-[630px]:text-[11px] " +
                    (i === stage && active ? "font-semibold text-zinc-950" : "text-zinc-500")
                  }
                >
                  <span className="flex items-center gap-1">
                    {i < stage ? (
                      <Check size={12} className={active ? "text-emerald-700" : "text-zinc-500"} />
                    ) : (
                      <i
                        className={
                          "size-1.5 rounded-full border " +
                          (i !== stage || !active
                            ? "border-zinc-300"
                            : running
                              ? "bg-emerald-600"
                              : "bg-amber-500")
                        }
                      />
                    )}
                    <AgentArt id={owner} size={19} />
                  </span>
                  <span className="hidden @min-[630px]:block">
                    {i + 1}.{" "}
                    {id === 1 && i < 2
                      ? ["Read notes", "Approve script"][i]
                      : id >= 2
                        ? ["Monitor", "Classify", "Prepare", "Check", "Follow up"][i]
                        : label}
                  </span>
                  <span className="@min-[630px]:hidden">
                    {
                      (id >= 2
                        ? ["Watch", "Sort", "Draft", "Check", "Follow"]
                        : ["Scan", "Review", "Draft", "Check", "Publish"])[i]
                    }
                  </span>
                </li>
              ))}
            </ol>
            <div
              className="h-1.5 overflow-hidden rounded-full bg-zinc-100"
              role="progressbar"
              aria-label={wf.name}
              aria-valuemin={0}
              aria-valuemax={5}
              aria-valuenow={running ? undefined : stage + 1}
            >
              <div
                className={
                  "h-full rounded-full " + (!active ? "bg-zinc-300" : running ? styles.flow : styles.waiting)
                }
                style={{ width: running ? "100%" : (stage + 1) * 20 + "%" }}
              />
            </div>
            {job?.decisions?.some((d) => d.note) && (
              <details className="text-xs text-muted-foreground">
                <summary className="cursor-pointer">Feedback for Scout &amp; Ollie</summary>
                {job.decisions.map(
                  (d, i) =>
                    d.note && (
                      <p className="mt-2 break-words" key={i}>
                        <strong>{trends[i][2]}</strong> · {d.note}
                      </p>
                    ),
                )}
              </details>
            )}
          </article>
        )
      })}
    </section>
  )
}
