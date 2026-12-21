// Pure merge plan for a draft import. It is deliberately separate from the
// database so the server-authored preview, the explicit apply and the tests
// all use exactly the same rules:
//
//   * persona replaces the draft's persona when the bundle has one;
//   * a skill upserts by trimmed name and is reported as added/changed/kept;
//   * a Brain item with an id must already belong to this draft, and an edit
//     becomes a new immutable row on the same lineage (the existing model);
//   * an item without an id is a new row in the destination draft.
//
// New row ids are deterministic for (bundle, destination revision), so preview
// and apply agree and a replay cannot invent different identities.

import type { Snapshot } from "../../mcp/types"
import type { BrainRevision, BrainItemInput, SkillInput } from "../../mcp/types"
import { DEFAULT_BRAIN_KIND } from "../../mcp/validation"
import { cloneSnapshot } from "../../mcp/snapshot"
import { createHash } from "node:crypto"
import { deterministicId } from "./ids"

export type ImportConflict = {
  kind: "brain_reference" | "brain_reference_repeated" | "duplicate_title"
  message: string
  /** A blocking conflict prevents apply; the rest are shown and confirmed. */
  blocking: boolean
  id?: string
  title?: string
}

export type PlannedBrainItem = { title: string; kind: string }

export type ImportPlan = {
  snapshot: Snapshot
  newRows: BrainRevision[]
  changes: {
    persona: { changed: boolean }
    skills: { added: string[]; changed: string[]; unchanged: string[] }
    brain: { added: PlannedBrainItem[]; changed: PlannedBrainItem[]; unchanged: number }
  }
  conflicts: ImportConflict[]
  warnings: string[]
  digest: string
}

export type PlanInput = {
  current: Snapshot
  /** The immutable rows the destination draft currently references. */
  rows: ReadonlyMap<string, BrainRevision>
  persona?: string
  skills?: SkillInput[]
  brainItems?: BrainItemInput[]
  /** The exact destination draft revision this plan applies to. */
  revision: string
  bundleDigest: string
  warnings?: string[]
}

function sameList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index])
}

function sameContent(existing: BrainRevision, values: { title: string; body: string; kind: string; tags: string[]; asks: string[] }): boolean {
  return existing.title === values.title
    && existing.body === values.body
    && existing.kind === values.kind
    && sameList(existing.tags, values.tags)
    && sameList(existing.asks, values.asks)
}

/** Hash of everything apply will write, so an apply can name the preview it confirms. */
function planDigest(input: PlanInput, snapshot: Snapshot, newRows: BrainRevision[]): string {
  const payload = {
    revision: input.revision,
    bundle: input.bundleDigest,
    persona: snapshot.persona,
    skills: snapshot.skills.map(({ name, markdown }) => ({ name, markdown })),
    brain_item_ids: snapshot.brain_item_ids,
    new_rows: newRows.map(({ id, website_lineage_id, title, body, kind, tags, asks, version }) => ({
      id, website_lineage_id, title, body, kind, tags, asks, version,
    })),
  }
  return createHash("sha256").update(JSON.stringify(payload), "utf8").digest("hex")
}

export function planImport(input: PlanInput): ImportPlan {
  const snapshot = cloneSnapshot(input.current)
  const conflicts: ImportConflict[] = []
  const newRows: BrainRevision[] = []
  const warnings = [...(input.warnings ?? [])]
  const skills = { added: [] as string[], changed: [] as string[], unchanged: [] as string[] }
  const brain = { added: [] as PlannedBrainItem[], changed: [] as PlannedBrainItem[], unchanged: 0 }

  let personaChanged = false
  if (input.persona !== undefined && input.persona !== snapshot.persona) {
    snapshot.persona = input.persona
    personaChanged = true
  }

  for (const skill of input.skills ?? []) {
    const name = skill.name.trim()
    const at = snapshot.skills.findIndex((item) => item.name === name)
    if (at < 0) {
      snapshot.skills.push({ name, markdown: skill.markdown })
      skills.added.push(name)
    } else if (snapshot.skills[at]!.markdown === skill.markdown) {
      skills.unchanged.push(name)
    } else {
      snapshot.skills[at] = { name, markdown: skill.markdown }
      skills.changed.push(name)
    }
  }

  const draftIds = new Set(snapshot.brain_item_ids)
  const titles = new Set<string>()
  for (const [id, row] of input.rows) if (draftIds.has(id)) titles.add(row.title)
  const referenced = new Set<string>()

  for (const [index, item] of (input.brainItems ?? []).entries()) {
    const values = {
      title: item.title.trim(),
      body: item.body,
      kind: item.kind ?? DEFAULT_BRAIN_KIND,
      tags: item.tags ?? [],
      asks: item.asks ?? [],
    }

    if (item.id !== undefined) {
      const id = item.id.toLowerCase()
      const existing = input.rows.get(id)
      if (!existing || !draftIds.has(id)) {
        conflicts.push({
          kind: "brain_reference",
          blocking: true,
          id,
          message: `Brain item ${id} is not part of the destination draft, so it cannot be referenced.`,
        })
        continue
      }
      if (referenced.has(id)) {
        conflicts.push({
          kind: "brain_reference_repeated",
          blocking: true,
          id,
          message: `Brain item ${id} appears more than once in the bundle.`,
        })
        continue
      }
      referenced.add(id)
      if (sameContent(existing, values)) {
        brain.unchanged += 1
        continue
      }
      const newId = deterministicId([`import`, input.bundleDigest, input.revision, "brain", id].join("\u0000"))
      const row: BrainRevision = {
        id: newId,
        website_lineage_id: existing.website_lineage_id ?? existing.id,
        ...values,
        applies_to: existing.applies_to ?? [],
        status: existing.status ?? "active",
        source_ref: existing.source_ref ?? null,
        version: (existing.version ?? 0) + 1,
      }
      const at = snapshot.brain_item_ids.indexOf(id)
      if (at >= 0) snapshot.brain_item_ids[at] = newId
      else snapshot.brain_item_ids.push(newId)
      newRows.push(row)
      brain.changed.push({ title: values.title, kind: values.kind })
      continue
    }

    const newId = deterministicId([`import`, input.bundleDigest, input.revision, "new", String(index)].join("\u0000"))
    const row: BrainRevision = {
      id: newId,
      website_lineage_id: newId,
      ...values,
      applies_to: [],
      status: "active",
      source_ref: null,
      version: 1,
    }
    if (!snapshot.brain_item_ids.includes(newId)) snapshot.brain_item_ids.push(newId)
    newRows.push(row)
    brain.added.push({ title: values.title, kind: values.kind })
    if (titles.has(values.title)) {
      conflicts.push({
        kind: "duplicate_title",
        blocking: false,
        title: values.title,
        message: `A draft item already uses the title "${values.title}"; this bundle adds a second item.`,
      })
    }
    titles.add(values.title)
  }

  return {
    snapshot,
    newRows,
    changes: {
      persona: { changed: personaChanged },
      skills,
      brain,
    },
    conflicts,
    warnings,
    digest: planDigest(input, snapshot, newRows),
  }
}