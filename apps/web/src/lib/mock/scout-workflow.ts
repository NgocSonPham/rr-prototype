import { useSyncExternalStore } from "react"

export type ScoutPlan = { version:number; sources:string; keywords:string; time:string; instruction?:string }
const applied = new Map<string, ScoutPlan>()
const listeners = new Set<()=>void>()
function subscribe(fn:()=>void) {
  listeners.add(fn)
  return ()=>{listeners.delete(fn)}
}
export function useScoutPlan(campaign:string) {
  return useSyncExternalStore(subscribe,()=>applied.get(campaign),()=>undefined)
}
export function applyScoutPlan(campaign:string, plan:ScoutPlan) {
  applied.set(campaign,plan)
  listeners.forEach(fn=>fn())
}

export const suggestedPlan: ScoutPlan = {
  version:3, time:"07:00",
  sources:"LinkedIn Leadership · Harvard Business Review · Substack AI-Work",
  keywords:"AI workflow · human judgment · reclaim time · founder productivity",
}
export function refineScoutPlan(plan:ScoutPlan, text:string) {
  const hour = text.match(/\b(\d{1,2})(?::(\d{2})|h(\d{2})?|(?=\s*(?:am|pm|ict)\b))\s*(am|pm|ict)?/i)
  const mins = hour?.[2] || hour?.[3] || "00"
  const meridiem = hour?.[4]
  const time = hour && Number(hour[1])<24 && Number(mins)<60
    ? String(meridiem && /am|pm/i.test(meridiem) ? Number(hour[1])%12+(/pm/i.test(meridiem)?12:0) : Number(hour[1])).padStart(2,"0")+":"+mins.padStart(2,"0")
    : plan.time
  const remove = text.match(/(?:exclude|omit|remove)\s+(?:keywords?\s*:?\s*)?(.+)/i)?.[1]?.toLowerCase()
  const keep = (terms:string) => terms.split(" · ").filter(term=>!remove?.includes(term.toLowerCase())).join(" · ")
  return {...plan, time, keywords:keep(plan.keywords), sources:keep(plan.sources), instruction:text, version:plan.version+1}
}
