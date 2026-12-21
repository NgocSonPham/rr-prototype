// POST /api/website-agent/duplicate and /api/website-agent/import.
//
// Duplicate takes the signed active project, a client request id (retry key),
// a name and the explicitly selected source agent revision. Import takes the
// destination agent and the raw UTF-8 bundle text; "preview" is read-only and
// "apply" must repeat the previewed revision and digest.
//
// The server resolves the project and runs the transaction, like Create. The
// browser never writes a version, an agent or a Brain row directly.

import { ConnectError } from "../../connect/oauth"
import { adminClient, bearer, callerFromToken, json, resolveActiveWorkspace } from "../../connect/server"
import { isUuid } from "../../widget-core"
import { applyAgentImport, DraftError, duplicateWebsiteAgent, messageFor, previewAgentImport } from "./service"
import { agentNameError, normalizeAgentName } from "../agent-name"

type Body = Record<string, unknown>

function failure(error: DraftError): Response {
  return json({ error: error.code, message: messageFor(error.code), ...(error.details ?? {}) }, error.status)
}

function connectFailure(error: ConnectError): Response | null {
  if (error.code === "not_signed_in") return json({ error: error.code }, 401)
  if (error.code === "not_member") return json({ error: error.code, message: messageFor("not_member") }, 403)
  if (error.code === "not_active_workspace") {
    return json({ error: error.code, message: messageFor("not_active_workspace") }, 409)
  }
  return null
}

async function readBody(request: Request): Promise<Body | null> {
  const body: unknown = await request.json().catch(() => null)
  if (!body || typeof body !== "object" || Array.isArray(body)) return null
  return body as Body
}

export async function handleDuplicateWebsiteAgent(request: Request): Promise<Response> {
  try {
    const token = bearer(request)
    if (!token) return json({ error: "not_signed_in" }, 401)
    const caller = await callerFromToken(token)
    const body = await readBody(request)
    if (!body) return json({ error: "invalid_request" }, 400)
    if (!isUuid(body.workspace_id) || !isUuid(body.request_id)
      || !isUuid(body.source_agent_id) || !isUuid(body.source_version_id)
      || !isUuid(body.source_revision)) {
      return json({ error: "invalid_request" }, 400)
    }
    if (typeof body.name !== "string") return json({ error: "invalid_name" }, 400)
    if (agentNameError(body.name)) return json({ error: "invalid_name" }, 400)
    const name = normalizeAgentName(body.name)

    const workspaceId = await resolveActiveWorkspace(caller, body.workspace_id)
    const admin = adminClient()
    if (!admin) throw new Error("Website agent service is not configured")
    const result = await duplicateWebsiteAgent(admin, caller, workspaceId, {
      requestId: body.request_id,
      name,
      sourceAgentId: body.source_agent_id,
      sourceVersionId: body.source_version_id,
      sourceRevision: body.source_revision,
    })
    return json(result)
  } catch (error) {
    if (error instanceof DraftError) return failure(error)
    if (error instanceof ConnectError) {
      const mapped = connectFailure(error)
      if (mapped) return mapped
    }
    return json({ error: "duplicate_failed", message: messageFor("duplicate_failed") }, 500)
  }
}

export async function handleWebsiteAgentImport(request: Request): Promise<Response> {
  try {
    const token = bearer(request)
    if (!token) return json({ error: "not_signed_in" }, 401)
    const caller = await callerFromToken(token)
    const body = await readBody(request)
    if (!body) return json({ error: "invalid_request" }, 400)
    if (!isUuid(body.workspace_id) || !isUuid(body.agent_id)) return json({ error: "invalid_scope" }, 400)
    if (body.action !== "preview" && body.action !== "apply") return json({ error: "invalid_action" }, 400)
    if (typeof body.bundle !== "string") return json({ error: "invalid_bundle", message: messageFor("invalid_bundle") }, 400)

    const workspaceId = await resolveActiveWorkspace(caller, body.workspace_id)
    if (body.action === "preview") {
      return json(await previewAgentImport(caller, workspaceId, body.agent_id, body.bundle))
    }

    if (!isUuid(body.expected_draft_revision)
      || typeof body.expected_digest !== "string" || !/^[0-9a-f]{64}$/i.test(body.expected_digest)) {
      return json({ error: "invalid_confirmation" }, 400)
    }
    const admin = adminClient()
    if (!admin) throw new Error("Website agent service is not configured")
    return json(await applyAgentImport(admin, caller, workspaceId, body.agent_id, body.bundle,
      body.expected_draft_revision, body.expected_digest))
  } catch (error) {
    if (error instanceof DraftError) return failure(error)
    if (error instanceof ConnectError) {
      const mapped = connectFailure(error)
      if (mapped) return mapped
    }
    return json({ error: "import_failed", message: "The bundle could not be imported." }, 500)
  }
}