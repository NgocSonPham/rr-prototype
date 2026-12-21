// Types shared by the website-agent MCP server, its Supabase store and the
// API route. A draft version is the unit MCP clients write: the live version
// only changes when a person publishes in the app.

import type { Database } from "@rr/db"
import type { Behaviour } from "../website-agent/behaviour/types"

/** The workspace and token a call runs as. */
export type Principal = {
  tokenId: string
  /** Token label, used for `mcp:<client>` on drafts and call logs. */
  tokenName: string
  workspaceId: string
  /** Null = every agent in the workspace; otherwise the token is scoped to one. */
  agentId: string | null
}

/**
 * What a version snapshot holds. Mirrors the column comment in
 * supabase/migrations/20261211120000_website_agent_schema.sql:
 * { "persona": "...", "skills": [...], "brain_item_ids": [...] }.
 */
/**
 * `deferred` marks a skill the template names but has not configured yet.
 * `off` is a rule the owner switched off in the Behaviour tab. The reply
 * engine skips both.
 */
export type Skill = { name: string; markdown: string; deferred?: boolean; off?: boolean }

export type Snapshot = {
  persona: string
  skills: Skill[]
  brain_item_ids: string[]
  /** Behaviour tab settings (tone, language, handoff); absent on older versions. */
  behaviour?: Behaviour
}

export type AgentSummary = {
  id: string
  name: string
  updated_at: string
  live: { version_id: string; number: number; published_at: string | null } | null
  draft: { version_id: string; number: number; updated_at: string; source: string } | null
}

export type BrainIndexEntry = {
  id: string
  title: string
  kind: string
  status: string
  tags: string[]
  asks: string[]
  summary: string
  updated_at: string
  in_live: boolean
  in_draft: boolean
}

export type VersionDetail = {
  version_id: string
  revision: string
  number: number
  source: string
  updated_at: string
  published_at: string | null
  snapshot: Snapshot
}

export type AgentDetail = {
  agent: { id: string; name: string; persona: string }
  live: VersionDetail | null
  draft: VersionDetail | null
  brain: BrainIndexEntry[]
}

export type SkillInput = { name: string; markdown: string }

export type BrainItemInput = {
  id?: string
  title: string
  body: string
  kind?: string
  tags?: string[]
  asks?: string[]
}

export type BrainRevision = Pick<Database["public"]["Tables"]["brain_items"]["Row"],
  "id" | "website_lineage_id" | "title" | "body" | "kind" | "tags" | "asks" | "applies_to" | "status" | "source_ref" | "version"
>

export type SyncInput = {
  agent?: string
  persona?: string
  skills?: SkillInput[]
  brain_items?: BrainItemInput[]
  remove_item_ids?: string[]
}

export type ChangeSet = {
  persona_changed: boolean
  skills_added: string[]
  skills_removed: string[]
  skills_changed: string[]
  brain_added: string[]
  brain_changed: { before_id: string; after_id: string }[]
  brain_removed: string[]
}

export type SyncResult = {
  agent: { id: string; name: string }
  version_id: string
  version: number
  state: "draft"
  /** True when this sync opened the draft; false when it updated the open one. */
  created: boolean
  source: string
  skills: string[]
  brain_item_ids: string[]
  changes: ChangeSet
  /** Prompt-injection patterns found in the pushed text (never rejected). */
  warnings: string[]
}

export type DraftStatus = {
  agent: { id: string; name: string }
  live: { version_id: string; number: number; published_at: string | null } | null
  draft: { version_id: string; number: number; source: string; updated_at: string } | null
  changes: ChangeSet | null
  brain_titles: Record<string, string>
}

export type CallLogEntry = {
  principal: Principal
  tool: string
  status: "ok" | "error" | "denied"
  request: unknown
  response?: unknown
  error?: string
  durationMs?: number
  /** The agent the call touched, when one was resolved. */
  agentId?: string | null
}
