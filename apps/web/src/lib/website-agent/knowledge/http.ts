// POST /api/website-agent/knowledge — the Knowledge tab's draft CRUD.
//
// Same shape and rules as the versions API: a signed-in POST with
// { action, workspace_id, agent_id, ... }. Reads need workspace membership;
// writes need the signed active project and a writer role (owner, admin,
// member), and must echo the state's `revision`.

import { ConnectError } from "../../connect/oauth"
import { adminClient, bearer, callerFromToken, json, resolveActiveWorkspace, resolveWorkspace, type Caller } from "../../connect/server"
import { isUuid } from "../../widget-core"
import { testSource } from "./test-source"
import { KnowledgeError } from "./items"
import { messageFor } from "./messages"
import {
  createKnowledgeItem,
  deleteKnowledgeItem,
  getKnowledgeItem,
  listKnowledge,
  restoreKnowledgeItem,
  supabaseKnowledgeStore,
  updateKnowledgeItem,
  type KnowledgeStore,
} from "./service"

type Body = Record<string, unknown>

export function failureResponse(error: unknown, fallback = "knowledge_failed"): Response {
  if (error instanceof KnowledgeError) {
    return json({ error: error.code, message: messageFor(error.code), ...(error.details ?? {}) }, error.status)
  }
  if (error instanceof ConnectError) {
    if (error.code === "not_signed_in") return json({ error: error.code, message: messageFor(error.code) }, 401)
    if (error.code === "not_member") return json({ error: error.code, message: messageFor(error.code) }, 403)
    if (error.code === "not_active_workspace") return json({ error: error.code, message: messageFor(error.code) }, 409)
  }
  console.error(`[knowledge] ${error instanceof Error ? error.message : String(error)}`)
  return json({ error: fallback, message: messageFor(fallback) }, 500)
}

/** A draft revision uuid, or the `live:<id|none>` token of an agent with no draft. */
export function isRevisionToken(value: unknown): value is string {
  if (typeof value !== "string") return false
  if (isUuid(value)) return true
  const live = /^live:(.+)$/.exec(value)
  return !!live && (live[1] === "none" || isUuid(live[1]))
}

export async function readJson(request: Request): Promise<Body | null> {
  const body: unknown = await request.json().catch(() => null)
  if (!body || typeof body !== "object" || Array.isArray(body)) return null
  return body as Body
}

export type Signed = { caller: Caller; body: Body; workspaceId: string; agentId: string }

/** Auth, body and scope shared by the knowledge routes. Writes must be in the signed active project. */
export async function signedScope(request: Request, isWrite: (body: Body) => boolean): Promise<Signed | Response> {
  const token = bearer(request)
  if (!token) return json({ error: "not_signed_in", message: messageFor("not_signed_in") }, 401)
  const caller = await callerFromToken(token)
  const body = await readJson(request)
  if (!body) return json({ error: "invalid_request", message: messageFor("invalid_request") }, 400)
  if (!isUuid(body.workspace_id) || !isUuid(body.agent_id)) return json({ error: "invalid_scope" }, 400)
  const workspaceId = isWrite(body)
    ? await resolveActiveWorkspace(caller, body.workspace_id)
    : await resolveWorkspace(caller, body.workspace_id)
  return { caller, body, workspaceId, agentId: body.agent_id }
}

const WRITES = new Set(["create", "update", "delete", "restore", "sync_tests"])

export async function handleKnowledge(
  request: Request,
  storeFor: (caller: Caller) => KnowledgeStore = (caller) => supabaseKnowledgeStore(caller, adminClient()),
): Promise<Response> {
  try {
    const signed = await signedScope(request, (body) => WRITES.has(String(body.action)))
    if (signed instanceof Response) return signed
    const { caller, body } = signed
    const action = body.action
    const scope = { workspaceId: signed.workspaceId, agentId: signed.agentId }
    const actor = { id: caller.user.id, name: caller.name }
    const store = storeFor(caller)

    if (action === "list") return json(await listKnowledge(store, scope))
    if (action === "sync_tests") {
      const { ids, removed } = body
      if (!Array.isArray(ids) || !Array.isArray(removed) || !ids.every(isUuid) || !removed.every(isUuid)) {
        throw new KnowledgeError("invalid_request", 400)
      }
      const state = await listKnowledge(store, scope)
      if (!state.can_write) throw new KnowledgeError("forbidden", 403)
      if (!state.draft) throw new KnowledgeError("draft_conflict", 409)
      // Never trust preview text or apply a stale removal to a restored source.
      const current = new Map(state.items.filter((item) => item.in_draft).map((item) => [item.id, item]))
      const accepted = [...new Set(ids)].flatMap((id) => {
        const item = current.get(id)
        return item ? testSource(item) ?? [] : []
      })
      const missing = [...new Set(removed)].filter((id) => !current.has(id)).map((id) => ({ id, removed: true }))
      const admin = adminClient()
      if (!admin) throw new Error("Knowledge service is not configured")
      const result = await admin.rpc("sync_knowledge_tests", {
        p_workspace_id: scope.workspaceId, p_agent_id: scope.agentId, p_actor_id: actor.id,
        p_revision: state.revision, p_items: [...accepted, ...missing],
      })
      if (result.error) throw new Error("Test sync failed")
      return json(result.data)
    }
    if (action !== "create" && !isUuid(body.id) && (action === "get" || WRITES.has(String(action)))) {
      return json({ error: "invalid_request", message: messageFor("invalid_request") }, 400)
    }
    if (WRITES.has(String(action)) && !isRevisionToken(body.revision)) {
      return json({ error: "invalid_revision", message: messageFor("invalid_request") }, 400)
    }
    const id = body.id as string
    const revision = body.revision as string
    switch (action) {
      case "get":
        return json(await getKnowledgeItem(store, scope, id))
      case "create":
        return json(await createKnowledgeItem(store, scope, actor, revision, body.item))
      case "update":
        return json(await updateKnowledgeItem(store, scope, actor, revision, id, body.item))
      case "delete":
        return json(await deleteKnowledgeItem(store, scope, actor, revision, id))
      case "restore":
        return json(await restoreKnowledgeItem(store, scope, actor, revision, id))
      default:
        return json({ error: "invalid_action" }, 400)
    }
  } catch (error) {
    return failureResponse(error)
  }
}
