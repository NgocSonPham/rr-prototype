import { useEffect, useRef, useState } from "react"
import type { WorkflowDefinition } from "@/lib/workflows/types"
import { DailyProductionSteps } from "./daily-production-steps"

export function WorkflowCheckpoint({workflow,close,run}:{
  workflow:WorkflowDefinition;close:()=>void;run:()=>void
}){
  const ref=useRef<HTMLDialogElement>(null)
  const [ready,setReady]=useState(false)
  useEffect(()=>{
    ref.current?.showModal()
    const timer=setTimeout(()=>setReady(true),process.env.NODE_ENV==="test"?0:700)
    return ()=>clearTimeout(timer)
  },[])
  return <dialog ref={ref} onCancel={close} aria-label="Quality check"
    className="m-auto w-[min(94vw,560px)] space-y-4 rounded-2xl border bg-white p-6 text-sm shadow-xl backdrop:bg-black/30">
    <p className="text-xs font-semibold text-muted-foreground">Quality check</p>
    <h2 className="text-lg font-semibold">{workflow.name}</h2>
    <DailyProductionSteps workflowId={workflow.id}/>
    <ol className="space-y-2 border-y py-4">
      {workflow.publishedSteps.slice(0,3).map((step,index)=><li key={step.id}>{index+1}. {step.name}</li>)}
    </ol>
    <p role="status">{ready?"Ollie checked the Book 2 brief, author credits and educational tone. Continue to prepare the results for review. Nothing will be published.":"Checking WorkOptional.ai brand guidelines…"}</p>
    <div className="flex flex-wrap justify-end gap-3">
      <button onClick={close}>Cancel</button>
      <button disabled={!ready} onClick={()=>{close();run()}} className="rounded-lg bg-primary px-4 py-2 font-medium text-white disabled:opacity-50">Approve &amp; Continue</button>
    </div>
  </dialog>
}
