// What the signed agent Settings screen may honestly show.
//
// The website agent has no stored effort, confidence-threshold, wait or
// always-ask settings, and no per-agent publish-permission setting. Those are
// unavailable here rather than simulated. The daily cost cap lives on the bound
// widget and the publish rule lives in the version service, so both are real.

/** Topics the reply checks always leave to a person (lib/website-agent/checks.ts). */
export const PROTECTED_TOPICS = [
  "Refunds and returns",
  "Price promises",
  "Complaints",
  "Custom orders",
] as const

/** The rule enforced by change_website_agent_version, in plain language. */
export const PUBLISH_POLICY =
  "Workspace owners, admins and members can publish or roll back. Only an owner can publish with a QA override. MCP tools cannot publish."

/** The largest daily limit numeric(10, 2) stores. */
export const MAX_COST_CAP = 99_999_999.99

/** A daily limit the site accepts: null (Unlimited) or USD from 0 up to MAX_COST_CAP, in cents. */
export function validCostCap(value: unknown): value is number | null {
  return value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0 &&
    value <= MAX_COST_CAP && Number(value.toFixed(2)) === value)
}

/**
 * What the daily cap actually does (lib/website-agent/reply.ts recover). A
 * capped Book 2 turn can end as a plain uncertainty reply, so this never
 * promises a contact form or that every chat is transferred.
 */
export const CAP_NOTE =
  "Above this the agent stops its automatic replies for the day. Depending on the question, it either hands off to your team or tells the visitor it can't answer right now."

/**
 * How the protected topics are routed. A follow-up that refers to history can
 * get a clarifying question, so this does not claim every conversation is
 * transferred.
 */
export const PROTECTED_NOTE =
  "These topics are never answered automatically. Depending on the conversation, the agent asks a clarifying question or hands off."

export type LiveAgentSettings = {
  /** The value fixed by the reply runtime (vcodex smart router). */
  provider: string
  /** The UI deliberately never shows a model name. */
  model: string
  /** No per-agent effort setting exists. */
  effort: null
  /** The bound widget's real daily cap; null until a site is available, or Unlimited when budgetStatus is "". */
  budget: number | null
  /** Why there is no budget value yet, or "" when one is shown. */
  budgetStatus: "loading" | "no-site" | ""
  /** No confidence threshold is applied today. */
  confidence: null
  /** No wait timer exists today. */
  wait: null
  /** What the cap does, without promising a contact or transfer outcome. */
  capNote: string
  /** The General edit route only exists for a bound website. */
  editGeneral: boolean
  /** How protected topics are routed, without promising a transfer. */
  protectedNote: string
  protectedTopics: readonly string[]
  publishPolicy: string
}

export function liveAgentSettings(
  site: { daily_cost_cap_usd: number | null } | null | undefined,
  loading = false,
): LiveAgentSettings {
  return {
    provider: "vcodex",
    model: "Default",
    effort: null,
    budget: site ? site.daily_cost_cap_usd : null,
    budgetStatus: site ? "" : loading ? "loading" : "no-site",
    capNote: CAP_NOTE,
    editGeneral: !!site,
    confidence: null,
    wait: null,
    protectedNote: PROTECTED_NOTE,
    protectedTopics: PROTECTED_TOPICS,
    publishPolicy: PUBLISH_POLICY,
  }
}
