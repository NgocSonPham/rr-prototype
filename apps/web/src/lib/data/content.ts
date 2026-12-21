// Campaign content rules, as the approval cards and the Content tab read them.
// The worker (apps/worker/src/rules) runs the check and the database refuses to
// publish a post that fails. This module only holds the shapes and the copy, so
// the same wording appears on the Inbox approval card and under the post.

/** Channel kinds from `campaign_channels.kind`, plus `default` for the fallback. */
export type ContentRuleChannel =
  | "facebook"
  | "instagram"
  | "email"
  | "landing"
  | "default"
  | (string & {})

/** `block` stops publishing, `approval` needs a human, `warn` was fixed for you. */
export type ContentRuleSeverity = "block" | "approval" | "warn"

export type ContentRuleKind = "banned_phrase" | "approval_claim" | "disclaimer"

/** One failed rule, as the worker writes it to the approval detail. */
export type ContentRuleViolation = {
  rule: ContentRuleKind
  severity: ContentRuleSeverity
  /** The banned phrase, unapproved claim or missing disclaimer that matched. */
  matched: string
  /** The sentence to show on the approval card. */
  message: string
}

/** The rule groups the campaign's Content tab lists. */
export const CONTENT_RULE_GROUPS: { kind: ContentRuleKind; label: string; hint: string }[] = [
  {
    kind: "banned_phrase",
    label: "Never say",
    hint: "No promised returns, no stock tips. A post with one of these cannot be published.",
  },
  {
    kind: "approval_claim",
    label: "Needs your approval",
    hint: "Claims like “bestseller” wait for you before the post goes out.",
  },
  {
    kind: "disclaimer",
    label: "Disclaimer per channel",
    hint: "Ollie adds the channel's disclaimer when a draft is missing it.",
  },
]

/** A count per group, for the approval card header. */
export function contentRuleCounts(
  violations: readonly ContentRuleViolation[],
): Record<ContentRuleKind, number> {
  const counts: Record<ContentRuleKind, number> = { banned_phrase: 0, approval_claim: 0, disclaimer: 0 }
  for (const violation of violations) counts[violation.rule] += 1
  return counts
}

/**
 * The approval card's detail line: what failed and why it cannot be published.
 * Empty when the draft passes every rule.
 */
export function contentRuleDetail(violations: readonly ContentRuleViolation[]): string {
  if (violations.length === 0) return ""
  const count = violations.length
  return `${count} ${count === 1 ? "rule" : "rules"} failed: ${violations
    .map((violation) => violation.message)
    .join(" ")}`
}
