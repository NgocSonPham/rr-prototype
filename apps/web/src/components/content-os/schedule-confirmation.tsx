import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import type { ContentItem } from "@/lib/content-os"
import { navigateWorkspaceClient } from "../loading-overlay"

import { useBackgroundRework } from "../approvals/use-rework"

export function ScheduleConfirmation({posts}: {posts: ContentItem[]}) {
  const notice = useBackgroundRework(posts)
  const [post, show] = useState<ContentItem | null>(null)
  useEffect(() => {
    const scheduled = (event: Event) => show((event as CustomEvent<ContentItem>).detail)
    window.addEventListener("wo:scheduled", scheduled)
    return () => window.removeEventListener("wo:scheduled", scheduled)
  }, [])
  useEffect(() => {
    if (!post) return
    const timer = setTimeout(() => show(null), 5000)
    return () => clearTimeout(timer)
  }, [post])
  if (!post?.scheduledDate && !notice) return null
  const day = new Date(post?.scheduledDate + "T12:00").toLocaleDateString("en-US", {month:"short", day:"numeric"})
  function visit(item: ContentItem) {
    show(null)
    if (window.dispatchEvent(new CustomEvent("wo:open-content", {cancelable:true, detail:item}))) {
      navigateWorkspaceClient("/"+item.orgSlug+(item.campaignId
        ? "?section=campaigns&tab=content&post="+encodeURIComponent(item.id)+"#campaigns/"+encodeURIComponent(item.campaignId)
        : "?section=schedule"))
    }
  }
  return createPortal(<div role="status" className="fixed bottom-4 max-xl:bottom-36 [body:has([data-testid=detail-approve-btn])_&]:xl:bottom-20 left-1/2 z-[90] flex w-max max-w-[90vw] -translate-x-1/2 flex-wrap items-center justify-center gap-x-4 gap-y-1 rounded-2xl bg-zinc-950 px-5 py-3 text-center text-sm font-medium text-white shadow-xl">
    {post ? <><span>✓ Approved &amp; moved to {post.campaignId?"Content":"Schedule"} · {day}, {post.scheduledTime}</span>
    <button onClick={()=>visit(post)} className="font-semibold text-emerald-300 hover:underline">View in {post.campaignId?"Content":"Schedule"} →</button></> : notice}
  </div>,document.body)
}
