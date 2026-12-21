// Draft CRUD for knowledge items. Reads go through the signed-in member's RLS
// client; every write goes through save_website_agent_knowledge, which wraps
// the existing revision-checked save_website_agent_draft transaction (the same
// path MCP sync, bundle import and lessons use). A draft that does not exist
// yet is created from the live version by that first write.
//
// Optimistic concurrency: every state carries `revision` (the draft's revision,
// or `live:<id>` when there is no draft). A write must echo it; a stale token,
// or a race the transaction catches, answers 409 with the fresh state.

import { randomUUID } from "node:crypto"
import type { Json } from "@rr/db"
import type { Caller, Db } from "../../connect/server"
import { asSnapshot, emptySnapshot } from "../../mcp/snapshot"
import type { BrainRevision, Snapshot } from "../../mcp/types"
import {
  buildState,
  categoryOfLineage,
  checkInput,
  findInDraft,
  inputOf,
  KnowledgeError,
  planCreate,
  planDelete,
  planRestore,
  planUpdate,
  revisionToken,
  toItem,
  type DraftEdit,
  type KnowledgeRow,
} from "./items"
import type { KnowledgeItem, KnowledgeState } from "./types"

export type Scope = { workspaceId: string; agentId: string }
export type Actor = { id: string; name: string }

export type Loaded = {
  agent: { id: string; name: string; persona: string; live_version_id: string | null }
  live: { version_id: string; number: number; snapshot: Snapshot } | null
  draft: { version_id: string; number: number; revision: string; updated_at: string; snapshot: Snapshot } | null
  /** Every row the live version or the draft references. */
  rows: Map<string, KnowledgeRow>
  canWrite: boolean
}

export type SaveRequest = {
  liveVersionId: string | null
  draftRevision: string | null
  snapshot: Snapshot
  newRows: BrainRevision[]
  actor: Actor
  upload?: { id: string; itemsCreated: number }
}

export type SaveResult =
  | { ok: true; draft: { version_id: string; number: number; revision: string; updated_at: string } }
  | { ok: false; code: "draft_conflict" | "forbidden" | "upload_not_ready" }

/** The database behind the service; tests use an in-memory one. */
export type KnowledgeStore = {
  load(scope: Scope): Promise<Loaded>
  save(scope: Scope, request: SaveRequest): Promise<SaveResult>
}

const ROW_COLUMNS = "id, website_lineage_id, title, body, kind, tags, asks, applies_to, status, source_ref, version, source, created_at, created_by, use_count, category_id"

export function supabaseKnowledgeStore(caller: Caller, admin: Db | null): KnowledgeStore {
  const client = caller.client
  return {
    async load({ workspaceId, agentId }) {
      const { data: agent, error: agentError } = await client.from("website_agents")
        .select("id, name, persona, live_version_id").eq("workspace_id", workspaceId).eq("id", agentId).maybeSingle()
      if (agentError) throw new Error("Website agent lookup failed")
      if (!agent) throw new KnowledgeError("agent_not_found", 404)

      const versions = () => client.from("website_agent_versions")
        .select("id, number, revision, updated_at, snapshot").eq("workspace_id", workspaceId).eq("agent_id", agentId)
      const [draft, live, member] = await Promise.all([
        versions().eq("state", "draft").maybeSingle(),
        agent.live_version_id ? versions().eq("id", agent.live_version_id).maybeSingle() : null,
        client.from("members").select("role").eq("workspace_id", workspaceId).eq("user_id", caller.user.id).maybeSingle(),
      ])
      if (draft.error || live?.error || member.error) throw new Error("Knowledge lookup failed")

      const loaded: Loaded = {
        agent,
        live: live?.data
          ? { version_id: live.data.id, number: live.data.number, snapshot: asSnapshot(live.data.snapshot, agent.persona) }
          : null,
        draft: draft.data
          ? {
            version_id: draft.data.id, number: draft.data.number, revision: draft.data.revision,
            updated_at: draft.data.updated_at, snapshot: asSnapshot(draft.data.snapshot, agent.persona),
          }
          : null,
        rows: new Map(),
        canWrite: !!member.data && ["owner", "admin", "member"].includes(member.data.role),
      }
      const ids = [...new Set([...(loaded.live?.snapshot.brain_item_ids ?? []), ...(loaded.draft?.snapshot.brain_item_ids ?? [])])]
        .filter((id) => /^[0-9a-f-]{36}$/i.test(id))
      for (let start = 0; start < ids.length; start += 100) {
        const { data, error } = await client.from("brain_items").select(ROW_COLUMNS)
          .eq("workspace_id", workspaceId).eq("agent_id", agentId).in("id", ids.slice(start, start + 100))
        if (error) throw new Error("Knowledge lookup failed")
        for (const row of data ?? []) loaded.rows.set(row.id, row)
      }
      return loaded
    },

    async save({ workspaceId, agentId }, request) {
      if (!admin) throw new Error("Knowledge service is not configured")
      const saved = await admin.rpc("save_website_agent_knowledge", {
        p_workspace_id: workspaceId,
        p_agent_id: agentId,
        p_actor_id: request.actor.id,
        p_actor_name: request.actor.name,
        p_live_version_id: request.liveVersionId,
        p_draft_revision: request.draftRevision,
        p_snapshot: request.snapshot as unknown as Json,
        p_brain_revisions: request.newRows as unknown as Json,
        p_upload_id: request.upload?.id ?? null,
        p_items_created: request.upload?.itemsCreated ?? 0,
      }).single()
      if (saved.error?.code === "40001") return { ok: false, code: "draft_conflict" }
      if (saved.error?.code === "42501") return { ok: false, code: "forbidden" }
      if (saved.error?.code === "P0009") return { ok: false, code: "upload_not_ready" }
      if (saved.error || !saved.data) throw new Error("Knowledge draft write failed")
      const row = saved.data
      return { ok: true, draft: { version_id: row.id, number: row.number, revision: row.revision, updated_at: row.updated_at } }
    },
  }
}

export function stateOf(loaded: Loaded): KnowledgeState {
  return buildState({ agent: loaded.agent, live: loaded.live, draft: loaded.draft, rows: loaded.rows, canWrite: loaded.canWrite })
}

export async function listKnowledge(store: KnowledgeStore, scope: Scope): Promise<KnowledgeState> {
  return stateOf(await store.load(scope))
}

export type ItemDetail = {
  item: KnowledgeItem
  /** The live version of this item when the draft changed or deleted it; null otherwise. */
  live: KnowledgeItem | null
  revision: string
  can_write: boolean
}

export async function getKnowledgeItem(store: KnowledgeStore, scope: Scope, id: string): Promise<ItemDetail> {
  const loaded = await store.load(scope)
  const state = stateOf(loaded)
  const item = state.items.find((entry) => entry.id === id)
  if (!item) throw new KnowledgeError("item_not_found", 404)
  const liveRow = loaded.live ? findInDraft(loaded.live.snapshot, loaded.rows, id) : undefined
  const live = liveRow && liveRow.id !== item.revision_id ? toItem(liveRow, "unchanged", true, false) : null
  return { item, live, revision: state.revision, can_write: state.can_write }
}

export type WriteResult = {
  /** The item after the write; null after a delete of an item that was never live. */
  item: KnowledgeItem | null
  revision: string
  draft: KnowledgeState["draft"]
  counts: KnowledgeState["counts"]
  /** Prompt-injection patterns found in the text (saved anyway, for review). */
  warnings: string[]
  /** False when the request changed nothing (no write, same revision). */
  changed: boolean
}

type Planner = (base: Snapshot, loaded: Loaded) => DraftEdit | null

/** Run one draft edit against the exact revision the browser saw. `itemId` names the answer when nothing changed. */
export async function writeDraft(
  store: KnowledgeStore,
  scope: Scope,
  actor: Actor,
  expectedRevision: string,
  plan: Planner,
  options: { warnings?: string[]; itemId?: string; upload?: { id: string; itemsCreated: number } } = {},
): Promise<WriteResult> {
  const loaded = await store.load(scope)
  if (!loaded.canWrite) throw new KnowledgeError("forbidden", 403)
  if (revisionToken(loaded.agent.live_version_id, loaded.draft) !== expectedRevision) {
    throw new KnowledgeError("draft_conflict", 409, { state: stateOf(loaded) })
  }

  const base = loaded.draft?.snapshot ?? loaded.live?.snapshot ?? emptySnapshot(loaded.agent.persona)
  const edit = plan(base, loaded)
  const result = (state: KnowledgeState, changed: boolean): WriteResult => {
    const itemId = edit?.itemId ?? options.itemId ?? null
    return {
      item: itemId ? state.items.find((entry) => entry.id === itemId) ?? null : null,
      revision: state.revision,
      draft: state.draft,
      counts: state.counts,
      warnings: options.warnings ?? [],
      changed,
    }
  }
  if (!edit) return result(stateOf(loaded), false)

  const saved = await store.save(scope, {
    liveVersionId: loaded.agent.live_version_id,
    draftRevision: loaded.draft?.revision ?? null,
    snapshot: edit.snapshot,
    newRows: edit.newRows,
    actor,
    upload: options.upload,
  })
  if (!saved.ok) {
    if (saved.code === "forbidden") throw new KnowledgeError("forbidden", 403)
    if (saved.code === "upload_not_ready") throw new KnowledgeError("upload_not_ready", 409)
    throw new KnowledgeError("draft_conflict", 409, { state: stateOf(await store.load(scope)) })
  }

  const now = new Date().toISOString()
  const rows = new Map(loaded.rows)
  for (const row of edit.newRows) {
    // The database files a new revision under its lineage's category (trigger); mirror that here.
    const lineage = row.website_lineage_id ?? row.id
    rows.set(row.id, { ...row, source: "rr", created_at: now, created_by: actor.name, use_count: 0, category_id: categoryOfLineage(loaded.rows, lineage) })
  }
  return result(stateOf({ ...loaded, rows, draft: { ...saved.draft, snapshot: edit.snapshot } }), true)
}

export async function createKnowledgeItem(store: KnowledgeStore, scope: Scope, actor: Actor, revision: string, raw: unknown) {
  const { input, warnings } = checkInput(raw)
  return writeDraft(store, scope, actor, revision, (base) => planCreate(base, input, randomUUID()), { warnings })
}

export async function updateKnowledgeItem(store: KnowledgeStore, scope: Scope, actor: Actor, revision: string, id: string, raw: unknown) {
  let warnings: string[] = []
  const result = await writeDraft(store, scope, actor, revision, (base, loaded) => {
    const existing = findInDraft(base, loaded.rows, id)
    if (!existing) throw new KnowledgeError("item_not_found", 404)
    const checked = checkInput(raw, inputOf(existing))
    warnings = checked.warnings
    return planUpdate(base, loaded.rows, id, checked.input, randomUUID())
  }, { itemId: id })
  return { ...result, warnings }
}

export async function deleteKnowledgeItem(store: KnowledgeStore, scope: Scope, actor: Actor, revision: string, id: string) {
  return writeDraft(store, scope, actor, revision, (base, loaded) => planDelete(base, loaded.rows, id))
}

export async function restoreKnowledgeItem(store: KnowledgeStore, scope: Scope, actor: Actor, revision: string, id: string) {
  return writeDraft(store, scope, actor, revision,
    (base, loaded) => planRestore(base, loaded.live?.snapshot ?? null, loaded.rows, id), { itemId: id })
}
