"use client"

import { useState } from "react"
import { useSession } from "../../lib/auth"
import type { ChatCampaign } from "../../lib/chat-campaign"
import { createProjectCampaign, ensureCampaignDetail, useProjectCampaignsStore } from "../../lib/project-os"
import { useWorkflowsStore } from "../../lib/workflows/store"
import { Button } from "../ui/button"
import { useAssistant } from "./state"

export function CampaignProposal({ plan, turn, save }: {
  plan: ChatCampaign
  turn: string
  save: () => Promise<string | undefined>
}) {
  const { org, project, name, thread } = useAssistant()!
  const { user } = useSession()
  const workspace = org.projects.find(p => p.id === project)
  const { campaigns } = useProjectCampaignsStore(org.slug, project!)
  const existing = campaigns.find(c => c.sourceTurn === turn)
  const { workflows } = useWorkflowsStore(org.slug)
  const weekly = workflows.find(w => w.id === "wf-book2-weekly-campaign")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  if (!thread || !workspace || !["owner","admin","member"].includes(workspace.role)) return null
  const workflow = /ten commandments|book 2/i.test(workspace.name) ? weekly : undefined
  async function create() {
    if (!thread || busy || !workspace || existing) return
    setBusy(true)
    setError("")
    try {
      const revision = await save()
      if (!revision) throw new Error("Save the brief before creating the campaign.")
      const campaign = createProjectCampaign(org.slug, workspace.id, {
        name: plan.name, goal: plan.goal, timeframe: plan.days + " days",
        status: "draft", ownerName: name, sourceTurn: turn,
        channels: plan.posts.map(post => post.channel),
        attachedWorkflowIds: workflow ? [workflow.id] : [],
        deliverablesTotal: plan.posts.length,
      })
      ensureCampaignDetail(org.slug, workspace.id, campaign, {
        plan, revision, threadId: thread, account: org.name, email: user?.email ?? "", workflowName: workflow?.name ?? "Chat",
      })
    } catch {
      setError("Could not save the draft. Check the brief and try again.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="my-3 grid gap-3 rounded-xl border bg-background p-4 text-sm" aria-label="Campaign proposal">
      <div>
        <p className="text-xs text-muted-foreground">{workspace.name} · {plan.days} days</p>
        <h3 className="mt-1 text-base font-semibold">{plan.name}</h3>
        <p>{plan.goal}</p>
      </div>
      <p className="border-t pt-3">{plan.posts.map(post => post.channel === "linkedin" ? "LinkedIn" : "Facebook").join(" + ")} · {workflow?.name ?? "Social posts"}</p>
      <p className="text-xs text-muted-foreground">Draft only on this browser. Nothing will be scheduled or published.</p>
      {error && <p role="alert">{error}</p>}
      {existing ? (
        <Button asChild className="justify-self-start"><a href={`/${org.slug}/${workspace.slug}#campaigns/${existing.id}`}>Open campaign</a></Button>
      ) : <Button className="justify-self-start" disabled={busy} onClick={create}>{busy ? "Saving…" : "Create draft campaign"}</Button>}
    </section>
  )
}
