import { useEffect, useState } from "react"
import { approveShortlist, trends, type ContentItem } from "@/lib/content-os"
import { runDemo } from "@/lib/mock/demo-runner"
import { PlatformChip } from "../content-os/shared"
import { AgentArt } from "../agent-art"

const angles = [
  "Set one boundary before delegating a client decision.",
  "Check a primary source before sharing an AI claim.",
  "Turn recurring meetings into verified decision notes.",
  "Show how to challenge an AI prediction in 30 seconds.",
  "Build a ten-minute habit around Chapter 1.",
  "Compare the risk of a task with the time it saves.",
  "Protect one uninterrupted hour for deep work.",
  "Ask for a counterargument before committing to a launch.",
  "Measure corrections, customer trust and hours reclaimed.",
  "Pair a leadership reading circle with the charity launch.",
]
const signals = ["High saves","Most shared","Rising","Top comments","High opens"]
const all = trends.map((_,i)=>i)
const founders = [0, 5, 7, 8]
const prompt = "Or message Scout & Ikigai (approve specific items or request changes)…"

export function TrendShortlist({orgSlug,campaign,posts,onProduced,chat=false}:{
  orgSlug:string;campaign:{id:string;name:string;projectId:string};posts:ContentItem[]
  onProduced?:(posts:ContentItem[])=>void;chat?:boolean
}) {
  const key="wo.shortlist."+orgSlug+"."+campaign.id
  const [revision,save]=useState<{version:number;note:string;selected:number[]}>(()=>{
    try { return JSON.parse(localStorage.getItem(key) || "null") || {version:1,note:"",selected:all.slice(0,5)} }
    catch {return {version:1,note:"",selected:all.slice(0,5)}}
  })
  const [selected,choose]=useState(revision.selected)
  const [note,write]=useState("")
  const [progress,report]=useState("")
  const count=posts.filter(post=>post.topicId===campaign.id+"-0").length
  async function revise(text:string){
    if(!text.trim() || progress) return
    const numbers=Array.from(text.matchAll(/\b(10|[1-9])\b/g),m=>Number(m[0])-1)
    const next=/founder/i.test(text)?founders:numbers.length?[...new Set(numbers)]:selected
    await runDemo(["Scout is checking the signals…","Refining the angles with Ikigai…"],report)
    const update={version:revision.version+1,note:text,selected:next}
    save(update)
    try {localStorage.setItem(key,JSON.stringify(update))} catch { /* In-memory review */ }
    choose(next)
    write("")
    report("")
  }
  useEffect(()=>{
    if(!chat || count) return
    const listener=(event:Event)=>{
      if(progress)return
      event.preventDefault()
      void revise((event as CustomEvent<string>).detail)
    }
    window.addEventListener("wo:shortlist",listener)
    return ()=>window.removeEventListener("wo:shortlist",listener)
  })
  if(count) return <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">Approved {count} of 10 trends → sent to Inky</p>
  return <fieldset disabled={!!progress} className="min-w-0 space-y-3 rounded-2xl border bg-white p-4 text-sm" data-testid="trend-shortlist">
    <div className="flex items-center gap-2"><AgentArt id="scout" size={34}/><div>
      <h3 className="font-semibold">Daily Trend Shortlist · 10 AI &amp; Transformation Trends</h3>
      <p className="text-xs text-muted-foreground">Workflow: Daily 20-Trend Research · Step 2/5 · Prepared by Scout</p>
    </div></div>
    <p className="text-xs">Approving sends selected trends to Inky to draft multi-channel posts for {campaign.name}.</p>
    {revision.note && <div className="rounded-lg bg-emerald-50 p-3 text-xs"><strong>What changed · v{revision.version}</strong>
      <p>{revision.note} — Scout updated the recommended selection and opening angles.</p></div>}
    <div className="flex flex-wrap items-center gap-3 text-xs font-medium">
      <button onClick={()=>choose(all)}>Select all (10)</button><button onClick={()=>choose([])}>Clear</button>
      <span className="ml-auto text-muted-foreground">{selected.length} of 10 selected</span>
    </div>
    <div className="divide-y border-y">{trends.map(([platform,,title],i)=>
      <label key={title} className="flex cursor-pointer items-start gap-3 py-2.5 hover:bg-muted/40">
        <input type="checkbox" checked={selected.includes(i)} onChange={e=>choose(e.target.checked?[...selected,i]:selected.filter(n=>n!==i))} className="mt-1 size-4 shrink-0 accent-primary"/>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5"><strong className="mr-auto text-[13px]">{i+1}. {title}</strong>
            <span className="rounded-md bg-teal-50 px-2 text-[10px] font-medium text-teal-800">{signals[i%5]}</span><PlatformChip platform={platform}/></span>
          <span className="block text-xs leading-relaxed text-muted-foreground">{revision.note && selected.includes(i) && (/founder/i.test(revision.note)?"For founders · ":"Reader challenge · ")}{angles[i]} {selected.includes(i) && /charity/i.test(revision.note) && "Mention charity proceeds."}</span>
        </span>
      </label>)}</div>
    <button className="rounded-lg bg-primary px-4 py-2 font-semibold text-white disabled:opacity-60" disabled={!selected.length} onClick={async()=>{
      await runDemo(["Sending selected trends to Inky…","Inky is drafting your posts…","Ollie is checking the artwork…"],report)
      const result=approveShortlist(orgSlug,campaign,selected,revision.note)
      report("")
      onProduced?.(result)
    }}>{progress || (selected.length===10?"Approve All (10)":"Approve Selected ("+selected.length+")")}</button>
    <textarea className="block w-full rounded-lg border p-3 text-sm" placeholder={prompt} aria-label={prompt} value={note} onChange={e=>write(e.target.value)}/>
    <button className="rounded-lg border px-3 py-2 text-xs font-medium disabled:opacity-50" disabled={!note.trim()} onClick={()=>void revise(note)}>Send Feedback &amp; Revise</button>
  </fieldset>
}
