// Chief's multi-platform strategy (plan.strategy, written by the worker's
// orchestrator/strategy.ts): where each audience segment lives, how the crew
// follows them, what each platform does, the viral loop and the funnel to
// leads and revenue. Shown with the plan in chat and on the campaign.

export const PLATFORM_LABEL: Record<string, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  x: "X",
  linkedin: "LinkedIn",
  tiktok: "TikTok",
  youtube: "YouTube",
  threads: "Threads",
  email: "Email",
  landing: "Landing page",
}

export type StrategyPlatform = {
  id: string
  role: string
  segments: string[]
  cadence: string
  formats: string[]
  engagement: string[]
  kpi: string
  phase: "now" | "later"
}
export type StrategySegment = {
  name: string
  who: string
  priority: number
  where: { platform: string; place: string; url?: string }[]
  follow: string[]
  hook: string
  content: string[]
  engage: string
}
export type Strategy = {
  headline: string
  funnel: { stage: string; target: string; how: string }[]
  segments: StrategySegment[]
  platforms: StrategyPlatform[]
  viral: { step: string; detail: string }[]
  phases: { name: string; weeks: string; focus: string; milestone: string }[]
  risks: string[]
}

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "")
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const rec = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {})
const strs = (v: unknown): string[] => arr(v).map(str).filter(Boolean)

/** The strategy inside a plan (object or JSON body), or null when it has none. */
export function parseStrategy(plan: unknown): Strategy | null {
  let p: unknown = plan
  if (typeof plan === "string") {
    try {
      p = JSON.parse(plan)
    } catch {
      return null
    }
  }
  const r = rec(rec(p).strategy)
  const segments = arr(r.segments)
    .map((s, i) => {
      const x = rec(s)
      return {
        name: str(x.name),
        who: str(x.who),
        priority: Number(x.priority) || i + 1,
        where: arr(x.where).map((w) => ({ platform: str(rec(w).platform), place: str(rec(w).place), ...(str(rec(w).url).startsWith("http") ? { url: str(rec(w).url) } : {}) })).filter((w) => w.platform && w.place),
        follow: strs(x.follow),
        hook: str(x.hook),
        content: strs(x.content),
        engage: str(x.engage),
      }
    })
    .filter((s) => s.name)
    .sort((a, b) => a.priority - b.priority)
  const platforms = arr(r.platforms)
    .map((p) => {
      const x = rec(p)
      return { id: str(x.id), role: str(x.role), segments: strs(x.segments), cadence: str(x.cadence), formats: strs(x.formats), engagement: strs(x.engagement), kpi: str(x.kpi), phase: (str(x.phase) === "later" ? "later" : "now") as "now" | "later" }
    })
    .filter((p) => p.id && p.role)
  if (segments.length === 0 || platforms.length === 0) return null
  return {
    headline: str(r.headline),
    funnel: arr(r.funnel).map((f) => ({ stage: str(rec(f).stage), target: str(rec(f).target), how: str(rec(f).how) })).filter((f) => f.stage),
    segments,
    platforms,
    viral: arr(r.viral).map((v) => ({ step: str(rec(v).step), detail: str(rec(v).detail) })).filter((v) => v.step),
    phases: arr(r.phases).map((v) => ({ name: str(rec(v).name), weeks: str(rec(v).weeks), focus: str(rec(v).focus), milestone: str(rec(v).milestone) })).filter((v) => v.name),
    risks: strs(r.risks),
  }
}

/** Connected, missing (needed now but not connected: suggest connecting) or later. */
export function platformStatus(p: { id: string; phase: "now" | "later" }, connected: string[]): "connected" | "missing" | "later" {
  if (connected.includes(p.id)) return "connected"
  return p.phase === "later" ? "later" : "missing"
}
