import { demoFiles } from "./demo-files"
import { IS_MOCK } from "../data/client"
import { FileError } from "./types"
import type { FileList, FileScope, FileVersion } from "./types"

const FILES_ENDPOINT = "/api/assistant/files"

type LinkResult = { url: string; expires: number }

type JsonRequest = { op: "list" } | { op: "link"; revision: string } | { op: "remove"; file: string }

type AssistantFiles = {
  list(): Promise<FileList>
  upload(file: File, id: string): Promise<FileVersion>
  save(file: File, id: string, message: string, parent?: string): Promise<FileVersion>
  link(revision: string): Promise<LinkResult>
  remove(file: string): Promise<void>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

async function readJsonResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let message = response.statusText || `Request failed (${response.status})`
    try {
      const body: unknown = await response.json()
      if (isRecord(body) && typeof body.error === "string" && body.error.length > 0) {
        message = body.error
      }
    } catch {
      // Keep the status fallback when the error body is not JSON.
    }
    throw new FileError(response.status, message)
  }

  const body: unknown = await response.json()
  return body as T
}

function buildRequestInit(
  headers: Record<string, string>,
  body: BodyInit,
  signal?: AbortSignal,
): RequestInit {
  const init: RequestInit = {
    method: "POST",
    headers,
    body,
  }
  if (signal !== undefined) {
    init.signal = signal
  }
  return init
}

async function postJson<T>(
  scope: FileScope,
  token: string,
  signal: AbortSignal | undefined,
  payload: JsonRequest,
): Promise<T> {
  const response = await fetch(
    FILES_ENDPOINT,
    buildRequestInit(
      {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      JSON.stringify({
        org: scope.org,
        project: scope.project,
        thread: scope.thread,
        ...payload,
      }),
      signal,
    ),
  )
  return readJsonResponse<T>(response)
}

async function postForm<T>(token: string, signal: AbortSignal | undefined, form: FormData): Promise<T> {
  const response = await fetch(
    FILES_ENDPOINT,
    buildRequestInit({ Authorization: `Bearer ${token}` }, form, signal),
  )
  return readJsonResponse<T>(response)
}

function createFileForm(scope: FileScope, op: "upload" | "save", id: string, file: File): FormData {
  const form = new FormData()
  form.append("org", scope.org)
  form.append("project", scope.project ?? "")
  form.append("thread", scope.thread)
  form.append("op", op)
  form.append("id", id)
  form.append("file", file)
  return form
}

export function assistantFiles(scope: FileScope, token: string, signal?: AbortSignal): AssistantFiles {
  if (IS_MOCK) return demoFiles(scope)
  return {
    list(): Promise<FileList> {
      return postJson<FileList>(scope, token, signal, { op: "list" })
    },

    upload(file: File, id: string): Promise<FileVersion> {
      return postForm<FileVersion>(token, signal, createFileForm(scope, "upload", id, file))
    },

    save(file: File, id: string, message: string, parent?: string): Promise<FileVersion> {
      const form = createFileForm(scope, "save", id, file)
      form.append("message", message)
      if (parent !== undefined) {
        form.append("parent", parent)
      }
      return postForm<FileVersion>(token, signal, form)
    },

    link(revision: string): Promise<LinkResult> {
      return postJson<LinkResult>(scope, token, signal, { op: "link", revision })
    },

    async remove(file: string): Promise<void> {
      await postJson<unknown>(scope, token, signal, { op: "remove", file })
    },
  }
}
export { FileError } from "./types"
