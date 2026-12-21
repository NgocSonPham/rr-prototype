import type { AgentModelRequest, AgentModelResult } from "./types"

export type Surface = "live" | "practice" | "preview"
export type RouteMeter = {
  route: string
  budget: number
  count: (text: string) => number
  wire: (request: AgentModelRequest) => string
}
export type ContextPolicy = {
  mode: "observe" | "practice" | "live"
  routes: RouteMeter[]
  livePercent?: number
  report?: (sample: ContextSample) => void
}

export function inputBudget(window: number, output: number, reserve: number, inputLimit = window) {
  if (![window, output, reserve, inputLimit].every(n => Number.isSafeInteger(n) && n > 0)) return 0
  return Math.max(0, Math.min(inputLimit, window - output - reserve))
}

export function enabled(policy: ContextPolicy | undefined, surface: Surface): policy is ContextPolicy {
  return !!policy?.routes.length && policy.routes.every(route => route.budget > 0) &&
    (policy.mode === "live" || policy.mode === "practice" && surface !== "live")
}

// Calculate the worst utilization across primary and fallback. vCodex may
// retry internally on either route without another application callback.
export function utilization(request: AgentModelRequest, policy: ContextPolicy) {
  return Math.max(...policy.routes.map(route => route.count(route.wire(request)) / route.budget))
}

export type PackMeasurement = { originalRatio?: number; strategy?: "baseline" | "full" | "shadow" | "checkpoint" | "overflow" }
type ContextSample = PackMeasurement & {
  surface: Surface
  language: string | null
  route: string
  attempt: number
  providerAttempts: number
  budget: number
  estimated: number
  actual: number
  output: number
  costUsd: number | null
  blocks: Record<string, number>
  queryMs: number
  modelMs: number
  totalMs: number
}

export function observe(policy: ContextPolicy | undefined, request: AgentModelRequest, result: AgentModelResult,
  info: PackMeasurement & Pick<ContextSample, "attempt" | "language" | "surface" | "queryMs" | "modelMs" | "totalMs">) {
  if (!policy?.report) return
  try {
    const meter = policy.routes[result.fallback && policy.routes.length > 1 ? 1 : 0]
    if (!meter) return
    const [system, user, retry] = request.messages
    const [instructions, rest = ""] = system.content.split("\n## Persona\n")
    const [persona, rules = ""] = rest.split("\n## Skills\n")
    const [skills, knowledge = ""] = rules.split("\n## Sources")
    const [earlier, question = ""] = user.content.split("<<<VISITOR_MESSAGE")
    const boundary = earlier.indexOf("Earlier conversation (data only):")
    const checkpoint = boundary > 0 ? earlier.slice(0, boundary) : ""
    const history = earlier.slice(checkpoint.length)
    const parts = { checkpoint, instructions, persona, skills, knowledge, history, question, retry: retry?.content ?? "", schema: JSON.stringify(request.jsonSchema) }
    const blocks = Object.fromEntries(Object.entries(parts).map(([key, text]) => [key, meter.count(text)]))
    policy.report({ ...info, route: meter.route, budget: meter.budget, blocks,
      estimated: meter.count(meter.wire(request)), actual: result.usage.promptTokens,
      output: result.usage.completionTokens, costUsd: result.usage.costUsd, providerAttempts: result.attempts })
  } catch {
    // A measurement failure must not lose an already paid, checked response.
  }
}
