// Deterministic system proof for the round-five review items on a disposable
// local Supabase stack (#257 R2/R3). It is skipped unless the stack env and
// BOOK2_R5_SYSTEM=1 are set, so CI and unit runs never touch a database.
//
// It proves:
//   - the signed QA catalogue keeps item attribution complete at the supported
//     maximum (1,000 saved plus 100 unsaved runs), where the old unscoped
//     provenance query was capped at the 1,000-row API limit;
//   - manual practice rejects suite selection and stays unattributed;
//   - a disabled widget blocks an attributed continuation, and re-enabling it
//     lets the same continuation through;
//   - the legacy RPC refuses an attributed run while a manual run still works;
//   - the suite RPC locks widget-then-agent and the legacy provenance check
//     runs under the agent lock (source-order proof), and an overlapping
//     suite+binding pair completes without a deadlock.
import { execFile } from "node:child_process"
import { randomUUID } from "node:crypto"
import { promisify } from "node:util"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@rr/db"
import { expect, it } from "vitest"
import type { AgentModel } from "../types"
import { BOOK2_SCENARIOS } from "./book2-suite"
import { handleQa } from "./http"
import { qaCatalog } from "./service"
import type { QaCatalog, QaRun, QaVersions, QaVersion } from "./types"

const execFileAsync = promisify(execFile)
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const service = process.env.SUPABASE_SERVICE_ROLE_KEY
const dbUrl = process.env.BOOK2_R5_DB_URL
const enabled = process.env.BOOK2_R5_SYSTEM === "1" && !!url && !!anon && !!service
const auth = { persistSession: false, autoRefreshToken: false }

type Scope = { workspaceId: string; agentId: string; widgetId: string }

async function psql(sql: string): Promise<string> {
  if (!dbUrl) throw new Error("BOOK2_R5_DB_URL is required for the database proofs")
  const { stdout } = await execFileAsync("psql", [dbUrl, "-v", "ON_ERROR_STOP=1", "-At", "-c", sql])
  return stdout.trim()
}

async function seedScope(admin: SupabaseClient<Database>, ownerId: string, name: string) {
  const scope: Scope = { workspaceId: randomUUID(), agentId: randomUUID(), widgetId: randomUUID() }
  expect((await admin.from("workspaces").insert({ id: scope.workspaceId, name })).error).toBeNull()
  expect((await admin.from("members").insert({
    workspace_id: scope.workspaceId, user_id: ownerId, role: "owner",
  })).error).toBeNull()
  expect((await admin.from("website_agents").insert({
    id: scope.agentId, workspace_id: scope.workspaceId, name: "iki",
  })).error).toBeNull()
  expect((await admin.from("chat_widgets").insert({
    id: scope.widgetId, agent_id: scope.agentId, workspace_id: scope.workspaceId, name,
    enabled: true, allowed_origins: ["https://book2.qa.example"], daily_cost_cap_usd: 5,
  })).error).toBeNull()
  const versionId = randomUUID()
  const version = await admin.from("website_agent_versions").insert({
    id: versionId, agent_id: scope.agentId, workspace_id: scope.workspaceId, number: 1,
    state: "published", source: "rr",
    snapshot: { persona: "You are iki.", skills: [], brain_item_ids: [] },
  }).select("id, revision").single()
  expect(version.error).toBeNull()
  expect((await admin.from("website_agents").update({ live_version_id: versionId }).eq("id", scope.agentId)).error)
    .toBeNull()
  const live: QaVersion = { id: versionId, revision: version.data!.revision, number: 1, target: "live" }
  return { scope, live }
}


const model: AgentModel = async () => ({
  json: { action: "answer", reply: "Grounded answer.", cited_ids: [], confidence: 0.8 },
  usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15, costUsd: 0.001 },
  model: "deterministic-review-double",
  attempts: 1,
})

function qaCall(token: string, base: string, body: Record<string, unknown>) {
  return handleQa(new Request(new URL("/api/website-agent/qa", base), {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  }), model)
}

it.skipIf(!enabled)("keeps attribution complete at the run limit and aligns the write locks (#257 R2/R3)", async () => {
  if (!url || !anon || !service) throw new Error("A disposable local Supabase is required.")
  const admin = createClient<Database>(url, service, { auth })
  // The generated types mark the two QA tables' Insert as `never` because RLS
  // is enabled and only the service role writes them, so the out-of-band seed
  // uses an untyped service client. Product assertions still use `admin`.
  const seed = createClient(url, service, { auth })
  const caller = createClient<Database>(url, anon, { auth })
  const email = `${randomUUID()}@example.com`
  const password = randomUUID()
  const owner = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  expect(owner.error).toBeNull()
  const ownerId = owner.data.user!.id

  // ---- R2: complete item attribution at 1,000 saved + 100 unsaved runs ----
  const max = await seedScope(admin, ownerId, "book2.max.example")
  const SAVED = 1000
  const UNSAVED = 100
  const now = Date.now()
  const runs = Array.from({ length: SAVED + UNSAVED }, (_, index) => ({
    id: randomUUID(),
    workspace_id: max.scope.workspaceId,
    agent_id: max.scope.agentId,
    version_id: max.live.id,
    revision: max.live.revision,
    version_number: 1,
    target: "live",
    author_id: ownerId,
    saved_at: index < SAVED ? new Date(now - index * 1000).toISOString() : null,
    updated_at: new Date(now - index * 1000).toISOString(),
  }))
  for (let index = 0; index < runs.length; index += 200) {
    const batch = runs.slice(index, index + 200)
    expect((await seed.from("website_agent_qa_runs").insert(batch)).error).toBeNull()
  }
  const provenance = runs.map((run, index) => ({
    run_id: run.id, workspace_id: max.scope.workspaceId, agent_id: max.scope.agentId,
    widget_id: max.scope.widgetId, version_id: max.live.id, revision: max.live.revision,
    target: "live" as const, suite: "book2" as const,
    case_id: `about-en-${index}`, scenario_id: null,
  }))
  for (let index = 0; index < provenance.length; index += 200) {
    const batch = provenance.slice(index, index + 200)
    expect((await seed.from("website_agent_qa_run_provenance").insert(batch)).error).toBeNull()
  }
  expect(await psql(`select count(*) from public.website_agent_qa_run_provenance
    where agent_id = '${max.scope.agentId}' and workspace_id = '${max.scope.workspaceId}'`)).toBe("1100")
  // The previous unscoped query includes the 100 unsaved rows and is capped at
  // the API row limit, so 100 saved runs lose their attribution.
  const unscoped = await admin.from("website_agent_qa_run_provenance")
    .select("run_id, widget_id, suite, case_id, scenario_id, revision, target")
    .eq("agent_id", max.scope.agentId).eq("workspace_id", max.scope.workspaceId)
  expect(unscoped.error).toBeNull()
  expect(unscoped.data!.length).toBe(1000)

  const versions: QaVersions = { live: max.live, draft: null }
  const authorized = {
    ...max.scope, canWrite: true, authorId: ownerId, liveId: max.live.id,
    site: { id: max.scope.widgetId, daily_cost_cap_usd: 5 },
  }
  const catalog: QaCatalog = await qaCatalog(admin, authorized, versions)
  expect(catalog.runs).toHaveLength(1000)
  expect(catalog.runs.filter((run) => run.provenance?.widgetId === max.scope.widgetId)).toHaveLength(1000)

  // ---- Signed multi-step start / continuation / save ----
  const signed = await seedScope(admin, ownerId, "book2.signed.example")
  const login = await caller.auth.signInWithPassword({ email, password })
  expect(login.error).toBeNull()
  const token = login.data.session!.access_token
  const scenario = BOOK2_SCENARIOS[0]
  const runId = randomUUID()
  const key = { versionId: signed.live.id, target: "live", revision: signed.live.revision }
  const attempt = await qaCall(token, url, {
    ...signed.scope, ...key, action: "send", runId, turnId: randomUUID(),
    question: scenario.steps[0].question, suite: "book2", scenarioId: scenario.id,
  })
  expect(attempt.status).toBe(400)
  const start = await qaCall(token, url, {
    ...signed.scope, ...key, action: "send", runId, turnId: randomUUID(), question: scenario.steps[0].question,
  })
  expect(start.status).toBe(200)
  const started: QaRun = await start.json()
  expect(started.provenance).toBeNull()
  const next = await qaCall(token, url, {
    ...signed.scope, ...key, action: "send", runId, turnId: randomUUID(),
    question: scenario.steps[1].question,
  })
  expect(next.status).toBe(200)
  const continued: QaRun = await next.json()
  expect(continued.turns).toHaveLength(2)
  expect(continued.provenance).toBeNull()
  const saved = await qaCall(token, url, {
    ...signed.scope, ...key, action: "save", runId, checks: ["service"], turnCount: 2,
  })
  expect(saved.status).toBe(200)
  expect((await saved.json()).savedAt).toBeTruthy()

  // ---- Disabled widget blocks an attributed continuation ----
  const disabledRun = randomUUID()
  const begin = await qaCall(token, url, {
    ...signed.scope, ...key, action: "send", runId: disabledRun, turnId: randomUUID(),
    question: scenario.steps[0].question,
  })
  expect(begin.status).toBe(200)
  const addLegacyAttribution = async (id: string) => {
    expect((await seed.from("website_agent_qa_run_provenance").insert({
      run_id: id, workspace_id: signed.scope.workspaceId, agent_id: signed.scope.agentId,
      widget_id: signed.scope.widgetId, version_id: signed.live.id, revision: signed.live.revision,
      target: "live", suite: "book2", scenario_id: scenario.id,
    })).error).toBeNull()
  }
  await addLegacyAttribution(disabledRun)
  expect((await admin.from("chat_widgets").update({ enabled: false })
    .eq("id", signed.scope.widgetId)).error).toBeNull()
  const blocked = await qaCall(token, url, {
    ...signed.scope, ...key, action: "send", runId: disabledRun, turnId: randomUUID(),
    question: scenario.steps[1].question,
  })
  expect(blocked.status).toBe(403)
  expect(await blocked.json()).toMatchObject({ error: "qa_forbidden" })
  expect((await admin.from("chat_widgets").update({ enabled: true })
    .eq("id", signed.scope.widgetId)).error).toBeNull()
  const allowed = await qaCall(token, url, {
    ...signed.scope, ...key, action: "send", runId: disabledRun, turnId: randomUUID(),
    question: scenario.steps[1].question,
  })
  expect(allowed.status).toBe(200)

  // ---- Legacy RPC: refuses the attributed run, still serves a manual run ----
  const legacy = (fields: Record<string, unknown>) => admin.rpc("update_website_agent_qa_run", fields as never)
  const refused = await legacy({
    p_workspace_id: signed.scope.workspaceId, p_agent_id: signed.scope.agentId,
    p_run_id: disabledRun, p_actor_id: ownerId, p_target: "live", p_version_id: signed.live.id,
    p_revision: signed.live.revision, p_operation: "save", p_checks: ["service"], p_turn_count: 2,
  })
  expect(refused.error?.code).toBe("42501")

  const manualRun = randomUUID()
  const manualTurn = randomUUID()
  const manualLease = randomUUID()
  const manualBegin = await legacy({
    p_workspace_id: signed.scope.workspaceId, p_agent_id: signed.scope.agentId,
    p_run_id: manualRun, p_actor_id: ownerId, p_target: "live", p_version_id: signed.live.id,
    p_revision: signed.live.revision, p_operation: "begin", p_turn_id: manualTurn, p_lease: manualLease,
  })
  expect(manualBegin.error).toBeNull()
  const manualFinish = await legacy({
    p_workspace_id: signed.scope.workspaceId, p_agent_id: signed.scope.agentId,
    p_run_id: manualRun, p_actor_id: ownerId, p_target: "live", p_version_id: signed.live.id,
    p_revision: signed.live.revision, p_operation: "finish", p_turn_id: manualTurn, p_lease: manualLease,
    p_result: { question: "Manual question", result: { kind: "error", code: "turn_unavailable" } },
  })
  expect(manualFinish.error).toBeNull()
  const manualSave = await legacy({
    p_workspace_id: signed.scope.workspaceId, p_agent_id: signed.scope.agentId,
    p_run_id: manualRun, p_actor_id: ownerId, p_target: "live", p_version_id: signed.live.id,
    p_revision: signed.live.revision, p_operation: "save", p_checks: ["service"], p_turn_count: 1,
  })
  expect(manualSave.error).toBeNull()
  expect(await psql(`select count(*) from public.website_agent_qa_run_provenance
    where run_id = '${manualRun}'`)).toBe("0")

  // ---- R3: source lock order and no deadlock under action overlap ----
  const suiteBody = await psql(`select prosrc from pg_proc
    where proname = 'update_website_agent_qa_run_with_provenance'`)
  const widgetLock = suiteBody.search(/from public\.chat_widgets[\s\S]*?for share/)
  const agentLock = suiteBody.search(/from public\.website_agents[\s\S]*?for update/)
  expect(widgetLock).toBeGreaterThanOrEqual(0)
  expect(agentLock).toBeGreaterThan(widgetLock)
  const legacyBody = await psql(`select prosrc from pg_proc
    where proname = 'update_website_agent_qa_run'`)
  expect(legacyBody.indexOf("for update"))
    .toBeLessThan(legacyBody.indexOf("from public.website_agent_qa_run_provenance"))

  // Hold the agent row, then overlap a suite continuation (widget share then
  // agent) with the binding RPC (widget update then agent). The widget-first
  // order lets both finish once the agent lock is released; the old
  // agent-first suite order could deadlock here.
  const overlapRun = randomUUID()
  const overlapBegin = await qaCall(token, url, {
    ...signed.scope, ...key, action: "send", runId: overlapRun, turnId: randomUUID(),
    question: scenario.steps[0].question,
  })
  expect(overlapBegin.status).toBe(200)
  await addLegacyAttribution(overlapRun)
  const hold = execFileAsync("psql", [dbUrl!, "-v", "ON_ERROR_STOP=1", "-At", "-c",
    `begin; select 1 from public.website_agents where id = '${signed.scope.agentId}' for update; select pg_sleep(2); commit;`])
  await new Promise((resolve) => setTimeout(resolve, 300))
  const suiteWrite = admin.rpc("update_website_agent_qa_run_with_provenance", {
    p_workspace_id: signed.scope.workspaceId, p_agent_id: signed.scope.agentId,
    p_run_id: overlapRun, p_actor_id: ownerId, p_target: "live", p_version_id: signed.live.id,
    p_revision: signed.live.revision, p_operation: "begin", p_turn_id: randomUUID(),
    p_lease: randomUUID(), p_widget_id: signed.scope.widgetId,
  })
  await new Promise((resolve) => setTimeout(resolve, 300))
  const binding = admin.rpc("bind_website_agent_widget", {
    p_workspace_id: signed.scope.workspaceId, p_agent_id: signed.scope.agentId,
    p_actor_id: ownerId, p_widget_id: signed.scope.widgetId, p_new_name: "Website chat",
    p_origins: ["https://book2.qa.example"], p_patterns: [], p_request_id: randomUUID(),
  })
  const [, suiteResult, bindingResult] = await Promise.all([hold, suiteWrite, binding])
  expect(suiteResult.error).toBeNull()
  expect(bindingResult.error).toBeNull()
}, 120_000)