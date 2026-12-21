"use client"

import { useBrandIdentity } from "@/lib/data/brand-identity"
import * as React from "react"
import { CheckIcon, PencilIcon, XIcon, ThumbsUpIcon, MessageCircleIcon, Share2Icon, HeartIcon, ImageIcon, ShieldCheckIcon } from "lucide-react"
import { useStore } from "@/lib/store"
import { Post } from "@/lib/mock"
import { IS_MOCK } from "@/lib/data"
import { AgentAvatar } from "@/components/agent"
import { FacebookPreview } from "@/components/facebook-preview"
import { cn } from "@/lib/utils"

const FILTERS = ["pending", "approved", "skipped"] as const

export function ApprovalsView() {
  const { setView, setCampaignTab } = useStore()
  if (!IS_MOCK) {
    // Live posts are listed on the campaign's Content tab; decisions are made in the Inbox.
    return (
      <div className="grid h-full place-items-center p-8">
        <div className="max-w-sm text-center">
          <h1 className="text-xl font-semibold">Approvals</h1>
          <p className="mt-1 text-[13.5px] text-muted-foreground">Posts waiting for you are listed under Content. You approve them in the Inbox.</p>
          <div className="mt-3 flex justify-center gap-2">
            <button onClick={() => { setView("campaign"); setCampaignTab("content") }} className="rounded-lg border px-3 py-1.5 text-[13px] font-medium">Open Content</button>
            <button onClick={() => setView("inbox")} className="rounded-lg bg-primary px-3 py-1.5 text-[13px] font-medium text-white">Open Inbox</button>
          </div>
        </div>
      </div>
    )
  }
  return <MockApprovals />
}

function MockApprovals() {
  const { posts, setPostStatus, postsReady, skipToRunning } = useStore()
  const [f, setF] = React.useState<(typeof FILTERS)[number]>("pending")
  const list = posts.filter((p) => (f === "approved" ? ["approved", "scheduled", "published"].includes(p.status) : p.status === f))
  const pending = posts.filter((p) => p.status === "pending")
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1100px] px-4 py-6 md:px-6">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <h1 className="text-xl font-semibold">Approvals</h1>
            <p className="mt-0.5 text-[13.5px] text-muted-foreground">Bea queues every post here. Zip only publishes what you approve. Ollie&apos;s brand score is shown on each one.</p>
          </div>
          {pending.length > 0 && postsReady && (
            <button onClick={() => pending.filter((p) => p.brandScore >= 90).forEach((p) => setPostStatus(p.id, "approved"))} className="inline-flex items-center gap-1.5 rounded-lg bg-primary sm:ml-auto px-3 py-2 text-[13px] font-medium text-white"><CheckIcon className="size-4" /> Approve all scoring 90+</button>
          )}
        </div>
        {!postsReady ? (
          <div className="mt-10 rounded-xl border border-dashed p-8 text-center text-[13.5px] text-muted-foreground">
            Nothing to approve yet. Bea puts posts here once Inky has drafted them and Ollie has checked them.
            <div><button onClick={skipToRunning} className="mt-3 font-medium text-primary">Jump to a running campaign</button></div>
          </div>
        ) : (
          <>
            <div className="mt-5 flex gap-1 border-b">
              {FILTERS.map((x) => (
                <button key={x} onClick={() => setF(x)} className={cn("-mb-px border-b-2 px-3 py-2 text-[13.5px] font-medium capitalize", f === x ? "border-primary text-foreground" : "border-transparent text-muted-foreground")}>
                  {x} <span className="text-faint">{x === "pending" ? pending.length : posts.filter((p) => (x === "approved" ? ["approved", "scheduled", "published"].includes(p.status) : p.status === x)).length}</span>
                </button>
              ))}
            </div>
            <div className="mt-5 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              {list.map((p) => <ApprovalCard key={p.id} post={p} />)}
              {list.length === 0 && <p className="text-[13.5px] text-muted-foreground">Nothing here.</p>}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function ApprovalCard({ post }: { post: Post }) {
  const { setPostStatus, updatePost } = useStore()
  const [edit, setEdit] = React.useState(false)
  const [text, setText] = React.useState(post.text)
  return (
    <div className="flex flex-col rounded-xl border bg-card">
      <div className="flex items-center gap-2 border-b px-3 py-2 text-[12.5px]">
        <ChannelBadge c={post.channel} />
        <span className="text-muted-foreground">{post.when}</span>
        <span className="text-faint">· {post.persona}</span>
        <span className={cn("ml-auto inline-flex items-center gap-1 font-medium", post.brandScore >= 90 ? "text-success" : "text-warning")}><ShieldCheckIcon className="size-3.5" />{post.brandScore}</span>
      </div>
      <div className="p-3">
        {edit ? (
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={7} className="w-full resize-none rounded-lg border p-2 text-[13.5px] outline-none focus:border-border-strong" />
        ) : (
          <PostPreview post={post} bare />
        )}
      </div>
      <div className="mt-auto flex items-center gap-1.5 border-t px-3 py-2">
        <AgentAvatar id="inky" size={18} /><span className="text-[12px] text-faint">by Inky</span>
        <div className="ml-auto flex gap-1.5">
          {post.status === "pending" ? (
            edit ? (
              <button onClick={() => { updatePost(post.id, text); setEdit(false) }} className="rounded-md bg-primary px-2.5 py-1 text-[12.5px] font-medium text-white">Save</button>
            ) : (
              <>
                <button aria-label="Skip" onClick={() => setPostStatus(post.id, "skipped")} className="grid size-7 place-items-center rounded-md border text-muted-foreground hover:text-destructive"><XIcon className="size-3.5" /></button>
                <button aria-label="Edit" onClick={() => setEdit(true)} className="grid size-7 place-items-center rounded-md border text-muted-foreground hover:text-foreground"><PencilIcon className="size-3.5" /></button>
                <button onClick={() => setPostStatus(post.id, "approved")} className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-[12.5px] font-medium text-white"><CheckIcon className="size-3.5" />Approve</button>
              </>
            )
          ) : (
            <button onClick={() => setPostStatus(post.id, "pending")} className="text-[12.5px] text-muted-foreground hover:text-foreground">Undo · {post.status}</button>
          )}
        </div>
      </div>
    </div>
  )
}

export function ChannelBadge({ c }: { c: Post["channel"] }) {
  return <span className={cn("inline-flex items-center rounded px-1.5 py-px text-[11px] font-semibold text-white", c === "facebook" ? "bg-fb" : c === "linkedin" ? "bg-[#0a66c2]" : "bg-ig")}>{c === "facebook" ? "Facebook" : c === "linkedin" ? "LinkedIn" : "Instagram"}</span>
}

export function PostPreview({ post, bare }: { post: Post; bare?: boolean }) {
  const fb = post.channel === "facebook"
  const brand = useBrandIdentity()
  // Live: every post card is the Facebook feed render (the page posts only to Facebook).
  if (!IS_MOCK) {
    return <div className="rounded-xl bg-[#f0f2f5] py-3"><FacebookPreview post={{ pageName: brand.name, pageInitials: brand.initials, text: post.text, ...(post.imageUrl ? { imageUrl: post.imageUrl } : {}) }} /></div>
  }
  return (
    <div className={cn("overflow-hidden text-[13.5px]", !bare && "rounded-xl border bg-card p-3.5")}>
      <div className="flex items-center gap-2 pb-2">
        <span className="grid size-8 place-items-center rounded-full bg-foreground text-[10px] font-bold text-white">{brand.initials}</span>
        <div className="leading-tight"><div className="font-semibold">{fb ? brand.name : brand.handle}</div><div className="text-[11.5px] text-faint">{fb ? "Page post" : "Instagram"} · {post.when}</div></div>
        {!bare && <span className="ml-auto"><ChannelBadge c={post.channel} /></span>}
      </div>
      {fb && <p className="pb-2 whitespace-pre-wrap">{post.text}</p>}
      {post.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={post.imageUrl} alt={post.visual} loading="lazy" className="w-full rounded-lg border object-cover" />
      ) : (
      <div className="relative grid aspect-[4/3] place-items-center rounded-lg text-white" style={{ background: `linear-gradient(135deg, hsl(${post.hue} 55% 45%), hsl(${post.hue + 40} 60% 30%))` }}>
        <div className="px-6 text-center">
          <div className="font-serif text-lg leading-snug font-medium">{post.text.split("\n")[0].slice(0, 70)}</div>
          {brand.tagline && <div className="mt-1 text-[11px] opacity-80">{brand.tagline}</div>}
        </div>
        <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded bg-black/40 px-1.5 py-0.5 text-[10.5px]"><ImageIcon className="size-3" />{IS_MOCK ? `${post.visual} · mock image` : "No image yet"}</span>
      </div>
      )}
      {!fb && <p className="pt-2 whitespace-pre-wrap"><b>{brand.handle}</b> {post.text}</p>}
      <div className="flex gap-4 pt-2 text-[12px] text-faint">
        {fb ? (<><span className="inline-flex items-center gap-1"><ThumbsUpIcon className="size-3.5" />Like</span><span className="inline-flex items-center gap-1"><MessageCircleIcon className="size-3.5" />Comment</span><span className="inline-flex items-center gap-1"><Share2Icon className="size-3.5" />Share</span></>) : (<><HeartIcon className="size-4" /><MessageCircleIcon className="size-4" /><Share2Icon className="size-4" /></>)}
      </div>
    </div>
  )
}
