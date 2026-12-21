import { useEffect, useSyncExternalStore } from "react"
import type { ProjectCampaign } from "../project-os/types"
import type { ContentItem } from "./types"
import { approveShortlist } from "./content-store"
import { produce } from "./produce"

export type Decision = { kind: "approved" | "feedback" | "skipped"; note?: string }
type Run = {
  campaign: ProjectCampaign
  step: "drafting" | "done" | "revising" | "revised"
  due: number
  id: number
  batch: string
  decisions?: Decision[]
  script?: string
}
type Runs = Record<string, Run>
const empty: Runs = {}
const snapshots = new Map<string, Runs>()
const listeners = new Set<() => void>()
const storageKey = (org: string) => "wo.campaign-runs.2." + org
const key = (campaign: string, id: number) => campaign + ":" + id

function read(org: string): Runs {
  if (!snapshots.has(org)) {
    let initial = empty
    try {
      initial = JSON.parse(localStorage.getItem(storageKey(org)) || "{}") ?? empty
    } catch {
      /* Memory only */
    }
    snapshots.set(org, initial)
  }
  return snapshots.get(org)!
}

function save(org: string, run: Run) {
  const next = { ...read(org), [key(run.campaign.id, run.id)]: run }
  snapshots.set(org, next)
  try {
    localStorage.setItem(storageKey(org), JSON.stringify(next))
  } catch {
    /* Memory only */
  }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

// Deadlines survive tab changes and reloads. A stale timer cannot finish a newer run.
export function useCampaignRuns(org: string) {
  const runs = useSyncExternalStore(
    subscribe,
    () => read(org),
    () => empty,
  )
  useEffect(() => {
    const timers = Object.values(runs)
      .filter((run) => run.due)
      .map((run) =>
        setTimeout(
          () => {
            if (read(org)[key(run.campaign.id, run.id)] !== run) return
            const { campaign, batch, script, decisions } = run
            if (run.step === "revising") {
              save(org, { ...run, step: "revised", due: 0 })
              window.dispatchEvent(new CustomEvent("wo:revision", { detail: "✓ Ollie revised the script — ready for re-approval" }))
              return
            }
            if (script) {
              produce({
                orgSlug: org,
                projectId: campaign.projectId,
                campaignId: campaign.id,
                campaignName: campaign.name,
                topicId: batch,
                prompt: script,
                platforms: ["linkedin", "email"],
                remix: true,
                assets: [],
              })
            } else {
              const selected =
                decisions?.flatMap((choice, index) => (choice.kind === "approved" ? [index] : [])) ?? []
              approveShortlist(org, campaign, selected, "", batch)
            }
            save(org, { ...run, step: "done", due: 0 })
          },
          Math.max(0, run.due - Date.now()),
        ),
      )
    return () => timers.forEach(clearTimeout)
  }, [org, runs])
  return runs
}

export function runFor(runs: Runs, campaign: string, id: number) {
  return runs[key(campaign, id)]
}

export function reviseScript(org: string, campaign: ProjectCampaign) {
  save(org, {campaign, id: 1, step: "revising", batch: "", due: Date.now() + (process.env.NODE_ENV === "test" ? 0 : 8000)})
  window.dispatchEvent(new CustomEvent("wo:revision", { detail: "Feedback sent to Ollie — revising in the background" }))
}

export function submitReview(
  org: string,
  campaign: ProjectCampaign,
  id: number,
  review: { decisions: Decision[] } | { script: string },
) {
  const existing = runFor(read(org), campaign.id, id)
  if (existing && existing.step !== "revised") return
  save(org, {
    campaign,
    id,
    batch: "review-v2-" + campaign.id + "-" + id,
    step: "drafting",
    due: Date.now() + 2000,
    ...review,
  })
}

export function pendingRequests(campaign: ProjectCampaign, posts: ContentItem[], runs: Runs = empty) {
  if (campaign.status !== "active") return []
  return campaign.attachedWorkflowIds.flatMap((_, id) => {
    const run = runFor(runs, campaign.id, id)
    const waiting = (!run || run.step === "revised") && id < 2 && !posts.some((p) => p.topicId === "review-v2-" + campaign.id + "-" + id)
    return waiting ? [{ id, name: id === 1 ? "Script Review" : "Trend Shortlist · 10 ideas", campaign }] : []
  })
}

export const discovery = {id:"wf-daily-trend-20-posts",name:"Daily 20-Trend Research"}
export const weekly = {id:"wf-book2-weekly-campaign",name:"Book 2 Weekly Social Campaign"}
export function requestingWorkflow(item:ContentItem) {
  if (item.topicId) return item.topicId.endsWith("-0") ? discovery : weekly
  if (item.workflowId && item.workflowName) return {id:item.workflowId,name:item.workflowName}
  if (item.campaignId==="camp-website-fanpage-sprint") return {id:"wf-website-fanpage-analyst",name:"Website & Fanpage Growth Analyst"}
  if (item.campaignId==="camp-asia-keynote-bulk") return {id:"wf-lead-convert-sales",name:"Lead Convert & Bulk-Order Sales Pipeline"}
  if (item.campaignId==="camp-preorder-launch") return weekly
  if (item.campaignId==="camp-daily-ai-trend-posts") return discovery
  if (item.originType==="workflow") return {id:item.originHref || "workflow",name:item.originLabel}
  return {id:"",name:item.originType==="chat"?"Ikigai conversation":"Direct submission"}
}

export const waitingForReview = (post: ContentItem) =>
  post.approvalStatus === "waiting_go" && post.releaseStatus === "unscheduled"
