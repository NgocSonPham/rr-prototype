import { randomUUID } from "node:crypto"
import { describe, expect, it } from "vitest"
import { KnowledgeError } from "./items"
import { memoryState, memoryStore, row } from "./memory-store.test-helper"
import {
  createKnowledgeItem,
  deleteKnowledgeItem,
  getKnowledgeItem,
  listKnowledge,
  restoreKnowledgeItem,
  updateKnowledgeItem,
  writeDraft,
} from "./service"
import { planCreate } from "./items"

const scope = { workspaceId: randomUUID(), agentId: randomUUID() }
const actor = { id: randomUUID(), name: "Lan" }

async function rejected(promise: Promise<unknown>): Promise<KnowledgeError> {
  const error = await promise.then(() => null, (reason: unknown) => reason)
  expect(error).toBeInstanceOf(KnowledgeError)
  return error as KnowledgeError
}

describe("knowledge draft CRUD", () => {
  it("lists the live items when there is no draft, with a live: revision token", async () => {
    const state = memoryState([row(randomUUID(), { kind: "faq", title: "How much?", asks: ["price"] })])
    const listed = await listKnowledge(memoryStore(state), scope)
    expect(listed.draft).toBeNull()
    expect(listed.revision).toBe(`live:${state.agent.live_version_id}`)
    expect(listed.items).toHaveLength(1)
    expect(listed.items[0]).toMatchObject({ kind: "faq", status: "unchanged", questions: ["price"], in_live: true, in_draft: true })
  })

  it("creates the draft from live on the first write and marks the item new", async () => {
    const live = row(randomUUID())
    const state = memoryState([live])
    const store = memoryStore(state)
    const before = await listKnowledge(store, scope)
    const created = await createKnowledgeItem(store, scope, actor, before.revision,
      { kind: "page", title: " About us ", body: "We are a small press.", questions: ["who are you", "Who are you"] })
    expect(state.saves[0]).toMatchObject({ draftRevision: null, liveVersionId: state.agent.live_version_id })
    expect(state.saves[0]!.snapshot.brain_item_ids).toEqual([live.id, created.item!.id])
    expect(state.saves[0]!.newRows[0]).toMatchObject({ kind: "fact", tags: ["kb:page"], asks: ["who are you"], title: "About us" })
    expect(created).toMatchObject({ changed: true, counts: { total: 2, new: 1, edited: 0, deleted: 0 } })
    expect(created.item).toMatchObject({ kind: "page", status: "new", updated_by: "Lan", source: "manual" })
    expect(created.revision).toBe(state.draft!.revision)
  })

  it("answers 409 with the fresh state when the revision is stale", async () => {
    const state = memoryState([row(randomUUID())])
    const store = memoryStore(state)
    const seen = await listKnowledge(store, scope)
    await createKnowledgeItem(store, scope, actor, seen.revision, { kind: "note", title: "A", body: "a" })
    const error = await rejected(createKnowledgeItem(store, scope, actor, seen.revision, { kind: "note", title: "B", body: "b" }))
    expect(error.code).toBe("draft_conflict")
    expect(error.status).toBe(409)
    const fresh = error.details!.state as Awaited<ReturnType<typeof listKnowledge>>
    expect(fresh.revision).toBe(state.draft!.revision)
    expect(fresh.items.map((item) => item.title)).toContain("A")
    expect(state.saves).toHaveLength(1)
  })

  it("answers 409 when another write lands between the read and the transaction", async () => {
    const state = memoryState([row(randomUUID())])
    const store = memoryStore(state)
    const seen = await listKnowledge(store, scope)
    state.beforeSave = () => {
      state.beforeSave = undefined
      state.draft = { version_id: randomUUID(), number: 2, revision: randomUUID(), updated_at: "now", snapshot: state.live!.snapshot }
    }
    const error = await rejected(createKnowledgeItem(store, scope, actor, seen.revision, { kind: "note", title: "B", body: "b" }))
    expect(error.code).toBe("draft_conflict")
    expect((error.details!.state as { revision: string }).revision).toBe(state.draft!.revision)
  })

  it("refuses writes for a viewer but lets them read", async () => {
    const state = memoryState([row(randomUUID())], { canWrite: false })
    const store = memoryStore(state)
    const listed = await listKnowledge(store, scope)
    expect(listed.can_write).toBe(false)
    const error = await rejected(createKnowledgeItem(store, scope, actor, listed.revision, { kind: "note", title: "B", body: "b" }))
    expect(error).toMatchObject({ code: "forbidden", status: 403 })
    expect(state.saves).toHaveLength(0)
  })

  it("edits as a new row on the same lineage, keeps origin, and skips a no-op edit", async () => {
    const live = row(randomUUID(), { kind: "brand", source: "mcp:Claude", source_ref: null, title: "Voice" })
    const state = memoryState([live])
    const store = memoryStore(state)
    const seen = await listKnowledge(store, scope)
    expect(seen.items[0]).toMatchObject({ source: "mcp", kind: "note", updated_by: "Sonny" })
    const edited = await updateKnowledgeItem(store, scope, actor, seen.revision, live.id, { body: "Warm and short." })
    const newRow = state.saves[0]!.newRows[0]!
    expect(newRow).toMatchObject({ website_lineage_id: live.id, kind: "brand", title: "Voice", source_ref: "mcp", version: 2 })
    expect(newRow.id).not.toBe(live.id)
    expect(edited.item).toMatchObject({ id: live.id, revision_id: newRow.id, status: "edited", source: "mcp", body: "Warm and short." })

    const same = await updateKnowledgeItem(store, scope, actor, edited.revision, live.id, { body: "Warm and short." })
    expect(same).toMatchObject({ changed: false, revision: edited.revision })
    expect(same.item?.id).toBe(live.id)
    expect(state.saves).toHaveLength(1)

    const detail = await getKnowledgeItem(store, scope, live.id)
    expect(detail.live).toMatchObject({ body: live.body, revision_id: live.id })
  })

  it("validates input and refuses unknown fields", async () => {
    const state = memoryState([])
    const store = memoryStore(state)
    const seen = await listKnowledge(store, scope)
    const error = await rejected(createKnowledgeItem(store, scope, actor, seen.revision,
      { kind: "blog", title: "", body: "x".repeat(20_001), questions: "nope", id: "x" }))
    expect(error.code).toBe("invalid_item")
    expect(error.details!.errors).toEqual(expect.arrayContaining([
      'item may not contain "id"', "kind must be one of: faq, product, policy, page, note", "title is required",
      "body is longer than 20000 characters", "questions must be an array of strings",
    ]))
  })

  it("deletes a live item (shown as deleted) and restores it", async () => {
    const live = row(randomUUID())
    const state = memoryState([live])
    const store = memoryStore(state)
    const seen = await listKnowledge(store, scope)
    const deleted = await deleteKnowledgeItem(store, scope, actor, seen.revision, live.id)
    expect(deleted.item).toMatchObject({ id: live.id, status: "deleted", in_draft: false })
    expect(deleted.counts).toEqual({ total: 0, new: 0, edited: 0, deleted: 1 })
    expect((await rejected(updateKnowledgeItem(store, scope, actor, deleted.revision, live.id, { body: "x" }))).code).toBe("item_not_found")
    const restored = await restoreKnowledgeItem(store, scope, actor, deleted.revision, live.id)
    expect(restored.item).toMatchObject({ status: "unchanged", in_draft: true, revision_id: live.id })
  })

  it("deletes a new item outright and refuses to restore it", async () => {
    const state = memoryState([])
    const store = memoryStore(state)
    const created = await createKnowledgeItem(store, scope, actor, (await listKnowledge(store, scope)).revision,
      { kind: "faq", title: "Do you ship to Hanoi?", body: "Yes." })
    const deleted = await deleteKnowledgeItem(store, scope, actor, created.revision, created.item!.id)
    expect(deleted.item).toBeNull()
    expect((await listKnowledge(store, scope)).items).toEqual([])
    expect((await rejected(restoreKnowledgeItem(store, scope, actor, deleted.revision, created.item!.id))).code).toBe("not_in_live")
  })

  it("writes an import once: the upload must still be ready inside the transaction", async () => {
    const state = memoryState([])
    state.uploadReady = true
    const store = memoryStore(state)
    const uploadId = randomUUID()
    const plan = () => (base: Parameters<typeof planCreate>[0]) =>
      planCreate(base, { kind: "faq", title: "Q?", body: "A.", questions: ["Q?"] }, randomUUID(), `import:${uploadId}`)
    const first = await writeDraft(store, scope, actor, (await listKnowledge(store, scope)).revision, plan(),
      { upload: { id: uploadId, itemsCreated: 1 } })
    expect(first.item).toMatchObject({ source: `import:${uploadId}`, status: "new" })
    const again = await rejected(writeDraft(store, scope, actor, first.revision, plan(), { upload: { id: uploadId, itemsCreated: 1 } }))
    expect(again).toMatchObject({ code: "upload_not_ready", status: 409 })
  })
})
