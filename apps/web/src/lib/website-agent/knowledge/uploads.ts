// Knowledge imports: a file goes to private Storage, is read and converted on
// the server into proposed knowledge items (a preview), and only an explicit
// accept writes those items to the agent's draft.
//
//   start    validate name/size/type, rate limit, create the upload row
//            (queued) and a one-time signed upload URL for its exact path.
//            The browser uploads the bytes straight to Storage, so the 10 MB
//            file never passes through a function body (Vercel caps those).
//   process  (also "retry" after a failure) reading → converting → ready |
//            failed, in one request of at most 300 s; the row's status is
//            updated at each step so a poll can drive the loading overlay.
//   accept   write the (optionally edited) preview to the draft, revision-
//            checked, and mark the upload accepted in the same transaction.
//
// A row stuck in reading/converting (the function was stopped) is marked
// failed with timed_out when it is next read, and can be retried.

import { randomUUID } from "node:crypto"
import type { Database, Json } from "@rr/db"
import type { Caller, Db } from "../../connect/server"
import { convertSections, type KnowledgeModel } from "./convert"
import { cleanFileName, extractMarkdown, ExtractError, fileKindOf } from "./extract"
import { checkInput, KnowledgeError, planCreate, type DraftEdit } from "./items"
import { writeDraft, type Actor, type KnowledgeStore, type Scope, type WriteResult } from "./service"
import { UPLOAD_ERRORS } from "./messages"
import { splitSections } from "./split"
import {
  UPLOAD_MAX_BYTES,
  type KnowledgeInput,
  type PreviewItem,
  type UploadDetail,
  type UploadFileKind,
  type UploadStatus,
  type UploadSummary,
} from "./types"

export const UPLOADS_BUCKET = "website-agent-uploads"
/** Imports a workspace may start per rolling hour, and at the same time. */
export const IMPORTS_PER_HOUR = 20
export const IMPORTS_IN_FLIGHT = 3
/** A step older than this was stopped (the function's limit is 300 s). */
export const STEP_STALE_MS = 6 * 60_000
/** A queued row whose file never arrived. */
export const QUEUED_STALE_MS = 60 * 60_000

type UploadRow = Database["public"]["Tables"]["website_agent_uploads"]["Row"]

const SUMMARY_COLUMNS = "id, agent_id, file_name, size_bytes, mime, file_kind, status, error, preview, items_created, converter, created_by_name, created_at, updated_at"

function previewOf(row: Pick<UploadRow, "preview">): PreviewItem[] {
  return Array.isArray(row.preview) ? (row.preview as unknown as PreviewItem[]) : []
}

export function summaryOf(row: Pick<UploadRow,
  "id" | "agent_id" | "file_name" | "size_bytes" | "mime" | "file_kind" | "status" | "error" | "preview"
  | "items_created" | "converter" | "created_by_name" | "created_at" | "updated_at">): UploadSummary {
  return {
    id: row.id,
    agent_id: row.agent_id,
    file_name: row.file_name,
    size_bytes: row.size_bytes,
    mime: row.mime,
    file_kind: row.file_kind,
    status: row.status,
    error: row.error,
    error_message: row.error ? UPLOAD_ERRORS[row.error] ?? UPLOAD_ERRORS.processing_failed! : null,
    item_count: row.status === "accepted" ? row.items_created : previewOf(row).length,
    items_created: row.items_created,
    converter: row.converter,
    created_by: row.created_by_name,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

function detailOf(row: UploadRow): UploadDetail {
  return {
    ...summaryOf(row),
    preview: previewOf(row),
    warnings: Array.isArray(row.warnings) ? (row.warnings as string[]) : [],
  }
}

function needAdmin(admin: Db | null): Db {
  if (!admin) throw new Error("Knowledge import is not configured")
  return admin
}

async function assertWriter(caller: Caller, scope: Scope): Promise<void> {
  const [member, agent] = await Promise.all([
    caller.client.from("members").select("role").eq("workspace_id", scope.workspaceId).eq("user_id", caller.user.id).maybeSingle(),
    caller.client.from("website_agents").select("id").eq("workspace_id", scope.workspaceId).eq("id", scope.agentId).maybeSingle(),
  ])
  if (member.error || agent.error) throw new Error("Knowledge import lookup failed")
  if (!agent.data) throw new KnowledgeError("agent_not_found", 404)
  if (!member.data || !["owner", "admin", "member"].includes(member.data.role)) throw new KnowledgeError("forbidden", 403)
}

/** Mark steps that can no longer finish as failed, so the overlay never spins forever. */
async function sweepStale(admin: Db, scope: Scope, now = Date.now()): Promise<void> {
  const step = new Date(now - STEP_STALE_MS).toISOString()
  const queued = new Date(now - QUEUED_STALE_MS).toISOString()
  const at = new Date(now).toISOString()
  const table = () => admin.from("website_agent_uploads")
  const results = await Promise.all([
    table().update({ status: "failed", error: "timed_out", updated_at: at })
      .eq("workspace_id", scope.workspaceId).eq("agent_id", scope.agentId)
      .in("status", ["reading", "converting"]).lt("updated_at", step),
    table().update({ status: "failed", error: "file_missing", updated_at: at })
      .eq("workspace_id", scope.workspaceId).eq("agent_id", scope.agentId)
      .eq("status", "queued").lt("updated_at", queued),
  ])
  if (results.some((result) => result.error)) throw new Error("Upload status sweep failed")
}

// --- start -----------------------------------------------------------------------------

export type StartInput = { fileName: unknown; size: unknown; mime: unknown }
export type StartResult = {
  upload: UploadSummary
  /** PUT the file here (or use supabase.storage.from(bucket).uploadToSignedUrl(path, token, file)). */
  upload_target: { bucket: string; path: string; token: string; signed_url: string }
}

export async function startUpload(admin: Db | null, caller: Caller, scope: Scope, input: StartInput): Promise<StartResult> {
  const db = needAdmin(admin)
  if (typeof input.fileName !== "string" || !cleanFileName(input.fileName)) throw new KnowledgeError("invalid_file_name", 400)
  const fileName = cleanFileName(input.fileName)
  const kind = fileKindOf(fileName)
  if (!kind) throw new KnowledgeError("unsupported_type", 415)
  if (typeof input.size !== "number" || !Number.isInteger(input.size) || input.size < 0) throw new KnowledgeError("invalid_request", 400)
  if (input.size === 0) throw new KnowledgeError("empty_file", 400)
  if (input.size > UPLOAD_MAX_BYTES) throw new KnowledgeError("too_large", 413)
  const mime = typeof input.mime === "string" ? input.mime.slice(0, 200) : ""

  await assertWriter(caller, scope)
  await sweepStale(db, scope)

  // Per-workspace import limits: recent starts and imports still running.
  const hourAgo = new Date(Date.now() - 60 * 60_000).toISOString()
  const [recent, running] = await Promise.all([
    db.from("website_agent_uploads").select("id", { count: "exact", head: true })
      .eq("workspace_id", scope.workspaceId).gte("created_at", hourAgo),
    db.from("website_agent_uploads").select("id", { count: "exact", head: true })
      .eq("workspace_id", scope.workspaceId).in("status", ["reading", "converting"]),
  ])
  if (recent.error || running.error) throw new Error("Import limit check failed")
  if ((recent.count ?? 0) >= IMPORTS_PER_HOUR) throw new KnowledgeError("rate_limited", 429)
  if ((running.count ?? 0) >= IMPORTS_IN_FLIGHT) throw new KnowledgeError("import_busy", 429)

  // The object path is built only from ids the server owns; the file name is never part of it.
  const id = randomUUID()
  const path = `${scope.workspaceId}/${scope.agentId}/${id}.${kind}`
  const inserted = await db.from("website_agent_uploads").insert({
    id,
    workspace_id: scope.workspaceId,
    agent_id: scope.agentId,
    file_name: fileName,
    size_bytes: input.size,
    mime,
    file_kind: kind,
    storage_path: path,
    status: "queued",
    created_by: caller.user.id,
    created_by_name: caller.name.slice(0, 200),
  }).select(SUMMARY_COLUMNS).single()
  if (inserted.error || !inserted.data) throw new Error("Upload row insert failed")

  const signed = await db.storage.from(UPLOADS_BUCKET).createSignedUploadUrl(path)
  if (signed.error || !signed.data) throw new Error("Signed upload URL failed")
  return {
    upload: summaryOf(inserted.data),
    upload_target: { bucket: UPLOADS_BUCKET, path, token: signed.data.token, signed_url: signed.data.signedUrl },
  }
}

// --- process ---------------------------------------------------------------------------

export type Processed = {
  preview: PreviewItem[]
  converter: "model" | "fallback" | "mixed"
  warnings: string[]
}

/** Bytes → proposed items. Pure apart from the injected model, so tests run it on real fixtures. */
export async function convertFile(
  kind: UploadFileKind,
  bytes: Uint8Array,
  fileName: string,
  model: KnowledgeModel | null,
  onStep?: (step: "converting") => Promise<void>,
): Promise<Processed> {
  if (bytes.length === 0) throw new ExtractError("no_text")
  const extracted = await extractMarkdown(kind, bytes)
  await onStep?.("converting")
  const { sections, truncated } = splitSections(extracted.markdown)
  if (!sections.length) throw new ExtractError("no_text")
  const converted = await convertSections(sections, { fileName, model, log: (line) => console.log(`[knowledge-import] ${line}`) })
  if (!converted.items.length) throw new ExtractError("no_text")
  const warnings = [...extracted.warnings, ...converted.warnings]
  if (truncated) warnings.push("The file has many sections; only the first 200 were read.")
  return { preview: converted.items, converter: converted.converter, warnings }
}

async function setStatus(db: Db, id: string, values: Partial<UploadRow>): Promise<UploadRow> {
  const { data, error } = await db.from("website_agent_uploads")
    .update({ ...values, updated_at: new Date().toISOString() }).eq("id", id).select("*").single()
  if (error || !data) throw new Error("Upload status update failed")
  return data
}

export async function processUpload(
  admin: Db | null,
  caller: Caller,
  scope: Scope,
  uploadId: string,
  model: KnowledgeModel | null,
): Promise<UploadDetail> {
  const db = needAdmin(admin)
  await assertWriter(caller, scope)
  await sweepStale(db, scope)

  // Claim the row: only a queued (file just uploaded) or failed (retry) upload starts a run,
  // so a double click or a concurrent retry cannot process the same file twice.
  const claimed = await db.from("website_agent_uploads")
    .update({ status: "reading", error: null, updated_at: new Date().toISOString() })
    .eq("id", uploadId).eq("workspace_id", scope.workspaceId).eq("agent_id", scope.agentId)
    .in("status", ["queued", "failed"])
    .select("*").maybeSingle()
  if (claimed.error) throw new Error("Upload claim failed")
  if (!claimed.data) {
    const current = await getUpload(admin, caller, scope, uploadId)
    if (current.status === "reading" || current.status === "converting") throw new KnowledgeError("upload_busy", 409, { upload: current })
    return current
  }
  const row = claimed.data

  try {
    const file = await db.storage.from(UPLOADS_BUCKET).download(row.storage_path)
    if (file.error || !file.data) return detailOf(await setStatus(db, row.id, { status: "failed", error: "file_missing" }))
    if (file.data.size > UPLOAD_MAX_BYTES) {
      await db.storage.from(UPLOADS_BUCKET).remove([row.storage_path])
      return detailOf(await setStatus(db, row.id, { status: "failed", error: "too_large" }))
    }
    const bytes = new Uint8Array(await file.data.arrayBuffer())
    const result = await convertFile(row.file_kind, bytes, row.file_name, model,
      async () => { await setStatus(db, row.id, { status: "converting" }) })
    return detailOf(await setStatus(db, row.id, {
      status: "ready",
      error: null,
      size_bytes: bytes.length,
      preview: result.preview as unknown as Json,
      warnings: result.warnings as unknown as Json,
      converter: result.converter,
    }))
  } catch (error) {
    const code = error instanceof ExtractError ? error.code : "processing_failed"
    if (!(error instanceof ExtractError)) console.error(`[knowledge-import] ${error instanceof Error ? error.message : String(error)}`)
    return detailOf(await setStatus(db, row.id, { status: "failed", error: code }))
  }
}

// --- read --------------------------------------------------------------------------------

export async function listUploads(admin: Db | null, caller: Caller, scope: Scope, limit = 50): Promise<{ uploads: UploadSummary[] }> {
  if (admin) await sweepStale(admin, scope)
  const { data, error } = await caller.client.from("website_agent_uploads").select(SUMMARY_COLUMNS)
    .eq("workspace_id", scope.workspaceId).eq("agent_id", scope.agentId)
    .order("created_at", { ascending: false }).limit(Math.min(Math.max(limit, 1), 100))
  if (error) throw new Error("Upload history lookup failed")
  return { uploads: (data ?? []).map(summaryOf) }
}

export async function getUpload(admin: Db | null, caller: Caller, scope: Scope, uploadId: string): Promise<UploadDetail> {
  if (admin) await sweepStale(admin, scope)
  const { data, error } = await caller.client.from("website_agent_uploads").select("*")
    .eq("workspace_id", scope.workspaceId).eq("agent_id", scope.agentId).eq("id", uploadId).maybeSingle()
  if (error) throw new Error("Upload lookup failed")
  if (!data) throw new KnowledgeError("upload_not_found", 404)
  return detailOf(data)
}

// --- accept / discard ----------------------------------------------------------------------

export type AcceptResult = WriteResult & { upload: UploadSummary; created_ids: string[] }

/**
 * Write the preview (or the browser's edited selection of it) to the draft.
 * The upload is re-checked as `ready` inside the draft transaction, so it is
 * accepted at most once; a stale revision answers 409 with the fresh state.
 */
export async function acceptUpload(
  store: KnowledgeStore,
  admin: Db | null,
  caller: Caller,
  scope: Scope,
  actor: Actor,
  uploadId: string,
  revision: string,
  rawItems: unknown,
): Promise<AcceptResult> {
  const upload = await getUpload(admin, caller, scope, uploadId)
  if (upload.status !== "ready") throw new KnowledgeError("upload_not_ready", 409, { upload: summaryOfDetail(upload) })
  let inputs: KnowledgeInput[]
  const warnings: string[] = []
  if (rawItems === undefined) {
    // Rules, tests and left-out parts are not knowledge: the browser adds rules and tests through their own APIs.
    inputs = upload.preview.filter((item) => (item.use ?? "knowledge") === "knowledge")
      .map(({ kind, title, body, questions }) => ({ kind, title, body, questions }))
  } else {
    if (!Array.isArray(rawItems) || rawItems.length > 200) throw new KnowledgeError("invalid_item", 400, { errors: ["items must be an array of at most 200"] })
    inputs = rawItems.map((raw, index) => {
      try {
        const fields = { ...((raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>) }
        delete fields.key
        delete fields.use
        delete fields.note
        const checked = checkInput(fields)
        warnings.push(...checked.warnings)
        return checked.input
      } catch (error) {
        if (error instanceof KnowledgeError) {
          throw new KnowledgeError("invalid_item", 400, { errors: ((error.details?.errors as string[]) ?? []).map((text) => `items[${index}]: ${text}`) })
        }
        throw error
      }
    })
  }
  if (!inputs.length) throw new KnowledgeError("invalid_item", 400, { errors: ["choose at least one item, or discard the import"] })

  const createdIds: string[] = []
  const result = await writeDraft(store, scope, actor, revision, (base) => {
    let edit: DraftEdit = { snapshot: base, newRows: [], itemId: "" }
    for (const input of inputs) {
      const next = planCreate(edit.snapshot, input, randomUUID(), `import:${uploadId}`)
      edit = { snapshot: next.snapshot, newRows: [...edit.newRows, ...next.newRows], itemId: next.itemId }
      createdIds.push(next.itemId)
    }
    return { ...edit, itemId: createdIds[0]! }
  }, { warnings: [...new Set(warnings)], upload: { id: uploadId, itemsCreated: inputs.length } })

  const accepted = await getUpload(admin, caller, scope, uploadId)
  return { ...result, upload: summaryOfDetail(accepted), created_ids: createdIds }
}

function summaryOfDetail(detail: UploadDetail): UploadSummary {
  const summary: Partial<UploadDetail> = { ...detail }
  delete summary.preview
  delete summary.warnings
  return summary as UploadSummary
}

export async function discardUpload(admin: Db | null, caller: Caller, scope: Scope, uploadId: string): Promise<{ upload: UploadSummary }> {
  const db = needAdmin(admin)
  await assertWriter(caller, scope)
  const { data, error } = await db.from("website_agent_uploads")
    .update({ status: "discarded" satisfies UploadStatus, error: null, updated_at: new Date().toISOString() })
    .eq("id", uploadId).eq("workspace_id", scope.workspaceId).eq("agent_id", scope.agentId)
    .in("status", ["queued", "ready", "failed"])
    .select(SUMMARY_COLUMNS).maybeSingle()
  if (error) throw new Error("Upload discard failed")
  if (!data) {
    const current = await getUpload(admin, caller, scope, uploadId)
    if (current.status === "discarded") return { upload: summaryOfDetail(current) }
    throw new KnowledgeError("upload_not_ready", 409, { upload: summaryOfDetail(current) })
  }
  return { upload: summaryOf(data) }
}
