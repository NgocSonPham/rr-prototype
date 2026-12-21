import type { AgentId, HandoffTarget } from "./schema.js"
import { loadAgents } from "./definitions.js"

/** One link from an agent (or Sonny) to the next agent in the launch flow. */
export type FlowEdge = { from: AgentId | "human"; to: HandoffTarget; when: string }

/**
 * The one link no agent owns: Sonny approves Bea's queue and only then does Zip
 * publish. Every other link comes from the definitions themselves.
 */
export const HUMAN_APPROVAL: FlowEdge = {
  from: "human",
  to: "zip",
  when: "Sonny approves the queued posts, so Zip may publish them",
}

/** The whole hand-off graph: agent rules plus the human approval gate. */
export function launchFlow(): FlowEdge[] {
  return [
    ...loadAgents().flatMap((definition) =>
      definition.handoffs.map((rule) => ({ from: definition.id, to: rule.to, when: rule.when })),
    ),
    HUMAN_APPROVAL,
  ]
}

/** Where one agent may hand off, from its definition. */
export function handoffsFrom(id: AgentId): FlowEdge[] {
  const definition = loadAgents().find((a) => a.id === id)
  if (!definition) throw new Error(`unknown agent: ${id}`)
  return definition.handoffs.map((rule) => ({ from: definition.id, to: rule.to, when: rule.when }))
}

/** True when the graph has this link. */
export function hasHandoff(from: AgentId | "human", to: HandoffTarget): boolean {
  return launchFlow().some((edge) => edge.from === from && edge.to === to)
}
