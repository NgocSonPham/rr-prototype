// Shared shapes for the website-agent reply path.
//
// B33 (#188): the web app answers a visitor's widget message from the live
// version of the website agent, with no worker. The pipeline is split into
// pure pieces (retrieval, prompt, checks, the turn) and a thin Supabase store,
// so the rules can be unit-tested with a fake model and no network.

import type { LlmMessage, LlmUsage, JsonSchemaFormat } from "@rr/llm"
import type { CheckpointSession } from "./checkpoint"
import type { ContextPolicy, Surface } from "./context-budget"
import type { Behaviour } from "./behaviour/types"

/** The four things code lets a website agent do. */
export type AgentAction = "answer" | "ask_contact" | "handoff" | "decline"

/** How far the model's reply answers the visitor (the model decides). */
export type ReplyOutcome = "answered" | "partial" | "cannot_answer" | "needs_person"

/** What the visitor can do next (the model decides; code guarantees a next step after a non-answer). */
export type NextStep = "none" | "clarify" | "offer_contact" | "handoff" | "link"

/** The model's JSON reply, after schema validation. */
export type AgentDraft = {
  action: AgentAction
  reply: string
  cited_ids: string[]
  confidence: number
  conversational?: boolean
  offer_email?: boolean
  outcome?: ReplyOutcome
  next_step?: NextStep
}

/** One item of the live version's brain (title, body and the visitor asks it answers). */
export type BrainItem = {
  id: string
  kind: string
  title: string
  body: string
  asks: string[]
}

/** One retrieval hit: the item and why it matched. */
export type BrainHit = {
  item: BrainItem
  score: number
  matched: string[]
}

/** A scoped transcript event. Permission comes only from trusted server metadata. */
export type HistoryTurn = { partial?: true; sender: "visitor" | "coco" | "you"; body: string; id?: string; replyTo?: string; citedIds?: string[]; permission?: true; offerEmail?: true; priorContact?: "permission" | "offer" | "declined" }

/** One failed code check, stored on the message and shown in the turn log. */
export type CheckFailure = { check: string; detail: string }

/** Everything code needs to answer one visitor message. */
export type TurnInput = {
  checkpoint?: CheckpointSession
  surface?: Surface
  queryMs?: number
  question: string
  history: HistoryTurn[]
  persona: string
  skills: string[]
  versionNumber: number
  /** The live version's brain. */
  items: BrainItem[]
  /** Confirmed for this signed conversation, without reading the address. */
  contactOnFile?: boolean
  /** The version's Behaviour tab settings: tone, reply language and handoff wording. */
  behaviour?: Behaviour
  /** Extra always-ask topics (refunds, custom orders...) beyond the defaults. */
  alwaysAsk?: readonly string[]
  /** Extra competitor names to refuse, beyond the built-in words. */
  competitors?: readonly string[]
  /** The chat's greeting (Settings › Look): owner-written, like the persona and skills. */
  greeting?: string
}

export type LimitDecision = { ok: boolean; reason?: string }

export type DailyCostDecision = { ok: true; day: string } | { ok: false; reason?: string }

/** The rate limit and cost accounting used by each model call. */
export type TurnLimits = {
  checkLimits(): Promise<LimitDecision>
  checkDailyCost(): Promise<DailyCostDecision>
  recordCost(usage: LlmUsage, day: string): Promise<void>
}

export type AgentModelRequest = { messages: LlmMessage[]; jsonSchema: JsonSchemaFormat }
export type AgentModelResult = { json: AgentDraft; usage: LlmUsage; model: string; attempts: number; fallback?: boolean }
export type AgentModel = ((request: AgentModelRequest) => Promise<AgentModelResult>) & { context?: ContextPolicy }

/** The turn log: what was retrieved, what was cited, the checks, the version and the cost. */
export type TurnLog = {
  version: number
  retrievedIds: string[]
  citedIds: string[]
  checks: string[]
  action: AgentAction
  outcome?: ReplyOutcome
  nextStep?: NextStep
  needsPerson?: true
  unanswered?: true
  retried: boolean
  blocked?: string
  costUsd: number | null
  tokensIn: number
  tokensOut: number
  model: string | null
}

export type TurnResult = {
  action: AgentAction
  /** The text stored and sent to the visitor. When checks fail this is the safe reply, never raw model text. */
  text: string
  permission?: true
  offerEmail?: true
  /** A real handoff (needs_person, a protected topic, a request for a person): the thread moves to "Needs a person" and the bot pauses. */
  needsPerson?: true
  /** Any other non-answer: the owner sees the question, the bot keeps answering. */
  unanswered?: true
  conversational?: true
  citedIds: string[]
  /** The items retrieval gave the model (never sent to the visitor as sources unless cited). */
  retrieved: { id: string; title: string }[]
  /** Failures of the last check run; empty on success. */
  checks: CheckFailure[]
  checkRuns: number
  versionNumber: number
  confidence: number | null
  usage: LlmUsage | null
  model: string | null
  log: TurnLog
}
