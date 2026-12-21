import { SKILLS } from "@rr/agents/skills"
// Catalog of MCP servers/tools and the shared skill library, used by the Agents screen.
// v1 contract: tools come from connected MCP servers; skills are folders with SKILL.md (Agent Skills format).

import { AgentId } from "./mock"

export type ToolDef = { name: string; desc: string; risk?: "write" | "publish" | "read" }
export type ToolServer = { id: string; name: string; kind: "internal" | "channel" | "web" | "media"; status: "connected" | "not-connected"; tools: ToolDef[] }

export const TOOL_SERVERS: ToolServer[] = [
  { id: "crew", name: "Crew (built in)", kind: "internal", status: "connected", tools: [
    { name: "blackboard.read", desc: "Read shared campaign memory", risk: "read" },
    { name: "blackboard.write", desc: "Update shared campaign memory", risk: "write" },
    { name: "tasks.create", desc: "Create tasks for the crew (Chief only)", risk: "write" },
    { name: "crew.mention", desc: "Send a message to another agent", risk: "write" },
    { name: "brand.check", desc: "Score a draft against the voice guide", risk: "read" },
    { name: "schedule.write", desc: "Put posts on the calendar", risk: "write" },
    { name: "approvals.create", desc: "Send an item to your approval queue", risk: "write" },
    { name: "leads.create", desc: "Save a lead", risk: "write" },
  ] },
  { id: "facebook", name: "Facebook Page", kind: "channel", status: "connected", tools: [
    { name: "facebook.page.post", desc: "Publish a post to the Page", risk: "publish" },
    { name: "facebook.comments", desc: "Read and reply to comments", risk: "write" },
    { name: "facebook.messenger", desc: "Follow up leads on Messenger, with approval", risk: "write" },
    { name: "facebook.insights", desc: "Read reach and engagement", risk: "read" },
  ] },
  { id: "instagram", name: "Instagram", kind: "channel", status: "connected", tools: [
    { name: "instagram.publish", desc: "Publish a post or carousel", risk: "publish" },
    { name: "instagram.comments", desc: "Read and reply to comments", risk: "write" },
    { name: "instagram.insights", desc: "Read reach and engagement", risk: "read" },
  ] },
  { id: "web", name: "Web research", kind: "web", status: "connected", tools: [
    { name: "web.search", desc: "Search the web", risk: "read" },
    { name: "web.read", desc: "Read a web page as text", risk: "read" },
    { name: "metrics.read", desc: "Read campaign metrics", risk: "read" },
  ] },
  { id: "site", name: "Website", kind: "web", status: "connected", tools: [
    { name: "web.build", desc: "Edit the landing page", risk: "write" },
    { name: "browser.check", desc: "Open a real browser to test pages (QA only)", risk: "read" },
  ] },
  { id: "media", name: "Media (mock)", kind: "media", status: "connected", tools: [
    { name: "media.generate", desc: "Generate an image or short video", risk: "write" },
    { name: "video.render", desc: "Render a 9:16 news explainer video for review in the Inbox (never publishes)", risk: "write" },
  ] },
  { id: "x", name: "X", kind: "channel", status: "not-connected", tools: [{ name: "x.post", desc: "Publish a post", risk: "publish" }] },
  { id: "linkedin", name: "LinkedIn", kind: "channel", status: "connected", tools: [{ name: "linkedin.profile.post", desc: "Publish a post to your LinkedIn profile", risk: "publish" }] },
  { id: "google", name: "Google Drive", kind: "web", status: "connected", tools: [{ name: "google.drive.read", desc: "Read a Google Drive file you picked", risk: "read" }] },
]

export const toolDef = (name: string) => {
  for (const s of TOOL_SERVERS) {
    const t = s.tools.find((x) => x.name === name)
    if (t) return { ...t, server: s }
  }
  return { name, desc: "Custom tool", risk: "read" as const, server: TOOL_SERVERS[0] }
}

export type Skill = { id: string; description: string; version: string; files: string[]; body: string; owner?: AgentId }

/**
 * The real skill library (packages/agents/skills/*.md): the same text the
 * agents load into their turns.
 */
export const SKILL_LIBRARY: Skill[] = SKILLS.map((s) => ({
  id: s.name,
  description: s.description,
  version: `~${s.tokens} tokens`,
  files: [`${s.name}.md`],
  body: s.body,
}))
