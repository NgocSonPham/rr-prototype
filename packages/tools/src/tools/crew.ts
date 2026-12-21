import { ToolError, requireString } from "../errors.ts"
import type { Tool } from "../types.ts"

/** What an agent turn returns when it hands work to another agent. */
export type Handoff = {
  type: "handoff"
  to: string
  text: string
}

const AGENT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

/**
 * `crew.mention` — hand work to another agent. The orchestrator (#30) reads the
 * returned object and routes it; this tool only shapes the hand-off.
 */
export const crewMention: Tool = {
  name: "crew.mention",
  description: "Send a message to another agent and hand the work over to them.",
  effect: "write",
  input_schema: {
    type: "object",
    properties: {
      agentId: { type: "string", description: 'Agent id, for example "ollie", "inky" or "bea".' },
      text: { type: "string", description: "What to tell the agent and what to do next." },
    },
    required: ["agentId", "text"],
    additionalProperties: false,
  },
  async run(input): Promise<Handoff> {
    const agentId = requireString(input, "agentId")
    if (!AGENT_ID_PATTERN.test(agentId)) {
      throw new ToolError("invalid_input", `"agentId" is not a valid agent id: ${agentId}`)
    }
    const text = requireString(input, "text")
    return { type: "handoff", to: agentId, text }
  },
}
