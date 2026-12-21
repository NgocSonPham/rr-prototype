// Server side of the deliberate Website binding. The operator picks an
// unbound (or new) widget in the selected workspace and gives its exact
// allowed origins. The RPC checks the workspace role, refuses a widget that
// already answers for another agent, and always starts the binding disabled.

import type { Db } from "../../connect/server"
import { isUuid } from "../../widget-core"
import { originPatterns, readOriginList } from "./origins"

export type BindInput = {
  requestId: string
  agentId: string
  widgetId: string | null
  name: string
  origins: string[]
}

export type BoundWidget = {
  widget_id: string
  agent_id: string
  enabled: boolean
  origins: string[]
  patterns: string[]
}

export class BindAgentError extends Error {
  constructor(readonly code: string, readonly status: number) {
    super(code)
  }
}

const ORIGIN_ERROR = "Enter a website address like https://example.com."
const WIDGET_ERROR = "Choose a website from this workspace."

export function parseBind(body: Record<string, unknown>): BindInput {
  if (!isUuid(body.request_id)) throw new BindAgentError("invalid_request_id", 400)
  if (!isUuid(body.agent_id)) throw new BindAgentError("invalid_agent", 400)
  if (body.widget_id !== null && body.widget_id !== undefined && !isUuid(body.widget_id)) {
    throw new BindAgentError("invalid_widget", 400)
  }
  if (body.new_name !== undefined && body.new_name !== null && typeof body.new_name !== "string") {
    throw new BindAgentError("invalid_name", 400)
  }
  if (!Array.isArray(body.origins)) throw new BindAgentError("invalid_origins", 400)
  const name = typeof body.new_name === "string" ? body.new_name.trim() : ""
  if (name.length > 60) throw new BindAgentError("invalid_name", 400)
  const parsed = readOriginList(body.origins)
  if ("invalid" in parsed) throw new BindAgentError("invalid_origins", 400)
  return {
    requestId: body.request_id,
    agentId: body.agent_id,
    widgetId: typeof body.widget_id === "string" ? body.widget_id : null,
    name,
    origins: parsed.origins,
  }
}

export function bindErrorMessage(code: string): string {
  switch (code) {
    case "invalid_origins": return ORIGIN_ERROR
    case "invalid_widget":
    case "not_found": return WIDGET_ERROR
    case "bind_forbidden": return "Your role in this project cannot add a website."
    case "widget_in_use": return "That website is already used by another assistant."
    case "initial_binding_exists": return "This assistant already has a website. Open the Settings tab to manage it."
    case "publish_required": return "Publish a version before connecting a website."
    case "invalid_request_id": return "The request could not be completed. Refresh and try again."
    case "not_signed_in": return "Sign in again to add a website."
    default: return "The website could not be added."
  }
}

export async function bindWebsiteWidget(
  admin: Db,
  callerId: string,
  workspaceId: string,
  input: BindInput,
): Promise<BoundWidget> {
  const patterns = originPatterns(input.origins)
  const { data, error } = await admin.rpc("bind_website_agent_widget", {
    p_workspace_id: workspaceId,
    p_agent_id: input.agentId,
    p_actor_id: callerId,
    p_widget_id: input.widgetId,
    p_new_name: input.name,
    p_origins: input.origins,
    p_patterns: patterns,
    p_request_id: input.requestId,
  }).single()

  if (error?.code === "42501") throw new BindAgentError("bind_forbidden", 403)
  if (error?.code === "P0004") throw new BindAgentError("widget_in_use", 409)
  if (error?.code === "P0005") throw new BindAgentError("publish_required", 409)
  if (error?.code === "P0006") throw new BindAgentError("initial_binding_exists", 409)
  if (error?.code === "22023") throw new BindAgentError("invalid_bind", 400)
  if (error?.code === "P0002") throw new BindAgentError("not_found", 404)
  if (error || !data) throw new BindAgentError("bind_failed", 500)

  return {
    widget_id: data.id,
    agent_id: data.agent_id ?? input.agentId,
    enabled: data.enabled,
    origins: data.allowed_origins,
    patterns: data.allowed_patterns,
  }
}