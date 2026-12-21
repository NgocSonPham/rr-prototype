// Set KNOWLEDGE_SYSTEM_URL to a running Next.js server (VERCEL=1 build) on the
// local Supabase stack, with the migration applied. The flow signs in the demo
// owner, works on a throwaway agent in the owner's active project, and removes
// everything it created. The model host is not reachable from the sandbox, so
// the import runs the deterministic fallback; the model path is unit-tested.
import { randomUUID } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import type { Database } from "@rr/db"
import { expect, it } from "vitest"
import { makeDocx, makePdf } from "./fixtures.test-helper"
import type { KnowledgeState, UploadDetail } from "./types"

const base = process.env.KNOWLEDGE_SYSTEM_URL
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ""
const adminKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""
const localAuth = { auth: { persistSession: false, autoRefreshToken: false } }

function checked<T extends { data: unknown; error: { message: string } | null }>(result: T): NonNullable<T["data"]> {
  if (result.error) throw new Error(result.error.message)
  if (result.data === null || result.data === undefined) throw new Error("Expected row")
  return result.data
}

it.skipIf(!base || !url || !anonKey || !adminKey)("edits knowledge on the draft and imports a file through preview and accept", async () => {
  const admin = createClient<Database>(url, adminKey, localAuth)
  const owner = createClient<Database>(url, anonKey, localAuth)
  const viewer = createClient<Database>(url, anonKey, localAuth)
  const session = checked(await owner.auth.signInWithPassword({ email: "demo@workoptional.ai", password: "demo-password" })).session!
  const projects = checked(await owner.rpc("list_projects" as never)) as { id: string; active: boolean }[]
  const workspaceId = projects.find((project) => project.active)!.id
  const agentId = randomUUID()
  const liveId = randomUUID()
  const faqId = randomUUID()
  const mcpId = randomUUID()
  const paths: string[] = []
  let viewerId: string | undefined

  async function call(route: "knowledge" | "knowledge/uploads", body: Record<string, unknown>, token: string | null = session.access_token) {
    const response = await fetch(new URL(`/api/website-agent/${route}`, base), {
      method: "POST",
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ workspace_id: workspaceId, agent_id: agentId, ...body }),
    })
    return { status: response.status, body: await response.json() }
  }
  async function ok(route: "knowledge" | "knowledge/uploads", body: Record<string, unknown>) {
    const result = await call(route, body)
    expect(result.status, JSON.stringify(result.body)).toBe(200)
    return result.body
  }
  const log = (line: string) => console.log(`[knowledge system] ${line}`)

  try {
    checked(await admin.from("website_agents").insert({ id: agentId, workspace_id: workspaceId, name: "Knowledge system test", persona: "P" }).select())
    checked(await admin.from("brain_items").insert([
      { id: faqId, workspace_id: workspaceId, agent_id: agentId, kind: "faq", title: "How much is Book 2?", body: "The ebook is $19.", asks: ["price"], source: "manual" },
      { id: mcpId, workspace_id: workspaceId, agent_id: agentId, kind: "brand", title: "Voice", body: "Warm.", asks: [], source: "mcp:Claude" },
    ]).select())
    checked(await admin.from("website_agent_versions").insert({
      id: liveId, workspace_id: workspaceId, agent_id: agentId, number: 1, state: "published",
      snapshot: { persona: "P", skills: [], brain_item_ids: [faqId, mcpId] }, published_at: new Date().toISOString(),
    }).select())
    checked(await admin.from("website_agents").update({ live_version_id: liveId }).eq("id", agentId).select())

    // --- auth ---
    expect((await call("knowledge", { action: "list" }, null)).status).toBe(401)
    expect((await call("knowledge", { action: "list" }, "not-a-token")).status).toBe(401)
    expect((await call("knowledge", { action: "list", workspace_id: randomUUID() })).status).toBe(403)
    const email = `knowledge-viewer-${randomUUID()}@example.com`
    const password = randomUUID()
    viewerId = checked(await admin.auth.admin.createUser({ email, password, email_confirm: true })).user!.id
    checked(await admin.from("members").insert({ workspace_id: workspaceId, user_id: viewerId, role: "viewer" }).select())
    const viewerToken = checked(await viewer.auth.signInWithPassword({ email, password })).session!.access_token
    const viewerList = await call("knowledge", { action: "list" }, viewerToken)
    expect(viewerList.status).toBe(200)
    expect(viewerList.body.can_write).toBe(false)
    const viewerWrite = await call("knowledge", { action: "create", revision: viewerList.body.revision, item: { kind: "note", title: "x", body: "y" } }, viewerToken)
    expect(viewerWrite.status).toBe(403)
    log("auth: 401 without/with a bad token, 403 outside the project, viewer reads but cannot write (403)")

    // --- CRUD on the draft ---
    const listed: KnowledgeState = await ok("knowledge", { action: "list" })
    expect(listed).toMatchObject({ draft: null, revision: `live:${liveId}`, can_write: true, counts: { total: 2, new: 0, edited: 0, deleted: 0 } })
    expect(listed.items.map((item) => [item.kind, item.source, item.status])).toEqual([["faq", "manual", "unchanged"], ["note", "mcp", "unchanged"]])

    const created = await ok("knowledge", { action: "create", revision: listed.revision,
      item: { kind: "faq", title: "Do you ship to Hanoi?", body: "Yes, in **2 days**.", questions: ["Hanoi delivery"] } })
    expect(created.item).toMatchObject({ status: "new", kind: "faq", updated_by: expect.any(String), questions: ["Hanoi delivery"] })
    const draftRow = checked(await admin.from("website_agent_versions").select("state, source, revision").eq("agent_id", agentId).eq("state", "draft").single())
    expect(draftRow).toMatchObject({ state: "draft", source: "rr", revision: created.revision })
    log(`create: first write opened draft v2 from live; item ${created.item.id} is new`)

    const stale = await call("knowledge", { action: "create", revision: listed.revision, item: { kind: "note", title: "Late", body: "x" } })
    expect(stale.status).toBe(409)
    expect(stale.body).toMatchObject({ error: "draft_conflict", state: { revision: created.revision, counts: { total: 3, new: 1 } } })
    log("conflict: a write with the old revision answered 409 with the fresh state")

    const edited = await ok("knowledge", { action: "update", id: faqId, revision: created.revision, item: { body: "The ebook is $21." } })
    expect(edited.item).toMatchObject({ id: faqId, status: "edited", body: "The ebook is $21." })
    const detail = await ok("knowledge", { action: "get", id: faqId })
    expect(detail.live).toMatchObject({ body: "The ebook is $19." })
    const deleted = await ok("knowledge", { action: "delete", id: mcpId, revision: edited.revision })
    expect(deleted.item).toMatchObject({ status: "deleted" })
    const restored = await ok("knowledge", { action: "restore", id: mcpId, revision: deleted.revision })
    expect(restored.item).toMatchObject({ status: "unchanged", source: "mcp" })
    expect(restored.counts).toEqual({ total: 3, new: 1, edited: 1, deleted: 0 })
    const authored = checked(await admin.from("brain_items").select("created_by").eq("id", edited.item.revision_id).single())
    expect(authored.created_by).toBe(edited.item.updated_by)
    log("update/get/delete/restore: edited shows the live body, delete shows deleted, restore brings it back")

    // --- import ---
    const docx = makeDocx(["# Book 2 FAQ", "## When does it ship?", "Within 3 days.", "## Refund policy", "Full refund in 30 days."])
    const started = await ok("knowledge/uploads", { action: "start", file_name: "../../secret/FAQ.docx", size: docx.length, mime: "application/octet-stream" })
    expect(started.upload).toMatchObject({ file_name: "FAQ.docx", status: "queued", file_kind: "docx" })
    expect(started.upload_target.path).toBe(`${workspaceId}/${agentId}/${started.upload.id}.docx`)
    paths.push(started.upload_target.path)
    // The browser uploads with its own anon client and the one-time token.
    checked(await owner.storage.from(started.upload_target.bucket)
      .uploadToSignedUrl(started.upload_target.path, started.upload_target.token, new Blob([new Uint8Array(docx)])))
    const processed: { upload: UploadDetail } = await ok("knowledge/uploads", { action: "process", upload_id: started.upload.id })
    expect(processed.upload).toMatchObject({ status: "ready", item_count: 2, error: null })
    expect(processed.upload.preview.map((item) => [item.kind, item.title])).toEqual([["faq", "When does it ship?"], ["policy", "Refund policy"]])
    log(`import: docx read and converted (${processed.upload.converter}) into ${processed.upload.item_count} preview items`)

    const history = await ok("knowledge/uploads", { action: "list" })
    expect(history.uploads[0]).toMatchObject({ id: started.upload.id, status: "ready", created_by: expect.any(String) })
    const reopened = await ok("knowledge/uploads", { action: "get", upload_id: started.upload.id })
    expect(reopened.upload.preview).toHaveLength(2)

    const accepted = await ok("knowledge/uploads", { action: "accept", upload_id: started.upload.id, revision: restored.revision,
      items: [{ ...processed.upload.preview[0], title: "When does Book 2 ship?" }] })
    expect(accepted).toMatchObject({ upload: { status: "accepted", items_created: 1, item_count: 1 }, counts: { new: 2 } })
    expect(accepted.item).toMatchObject({ title: "When does Book 2 ship?", source: `import:${started.upload.id}`, status: "new" })
    const again = await call("knowledge/uploads", { action: "accept", upload_id: started.upload.id, revision: accepted.revision })
    expect(again.status).toBe(409)
    expect(again.body.error).toBe("upload_not_ready")
    log("accept: the edited selection was written to the draft once; a second accept answered 409")

    const pdf = makePdf(["Shipping (worldwide)", "We ship in 3 days.", "Can I pay by card?", "Yes, Visa and Mastercard."])
    const pdfStart = await ok("knowledge/uploads", { action: "start", file_name: "help.pdf", size: pdf.length, mime: "application/pdf" })
    paths.push(pdfStart.upload_target.path)
    checked(await owner.storage.from(pdfStart.upload_target.bucket)
      .uploadToSignedUrl(pdfStart.upload_target.path, pdfStart.upload_target.token, new Blob([new Uint8Array(pdf)])))
    const pdfDone: { upload: UploadDetail } = await ok("knowledge/uploads", { action: "process", upload_id: pdfStart.upload.id })
    expect(pdfDone.upload.preview.map((item) => [item.kind, item.title])).toEqual([["policy", "Shipping (worldwide)"], ["faq", "Can I pay by card?"]])
    expect((await ok("knowledge/uploads", { action: "discard", upload_id: pdfStart.upload.id })).upload.status).toBe("discarded")
    log("import: pdf read into 2 preview items, then discarded")

    // A file whose bytes do not match its extension fails with a reason and can be retried or discarded.
    const fake = new TextEncoder().encode("just text, not a PDF")
    const fakeStart = await ok("knowledge/uploads", { action: "start", file_name: "price.pdf", size: fake.length, mime: "application/pdf" })
    paths.push(fakeStart.upload_target.path)
    checked(await owner.storage.from(fakeStart.upload_target.bucket)
      .uploadToSignedUrl(fakeStart.upload_target.path, fakeStart.upload_target.token, new Blob([fake])))
    const failed = await ok("knowledge/uploads", { action: "process", upload_id: fakeStart.upload.id })
    expect(failed.upload).toMatchObject({ status: "failed", error: "type_mismatch", error_message: expect.stringContaining("do not match") })
    const retried = await ok("knowledge/uploads", { action: "process", upload_id: fakeStart.upload.id })
    expect(retried.upload.status).toBe("failed")
    expect((await ok("knowledge/uploads", { action: "discard", upload_id: fakeStart.upload.id })).upload.status).toBe("discarded")
    expect((await call("knowledge/uploads", { action: "start", file_name: "a.exe", size: 10 })).status).toBe(415)
    expect((await call("knowledge/uploads", { action: "start", file_name: "a.pdf", size: 10 * 1024 * 1024 + 1 })).status).toBe(413)
    const viewerStart = await call("knowledge/uploads", { action: "start", file_name: "a.md", size: 3 }, viewerToken)
    expect(viewerStart.status).toBe(403)
    // Storage: members read their workspace's files; nobody writes without a signed URL.
    expect((await owner.storage.from("website-agent-uploads").download(started.upload_target.path)).error).toBeNull()
    const direct = await owner.storage.from("website-agent-uploads").upload(`${workspaceId}/${agentId}/direct.md`, new Blob(["x"]))
    expect(direct.error).not.toBeNull()
    log("checks: type mismatch fails with a reason (retry, discard), .exe 415, >10 MB 413, viewer 403, no direct storage writes")
  } finally {
    if (paths.length) await admin.storage.from("website-agent-uploads").remove(paths)
    await admin.from("website_agents").delete().eq("id", agentId)
    if (viewerId) {
      await admin.from("members").delete().eq("user_id", viewerId)
      await admin.auth.admin.deleteUser(viewerId)
    }
  }
}, 120_000)
