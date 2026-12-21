"use client"

// Signed-in calls to the Knowledge API (PR 304): draft CRUD and imports.
// Every call is POST { action, workspace_id, agent_id, ... } with the
// Supabase access token; errors carry the API's code and plain message.

import { demoKnowledge } from "@/lib/mock/website-portal"
import { getClient, IS_MOCK } from "@/lib/data/client"
import type {
  KnowledgeInput, KnowledgeItem, KnowledgeState, TestSync, PreviewItem, UploadDetail, UploadSummary,
} from "@/lib/website-agent/knowledge/types"

export type KnowledgeScope = { workspaceId: string; agentId: string }

export type WriteResult = {
  item: KnowledgeItem | null
  revision: string
  draft: KnowledgeState["draft"]
  counts: KnowledgeState["counts"]
  warnings: string[]
  changed: boolean
}

export type ItemDetail = { item: KnowledgeItem; live: KnowledgeItem | null; revision: string; can_write: boolean }

export type UploadTarget = { bucket: string; path: string; token: string; signed_url: string }

const FALLBACK = "The knowledge could not be loaded or saved. Try again."

export class KnowledgeRequestError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
    /** The fresh state on a 409 draft_conflict. */
    readonly state?: KnowledgeState,
  ) {
    super(message)
  }
}

async function post<T>(path: string, scope: KnowledgeScope, action: string, fields: Record<string, unknown> = {}): Promise<T> {
  const client = getClient()
  const session = client ? (await client.auth.getSession()).data.session : null
  if (!session) throw new KnowledgeRequestError("not_signed_in", "Sign in again to continue.", 401)
  const response = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify({ action, workspace_id: scope.workspaceId, agent_id: scope.agentId, ...fields }),
  }).catch(() => null)
  if (!response) throw new KnowledgeRequestError("offline", "You seem to be offline. Check the connection and try again.", 0)
  const body = await response.json().catch(() => null) as Record<string, unknown> | null
  if (!response.ok || !body) {
    const code = typeof body?.error === "string" ? body.error : "knowledge_failed"
    const message = typeof body?.message === "string" ? body.message : FALLBACK
    throw new KnowledgeRequestError(code, message, response.status, body?.state as KnowledgeState | undefined)
  }
  return body as T
}

const KNOWLEDGE = "/api/website-agent/knowledge"
const UPLOADS = "/api/website-agent/knowledge/uploads"

export const knowledgeApi = {
  sync: (scope: KnowledgeScope, ids: string[], removed: string[]) =>
    post<TestSync>(KNOWLEDGE, scope, "sync_tests", { ids, removed }),
  list: (scope: KnowledgeScope) => IS_MOCK ? Promise.resolve(demoKnowledge(scope.agentId)) : post<KnowledgeState>(KNOWLEDGE, scope, "list"),
  async get(scope: KnowledgeScope, id: string): Promise<ItemDetail> {
    if (!IS_MOCK) return post<ItemDetail>(KNOWLEDGE, scope, "get", { id })
    const state = demoKnowledge(scope.agentId)
    const item = state.items.find((row) => row.id === id)
    if (!item) throw new Error("This sample item is unavailable.")
    return { item, live: item, revision: state.revision, can_write: false }
  },
  create: (scope: KnowledgeScope, revision: string, item: KnowledgeInput) =>
    post<WriteResult>(KNOWLEDGE, scope, "create", { revision, item }),
  update: (scope: KnowledgeScope, revision: string, id: string, item: Partial<KnowledgeInput>) =>
    post<WriteResult>(KNOWLEDGE, scope, "update", { revision, id, item }),
  remove: (scope: KnowledgeScope, revision: string, id: string) =>
    post<WriteResult>(KNOWLEDGE, scope, "delete", { revision, id }),
  restore: (scope: KnowledgeScope, revision: string, id: string) =>
    post<WriteResult>(KNOWLEDGE, scope, "restore", { revision, id }),
}

export const uploadsApi = {
  start: (scope: KnowledgeScope, file: File) => post<{ upload: UploadSummary; upload_target: UploadTarget }>(
    UPLOADS, scope, "start", { file_name: file.name, size: file.size, mime: file.type || undefined }),
  process: (scope: KnowledgeScope, uploadId: string) => post<{ upload: UploadDetail }>(UPLOADS, scope, "process", { upload_id: uploadId }),
  get: (scope: KnowledgeScope, uploadId: string) => post<{ upload: UploadDetail }>(UPLOADS, scope, "get", { upload_id: uploadId }),
  list: (scope: KnowledgeScope) => post<{ uploads: UploadSummary[] }>(UPLOADS, scope, "list", { limit: 50 }),
  accept: (scope: KnowledgeScope, uploadId: string, revision: string, items: PreviewItem[]) =>
    post<WriteResult & { upload: UploadSummary; created_ids: string[] }>(UPLOADS, scope, "accept", { upload_id: uploadId, revision, items }),
  discard: (scope: KnowledgeScope, uploadId: string) => post<{ upload: UploadSummary }>(UPLOADS, scope, "discard", { upload_id: uploadId }),
}

/** Send the file straight to storage through the signed URL `start` returned. */
export async function sendFile(target: UploadTarget, file: File): Promise<void> {
  const client = getClient()
  if (!client) throw new KnowledgeRequestError("not_signed_in", "Sign in again to continue.", 401)
  const { error } = await client.storage.from(target.bucket).uploadToSignedUrl(target.path, target.token, file, {
    contentType: file.type || "application/octet-stream",
  })
  if (error) throw new KnowledgeRequestError("file_missing", "The file did not finish uploading. Check the connection and try again.", 0)
}
