import type { AgentId } from "../../lib/mock"

export type FixedAgentMember = {
  id: AgentId
  name: string
  shortRole: string
  role: string
  tagline: string
}

/**
 * Canonical 8 fixed agent team members (100% SVG mascots via AgentArt).
 * Order matches the BA-approved shell specification.
 */
export const FIXED_AGENT_TEAM: readonly FixedAgentMember[] = [
  {
    id: "chief",
    name: "Ikigai",
    shortRole: "Lead",
    role: "Takes your goal, runs the crew",
    tagline: "Interviews you, plans, assigns tasks",
  },
  {
    id: "ollie",
    name: "Ollie",
    shortRole: "Brand",
    role: "Brand Keeper",
    tagline: "Guards your brand voice",
  },
  {
    id: "scout",
    name: "Scout",
    shortRole: "Analyst",
    role: "Analyst & Optimizer",
    tagline: "Researches, reads the numbers",
  },
  {
    id: "inky",
    name: "Inky",
    shortRole: "Creator",
    role: "Content & Web Creator",
    tagline: "Posts, visuals, landing pages",
  },
  {
    id: "bea",
    name: "Bea",
    shortRole: "Scheduler",
    role: "Scheduler & Approvals",
    tagline: "Nothing goes live without your GO",
  },
  {
    id: "zip",
    name: "Zip",
    shortRole: "Publish",
    role: "Distributor",
    tagline: "Every channel, one GO",
  },
  {
    id: "coco",
    name: "Coco",
    shortRole: "Replies",
    role: "Conversationalist",
    tagline: "Answers comments and DMs",
  },
  {
    id: "closer",
    name: "Cleo",
    shortRole: "Closer",
    role: "Closer",
    tagline: "Follows up leads on Messenger",
  },
] as const

export type MentionableAgent = {
  id: string
  name: string
  role: string
}

/** Canonical 8 Company-level agents in mentionable `{ id, name, role }` shape. */
export const COMPANY_MENTION_AGENTS: readonly MentionableAgent[] = FIXED_AGENT_TEAM.map(({ id, name, role }) => ({
  id,
  name,
  role,
}))

/**
 * Merges project DB agents with the canonical 8 fixed Company agents.
 * Falls back to the 8 Company agents when `dbAgents` is empty (Company scope or unseeded project).
 */
export function mergeMentionAgents(dbAgents?: readonly MentionableAgent[] | null): MentionableAgent[] {
  const validDb = (dbAgents ?? []).filter((a): a is MentionableAgent => Boolean(a && a.id && a.name))
  if (validDb.length === 0) return COMPANY_MENTION_AGENTS.map((a) => ({ ...a }))
  const seenIds = new Set(validDb.map((a) => a.id))
  const seenNames = new Set(validDb.map((a) => a.name.trim().toLowerCase()))
  const extras = COMPANY_MENTION_AGENTS.filter(
    (a) => !seenIds.has(a.id) && !seenNames.has(a.name.trim().toLowerCase()),
  )
  return [...validDb, ...extras]
}

export function findFixedAgent(id?: string | null): FixedAgentMember | undefined {
  if (!id) return undefined
  return FIXED_AGENT_TEAM.find((member) => member.id === id)
}
