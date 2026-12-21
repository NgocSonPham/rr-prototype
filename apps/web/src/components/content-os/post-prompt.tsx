"use client"

import { ChevronDown } from "lucide-react"
import { AssetImg } from "./shared"
import { useState } from "react"
import { runDemo } from "@/lib/mock/demo-runner"
import { produce, type Brief } from "@/lib/content-os/produce"
import type { ContentPlatform } from "@/lib/content-os"
import { PLATFORM_META } from "../schedule/platform-badge"
import { PostMediaPicker } from "./post-media-picker"

const platforms:ContentPlatform[]=["linkedin","facebook","instagram","x","email"]
export function inferPostIntent(text:string,platform?:ContentPlatform|null) {
  const requested=platforms.filter(channel=>new RegExp("\\b"+channel+"\\b","i").test(text) ||
    (channel==="email" && /newsletter/i.test(text)) || (channel==="x" && /twitter/i.test(text)))
  const targets:ContentPlatform[]=requested.length?requested:platform?[platform]:["linkedin","facebook"]
  return {targets,remix:/remix|generate|fresh|new (?:art|image|visual|banner)/i.test(text)}
}

export function UserPrompt({prompt}:{prompt:string}) {
  return <div className="rr-chat-turn rr6-user-turn"><article className="rr6-msg-mine msg mine"><div className="rr6-bubble bubble">{prompt}</div></article></div>
}

export type PostActivity = { steps: string[]; seconds: number }

export function AgentSteps({ steps, seconds, progress }: {
  steps: string[]
  seconds?: number
  progress?: string
}) {
  const [expanded, toggle] = useState(!!progress)
  const current = progress ? steps.indexOf(progress) : steps.length
  return (
    <div className="my-1 text-left text-xs text-muted-foreground">
      <button type="button" aria-expanded={expanded} onClick={() => toggle(!expanded)}
        className="flex items-center gap-1 rounded py-1 outline-none! hover:text-foreground focus-visible:ring-2! focus-visible:ring-zinc-300!">
        {progress ? "Thinking…" : "Thought for " + seconds + "s · " + steps.length + " steps"}
        <ChevronDown size={13} className={"transition-transform " + (expanded ? "rotate-180" : "")} />
      </button>
      <div aria-hidden={!expanded} className={"grid transition-[grid-template-rows] motion-reduce:transition-none " + (expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
        <div className="min-h-0 overflow-hidden">
          <div className="my-2 space-y-1 border-l-2 border-zinc-200 pl-3">
            {steps.map((label,i) => <p key={label} className={i===current ? "text-foreground" : ""}>
              <span aria-hidden="true">{i<current ? "✓" : i===current ? "●" : "○"}</span> {label}
            </p>)}
          </div>
        </div>
      </div>
    </div>
  )
}

export function usePostPrompt(creating=false, media?:string|null, platform?:ContentPlatform|null, upload?:(files:File[])=>void) {
  const [assets,setAssets]=useState<string[]>(media?[media]:[])
  const [progress,setProgress]=useState("")
  const [steps,setSteps]=useState<string[]>([])
  const active=creating || !!assets.length
  async function generate(scope:Omit<Brief,"platforms"|"remix"|"assets">, signal?:AbortSignal){
    const {targets,remix}=inferPostIntent(scope.prompt,platform)
    const labels=["Checking Brand Kit…",remix?"Remixing a new visual with Ollie…":assets.length?"Using exact Brand Assets…":"Selecting Brand Assets with Ollie…","Drafting "+targets.map(t=>PLATFORM_META[t].label).join(" + ")+" posts with Inky…"]
    const started = Date.now()
    setSteps(labels)
    try {
      await runDemo(labels,setProgress,signal)
      const posts=produce({...scope,platforms:targets,assets,remix})
      setAssets([])
      return { posts, activity: { steps: labels, seconds: Math.max(1, Math.round((Date.now()-started)/1000)) } }
    } finally {
      setProgress("")
    }
  }
  const picker=<PostMediaPicker prompt urls={assets} disabled={!!progress} onChange={setAssets} upload={upload}/>
  const tray=assets.length>0 && <fieldset disabled={!!progress} className="min-w-0 space-y-2 px-2 pb-2 pt-1">
    {!!assets.length && <div className="flex flex-wrap gap-2">{assets.map((url,i)=>
      <button key={url} type="button" className="relative" aria-label={"Remove attachment "+(i+1)} onClick={()=>setAssets(assets.filter(x=>x!==url))}>
        <AssetImg src={url} alt="" className="size-12 rounded-lg object-cover"/><span className="absolute -right-1 -top-1 size-4 rounded-full bg-zinc-900 text-xs text-white">×</span>
      </button>)}</div>}
  </fieldset>
  const thinking = progress && <AgentSteps steps={steps} progress={progress} />
  return {assets,clear:()=>setAssets([]),active,picker,tray,thinking,generate,progress}
}
