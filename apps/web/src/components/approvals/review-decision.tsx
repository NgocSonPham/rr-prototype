"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { Maximize2, Pencil, X } from "lucide-react"
import { groupFor, scheduleContentItem, scheduledSlot, type ContentItem } from "@/lib/content-os"
import { requestingWorkflow, weekly } from "@/lib/content-os/campaign-requests"
import { sourceThread } from "@/lib/mock/demo-assistant"
import { requestRevision } from "./use-rework"
import { AgentArt } from "../agent-art"
import { FIXED_AGENT_TEAM } from "../shell/agent-team"
import { BrandPostPreviewCard } from "../content-os/shared"
import { PreviewFrame, PreviewSwitcher, type PreviewDevice } from "../content-os/preview-viewport"
import { PLATFORM_META } from "../schedule/platform-badge"
import { ResizableSplitPane } from "../shell/resizable-split-pane"

export function requestingAgent(post: ContentItem) {
  return FIXED_AGENT_TEAM.find(agent => agent.name === post.author)
    ?? FIXED_AGENT_TEAM.find(agent => agent.id === "inky")!
}

export function sourceName(post:ContentItem) {
  if(post.topicId) return post.topicId.endsWith("-0")?"Daily 20-Trend Workflow · Scout":"Static File · Book 2 Manuscript (Brain)"
  if(post.originType==="workflow" || /trend/i.test(post.originLabel))return "Daily 20-Trend Workflow · Scout"
  return post.campaignId?"Static File / Author Desk":"Conversation · Ikigai"
}

type DecisionProps={
  title:string
  orgSlug:string
  campaign?:string|null
  context:string
  thread?:string|null
  workflow?:string
  source:string
  channels:string
  prepared:string
  author:string
  version?:number
  notes?:string|null
  expand?:()=>void
  inline?:boolean
  topic?:boolean
  onClose:()=>void
  approve:()=>void
  changes:(note:string)=>void
  edit?:string|(()=>void)
  children:ReactNode
}
export function ReviewDecision({inline,expand,title,orgSlug,campaign,context,thread,source,workflow,channels,prepared,author,notes,version,topic,onClose,approve,changes,edit,children}:DecisionProps){
  const dialog=useRef<HTMLDialogElement>(null)
  const input=useRef<HTMLTextAreaElement>(null)
  const [feedback,write]=useState("")
  const [missing,prompt]=useState(false)
  const [device,select]=useState<PreviewDevice>("Desktop")
  const agent=FIXED_AGENT_TEAM.find(a=>a.name===author)
  useEffect(()=>{dialog.current?.showModal()},[inline])
  const link="/"+orgSlug+(campaign?"?section=campaigns#campaigns/"+encodeURIComponent(campaign):"?thread="+thread)
  const body = (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-2.5 [&_[role=group]_span]:hidden @min-[900px]:[&_[role=group]_span]:inline">
        <h2 className="min-w-0 flex-1 truncate text-[14px] font-semibold text-foreground">{title}</h2>
        {expand && (
          <button
            type="button"
            aria-label="Full preview"
            title="Full preview"
            onClick={expand}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[12px] font-medium text-foreground hover:bg-muted"
          >
            <Maximize2 size={13} />
            <span className="max-sm:hidden">Preview</span>
          </button>
        )}
        {!topic && edit && (typeof edit === "string" ? (
          <a
            data-testid="detail-edit-btn"
            aria-label="Edit with Ikigai"
            href={edit}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1.5 text-[12px] font-medium text-foreground hover:bg-muted"
          >
            <Pencil size={13} />
            <span className="max-lg:hidden">Edit with Ikigai</span>
          </a>
        ) : (
          <button
            type="button"
            data-testid="detail-edit-btn"
            aria-label="Edit with Ikigai"
            onClick={edit}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1.5 text-[12px] font-medium text-foreground hover:bg-muted"
          >
            <Pencil size={13} />
            <span className="max-lg:hidden">Edit with Ikigai</span>
          </button>
        ))}
        {!topic && !inline && <PreviewSwitcher device={device} onChange={select} />}
        {!inline && (
          <button
            type="button"
            aria-label="Close review"
            className="cursor-pointer rounded-md p-2 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-zinc-300"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        )}
      </header>
      <div className="flex min-h-0 flex-1 flex-col max-lg:overflow-y-auto lg:overflow-hidden">
        <ResizableSplitPane
          storageKey={inline ? "approvals-detail-split" : "approvals-modal-split"}
          variant="hairline"
          defaultLeftPercent={58}
          minLeftPx={260}
          minRightPx={260}
          disableRightInnerScroll
          className="min-h-0 flex-1 max-lg:gap-0"
          leftClassName="bg-zinc-100/75 [&>div]:bg-transparent"
          rightClassName="bg-white max-lg:border-t max-lg:border-border"
          left={
            <div className="min-w-0">
              {topic ? children : <PreviewFrame device={device}>{children}</PreviewFrame>}
            </div>
          }
          right={
            <section className="flex h-full min-h-0 min-w-0 flex-col">
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[13.5px] font-semibold text-foreground">Origin &amp; Context</h3>
                  <span className="shrink-0 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                    {topic ? "Script Review" : "Final Post"}
                  </span>
                </div>
                <dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-2.5 gap-y-2 text-[12.5px]">
                  <dt className="text-muted-foreground">{campaign ? "Campaign" : "Conversation"}</dt>
                  <dd className="min-w-0 break-words">
                    <a className="font-medium text-primary hover:underline" href={link}>
                      {context} →
                    </a>
                  </dd>
                  <dt className="text-muted-foreground">Source</dt>
                  <dd className="min-w-0 break-words text-foreground">{source}</dd>
                  <dt className="text-muted-foreground">Workflow</dt>
                  <dd className="min-w-0 break-words text-foreground">
                    {topic ? weekly.name + " · Step 2/5" : workflow}
                  </dd>
                  <dt className="text-muted-foreground">Requested by</dt>
                  <dd className="min-w-0 break-words">
                    <span className="flex items-center gap-2">
                      <span className="shrink-0">
                        <AgentArt id={agent?.id ?? "chief"} size={22} />
                      </span>
                      <span className="min-w-0 break-words text-foreground">
                        {author} · {agent?.role ?? "Content Creator"}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[11.5px] text-muted-foreground">{prepared}</span>
                  </dd>
                  <dt className="text-muted-foreground">Channel</dt>
                  <dd className="min-w-0 break-words text-foreground">{channels}</dd>
                </dl>
                <p className="rounded-xl bg-muted/60 p-3 text-xs leading-relaxed text-foreground/90">
                  {topic
                    ? "Check the angle, source and audience before Ollie and Inky start production."
                    : "Check the " +
                      (/keynote/i.test(context) ? "keynote positioning" : "reader invitation") +
                      ", author credits and calm educational voice. Keep investment advice out of the copy."}
                </p>
                {notes && (
                  <div role="status" className="space-y-1 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-950">
                    <strong>What changed · v{version}</strong>
                    <p>Your feedback: {notes}</p>
                  </div>
                )}
                <label className="block text-[13px] font-semibold text-foreground">
                  Feedback / Revision Notes
                  <textarea
                    ref={input}
                    value={feedback}
                    onChange={(e) => {
                      write(e.target.value)
                      prompt(false)
                    }}
                    rows={2}
                    placeholder="Add feedback or requested changes for Inky / Ikigai..."
                    className="mt-2 block w-full resize-none rounded-lg border border-zinc-200 p-2.5 text-[12.5px] font-normal outline-none! focus:border-zinc-800 focus:ring-2! focus:ring-zinc-100!"
                  />
                </label>
                {missing && (
                  <p role="alert" className="text-xs font-medium text-amber-800">
                    Add a note so the crew knows what to change.
                  </p>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {["Shorten hook", "Adjust tone", "Add charity note", ...(topic ? [] : ["Swap visual"])].map((chip) => (
                    <button
                      type="button"
                      key={chip}
                      className="cursor-pointer rounded-full border border-border px-2.5 py-1 text-[11.5px] text-foreground/90 hover:bg-muted"
                      onClick={() => {
                        write((prev) => (prev ? prev + " · " + chip : chip))
                        prompt(false)
                      }}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>
              <fieldset
                className={
                  "sticky bottom-0 flex shrink-0 flex-wrap items-center gap-2 border-t border-border bg-white px-4 py-3 text-xs font-semibold" +
                  (inline ? " lg:pr-16" : "")
                }
              >
                <button
                  type="button"
                  data-testid="detail-approve-btn"
                  className="cursor-pointer rounded-lg bg-primary px-3.5 py-2 text-white hover:bg-primary/90"
                  onClick={approve}
                >
                  Approve
                </button>
                <button
                  type="button"
                  className="cursor-pointer rounded-lg border border-border bg-background px-3.5 py-2 text-foreground hover:bg-muted"
                  onClick={() => {
                    if (!feedback.trim()) {
                      prompt(true)
                      input.current?.focus()
                    } else {
                      changes(feedback.trim())
                      write("")
                    }
                  }}
                >
                  Request Changes
                </button>
              </fieldset>
            </section>
          }
        />
      </div>
    </div>
  )
  if(inline) return <div className="@container h-full min-h-0 overflow-hidden rounded-xl border bg-white">{body}</div>
  return <dialog ref={dialog} aria-label="Review & Decision" data-testid="content-item-detail-modal" onCancel={onClose}
    className="@container m-auto h-[min(88dvh,840px)] w-[min(96vw,1024px)] max-w-none overflow-hidden rounded-2xl bg-white text-foreground shadow-xl backdrop:bg-black/45">{body}</dialog>
}

export function FinalReview({item,close,edit,notify,inline}:{inline?:boolean;item:ContentItem;close:()=>void;edit:string|(()=>void);notify?:(item:ContentItem,message:string)=>void}){
  const [expanded,expand]=useState(false)
  const workflow=requestingWorkflow(item)
  const slot=scheduledSlot()
  const date=item.scheduledDate||slot.date
  const time=item.scheduledTime||"09:30"
  function finish(updated:ContentItem|null,message:string){if(updated){if(updated.orgSlug!=="workoptional-ai")notify?.(updated,message);close()}}
  return <ReviewDecision expand={inline&&!expanded?()=>expand(true):undefined} inline={inline&&!expanded} title={item.title} orgSlug={item.orgSlug} campaign={item.campaignId} context={groupFor(item).groupTitle}
    thread={sourceThread(item)} source={sourceName(item)} workflow={workflow.name+(workflow.id?" · Step 4/5":"")} author={requestingAgent(item).name} prepared={new Date(item.updatedAt).toLocaleString("en")}
    channels={PLATFORM_META[item.platform].label+" · Target "+date+" at "+time} notes={item.versions?.at(-1)?.feedback} version={item.versions?.length}
    onClose={expanded?()=>expand(false):close} edit={edit}
    approve={()=>finish(scheduleContentItem(item.orgSlug,item.id,date,time),"Approved and scheduled for "+date+" at "+time)}
    changes={note=>{requestRevision(item,note);close()}}>
    <BrandPostPreviewCard platform={item.platform} title="" testId="detail-preview" copy={item.copy} mediaUrl={item.mediaUrl} mediaUrls={item.mediaUrls}
      className="border-0 bg-white shadow-none [overflow-wrap:anywhere] [&_img]:max-h-[clamp(140px,calc(88dvh-400px),50dvh)] [&_[data-testid=post-collage]]:max-h-[clamp(140px,calc(88dvh-400px),50dvh)]"/>
  </ReviewDecision>
}
