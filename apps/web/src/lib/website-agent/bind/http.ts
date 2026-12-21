// POST /api/website-agent/bind — signed-in deliberate binding of an unbound (or
// new) widget in the selected workspace to the agent. The binding starts
// disabled; the RPC checks the workspace role and preserves other agents.

import { ConnectError } from "../../connect/oauth"
import { adminClient, bearer, callerFromToken, json, resolveActiveWorkspace } from "../../connect/server"
import { isUuid } from "../../widget-core"
import { bindErrorMessage, bindWebsiteWidget, BindAgentError, parseBind } from "./service"

export async function handleBindWebsite(request: Request): Promise<Response> {
  try {
    const token = bearer(request)
    if (!token) return json({ error: "not_signed_in" }, 401)
    const caller = await callerFromToken(token)
    const body: unknown = await request.json().catch(() => null)
    if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "invalid_request" }, 400)
    const raw = body as Record<string, unknown>
    if (!isUuid(raw.workspace_id)) return json({ error: "invalid_scope" }, 400)
    const workspaceId = await resolveActiveWorkspace(caller, raw.workspace_id)
    const input = parseBind(raw)
    const admin = adminClient()
    if (!admin) throw new Error("Website service is not configured")
    const widget = await bindWebsiteWidget(admin, caller.user.id, workspaceId, input)
    return json({ widget })
  } catch (error) {
    if (error instanceof BindAgentError) return json({ error: error.code, message: bindErrorMessage(error.code) }, error.status)
    if (error instanceof ConnectError) {
      if (error.code === "not_signed_in") return json({ error: error.code }, 401)
      if (error.code === "not_member") return json({ error: error.code }, 403)
      if (error.code === "not_active_workspace") {
        return json({ error: error.code, message: "The active project changed. Reopen the website binding in the project you are working in." }, 409)
      }
    }
    return json({ error: "bind_failed", message: bindErrorMessage("bind_failed") }, 500)
  }
}