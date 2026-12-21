"use client"

// The proposal before Create (owner 10 Dec): the canvas shows Chief's draft
// plan from the plan message, rendered from what Chief wrote (only the
// sections present), and the owner asks Chief to revise it in the chat.

import * as React from "react"
import { AgentAvatar } from "@/components/agent"
import { agentLabel } from "@/components/agent"
import { sendChatMessage, useChatMessages } from "@/lib/data/chats"
import { parseProposedPlan, useChatCampaign } from "@/lib/data/campaigns"
import { stepTitleFor } from "@/lib/data/channel-switches"
import type { AgentId } from "@/lib/mock"

/**
 * What Chief assumed and the drafts it wrote before Create, rendered from the
 * plan as given: only the sections present, under Chief's own headings.
 */
export function PlanDrafts({ plan }: { plan: { assumptions?: string[]; preview?: { heading: string; items: string[] }[] } }) {
  const assumptions = plan.assumptions ?? []
  const preview = plan.preview ?? []
  if (assumptions.length === 0 && preview.length === 0) return null
  return (
    <div className="flex min-w-0 flex-col gap-3 border-t px-4 py-3" data-testid="plan-drafts">
      {preview.length > 0 && (
        <div className="grid min-w-0 gap-2 @md:grid-cols-2">
          {preview.map((section) => (
            <div key={section.heading} className="min-w-0 rounded-lg border bg-muted/30 px-3 py-2">
              <div className="mb-1 text-[12px] font-semibold tracking-wide text-faint uppercase">{section.heading}</div>
              <ul className="flex flex-col gap-1">
                {section.items.map((item, i) => <li key={i} className="text-[13px] leading-snug break-words">{item}</li>)}
              </ul>
            </div>
          ))}
        </div>
      )}
      {assumptions.length > 0 && (
        <div className="text-[12.5px] text-muted-foreground">
          <span className="font-medium text-foreground">Chief assumed: </span>
          {assumptions.join(" · ")}
          <span className="text-faint"> — reply in the chat to change anything; Chief revises the proposal before you create it.</span>
        </div>
      )}
    </div>
  )
}


/** The draft proposal of a chat, or null once there is none. */
export function useDraftPlan(chatId: string | null) {
  const messages = useChatMessages(chatId)
  const body = [...messages].reverse().find((m) => m.kind === "plan")?.body ?? null
  return React.useMemo(() => parseProposedPlan(body), [body])
}

/** The canvas tab for a chat whose campaign is not created yet. */
export function DraftProposal({ chatId, tab, empty }: { chatId: string; tab: "brief" | "plan" | "posts"; empty: React.ReactNode }) {
  const plan = useDraftPlan(chatId)
  const link = useChatCampaign(chatId)
  if (!plan || link.campaignId) return <>{empty}</>
  const channels = plan.channels ?? []
  return (
    <div className="flex min-w-0 flex-col gap-4 p-4" data-testid={`draft-${tab}`}>
      <div className="rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-[12.5px] text-warning">Draft proposal: nothing runs until you press Create campaign on Chief&apos;s card.</div>
      {tab === "brief" && (
        <>
          <h3 className="text-[16px] font-semibold break-words">{plan.title}</h3>
          {plan.goal && <p className="text-[13.5px] break-words">{plan.goal}</p>}
          {channels.length > 0 && <p className="text-[13px] text-muted-foreground">Channels: {channels.join(", ")}</p>}
          {plan.kpis.length > 0 && (
            <div>
              <div className="mb-1 text-[12px] font-semibold tracking-wide text-faint uppercase">Targets</div>
              <ul className="flex flex-col gap-1">
                {plan.kpis.map((k) => (
                  <li key={k.k} className="text-[13px] break-words">
                    <span className="font-medium">{k.v}</span> · {k.k}{k.by ? ` · by ${k.by}` : ""}
                    {k.source === "suggested" && <span className="ml-1.5 rounded-full bg-muted px-1.5 text-[10.5px] font-medium text-muted-foreground">Suggested</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <PlanDrafts plan={{ assumptions: plan.assumptions }} />
        </>
      )}
      {tab === "plan" && (
        <ol className="flex flex-col gap-2">
          {plan.steps.map((s, i) => (
            <li key={s.id} className="rounded-lg border px-3 py-2">
              <div className="flex items-center gap-2 text-[13.5px] font-medium">
                <span className="text-[11.5px] text-faint tabular-nums">{i + 1}</span>
                <AgentAvatar id={s.owner as AgentId} size={20} />
                <span className="min-w-0 flex-1 break-words">{stepTitleFor(s.title, channels.length || 2)}</span>
                <span className="shrink-0 text-[12px] font-normal text-faint">{agentLabel(s.owner as AgentId)}</span>
              </div>
              {s.how && <p className="mt-1 text-[13px] break-words"><span className="font-medium">How: </span>{s.how}</p>}
              {s.output && <p className="text-[13px] break-words"><span className="font-medium">You get: </span>{s.output}</p>}
              {!s.how && s.brief && <p className="mt-1 text-[12.5px] break-words text-muted-foreground">{s.brief}</p>}
            </li>
          ))}
        </ol>
      )}
      {tab === "posts" && ((plan.preview ?? []).length > 0 ? <PlanDrafts plan={{ preview: plan.preview }} /> : <p className="text-[13px] text-muted-foreground">Chief wrote no drafts for this proposal yet. Ask for them below.</p>)}
      <ReviseBox chatId={chatId} />
    </div>
  )
}

/** The owner's words to Chief about the draft; Chief revises the proposal in place. */
function ReviseBox({ chatId }: { chatId: string }) {
  const [text, setText] = React.useState("")
  const [state, setState] = React.useState<"idle" | "busy" | "sent">("idle")
  const [error, setError] = React.useState<string | null>(null)
  const send = () => {
    const t = text.trim()
    if (!t || state === "busy") return
    setState("busy")
    void sendChatMessage(chatId, t, null, ["chief"]).then((e) => {
      setError(e)
      setState(e ? "idle" : "sent")
      if (!e) setText("")
    })
  }
  return (
    <div className="flex flex-col gap-2 rounded-lg border p-3" data-testid="draft-revise">
      <label className="text-[12.5px] font-medium" htmlFor={`revise-${chatId}`}>Ask Chief to revise</label>
      <textarea id={`revise-${chatId}`} value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="Try removing the LinkedIn step and adding a shorter bio…" className="w-full resize-y rounded-md border bg-background px-2 py-1.5 text-[13px]" />
      <div className="flex items-center gap-2">
        <button type="button" onClick={send} disabled={state === "busy" || !text.trim()} className="rounded-lg bg-primary px-3 py-1.5 text-[13px] font-medium text-white hover:bg-primary-hover disabled:opacity-50">{state === "busy" ? "Sending…" : "Ask Chief to revise"}</button>
        {state === "sent" && <span className="text-[12px] text-faint">Sent. Chief updates the proposal in the chat.</span>}
      </div>
      {error && <p className="text-[12px] text-destructive">{error}</p>}
    </div>
  )
}
