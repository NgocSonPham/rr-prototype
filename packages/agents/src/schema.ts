import { z } from "zod"

/** Agent ids, in the order the Agents screen lists the crew. */
export const AGENT_IDS = ["chief", "ollie", "inky", "bea", "zip", "coco", "closer", "scout"] as const
export type AgentId = (typeof AGENT_IDS)[number]
export const AgentIdSchema = z.enum(AGENT_IDS)

/** Hand-offs can go to another agent or to Sonny. */
export const HANDOFF_TARGETS = [...AGENT_IDS, "human"] as const
export type HandoffTarget = (typeof HANDOFF_TARGETS)[number]
export const HandoffTargetSchema = z.enum(HANDOFF_TARGETS)

/**
 * Tool names come from the Tools tab of the prototype (`TOOL_SERVERS` in
 * apps/prototype/src/lib/agent-config.ts), plus `web.fetch`, which the built-in
 * tools package (@rr/tools, issue #35) adds. A definition may only name a tool
 * that exists in one of those two places.
 */
export const TOOL_NAMES = [
  // Crew (built in)
  "blackboard.read",
  "blackboard.write",
  "tasks.create",
  "crew.mention",
  "brand.check",
  "brand.analyze",
  "brand.create",
  "schedule.write",
  "approvals.create",
  "leads.create",
  // Facebook Page
  "facebook.page.post",
  "facebook.comments",
  "facebook.insights",
  // Instagram
  "instagram.publish",
  "instagram.comments",
  "instagram.insights",
  // Web research / website
  "web.search",
  "web.read",
  "group.inspect",
  "metrics.read",
  "web.build",
  "browser.check",
  "web.audit",
  "audit.findings",
  // Media
  "media.generate",
  "video.render",
  // Channels that are not connected yet
  "x.post",
  "linkedin.post",
  // Added by @rr/tools (#35)
  "web.fetch",
  // Messenger follow-up (#127)
  "facebook.messenger",
  // Company brain: read the index, ask for changes, record lessons
  "brain.search",
  "brain.request_change",
  "brain.record_lesson",
  // Group comments Sonny posts by hand (Meta cannot comment in groups)
  "inbox.comment_kit",
  // Connections: the member's LinkedIn profile, the Drive files the owner picked
  "linkedin.profile.post",
  "google.drive.read",
] as const
export type ToolName = (typeof TOOL_NAMES)[number]
export const ToolNameSchema = z.enum(TOOL_NAMES)

/** The only three ways an agent turn may end (contract of the orchestrator core, #36). */
export const TURN_TYPES = ["done", "handoff", "ask_human"] as const
export type TurnType = (typeof TURN_TYPES)[number]
export const TurnTypeSchema = z.enum(TURN_TYPES)

export const HandoffRuleSchema = z.object({
  to: HandoffTargetSchema,
  when: z.string().min(3),
})
export type HandoffRule = z.infer<typeof HandoffRuleSchema>

export const ApprovalRuleSchema = z.object({
  /** The action that waits for a human, e.g. a tool name or `reply.off_template`. */
  action: z.string().min(3),
  when: z.string().min(3),
})
export type ApprovalRule = z.infer<typeof ApprovalRuleSchema>

/** What an agent hands back at the end of one turn. */
export const TurnResultSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("done"), summary: z.string().min(1), output: z.string().min(1).optional() }),
  z.strictObject({ type: z.literal("handoff"), to: HandoffTargetSchema, note: z.string().min(1) }),
  z.strictObject({ type: z.literal("ask_human"), question: z.string().min(1), options: z.array(z.string().min(1)).min(2).optional() }),
])
export type TurnResult = z.infer<typeof TurnResultSchema>

export const AgentDefinitionSchema = z.object({
  id: AgentIdSchema,
  name: z.string().min(1),
  kind: z.string().min(1),
  role: z.string().min(1),
  tagline: z.string().min(1),
  runtime: z.enum(["claude-agent-sdk", "openai-agents", "opencode"]),
  provider: z.string().min(1),
  model: z.string().min(1),
  effort: z.enum(["low", "medium", "high"]),
  /** The body of prompts/<id>.md, loaded when the package is first read. */
  instructions: z.string().min(50),
  tools: z.array(ToolNameSchema).min(1),
  skills: z.array(z.string().min(1)),
  handoffs: z.array(HandoffRuleSchema),
  needsApproval: z.array(ApprovalRuleSchema),
  /** Every agent ends every turn with exactly these three outcomes. */
  turnEndings: z.tuple([z.literal("done"), z.literal("handoff"), z.literal("ask_human")]),
})
export type AgentDefinition = z.infer<typeof AgentDefinitionSchema>
