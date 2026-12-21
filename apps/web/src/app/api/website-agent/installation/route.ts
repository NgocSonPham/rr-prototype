import { ConnectError } from "@/lib/connect/oauth"
import { adminClient, bearer, callerFromToken, json } from "@/lib/connect/server"
import { readWebsiteSiteById } from "@/lib/data/website-site"
import { installationObservation } from "@/lib/website-agent/installation"
import { isUuid } from "@/lib/widget-core"
import { readWidgetBody } from "@/lib/widget-security/http"
import { exactWidgetOrigins, requestOrigin } from "@/lib/widget-security/origins"

export const runtime = "nodejs"

export async function POST(request: Request): Promise<Response> {
  const token = bearer(request)
  if (!token) return json({ error: "not_signed_in" }, 401)
  const body = await readWidgetBody(request)
  if (!body) return json({ error: "invalid_installation_scope" }, 400)
  const { workspaceId, agentId, widgetId, origin: inputOrigin } = body
  const origin = typeof inputOrigin === "string" ? requestOrigin(inputOrigin)?.origin : null
  if (!isUuid(workspaceId) || !isUuid(agentId) || !isUuid(widgetId) || !origin) {
    return json({ error: "invalid_installation_scope" }, 400)
  }

  try {
    const { client } = await callerFromToken(token)
    const { data: projects, error: projectError } = await client.rpc("list_projects")
    if (projectError) return json({ error: "installation_unavailable" }, 503)
    const selected = projects.find((project) => project.active)
    if (selected?.id !== workspaceId) return json({ error: "site_not_selected" }, 403)
    // Read the agent and widget the client actually shows, scoped to the
    // signed active workspace. Never fall back to "the first agent", which is
    // how a freshly created agent's widget used to report unavailable.
    const { data: agent, error: agentError } = await client.from("website_agents")
      .select("id").eq("workspace_id", selected.id).eq("id", agentId).maybeSingle()
    if (agentError) return json({ error: "installation_unavailable" }, 503)
    if (!agent) return json({ error: "site_not_selected" }, 404)
    const site = await readWebsiteSiteById(client, selected.id, agentId, widgetId)
    if (!site) return json({ error: "site_not_selected" }, 404)
    if (!exactWidgetOrigins(site.allowed_patterns, site.allowed_origins).includes(origin)) {
      return json({ error: "origin_not_configured" }, 422)
    }

    const admin = adminClient()
    if (!admin) return json({ error: "installation_unavailable" }, 503)
    const { data, error } = await admin.from("widget_install_observations")
      .select("seen_at").eq("widget_id", site.id).eq("workspace_id", selected.id).eq("origin", origin)
      .abortSignal(AbortSignal.timeout(3000)).maybeSingle()
    if (error) return json({ error: "installation_unavailable" }, 503)
    return json(installationObservation(data?.seen_at ?? null))
  } catch (error) {
    if (error instanceof ConnectError && error.code === "not_signed_in") return json({ error: error.code }, 401)
    return json({ error: "installation_unavailable" }, 503)
  }
}
