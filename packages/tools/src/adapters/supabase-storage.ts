import type { StorageAdapter } from "../types.ts"

export type SupabaseStorageOptions = {
  /** Project URL, for example `http://127.0.0.1:59521`. A trailing slash is fine. */
  url: string
  /** `service_role` key: the worker is server side, so the policies do not apply to it. */
  serviceRoleKey: string
  /** Bucket from the #17 migration, normally `campaign-files`. */
  bucket: string
  /** The workspace folder every object is stored under (#66). */
  workspaceId: string
  /** Content type written for the blackboard's markdown blobs. */
  contentType?: string
  /** Injectable for tests; defaults to the global `fetch`. */
  fetch?: typeof fetch
}

/**
 * The object name for a `files.path`. Uploads (#17/#66) store the object as
 * `<workspace_id>/<campaign_id>/<file>`, and the bucket policies check that
 * first folder against the caller's memberships.
 *
 * The blackboard builds its own `files.path` before it knows the workspace
 * (`blackboard/<campaign_id>/<key>.md`), so this adapter adds the workspace
 * folder and drops the `blackboard` namespace. The object then has the same
 * three-folder shape as an upload, so the policies apply to it too.
 */
export function storageObjectName(workspaceId: string, filePath: string): string {
  const parts = filePath.split("/").filter((part) => part !== "" && part !== ".")
  if (parts.includes("..")) {
    throw new Error(`storage path "${filePath}" may not leave its folder`)
  }
  const relative = parts[0] === "blackboard" ? parts.slice(1) : parts
  if (relative.length === 0) {
    throw new Error(`storage path "${filePath}" is empty`)
  }
  return [workspaceId, ...relative].join("/")
}

/** Text files that are not markdown get their own type, so a browser shows them (an SVG logo must be image/svg+xml). */
const TYPES_BY_EXTENSION: Readonly<Record<string, string>> = {
  svg: "image/svg+xml",
  json: "application/json; charset=utf-8",
  html: "text/html; charset=utf-8",
  txt: "text/plain; charset=utf-8",
  csv: "text/csv; charset=utf-8",
}

/** The content type for a stored path: by extension, else the adapter's default (markdown). */
export function contentTypeFor(path: string, fallback: string): string {
  const ext = /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase()
  return (ext && TYPES_BY_EXTENSION[ext]) || fallback
}

/**
 * Supabase Storage behind the blackboard's `StorageAdapter` (#90): the bytes
 * live in the `campaign-files` bucket, written and read with the service role
 * over the Storage HTTP API (the worker has no supabase-js).
 */
export function createSupabaseStorage(options: SupabaseStorageOptions): StorageAdapter {
  const base = options.url.replace(/\/+$/, "")
  const request = options.fetch ?? fetch
  const contentType = options.contentType ?? "text/markdown; charset=utf-8"
  const authHeaders = {
    authorization: `Bearer ${options.serviceRoleKey}`,
    apikey: options.serviceRoleKey,
  }

  /** `.../object/<bucket>/<name>`, or the authenticated route for a download. */
  function endpoint(name: string, download = false): string {
    const encodedName = name.split("/").map(encodeURIComponent).join("/")
    const route = download ? "authenticated/" : ""
    return `${base}/storage/v1/object/${route}${encodeURIComponent(options.bucket)}/${encodedName}`
  }

  return {
    async get(path) {
      const name = storageObjectName(options.workspaceId, path)
      const response = await request(endpoint(name, true), { headers: authHeaders })
      if (response.status === 404) return null
      if (!response.ok) {
        const detail = await response.text()
        throw new Error(`storage get ${name} failed: ${response.status} ${detail}`)
      }
      return await response.text()
    },

    async put(path, value) {
      const name = storageObjectName(options.workspaceId, path)
      const response = await request(endpoint(name), {
        method: "POST",
        headers: {
          ...authHeaders,
          "cache-control": "no-cache",
          "content-type": contentTypeFor(name, contentType),
          "x-upsert": "true",
        },
        body: value,
      })
      if (!response.ok) {
        const detail = await response.text()
        throw new Error(`storage put ${name} failed: ${response.status} ${detail}`)
      }
    },
  }
}
