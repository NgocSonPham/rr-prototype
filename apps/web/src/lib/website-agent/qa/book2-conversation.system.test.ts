// Real-model, revision-bound QA for the conversation checks added to the Book 2
// suite (#257). Run with BOOK2_SYSTEM_URL (a local Next app), the Supabase keys
// and a configured app model. The test seeds synthetic Book 2 data, runs each
// new scenario through the signed QA API, saves every run and evaluates the
// actual replies with the same evaluator the portal uses.
//
// It reports results; it does not assert that the current runtime passes. The
// failures are the point of the suite until the separately scoped runtime
// repair lands.
import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { createClient } from "@supabase/supabase-js"
import type { Database, Json } from "@rr/db"
import { expect, it } from "vitest"
import { bindHistoricalScenarios, evaluateStep, latestTurns, summarizeBook2 } from "./book2-eval"
import { BOOK2_SCENARIOS } from "./book2-suite"
import type { QaCatalog, QaRun, QaScope, QaVersion } from "./types"

const base = process.env.BOOK2_SYSTEM_URL
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const service = process.env.SUPABASE_SERVICE_ROLE_KEY
const auth = { persistSession: false, autoRefreshToken: false }
const original = new Set(["long-context", "context-boundary", "independent-thread"])

function local(target: string) {
  return ["localhost", "127.0.0.1"].includes(new URL(target).hostname)
}

it.skipIf(!base || !url || !anon || !service)("runs the Book 2 conversation checks on the real app model", async () => {
  if (!base || !url || !anon || !service || ![base, url].every(local)) {
    throw new Error("A disposable local Supabase and Next setup is required.")
  }
  const admin = createClient<Database>(url, service, { auth })
  const caller = createClient<Database>(url, anon, { auth })
  const password = randomUUID()
  const user = await admin.auth.admin.createUser({ email: `${randomUUID()}@example.com`, password, email_confirm: true })
  if (!user.data.user) throw new Error("Could not create the local QA user.")
  const ownerId = user.data.user.id
  const email = user.data.user.email!
  const workspace = { id: randomUUID(), name: "Book 2 conversation QA", slug: `book2-conversation-${randomUUID()}` }
  const scope: QaScope = { workspaceId: workspace.id, agentId: randomUUID(), widgetId: randomUUID() }
  expect((await admin.from("workspaces").insert(workspace)).error).toBeNull()
  expect((await admin.from("members").insert({ workspace_id: workspace.id, user_id: ownerId, role: "owner" })).error).toBeNull()
  expect((await admin.from("website_agents").insert({ id: scope.agentId, workspace_id: workspace.id, name: "iki" })).error).toBeNull()
  expect((await admin.from("chat_widgets").insert({
    id: scope.widgetId, agent_id: scope.agentId, workspace_id: workspace.id, name: "book2.qa.example",
    enabled: true, allowed_origins: ["https://book2.qa.example"], daily_cost_cap_usd: 50,
  })).error).toBeNull()

  const seed = JSON.parse(await readFile(new URL("../../../../../../scripts/demo/iki-book2/sync-agent.json", import.meta.url), "utf8")) as {
    persona: string
    skills: unknown
    brain_items: { title: string; body: string; kind: string; asks: string[] }[]
  }
  const brain = seed.brain_items.map((item) => ({
    ...item, id: randomUUID(), workspace_id: workspace.id, agent_id: scope.agentId, source: "rr", status: "active",
  }))
  expect((await admin.from("brain_items").insert(brain)).error).toBeNull()
  const versionId = randomUUID()
  expect((await admin.from("website_agent_versions").insert({
    id: versionId, agent_id: scope.agentId, workspace_id: workspace.id, number: 1, state: "published",
    snapshot: { persona: seed.persona, skills: seed.skills as Json, brain_item_ids: brain.map(({ id }) => id) }, source: "rr",
  })).error).toBeNull()
  expect((await admin.from("website_agents").update({ live_version_id: versionId }).eq("id", scope.agentId)).error).toBeNull()

  // A sentinel visitor thread proves the QA traffic stays out of the inbox.
  const conversationId = randomUUID()
  expect((await admin.from("widget_conversations").insert({
    id: conversationId, widget_id: scope.widgetId, workspace_id: workspace.id, visitor_id: randomUUID(),
  })).error).toBeNull()
  expect((await admin.from("widget_messages").insert({
    conversation_id: conversationId, workspace_id: workspace.id, sender: "visitor", body: "Synthetic inbox sentinel.",
  })).error).toBeNull()

  const login = await caller.auth.signInWithPassword({ email, password })
  expect(login.error).toBeNull()
  expect((await caller.rpc("set_active_project", { ws: workspace.id })).error).toBeNull()
  let token = login.data.session!.access_token
  const qa = async (action: string, fields: Record<string, unknown> = {}) => {
    const send = () => fetch(new URL("/api/website-agent/qa", base), {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ ...scope, action, ...fields }),
    })
    let response = await send()
    if (response.status === 401) {
      const again = await caller.auth.signInWithPassword({ email, password })
      if (again.error || !again.data.session) throw new Error("Could not refresh the signed QA session.")
      token = again.data.session.access_token
      response = await send()
    }
    return response
  }
  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
  const key = (runId: string, version: QaVersion) => ({
    runId, versionId: version.id, target: version.target, revision: version.revision,
  })

  const catalog: QaCatalog = await (await qa("list")).json()
  const live = catalog.versions.live
  if (!live) throw new Error("The synthetic agent has no live version.")
  const scenarios = BOOK2_SCENARIOS.filter(({ id }) => !original.has(id))
  const runs: QaRun[] = []
  for (const scenario of scenarios) {
    const runId = randomUUID()
    let current: QaRun | undefined
    for (const step of scenario.steps) {
      // A burst of real calls occasionally exceeds the provider in one turn.
      // Retry that turn in the same run; the saved transcript keeps both, and
      // the evaluator uses the last occurrence.
      for (let attempt = 0; attempt < 3; attempt += 1) {
        // Synthetic scope: no suite provenance here (it is gated on the configured
// Book 2 tuple). The full ordered runs are evaluated as historical transcripts.
        const response = await qa("send", {
          ...key(runId, live), turnId: randomUUID(), question: step.question,
        })
        if (!response.ok) throw new Error(`Scenario ${scenario.id} step ${step.id} was rejected: ${response.status}`)
        current = await response.json() as QaRun
        if (current.turns.at(-1)?.result.kind !== "error") break
        await pause(1500)
      }
      await pause(800)
    }
    if (!current) throw new Error(`Scenario ${scenario.id} produced no turn.`)
    const saved = await qa("save", {
      ...key(runId, live), checks: ["service", "grounding", "turn_checks"], turnCount: current.turns.length,
    })
    if (!saved.ok) throw new Error(`Scenario ${scenario.id} could not be saved: ${saved.status}`)
    runs.push(await saved.json() as QaRun)
  }

  const turns = runs.flatMap(({ turns: saved }) => saved)
  const errors = turns.filter(({ result }) => result.kind === "error").map(({ result }) => result.kind === "error" ? result.code : "")
  console.log("BOOK2_TURN_ERRORS", JSON.stringify(errors))
  // An operational turn error is recorded as a failed check, not hidden. Only
  // an unconfigured model would make the run meaningless; fail that loudly.
  expect(errors).not.toContain("provider_unconfigured")
  const found = latestTurns(runs, live.revision)
  const bindings = bindHistoricalScenarios(runs, live.revision)
  const rows = scenarios.flatMap((scenario) => {
    const binding = bindings.get(scenario.id)
    return scenario.steps.map((step, index) => {
      const turn = binding?.turns[index]
      const evaluation = evaluateStep(step, turn ? { runId: binding.runId, turn } : undefined)
      return {
        scenario: scenario.id,
        id: step.id,
        language: step.language,
        question: step.question,
        status: evaluation.status,
        reasons: evaluation.reasons,
        action: turn?.result.kind === "reply" ? turn.result.action : null,
        text: turn?.result.kind === "reply" ? turn.result.text : null,
        sources: turn?.result.kind === "reply" ? turn.result.sources.map(({ title }) => title) : [],
        runId: binding?.runId ?? null,
        recordedSteps: binding?.turns.length ?? 0,
      }
    })
  })
  const counts = summarizeBook2(rows.map(({ status }) => status))
  expect(found.size).toBeGreaterThan(0)
  expect(latestTurns(runs, "not-this-revision").size).toBe(0)
  const visitorCount = await admin.from("widget_conversations").select("id").eq("workspace_id", workspace.id)
  const messageCount = await admin.from("widget_messages").select("id").eq("workspace_id", workspace.id)
  expect(visitorCount.data).toHaveLength(1)
  expect(messageCount.data).toHaveLength(1)

  console.log("BOOK2_CONVERSATION_RESULTS", JSON.stringify({
    revision: live.revision,
    version: { id: live.id, number: live.number, target: live.target },
    counts,
    visitorInbox: { conversations: visitorCount.data?.length, messages: messageCount.data?.length },
    rows,
  }, null, 2))
}, 1_200_000)