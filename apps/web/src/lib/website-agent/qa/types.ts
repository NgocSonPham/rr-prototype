import type { AgentAction, CheckFailure } from "../types"

export const QA_CHECKS = {
  service: "Reply service",
  grounding: "Source grounding",
  turn_checks: "Turn checks",
} as const
export type QaCheck = keyof typeof QA_CHECKS
export type QaTarget = "live" | "draft"
export type QaVersion = { id: string; revision: string; number: number; target: QaTarget }
export type QaVersions = Record<QaTarget, QaVersion | null>
export type QaScope = { workspaceId: string; agentId: string; widgetId: string }
export type QaSource = { id: string; title: string }
export type QaTurn = {
  id: string
  at: string
  question: string
  result: {
    kind: "reply"
    text: string
    action: AgentAction
    permission?: true
    offerEmail?: true
    conversational?: true
    blocked: string | null
    sources: QaSource[]
    checks: CheckFailure[]
    checkRuns: number
    retried: boolean
    confidence: number | null
  } | {
    kind: "error"
    code: "provider_unconfigured" | "provider_unavailable" | "cost_cap" | "turn_unavailable"
  }
}
export type QaSummary = {
  id: string
  version: QaVersion
  authorId: string
  savedAt: string | null
  current: boolean
  /**
   * Server-set suite attribution, carried in the summary so the client can
   * select the newest saved run per stamped catalogue item before opening
   * any transcript. Null for manual Try runs and older agent-scoped rows.
   */
  provenance: QaProvenance | null
}
/**
 * Optional server-set provenance for a suite run: the authorized widget and
 * the exact catalogue case or scenario the operator started. Manual Try runs
 * and old agent-scoped rows have no provenance and stay readable as
 * historical agent QA.
 */
export type QaProvenance = {
  widgetId: string
  suite: "book2"
  caseId: string | null
  scenarioId: string | null
  revision: string
  target: QaTarget
}
export type QaRun = QaSummary & { turns: QaTurn[]; checks: QaCheck[]; provenance: QaProvenance | null }
export type QaCatalog = { versions: QaVersions; runs: QaSummary[]; canWrite: boolean }

export const QA_ERRORS: Record<string, string> = {
  not_signed_in: "Sign in again to use Try and QA.",
  not_member: "This agent is outside your active project.",
  scope_not_found: "The selected website agent is unavailable.",
  qa_forbidden: "Your project role can read saved QA runs.",
  qa_not_found: "This QA run is unavailable in the selected project.",
  stale_revision: "The selected version changed. Start a new Try session to test the current revision.",
  qa_busy: "A Try turn is still running. Try again when it finishes.",
  qa_limit: "A Try limit was reached. Try again later or start a new session if this transcript is full.",
  qa_saved: "This run is saved. Start a new Try session to continue.",
  qa_transcript_changed: "The transcript changed while you were reviewing it. Review the latest turns and save again.",
  provider_unconfigured: "The reply service has no app model configured.",
  provider_unavailable: "The reply service could not respond. Try again.",
  cost_cap: "The daily model cost limit has been reached.",
  turn_unavailable: "The turn could not be completed. Try again.",
}
