"use client"

import { Insights } from "./post-insights"
import { useState, useRef, useEffect } from "react"
import { ArrowLeft, Maximize2, X, Undo2 } from "lucide-react"
import { PostMediaPicker } from "./post-media-picker"
import { suggestedImages } from "@/lib/content-os/draft"
import { groupFor, historyFor, postMedia, type PostVersion, revisePost, savePostVersion, scheduleContentItem, scheduledSlot, type ContentItem, type ContentPlatform } from "@/lib/content-os"
import { runDemo } from "@/lib/mock/demo-runner"
import { Portrait } from "../assistant/portrait"
import { FIXED_AGENT_TEAM } from "../shell/agent-team"
import { UserPrompt, usePostPrompt, inferPostIntent } from "./post-prompt"
import { ChatComposer } from "../chat"
import "../assistant/conversation.css"
import { ALL_SCHEDULE_PLATFORMS, PLATFORM_META, PlatformIcon } from "../schedule/platform-badge"
import { ResizableSplitPane } from "../shell/resizable-split-pane"
import { RichSelect } from "../ui/rich-select"
import { FloatingStatusToast } from "../ui/floating-status-toast"
import { PreviewFrame, PreviewSwitcher, type PreviewDevice } from "./preview-viewport"
import { BrandPostPreviewCard } from "./shared"

const prompts = ["Sharpen opening hook", "Make it shorter", "Add charity CTA", "More founder voice (San)", "Adapt for Facebook", "Check Brand Kit"]
const secondary = "rounded-lg border bg-white px-3 py-2 text-xs font-medium hover:bg-rose-50 disabled:opacity-50"
const primary = "rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-primary/90 disabled:opacity-50"
export const channels = ALL_SCHEDULE_PLATFORMS.map(value => ({value, label: PLATFORM_META[value].label, icon: <PlatformIcon platform={value} size={14}/> }))

export function FullPreview({item,onEdit,label}: {item: ContentItem; label?:string; onEdit?:()=>void}) {
  const [device,setDevice] = useState<PreviewDevice>("Desktop")
  const dialog = useRef<HTMLDialogElement>(null)
  return <>
    <button aria-label={label??"Full preview"} title="Full preview" className={secondary} onClick={()=>{setDevice("Desktop");dialog.current?.showModal()}}>{label??<Maximize2 size={15}/>}</button>
    <dialog ref={dialog} aria-label="Full post preview" className="m-auto max-h-[92dvh] w-[min(96vw,900px)] overflow-y-auto rounded-2xl bg-white shadow-xl backdrop:bg-black/50">
      <header className="sticky top-0 z-10 flex items-center gap-2 border-b bg-white px-3 py-3 sm:px-5">
        <strong className="min-w-0 flex-1 truncate text-sm">{item.title}</strong>
        <PreviewSwitcher device={device} onChange={setDevice}/>
        {onEdit && <button onClick={()=>{dialog.current?.close();onEdit()}} className="shrink-0 rounded-lg border px-2 py-2 text-xs font-medium hover:bg-muted" aria-label="Edit with Ikigai">Edit<span className="hidden sm:inline"> with Ikigai</span></button>}
        <button aria-label="Close full preview" onClick={()=>dialog.current?.close()} className="rounded-lg p-2 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-zinc-300"><X size={16}/></button>
      </header>
      <PreviewFrame device={device}>
        <Insights item={item}/>
        <BrandPostPreviewCard title="" platform={item.platform} copy={item.copy} mediaUrl={item.mediaUrl} mediaUrls={item.mediaUrls} className="border-0 bg-white shadow-none [overflow-wrap:anywhere] [&_img]:max-h-none"/>
      </PreviewFrame>
    </dialog>
  </>
}

export function ContentPostEditorView({item, onBack, backLabel}: {item: ContentItem; onBack: () => void; backLabel?: string}) {
  const [prompt, setPrompt] = useState("")
  const [progress, report] = useState("")
  const [past, setPast] = useState<number>()
  const [manual, setManual] = useState<string>()
  const [device, setDevice] = useState<PreviewDevice>("Desktop")
  const [toast, notify] = useState<string | null>(null)
  const versions = historyFor(item)
  const n = versions.length
  const selected = past ?? n
  const preview = versions[selected - 1] ?? item
  const [pendingMedia,setMedia]=useState<string[]>()
  const savedImages = preview.mediaUrls ?? postMedia(item)
  const images=pendingMedia ?? savedImages
  const mediaDirty=images.length!==savedImages.length || images.some((src,i)=>src!==savedImages[i])
  const dirty=mediaDirty || (manual!==undefined && manual!==preview.copy)
  function discard() {
    setManual(undefined)
    setMedia(undefined)
  }
  const previewCopy = manual ?? (preview.copy || "Share a brief with Ikigai or choose a starter to draft your WorkOptional.ai post.")
  const busy = Boolean(progress)
  const slot = scheduledSlot()
  const [request,setRequest] = useState("")
  const messages = useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const el = messages.current
    el?.scrollTo?.({top:el.scrollHeight,behavior:window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"})
  },[n, request, progress])

  const attachments=usePostPrompt()
  function commit(version:PostVersion) {
    savePostVersion(item,version)
  }
  function revert(number: number) {
    const {copy,platform,mediaUrls}=versions[number-1]
    commit({copy,platform,mediaUrls,label:"Restored v"+number})
    setPast(undefined)
    setManual(undefined)
    notify("Restored v" + number + " as v" + (n + 1))
  }
  async function rewrite(input: string) {
    if (!input.trim() || busy) return
    setPrompt("")
    setRequest(input)
    const prompt=input.trim()
    await runDemo(["Reading Brand Kit & v"+n+"…", "Rewriting copy…", "Saving v"+(n+1)+"…"], report)
    if(attachments.active){
      const mediaUrls=inferPostIntent(prompt).remix?suggestedImages(item,"Swap image"):attachments.assets
      commit({...revisePost(item,prompt),mediaUrls,label:"Updated copy and artwork"})
      attachments.clear()
    } else if (/\b(add|swap|replace|change)\b.*\b(images?|photos?|pictures?)\b/i.test(prompt)) {
      const mediaUrls=suggestedImages(item,prompt)
      commit({copy:item.copy,platform:item.platform,mediaUrls,prompt,label:"Updated the Brand Assets selection"})
    } else commit(revisePost(item,prompt))
    report("")
    setRequest("")
  }
  function save(copy: string, platform: ContentPlatform, label: string) {
    commit({copy, platform, label,mediaUrls:images})
    discard()
    notify("Saved v"+(n+1))
  }

  return <section data-testid="post-editor" className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-muted/40">
    <header className="flex shrink-0 flex-wrap items-center gap-3 border-b bg-card px-4 py-3 sm:px-6">
      <button className="flex min-w-0 items-center gap-2 text-sm hover:text-primary sm:max-w-[35%]" onClick={onBack}><ArrowLeft size={16} className="shrink-0"/><span className="truncate">{backLabel ?? groupFor(item).groupTitle}</span></button>
      <h1 className="min-w-0 flex-1 basis-36 truncate text-sm font-semibold">/ {item.title}</h1>
      <span className="rounded-md bg-muted px-2 py-1 text-xs capitalize">v{n} · {item.releaseStatus !== "unscheduled" ? item.releaseStatus : item.approvalStatus === "waiting_go" ? "Needs approval" : item.approvalStatus.replace("_"," ")}</span>
      <button className={primary} disabled={busy || !!past || dirty || item.releaseStatus !== "unscheduled"} onClick={() => {
        scheduleContentItem(item.orgSlug, item.id, slot.date, slot.time)
        if(item.orgSlug!=="workoptional-ai" || item.approvalStatus==="approved")notify("Scheduled for " + slot.date + " at " + slot.time)
      }}>{item.releaseStatus === "scheduled" ? "Scheduled" : item.releaseStatus === "published" ? "Published" : "Approve & Schedule"}</button>
    </header>
    <ResizableSplitPane storageKey="post-editor" defaultLeftPercent={56} minLeftPx={340} minRightPx={320} disableInnerScroll className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4 lg:overflow-hidden"
      left={<div className="mx-auto w-full max-w-2xl space-y-3 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:pr-3 lg:pb-4">
        <div className="sticky top-0 z-20 flex flex-wrap items-center gap-2 rounded-xl border border-border/70 bg-background/95 p-2 shadow-xs backdrop-blur-sm">
          <RichSelect ariaLabel="Post channel" className="w-36" value={preview.platform} options={channels} disabled={busy || !!past || dirty} onChange={value => {
            if (item.platform !== value) save(item.copy, value, "Changed channel to " + PLATFORM_META[value].label)
          }}/>
          {n>0 && <RichSelect ariaLabel="Version history" className="min-w-0 flex-1 basis-40" disabled={busy || dirty} value={String(selected)}
            options={versions.map((v,i) => ({value:String(i+1), label:"v"+(i+1)+(i+1===n?" (Current)":"")+" · "+v.label})).reverse()}
            onChange={v => setPast(Number(v) === n ? undefined : Number(v))}/>}
          <PreviewSwitcher device={device} onChange={setDevice}/>
          <FullPreview item={{...item,platform:preview.platform,copy:previewCopy,mediaUrls:images}}/>
          {dirty && <div className="ml-auto flex items-center gap-2">
            <button className={secondary} onClick={discard}>Discard</button>
            <button className={primary} disabled={!previewCopy.trim()} onClick={()=>save(previewCopy.trim(),item.platform,mediaDirty?"Updated media":"Edited by you")}>Save v{n+1}</button>
          </div>}
        </div>
        <Insights item={item}/>
        <PreviewFrame device={device}>
          <BrandPostPreviewCard testId="editor-preview" className="border-0 bg-white shadow-none [overflow-wrap:anywhere]" title="" copy={previewCopy} platform={preview.platform} mediaUrl={images[0]??null} mediaUrls={images}
            edit={busy || past ? undefined : {
              onCopy:setManual,
              onRemove:index=>setMedia(images.filter((_,i)=>i!==index)),
              addImage:<PostMediaPicker urls={images} disabled={busy} onChange={setMedia}/>,
            }}/>
        </PreviewFrame>
        {past ? <div className="flex flex-wrap items-center justify-between gap-2 text-xs"><span>Previewing v{past} · {preview.copy.length - item.copy.length} characters vs v{n}</span><button className={primary} onClick={() => revert(past)}>Revert to v{past}</button></div>
        : null}
      </div>}
      right={<div className="flex h-[min(75dvh,680px)] min-h-0 flex-col gap-3 overflow-hidden lg:h-full rounded-2xl border bg-card p-4 shadow-sm sm:px-5 sm:pt-5">
        <div className="flex shrink-0 items-center gap-3"><span className="size-10 shrink-0 [&>svg]:size-full"><Portrait/></span><div className="min-w-0">
          <h2 className="font-semibold">Edit with Ikigai</h2><p className="truncate text-xs text-muted-foreground">{n?"Editing v"+n:"New post"} · {PLATFORM_META[item.platform].label} · {groupFor(item).groupTitle}</p>
        </div></div>
        <div ref={messages} data-testid="editor-messages" className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain py-2 pr-1 text-sm [overflow-wrap:anywhere]">
          {versions.map((v,i) => (v.prompt || v.label==="Updated media" || v.label==="Edited by you") && <div key={i} className="space-y-2">
            {v.prompt && <UserPrompt prompt={v.prompt}/>}
            <article className="rr-chat-turn rr6-msg-assistant msg"><strong className="rr6-by by">Ikigai · v{i+1}</strong><p>{v.label}.</p></article>
            {i>0 && i===n-1 && <button className="flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium text-primary" disabled={busy || dirty} onClick={() => revert(i)}><Undo2 size={14}/>Revert to v{i}</button>}
          </div>)}
          {request && <UserPrompt prompt={request}/>}
          {busy && <p role="status" className="animate-pulse font-medium text-primary">{progress}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap gap-1.5">{prompts.map(p => <button className="rounded-full border px-2.5 py-1.5 text-xs hover:bg-muted disabled:opacity-50" key={p} disabled={busy || !!past || dirty} onClick={() => void rewrite(p)}>{p}</button>)}</div>
        <div className="shrink-0">
          <ChatComposer agents={FIXED_AGENT_TEAM} leftTools={attachments.picker} attachmentsTray={attachments.tray} value={prompt} onChange={setPrompt} onSubmit={()=>void rewrite(prompt)} actionMode="send" busy={busy}
            placeholder={past ? "Return to the current version to edit" : "Tell Ikigai how to edit this post…"}
            disabled={busy || !!past || dirty}/>
        </div>
      </div>}/>
    <FloatingStatusToast message={toast} onDismiss={()=>notify(null)}/>
  </section>
}
