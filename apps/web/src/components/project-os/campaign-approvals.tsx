import {
  discovery,
  weekly,
  requestingWorkflow,
  pendingRequests,
  submitReview,
  useCampaignRuns,
  waitingForReview,
  type Decision,
} from "@/lib/content-os/campaign-requests"
import { useEffect, useRef, useState } from "react"
import { CheckCheck, Maximize2 } from "lucide-react"
import type { ContentItem } from "@/lib/content-os"
import type { ProjectCampaign } from "@/lib/project-os/types"
import { PLATFORM_META } from "../schedule/platform-badge"
import { ApprovalQueueCard } from "../approvals/approval-queue-card"
import { FinalReview, requestingAgent } from "../approvals/review-decision"
import { ResizableSplitPane } from "../shell/resizable-split-pane"
import { GuidedReview } from "./guided-review"
import { ScriptReview } from "./approval-gates"

type Props = { orgSlug: string; campaign: ProjectCampaign; posts: ContentItem[] }
function Request({
  orgSlug,
  campaign,
  requestId,
  close,
  onFeedback = close,
  expand,
}: Props & {
  onFeedback?: () => void
  requestId: number
  close: () => void
  expand?: () => void
}) {
  function submit(review: { script: string } | { decisions: Decision[] }) {
    submitReview(orgSlug, campaign, requestId, review)
    close()
  }
  return requestId === 1 ? (
    <ScriptReview
      expand={expand}
      onFeedback={onFeedback}
      orgSlug={orgSlug}
      campaign={campaign}
      submit={(script) => submit({ script })}
    />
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
      className="m-auto h-[min(94dvh,810px)] w-[min(980px,96vw)] max-w-none rounded-2xl bg-zinc-50 p-3 backdrop:bg-black/40"
    >
      <div className="flex h-full flex-col">
        <header className="flex shrink-0 items-center justify-between gap-2 px-1 pb-3 text-sm font-medium">
          <span className="truncate">{props.campaign.name}</span>
          <button
            type="button"
            aria-label="Close request"
            onClick={close}
            className="cursor-pointer rounded-md px-2 text-lg hover:bg-muted"
          >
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
  const [expandedReqId, setExpandedReqId] = useState<number | null>(null)
  const queue = [
    ...pendingRequests(campaign, posts, runs).map(({ name, id }) => ({
      id: String(id),
      badge: id === 1 ? "Script Review" : "Trend Shortlist · 10",
      badgeTone: "amber" as const,
      name,
      title: id === 1 ? "Book 2 · Author Desk" : "Daily AI & Transformation Trends",
      post: null as ContentItem | null,
      agent: id === 1 ? "Ollie" : "Scout",
      agentId: (id === 1 ? "ollie" : "scout") as "ollie" | "scout" | "inky" | "chief",
      workflow: id === 1 ? weekly.name : discovery.name,
    })),
    ...posts
      .filter(waitingForReview)
      .sort((a, b) => Number(b.id.startsWith("social-camp-")) - Number(a.id.startsWith("social-camp-")))
      .map((post) => {
        const reqAgent = requestingAgent(post)
        return {
          id: post.id,
          badge: PLATFORM_META[post.platform].label,
          badgeTone: "neutral" as const,
          name: "Final Post · " + PLATFORM_META[post.platform].label,
          title: post.title,
          agent: reqAgent.name,
          agentId: reqAgent.id,
          workflow: requestingWorkflow(post).name,
          post,
        }
      }),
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
          <button type="button" className="cursor-pointer" onClick={() => go("running")}>
            View Running Workflows →
          </button>
          <button type="button" className="cursor-pointer" onClick={() => go("content")}>
            Open Content →
          </button>
        </div>
      </section>
    )

  const activeRequestId = !post ? Number(active.id) : null
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-muted/35 px-4 py-3 pb-16 sm:px-6 lg:pb-4">
      {expandedReqId !== null ? (
        <RequestDialog
          orgSlug={props.orgSlug}
          campaign={campaign}
          posts={posts}
          requestId={expandedReqId}
          close={() => setExpandedReqId(null)}
        />
      ) : null}

      <ResizableSplitPane
        storageKey="approvals-queue-split"
        defaultLeftPercent={23}
        minLeftPx={220}
        minRightPx={520}
        disableRightInnerScroll
        className="min-h-0 flex-1"
        left={
          <nav
            aria-label="Campaign requests"
            className="flex flex-col gap-1.5 pr-0.5 max-lg:max-h-56 max-lg:overflow-y-auto"
          >
            {queue.map((row) => (
              <ApprovalQueueCard
                key={row.id}
                selected={row === active}
                onSelect={() => select(row.id)}
                badge={row.badge}
                badgeTone={row.badgeTone}
                secondaryBadge={
                  row.post?.versions?.at(-1)?.feedback
                    ? `Revised · v${row.post.versions.length}`
                    : undefined
                }
                title={row.title}
                subtitle={`${row.agent} · ${row.workflow}`}
                mediaUrl={row.post?.mediaUrl}
                agentId={row.agentId}
              />
            ))}
          </nav>
        }
        right={
          <div key={active.id} className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            {post ? (
              <FinalReview
                inline
                key={post.id}
                item={post}
                edit={() => edit(post)}
                close={() => select(queue.find((row) => row.post && row.id !== active.id)?.id || "")}
              />
            ) : activeRequestId === 1 ? (
              <Request
                key={active.id}
                {...props}
                requestId={1}
                expand={() => setExpandedReqId(1)}
                onFeedback={() => select(queue.find((row) => row.id !== active.id)?.id || "")}
                close={() => {
                  select("")
                  notify("running")
                }}
              />
            ) : (
              <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-white">
                <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-semibold text-foreground">
                      {active.name} · {campaign.name}
                    </p>
                    <p className="truncate text-[11.5px] text-muted-foreground">
                      Requested by Scout · {discovery.name}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setExpandedReqId(0)}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[12px] font-medium text-foreground hover:bg-muted"
                  >
                    <Maximize2 className="size-3.5" aria-hidden="true" />
                    <span>Expand</span>
                  </button>
                </header>
                <div className="min-h-0 flex-1 overflow-y-auto p-3">
                  <Request
                    key={active.id}
                    {...props}
                    requestId={0}
                    onFeedback={() => select(queue.find((row) => row.id !== active.id)?.id || "")}
                    close={() => {
                      select("")
                      notify("running")
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        }
      />
    </div>
  )
}
