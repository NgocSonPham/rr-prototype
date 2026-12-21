import { TurnResultSchema, type AgentId, type HandoffTarget, type TurnResult } from "./schema.js"
import { agent } from "./definitions.js"

/** A hand-off is allowed only when the agent's own definition lists that target. */
export function canHandOff(from: AgentId, to: HandoffTarget): boolean {
  return agent(from).handoffs.some((rule) => rule.to === to)
}

/**
 * Validate one turn result and enforce the hand-off graph. Every turn ends with
 * exactly one of done / handoff / ask_human, so anything else is a parse error.
 */
export function validateTurn(from: AgentId, result: unknown): TurnResult {
  const parsed = TurnResultSchema.parse(result)
  if (parsed.type === "handoff" && !canHandOff(from, parsed.to)) {
    throw new Error(`${from} may not hand off to ${parsed.to}: that link is not in the hand-off graph`)
  }
  return parsed
}

/** True when the agent needs Sonny before doing this action. */
export function requiresApproval(id: AgentId, action: string): boolean {
  return agent(id).needsApproval.some((rule) => rule.action === action)
}
