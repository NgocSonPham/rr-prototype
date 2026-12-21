// Run explicitly with a fresh loopback stack seeded with the crew, email confirmation off,
// and a Full server pointing at it. Creates disposable users, companies and projects.
import assert from "node:assert/strict"
import crypto from "node:crypto"
import { createClient } from "@supabase/supabase-js"
const { ASSET_TEST_APP: base, ASSET_TEST_SUPABASE: url, ASSET_TEST_ANON: anon } = process.env
for (const origin of [base, url]) assert.match(origin || "", /^http:\/\/127\.0\.0\.1:\d+$/)
const client = createClient(url, anon)
async function go() {
  const run = crypto.randomUUID()
  const {
    data: { session },
  } = await client.auth.signUp({ email: "assets-" + run + "@example.com", password: crypto.randomUUID() })
  assert.ok(session, "Use a disposable local stack with confirmations disabled")
  const org = {
    id: (await client.rpc("create_organization", { org_name: "Test assets", org_slug: "assets-" + run }))
      .data,
  }
  const other = {
    id: (await client.rpc("create_organization", { org_name: "Other company", org_slug: "other-" + run }))
      .data,
  }
  const project = async (label) => ({
    id: (
      await client.rpc("create_org_project", {
        org: org.id,
        project_name: label + " " + run,
        project_meta: { created_from: "rr-entry" },
        request_id: crypto.randomUUID(),
      })
    ).data,
  })
  const a = await project("Alpha"),
    b = await project("Beta")
  const activate = async (p) =>
    assert.equal((await client.rpc("set_active_project", { ws: p.id })).error, null)
  await activate(a)
  const scope = { company: org.id, project: a.id, user: session.user.id, library: "project" }
  async function api(action, fields = {}, denied = false, token = session.access_token) {
    const args = { ...scope, ...fields, action }
    const headers = { Authorization: "Bearer " + token }
    let body
    if (args.file) {
      body = new FormData()
      for (const [k, v] of Object.entries(args)) body.append(k, v ?? "")
    } else {
      headers["Content-Type"] = "application/json"
      body = JSON.stringify(args)
    }
    const response = await fetch(base + "/api/assets", { method: "POST", headers, body })
    const result = await response.json()
    if (denied)
      assert.ok(
        response.status >= 400 && response.status < 500,
        action + " expected denial " + response.status,
      )
    else if (!response.ok) throw Error(action + ": " + response.status + " " + result.error)
    return result
  }
  const shared = { library: "company" }
  const query = "verify" + Date.now(),
    name = query + ".txt"
  const bytes = "A synthetic brief for project A."
  const count = async () => (await list()).length + (await list(shared)).length
  const list = async (fields = {}) => (await api("list", { query, ...fields })).items
  const file = new File([bytes], name, { type: "text/plain" })
  await api("upload", { file, category: "Document", tags: "verification" })
  const [source] = await list()
  assert.equal(source.name, name)
  assert.ok(!source.object_path)
  await api("list", { company: other.id }, true)
  await api("list", { project: b.id }, true)
  await api("list", { user: crypto.randomUUID() }, true)
  await api("upload", { file: new File(["{}"], "profile.json", { type: "application/json" }) }, true)
  const outsider = createClient(url, anon)
  const {
    data: { session: foreign },
  } = await outsider.auth.signUp({
    email: "outside" + Date.now() + "@example.com",
    password: crypto.randomUUID(),
  })
  assert.ok(foreign)
  await api("list", { ...shared, project: null, user: foreign.user.id }, true, foreign.access_token)
  assert.ok((await client.from("library_assets").select("*")).error)
  assert.ok((await client.rpc("asset_catalog", { company: org.id, project: a.id, shared: false })).error)
  console.log(
    "PASS user mismatch, outsider, cross-org, inactive project, config file, direct table and catalog denied",
  )
  const id = source.id
  await Promise.all([api("publish", { id }), api("publish", { id })])
  await api("publish", { id })
  const companyRows = await list(shared)
  assert.equal(companyRows.length, 1)
  const ref = { ...shared, id: companyRows[0].id }
  const before = await count()
  await api("use", ref)
  await api("use", ref)
  assert.equal(await count(), before)
  assert.equal((await list({ ...shared, linkedOnly: true })).length, 1)
  await api("remove", ref, true)
  assert.equal((await list({ ...shared, project: null })).length, 1)
  console.log("PASS concurrent publish retry, attachment reuse, linked deletion protection")
  await api("detach", ref)
  await api("clone", ref)
  await api("clone", ref)
  const rows = await list()
  assert.equal(rows.length, 2)
  const copy = rows.find((r) => r.id !== id)
  await api("rename", { id: copy.id, name: query + "-renamed.txt" })
  assert.equal((await list(shared))[0].name, name)
  await api("remove", { id })
  const read = async (fields) => await (await fetch((await api("download", fields)).url)).text()
  assert.equal(await read(ref), bytes)
  await activate(b)
  await api("list", {}, true)
  await api("download", { project: b.id, id: copy.id }, true)
  assert.equal((await list({ ...shared, project: b.id })).length, 1)
  await activate(a)
  await api("remove", ref)
  assert.equal(await read({ id: copy.id }), bytes)
  await api("remove", { id: copy.id })
  console.log("PASS clone retry, rename, source deletion, download bytes independent, switch isolation")
}
await go()
