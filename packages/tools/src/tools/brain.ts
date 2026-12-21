import { ToolError, requireString } from "../errors.ts"
import { BRAIN_KINDS, DEFAULT_BUDGET_TOKENS, isBrainKind, packHits, type BrainHit } from "../brain.ts"
import type { Tool, ToolContext } from "../types.ts"

// Agents read the company brain through `brain.search` (a few relevant chunks
// within a token budget, never whole documents) and change it only by filing
// a request: `brain.request_change` for facts and policies, which Ollie plans
// and a person approves, and `brain.record_lesson` for what the crew learnt
// from a mistake or a correction.

function brainOf(ctx: ToolContext) {
  if (!ctx.brain) throw new ToolError("missing_context", "The company brain is not connected (ctx.brain).")
  return ctx.brain
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

export type BrainSearchResult = {
  results: { itemId: string; kind: string; title: string; heading: string; content: string }[]
  tokens: number
  note: string
}

export const brainSearch: Tool = {
  name: "brain.search",
  description:
    "Search the company brain (facts, policies, FAQ, product, brand notes, lessons, instructions) and get the few most relevant passages. Use it before stating any fact about the company. Cite the itemId you used.",
  effect: "read",
  input_schema: {
    type: "object",
    properties: {
      query: { type: "string", description: "What you need to know, in a few words." },
      kinds: { type: "array", items: { type: "string", enum: [...BRAIN_KINDS] }, description: "Optional: only these kinds." },
      budgetTokens: { type: "number", description: "Most tokens of passages to return (default 1200, max 3000)." },
    },
    required: ["query"],
    additionalProperties: false,
  },
  async run(input, ctx): Promise<BrainSearchResult> {
    const query = requireString(input, "query")
    const raw = record(input)
    const kinds = Array.isArray(raw.kinds) ? raw.kinds.filter(isBrainKind) : undefined
    const budget = Math.min(3000, Math.max(200, Number(raw.budgetTokens) || DEFAULT_BUDGET_TOKENS))
    const hits: BrainHit[] = await brainOf(ctx).search(query, { kinds, agent: ctx.agentId ?? null, limit: 12 })
    const packed = packHits(hits, budget)
    return {
      results: packed.map((h) => ({ itemId: h.itemId, kind: h.kind, title: h.title, heading: h.heading, content: h.content })),
      tokens: packed.reduce((n, h) => n + h.tokens, 0),
      note: packed.length === 0 ? "Nothing in the brain matches. Do not guess: ask, or say you do not know." : "",
    }
  },
}

export const brainRequestChange: Tool = {
  name: "brain.request_change",
  description:
    "Ask for a change to the company brain (add, correct or retire a fact, policy, FAQ or product note). You cannot edit the brain yourself: Ollie plans the change across every related item and a person approves it.",
  effect: "write",
  input_schema: {
    type: "object",
    properties: {
      request: { type: "string", description: "What should change and why, with the new facts." },
      itemIds: { type: "array", items: { type: "string" }, description: "Items from brain.search this is about, if any." },
    },
    required: ["request"],
    additionalProperties: false,
  },
  async run(input, ctx): Promise<{ changeId: string; status: string }> {
    const request = requireString(input, "request").slice(0, 4000)
    const itemIds = Array.isArray(record(input).itemIds) ? (record(input).itemIds as unknown[]).filter((v) => typeof v === "string").slice(0, 10) : []
    const { id } = await brainOf(ctx).requestChange({
      kind: "edit",
      request,
      context: { itemIds, campaignId: ctx.campaignId ?? null, taskId: ctx.taskId ?? null },
      requestedBy: ctx.agentId ?? "agent",
    })
    return { changeId: id, status: "Filed. Ollie will plan it and a person approves it before it is used." }
  },
}

export const brainRecordLesson: Tool = {
  name: "brain.record_lesson",
  description:
    "Record a lesson so the crew does not repeat a mistake: what went wrong or what the user corrected, and the rule to follow next time. Use it whenever the user complains, corrects you or rejects your work with a reason.",
  effect: "write",
  input_schema: {
    type: "object",
    properties: {
      lesson: { type: "string", description: "The rule to follow next time, in one or two sentences." },
      trigger: { type: "string", description: "What happened: the mistake, the complaint or the correction." },
      kind: { type: "string", enum: ["lesson", "instruction", "complaint"], description: "lesson (learnt), instruction (the user told us how), complaint (the user was unhappy)." },
      appliesTo: { type: "array", items: { type: "string" }, description: "Agent ids it applies to; empty for everyone." },
    },
    required: ["lesson", "trigger"],
    additionalProperties: false,
  },
  async run(input, ctx): Promise<{ changeId: string; status: string }> {
    const lesson = requireString(input, "lesson").slice(0, 1000)
    const trigger = requireString(input, "trigger").slice(0, 2000)
    const raw = record(input)
    const kind = raw.kind === "instruction" || raw.kind === "complaint" ? raw.kind : "lesson"
    const appliesTo = Array.isArray(raw.appliesTo) ? raw.appliesTo.filter((v): v is string => typeof v === "string").slice(0, 10) : []
    const { id } = await brainOf(ctx).requestChange({
      kind: "lesson",
      request: `${kind}: ${lesson}\nWhat happened: ${trigger}`,
      context: { lessonKind: kind, appliesTo, campaignId: ctx.campaignId ?? null, taskId: ctx.taskId ?? null },
      requestedBy: ctx.agentId ?? "agent",
    })
    return { changeId: id, status: "Recorded. Ollie checks it against existing lessons, then the crew uses it." }
  },
}
