import assert from "node:assert/strict"
import test from "node:test"

import {
  createPostgresFilesTable,
  createSupabaseStorage,
  storageObjectName,
  type SqlQuery,
} from "../src/index.ts"

const WORKSPACE = "ws-1"
const CAMPAIGN = "camp-1"

test("storage objects live under the workspace folder in the #66 shape", () => {
  assert.equal(
    storageObjectName(WORKSPACE, "blackboard/camp-1/brief.md"),
    "ws-1/camp-1/brief.md",
  )
  assert.equal(storageObjectName(WORKSPACE, "uploads/notes.csv"), "ws-1/uploads/notes.csv")
  assert.throws(() => storageObjectName(WORKSPACE, "blackboard/../secret.md"), /leave its folder/)
})

test("supabase storage puts the markdown blob with the service role and upserts", async () => {
  const requests: { url: string; init?: RequestInit }[] = []
  const storage = createSupabaseStorage({
    url: "http://127.0.0.1:59521/",
    serviceRoleKey: "service-key",
    bucket: "campaign-files",
    workspaceId: WORKSPACE,
    fetch: (async (url: string | URL | Request, init?: RequestInit) => {
      requests.push({ url: String(url), init })
      return new Response(JSON.stringify({ Key: "ok" }), { status: 200 })
    }) as unknown as typeof fetch,
  })

  await storage.put("blackboard/camp-1/brief.md", "# Brief")

  assert.equal(requests.length, 1)
  const [request] = requests
  assert.equal(
    request.url,
    "http://127.0.0.1:59521/storage/v1/object/campaign-files/ws-1/camp-1/brief.md",
  )
  assert.equal(request.init?.method, "POST")
  const headers = new Headers(request.init?.headers)
  assert.equal(headers.get("authorization"), "Bearer service-key")
  assert.equal(headers.get("apikey"), "service-key")
  assert.equal(headers.get("x-upsert"), "true")
  assert.equal(headers.get("content-type"), "text/markdown; charset=utf-8")
  assert.equal(request.init?.body, "# Brief")
})

test("an SVG logo is stored as image/svg+xml so the Brand kit can show it", async () => {
  const types: (string | null)[] = []
  const storage = createSupabaseStorage({
    url: "http://127.0.0.1:59521",
    serviceRoleKey: "k",
    bucket: "campaign-files",
    workspaceId: WORKSPACE,
    fetch: (async (_url: string | URL | Request, init?: RequestInit) => {
      types.push(new Headers(init?.headers).get("content-type"))
      return new Response("{}", { status: 200 })
    }) as unknown as typeof fetch,
  })
  await storage.put("brand/logos/1-wordmark.svg", "<svg/>")
  await storage.put("brand/profile.json", "{}")
  assert.deepEqual(types, ["image/svg+xml", "application/json; charset=utf-8"])
})

test("supabase storage reads the authenticated route and maps 404 to null", async () => {
  const urls: string[] = []
  let status = 200
  const storage = createSupabaseStorage({
    url: "http://127.0.0.1:59521",
    serviceRoleKey: "service-key",
    bucket: "campaign-files",
    workspaceId: WORKSPACE,
    fetch: (async (url: string | URL | Request) => {
      urls.push(String(url))
      return status === 200 ? new Response("# Brief", { status: 200 }) : new Response("not found", { status: 404 })
    }) as unknown as typeof fetch,
  })

  assert.equal(await storage.get("blackboard/camp-1/brief.md"), "# Brief")
  assert.equal(
    urls[0],
    "http://127.0.0.1:59521/storage/v1/object/authenticated/campaign-files/ws-1/camp-1/brief.md",
  )

  status = 404
  assert.equal(await storage.get("blackboard/camp-1/brief.md"), null)
})

test("supabase storage reports a failed write instead of dropping the artifact", async () => {
  const storage = createSupabaseStorage({
    url: "http://127.0.0.1:59521",
    serviceRoleKey: "service-key",
    bucket: "campaign-files",
    workspaceId: WORKSPACE,
    fetch: (async () => new Response("bucket missing", { status: 400 })) as unknown as typeof fetch,
  })

  await assert.rejects(storage.put("blackboard/camp-1/brief.md", "x"), /storage put .* failed: 400/)
})

test("the files table finds and upserts a blackboard artifact", async () => {
  const calls: { text: string; values: readonly unknown[] }[] = []
  const row = {
    id: "file-1",
    workspace_id: WORKSPACE,
    campaign_id: CAMPAIGN,
    name: "brief",
    path: "blackboard/camp-1/brief.md",
    kind: "blackboard",
    mime_type: "text/markdown",
    size: "42",
  }
  const query: SqlQuery = async (text, values) => {
    calls.push({ text: text.replace(/\s+/g, " "), values })
    return text.trimStart().startsWith("select") ? [row] : []
  }
  const files = createPostgresFilesTable(query, WORKSPACE)

  const found = await files.findArtifact(CAMPAIGN, "brief")
  assert.deepEqual(found, {
    id: "file-1",
    workspace_id: WORKSPACE,
    campaign_id: CAMPAIGN,
    name: "brief",
    path: "blackboard/camp-1/brief.md",
    kind: "blackboard",
    mime_type: "text/markdown",
    size: 42,
  })
  assert.deepEqual(calls[0].values, [WORKSPACE, CAMPAIGN, "brief"])

  await files.upsertArtifact({
    id: "file-2",
    workspace_id: WORKSPACE,
    campaign_id: CAMPAIGN,
    name: "personas",
    path: "blackboard/camp-1/personas.md",
    kind: "blackboard",
    mime_type: "text/markdown",
    size: 12,
  })
  assert.match(calls[1].text, /insert into public\.files/)
  assert.match(calls[1].text, /on conflict \(id\) do update/)
  assert.deepEqual(calls[1].values, [
    "file-2",
    WORKSPACE,
    CAMPAIGN,
    "personas",
    "blackboard/camp-1/personas.md",
    "blackboard",
    "text/markdown",
    12,
    null, // task_id: not set, so the stored one is kept
    null, // created_by
  ])

  await assert.rejects(
    files.upsertArtifact({
      id: "file-3",
      workspace_id: "ws-other",
      campaign_id: CAMPAIGN,
      name: "brief",
      path: "blackboard/camp-1/brief.md",
      kind: "blackboard",
      mime_type: "text/markdown",
      size: 1,
    }),
    /not ws-1/,
  )
})

