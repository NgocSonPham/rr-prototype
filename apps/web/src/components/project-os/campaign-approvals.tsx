import {
  discovery, weekly, requestingWorkflow,
  pendingRequests,
  submitReview,
  useCampaignRuns,
  waitingForReview,
  type Decision,
} from "@/lib/content-os/campaign-requests"
import { useEffect, useRef } from "react"
import { PLATFORM_META } from "../schedule/platform-badge"
import { AgentArt } from "../agent-art"
import { CheckCheck } from "lucide-react"
import type { ContentItem } from "@/lib/content-os"
import type { ProjectCampaign } from "@/lib/project-os/types"
import { FinalReview, requestingAgent } from "../approvals/review-decision"
import { GuidedReview } from "./guided-review"
import { ScriptReview } from "./approval-gates"

type Props = { orgSlug: string; campaign: ProjectCampaign; posts: ContentItem[] }
function Request({ orgSlug, campaign, requestId, close, onFeedback = close }: Props & { onFeedback?: () => void; requestId: number; close: () => void }) {
  function submit(review: { script: string } | { decisions: Decision[] }) {
    submitReview(orgSlug, campaign, requestId, review)
    close()
  }
  return requestId === 1 ? (
    <ScriptReview onFeedback={onFeedback} orgSlug={orgSlug} campaign={campaign} submit={(script) => submit({ script })} />
  ) : (
    <GuidedReview campaignId={campaign.id} submit={(decisions) => submit({ decisions })} />
  )
}

export function RequestDialog({ close, ...props }: Props & { requestId: number; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  return (
    <dialog
      ref={dialog}
      aria-label="Campaign request"
      onCancel={close}
      className="m-auto h-[min(94dvh,810px)] w-[min(800px,96vw)] max-w-none rounded-2xl bg-zinc-50 p-3 backdrop:bg-black/40"
    >
      <div className="flex h-full flex-col">
        <header className="flex shrink-0 items-center justify-between gap-2 px-1 pb-3 text-sm font-medium">
          <span className="truncate">{props.campaign.name}</span>
          <button aria-label="Close request" onClick={close} className="px-2 text-lg">
            ×
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-auto">
          <Request {...props} close={close} />
        </div>
      </div>
    </dialog>
  )
}

export function CampaignApprovals({
  edit,
  selection,
  select,
  go,
  notify,
  ...props
}: Props & {
  edit: (post: ContentItem) => void
  selection: string
  select: (id: string) => void
  go: (tab: "running" | "content") => void
  notify: (tab: "running") => void
}) {
  const { campaign, posts } = props
  const runs = useCampaignRuns(props.orgSlug)
  const queue = [
    ...pendingRequests(campaign, posts, runs).map(({ name, id }) => ({
      id: String(id),
      name,
      title: id === 1 ? "Book 2 · Author Desk" : "Daily AI & Transformation Trends",
      post: null,
      agent: id===1?"Ollie":"Scout",
      workflow: id===1?weekly.name:discovery.name,
    })),
    ...posts
      .filter(waitingForReview)
      .sort((a,b)=>Number(b.id.startsWith("social-camp-"))-Number(a.id.startsWith("social-camp-")))
      .map((post) => ({
        id: post.id,
        name: "Final Post · " + PLATFORM_META[post.platform].label,
        title: post.title,
        agent:requestingAgent(post).name, workflow:requestingWorkflow(post).name,
        post,
      })),
  ]
  const active = queue.find((row) => row.id === selection) || queue[0]
  const post = active?.post
  if (!active)
    return (
      <section className="m-auto space-y-3 p-6 text-center">
        <CheckCheck className="mx-auto size-12 rounded-full bg-emerald-50 p-3 text-emerald-700" />
        <h2 className="text-xl font-semibold tracking-tight">All caught up</h2>
        <p className="text-sm text-muted-foreground">0 items waiting for your approval</p>
        <div className="flex flex-wrap justify-center gap-4 pt-2 text-sm font-medium text-primary">
          <button onClick={() => go("running")}>View Running Workflows →</button>
          <button onClick={() => go("content")}>Open Content →</button>
        </div>
      </section>
    )
  return (
    <div className={"flex min-h-0 flex-1 flex-col gap-2 px-6 pt-3 lg:flex-row lg:gap-3 "+(post?"pb-20 xl:pb-3":"pb-20")}>
      <nav
        aria-label="Campaign requests"
        className="flex shrink-0 gap-1 overflow-auto lg:w-[26%] max-lg:max-h-20 lg:flex-col"
      >
        {queue.map((row) => (
          <button
            key={row.id}
            aria-pressed={row === active}
            onClick={() => select(row.id)}
            className="w-64 shrink-0 rounded-xl border border-transparent px-3 py-2 text-left text-xs hover:bg-muted aria-pressed:border-zinc-300 aria-pressed:bg-white lg:w-full lg:py-3"
          >
            <span className="font-medium text-muted-foreground">{row.name}</span>
            <strong className="mt-1 block max-lg:truncate">{row.title}</strong>
            {row.post?.versions?.at(-1)?.feedback && <span className="text-emerald-700">Revised · v{row.post.versions.length}</span>}
            <span className="mt-1.5 flex items-start gap-1.5 text-[11px] leading-4 text-zinc-500">
              <AgentArt size={16} id={row.post ? requestingAgent(row.post).id : row.agent==="Scout"?"scout":row.agent==="Ollie"?"ollie":"inky"}/>
              <span>{row.agent} · {row.workflow}</span>
            </span>
          </button>
        ))}
      </nav>
      <div key={active.id} className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        {!post ? (
          <Request
            key={active.id}
            {...props}
            requestId={Number(active.id)}
            onFeedback={() => select(queue.find(row=>row.id!==active.id)?.id || "")}
            close={() => {
              select("")
              notify("running")
            }}
          />
        ) : (
          <FinalReview
            inline
            key={post.id}
            item={post}
            edit={() => edit(post)}
            close={() => select(queue.find(row=>row.post && row.id!==active.id)?.id || "")}
          />
        )}
      </div>
    </div>
  )
}
