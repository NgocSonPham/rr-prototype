import type { QaCheck, QaTurn } from "./types"

export function qaOutcome(check: QaCheck, { result }: QaTurn): "pass" | "fail" | "skipped" {
  if (check === "service") return result.kind === "reply" ? "pass" : "fail"
  if (result.kind !== "reply" || result.checkRuns === 0) return "skipped"
  if (check === "turn_checks") return result.checks.length > 0 ? "fail" : "pass"
  if (result.checks.some(({ check }) => ["cited_ids", "cited_ids_exist", "number_not_in_source", "link_not_in_source", "email_not_in_source"].includes(check))) return "fail"
  if (result.action !== "answer" || result.conversational) return "skipped"
  return result.sources.length > 0 ? "pass" : "fail"
}
