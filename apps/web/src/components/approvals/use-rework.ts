import { useEffect, useState } from "react"
import { loadContentItems, requestChangesContentItem, savePostVersion, type ContentItem } from "@/lib/content-os"
import { suggestedImages } from "@/lib/content-os/draft"

export function reviseCopy(text:string, note:string, version:number) {
  let next=text
  if (/short|trim|tighten/i.test(note)) next=(version%2?"Keep one decision human.":"Try one rule today.")+"\n\n"+text.split(/\n+|(?<=[.!?])\s+/).slice(1).join("\n")
  if (/tone|calm|softer/i.test(note)) next="Here’s a small experiment for your team.\n\n"+next.replace(/!+/g,".").replace(/must/gi,"could")
  if (/charity|donat/i.test(note)) next+="\n\nNet proceeds from the book go to charity."
  if (next===text && !/swap visual/i.test(note)) {
    const quote=note.match(/["“](.+?)["”]/)?.[1]
    const hook=quote || (/founder/i.test(note)?"Founders, which decision would you keep human?":/date|launch/i.test(note)?"Join us on 23 February 2027.":"What would you do with an extra hour this week?")
    next=hook+"\n\n"+text
  }
  return next
}

export function requestRevision(post: ContentItem, note: string) {
  if (requestChangesContentItem(post.orgSlug, post.id, note)) {
    window.dispatchEvent(new CustomEvent("wo:revision", {detail:"Feedback sent to Inky — revising in the background"}))
  }
}

// The shell owns the timers. Stored timestamps let us resume after a reload.
export function useBackgroundRework(posts: ContentItem[]) {
  const [notice, show] = useState("")
  useEffect(() => {
    const announce = (event: Event) => show((event as CustomEvent<string>).detail)
    window.addEventListener("wo:revision", announce)
    return () => window.removeEventListener("wo:revision", announce)
  }, [])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => show(""), 4500)
    return () => clearTimeout(timer)
  }, [notice])
  useEffect(() => {
    const timers = posts.filter(post => post.approvalStatus === "changes_requested" && post.reviewerNote).map(post => {
      const due = Date.parse(post.updatedAt) + (process.env.NODE_ENV === "test" ? 0 : 8000)
      return setTimeout(() => {
        const current = loadContentItems(post.orgSlug).find(p => p.id === post.id)
        if (current?.updatedAt !== post.updatedAt || current.approvalStatus !== "changes_requested") return
        const note = current.reviewerNote!
        const swap = /swap|visual|photo|image/i.test(note)
        const revised = savePostVersion(current, {
          prompt: note, feedback: note, platform: current.platform,
          copy: reviseCopy(current.copy, note, (current.versions?.length ?? 1) + 1),
          mediaUrls: swap ? suggestedImages(current, "Swap image") : undefined,
          label: swap ? "Inky updated the artwork after review" : "Inky revised the copy after review",
        })
        if (revised) show('✓ Inky revised “' + revised.title + '” — ready for re-approval')
      }, Math.max(0, due - Date.now()))
    })
    return () => timers.forEach(clearTimeout)
  }, [posts])
  return notice
}
