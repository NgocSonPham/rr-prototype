// Pure rules of the Knowledge tab: how a Brain row reads as a knowledge item,
// how the draft compares with the live version, and how a create, edit,
// delete or restore changes the draft snapshot. No database here, so the
// service, the import accept and the tests share exactly these rules.
//
// Storage mapping (no schema change to brain_items):
//   kind faq/product/policy  -> brain kind of the same name
//   kind page                -> brain kind "fact" + tag "kb:page"
//   kind note                -> brain kind "fact" (other brain kinds read as note)
//   questions                -> brain `asks` (weighted highest by retrieval)
//   source                   -> brain `source_ref` ("import:<upload id>", "url",
//                               "mcp"), else derived from the row's `source`

import { cloneSnapshot } from "../../mcp/snapshot"
import type { BrainRevision, Snapshot } from "../../mcp/types"
import { validateSyncInput } from "../../mcp/validation"
import {
  KNOWLEDGE_KINDS,
  KNOWLEDGE_LIMITS,
  type KnowledgeInput,
  type KnowledgeItem,
  type KnowledgeKind,
  type KnowledgeSource,
  type KnowledgeState,
  type KnowledgeStatus,
} from "./types"

export class KnowledgeError extends Error {
  constructor(readonly code: string, readonly status: number, readonly details?: Record<string, unknown>) {
    super(code)
  }
}

/** A Brain row with the metadata the Knowledge tab shows. */
export type KnowledgeRow = BrainRevision & {
  source: string
  created_at: string
  created_by: string | null
  use_count: number
  /** The lineage's category (organisation only; set_knowledge_category, inherited by new revisions). */
  category_id?: string | null
}

export const PAGE_TAG = "kb:page"
const DIRECT_KINDS: readonly string[] = ["faq", "product", "policy"]

export function lineageOf(row: Pick<BrainRevision, "id" | "website_lineage_id">): string {
  return row.website_lineage_id ?? row.id
}

export function kindOf(row: Pick<BrainRevision, "kind" | "tags">): KnowledgeKind {
  if (DIRECT_KINDS.includes(row.kind)) return row.kind as KnowledgeKind
  return row.tags.includes(PAGE_TAG) ? "page" : "note"
}

/** The brain kind and tags for a knowledge kind; an unchanged kind keeps the row's own. */
export function storedKind(kind: KnowledgeKind, existing?: Pick<BrainRevision, "kind" | "tags">): { kind: string; tags: string[] } {
  if (existing && kindOf(existing) === kind) return { kind: existing.kind, tags: [...existing.tags] }
  const tags = (existing?.tags ?? []).filter((tag) => tag !== PAGE_TAG)
  if (DIRECT_KINDS.includes(kind)) return { kind, tags }
  return { kind: "fact", tags: kind === "page" ? [...tags, PAGE_TAG] : tags }
}

export function sourceOf(row: Pick<KnowledgeRow, "source" | "source_ref">): KnowledgeSource {
  const ref = row.source_ref ?? ""
  if (/^import:[0-9a-f-]{36}$/i.test(ref)) return ref as KnowledgeSource
  if (ref === "url" || /^https?:\/\//i.test(ref)) return "url"
  if (ref === "mcp" || row.source.startsWith("mcp:")) return "mcp"
  return "manual"
}

/** The origin a new revision keeps, so an edited MCP or imported item still says where it came from. */
export function carriedSourceRef(row: Pick<KnowledgeRow, "source" | "source_ref">): string | null {
  return row.source_ref ?? (row.source.startsWith("mcp:") ? "mcp" : null)
}

function updatedBy(row: KnowledgeRow): string | null {
  if (row.created_by) return row.created_by
  if (row.source.startsWith("mcp:")) return row.source.slice(4) || null
  return null
}

function sameContent(a: BrainRevision, b: BrainRevision): boolean {
  return a.title === b.title && a.body === b.body && a.kind === b.kind && a.status === b.status
    && JSON.stringify(a.tags) === JSON.stringify(b.tags) && JSON.stringify(a.asks) === JSON.stringify(b.asks)
}

export function toItem(row: KnowledgeRow, status: KnowledgeStatus, inLive: boolean, inDraft: boolean): KnowledgeItem {
  return {
    id: lineageOf(row),
    revision_id: row.id,
    kind: kindOf(row),
    title: row.title,
    body: row.body,
    questions: [...row.asks],
    source: sourceOf(row),
    status,
    in_live: inLive,
    in_draft: inDraft,
    updated_at: row.created_at,
    updated_by: updatedBy(row),
    usage_count: row.use_count ?? 0,
    category_id: row.category_id ?? null,
  }
}

/** The token a write must echo. A draft has its own revision; without one, the live pointer stands in. */
export function revisionToken(liveVersionId: string | null, draft: { revision: string } | null): string {
  return draft ? draft.revision : `live:${liveVersionId ?? "none"}`
}

export type StateInput = {
  agent: { id: string; name: string; live_version_id: string | null }
  live: { version_id: string; number: number; snapshot: Snapshot } | null
  draft: { version_id: string; number: number; revision: string; updated_at: string; snapshot: Snapshot } | null
  rows: ReadonlyMap<string, KnowledgeRow>
  canWrite: boolean
}

/** Every item of the draft (or of the live version when there is no draft), plus live items the draft deleted. */
export function buildState(input: StateInput): KnowledgeState {
  const liveIds = input.live?.snapshot.brain_item_ids ?? []
  const current = input.draft?.snapshot.brain_item_ids ?? liveIds
  const liveByLineage = new Map<string, KnowledgeRow>()
  for (const id of liveIds) {
    const row = input.rows.get(id)
    if (row) liveByLineage.set(lineageOf(row), row)
  }
  const items: KnowledgeItem[] = []
  const seen = new Set<string>()
  for (const id of current) {
    const row = input.rows.get(id)
    if (!row) continue
    const lineage = lineageOf(row)
    if (seen.has(lineage)) continue
    seen.add(lineage)
    const live = liveByLineage.get(lineage)
    const status: KnowledgeStatus = !input.draft ? "unchanged"
      : !live ? "new"
      : live.id !== row.id && !sameContent(live, row) ? "edited"
      : "unchanged"
    items.push(toItem(row, status, Boolean(live), true))
  }
  for (const [lineage, row] of liveByLineage) {
    if (!seen.has(lineage)) items.push(toItem(row, "deleted", true, false))
  }
  const count = (status: KnowledgeStatus) => items.filter((item) => item.status === status).length
  return {
    agent: { id: input.agent.id, name: input.agent.name },
    live: input.live ? { version_id: input.live.version_id, number: input.live.number } : null,
    draft: input.draft
      ? { version_id: input.draft.version_id, number: input.draft.number, updated_at: input.draft.updated_at }
      : null,
    revision: revisionToken(input.agent.live_version_id, input.draft),
    can_write: input.canWrite,
    counts: { total: items.length - count("deleted"), new: count("new"), edited: count("edited"), deleted: count("deleted") },
    items,
  }
}

// --- input ---------------------------------------------------------------------------

export type CheckedInput = { input: KnowledgeInput; warnings: string[] }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/** Normalise questions: trimmed, non-empty, de-duplicated (case-insensitive). */
export function cleanQuestions(values: string[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const value of values) {
    const text = value.replace(/\s+/g, " ").trim()
    const key = text.toLowerCase()
    if (!text || seen.has(key)) continue
    seen.add(key)
    out.push(text)
  }
  return out
}

/**
 * Check one item from the browser. `base` fills fields a partial update leaves
 * out. Size and shape errors are collected together; prompt-injection matches
 * only warn, the same as an MCP sync, because a person reviews the draft.
 */
export function checkInput(raw: unknown, base?: KnowledgeInput): CheckedInput {
  if (!isRecord(raw)) throw new KnowledgeError("invalid_item", 400, { errors: ["item must be an object"] })
  const errors: string[] = []
  const pick = <K extends keyof KnowledgeInput>(key: K): unknown => (key in raw ? raw[key] : base?.[key])
  const kind = pick("kind")
  const title = pick("title")
  const body = pick("body")
  const questions = pick("questions") ?? []
  for (const key of Object.keys(raw)) {
    if (!["kind", "title", "body", "questions"].includes(key)) errors.push(`item may not contain "${key}"`)
  }
  if (typeof kind !== "string" || !(KNOWLEDGE_KINDS as readonly string[]).includes(kind)) {
    errors.push(`kind must be one of: ${KNOWLEDGE_KINDS.join(", ")}`)
  }
  const cleanTitle = typeof title === "string" ? title.replace(/\s+/g, " ").trim() : ""
  if (!cleanTitle) errors.push("title is required")
  else if (cleanTitle.length > KNOWLEDGE_LIMITS.title) errors.push(`title is longer than ${KNOWLEDGE_LIMITS.title} characters`)
  const cleanBody = typeof body === "string" ? body.replace(/\r\n?/g, "\n").trim() : ""
  if (!cleanBody) errors.push("body is required")
  else if (cleanBody.length > KNOWLEDGE_LIMITS.body) errors.push(`body is longer than ${KNOWLEDGE_LIMITS.body} characters`)
  let cleanAsks: string[] = []
  if (!Array.isArray(questions) || questions.some((entry) => typeof entry !== "string")) {
    errors.push("questions must be an array of strings")
  } else {
    cleanAsks = cleanQuestions(questions as string[])
    if (cleanAsks.length > KNOWLEDGE_LIMITS.questions) errors.push(`more than ${KNOWLEDGE_LIMITS.questions} questions`)
    if (cleanAsks.some((entry) => entry.length > KNOWLEDGE_LIMITS.question)) {
      errors.push(`a question is longer than ${KNOWLEDGE_LIMITS.question} characters`)
    }
  }
  if (errors.length) throw new KnowledgeError("invalid_item", 400, { errors })

  const input: KnowledgeInput = { kind: kind as KnowledgeKind, title: cleanTitle, body: cleanBody, questions: cleanAsks }
  // The MCP authoring validator owns the frontmatter rule and injection signals.
  const checked = validateSyncInput({ brain_items: [{ title: input.title, body: input.body, asks: cleanAsks }] })
  if (checked.errors.length) {
    throw new KnowledgeError("invalid_item", 400, { errors: checked.errors.map((error) => error.replace(/^brain_items\[0\]\.?/, "")) })
  }
  return { input, warnings: checked.warnings.map((warning) => warning.replace(/^brain_items\[0\] /, "")) }
}

export function inputOf(row: BrainRevision): KnowledgeInput {
  return { kind: kindOf(row), title: row.title, body: row.body, questions: [...row.asks] }
}

// --- draft edits ---------------------------------------------------------------------

export type DraftEdit = {
  snapshot: Snapshot
  newRows: BrainRevision[]
  /** The lineage id the edit touched. */
  itemId: string
}

/** A brand-new item at the end of the draft. `newId` is its row and lineage id. */
export function planCreate(base: Snapshot, input: KnowledgeInput, newId: string, sourceRef: string | null = null): DraftEdit {
  const snapshot = cloneSnapshot(base)
  const stored = storedKind(input.kind)
  const row: BrainRevision = {
    id: newId,
    website_lineage_id: newId,
    title: input.title,
    body: input.body,
    kind: stored.kind,
    tags: stored.tags,
    asks: input.questions ?? [],
    applies_to: [],
    status: "active",
    source_ref: sourceRef,
    version: 1,
  }
  snapshot.brain_item_ids.push(newId)
  return { snapshot, newRows: [row], itemId: newId }
}

/** The draft's current row for a lineage, if the draft holds it. */
/** The category a lineage is filed under (any of its rows; they share one). */
export function categoryOfLineage(rows: ReadonlyMap<string, KnowledgeRow>, lineage: string): string | null {
  for (const row of rows.values()) if (lineageOf(row) === lineage && row.category_id) return row.category_id
  return null
}

export function findInDraft(base: Snapshot, rows: ReadonlyMap<string, KnowledgeRow>, lineage: string): KnowledgeRow | undefined {
  for (const id of base.brain_item_ids) {
    const row = rows.get(id)
    if (row && lineageOf(row) === lineage) return row
  }
  return undefined
}

/** A new immutable row on the lineage; null when nothing changed. */
export function planUpdate(
  base: Snapshot,
  rows: ReadonlyMap<string, KnowledgeRow>,
  lineage: string,
  input: KnowledgeInput,
  newId: string,
): DraftEdit | null {
  const existing = findInDraft(base, rows, lineage)
  if (!existing) throw new KnowledgeError("item_not_found", 404)
  const stored = storedKind(input.kind, existing)
  const next: BrainRevision = {
    id: newId,
    website_lineage_id: lineageOf(existing),
    title: input.title,
    body: input.body,
    kind: stored.kind,
    tags: stored.tags,
    asks: input.questions ?? [],
    applies_to: [...existing.applies_to],
    status: existing.status,
    source_ref: carriedSourceRef(existing),
    version: (existing.version ?? 0) + 1,
  }
  if (sameContent(existing, next)) return null
  const snapshot = cloneSnapshot(base)
  snapshot.brain_item_ids[snapshot.brain_item_ids.indexOf(existing.id)] = newId
  return { snapshot, newRows: [next], itemId: lineageOf(existing) }
}

export function planDelete(base: Snapshot, rows: ReadonlyMap<string, KnowledgeRow>, lineage: string): DraftEdit {
  const existing = findInDraft(base, rows, lineage)
  if (!existing) throw new KnowledgeError("item_not_found", 404)
  const snapshot = cloneSnapshot(base)
  snapshot.brain_item_ids = snapshot.brain_item_ids.filter((id) => id !== existing.id)
  return { snapshot, newRows: [], itemId: lineage }
}

/** Put the live revision back: undoes a delete or discards an edit. */
export function planRestore(base: Snapshot, live: Snapshot | null, rows: ReadonlyMap<string, KnowledgeRow>, lineage: string): DraftEdit | null {
  const liveRow = live ? findInDraft(live, rows, lineage) : undefined
  if (!liveRow) throw new KnowledgeError("not_in_live", 409)
  const current = findInDraft(base, rows, lineage)
  if (current?.id === liveRow.id) return null
  const snapshot = cloneSnapshot(base)
  if (current) snapshot.brain_item_ids[snapshot.brain_item_ids.indexOf(current.id)] = liveRow.id
  else snapshot.brain_item_ids.push(liveRow.id)
  return { snapshot, newRows: [], itemId: lineage }
}
