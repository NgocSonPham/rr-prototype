import { inspect } from "./content"
import type { SupabaseClient } from "@supabase/supabase-js"
import { createHash, randomUUID, timingSafeEqual } from "node:crypto"

import { FileError } from "./types"
import type { FileList, FileScope, FileVersion } from "./types"

const BUCKET = "rr06-files"
const CONFIRMED_REJECTIONS = new Set<number>([400, 403, 404, 409])
const SHA256_HEX = /^[0-9a-f]{64}$/i

type FileRow = FileVersion & { key: string }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function numericStatus(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value) && value >= 400 && value <= 599) {
    return value
  }
  if (typeof value === "string") {
    const parsed = Number(value)
    if (Number.isInteger(parsed) && parsed >= 400 && parsed <= 599) {
      return parsed
    }
  }
  return null
}

function rpcErrorStatus(status: unknown, error: unknown): number {
  const responseStatus = numericStatus(status)
  if (responseStatus !== null) return responseStatus
  if (isRecord(error)) {
    return numericStatus(error.status) ?? numericStatus(error.statusCode) ?? 500
  }
  return 500
}

function storageErrorStatus(error: unknown, fallback: number): number {
  if (isRecord(error)) {
    return numericStatus(error.status) ?? numericStatus(error.statusCode) ?? fallback
  }
  return fallback
}

function rpcMessage(status: number): string {
  if (status === 400) return "Invalid file request"
  if (status === 403) return "File access denied"
  if (status === 404) return "File not found"
  if (status === 409) return "File conflict"
  return "File request failed"
}

function matchesSha256(bytes: Uint8Array, expected: string): boolean {
  if (!SHA256_HEX.test(expected)) return false
  const expectedBytes = Buffer.from(expected, "hex")
  const actualBytes = createHash("sha256").update(bytes).digest()
  return actualBytes.length === expectedBytes.length && timingSafeEqual(actualBytes, expectedBytes)
}

function toVersion(row: FileRow): FileVersion {
  return {
    file: row.file,
    revision: row.revision,
    version: row.version,
    parent: row.parent,
    name: row.name,
    mime: row.mime,
    size: row.size,
    sha256: row.sha256,
    source: row.source,
    message: row.message,
    created: row.created,
  }
}

async function discardObject(admin: SupabaseClient, key: string): Promise<void> {
  try {
    await admin.storage.from(BUCKET).remove([key])
  } catch {
    // Best-effort cleanup of an unreferenced upload.
  }
}

async function uploadObject(admin: SupabaseClient, key: string, bytes: Uint8Array): Promise<void> {
  try {
    const { error } = await admin.storage.from(BUCKET).upload(key, bytes, {
      contentType: "application/octet-stream",
      upsert: false,
    })
    if (error !== null && error !== undefined) {
      throw new FileError(storageErrorStatus(error, 500), "File upload failed")
    }
  } catch (error) {
    if (error instanceof FileError) throw error
    throw new FileError(503, "File upload failed")
  }
}

async function deleteObjects(admin: SupabaseClient, keys: string[]): Promise<void> {
  if (keys.length === 0) return
  try {
    const { error } = await admin.storage.from(BUCKET).remove(keys)
    if (error !== null && error !== undefined) {
      throw new FileError(storageErrorStatus(error, 500), "File deletion failed")
    }
  } catch (error) {
    if (error instanceof FileError) throw error
    throw new FileError(503, "File deletion failed")
  }
}

async function saveRevision(
  admin: SupabaseClient,
  actor: string,
  scope: FileScope,
  id: string,
  key: string,
  payload: object,
): Promise<FileVersion> {
  try {
    const saved = await call<FileRow>(admin, actor, scope, payload)
    if (saved.key !== key) {
      await discardObject(admin, key)
    }
    return toVersion(saved)
  } catch (error) {
    if (error instanceof FileError && CONFIRMED_REJECTIONS.has(error.status)) {
      await discardObject(admin, key)
      throw error
    }

    try {
      const existing = await call<FileRow>(admin, actor, scope, {
        op: "read",
        revision: id,
      })
      if (existing.key !== key) {
        await discardObject(admin, key)
        throw error
      } else return toVersion(existing)
    } catch (readError) {
      if (readError instanceof FileError && readError.status === 404) {
        await discardObject(admin, key)
      }
      throw error
    }
  }
}

export async function call<T>(
  admin: SupabaseClient,
  actor: string,
  scope: FileScope,
  payload: object,
): Promise<T> {
  let data: unknown
  let error: unknown
  let status: unknown

  try {
    const result = await admin.rpc("rr06_files", {
      actor,
      company: scope.org,
      project: scope.project ?? null,
      tid: scope.thread,
      payload,
    })
    data = result.data
    error = result.error
    status = result.status
  } catch {
    throw new FileError(503, "File request failed")
  }

  if (error !== null && error !== undefined) {
    const code = rpcErrorStatus(status, error)
    throw new FileError(code, rpcMessage(code))
  }

  if (data === null || data === undefined) {
    throw new FileError(403, "File access denied")
  }

  if (isRecord(data) && typeof data.error === "number") {
    const code = data.error
    throw new FileError(code, rpcMessage(code))
  }

  return data as T
}

export async function readBytes(admin: SupabaseClient, row: FileRow): Promise<Uint8Array> {
  let data: Blob | null = null

  try {
    const result = await admin.storage.from(BUCKET).download(row.key)
    if (result.error !== null && result.error !== undefined) {
      throw new FileError(storageErrorStatus(result.error, 500), "File download failed")
    }
    data = result.data ?? null
  } catch (error) {
    if (error instanceof FileError) throw error
    throw new FileError(503, "File download failed")
  }

  if (data === null) {
    throw new FileError(404, "File not found")
  }

  const bytes = new Uint8Array(await data.arrayBuffer())

  if (bytes.byteLength !== row.size) {
    throw new FileError(409, "File size mismatch")
  }

  if (!matchesSha256(bytes, row.sha256)) {
    throw new FileError(409, "File hash mismatch")
  }

  return bytes
}

export async function putFile(
  admin: SupabaseClient,
  actor: string,
  scope: FileScope,
  file: File,
  id: string,
  message: string | null,
  parent: string | null,
): Promise<FileVersion> {
  await call<FileList>(admin, actor, scope, { op: "list" })

  await cleanOrphans(admin, actor)
  const { bytes, ...metadata } = await inspect(file, message !== null)
  const key = `${actor}/${randomUUID()}`
  await uploadObject(admin, key, bytes)
  return saveRevision(admin, actor, scope, id, key, {
    op: "put",
    id,
    ...metadata,
    key,
    message,
    parent,
    source: message === null ? "input" : "output",
  })
}

export async function removeFile(
  admin: SupabaseClient,
  actor: string,
  scope: FileScope,
  file: string,
): Promise<void> {
  const result = await call<{ keys: string[] }>(admin, actor, scope, {
    op: "remove",
    file,
  })

  if (!Array.isArray(result.keys)) {
    throw new FileError(503, "File request failed")
  }

  await deleteObjects(admin, result.keys)
}
async function cleanOrphans(admin: SupabaseClient, actor: string): Promise<void> {
  try {
    const prefix = `${actor}/`
    const { data, error } = await admin.rpc("rr06_orphans", { actor })
    if (error || !Array.isArray(data)) {
      return
    }

    const keys = data.filter(
      (value: unknown): value is string =>
        typeof value === "string" && value.startsWith(prefix) && value.length > prefix.length,
    )

    if (keys.length === 0) {
      return
    }

    await admin.storage.from("rr06-files").remove(keys)
  } catch {
    return
  }
}
