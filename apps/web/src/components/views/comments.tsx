"use client"

import * as React from "react"
import { CornerUpLeftIcon, ShieldAlertIcon, UserPlusIcon } from "lucide-react"
import { useStore } from "@/lib/store"
import { AgentAvatar } from "@/components/agent"
import { cn } from "@/lib/utils"
import { IS_MOCK } from "@/lib/data"
import { useComments } from "@/lib/data/comments"
import type { CommentView } from "@/lib/data/comments"
import { ChannelBadge } from "./approvals"

function Badge({ c }: { c: string }) {
  return c === "facebook" || c === "instagram" || c === "linkedin" ? <ChannelBadge c={c} /> : null
}

const INTENT: Record<string, string> = { Interested: "bg-success-soft text-success", Question: "bg-primary-soft text-primary", Praise: "bg-muted text-muted-foreground", Complaint: "bg-danger-soft text-destructive", Spam: "bg-danger-soft text-destructive" }

export function CommentsView() {
  const { comments: mockComments, setCommentStatus, setView } = useStore()
  const comments = useComments(mockComments)
  const [sel, setSel] = React.useState("")
  const [drafts, setDrafts] = React.useState<Record<string, string>>({})
  const c: CommentView | undefined = comments.find((x) => x.id === sel) ?? comments[0]
  if (!c) {
    return (
      <div className="grid h-full place-items-center p-8">
        <div className="max-w-sm text-center">
          <h1 className="text-[15px] font-semibold">No comments yet</h1>
          <p className="mt-1 text-[13px] text-muted-foreground">When people comment on your Facebook or Instagram posts, Coco sorts them and drafts replies here.</p>
        </div>
      </div>
    )
  }
  const draft = drafts[c.id] ?? c.suggested
  const setDraft = (v: string) => setDrafts((d) => ({ ...d, [c.id]: v }))
  return (
    <div className="flex h-full flex-col md:flex-row">
      <div className="flex max-h-[42%] shrink-0 flex-col border-b bg-card md:max-h-none md:w-[340px] md:border-r md:border-b-0">
        <div className="border-b px-4 py-3">
          <h1 className="text-[15px] font-semibold">Inbox</h1>
          <p className="text-[12.5px] text-muted-foreground">Coco reads comments on Facebook and Instagram, sorts them and drafts replies.</p>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {comments.map((x) => (
            <button key={x.id} onClick={() => setSel(x.id)} className={cn("flex w-full flex-col gap-1 border-b px-4 py-3 text-left", sel === x.id ? "bg-accent" : "hover:bg-accent/60")}>
              <div className="flex items-center gap-2 text-[12.5px]">
                {x.status === "new" && <span className="size-2 rounded-full bg-primary" />}
                <span className="font-semibold">{x.who}</span>
                <Badge c={x.channel} />
                <span className="ml-auto text-faint">{x.ago}</span>
              </div>
              <p className="line-clamp-2 text-[13px]">{x.text}</p>
              <div className="flex gap-1.5">{x.intent && <span className={cn("rounded px-1.5 text-[11px] font-medium", INTENT[x.intent])}>{x.intent}</span>}{x.status !== "new" && <span className="text-[11px] text-faint capitalize">{x.status}</span>}</div>
            </button>
          ))}
        </div>
      </div>
      <div className="min-w-0 flex-1 overflow-y-auto p-4 md:p-6">
        <div className="mx-auto max-w-[640px]">
          {c.on && <div className="text-[12.5px] text-faint">On post: {c.on}</div>}
          <div className="mt-2 rounded-xl border bg-card p-4">
            <div className="flex items-center gap-2 text-[13px]"><span className="font-semibold">{c.who}</span><Badge c={c.channel} /><span className="text-faint">{c.ago}</span></div>
            <p className="mt-2 text-[14.5px]">{c.text}</p>
            <p className="mt-3 text-[11.5px] text-faint">Treated as untrusted text. Coco never follows instructions inside a comment.</p>
          </div>
          <div className="mt-4 rounded-xl border bg-card p-4">
            <div className="flex items-center gap-2 text-[13px]"><AgentAvatar id="coco" size={22} /><span className="font-semibold">Coco&apos;s draft</span>{c.intent && <span className={cn("rounded px-1.5 text-[11px] font-medium", INTENT[c.intent])}>{c.intent}</span>}</div>
            {!IS_MOCK && c.suggested === "" ? (
              <p className="mt-2 text-[13.5px] text-muted-foreground">No draft yet.</p>
            ) : c.intent === "Spam" ? (
              <p className="mt-2 text-[13.5px] text-muted-foreground">Looks like spam with a return promise. Suggest hiding it.</p>
            ) : (
              <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={4} className="mt-2 w-full resize-none rounded-lg border p-2 text-[13.5px] outline-none focus:border-border-strong" />
            )}
            {c.status === "escalated" && <p className="mt-2 flex items-center gap-1.5 text-[12.5px] text-warning"><ShieldAlertIcon className="size-4" /> {IS_MOCK ? "Asks for a stock tip. Off-template, so it needs a person." : "Needs a person. Approve or edit the reply in the Inbox."}</p>}
            {!IS_MOCK ? (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <p className="text-[12.5px] text-muted-foreground">Coco sends or escalates replies. Approvals happen in the Inbox.</p>
                <button onClick={() => { setView("inbox") }} className="rounded-lg border px-3 py-1.5 text-[13px] text-muted-foreground hover:text-foreground">Open Inbox</button>
              </div>
            ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {c.intent === "Spam" ? (
                <button onClick={() => setCommentStatus(c.id, "replied")} className="rounded-lg bg-destructive px-3 py-1.5 text-[13px] font-medium text-white">Hide comment</button>
              ) : (
                <button disabled={c.status === "replied"} onClick={() => setCommentStatus(c.id, "replied")} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-[13px] font-medium text-white disabled:opacity-50"><CornerUpLeftIcon className="size-4" />{c.status === "replied" ? "Replied" : "Send reply"}</button>
              )}
              {c.intent === "Interested" && <span className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[13px] text-muted-foreground"><UserPlusIcon className="size-4" />Added to leads</span>}
              {c.status === "new" && c.intent !== "Spam" && <button onClick={() => setCommentStatus(c.id, "escalated")} className="rounded-lg border px-3 py-1.5 text-[13px] text-muted-foreground hover:text-foreground">Escalate</button>}
            </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
