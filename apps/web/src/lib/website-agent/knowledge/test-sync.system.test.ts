// Run against a throwaway seeded local Supabase and a local web server.
import { randomUUID } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import type { Database } from "@rr/db"
import { expect, it } from "vitest"

const base = process.env.KNOWLEDGE_SYNC_URL ?? ""
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""
const local = (value: string) => /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(value)

it.skipIf(!local(base) || !local(url))("syncs only confirmed draft sources, with scoped retries and owner protection", async () => {
  const admin = createClient<Database>(url, process.env.SUPABASE_SERVICE_ROLE_KEY!)
  const owner = createClient<Database>(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
  const session = (await owner.auth.signInWithPassword({ email: "demo@workoptional.ai", password: "demo-password" })).data.session!
  const projects = (await owner.rpc("list_projects" as never)).data as unknown as { id: string; active: boolean }[]
  const workspace_id = projects.find((project) => project.active)!.id
  const agent_id = randomUUID()
  const other = randomUUID()
  const scope = { workspace_id, agent_id }
  const call = async (action: string, fields = {}, path = "") => {
    const response = await fetch(base + "/api/website-agent/knowledge" + path, {
      method: "POST", headers: { authorization: "Bearer " + session.access_token, "content-type": "application/json" },
      body: JSON.stringify({ ...scope, action, ...fields }),
    })
    const result = await response.json()
    expect(response.status, JSON.stringify(result)).toBe(200)
    return result
  }
  const tests = async () => (await admin.from("website_agent_tests").select("*").eq("agent_id", agent_id).throwOnError()).data!
  const sync = (ids: string[], removed: string[] = []) => call("sync_tests", { ids, removed })
  try {
    await admin.from("website_agents").insert([agent_id, other].map((id) => ({ id, workspace_id, name: id, persona: "P" }))).throwOnError()
    const upload_id = randomUUID()
    const preview = ["Cost?", "Hours?", "HOLD Q51", "Internal notes", "Unchecked?"].map((title, i) => ({
      key: String(i), kind: "faq", title, body: "Answer " + i, questions: [],
    }))
    await admin.from("website_agent_uploads").insert({
      ...scope, id: upload_id, status: "ready", file_name: "demo.md", file_kind: "md", size_bytes: 100, storage_path: upload_id, preview,
    }).throwOnError()
    expect(await tests()).toEqual([])
    const saved = await call("accept", { upload_id, revision: "live:none", items: preview.slice(0, 4) }, "/uploads")
    const [price, hours] = saved.created_ids
    await admin.from("website_agent_tests").insert([
      { ...scope, agent_id: other, question: "Cost?", expectation: "Other assistant", knowledge_id: price },
      { ...scope, question: "Hours?", expectation: "Owner text" },
    ]).throwOnError()
    expect(await sync([...saved.created_ids, price, randomUUID()])).toEqual({ created: 1, updated: 0, review: 1, unchanged: 0, failed: [] })
    expect(await sync([price])).toMatchObject({ unchanged: 1 })
    const rows = await tests()
    expect(rows).toHaveLength(2)
    expect(rows.find((row) => row.knowledge_id === hours)).toMatchObject({ expectation: "Owner text", knowledge_review: "compare" })
    const original = rows.find((row) => row.knowledge_id === price)!
    const edit = (revision: string, body: string) => call("update", { revision, id: price, item: { title: "Price?", body } })
    const edited = await edit(saved.revision, "Ten dollars")
    expect(await sync([price])).toMatchObject({ updated: 1 })
    const current = (await tests()).find((row) => row.id === original.id)!
    expect(current).toMatchObject({ question: "Price?", expectation: "Gives this answer: Ten dollars" })
    expect(current.knowledge_version).not.toBe(original.knowledge_version)
    await admin.from("website_agent_tests").update({ expectation: "Keep this" }).eq("id", original.id).throwOnError()
    const next = await edit(edited.revision, "Twenty dollars")
    expect(await sync([price])).toMatchObject({ review: 1 })
    expect((await tests()).find((row) => row.id === original.id)).toMatchObject({ expectation: "Keep this", knowledge_review: "compare" })
    await call("delete", { revision: next.revision, id: price })
    expect(await sync([], [price])).toMatchObject({ review: 1 })
    expect((await tests()).find((row) => row.id === original.id)).toMatchObject({ knowledge_review: "missing" })
    expect((await admin.from("website_agent_tests").select("expectation").eq("agent_id", other).single()).data?.expectation).toBe("Other assistant")
    expect((await admin.from("website_agent_test_runs").select("id").eq("agent_id", agent_id)).data).toEqual([])
    expect((await admin.from("website_agents").select("live_version_id").eq("id", agent_id).single()).data?.live_version_id).toBeNull()
  } finally {
    await admin.from("website_agents").delete().in("id", [agent_id, other]).throwOnError()
  }
}, 60000)
