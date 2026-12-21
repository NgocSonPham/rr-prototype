import { createHmac, timingSafeEqual } from "node:crypto"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import { IS_RELEASE } from "../../../../lib/release"
import { call, putFile, readBytes, removeFile } from "../../../../lib/rr06-files/store"
import {
  FileError,
  type FileList,
  type FileRef,
  type FileScope,
  type FileVersion,
} from "../../../../lib/rr06-files/types"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const revalidate = 0

const MAX_FILE_BYTES = 10 * 1024 * 1024
const MAX_MULTIPART_BYTES = MAX_FILE_BYTES + 16 * 1024
const MAX_JSON_BYTES = 4096
const MAX_TOKEN_LENGTH = 4096
const LINK_TTL_MS = 60_000
const LINK_DOMAIN = "rr06-files:signed-link:v1"

const INVALID = "Check your entry and try again."
const UNAVAILABLE = "Could not complete your request. Please retry."

const uuid = z.string().uuid()
const scopeShape = { org: uuid, project: uuid.nullable(), thread: uuid }

const postJsonSchema = z.discriminatedUnion("op", [
  z.object({ ...scopeShape, op: z.literal("list") }),
  z.object({ ...scopeShape, op: z.literal("link"), revision: uuid }),
  z.object({ ...scopeShape, op: z.literal("remove"), file: uuid }),
])

const multipartBaseSchema = z.object({
  org: uuid,
  project: z.string().refine((value) => value === "" || uuid.safeParse(value).success),
  thread: uuid,
  op: z.enum(["upload", "save"]),
  id: uuid,
})

const linkPayloadSchema = z
  .object({
    actor: uuid,
    scope: z.object(scopeShape).strict(),
    revision: uuid,
    expires: z.number().int().positive(),
  })
  .strict()

type LinkPayload = z.infer<typeof linkPayloadSchema>

function jsonResponse(value: unknown): Response {
  return Response.json(value, { headers: { "Cache-Control": "no-store" } })
}

function fail(status: number, error: string): Response {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } })
}

function failure(error: unknown): Response {
  if (error instanceof FileError) {
    const status =
      Number.isInteger(error.status) && error.status >= 400 && error.status <= 599 ? error.status : 503
    return fail(status, error.message || UNAVAILABLE)
  }
  return fail(503, UNAVAILABLE)
}

function lengthWithin(req: Request, max: number): boolean {
  const header = req.headers.get("content-length")
  if (header === null) return false
  const trimmed = header.trim()
  if (!/^\d+$/.test(trimmed)) return false
  const length = Number(trimmed)
  return Number.isSafeInteger(length) && length <= max
}

function cleanVersion(version: FileVersion): FileVersion {
  return {
    file: version.file,
    revision: version.revision,
    version: version.version,
    parent: version.parent,
    name: version.name,
    mime: version.mime,
    size: version.size,
    sha256: version.sha256,
    source: version.source,
    message: version.message,
    created: version.created,
  }
}

function cleanRef(ref: FileRef): FileRef {
  const clean: FileRef = { revision: ref.revision }
  if (ref.quote) {
    clean.quote = { start: ref.quote.start, end: ref.quote.end, text: ref.quote.text }
    if (ref.quote.block !== undefined) clean.quote.block = ref.quote.block
  }
  if (ref.pin) clean.pin = { x: ref.pin.x, y: ref.pin.y }
  return clean
}

function cleanList(list: FileList): FileList {
  return {
    inputs: list.inputs.map(cleanVersion),
    outputs: list.outputs.map(cleanVersion),
    versions: list.versions.map(cleanVersion),
    bindings: list.bindings.map((binding) => ({
      message: binding.message,
      refs: binding.refs.map(cleanRef),
    })),
  }
}

function linkKey(secret: string): Buffer {
  return createHmac("sha256", secret).update(`${LINK_DOMAIN}:key`).digest()
}

function linkMac(key: Buffer, encoded: string): Buffer {
  return createHmac("sha256", key).update(`${LINK_DOMAIN}:token:${encoded}`).digest()
}

function signLink(payload: LinkPayload, secret: string): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url")
  const signature = linkMac(linkKey(secret), encoded).toString("base64url")
  return `${encoded}.${signature}`
}

function verifyLink(token: string, secret: string): LinkPayload | null {
  if (token.length === 0 || token.length > MAX_TOKEN_LENGTH) return null
  const parts = token.split(".")
  if (parts.length !== 2) return null
  const [encoded, signature] = parts
  if (!encoded || !signature) return null
  if (!/^[A-Za-z0-9_-]+$/.test(encoded) || !/^[A-Za-z0-9_-]+$/.test(signature)) return null

  const expected = linkMac(linkKey(secret), encoded)
  const actual = Buffer.from(signature, "base64url")
  if (actual.toString("base64url") !== signature) return null
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null

  let decoded: unknown
  try {
    decoded = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"))
  } catch {
    return null
  }

  const parsed = linkPayloadSchema.safeParse(decoded)
  if (!parsed.success) return null
  if (parsed.data.expires <= Date.now()) return null
  return parsed.data
}

function encodeRFC5987(value: string): string {
  try {
    return encodeURIComponent(value).replace(
      /[!'()*]/g,
      (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
    )
  } catch {
    return "file"
  }
}

function attachment(name: string): string {
  const fallback =
    name
      .replace(/[^\x20-\x7e]/g, "_")
      .replace(/["\\]/g, "_")
      .slice(0, 150) || "download"
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeRFC5987(name)}`
}

async function handleJson(
  req: Request,
  admin: SupabaseClient,
  actor: string,
  secret: string,
): Promise<Response> {
  const parsed = postJsonSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return fail(400, INVALID)

  const data = parsed.data
  const scope: FileScope = { org: data.org, project: data.project, thread: data.thread }

  if (data.op === "list") {
    const list = await call<FileList>(admin, actor, scope, { op: "list" })
    return jsonResponse(cleanList(list))
  }

  if (data.op === "link") {
    await call<FileVersion & { key: string }>(admin, actor, scope, { op: "read", revision: data.revision })
    const expires = Date.now() + LINK_TTL_MS
    const token = signLink({ actor, scope, revision: data.revision, expires }, secret)
    return jsonResponse({ url: `/api/assistant/files?token=${encodeURIComponent(token)}`, expires })
  }

  await removeFile(admin, actor, scope, data.file)
  return jsonResponse({})
}

async function handleMultipart(req: Request, admin: SupabaseClient, actor: string): Promise<Response> {
  let form: FormData
  try {
    form = await req.formData()
  } catch {
    return fail(400, INVALID)
  }

  const rawOrg = form.get("org")
  const rawProject = form.get("project")
  const rawThread = form.get("thread")
  const rawOp = form.get("op")
  const rawId = form.get("id")
  const rawFile = form.get("file")

  if (
    typeof rawOrg !== "string" ||
    typeof rawProject !== "string" ||
    typeof rawThread !== "string" ||
    typeof rawOp !== "string" ||
    typeof rawId !== "string"
  ) {
    return fail(400, INVALID)
  }
  if (rawFile === null || typeof rawFile === "string") return fail(400, INVALID)

  const base = multipartBaseSchema.safeParse({
    org: rawOrg,
    project: rawProject,
    thread: rawThread,
    op: rawOp,
    id: rawId,
  })
  if (!base.success) return fail(400, INVALID)

  const file = rawFile
  if (file.size > MAX_FILE_BYTES) return fail(413, "File is too large.")

  let message: string | null = null
  let parent: string | null = null

  if (base.data.op === "save") {
    const rawMessage = form.get("message")
    if (typeof rawMessage !== "string") return fail(400, INVALID)
    const parsedMessage = uuid.safeParse(rawMessage)
    if (!parsedMessage.success) return fail(400, INVALID)
    message = parsedMessage.data

    const rawParent = form.get("parent")
    if (rawParent !== null && rawParent !== "") {
      if (typeof rawParent !== "string") return fail(400, INVALID)
      const parsedParent = uuid.safeParse(rawParent)
      if (!parsedParent.success) return fail(400, INVALID)
      parent = parsedParent.data
    }
  } else {
    const rawMessage = form.get("message")
    const rawParent = form.get("parent")
    if ((rawMessage !== null && rawMessage !== "") || (rawParent !== null && rawParent !== "")) {
      return fail(400, INVALID)
    }
  }

  const scope: FileScope = {
    org: base.data.org,
    project: base.data.project === "" ? null : base.data.project,
    thread: base.data.thread,
  }

  const version = await putFile(admin, actor, scope, file, base.data.id, message, parent)
  return jsonResponse(cleanVersion(version))
}

export async function POST(req: Request): Promise<Response> {
  if (IS_RELEASE) return fail(404, "Unavailable.")

  const bearer = req.headers.get("authorization")
  if (!bearer?.startsWith("Bearer ")) return fail(401, "Sign in again.")

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key || !service) return fail(503, "Assistant unavailable.")

  const mediaType = (req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase()
  if (mediaType !== "application/json" && mediaType !== "multipart/form-data") return fail(400, INVALID)

  const maxBytes = mediaType === "application/json" ? MAX_JSON_BYTES : MAX_MULTIPART_BYTES
  if (!lengthWithin(req, maxBytes)) {
    return fail(413, mediaType === "application/json" ? "Request too large." : "File is too large.")
  }

  try {
    const auth = { persistSession: false, autoRefreshToken: false }
    const user: SupabaseClient = createClient(url, key, {
      auth,
      global: { headers: { Authorization: bearer } },
    })
    const {
      data: { user: me },
    } = await user.auth.getUser(bearer.slice(7))
    if (!me) return fail(401, "Sign in again.")

    const admin: SupabaseClient = createClient(url, service, { auth })

    if (mediaType === "application/json") return await handleJson(req, admin, me.id, service)
    return await handleMultipart(req, admin, me.id)
  } catch (error) {
    return failure(error)
  }
}

export async function GET(req: Request): Promise<Response> {
  if (IS_RELEASE) return fail(404, "Unavailable.")

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !service) return fail(503, "Unavailable.")

  try {
    const token = new URL(req.url).searchParams.get("token")
    if (!token) return fail(403, "Link expired or invalid.")

    const link = verifyLink(token, service)
    if (!link) return fail(403, "Link expired or invalid.")

    const admin: SupabaseClient = createClient(url, service, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    const payload = { op: "read", revision: link.revision }
    const row = await call<FileVersion & { key: string }>(admin, link.actor, link.scope, payload)
    const bytes = await readBytes(admin, row)
    await call<FileVersion & { key: string }>(admin, link.actor, link.scope, payload)

    const body = new ArrayBuffer(bytes.byteLength)
    new Uint8Array(body).set(bytes)

    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": attachment(row.name),
        "Content-Length": String(bytes.byteLength),
        "Content-Security-Policy": "sandbox; default-src 'none'",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    })
  } catch (error) {
    return failure(error)
  }
}
