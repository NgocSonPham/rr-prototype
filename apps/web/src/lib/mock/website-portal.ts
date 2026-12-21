// Local fixtures for the released assistant screens. No signed workspace,
// access token or live version selection is ever attached to these records.
import type { SiteRow } from "../data/website-site"
import type { KnowledgeState } from "../website-agent/knowledge/types"
import type { TestCatalog } from "../website-agent/qa/owner-tests"
import type { QaTarget, QaVersion } from "../website-agent/qa/types"
import { WEBSITE_AGENT } from "./website-agent"

export const DEMO_WORKSPACE = "mock-website-assistants"
export const DEMO_SELECTION = "rr:mock:website-assistant"

export function demoAssistant(agentId: string | null) {
  const base = WEBSITE_AGENT
  const selected = base.agents.find((item) => item.id === agentId) ?? base.agents[0]!
  const scope = { workspaceId: DEMO_WORKSPACE, agentId: selected.id }
  const connected = selected.id === base.agent.id
  const look = base.website.look
  const site: SiteRow | null = connected ? {
    id: "mock-widget", workspace_id: scope.workspaceId, agent_id: selected.id,
    name: selected.name, greeting: look.greeting, accent: look.color, enabled: true,
    allowed_patterns: base.website.general.allowedDomains, allowed_origins: [],
    daily_cost_cap_usd: base.website.general.costCap, avatar_url: null, launcher_icon: "chat",
    launcher_label: look.launcherLabel, suggested_questions: look.suggestedQuestions,
    reactions_enabled: false, greeting_seconds: 0, chat_links: [], panel_style: {},
  } : null
  const demo = { scope, site }
  if (connected) return { ...base, demo }
  // The second directory row has no site, history, draft or customer data.
  return {
    ...base, demo,
    agent: { ...base.agent, id: selected.id, name: selected.name, initial: selected.name[0]!,
      live: { label: "", version: "" }, draft: "", knows: { brain: 0, skills: 0, tests: 0 } },
    site: { name: "", domain: "", liveVersion: "" },
    website: { ...base.website, general: { ...base.website.general, answeredBy: selected.name, allowedDomains: [] }, status: { widgetOn: false } },
    nav: { conversations: { waiting: 0, open: 0 } },
    brain: { ...base.brain, items: [], total: 0 },
    skills: { ...base.skills, items: [] },
    versions: { rows: [], note: "" },
    publish: { version: "", domain: "", changes: "", body: "", qa: "", blocking: "", reason: "" },
    sync: { ...base.sync, title: "No draft to compare", summary: selected.name, changes: [] },
  }
}

export function demoVersion(target: QaTarget): QaVersion {
  const label = target === "live" ? WEBSITE_AGENT.agent.live.version : WEBSITE_AGENT.publish.version
  return { id: "mock-" + label, number: Number(label.slice(1)), target, revision: label }
}

export function demoKnowledge(agentId: string): KnowledgeState {
  const { agent, demo } = demoAssistant(agentId)
  const updated_at = "2026-12-01T00:00:00Z"
  const live = demoVersion("live")
  const draft = demoVersion("draft")
  const items: KnowledgeState["items"] = demo.site ? [{
    id: "opening-hours", revision_id: "hours-1", kind: "faq", title: "When are you open?",
    body: "Every day from 8 am to 5 pm.", questions: [], source: "manual", status: "unchanged",
    in_live: true, in_draft: true, updated_at, updated_by: null, usage_count: 0, category_id: null,
  }] : []
  return {
    agent: { id: agent.id, name: agent.name }, can_write: false, revision: "mock",
    live: demo.site ? { version_id: live.id, number: live.number } : null,
    draft: demo.site ? { version_id: draft.id, number: draft.number, updated_at } : null,
    counts: { total: items.length, new: 0, edited: 0, deleted: 0 }, items,
  }
}

export function demoTests(): TestCatalog {
  const draft = demoVersion("draft")
  return {
    canWrite: false, latest: null,
    target: { target: "draft", versionId: draft.id, versionNumber: draft.number, revision: draft.revision },
    tests: [{ key: "hours", origin: "owner", question: "Are you open on Sunday?", expectation: "Give the Sunday opening hours." }],
  }
}
