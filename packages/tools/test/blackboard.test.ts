import assert from "node:assert/strict"
import test from "node:test"

import {
  BLACKBOARD_KIND,
  ToolError,
  blackboardPath,
  blackboardRead,
  blackboardWrite,
  createMemoryFilesTable,
  createMemoryStorage,
} from "../src/index.ts"

const campaignId = "camp-book"

function context() {
  const files = createMemoryFilesTable()
  const storage = createMemoryStorage()
  return { files, storage, workspaceId: "ws-1" }
}

async function expectToolError(promise: Promise<unknown>, code: string): Promise<void> {
  await assert.rejects(promise, (error: unknown) => {
    assert.ok(error instanceof ToolError, `expected a ToolError, got ${String(error)}`)
    assert.equal(error.code, code)
    return true
  })
}

test("blackboard.write saves a files row and its content, blackboard.read returns it", async () => {
  const ctx = context()
  const value = "# Brief\n\nGoal: 2,000 sign-ups for the book launch."

  const written = await blackboardWrite.run({ campaignId, key: "brief", value }, ctx)
  assert.deepEqual(written, { campaignId, key: "brief", value })

  const path = blackboardPath(campaignId, "brief")
  assert.equal(path, `blackboard/${campaignId}/brief.md`)
  assert.equal(await ctx.storage.get(path), value)

  const row = ctx.files.rows[0]
  assert.equal(row.workspace_id, "ws-1")
  assert.equal(row.campaign_id, campaignId)
  assert.equal(row.name, "brief")
  assert.equal(row.path, path)
  assert.equal(row.kind, BLACKBOARD_KIND)
  assert.equal(row.mime_type, "text/markdown")
  assert.equal(row.size, Buffer.byteLength(value, "utf8"))

  const read = await blackboardRead.run({ campaignId, key: "brief" }, ctx)
  assert.deepEqual(read, { campaignId, key: "brief", value })
})

test("blackboard.write updates the same row on a second write", async () => {
  const ctx = context()
  await blackboardWrite.run({ campaignId, key: "voice-guide", value: "v1" }, ctx)
  const firstId = ctx.files.rows[0].id
  await blackboardWrite.run({ campaignId, key: "voice-guide", value: "v2, longer" }, ctx)

  assert.equal(ctx.files.rows.length, 1)
  assert.equal(ctx.files.rows[0].id, firstId)
  assert.equal(ctx.files.rows[0].size, Buffer.byteLength("v2, longer", "utf8"))

  const read = await blackboardRead.run({ campaignId, key: "voice-guide" }, ctx)
  assert.deepEqual(read, { campaignId, key: "voice-guide", value: "v2, longer" })
})

test("blackboard.read returns a null value when the artifact was never written", async () => {
  const ctx = context()
  const read = await blackboardRead.run({ campaignId, key: "personas" }, ctx)
  assert.deepEqual(read, { campaignId, key: "personas", value: null })
})

test("blackboard.read errors when the files row lost its content", async () => {
  const ctx = context()
  await blackboardWrite.run({ campaignId, key: "plan", value: "phase 1" }, ctx)
  ctx.storage.blobs.clear()
  await expectToolError(blackboardRead.run({ campaignId, key: "plan" }, ctx), "artifact_missing")
})

test("blackboard rejects an unsafe key instead of building a bad storage path", async () => {
  const ctx = context()
  await expectToolError(blackboardRead.run({ campaignId, key: "../secret" }, ctx), "invalid_key")
  await expectToolError(blackboardWrite.run({ campaignId, key: "../secret", value: "x" }, ctx), "invalid_key")
})

test("blackboard errors when the context has no adapters or workspace", async () => {
  await expectToolError(blackboardRead.run({ campaignId, key: "brief" }, {}), "missing_context")
  await expectToolError(
    blackboardWrite.run({ campaignId, key: "brief", value: "x" }, { files: createMemoryFilesTable(), storage: createMemoryStorage() }),
    "missing_context",
  )
})

test("blackboard.write needs a string value", async () => {
  const ctx = context()
  await expectToolError(blackboardWrite.run({ campaignId, key: "brief", value: 42 }, ctx), "invalid_input")
})

test("the context campaign wins over a slug the model passes (#129)", async () => {
  const ctx = { files: createMemoryFilesTable(), storage: createMemoryStorage(), workspaceId: "ws-1", campaignId: "11111111-1111-4111-8111-111111111111" }
  const written = await blackboardWrite.run({ campaignId: "facebook-launch-10cs", key: "brief", value: "v" }, ctx)
  assert.equal((written as { campaignId: string }).campaignId, ctx.campaignId)
  const read = await blackboardRead.run({ campaignId: "facebook-launch-10cs", key: "brief" }, ctx)
  assert.deepEqual(read, { campaignId: ctx.campaignId, key: "brief", value: "v" })
  const noId = await blackboardRead.run({ key: "brief" }, ctx)
  assert.equal((noId as { value: string }).value, "v")
})
