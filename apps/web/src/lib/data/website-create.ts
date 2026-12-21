"use client"

// Browser calls for the Create and deliberate Website binding flows. Both go
// through the signed-in API routes, which resolve the workspace and run the
// transactional RPC; the browser never writes versions or bindings directly.

import { getClient } from "./client"

type Client = NonNullable<ReturnType<typeof getClient>>

export type WidgetOption = { id: string; name: string }

export async function readActiveWorkspaceId(client: Client): Promise<string | null> {
  // Restore the stored session before the first RPC. A freshly opened tab can
  // otherwise call list_projects before supabase-js has loaded the session,
  // which is unauthenticated for a moment.
  const session = await client.auth.getSession()
  if (session.error || !session.data.session) throw new Error("Sign in again to continue.")
  const { data, error } = await client.rpc("list_projects")
  if (error) throw new Error("The active project could not be loaded.")
  const rows = (Array.isArray(data) ? data : []) as { id: string; active: boolean }[]
  return rows.find((row) => row.active)?.id ?? rows[0]?.id ?? null
}

/** Widgets in the workspace that no agent answers for yet. */
export async function listUnboundWidgets(client: Client, workspaceId: string): Promise<WidgetOption[]> {
  const { data, error } = await client.from("chat_widgets").select("id, name")
    .eq("workspace_id", workspaceId).is("agent_id", null)
    .order("created_at").order("id")
  if (error) throw new Error("The websites could not be loaded.")
  return data ?? []
}

type Payload = Record<string, unknown>

/** A rejected request keeps the server's machine-readable code for recovery. */
export class WebsiteRequestError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message)
    this.name = "WebsiteRequestError"
  }
}

/** POST a signed-in JSON request and keep the server's code for recovery. */
export async function postWebsiteRequest(client: Client, path: string, body: Payload): Promise<Record<string, unknown>> {
  const { data, error } = await client.auth.getSession()
  if (error || !data.session) throw new Error("Sign in again to continue.")
  const response = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${data.session.access_token}` },
    body: JSON.stringify(body),
  })
  const result = (await response.json().catch(() => ({}))) as Record<string, unknown>
  if (!response.ok) {
    throw new WebsiteRequestError(
      typeof result.message === "string" ? result.message : "The request could not be completed.",
      typeof result.error === "string" ? result.error : undefined,
    )
  }
  return result
}

export type CreateAgentRequest = {
  workspaceId: string
  requestId: string
  name: string
  template: string
  /** Behaviour › Reply language: "match", "en" or "vi". The greeting language follows it. */
  language: string
}

export async function createWebsiteAgent(client: Client, input: CreateAgentRequest) {
  const result = await postWebsiteRequest(client, "/api/website-agent/create", {
    workspace_id: input.workspaceId,
    request_id: input.requestId,
    name: input.name,
    template: input.template,
    language: input.language,
  })
  if (typeof result.agent_id !== "string" || typeof result.version_id !== "string") {
    throw new Error("The website agent could not be created.")
  }
  return { agentId: result.agent_id, versionId: result.version_id, created: result.created === true }
}

export type BindWebsiteRequest = {
  workspaceId: string
  requestId: string
  agentId: string
  widgetId: string | null
  name: string
  origins: string[]
}

export async function bindWebsite(client: Client, input: BindWebsiteRequest): Promise<{ id: string }> {
  const result = await postWebsiteRequest(client, "/api/website-agent/bind", {
    workspace_id: input.workspaceId,
    request_id: input.requestId,
    agent_id: input.agentId,
    widget_id: input.widgetId,
    new_name: input.name,
    origins: input.origins,
  })
  const widget = result.widget as { widget_id?: unknown } | undefined
  if (!widget || typeof widget.widget_id !== "string") {
    throw new Error("The website could not be connected.")
  }
  return { id: widget.widget_id }
}