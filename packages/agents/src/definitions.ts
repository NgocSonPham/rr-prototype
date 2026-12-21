import { readFileSync } from "node:fs"
import {
  AGENT_IDS,
  AgentDefinitionSchema,
  type AgentDefinition,
  type AgentId,
  type TurnType,
} from "./schema.js"

/** Every agent ends every turn with one of these, so it is the same for the whole crew. */
const TURN_ENDINGS: AgentDefinition["turnEndings"] = ["done", "handoff", "ask_human"]

/** Everything except the markdown instructions, which are read from prompts/<id>.md. */
type AgentSpec = Omit<AgentDefinition, "instructions" | "turnEndings">

/**
 * Data copied from the prototype crew (apps/prototype/src/lib/mock.ts: AGENTS).
 * Tool names must also exist in the Tools tab of the prototype.
 */
const AGENT_SPECS: AgentSpec[] = [
  {
    id: "chief",
    name: "Chief of Staff",
    kind: "Orchestrator",
    role: "Takes your goal, runs the crew",
    tagline: "Interviews you, plans, assigns tasks",
    runtime: "claude-agent-sdk",
    provider: "Anthropic",
    model: "claude-opus-5-5",
    effort: "high",
    tools: ["blackboard.write", "tasks.create", "crew.mention", "brain.search", "brain.record_lesson", "google.drive.read"],
    skills: ["campaign-interview", "launch-plan", "positioning", "persona-research", "attention-without-bait", "page-growth", "niche-finder"],
    handoffs: [
      { to: "scout", when: "the brief and plan are approved and reader research can start" },
      { to: "ollie", when: "the goal and tone are known, so the voice guide can be written in parallel" },
      { to: "inky", when: "personas and the voice guide exist, so drafting can start" },
      { to: "bea", when: "Ollie passed the drafts, so they can be scheduled" },
      { to: "human", when: "a plan change, a budget change or a taste call needs Sonny" },
    ],
    needsApproval: [
      { action: "plan.run", when: "before the crew starts working on a new plan" },
      { action: "budget.change", when: "before any change to the AI or ads budget" },
    ],
  },
  {
    id: "ollie",
    name: "Ollie",
    kind: "the Owl",
    role: "Brand Keeper",
    tagline: "Guards your brand voice",
    runtime: "claude-agent-sdk",
    provider: "Anthropic",
    model: "claude-sonnet-5-5",
    effort: "medium",
    tools: ["blackboard.read", "brand.analyze", "brand.create", "brand.check", "brain.request_change", "brain.search", "brain.record_lesson"],
    skills: ["brand-voice-review", "brand-memory", "positioning", "attention-without-bait", "short-video-story", "video-human-edit", "video-acted-scenes"],
    handoffs: [
      { to: "inky", when: "the voice guide is ready, or drafts came back off-voice and need a rewrite" },
      { to: "bea", when: "the reviewed drafts pass the brand check and can be scheduled" },
    ],
    needsApproval: [],
  },
  {
    id: "inky",
    name: "Inky",
    kind: "the Octopus",
    role: "Content & Web Creator",
    tagline: "Posts, visuals, landing pages",
    runtime: "openai-agents",
    provider: "OpenAI",
    model: "gpt-5",
    effort: "medium",
    tools: ["media.generate", "video.render", "web.audit", "audit.findings", "web.search", "web.read", "brain.search", "brain.record_lesson"],
    skills: ["human-voice", "post-facebook", "facebook-page-playbook", "linkedin-post-playbook", "visual-design", "doodle-posts", "facebook-platform", "attention-without-bait", "page-growth", "positioning", "caption-instagram", "landing-page", "group-posts", "profile-setup", "news-video-script", "short-video-story", "video-human-edit", "video-acted-scenes"],
    handoffs: [
      { to: "ollie", when: "drafts, visuals or the landing page are ready for the brand check" },
      { to: "chief", when: "a quote, claim or channel needs a decision before drafting can go on" },
    ],
    needsApproval: [{ action: "content.publish", when: "before drafted content counts as publishable" }],
  },
  {
    id: "bea",
    name: "Bea",
    kind: "the Bee",
    role: "Scheduler & Approvals",
    tagline: "Nothing goes live without your GO",
    runtime: "opencode",
    provider: "Ollama (local)",
    model: "qwen3:14b",
    effort: "low",
    tools: ["schedule.write", "approvals.create", "blackboard.read", "blackboard.write", "brain.search", "brain.record_lesson"],
    skills: ["best-time-to-post", "launch-day", "facebook-platform"],
    handoffs: [{ to: "human", when: "the posts are scheduled and waiting in Sonny's approval queue" }],
    needsApproval: [],
  },
  {
    id: "zip",
    name: "Zip",
    kind: "the Hummingbird",
    role: "Distributor",
    tagline: "Every channel, one GO",
    runtime: "opencode",
    provider: "OpenCode",
    model: "deepseek-v4",
    effort: "low",
    tools: ["facebook.page.post", "instagram.publish", "linkedin.profile.post", "brain.search", "brain.record_lesson"],
    skills: ["post-format-facebook", "post-format-instagram", "facebook-platform", "facebook-page-playbook", "linkedin-post-playbook"],
    handoffs: [{ to: "human", when: "a post fails to publish or its channel is not connected" }],
    needsApproval: [
      { action: "facebook.page.post", when: "before publishing anything to the Facebook Page" },
      { action: "instagram.publish", when: "before publishing anything to Instagram" },
      { action: "linkedin.profile.post", when: "before publishing anything to the LinkedIn profile" },
    ],
  },
  {
    id: "coco",
    name: "Coco",
    kind: "the Parrot",
    role: "Conversationalist",
    tagline: "Answers comments and DMs",
    runtime: "claude-agent-sdk",
    provider: "Anthropic",
    model: "claude-haiku-5-5",
    effort: "low",
    tools: ["facebook.comments", "instagram.comments", "leads.create", "brain.search", "brain.record_lesson", "web.search", "web.read", "inbox.comment_kit"],
    skills: ["reply-comment", "group-posts"],
    handoffs: [{ to: "human", when: "a reply would leave the approved templates" }],
    needsApproval: [{ action: "reply.off_template", when: "before sending any reply that is not from the templates" }],
  },
  {
    id: "closer",
    name: "Cleo",
    kind: "the Cat",
    role: "Closer",
    tagline: "Follows up leads on Messenger",
    runtime: "claude-agent-sdk",
    provider: "Anthropic",
    model: "claude-haiku-5-5",
    effort: "low",
    tools: ["facebook.messenger", "leads.create", "brain.search", "brain.record_lesson"],
    skills: ["follow-up-lead"],
    handoffs: [{ to: "human", when: "a lead needs a person, or the 24-hour window closed before the next step" }],
    needsApproval: [{ action: "messenger.send", when: "before any Messenger message the campaign reply mode does not send automatically" }],
  },
  {
    id: "scout",
    name: "Scout",
    kind: "the Fox",
    role: "Analyst & Optimizer",
    tagline: "Researches, reads the numbers",
    runtime: "claude-agent-sdk",
    provider: "Anthropic",
    model: "claude-sonnet-5-5",
    effort: "high",
    tools: ["web.search", "web.read", "metrics.read", "brain.search", "brain.record_lesson", "group.inspect", "google.drive.read"],
    skills: ["persona-research", "trend-scan", "niche-finder", "facebook-group-vetting", "facebook-platform", "page-growth", "ab-test-readout", "news-video-script"],
    handoffs: [
      { to: "inky", when: "personas and the message matrix are ready for drafting, or a checked news story (facts + source links) is ready for a video script" },
      { to: "chief", when: "a readout changes the plan or a test result needs a decision" },
    ],
    needsApproval: [],
  },
]

const promptUrl = (id: AgentId) => new URL(`../prompts/${id}.md`, import.meta.url)

/** The markdown system instructions for one agent. */
export function instructionsFor(id: AgentId): string {
  return readFileSync(promptUrl(id), "utf8").trim()
}

let cache: AgentDefinition[] | null = null

/** All eight definitions, validated against `AgentDefinitionSchema` on first use. */
export function loadAgents(): AgentDefinition[] {
  if (!cache) {
    const ids = AGENT_SPECS.map((spec) => spec.id)
    if (new Set(ids).size !== AGENT_IDS.length || AGENT_IDS.some((id) => !ids.includes(id))) {
      throw new Error(`expected one definition per agent: ${AGENT_IDS.join(", ")}`)
    }
    cache = AGENT_SPECS.map((spec) =>
      AgentDefinitionSchema.parse({
        ...spec,
        instructions: instructionsFor(spec.id),
        turnEndings: [...TURN_ENDINGS] as AgentDefinition["turnEndings"],
      }),
    )
  }
  return cache
}

/** One definition by id. Throws if the id is unknown. */
export function agent(id: AgentId): AgentDefinition {
  const found = loadAgents().find((a) => a.id === id)
  if (!found) throw new Error(`unknown agent: ${id}`)
  return found
}

/** The turn endings every definition must declare. */
export function turnEndings(): TurnType[] {
  return [...TURN_ENDINGS]
}
