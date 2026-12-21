import { describe, expect, it } from "vitest"
import type { BrainRevision, Snapshot } from "../../mcp/types"
import { planImport } from "./plan"

const REVISION = "33333333-3333-4333-8333-333333333333"
const EXISTING = "44444444-4444-4444-8444-444444444444"
const BUNDLE = "a".repeat(64)

function row(id: string, overrides: Partial<BrainRevision> = {}): BrainRevision {
  return {
    id,
    website_lineage_id: id,
    title: "Opening hours",
    body: "Monday to Friday.",
    kind: "faq",
    tags: ["hours"],
    asks: ["when open"],
    applies_to: [],
    status: "active",
    source_ref: null,
    version: 1,
    ...overrides,
  }
}

function currentSnapshot(): Snapshot {
  return {
    persona: "Old persona",
    skills: [
      { name: "book-consultation", markdown: "old" },
      { name: "keep-me", markdown: "same" },
    ],
    brain_item_ids: [EXISTING],
  }
}

function rows() {
  return new Map([[EXISTING, row(EXISTING)]])
}

describe("planImport", () => {
  it("replaces the persona, upserts skills and adds Brain rows with fresh identities", () => {
    const plan = planImport({
      current: currentSnapshot(),
      rows: rows(),
      persona: "New persona",
      skills: [
        { name: "book-consultation", markdown: "new" },
        { name: "keep-me", markdown: "same" },
        { name: "email-price-list", markdown: "brand new" },
      ],
      brainItems: [{ title: "Returns", body: "Thirty days.", kind: "policy" }],
      revision: REVISION,
      bundleDigest: BUNDLE,
    })

    expect(plan.changes.persona.changed).toBe(true)
    expect(plan.changes.skills).toEqual({
      added: ["email-price-list"],
      changed: ["book-consultation"],
      unchanged: ["keep-me"],
    })
    expect(plan.changes.brain).toMatchObject({ added: [{ title: "Returns", kind: "policy" }], changed: [], unchanged: 0 })
    expect(plan.snapshot.persona).toBe("New persona")
    expect(plan.snapshot.skills).toContainEqual({ name: "book-consultation", markdown: "new" })
    expect(plan.newRows).toHaveLength(1)
    const added = plan.newRows[0]!
    expect(added.id).not.toBe(EXISTING)
    expect(added.website_lineage_id).toBe(added.id)
    expect(added.version).toBe(1)
    expect(plan.snapshot.brain_item_ids).toEqual([EXISTING, added.id])
    expect(plan.conflicts).toEqual([])
    expect(plan.digest).toMatch(/^[0-9a-f]{64}$/)
  })

  it("updates a referenced Brain item only when the id belongs to the destination draft", () => {
    const plan = planImport({
      current: currentSnapshot(),
      rows: rows(),
      brainItems: [{ id: EXISTING, title: "Opening hours", body: "Monday to Saturday.", kind: "faq" }],
      revision: REVISION,
      bundleDigest: BUNDLE,
    })
    expect(plan.conflicts).toEqual([])
    expect(plan.changes.brain.changed).toEqual([{ title: "Opening hours", kind: "faq" }])
    const updated = plan.newRows[0]!
    expect(updated.id).not.toBe(EXISTING)
    expect(updated.website_lineage_id).toBe(EXISTING)
    expect(updated.version).toBe(2)
    expect(plan.snapshot.brain_item_ids).toEqual([updated.id])
  })

  it("blocks a reference to a Brain row that is not in the destination draft", () => {
    const outside = "55555555-5555-4555-8555-555555555555"
    const plan = planImport({
      current: currentSnapshot(),
      rows: rows(),
      brainItems: [{ id: outside, title: "Elsewhere", body: "Not here." }],
      revision: REVISION,
      bundleDigest: BUNDLE,
    })
    expect(plan.conflicts).toEqual([expect.objectContaining({ kind: "brain_reference", blocking: true, id: outside })])
    expect(plan.newRows).toEqual([])
    expect(plan.snapshot.brain_item_ids).toEqual([EXISTING])
  })

  it("blocks the same Brain reference twice", () => {
    const plan = planImport({
      current: currentSnapshot(),
      rows: rows(),
      brainItems: [
        { id: EXISTING, title: "Opening hours", body: "Monday." },
        { id: EXISTING, title: "Opening hours", body: "Tuesday." },
      ],
      revision: REVISION,
      bundleDigest: BUNDLE,
    })
    expect(plan.conflicts).toEqual([expect.objectContaining({ kind: "brain_reference_repeated", blocking: true })])
    expect(plan.newRows).toHaveLength(1)
  })

  it("shows a duplicate title as a non-blocking conflict", () => {
    const plan = planImport({
      current: currentSnapshot(),
      rows: rows(),
      brainItems: [{ title: "Opening hours", body: "A second item with this title." }],
      revision: REVISION,
      bundleDigest: BUNDLE,
    })
    expect(plan.conflicts).toEqual([expect.objectContaining({ kind: "duplicate_title", blocking: false })])
    expect(plan.newRows).toHaveLength(1)
  })

  it("records no new content when the draft already matches", () => {
    const plan = planImport({
      current: currentSnapshot(),
      rows: rows(),
      persona: "Old persona",
      skills: [{ name: "keep-me", markdown: "same" }],
      brainItems: [{ id: EXISTING, title: "Opening hours", body: "Monday to Friday.", kind: "faq", tags: ["hours"], asks: ["when open"] }],
      revision: REVISION,
      bundleDigest: BUNDLE,
    })
    expect(plan.newRows).toEqual([])
    expect(plan.changes).toMatchObject({
      persona: { changed: false },
      skills: { added: [], changed: [], unchanged: ["keep-me"] },
      brain: { added: [], changed: [], unchanged: 1 },
    })
    expect(plan.snapshot).toEqual(currentSnapshot())
  })

  it("is deterministic for the same bundle and revision, and changes when the revision does", () => {
    const args = {
      current: currentSnapshot(),
      rows: rows(),
      persona: "New persona",
      brainItems: [{ title: "Returns", body: "Thirty days." }],
      bundleDigest: BUNDLE,
    }
    const first = planImport({ ...args, revision: REVISION })
    const again = planImport({ ...args, revision: REVISION })
    const nextRevision = planImport({ ...args, revision: "66666666-6666-4666-8666-666666666666" })
    expect(again.newRows.map(({ id }) => id)).toEqual(first.newRows.map(({ id }) => id))
    expect(again.digest).toBe(first.digest)
    expect(nextRevision.newRows.map(({ id }) => id)).not.toEqual(first.newRows.map(({ id }) => id))
    expect(nextRevision.digest).not.toBe(first.digest)
  })

  it("never mutates the loaded snapshot", () => {
    const current = currentSnapshot()
    const copy = structuredClone(current)
    planImport({ current, rows: rows(), persona: "New persona", revision: REVISION, bundleDigest: BUNDLE })
    expect(current).toEqual(copy)
  })
})