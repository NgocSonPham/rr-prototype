import { parseCampaign } from "../chat-campaign"
import type { ProjectCampaign } from "./types"

// Optional, public demo copy only. Never put credentials or live chat history here.
function readDemo() {
  const raw = process.env.NEXT_PUBLIC_BOOK2_REHEARSAL
  if (!raw || process.env.NODE_ENV !== "development") return
  try {
    const { projectId, threadId, turnId, revision, copy } = JSON.parse(decodeURIComponent(raw))
    const plan = parseCampaign(copy)
    if (!plan || ![projectId,threadId,turnId,revision].every(id => typeof id === "string" && id)) return
    const workflowName = "Book 2 Weekly Social Campaign"
    const campaign: ProjectCampaign = {
      id: "camp-the-hard-call-100", projectId, sourceTurn: turnId,
      name: plan.name, goal: plan.goal, timeframe: plan.days + " days",
      channels: plan.posts.map(p => p.channel), status: "draft", health: "on_track",
      ownerName: "Launch team", attachedWorkflowIds: ["wf-book2-weekly-campaign"],
      deliverablesTotal: plan.posts.length, deliverablesReady: 0, waitingGoCount: 0,
      updatedAt: "2026-12-18T06:00:00Z",
    }
    return { campaign, source: { plan, revision, threadId, workflowName, account: "WorkOptional.ai", email: "" } }
  } catch {
    return
  }
}
const demo = readDemo()

export function rehearsalCampaign(orgSlug: string, projectId: string) {
  if (typeof window !== "undefined" && window.location?.port === "3270" &&
    orgSlug === "workoptional-ai" && demo?.campaign.projectId === projectId) return demo
}
