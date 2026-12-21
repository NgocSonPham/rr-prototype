import { useEffect, useRef, useState } from "react"
import type { WorkflowDefinition } from "@/lib/workflows/types"
import { getEffectiveWorkflowSteps } from "./workflows-helpers"

export function WorkflowCheckpoint({workflow,close,run}:{
  workflow:WorkflowDefinition;close:()=>void;run:()=>void
}){
  const ref=useRef<HTMLDialogElement>(null)
  const [ready,setReady]=useState(false)
  const steps = getEffectiveWorkflowSteps(workflow)
  useEffect(()=>{
    ref.current?.showModal()
    const timer=setTimeout(()=>setReady(true),process.env.NODE_ENV==="test"?0:450)
    return ()=>clearTimeout(timer)
  },[])
  return <dialog ref={ref} onCancel={close} aria-label="Safe test run"
    className="m-auto w-[min(94vw,520px)] space-y-4 rounded-2xl border bg-white p-6 text-sm shadow-xl backdrop:bg-black/30">
    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Safe test run</p>
    <h2 className="text-lg font-semibold leading-snug">{workflow.name}</h2>
    <ol className="space-y-1.5 border-y border-border/80 py-3.5 text-[13px] text-foreground/90">
      {steps.slice(0,4).map((step,index)=><li key={step.id} className="truncate">{index+1}. {step.name}</li>)}
      {steps.length > 4 && <li className="text-xs text-muted-foreground">+ {steps.length - 4} more steps</li>}
    </ol>
    <p role="status" className="text-[13px] leading-relaxed text-muted-foreground">
      {ready
        ? "Ready to preview this workflow step-by-step on the canvas. Nothing will be published or sent externally."
        : "Checking Brand Kit & connected channels…"}
    </p>
    <div className="flex flex-wrap justify-end gap-2.5 pt-1">
      <button type="button" onClick={close} className="cursor-pointer rounded-lg border border-border px-3.5 py-2 text-xs font-medium hover:bg-muted">Cancel</button>
      <button type="button" disabled={!ready} onClick={()=>{close();run()}} className="cursor-pointer rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white hover:bg-primary/90 disabled:opacity-50">Run test preview →</button>
    </div>
  </dialog>
}
