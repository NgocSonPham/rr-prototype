// An in-memory KnowledgeStore with the same revision rules as
// save_website_agent_draft: the write is refused (draft_conflict) when the
// live pointer or the draft revision moved since the caller read them.

import { randomUUID } from "node:crypto"
import type { Snapshot } from "../../mcp/types"
import type { KnowledgeRow } from "./items"
import type { KnowledgeStore, Loaded, SaveRequest } from "./service"

export type MemoryState = {
  agent: Loaded["agent"]
  live: Loaded["live"]
  draft: Loaded["draft"]
  rows: Map<string, KnowledgeRow>
  canWrite: boolean
  saves: SaveRequest[]
  /** Called inside save before the check, to simulate a concurrent writer. */
  beforeSave?: () => void
  uploadReady?: boolean
}

export function row(id: string, values: Partial<KnowledgeRow> = {}): KnowledgeRow {
  return {
    id,
    website_lineage_id: id,
    title: `Title ${id.slice(0, 4)}`,
    body: `Body ${id.slice(0, 4)}`,
    kind: "fact",
    tags: [],
    asks: [],
    applies_to: [],
    status: "active",
    source_ref: null,
    version: 1,
    source: "rr",
    created_at: "2026-12-13T08:00:00.000Z",
    created_by: "Sonny",
    use_count: 0,
    ...values,
  }
}

export function memoryState(liveRows: KnowledgeRow[], options: { draft?: Snapshot; canWrite?: boolean } = {}): MemoryState {
  const rows = new Map(liveRows.map((entry) => [entry.id, entry]))
  const liveId = randomUUID()
  return {
    agent: { id: randomUUID(), name: "Coco", persona: "Persona", live_version_id: liveId },
    live: { version_id: liveId, number: 1, snapshot: { persona: "Persona", skills: [], brain_item_ids: liveRows.map((entry) => entry.id) } },
    draft: options.draft
      ? { version_id: randomUUID(), number: 2, revision: randomUUID(), updated_at: "2026-12-13T08:00:00.000Z", snapshot: options.draft }
      : null,
    rows,
    canWrite: options.canWrite ?? true,
    saves: [],
  }
}

export function memoryStore(state: MemoryState): KnowledgeStore {
  return {
    async load() {
      return {
        agent: { ...state.agent },
        live: state.live && { ...state.live, snapshot: structuredClone(state.live.snapshot) },
        draft: state.draft && { ...state.draft, snapshot: structuredClone(state.draft.snapshot) },
        rows: new Map(state.rows),
        canWrite: state.canWrite,
      }
    },
    async save(_scope, request) {
      state.beforeSave?.()
      if (!state.canWrite) return { ok: false, code: "forbidden" }
      if (state.agent.live_version_id !== request.liveVersionId || (state.draft?.revision ?? null) !== request.draftRevision) {
        return { ok: false, code: "draft_conflict" }
      }
      if (request.upload && !state.uploadReady) return { ok: false, code: "upload_not_ready" }
      if (request.upload) state.uploadReady = false
      state.saves.push(request)
      for (const entry of request.newRows) {
        state.rows.set(entry.id, { ...entry, source: "rr", created_at: new Date().toISOString(), created_by: request.actor.name, use_count: 0 })
      }
      state.draft = {
        version_id: state.draft?.version_id ?? randomUUID(),
        number: state.draft?.number ?? 2,
        revision: randomUUID(),
        updated_at: new Date().toISOString(),
        snapshot: structuredClone(request.snapshot),
      }
      const { version_id, number, revision, updated_at } = state.draft
      return { ok: true, draft: { version_id, number, revision, updated_at } }
    },
  }
}
