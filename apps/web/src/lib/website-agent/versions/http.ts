import { ConnectError } from "../../connect/oauth"
import { adminClient, bearer, callerFromToken, json, resolveWorkspace } from "../../connect/server"
import { isUuid } from "../../widget-core"
import { assertPublishable, changeVersion, compareDraft, listVersions, VersionError, type VersionConfirmation } from "./service"

type Body = Record<string, unknown>

function confirmation(body: Body, action: VersionConfirmation["action"]): VersionConfirmation {
  if (!isUuid(body.version_id) || (body.expected_live_version_id !== null && !isUuid(body.expected_live_version_id))) {
    throw new VersionError("invalid_confirmation", 400)
  }
  const versionId = body.version_id
  const expectedLiveVersionId = body.expected_live_version_id
  if (action === "rollback") {
    return { action, versionId, expectedLiveVersionId, expectedDraftRevision: null, makeLive: true, overrideQa: false, reason: null }
  }

  if (!isUuid(body.expected_draft_revision)
    || (body.make_live !== undefined && typeof body.make_live !== "boolean")
    || (body.override_qa !== undefined && typeof body.override_qa !== "boolean")
    || (body.reason !== undefined && body.reason !== null && typeof body.reason !== "string")) {
    throw new VersionError("invalid_confirmation", 400)
  }
  const reason = typeof body.reason === "string" ? body.reason.trim() || null : null
  const overrideQa = body.override_qa === true
  if ((reason && reason.length > 500) || (overrideQa && !reason)) {
    throw new VersionError("invalid_publish_reason", 400)
  }
  return {
    action, versionId, expectedLiveVersionId, expectedDraftRevision: body.expected_draft_revision,
    makeLive: body.make_live !== false, overrideQa, reason,
  }
}

export async function handleVersions(request: Request): Promise<Response> {
  try {
    const token = bearer(request)
    if (!token) return json({ error: "not_signed_in" }, 401)
    const caller = await callerFromToken(token)
    const body: unknown = await request.json().catch(() => null)
    if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "invalid_request" }, 400)
    const input = body as Body
    if (!isUuid(input.workspace_id) || !isUuid(input.agent_id)) return json({ error: "invalid_scope" }, 400)
    const workspaceId = await resolveWorkspace(caller, input.workspace_id)
    const scope = { workspaceId, agentId: input.agent_id }
    switch (input.action) {
      case "list":
        return json(await listVersions(caller.client, scope))
      case "diff":
        return json(await compareDraft(caller.client, scope))
      case "publish":
      case "rollback": {
        const confirmed = confirmation(input, input.action)
        if (confirmed.action === "publish") await assertPublishable(caller.client, scope, confirmed.versionId)
        const admin = adminClient()
        if (!admin) throw new Error("Version service is not configured")
        return json(await changeVersion(admin, caller, scope, confirmed))
      }
      default:
        return json({ error: "invalid_action" }, 400)
    }
  } catch (error) {
    if (error instanceof VersionError) return json({ error: error.code }, error.status)
    if (error instanceof ConnectError) {
      if (error.code === "not_signed_in") return json({ error: error.code }, 401)
      if (error.code === "not_member") return json({ error: error.code }, 403)
    }
    return json({ error: "version_service_failed" }, 500)
  }
}
