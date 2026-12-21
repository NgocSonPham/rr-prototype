// POST /api/website-agent/create — signed-in create of an authorized template.
// The body carries the workspace, a client request id (for retries), the name,
// the template id and the English/Vietnamese setup locale. The server resolves
// the template and runs the transaction; the RPC checks the workspace role.

import { ConnectError } from "../../connect/oauth"
import { adminClient, bearer, callerFromToken, json, resolveActiveWorkspace } from "../../connect/server"
import { isUuid } from "../../widget-core"
import { createErrorMessage, createWebsiteAgent, CreateAgentError, parseCreateAgent } from "./service"

export async function handleCreateWebsiteAgent(request: Request): Promise<Response> {
  try {
    const token = bearer(request)
    if (!token) return json({ error: "not_signed_in" }, 401)
    const caller = await callerFromToken(token)
    const body: unknown = await request.json().catch(() => null)
    if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "invalid_request" }, 400)
    const input = body as Record<string, unknown>
    if (!isUuid(input.workspace_id)) return json({ error: "invalid_scope" }, 400)
    const workspaceId = await resolveActiveWorkspace(caller, input.workspace_id)
    const parsed = parseCreateAgent(input)
    const admin = adminClient()
    if (!admin) throw new Error("Website agent service is not configured")
    const result = await createWebsiteAgent(admin, caller.user.id, workspaceId, parsed)
    return json(result)
  } catch (error) {
    if (error instanceof CreateAgentError) return json({ error: error.code, message: createErrorMessage(error.code) }, error.status)
    if (error instanceof ConnectError) {
      if (error.code === "not_signed_in") return json({ error: error.code }, 401)
      if (error.code === "not_member") return json({ error: error.code }, 403)
      if (error.code === "not_active_workspace") {
        return json({ error: error.code, message: "The active project changed. Reopen Create in the project you are working in." }, 409)
      }
    }
    return json({ error: "create_failed", message: createErrorMessage("create_failed") }, 500)
  }
}