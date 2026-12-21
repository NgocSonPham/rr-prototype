import { useState, useEffect, useImperativeHandle, type Ref } from "react"
import { applyScoutPlan, refineScoutPlan, suggestedPlan, useScoutPlan, type ScoutPlan } from "@/lib/mock/scout-workflow"
import { getWorkflowsState, updateTriggerBinding, updateWorkflowStep } from "@/lib/workflows/index"
import { UserPrompt } from "../content-os/post-prompt"
import { Portrait } from "../assistant/portrait"

const campaignPrompt="Update our idea-research workflow for this campaign — focus Scout on LinkedIn leadership threads, Harvard Business Review, and Substack AI-work newsletters, and prioritize keywords: AI workflow, human judgment, reclaim time, and founder productivity."
const studioPrompt="Update this workflow — focus Scout on LinkedIn leadership threads, Harvard Business Review, and Substack AI-work newsletters, prioritize keywords: AI workflow, human judgment, reclaim time, and shift the daily schedule to 08:00."
const studioSuggestedPlan: ScoutPlan = {
  ...suggestedPlan,
  time: "08:00",
}
const steps=[
  "Inspecting workflow steps & trigger schedule with Scout…",
  "Filtering generic AI hype from our sources…",
  "Drafting the update with human review and Ollie’s brand checks intact…",
]
export function WorkflowUpdate({campaign,orgSlug,workflowId,workflowTitle,focus,ref}:{
  campaign:string
  orgSlug?:string
  workflowId?:string | null
  workflowTitle?:string | null
  focus:()=>void
  ref:Ref<(text:string)=>void>
}) {
  const isWorkflowStudio = Boolean(workflowId)
  const defaultPlan = isWorkflowStudio ? studioSuggestedPlan : suggestedPlan
  const current=useScoutPlan(campaign)
  const [plan,setPlan]=useState(current ?? defaultPlan)
  const [step,setStep]=useState(current?steps.length:0)
  const [notice,notify]=useState(false)
  const applied=current===plan
  useImperativeHandle(ref,()=>text=>{
    setPlan(prev=>refineScoutPlan(prev,text))
    setStep(0)
    notify(false)
  },[])
  useEffect(()=>{
    if(step>=steps.length)return
    const timer=setTimeout(()=>setStep(step+1),460)
    return ()=>clearTimeout(timer)
  },[step])
  useEffect(()=>{
    if(!notice)return
    const timer=setTimeout(()=>notify(false),5000)
    return ()=>clearTimeout(timer)
  },[notice])

  const handleApply = () => {
    applyScoutPlan(campaign, plan)
    if (workflowId && orgSlug) {
      const state = getWorkflowsState(orgSlug)
      const wf = state.workflows.find((w) => w.id === workflowId)
      if (wf) {
        const trigger = wf.triggers[0]
        if (trigger && trigger.kind === "schedule") {
          const [hh = "08", mm = "00"] = plan.time.split(":")
          updateTriggerBinding(orgSlug, wf.id, trigger.id, {
            cronExpr: `${Number(mm)} ${Number(hh)} * * *`,
            label: trigger.label.replace(/\d{2}:\d{2}/, plan.time),
          })
        }
        const effectiveSteps = wf.draftSteps ?? wf.publishedSteps
        const firstAgent = effectiveSteps.find((s) => s.kind === "agent")
        if (firstAgent) {
          const updatedPrompt = `Focus research on ${plan.sources}. Prioritize keywords: ${plan.keywords}. Reject generic AI hype and keep WorkOptional Brand Kit rules intact.${plan.instruction ? ` Note: ${plan.instruction}` : ""}`
          updateWorkflowStep(orgSlug, wf.id, firstAgent.id, { promptTemplate: updatedPrompt })
        }
      }
    }
    notify(true)
  }

  return <div className="space-y-3 text-xs leading-relaxed [overflow-wrap:anywhere]">
    <UserPrompt prompt={plan.instruction || (isWorkflowStudio ? studioPrompt : campaignPrompt)}/>
    <div className="flex items-center gap-2 font-medium"><span className="size-6 shrink-0 [&>svg]:size-full"><Portrait/></span>Ikigai</div>
    {step<steps.length?<p role="status" className="motion-safe:animate-pulse">{steps[step]}</p>:
    <article data-testid="workflow-chat-update-card" className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <strong>Workflow Update · v{plan.version-1} → v{plan.version}</strong>
        <span className={"rounded-full px-2 py-0.5 text-[11px] font-medium "+(applied?"bg-emerald-50 text-emerald-800":"bg-amber-50 text-amber-800")}>
          {applied?"Applied · v"+plan.version+" ✓":"Ready to apply"}
        </span>
      </header>
      <p className="border-b pb-2 font-medium">
        {workflowTitle ? `${workflowTitle} · Step 1` : "Daily 20-Trend Research · Step 1 (Scout)"}
      </p>
      <dl className="space-y-2.5">
        <div><dt className="font-semibold">Sources</dt>
          {plan.version===3 && <dd className="text-zinc-500 line-through">General AI feeds</dd>}
          <dd className="text-emerald-800">+ {plan.sources}</dd></div>
        <div><dt className="font-semibold">Keywords</dt><dd>{plan.keywords}</dd></div>
        <div><dt className="font-semibold">Schedule · Daily at {plan.time} ICT</dt>{plan.instruction && <dd>{plan.instruction}</dd>}</div>
        <div><dt className="font-semibold">Safeguards kept</dt><dd>Human Review Gate · Ollie Brand Guard</dd></div>
      </dl>
      <footer className="flex items-center gap-2 whitespace-nowrap border-t pt-3 font-semibold">
        {!applied && (
          <button
            type="button"
            data-testid="workflow-chat-apply-btn"
            className="cursor-pointer rounded-lg bg-primary px-3 py-2 text-white hover:bg-primary/90"
            onClick={handleApply}
          >
            Approve &amp; Apply
          </button>
        )}
        <button type="button" className="cursor-pointer rounded-lg border px-3 py-2 hover:bg-zinc-50" onClick={focus}>Refine</button>
      </footer>
    </article>}
    {notice && <div className="sticky bottom-0 rounded-xl bg-zinc-950 p-3 text-white shadow-lg" role="status">✓ Applied to workflow canvas (v{plan.version}) — Trigger schedule &amp; Step 1 instructions updated live.</div>}
  </div>
}
