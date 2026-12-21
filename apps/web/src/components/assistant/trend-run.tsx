"use client"

import { TrendShortlist } from "../project-os/trend-shortlist"
import { Insights } from "../content-os/post-insights"
import { useEffect, useState } from "react"
import { Check, Clock3, ChevronRight, ArrowLeft } from "lucide-react"
import { useProjectCampaignsStore } from "@/lib/project-os/project-campaigns-store"
import { activateTrendCampaign, ENGINE, TREND_ID, TREND_THREAD, revisePost, savePostVersion, scheduleContentItem, scheduledSlot, useContentItems } from "@/lib/content-os"
import type { Company } from "@/lib/entry-path"
import { sourceThread } from "@/lib/mock/demo-assistant"
import { runDemo } from "@/lib/mock/demo-runner"
import { AgentArt } from "../agent-art"
import { FullPreview } from "../content-os/content-post-editor-view"
import { artifactHeaderClass } from "./artifacts6"
import { AssetImg, PlatformChip, BrandPostPreviewCard } from "../content-os/shared"


const steps = [
  ["scout","Scout","Trend Search","Scanned 20 AI and transformation trends on LinkedIn, X and AI News. Shortlisted ten angles for Book 2 readers."],
  ["ollie","Ollie","Brand Kit Guard","Checked the practical WorkOptional voice, credits for San Eng, Dr. Felix Arndt and Alvin Foo, and the charity message. No exaggerated claims."],
  ["inky","Inky","Content Drafter","Saved your selected posts in the Book 2 Content Library."],
  ["bea","Bea","Schedule Planner","Reserved morning and late afternoon slots across three days. Nothing publishes until you approve."],
] as const
const played = "rr:demo:trend-played"

export function TrendRun({org, onOpen}: {org: Company; onOpen: (id:string)=>void}) {
  const project = org.projects[0]
  const created = useProjectCampaignsStore(org.slug, project.id).campaigns.some(c=>c.sourceTurn===TREND_THREAD)
  const [replayProposal,setReplayProposal] = useState(()=>{
    try { return sessionStorage.getItem("rr:demo:proposal")==="1" } catch { return false }
  })
  const approved = created && !replayProposal
  const [revised, setRevised] = useState(false)
  const posts = useContentItems(org.slug, org.projects[0]?.id, org.projects[0]?.name)
    .filter(item=>item.id.startsWith("trend-book2-")).sort((a,b)=>a.id.localeCompare(b.id))
  const [stage, setStage] = useState(() => {
    try { return sessionStorage.getItem(played) ? 5 : 0 } catch { return 0 }
  })
  const [progress, report] = useState("")
  const [notice, setNotice] = useState("")
  useEffect(()=>{
    if (!approved) return
    if(stage === 5) {
      try { sessionStorage.setItem(played,"1") } catch { /* replay on reload */ }
      return
    }
    const timer = setTimeout(()=>setStage(stage+1),800)
    return ()=>clearTimeout(timer)
  },[stage,approved])
  const base = "/" + org.slug + "?section="
  const campaign = base+"campaigns#campaigns/"+TREND_ID
  const pending = posts.filter(p=>p.releaseStatus === "unscheduled")
  async function revise() {
    await runDemo(["Reading your shortlist…","Inky is tightening the openings…","Checking each draft against the Brand Kit…"],report)
    for (const post of pending) savePostVersion(post, revisePost(post, "Sharpen opening hook"))
    report("")
    setNotice("Ikigai saved new versions with stronger opening questions. Review the changes below.")
  }
  if (!approved) return <section data-testid="trend-run" className="mt-4 space-y-4 rounded-2xl border bg-card p-5 text-sm leading-relaxed shadow-sm">
    <h3 className="font-semibold">Strategy &amp; Campaign Proposal · <span className="text-amber-700">Needs Approval</span></h3>
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
      <dt className="text-muted-foreground">Objective</dt><dd>100 confirmed opt-ins in 14 days at workoptional.ai/book</dd>
      <dt className="text-muted-foreground">Audience</dt><dd>Founders, executives and mid-career professionals adapting to AI</dd>
      <dt className="text-muted-foreground">Channels</dt><dd>LinkedIn and Facebook, supported by email and the book page</dd>
      <dt className="text-muted-foreground">Daily 07:00</dt><dd>Scout researches 20 trends. Choose from ten angles before Inky drafts your posts.</dd>
      <dt className="text-muted-foreground">Day 3</dt><dd>Review confirmed signups before scaling. {revised && "If fewer than 22 readers opt in, test a shorter invitation with a chapter preview."}</dd>
    </dl>
    <div className="flex flex-wrap gap-2">
      <button className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white" disabled={!!progress} onClick={()=>{
        setStage(0)
        try { sessionStorage.removeItem("rr:demo:proposal") } catch { /* local state remains authoritative */ }
        setReplayProposal(false)
        activateTrendCampaign(org.slug,project.id,project.name,revised)
      }}>Approve Strategy &amp; Create Campaign</button>
      {!revised && <button className="rounded-lg border px-4 py-2 text-xs font-medium" disabled={!!progress} onClick={async()=>{
        await runDemo(["Reviewing the signup goal…","Refining the Day 3 checkpoint…"],report)
        setRevised(true)
        report("")
      }}>Request strategy changes</button>}
    </div>
    {progress && <p role="status" className="text-primary">{progress}</p>}
  </section>
  return <section className="mt-3 min-w-0 space-y-4 text-sm leading-relaxed [overflow-wrap:anywhere]" data-testid="trend-run">
    <div className="rounded-2xl border bg-card p-4 shadow-xs">
      <div className="flex items-center justify-between gap-2 text-xs font-semibold">
        <span className="flex items-center gap-1.5 text-teal-700"><Clock3 size={14}/> {stage < 2 ? "Campaign setup" : "Workflow activated"}</span>
        <button className="text-primary hover:underline" onClick={()=>setStage(stage===5?0:5)}>{stage===5?"Replay demo run":"Skip"}</button>
      </div>
      <h3 className="mt-2 font-semibold">Daily 20-Trend Research &amp; Content Engine</h3>
      <div className="text-xs text-muted-foreground">Scheduled daily 07:00</div>
      <a className="mt-2 block text-xs font-medium text-primary hover:underline" href={campaign}>{ENGINE} ↗</a>
      <div className="mt-4 space-y-2 border-t pt-3" aria-live="polite">
        {steps.slice(0,posts.length ? 4 : Math.min(1,Math.max(0,stage-1))).map(([id,name,tool,detail],index)=><details key={id} open={stage===index+2} className="rounded-xl bg-muted/50 p-2.5">
          <summary className="flex cursor-pointer items-center gap-2 text-xs"><AgentArt id={id} size={26}/><strong>{name}</strong> · {tool}<Check size={15} className="ml-auto text-teal-700"/></summary>
          <p className="mt-1 pl-9 text-xs text-muted-foreground">{detail}</p>
        </details>)}
        {stage<5 && <p role="status" className="animate-pulse text-xs font-medium text-primary">{["Creating Campaign…","Activating Daily 20-Trend workflow…","Scout scanning 20 trends…","Comparing audience signals…","Preparing ten angles for review…"][stage]}</p>}
      </div>
    </div>
    {stage===5 && <TrendShortlist chat orgSlug={org.slug} campaign={{id:TREND_ID,name:ENGINE,projectId:project.id}} posts={posts} onProduced={items=>onOpen(items[0].id)}/>}
    {stage===5 && posts.length>0 && <div className="rounded-2xl border bg-card p-4 shadow-xs">
      <h3 className="font-semibold">{posts.length} selected posts · {pending.length ? "Ready for review" : "Scheduled"}</h3>
      <p role="status" className="text-xs text-primary">{progress || notice}</p>
      <div className="my-3 divide-y">{posts.map((p,i)=>
        <button key={p.id} data-testid={"artifact-"+p.id} onClick={()=>onOpen(p.id)} className="group flex w-full items-center gap-2 rounded-lg p-2 text-left text-xs transition-colors hover:bg-rose-50">
          {p.mediaUrl && <AssetImg src={p.mediaUrl} alt="" className="size-12 shrink-0 rounded-lg object-cover"/>}
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2"><PlatformChip platform={p.platform}/><strong>{p.title}</strong></span>
            <span className="mt-1 line-clamp-2 text-muted-foreground">{p.copy}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1 font-medium text-muted-foreground group-hover:text-primary">
            <span className="group-hover:hidden">{p.scheduledTime || scheduledSlot(i).time}</span>
            <span className="hidden group-hover:inline">Open artifact</span><ChevronRight size={15}/>
          </span>
        </button>)}</div>
      {pending.length>0 && <div className="flex flex-wrap gap-2">
        <button disabled={!!progress} className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white" onClick={()=>{
          posts.forEach((post,i)=>{if(pending.includes(post)){const slot=scheduledSlot(i); scheduleContentItem(org.slug,post.id,slot.date,slot.time)}})
          setNotice("Approved and scheduled. Bea added the posts to your calendar.")
        }}>Approve &amp; Schedule</button>
        <button disabled={!!progress} className="rounded-lg border px-4 py-2 text-xs font-medium" onClick={()=>void revise()}>Request changes</button>
      </div>}
      <nav className="mt-4 flex flex-wrap gap-3 text-xs font-medium text-primary"><a href={campaign}>Open Campaign</a><a href={base+"content-library"}>Open Content Library</a><a href={base+"schedule"}>Open Schedule</a></nav>
    </div>}
  </section>
}

export function ThreadPosts({org,thread,onOpen,turnId}:{turnId?:string;org:Company;thread:string;onOpen:(id:string)=>void}) {
  const posts = useContentItems(org.slug,org.projects[0]?.id,org.projects[0]?.name).filter(post=>sourceThread(post)===thread && post.turnId===turnId)
  return <div className="mt-3 divide-y overflow-hidden rounded-xl border">
    {posts.map(post=><button key={post.id} data-testid="thread-post" onClick={()=>onOpen(post.id)}
      className="flex w-full items-center gap-3 p-3 text-left hover:bg-muted/60">
      {post.mediaUrl && <AssetImg src={post.mediaUrl} alt="" className="size-14 shrink-0 rounded-lg object-cover"/>}
      <span className="min-w-0 flex-1"><PlatformChip platform={post.platform}/><strong className="block truncate text-sm">{post.title}</strong>
        <span className="block truncate text-xs text-muted-foreground">{post.copy}</span></span>
      <ChevronRight className="size-4 shrink-0" />
    </button>)}
  </div>
}

export function TrendArtifact({orgSlug,id,onFiles,onSelect,targetDate}: {targetDate?:string|null;orgSlug:string;id:string;onFiles?:()=>void;onSelect:(id:string)=>void}) {
  const items=useContentItems(orgSlug)
  const post=items.find(item=>item.id===id)
  if (!post) return null
  const siblings=post.batchId?items.filter(p=>p.batchId===post.batchId).reverse():[]
  const path = "/" + orgSlug + "?section=content-library&post=" + encodeURIComponent(post.id)
  const slot = scheduledSlot(Number(id.split("-").at(-1)) || 0)
  return <section key={id} aria-label="Post artifact" data-view="focused" data-testid="trend-artifact" className="trend-artifact flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-white">
    <header className={artifactHeaderClass}>
      {onFiles && <button aria-label="All files" title="All files" className="rounded-md p-1.5 hover:bg-muted" onClick={onFiles}><ArrowLeft size={14}/></button>}
      <PlatformChip platform={post.platform} className="shrink-0"/>
      <h3 title={post.title} className="min-w-0 flex-1 truncate text-[13px] font-semibold">{post.title}</h3>
      <span className="shrink-0 rounded-full border px-2 py-0.5 text-[10.5px] font-medium capitalize text-muted-foreground">{post.releaseStatus==="unscheduled"?post.approvalStatus==="waiting_go"?"Needs approval":post.approvalStatus:post.releaseStatus}</span>
      <FullPreview item={post}/>
    </header>
    {siblings.length>1 && <div aria-label="Generated platforms" className="flex shrink-0 flex-wrap gap-1 border-b p-2">{siblings.map(sibling=>
      <button key={sibling.id} aria-pressed={post.id===sibling.id} className="rounded-md border border-transparent p-0.5 aria-pressed:border-zinc-700" onClick={()=>onSelect(sibling.id)}><PlatformChip platform={sibling.platform}/></button>)}</div>}
    <div className="min-h-0 flex-1 space-y-2 overflow-y-auto bg-muted/40 p-3">
      <Insights item={post}/>
      <BrandPostPreviewCard title="" platform={post.platform} mediaUrl={post.mediaUrl} mediaUrls={post.mediaUrls} copy={post.copy} className="bg-white shadow-xs [overflow-wrap:anywhere]"/>
    </div>
    <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t bg-white p-3 text-xs font-medium">
      {post.releaseStatus==="unscheduled" ?
        <button className="rounded-lg bg-primary px-3 py-2 font-semibold text-white" onClick={()=>scheduleContentItem(orgSlug,id,targetDate || slot.date,slot.time)}>Approve &amp; Schedule</button>
        : <span role="status">{post.scheduledDate} · {post.scheduledTime}</span>}
      <a href={path+"&edit=1"} className="rounded-lg border px-3 py-2 hover:bg-muted">Edit with Ikigai</a>
      <a href={path} className="px-1 py-2 text-primary hover:underline">Open in Content Library</a>
    </footer>
  </section>
}
