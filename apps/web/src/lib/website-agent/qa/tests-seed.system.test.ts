// Run against a disposable local Supabase stack (NEXT_PUBLIC_SUPABASE_URL and
// SUPABASE_SERVICE_ROLE_KEY): the test creates and deletes its own projects.
import { book2Tests } from "./legacy-tests"
import { randomUUID } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import type { Database } from "@rr/db"
import { expect, it } from "vitest"
import { TEST_LIMITS } from "./owner-tests"
import { addTest, listTests, removeTest, removeTests, startTestRun, tagTests, updateTest, type TestScope } from "./tests-service"

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const adminKey = process.env.SUPABASE_SERVICE_ROLE_KEY
const auth = { persistSession: false, autoRefreshToken: false }

it.skipIf(!url || !adminKey)("keeps legacy tests isolated and preserves edits and removals", async () => {
  if (!url || !adminKey || !["localhost", "127.0.0.1"].includes(new URL(url).hostname)) throw new Error("A disposable local Supabase is required.")
  const admin = createClient<Database>(url, adminKey, { auth })
  const workspaceId = randomUUID()
  const book2 = { workspaceId, agentId: randomUUID(), widgetId: randomUUID(), canWrite: true, authorId: null } as unknown as TestScope
  const other = { ...book2, agentId: randomUUID(), widgetId: randomUUID() } as TestScope
  const version = { id: randomUUID(), revision: randomUUID(), number: 1, target: "live" as const }
  const versions = { draft: null, live: version }
  try {
    expect((await admin.from("workspaces").insert({ id: workspaceId, name: "Seeded tests QA" })).error).toBeNull()
    expect((await admin.from("website_agents").insert([book2, other].map(({ agentId }) => ({ id: agentId, workspace_id: workspaceId, name: "iki" })))).error).toBeNull()
    expect((await listTests(admin, book2, versions)).tests).toEqual([])
    const suite = book2Tests()
    // Recreate saved legacy data explicitly. Listing never writes these rows.
    expect((await admin.rpc("seed_website_agent_tests", {
      p_workspace_id: workspaceId, p_agent_id: book2.agentId,
      p_tests: suite.map(({ key, question, expectation, chain }) => ({ seed_key: key, question, expectation, chain: chain ?? null })),
    })).error).toBeNull()
    const rows = async (agentId: string) => (await admin.from("website_agent_tests").select("id, seed_key").eq("agent_id", agentId)).data ?? []

    // Concurrent reads preserve the saved order.
    const [first, second] = await Promise.all([listTests(admin, book2, versions), listTests(admin, book2, versions)])
    expect(await rows(book2.agentId)).toHaveLength(89)
    for (const catalog of [first, second]) {
      expect(catalog.tests.map(({ seed }) => seed)).toEqual(suite.map(({ key }) => key))
      expect(catalog.tests.every(({ key, origin }) => key.startsWith("own:") && origin === "seeded")).toBe(true)
    }
    expect(first.tests.find(({ seed }) => seed === suite.at(-1)!.key)?.chain).toEqual(suite.at(-1)!.chain)

    // Remove two built-in tests and reword a third: a later read copies nothing back.
    const [gone, alsoGone, kept] = first.tests
    await removeTest(admin, book2, gone.key.slice(4))
    await removeTest(admin, book2, alsoGone.key.slice(4))
    const edited = await updateTest(admin, book2, kept.key.slice(4), kept.question, "Reworded by the owner.")
    expect(edited).toMatchObject({ key: kept.key, origin: "seeded", seed: kept.seed, expectation: "Reworded by the owner." })
    const after = await listTests(admin, book2, versions)
    expect(after.tests).toHaveLength(87)
    expect(after.tests.map(({ key }) => key)).not.toContain(gone.key)
    expect(after.tests.find(({ key }) => key === kept.key)?.expectation).toBe("Reworded by the owner.")
    expect(await rows(book2.agentId)).toHaveLength(87)

    // The owner's own test sits beside them, newest first; the limit counts every test.
    const own = await addTest(admin, book2, "Do you ship to Vietnam?", "Say where the ebook is sold.")
    expect((await listTests(admin, book2, versions)).tests[0]).toEqual(own)
    expect(TEST_LIMITS.perAgent).toBeGreaterThanOrEqual(89 + 200)

    // A run checks the rows, with the suite keys that pick the authored checks.
    const run = await startTestRun(admin, book2, versions)
    expect(run.cases).toHaveLength(88)
    expect(run.cases.filter(({ seed }) => seed).map(({ seed }) => seed)).toEqual(suite.slice(2).map(({ key }) => key))
    expect(run.cases.filter(({ chain }) => chain)).toHaveLength(suite.filter(({ chain }) => chain).length)

    // Tags: saved cleaned with a test, then added and removed on many at once.
    const tagged = await updateTest(admin, book2, own.key.slice(4), own.question, own.expectation, [" Shipping ", "shipping", "VIP"])
    expect(tagged.tags).toEqual(["shipping", "vip"])
    const many = [own, ...after.tests.slice(0, 2)].map(({ key }) => key.slice(4))
    const { tagged: changed } = await tagTests(admin, book2, many, ["Launch", "vip"], ["shipping"])
    expect(new Map(changed.map(({ key, tags }) => [key, tags]))).toEqual(new Map([
      [own.key, ["vip", "launch"]], [after.tests[0].key, ["launch", "vip"]], [after.tests[1].key, ["launch", "vip"]],
    ]))
    // At most 20 tags: an add past that keeps the first 20.
    const crowded = await tagTests(admin, book2, [own.key.slice(4)], Array.from({ length: 20 }, (_, index) => `t${index}`), [])
    expect(crowded.tagged[0].tags).toHaveLength(20)
    expect((await tagTests(admin, book2, [own.key.slice(4)], [], crowded.tagged[0].tags)).tagged[0].tags).toEqual([])
    // Another agent's test is never touched.
    const stranger = await addTest(admin, other, "Hi?", "Greet.")
    expect((await tagTests(admin, book2, [stranger.key.slice(4)], ["x"], [])).tagged).toEqual([])
    expect((await removeTests(admin, book2, [stranger.key.slice(4)])).removed).toEqual([])
    await removeTest(admin, other, stranger.key.slice(4))

    // Any other assistant gets no built-in tests.
    expect((await listTests(admin, other, versions)).tests).toEqual([])
    expect(await rows(other.agentId)).toEqual([])
  } finally {
    await admin.from("workspaces").delete().eq("id", workspaceId)
  }
}, 60_000)
