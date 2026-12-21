// Supabase implementation of the website-agent MCP store. The API route uses
// the service role (never a user key); visitors and MCP clients never see a
// Supabase credential.
//
import type { SupabaseClient } from "@supabase/supabase-js"
import { randomUUID } from "node:crypto"
import type { Database, Json } from "@rr/db"
import { McpToolError } from "./errors"
import { asSnapshot, cloneSnapshot, diffSnapshots, emptySnapshot, itemSummary, putBrainId, putSkill, removeBrainIds } from "./snapshot"
import type {
  AgentDetail,
  AgentSummary,
  BrainIndexEntry,
  BrainItemInput,
  BrainRevision,
  CallLogEntry,
  DraftStatus,
  Principal,
  SyncInput,
  SyncResult,
  VersionDetail,
} from "./types"
import { DEFAULT_BRAIN_KIND, validateSyncInput } from "./validation"

type Client = SupabaseClient<Database>
type AgentRow = { id: string; name: string; persona: string; live_version_id: string | null }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Everything the MCP tool handlers need. Tests swap in an in-memory store. */
export type McpStore = {
  listAgents(principal: Principal): Promise<AgentSummary[]>
  getAgent(principal: Principal, agentRef?: string): Promise<AgentDetail>
  getDraftStatus(principal: Principal, agentRef?: string): Promise<DraftStatus>
  syncAgent(principal: Principal, input: SyncInput): Promise<SyncResult>
  /** sync_agent calls logged as ok for this token in the window. */
  countRecentWrites(principal: Principal, since: Date): Promise<number>
  logCall(entry: CallLogEntry): Promise<void>
}

function fail(code: string, message: string, denied = false): never {
  throw new McpToolError(code, message, denied)
}

/** Id or exact name, scoped to the token. */
async function findAgent(client: Client, principal: Principal, ref?: string): Promise<AgentRow> {
  const column = "id, name, persona, live_version_id"
  const resolve = async (match: string | null): Promise<AgentRow[]> => {
    let query = client.from("website_agents").select(column).eq("workspace_id", principal.workspaceId)
    if (principal.agentId) query = query.eq("id", principal.agentId)
    if (match) query = UUID.test(match) ? query.eq("id", match) : query.eq("name", match)
    const { data, error } = await query.order("updated_at", { ascending: false }).limit(2)
    if (error) fail("database_error", error.message)
    return (data ?? []) as AgentRow[]
  }

  const rows = await resolve(ref ?? null)
  if (rows.length > 1) fail("agent_ambiguous", `more than one agent is named "${ref}"; pass its id`)
  if (rows.length === 1) return rows[0]

  if (ref) {
    if (principal.agentId) {
      // Distinguish "wrong agent" from "does not exist" for the audit log.
      const outside = await client
        .from("website_agents")
        .select("id")
        .eq("workspace_id", principal.workspaceId)
        .eq(UUID.test(ref) ? "id" : "name", ref)
        .maybeSingle()
      if (outside.data) fail("agent_out_of_scope", "this token is not allowed to use that agent", true)
    }
    fail("agent_not_found", `no website agent "${ref}" in this workspace`)
  }

  if (principal.agentId) fail("agent_not_found", "the token's agent no longer exists", true)
  const all = await resolve(null)
  if (all.length === 0) fail("agent_not_found", "this workspace has no website agent")
  if (all.length > 1) fail("agent_required", "pass `agent` (id or name); this workspace has more than one")
  return all[0]
}

async function maybeVersion(client: Client, workspaceId: string, agentId: string, versionId: string | null, persona: string): Promise<VersionDetail | null> {
  if (!versionId) return null
  const { data, error } = await client
    .from("website_agent_versions")
    .select("id, number, source, published_at, updated_at, snapshot, revision")
    .eq("workspace_id", workspaceId)
    .eq("agent_id", agentId)
    .eq("id", versionId)
    .maybeSingle()
  if (error) fail("database_error", error.message)
  if (!data) return null
  return {
    version_id: data.id,
    revision: data.revision,
    number: data.number,
    source: data.source,
    updated_at: data.updated_at,
    published_at: data.published_at,
    snapshot: asSnapshot(data.snapshot, persona),
  }
}

async function openDraft(client: Client, workspaceId: string, agentId: string, persona: string): Promise<VersionDetail | null> {
  const { data, error } = await client
    .from("website_agent_versions")
    .select("id, number, source, published_at, updated_at, snapshot, revision")
    .eq("workspace_id", workspaceId)
    .eq("agent_id", agentId)
    .eq("state", "draft")
    .maybeSingle()
  if (error) fail("database_error", error.message)
  if (!data) return null
  return {
    version_id: data.id,
    revision: data.revision,
    number: data.number,
    source: data.source,
    updated_at: data.updated_at,
    published_at: data.published_at,
    snapshot: asSnapshot(data.snapshot, persona),
  }
}

export function supabaseStore(client: Client): McpStore {
  return {
    async listAgents(principal) {
      let query = client
        .from("website_agents")
        .select("id, name, updated_at, live_version_id")
        .eq("workspace_id", principal.workspaceId)
        .order("updated_at", { ascending: false })
      if (principal.agentId) query = query.eq("id", principal.agentId)
      const { data, error } = await query
      if (error) fail("database_error", error.message)
      const agents = (data ?? []) as { id: string; name: string; updated_at: string; live_version_id: string | null }[]
      if (agents.length === 0) return []

      const ids = agents.map((agent) => agent.id)
      const liveIds = agents.map((agent) => agent.live_version_id).filter((id): id is string => Boolean(id))
      const [live, drafts] = await Promise.all([
        liveIds.length
          ? client.from("website_agent_versions").select("id, agent_id, number, published_at").eq("workspace_id", principal.workspaceId).in("id", liveIds)
          : Promise.resolve({ data: [], error: null }),
        client
          .from("website_agent_versions")
          .select("id, agent_id, number, updated_at, source")
          .eq("workspace_id", principal.workspaceId)
          .in("agent_id", ids)
          .eq("state", "draft"),
      ])
      if (live.error) fail("database_error", live.error.message)
      if (drafts.error) fail("database_error", drafts.error.message)

      const liveById = new Map((live.data ?? []).map((row) => [row.id, row]))
      const draftByAgent = new Map((drafts.data ?? []).map((row) => [row.agent_id, row]))
      return agents.map((agent) => {
        const liveRow = agent.live_version_id ? liveById.get(agent.live_version_id) : undefined
        const draftRow = draftByAgent.get(agent.id)
        return {
          id: agent.id,
          name: agent.name,
          updated_at: agent.updated_at,
          live: liveRow
            ? { version_id: liveRow.id, number: liveRow.number, published_at: liveRow.published_at }
            : null,
          draft: draftRow
            ? { version_id: draftRow.id, number: draftRow.number, updated_at: draftRow.updated_at, source: draftRow.source }
            : null,
        }
      })
    },

    async getAgent(principal, agentRef) {
      const agent = await findAgent(client, principal, agentRef)
      const [live, draft, brain] = await Promise.all([
        maybeVersion(client, principal.workspaceId, agent.id, agent.live_version_id, agent.persona),
        openDraft(client, principal.workspaceId, agent.id, agent.persona),
        client
          .from("brain_items")
          .select("id, title, kind, status, tags, asks, body, updated_at")
          .eq("workspace_id", principal.workspaceId)
          .eq("agent_id", agent.id)
          .order("updated_at", { ascending: false })
          .limit(500),
      ])
      if (brain.error) fail("database_error", brain.error.message)
      const liveIds = new Set(live?.snapshot.brain_item_ids ?? [])
      const draftIds = new Set(draft?.snapshot.brain_item_ids ?? [])
      const items: BrainIndexEntry[] = (brain.data ?? []).map((row) => ({
        id: row.id,
        title: row.title,
        kind: row.kind,
        status: row.status,
        tags: row.tags,
        asks: row.asks,
        summary: itemSummary(row.body),
        updated_at: row.updated_at,
        in_live: liveIds.has(row.id),
        in_draft: draftIds.has(row.id),
      }))
      return {
        agent: { id: agent.id, name: agent.name, persona: agent.persona },
        live,
        draft,
        brain: items,
      }
    },

    async getDraftStatus(principal, agentRef) {
      const agent = await findAgent(client, principal, agentRef)
      const [live, draft] = await Promise.all([maybeVersion(client, principal.workspaceId, agent.id, agent.live_version_id, agent.persona), openDraft(client, principal.workspaceId, agent.id, agent.persona)])
      const rows = await readBrainRevisions(client, principal.workspaceId, agent.id, [
        ...(live?.snapshot.brain_item_ids ?? []),
        ...(draft?.snapshot.brain_item_ids ?? []),
      ])
      const changes = draft ? diffSnapshots(live?.snapshot ?? null, draft.snapshot, rows) : null
      const ids = [
        ...(changes?.brain_added ?? []),
        ...(changes?.brain_removed ?? []),
        ...(changes?.brain_changed.flatMap(({ before_id, after_id }) => [before_id, after_id]) ?? []),
      ]
      const brainTitles: Record<string, string> = {}
      for (const id of ids) {
        const row = rows.get(id)
        if (row) brainTitles[id] = row.title
      }
      return {
        agent: { id: agent.id, name: agent.name },
        live: live ? { version_id: live.version_id, number: live.number, published_at: live.published_at } : null,
        draft: draft
          ? { version_id: draft.version_id, number: draft.number, source: draft.source, updated_at: draft.updated_at }
          : null,
        changes,
        brain_titles: brainTitles,
      }
    },

    async syncAgent(principal, input) {
      const { errors, warnings: flagged } = validateSyncInput(input)
      if (errors.length) fail("invalid_input", errors.join("; "))

      for (let attempt = 0; attempt < 3; attempt += 1) {
        const saved = await syncDraft(client, principal, input, flagged)
        if (saved) return saved
      }
      fail("draft_conflict", "the website agent changed while syncing; retry the bundle")
    },

    async countRecentWrites(principal, since) {
      const { count, error } = await client
        .from("mcp_calls")
        .select("id", { count: "exact", head: true })
        .eq("token_id", principal.tokenId)
        .eq("tool", "sync_agent")
        .eq("status", "ok")
        .gte("created_at", since.toISOString())
      if (error) fail("database_error", error.message)
      return count ?? 0
    },

    async logCall(entry) {
      const { error } = await client.from("mcp_calls").insert({
        workspace_id: entry.principal.workspaceId,
        token_id: entry.principal.tokenId,
        agent_id: entry.agentId ?? null,
        tool: entry.tool,
        status: entry.status,
        error: entry.error ?? null,
        request: (entry.request ?? {}) as Json,
        response: (entry.response ?? null) as Json | null,
        duration_ms: entry.durationMs ?? null,
      })
      if (error) console.error(`[mcp] failed to log ${entry.tool}: ${error.message}`)
    },
  }
}

export async function readBrainRevisions(client: Client, workspaceId: string, agentId: string, references: string[]) {
  const ids = [...new Set(references.filter((id) => UUID.test(id)))]
  const rows = new Map<string, BrainRevision>()
  // Keep the URL short even if multiple syncs have built up a large brain.
  for (let start = 0; start < ids.length; start += 100) {
    const { data, error } = await client.from("brain_items")
      .select("id, website_lineage_id, title, body, kind, tags, asks, applies_to, status, source_ref, version")
      .eq("workspace_id", workspaceId)
      .eq("agent_id", agentId)
      .in("id", ids.slice(start, start + 100))
    if (error) fail("database_error", error.message)
    for (const row of data ?? []) rows.set(row.id, row)
  }
  return rows
}

function planBrainEdit(item: BrainItemInput, existing: BrainRevision | undefined): BrainRevision {
  const values = {
    title: item.title.trim(),
    body: item.body,
    kind: item.kind ?? existing?.kind ?? DEFAULT_BRAIN_KIND,
    tags: item.tags ?? existing?.tags ?? [],
    asks: item.asks ?? existing?.asks ?? [],
  }
  if (existing && values.title === existing.title && values.body === existing.body && values.kind === existing.kind
    && JSON.stringify(values.tags) === JSON.stringify(existing.tags) && JSON.stringify(values.asks) === JSON.stringify(existing.asks)) {
    return existing
  }
  return {
    id: randomUUID(),
    ...values,
    website_lineage_id: existing?.website_lineage_id ?? existing?.id ?? null,
    applies_to: existing?.applies_to ?? [],
    status: existing?.status ?? "active",
    source_ref: existing?.source_ref ?? null,
    version: (existing?.version ?? 0) + 1,
  }
}

async function syncDraft(client: Client, principal: Principal, input: SyncInput, flagged: string[]): Promise<SyncResult | null> {
  const workspaceId = principal.workspaceId
  const agent = await findAgent(client, principal, input.agent)
  const [live, draft] = await Promise.all([
    maybeVersion(client, workspaceId, agent.id, agent.live_version_id, agent.persona),
    openDraft(client, workspaceId, agent.id, agent.persona),
  ])
  const snapshot = cloneSnapshot(draft?.snapshot ?? live?.snapshot ?? emptySnapshot(agent.persona))
  const rows = await readBrainRevisions(client, workspaceId, agent.id, [
    ...snapshot.brain_item_ids,
    ...(live?.snapshot.brain_item_ids ?? []),
    ...(input.brain_items ?? []).flatMap(({ id }) => id ? [id.toLowerCase()] : []),
    ...(input.remove_item_ids ?? []).map((id) => id.toLowerCase()),
  ])
  const warnings = [...flagged]
  const source = `mcp:${principal.tokenName}`
  const currentByLineage = new Map(snapshot.brain_item_ids.map((id) => [rows.get(id)?.website_lineage_id ?? id, id]))
  const newRows = new Map<string, BrainRevision>()

  if (input.persona !== undefined) snapshot.persona = input.persona
  for (const skill of input.skills ?? []) {
    putSkill(snapshot, { name: skill.name.trim(), markdown: skill.markdown })
  }

  for (const item of input.brain_items ?? []) {
    const referenced = item.id ? rows.get(item.id.toLowerCase()) : undefined
    if (item.id && !referenced) fail("unknown_brain_item", `brain item ${item.id} is not this agent's`)
    const currentId = referenced && currentByLineage.get(referenced.website_lineage_id ?? referenced.id)
    const current = (currentId ? rows.get(currentId) : undefined) ?? referenced
    const edited = planBrainEdit(item, current)
    putBrainId(snapshot, edited.id, currentId)
    currentByLineage.set(edited.website_lineage_id ?? edited.id, edited.id)
    if (edited !== current) {
      rows.set(edited.id, edited)
      newRows.set(edited.id, edited)
    }
  }

  const removeIds = (input.remove_item_ids ?? []).map((ref) => {
    const id = ref.toLowerCase()
    return currentByLineage.get(rows.get(id)?.website_lineage_id ?? id) ?? id
  })
  const remove = removeBrainIds(snapshot, removeIds)
  for (const id of remove.missing) warnings.push(`remove_item_ids: ${id} is not in the open draft or live version`)

  const { data: saved, error } = await client.rpc("save_website_agent_draft", {
    p_workspace_id: workspaceId,
    p_agent_id: agent.id,
    p_live_version_id: agent.live_version_id,
    p_draft_revision: draft?.revision ?? null,
    p_snapshot: snapshot,
    p_source: source,
    p_brain_revisions: snapshot.brain_item_ids.flatMap((id) => {
      const row = newRows.get(id)
      return row ? [row] : []
    }),
  }).single()
  if (error?.code === "40001") return null
  if (error) fail("database_error", error.message)
  if (!saved) fail("database_error", "the draft was not saved")

  return {
    agent: { id: agent.id, name: agent.name },
    version_id: saved.id,
    version: saved.number,
    state: "draft",
    created: !draft,
    source,
    skills: snapshot.skills.map((skill) => skill.name),
    brain_item_ids: snapshot.brain_item_ids,
    changes: diffSnapshots(live?.snapshot ?? null, snapshot, rows),
    warnings,
  }
}
