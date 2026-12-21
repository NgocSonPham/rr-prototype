"use client"

// The canvas tabs on real data (#135): the chat's campaign, its tasks and the
// crew's blackboard documents. Nothing here falls back to the prototype's mock.

import { LoadingState } from "../ui/loading-state"
import * as React from "react"
import { LockIcon, MonitorPlayIcon } from "lucide-react"
import { useStore } from "@/lib/store"
import { AGENTS, agent, type AgentId } from "@/lib/mock"
import { AgentAvatar } from "@/components/agent"
import { TASK_STATE } from "@/components/shell/side-panel"
import { cn } from "@/lib/utils"
import { useBlackboardText, useCanvasCampaign, taskStateOf, type CanvasCampaign, type CanvasDoc } from "@/lib/data/canvas"
import { DocMarkdown } from "./doc-markdown"
import { formatDayTime } from "@/lib/time"
import { DraftProposal } from "./canvas-draft"

function isAgent(id: string): id is AgentId {
  return AGENTS.some((a) => a.id === id)
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="px-5 py-10 text-center text-[13px] text-muted-foreground">{children}</div>
}

function Loading() {
  return <LoadingState label="Loading canvas" />
}

const NO_CAMPAIGN = "No campaign yet — press Create campaign on Chief's plan and the crew starts writing here"

function Written({ by, when }: { by: string; when?: string }) {
  if (!isAgent(by)) return null
  const at = when ? formatDayTime(when) : ""
  return (
    <div className="mb-3 flex items-center gap-2 text-[12px] text-faint">
      <AgentAvatar id={by} size={18} /> Written by {agent(by).name}
      {at && ` · ${at}`} · shared memory, every agent reads it
    </div>
  )
}

/** One blackboard document, loaded from storage. */
function Doc({ campaign, doc, author, missing }: { campaign: CanvasCampaign; doc: CanvasDoc | undefined; author: AgentId; missing: string }) {
  const text = useBlackboardText(campaign.workspaceId, doc)
  if (!doc) return <Empty>{missing}</Empty>
  if (text === undefined) return <Loading />
  if (text === null) return <Empty>{doc.name} could not be read</Empty>
  return (
    <section className="rounded-xl border p-4">
      <Written by={doc.author || author} when={doc.updatedAt} />
      <DocMarkdown text={text} />
    </section>
  )
}

export function LiveBrief({ chatId, openCampaignId }: { chatId: string | null; openCampaignId: string | null }) {
  const { loading, campaign, docs } = useCanvasCampaign(chatId, openCampaignId)
  if (loading) return <Loading />
  if (!campaign) return chatId ? <DraftProposal chatId={chatId} tab="brief" empty={<Empty>{NO_CAMPAIGN}</Empty>} /> : <Empty>{NO_CAMPAIGN}</Empty>
  const { plan } = campaign
  return (
    <article className="mx-auto flex max-w-[720px] flex-col gap-4 px-5 py-6 text-[14px] leading-relaxed">
      <div>
        <div className="mb-3 flex items-center gap-2 text-[12px] text-faint"><AgentAvatar id="chief" size={18} /> Written by Chief from your goal and your answers</div>
        <h2 className="font-serif text-2xl font-medium">{plan.title || campaign.name}</h2>
        <dl className="mt-4 grid gap-x-4 gap-y-1 @md:grid-cols-[140px_1fr] @md:gap-y-3 [&_dd]:mb-2 @md:[&_dd]:mb-0">
          <dt className="text-faint">Goal</dt><dd className="whitespace-pre-wrap">{plan.goal || "—"}</dd>
          {plan.channels.length > 0 && <><dt className="text-faint">Channels</dt><dd className="capitalize">{plan.channels.join(", ")}</dd></>}
          {plan.budget && <><dt className="text-faint">Budget</dt><dd>{plan.budget}</dd></>}
          <dt className="text-faint">Status</dt><dd className="capitalize">{campaign.status}</dd>
        </dl>
      </div>
      <Kpis campaign={campaign} />
      <Doc campaign={campaign} doc={docs.get("brand/profile.md")} author="ollie" missing="No brand profile yet — Ollie writes it in the brand step" />
      {docs.get("brand-book-highlights") && <Doc campaign={campaign} doc={docs.get("brand-book-highlights")} author="chief" missing="" />}
    </article>
  )
}

function Kpis({ campaign }: { campaign: CanvasCampaign }) {
  if (campaign.plan.kpis.length === 0) return null
  return (
    <div>
      <h3 className="mb-2 text-[13px] font-semibold">Targets</h3>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[420px] text-[13px]">
          <thead className="bg-muted text-left text-[12px] text-faint"><tr><th className="px-3 py-2 font-medium">Target</th><th className="px-3 py-2 font-medium">Value</th><th className="px-3 py-2 font-medium">By</th></tr></thead>
          <tbody>
            {campaign.plan.kpis.map((kpi) => (
              <tr key={kpi.k} className="border-t"><td className="px-3 py-2">{kpi.k}</td><td className="px-3 py-2 font-medium">{kpi.v}</td><td className="px-3 py-2 whitespace-nowrap text-faint">{kpi.by}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function LivePersonas({ chatId, openCampaignId }: { chatId: string | null; openCampaignId: string | null }) {
  const { loading, campaign, docs } = useCanvasCampaign(chatId, openCampaignId)
  if (loading) return <Loading />
  if (!campaign) return <Empty>{NO_CAMPAIGN}</Empty>
  const audience = docs.get("research-audience")
  const groups = docs.get("research-groups")
  if (!audience && !groups) return <Empty>No personas yet — Scout writes them in the research step</Empty>
  return (
    <div className="mx-auto flex max-w-[860px] flex-col gap-4 px-5 py-5">
      {audience && <Doc campaign={campaign} doc={audience} author="scout" missing="" />}
      {groups && <Doc campaign={campaign} doc={groups} author="scout" missing="" />}
    </div>
  )
}

export function LivePlan({ chatId, openCampaignId }: { chatId: string | null; openCampaignId: string | null }) {
  const { setAgentSheet } = useStore()
  const { loading, campaign } = useCanvasCampaign(chatId, openCampaignId)
  if (loading) return <Loading />
  if (!campaign) return chatId ? <DraftProposal chatId={chatId} tab="plan" empty={<Empty>{NO_CAMPAIGN}</Empty>} /> : <Empty>{NO_CAMPAIGN}</Empty>
  const { tasks } = campaign
  const briefs = new Map(campaign.plan.steps.map((s) => [s.id, s.brief]))
  return (
    <div className="px-5 py-5">
      <div className="mb-3 flex items-center gap-2 text-[12px] text-faint"><AgentAvatar id="chief" size={18} /> Written by Chief · approved when you created the campaign</div>
      <h2 className="text-lg font-semibold">{campaign.plan.title || campaign.name}</h2>
      <div className="mt-4"><Kpis campaign={campaign} /></div>
      <h3 className="mt-6 mb-2 text-[13px] font-semibold">Task list and dependencies</h3>
      {tasks.length === 0 ? (
        <Empty>Chief is writing the tasks…</Empty>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[460px] text-[13px]">
            <thead className="bg-muted text-left text-[12px] text-faint"><tr><th className="px-3 py-2 font-medium">Task</th><th className="px-3 py-2 font-medium">Owner</th><th className="px-3 py-2 font-medium">After</th><th className="px-3 py-2 font-medium">State</th></tr></thead>
            <tbody>
              {tasks.map((t) => {
                const s = taskStateOf(t, tasks)
                const S = TASK_STATE[s]
                return (
                  <tr key={t.code} className="border-t align-top">
                    <td className="px-3 py-2" title={briefs.get(t.code) ?? ""}><span className="mr-2 font-mono text-[11px] text-faint">{t.code}</span>{t.title}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {isAgent(t.agent) ? (
                        <button onClick={() => setAgentSheet(t.agent)} className="inline-flex items-center gap-1.5 hover:underline"><AgentAvatar id={t.agent} size={18} />{agent(t.agent).name}</button>
                      ) : t.agent}
                    </td>
                    <td className="px-3 py-2 text-faint">{t.dependsOn.join(", ") || "—"}</td>
                    <td className={cn("px-3 py-2 font-medium whitespace-nowrap", S.cls)}><span className="inline-flex items-center gap-1">{s === "blocked" && <LockIcon className="size-3" />}{S.label}</span></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/** The live browser is not built yet (#135): say so instead of showing a recording. */
export function BrowserComingSoon() {
  return (
    <div className="grid place-items-center px-5 py-16 text-center">
      <MonitorPlayIcon className="size-8 text-faint" />
      <div className="mt-3 text-[14px] font-semibold">Live browser — coming soon</div>
      <p className="mt-1 max-w-[360px] text-[13px] text-muted-foreground">You will watch the crew read pages and check your posts here. For now, every page an agent reads is listed in Activity.</p>
    </div>
  )
}
