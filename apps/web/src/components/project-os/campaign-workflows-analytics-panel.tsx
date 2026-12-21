"use client"

import { WorkflowCheckpoint } from "../workflows/workflow-checkpoint"
import { DailyProductionSteps } from "../workflows/daily-production-steps"
import { CampaignInsights } from "./campaign-insights"
import { IS_MOCK } from "@/lib/data/client"
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "../ui/dropdown-menu"
import { addWorkflowPost } from "@/lib/content-os/content-store"
import * as React from "react"
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  CheckCircle2Icon,
  PlayIcon,
  SparklesIcon,
  XIcon,
} from "lucide-react"
import {
  decideScoutRecommendation,
  toggleCampaignWorkflow,
  triggerCampaignWorkflowRun,
  type CampaignDetailRecord,
  type CampaignHealthEvaluation,
  type CampaignWorkflowRun,
  type ProjectCampaign,
} from "../../lib/project-os"
import { cn } from "../../lib/utils"
import type { WorkflowDefinition } from "../../lib/workflows/index"
import { useOrgConnectors } from "../connectors/connectors-helpers"
import { ListPaginationBar, ListSearchInput, ListSelect } from "../shell/list-controls"
import {
  CampaignAgentAvatar,
  CampaignChannelIcon,
  CHANNEL_LABEL,
  emitCampaignSignal,
  formatCompactNumber,
  formatShortDateTime,
} from "./campaign-detail-shared"

const RUNS_PAGE_SIZE = 5

const RUN_STATUS_OPTIONS = [
  { value: "all", label: "Status: All" },
  { value: "succeeded", label: "Status: Succeeded" },
  { value: "waiting_go", label: "Status: Waiting GO" },
  { value: "running", label: "Status: Running" },
  { value: "failed", label: "Status: Failed" },
] as const

function runStatusBadge(status: CampaignWorkflowRun["status"]): { label: string; cls: string } {
  switch (status) {
    case "succeeded":
      return { label: "Succeeded", cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" }
    case "waiting_go":
      return { label: "Waiting GO", cls: "bg-amber-500/15 text-amber-800 dark:text-amber-300" }
    case "running":
      return { label: "Running", cls: "bg-primary/10 text-primary" }
    default:
      return { label: "Failed", cls: "bg-danger-soft text-destructive" }
  }
}

export function CampaignWorkflowsAnalyticsPanel({
  orgSlug,
  projectId,
  campaign,
  detail,
  healthEval,
  workflows,
  actorName,
  onOpenDeliverable,
  onNotice,
}: {
  orgSlug: string
  projectId: string
  campaign: ProjectCampaign
  detail: CampaignDetailRecord
  healthEval: CampaignHealthEvaluation
  workflows: readonly WorkflowDefinition[]
  actorName: string
  onOpenDeliverable: (deliverableId: string) => void
  onNotice: (text: string) => void
}) {
  const connectors = useOrgConnectors(orgSlug)
  const [runQuery, setRunQuery] = React.useState("")
  const [runStatus, setRunStatus] = React.useState("all")
  const [runsLimit, setRunsLimit] = React.useState(RUNS_PAGE_SIZE)
  const [generatedBanner, setGeneratedBanner] = React.useState<{
    deliverableId: string
    title: string
    workflowName: string
  } | null>(null)

  const connectorHealthById = React.useMemo(() => {
    const map = new Map<string, string>()
    for (const c of connectors.company) {
      map.set(c.id, c.status)
      map.set(c.providerId, c.status)
    }
    return map
  }, [connectors.company])

  const filteredRuns = React.useMemo(() => {
    const q = runQuery.trim().toLowerCase()
    const list = [...detail.runs]
      .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))
      .filter((r) => {
        if (runStatus !== "all" && r.status !== runStatus) return false
        if (!q) return true
        return `${r.id} ${r.workflowName} ${r.triggeredBy} ${r.summary}`.toLowerCase().includes(q)
      })
    return list
  }, [detail.runs, runQuery, runStatus])

  const visibleRuns = filteredRuns.slice(0, runsLimit)

  const handleToggleWorkflow = (wf: WorkflowDefinition) => {
    const updated = toggleCampaignWorkflow(orgSlug, projectId, campaign.id, wf.id)
    if (!updated) return
    const attached = updated.attachedWorkflowIds.includes(wf.id)
    onNotice(
      attached
        ? `Attached workflow "${wf.name}" to ${campaign.name}.`
        : `Detached workflow "${wf.name}" from ${campaign.name}.`,
    )
  }

  const [checking,check]=React.useState<WorkflowDefinition|null>(null)
  const handleRunWorkflow = (wf: WorkflowDefinition) => {
    const result = triggerCampaignWorkflowRun(orgSlug, projectId, campaign.id, {
      workflowId: wf.id,
      workflowName: wf.name,
      channels: campaign.channels.length > 0 ? campaign.channels.slice(0, 2) : ["linkedin"],
      actorName,
    })
    if (!result) return
    if (orgSlug === "workoptional-ai") addWorkflowPost(orgSlug,campaign,result.deliverable)
    emitCampaignSignal(orgSlug, {
      topic: "runs",
      level: "info",
      projectId,
      title: `Workflow run finished: ${wf.name}`,
      body: `Generated ${result.deliverable.title} inside ${campaign.name}. Review in Outputs.`,
      href: `/${orgSlug}?section=runs&run=${result.run.id}`,
      dedupeKey: `camp-wf-run-${result.run.id}`,
    })
    setGeneratedBanner({
      deliverableId: result.deliverable.id,
      title: result.deliverable.title,
      workflowName: wf.name,
    })
    onNotice(`Ran "${wf.name}" — created ${result.deliverable.title} for review.`)
  }

  const handleRecDecision = (recId: string, decision: "applied" | "dismissed") => {
    const updated = decideScoutRecommendation(orgSlug, projectId, campaign.id, recId, decision)
    if (!updated) return
    onNotice(
      decision === "applied"
        ? `Applied Scout recommendation: "${updated.title}".`
        : `Dismissed Scout recommendation: "${updated.title}".`,
    )
  }

  const attached = workflows.filter(wf => campaign.attachedWorkflowIds.includes(wf.id))
  const available = workflows.filter(wf => !campaign.attachedWorkflowIds.includes(wf.id))
  const funnelSteps = [
    { label: "Published Outputs", value: detail.funnel.publishedOutputs, prev: null as number | null },
    { label: "Total Reach", value: detail.funnel.totalReach, prev: null as number | null },
    { label: "Engagements", value: detail.funnel.engagements, prev: detail.funnel.totalReach },
    { label: "Consented Leads", value: detail.funnel.consentedLeads, prev: detail.funnel.engagements },
    { label: "Warm Cleo Handoffs", value: detail.funnel.warmHandoffs, prev: detail.funnel.consentedLeads },
    {
      label: "Pre-Order / Bulk",
      value: detail.funnel.preOrderConversions,
      prev: detail.funnel.warmHandoffs,
    },
  ]

  return (
    <div
      data-testid="campaign-workflows-analytics-panel"
      className="flex h-full min-h-0 flex-1 flex-col overflow-y-auto px-6 py-4"
    >
      {checking && <WorkflowCheckpoint workflow={checking} close={()=>check(null)} run={()=>handleRunWorkflow(checking)}/>}
      <div className="mx-auto flex w-full flex-col gap-5">
        {/* Inline banner when a new output was just generated */}
        {generatedBanner && (
          <div
            role="status"
            data-testid="workflow-generated-output-banner"
            className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-[13px] text-emerald-900 dark:text-emerald-200"
          >
            <span className="flex items-center gap-2 font-medium">
              <CheckCircle2Icon className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
              Ready for review · {generatedBanner.title}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="review-generated-output-btn"
                onClick={() => onOpenDeliverable(generatedBanner.deliverableId)}
                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg bg-foreground px-3 text-[12px] font-medium text-background hover:bg-foreground/90"
              >
                Review in Outputs
                <ArrowRightIcon className="size-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Dismiss generated banner"
                onClick={() => setGeneratedBanner(null)}
                className="cursor-pointer rounded p-1 text-emerald-800/70 hover:bg-emerald-500/15"
              >
                <XIcon className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {IS_MOCK ? <CampaignInsights orgSlug={orgSlug} projectId={projectId} campaignId={campaign.id}/> :
        <section className="rounded-2xl border border-border/85 bg-card p-5 shadow-2xs">
          <h2 className="text-[15.5px] font-semibold text-foreground">
            Campaign Analytics
          </h2>
          <p className="mt-0.5 text-[12.5px] text-muted-foreground">
            Operational funnel from published outputs through consented leads and Book 2 pre-order conversions.
          </p>

          <div
            data-testid="campaign-funnel-grid"
            className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6"
          >
            {funnelSteps.map((step) => {
              const rate =
                step.prev && step.prev > 0
                  ? `${((step.value / step.prev) * 100).toFixed(1)}% conv.`
                  : null
              return (
                <div
                  key={step.label}
                  className="flex flex-col justify-between rounded-xl border border-border/80 bg-muted/25 p-3"
                >
                  <span className="text-[11.5px] font-medium text-muted-foreground">
                    {step.label}
                  </span>
                  <span className="mt-2 text-[22px] font-semibold tracking-tight text-foreground tabular-nums">
                    {formatCompactNumber(step.value)}
                  </span>
                  <span className="mt-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    {rate ?? "Baseline"}
                  </span>
                </div>
              )
            })}
          </div>

          {/* Channel Performance Table */}
          <div className="mt-5 border-t border-border/75 pt-4">
            <h3 className="text-[14px] font-semibold text-foreground">Channel Performance</h3>
            <div className="mt-2.5 overflow-x-auto">
              <table className="w-full text-left text-[12.5px]">
                <thead className="border-b border-border/80 text-[11.5px] text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Channel</th>
                    <th className="py-2 pr-3 font-medium">Published</th>
                    <th className="py-2 pr-3 font-medium">Scheduled</th>
                    <th className="py-2 pr-3 font-medium">Waiting GO</th>
                    <th className="py-2 pr-3 font-medium">Reach</th>
                    <th className="py-2 pr-3 font-medium">Engagements</th>
                    <th className="py-2 font-medium">Leads</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {healthEval.channelBreakdown.map((row) => (
                    <tr key={row.channel}>
                      <td className="py-2.5 pr-3">
                        <span className="inline-flex items-center gap-2 font-medium text-foreground">
                          <CampaignChannelIcon channel={row.channel} size={18} />
                          {CHANNEL_LABEL[row.channel]}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                        {row.published}
                      </td>
                      <td className="py-2.5 pr-3 text-foreground tabular-nums">{row.scheduled}</td>
                      <td className="py-2.5 pr-3 text-amber-800 tabular-nums dark:text-amber-300">
                        {row.waitingGo}
                      </td>
                      <td className="py-2.5 pr-3 font-medium text-foreground tabular-nums">
                        {formatCompactNumber(row.views)}
                      </td>
                      <td className="py-2.5 pr-3 text-foreground tabular-nums">
                        {formatCompactNumber(row.engagements)}
                      </td>
                      <td className="py-2.5 font-semibold text-foreground tabular-nums">
                        {formatCompactNumber(row.leads)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        }
        {/* Campaign workflows */}
        <section className="rounded-2xl border border-border/85 bg-card p-5 shadow-2xs">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h2 className="text-[15.5px] font-semibold">Campaign Workflows · {attached.length}</h2>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button disabled={!available.length} className="rounded-lg border px-3 py-2 text-xs font-medium hover:bg-muted disabled:opacity-50">+ Attach workflow</button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-h-72 max-w-[min(320px,90vw)] overflow-y-auto">
                {available.map(wf=><DropdownMenuItem key={wf.id} onSelect={()=>handleToggleWorkflow(wf)}>{wf.name}</DropdownMenuItem>)}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <div className="mt-3.5 space-y-2">
            {attached.map((wf) => {
              const unhealthyConnectors = wf.requiredConnectorIds.filter((cid) => {
                const h = connectorHealthById.get(cid)
                return h && h !== "connected"
              })

              return (
                <div
                  key={wf.id}
                  data-testid={`detail-workflow-row-${wf.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-3"
                >
                    <span className="min-w-0 flex-1 basis-48">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[13.5px] font-semibold text-foreground">
                          {wf.name}
                        </span>
                        {unhealthyConnectors.length > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-danger-soft px-2 py-0.5 text-[10.5px] font-medium text-destructive">
                            <AlertTriangleIcon className="size-3" aria-hidden="true" />
                            Connector needs reconnect
                          </span>
                        )}
                      </span>
                      <span className="mt-0.5 block text-[12px] text-muted-foreground">
                        {wf.publishedSteps.length} steps · {wf.triggers[0]?.label ?? wf.category}
                      </span>
                    </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      data-testid={`run-workflow-in-campaign-${wf.id}`}
                      onClick={() => check(wf)}
                      className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg bg-foreground px-3 text-[12px] font-medium text-background hover:bg-foreground/90"
                    >
                      <PlayIcon className="size-3" aria-hidden="true" />
                      Run now
                    </button>
                    <a
                      href={`/${orgSlug}?section=workflows&workflow=${wf.id}`}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-border-strong bg-card px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
                    >
                      Open Studio
                      <ArrowUpRightIcon className="size-3" aria-hidden="true" />
                    </a>
                  </div>
                  <DailyProductionSteps workflowId={wf.id} />
                </div>
              )
            })}
          </div>
        </section>

        {/* Recent Campaign Runs Table */}
        <section className="rounded-2xl border border-border/85 bg-card p-5 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div>
              <h2 className="text-[15px] font-semibold text-foreground">Recent Campaign Runs</h2>
              <p className="mt-0.5 text-[12px] text-muted-foreground">
                Execution history scoped to this campaign ({filteredRuns.length} runs).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <ListSearchInput
                ariaLabel="Search campaign runs"
                testId="campaign-runs-search"
                value={runQuery}
                onChange={(v) => {
                  setRunQuery(v)
                  setRunsLimit(RUNS_PAGE_SIZE)
                }}
                placeholder="Search runs…"
                className="w-44"
              />
              <ListSelect
                ariaLabel="Filter runs by status"
                testId="campaign-runs-status"
                value={runStatus}
                onChange={(v) => {
                  setRunStatus(v)
                  setRunsLimit(RUNS_PAGE_SIZE)
                }}
                options={RUN_STATUS_OPTIONS}
                className="w-40"
              />
            </div>
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-[12.5px]">
              <thead className="border-b border-border/80 text-[11.5px] text-muted-foreground">
                <tr>
                  <th className="py-2 pr-3 font-medium">Workflow</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 pr-3 font-medium">Started</th>
                  <th className="py-2 pr-3 font-medium">Duration</th>
                  <th className="py-2 pr-3 font-medium">Outputs</th>
                  <th className="py-2 font-medium">Triggered by</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {visibleRuns.map((r) => {
                  const st = runStatusBadge(r.status)
                  return (
                    <tr key={r.id}>
                      <td className="py-2.5 pr-3">
                        <div className="font-medium text-foreground">{r.workflowName}</div>
                        <div className="font-mono text-[11px] text-muted-foreground">{r.id}</div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", st.cls)}>
                          {st.label}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-muted-foreground tabular-nums">
                        {formatShortDateTime(r.startedAt)}
                      </td>
                      <td className="py-2.5 pr-3 text-muted-foreground tabular-nums">
                        {r.durationSec}s
                      </td>
                      <td className="py-2.5 pr-3 font-medium text-foreground tabular-nums">
                        {r.deliverableIds.length}
                      </td>
                      <td className="py-2.5 text-muted-foreground">{r.triggeredBy}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-3">
            <ListPaginationBar
              shown={visibleRuns.length}
              total={filteredRuns.length}
              pageSize={RUNS_PAGE_SIZE}
              itemLabel="runs"
              onLoadMore={() => setRunsLimit((n) => n + RUNS_PAGE_SIZE)}
            />
          </div>
        </section>

        {/* Scout's Optimization Recommendations */}
        <section
          data-testid="scout-recommendations-section"
          className="rounded-2xl border border-border/85 bg-card p-5 shadow-2xs"
        >
          <div className="flex items-center gap-2">
            <CampaignAgentAvatar id="scout" size={26} />
            <div>
              <h2 className="text-[15px] font-semibold text-foreground">
                Scout&apos;s Optimization Recommendations
              </h2>
              <p className="text-[12px] text-muted-foreground">
                Data-backed campaign improvements based on channel reach, pacing, and lead handoffs.
              </p>
            </div>
          </div>

          <div className="mt-3.5 grid grid-cols-1 gap-3 md:grid-cols-2">
            {detail.scoutRecommendations.map((rec) => (
              <div
                key={rec.id}
                data-testid={`scout-rec-${rec.id}`}
                className={cn(
                  "flex flex-col justify-between gap-3 rounded-xl border p-4",
                  rec.status === "dismissed"
                    ? "border-border/60 bg-muted/25 opacity-65"
                    : "border-border/85 bg-background",
                )}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                      <SparklesIcon className="size-3" aria-hidden="true" />
                      {rec.impactLabel}
                    </span>
                    {rec.status !== "open" && (
                      <span
                        data-testid={`scout-rec-status-${rec.id}`}
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[10.5px] font-semibold capitalize",
                          rec.status === "applied"
                            ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                            : "bg-muted text-muted-foreground",
                        )}
                      >
                        {rec.status}
                      </span>
                    )}
                  </div>
                  <h3 className="mt-2 text-[13.5px] font-semibold text-foreground">{rec.title}</h3>
                  <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                    {rec.rationale}
                  </p>
                </div>

                {rec.status === "open" && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
                    <button
                      type="button"
                      data-testid={`scout-apply-${rec.id}`}
                      onClick={() => handleRecDecision(rec.id, "applied")}
                      className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg bg-foreground px-3 text-[12px] font-medium text-background hover:bg-foreground/90"
                    >
                      Apply Recommendation
                    </button>
                    <button
                      type="button"
                      data-testid={`scout-dismiss-${rec.id}`}
                      onClick={() => handleRecDecision(rec.id, "dismissed")}
                      className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-border-strong bg-card px-3 text-[12px] font-medium text-muted-foreground hover:text-foreground"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
