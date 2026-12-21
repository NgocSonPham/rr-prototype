import { randomUUID } from "node:crypto"
import type { Database, Json } from "@rr/db"
import type { Caller, Db } from "../../connect/server"
import { checkDailyCost, recordCost } from "../../widget-security/limits"
import { openCheckpoint } from "../checkpoint-store"
import { enabled as contextEnabled } from "../context-budget"
import { runTurn } from "../reply"
import { recoverTurn } from "../turn"
import { boundedHistory, loadVersionContext } from "../store"
import type { AgentModel, TurnResult } from "../types"
import { QaError } from "./errors"
import type {
  QaCheck, QaProvenance, QaRun, QaScope, QaSummary, QaTarget, QaTurn, QaVersion, QaVersions,
} from "./types"

type Row = Database["public"]["Tables"]["website_agent_qa_runs"]["Row"]
type RunKey = { runId: string; target: QaTarget; versionId: string; revision: string }
const summaryColumns = "id, version_id, version_number, revision, target, author_id, saved_at"
// The API row limit (supabase/config.toml max_rows) is 1,000. Query provenance
// in batches of saved run ids so each response stays well below it.
const PROVENANCE_BATCH = 200

export async function resolveQaScope(caller: Caller, scope: QaScope) {
  const { workspaceId, agentId, widgetId } = scope
  const [site, agent, membership] = await Promise.all([
    caller.client.from("chat_widgets").select("id, daily_cost_cap_usd").eq("workspace_id", workspaceId)
      .eq("agent_id", agentId).eq("id", widgetId).maybeSingle(),
    caller.client.from("website_agents").select("live_version_id").eq("workspace_id", workspaceId)
      .eq("id", agentId).maybeSingle(),
    caller.client.from("members").select("role").eq("workspace_id", workspaceId).eq("user_id", caller.user.id).maybeSingle(),
  ])
  if (site.error || agent.error || membership.error) throw new Error("QA scope lookup failed")
  if (!site.data || !agent.data || !membership.data) throw new QaError("scope_not_found", 404)
  return {
    ...scope, site: site.data, liveId: agent.data.live_version_id, authorId: caller.user.id,
    canWrite: ["owner", "admin", "member"].includes(membership.data.role),
  }
}

type AuthorizedScope = Awaited<ReturnType<typeof resolveQaScope>>

export async function qaVersions(client: Caller["client"], scope: AuthorizedScope): Promise<QaVersions> {
  const query = () => client.from("website_agent_versions").select("id, number, revision")
    .eq("agent_id", scope.agentId).eq("workspace_id", scope.workspaceId)
  const [live, draft] = await Promise.all([
    scope.liveId ? query().eq("id", scope.liveId).in("state", ["published", "rolled_back"]).maybeSingle() : null,
    query().eq("state", "draft").maybeSingle(),
  ])
  if (live?.error || draft.error) throw new Error("QA version lookup failed")
  return {
    live: live?.data ? { ...live.data, target: "live" } : null,
    draft: draft.data ? { ...draft.data, target: "draft" } : null,
  }
}

function summarize(
  row: Pick<Row, "id" | "version_id" | "version_number" | "revision" | "target" | "author_id" | "saved_at">,
  versions: QaVersions,
  provenance: QaProvenance | null,
): QaSummary {
  const target = row.target as QaTarget
  const version: QaVersion = { id: row.version_id, number: row.version_number, revision: row.revision, target }
  const candidate = versions[target]
  return {
    id: row.id, version, authorId: row.author_id, savedAt: row.saved_at, provenance,
    current: version.id === candidate?.id && version.revision === candidate.revision,
  }
}

function turns(row: Row): QaTurn[] {
  // This column is written only by the server's checked-turn path.
  return row.turns as unknown as QaTurn[]
}

function report(row: Row, versions: QaVersions, provenance: QaProvenance | null): QaRun {
  return { ...summarize(row, versions, provenance), turns: turns(row), checks: row.checks as QaCheck[], provenance }
}

export async function qaCatalog(admin: Db, scope: AuthorizedScope, versions: QaVersions) {
  const { data, error } = await admin.from("website_agent_qa_runs").select(summaryColumns)
    .eq("agent_id", scope.agentId).eq("workspace_id", scope.workspaceId).not("saved_at", "is", null)
    .order("saved_at", { ascending: false }).order("id")
  if (error) throw new Error("QA history lookup failed")
  const savedRuns = data ?? []
  // Carry the signed widget and catalogue item on every summary. The client
  // can then pick the newest run per item before opening any transcript, and
  // a failure can only affect the item whose newest run failed to open.
  //
  // Fetch provenance for exactly these saved rows. An unscoped query also
  // returns the 100 unsaved runs and is capped at the API row limit (1,000),
  // so at the supported maximum a saved run could lose its attribution and
  // fall back to historical. Each batch is keyed by saved run id instead.
  const provenance = new Map<string, QaProvenance>()
  const savedIds = savedRuns.map((row) => row.id)
  for (let index = 0; index < savedIds.length; index += PROVENANCE_BATCH) {
    const { data: provenanceRows, error: provenanceError } = await admin
      .from("website_agent_qa_run_provenance")
      .select("run_id, widget_id, suite, case_id, scenario_id, revision, target")
      .eq("agent_id", scope.agentId).eq("workspace_id", scope.workspaceId)
      .in("run_id", savedIds.slice(index, index + PROVENANCE_BATCH))
    if (provenanceError) throw new Error("QA provenance lookup failed")
    for (const row of provenanceRows) provenance.set(row.run_id, {
      widgetId: row.widget_id, suite: row.suite as "book2", caseId: row.case_id,
      scenarioId: row.scenario_id, revision: row.revision, target: row.target as QaTarget,
    })
  }
  return {
    versions, runs: savedRuns.map((row) => summarize(row, versions, provenance.get(row.id) ?? null)),
    canWrite: scope.canWrite,
  }
}

async function loadRun(admin: Db, scope: AuthorizedScope, id: string) {
  const { data, error } = await admin.from("website_agent_qa_runs").select("*")
    .eq("agent_id", scope.agentId).eq("workspace_id", scope.workspaceId).eq("id", id).maybeSingle()
  if (error) throw new Error("QA run lookup failed")
  if (!data || (!data.saved_at && data.author_id !== scope.authorId)) throw new QaError("qa_not_found", 404)
  return data
}

async function loadProvenance(admin: Db, runId: string): Promise<QaProvenance | null> {
  const { data, error } = await admin.from("website_agent_qa_run_provenance").select("*")
    .eq("run_id", runId).maybeSingle()
  if (error) throw new Error("QA provenance lookup failed")
  if (!data) return null
  return {
    widgetId: data.widget_id, suite: data.suite as "book2", caseId: data.case_id, scenarioId: data.scenario_id,
    revision: data.revision, target: data.target as QaTarget,
  }
}

export async function openQaRun(admin: Db, scope: AuthorizedScope, versions: QaVersions, id: string) {
  const row = await loadRun(admin, scope, id)
  return report(row, versions, await loadProvenance(admin, row.id))
}

export async function openQaSource(admin: Db, scope: AuthorizedScope, runId: string, turnId: string, sourceId: string) {
  const run = await loadRun(admin, scope, runId)
  const result = turns(run).find(({ id }) => id === turnId)?.result
  const ref = result?.kind === "reply" && result.sources.find(({ id }) => id === sourceId)
  if (!ref) throw new QaError("qa_not_found", 404)
  const { data, error } = await admin.from("brain_items").select("body")
    .eq("workspace_id", scope.workspaceId).eq("agent_id", scope.agentId).eq("id", ref.id).maybeSingle()
  if (error) throw new Error("QA source lookup failed")
  return { ...ref, body: data?.body ?? null }
}

const writeErrors: Record<string, [string, number]> = {
  "40001": ["stale_revision", 409],
  "42501": ["qa_forbidden", 403],
  "55P03": ["qa_busy", 409],
  "55000": ["qa_saved", 409],
  "55006": ["qa_transcript_changed", 409],
  "54000": ["qa_limit", 429],
  "23505": ["qa_not_found", 404],
  P0002: ["qa_not_found", 404],
  "22023": ["invalid_request", 400],
}

/**
 * A run that the suite attributed keeps its signed identity for every later
 * write. Only legacy runs have attribution. The RPC repeats the widget
 * binding and enabled-state check in the transaction.
 */
async function assertAttributedAccess(admin: Db, scope: AuthorizedScope, runId: string) {
  const { data, error } = await admin.from("website_agent_qa_run_provenance")
    .select("widget_id, suite").eq("run_id", runId).maybeSingle()
  if (error) throw new Error("QA provenance lookup failed")
  if (!data) return
  if (data.suite !== "book2" || data.widget_id !== scope.widgetId) {
    throw new QaError("qa_forbidden", 403)
  }
}

async function writeRun(admin: Db, scope: AuthorizedScope, key: RunKey, fields: {
  p_operation: "begin" | "finish" | "save"
  p_turn_id?: string
  p_lease?: string
  p_result?: Json
  p_checks?: QaCheck[]
  p_turn_count?: number
}) {
  if (!scope.canWrite) throw new QaError("qa_forbidden", 403)
  await assertAttributedAccess(admin, scope, key.runId)
  const { data, error } = await admin.rpc("update_website_agent_qa_run_with_provenance", {
    p_workspace_id: scope.workspaceId, p_agent_id: scope.agentId, p_actor_id: scope.authorId,
    p_run_id: key.runId, p_target: key.target, p_version_id: key.versionId, p_revision: key.revision,
    // Always compare the signed widget, including on a continuation, replay or
    // save; the RPC rejects a run whose provenance names another widget.
    p_widget_id: scope.widgetId, ...fields,
  }).single()
  if (error && writeErrors[error.code]) throw new QaError(...writeErrors[error.code])
  if (error || !data) throw new Error("QA run update failed")
  return data
}

export async function saveQaRun(admin: Db, scope: AuthorizedScope, versions: QaVersions, key: RunKey, checks: QaCheck[], turnCount: number) {
  const row = await writeRun(admin, scope, key, { p_operation: "save", p_checks: checks, p_turn_count: turnCount })
  return report(row, versions, await loadProvenance(admin, row.id))
}

export async function tryQaTurn(
  admin: Db, scope: AuthorizedScope, versions: QaVersions, key: RunKey, turnId: string, question: string,
  model: AgentModel | null, priorPractice: QaTurn[] = [], surface: "practice" | "preview" = "practice",
) {
  const lease = randomUUID()
  const row = await writeRun(admin, scope, key, {
    p_operation: "begin", p_turn_id: turnId, p_lease: lease,
  })
  if (row.pending_lease !== lease) return report(row, versions, await loadProvenance(admin, row.id)) // Replay.

  let checkpoint: Awaited<ReturnType<typeof openCheckpoint>>
  let result: QaTurn["result"]
  try {
    result = await executeTurn(admin, scope, key, [...priorPractice, ...turns(row)], question, model, surface, session => { checkpoint = session })
  } catch {
    result = { kind: "error", code: "turn_unavailable" }
  }
  const finished = await writeRun(admin, scope, key, {
    p_operation: "finish", p_turn_id: turnId, p_lease: lease, p_result: { question, result },
  })
  if (!turns(finished).some(({ id }) => id === turnId)) throw new QaError("stale_revision", 409)
  if (result.kind === "reply" && !result.blocked) await checkpoint?.save?.()
  return report(finished, versions, await loadProvenance(admin, finished.id))
}

/** A checked turn as QA stores it: only the sources the reply cited. */
export function qaReply(result: TurnResult): Extract<QaTurn["result"], { kind: "reply" }> {
  const cited = new Set(result.citedIds)
  return {
    kind: "reply", text: result.text, action: result.action, blocked: result.log.blocked ?? null,
    ...(result.permission && { permission: true }),
    ...(result.offerEmail && { offerEmail: true }),
    ...(result.conversational && { conversational: true }),
    sources: result.log.blocked ? [] : result.retrieved.filter(({ id }) => cited.has(id)),
    checks: result.checks.slice(0, 20).map(({ check, detail }) => ({ check, detail: detail.slice(0, 250) })),
    checkRuns: result.checkRuns, retried: result.log.retried, confidence: result.confidence,
  }
}

async function executeTurn(
  admin: Db, scope: AuthorizedScope, key: RunKey, previous: QaTurn[], question: string, model: AgentModel | null, surface: "practice" | "preview",
  onCheckpoint: (session: Awaited<ReturnType<typeof openCheckpoint>>) => void,
): Promise<QaTurn["result"]> {
  const started = performance.now()
  if (!model) return { kind: "error", code: "provider_unconfigured" }

  const { data: version, error } = await admin.from("website_agent_versions").select("snapshot, number")
    .eq("workspace_id", scope.workspaceId).eq("agent_id", scope.agentId)
    .eq("id", key.versionId).eq("revision", key.revision).maybeSingle()
  if (error || !version) throw new Error("QA snapshot lookup failed")
  const context = await loadVersionContext(admin, scope, version)
  const history = boundedHistory(previous.flatMap(({ id, question, result }) => [
    { id, sender: "visitor", body: question },
    ...(result.kind === "reply" ? [{ sender: "coco", id: id + ":reply", body: result.text, reply_to_visitor_id: id, permission: result.permission, offerEmail: result.offerEmail, cited_ids: result.sources?.map(source => source.id) }] : []),
  ]), contextEnabled(model.context, surface), question)

  const checkpoint = contextEnabled(model.context, surface) ? await openCheckpoint(admin, {
    workspaceId: scope.workspaceId, agentId: scope.agentId, widgetId: scope.widgetId,
    surface, authorId: scope.authorId, runId: key.runId, versionId: key.versionId, revision: key.revision,
  }, history, context.items) : undefined
  onCheckpoint(checkpoint)
  let result: TurnResult
  try {
    // Private Try has no signed visitor or saved contact. It can check an
    // eligible offer without creating a visitor conversation or contact row.
    result = await runTurn({ ...context, question, history, surface, checkpoint, queryMs: performance.now() - started, contactOnFile: false }, {
      model,
      limits: {
        // The authenticated QA lease bounds Try separately from visitor traffic.
        checkLimits: async () => ({ ok: true }),
        checkDailyCost: async () => {
          const cost = await checkDailyCost(admin, scope.site)
          return cost.allowed ? { ok: true, day: cost.day } : { ok: false }
        },
        recordCost: (usage, day) => recordCost(admin, scope.site.id, day, {
          tokensIn: usage.promptTokens, tokensOut: usage.completionTokens, costUsd: usage.costUsd ?? 0,
        }),
      },
    })
  } catch {
    // A model or turn failure gives the same safe reply and contact offer a visitor gets.
    result = recoverTurn({ question, history, contactOnFile: false, versionNumber: version.number, behaviour: context.behaviour, alwaysAsk: context.alwaysAsk, reason: "error" })
  }
  if (result.log.blocked === "cost_cap") return { kind: "error", code: "cost_cap" }
  return qaReply(result)
}
