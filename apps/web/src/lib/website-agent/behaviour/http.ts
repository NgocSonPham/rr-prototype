// POST /api/website-agent/behaviour — the Behaviour tab's draft API.
//
// Same shape and rules as the knowledge API: a signed-in POST with
// { action, workspace_id, agent_id, ... }. `get` needs workspace membership;
// writes need the signed active project and a writer role (owner, admin,
// member), and must echo the state's `revision`.
//
// Actions: get · settings { settings } · rule_save { rule } ·
// rule_toggle { name, on } · rule_delete { name }

import { ConnectError } from "../../connect/oauth"
import { adminClient, json, type Caller } from "../../connect/server"
import { isRevisionToken, signedScope } from "../knowledge/http"
import { KnowledgeError } from "../knowledge/items"
import { supabaseKnowledgeStore, type KnowledgeStore } from "../knowledge/service"
import { BehaviourError } from "./plan"
import { deleteRule, getBehaviour, saveRule, saveSettings, toggleRule } from "./service"
import { BEHAVIOUR_LIMITS } from "./types"

export const BEHAVIOUR_MESSAGES: Record<string, string> = {
  not_signed_in: "Sign in again to continue.",
  not_member: "You do not have access to this project.",
  not_active_workspace: "The active project changed. Reopen this screen in the project you are working in.",
  agent_not_found: "That assistant is not in this project.",
  forbidden: "Your role can view how the assistant behaves but not change it.",
  draft_conflict: "Someone changed the draft in the meantime. The latest version is shown; make your change again.",
  rule_not_found: "That rule is no longer in the draft.",
  too_many_rules: `An assistant can have up to ${BEHAVIOUR_LIMITS.rules} rules. Delete or merge one first.`,
  invalid_input: "Check the fields: something is missing or too long.",
  invalid_request: "The request could not be read.",
  behaviour_failed: "The change could not be saved. Try again.",
}

const message = (code: string) => BEHAVIOUR_MESSAGES[code] ?? BEHAVIOUR_MESSAGES.behaviour_failed!

function failure(error: unknown): Response {
  if (error instanceof BehaviourError) return json({ error: error.code, message: message(error.code), ...(error.details ?? {}) }, error.status)
  // The shared knowledge store throws its own error type (a missing agent).
  if (error instanceof KnowledgeError) return json({ error: error.code, message: message(error.code) }, error.status)
  if (error instanceof ConnectError) {
    const status = { not_signed_in: 401, not_member: 403, not_active_workspace: 409 }[error.code as string]
    if (status) return json({ error: error.code, message: message(error.code) }, status)
  }
  console.error(`[behaviour] ${error instanceof Error ? error.message : String(error)}`)
  return json({ error: "behaviour_failed", message: message("behaviour_failed") }, 500)
}

const WRITES = new Set(["settings", "rule_save", "rule_toggle", "rule_delete"])

export async function handleBehaviour(
  request: Request,
  storeFor: (caller: Caller) => KnowledgeStore = (caller) => supabaseKnowledgeStore(caller, adminClient()),
): Promise<Response> {
  try {
    const signed = await signedScope(request, (body) => WRITES.has(String(body.action)))
    if (signed instanceof Response) return signed
    const { caller, body } = signed
    const action = String(body.action)
    const scope = { workspaceId: signed.workspaceId, agentId: signed.agentId }
    const store = storeFor(caller)
    if (action === "get") return json(await getBehaviour(store, scope))
    if (!WRITES.has(action)) return json({ error: "invalid_action", message: message("invalid_request") }, 400)
    if (!isRevisionToken(body.revision)) return json({ error: "invalid_revision", message: message("invalid_request") }, 400)

    const actor = { id: caller.user.id, name: caller.name }
    const revision = body.revision
    if (action === "settings") return json(await saveSettings(store, scope, actor, revision, body.settings))
    if (action === "rule_save") return json(await saveRule(store, scope, actor, revision, body.rule))
    if (typeof body.name !== "string" || !body.name.trim()) return json({ error: "invalid_input", message: message("invalid_input") }, 400)
    if (action === "rule_delete") return json(await deleteRule(store, scope, actor, revision, body.name))
    if (typeof body.on !== "boolean") return json({ error: "invalid_input", message: message("invalid_input") }, 400)
    return json(await toggleRule(store, scope, actor, revision, body.name, body.on))
  } catch (error) {
    return failure(error)
  }
}
