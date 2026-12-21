import { ConnectError } from "@/lib/connect/oauth"
import { adminClient, bearer, callerFromToken, json } from "@/lib/connect/server"
import { isUuid } from "@/lib/widget-core"
import { agentModel } from "@/lib/website-agent/model"
import { loadWidget } from "@/lib/website-agent/store"
import { answerVisitorMessage } from "@/lib/website-agent/turn"
import { widgetService } from "@/lib/widget-security/http"

const ACTIONS = ["hold", "resume", "close", "reply", "note", "answer"]
const ERRORS: Record<string, number> = { forbidden: 403, unavailable: 404, invalid: 400, closed: 409, conflict: 409, nothing: 409, paused: 409 }

export async function POST(request: Request): Promise<Response> {
  try {
    const token = bearer(request)
    if (!token) return json({ error: "not_signed_in" }, 401)

    const input: unknown = await request.json().catch(() => null)
    if (!input || typeof input !== "object" || Array.isArray(input)) return json({ error: "invalid" }, 400)
    const { action, workspace_id, agent_id, widget_id, conversation_id, request_id, body } = input as Record<string, unknown>
    if (typeof action !== "string" || !ACTIONS.includes(action) ||
        !isUuid(workspace_id) || !isUuid(agent_id) || !isUuid(widget_id) || !isUuid(conversation_id)) {
      return json({ error: "invalid" }, 400)
    }
    const text = typeof body === "string" ? body.trim() : ""
    const writesText = action === "reply" || action === "note"
    if (writesText && (!isUuid(request_id) || !text || [...text].length > 4000)) {
      return json({ error: "invalid" }, 400)
    }

    const caller = await callerFromToken(token)
    const admin = adminClient()
    if (!admin) return json({ error: "unavailable" }, 503)
    if (action === "answer") return await answerHeld(caller.user.id, workspace_id, widget_id, conversation_id)
    // The transaction resolves the signed-in author's role and the exact site and thread.
    const { data, error } = await admin.rpc("operate_website_conversation", {
      p_actor_id: caller.user.id,
      p_workspace_id: workspace_id,
      p_agent_id: agent_id,
      p_widget_id: widget_id,
      p_conversation_id: conversation_id,
      p_action: action,
      ...(writesText && typeof request_id === "string" ? { p_request_id: request_id, p_body: text } : {}),
    })
    if (error || !data) return json({ error: "write_failed" }, 503)
    return data === "ok" ? json({ ok: true }) : json({ error: data }, ERRORS[data] ?? 503)
  } catch (error) {
    if (error instanceof ConnectError && error.code === "not_signed_in") return json({ error: "not_signed_in" }, 401)
    return json({ error: "write_failed" }, 503)
  }
}

/**
 * Auto-reply is on again and the visitor's last message was held while it was
 * off: put it back in the queue and let the assistant answer it now, through
 * the same turn the widget runs.
 */
async function answerHeld(actorId: string, workspaceId: string, widgetId: string, conversationId: string): Promise<Response> {
  const service = widgetService()
  if (!service) return json({ error: "unavailable" }, 503)
  const { client, secret } = service
  const { data, error } = await client.rpc("requeue_held_visitor_message", {
    p_actor_id: actorId, p_workspace_id: workspaceId, p_widget_id: widgetId, p_conversation_id: conversationId,
  }).maybeSingle()
  if (error || !data) return json({ error: "write_failed" }, 503)
  if (data.result !== "ok" || !data.message_id || !data.visitor_id) return json({ error: data.result }, ERRORS[data.result] ?? 503)
  const widget = await loadWidget(client, widgetId)
  if (!widget) return json({ error: "unavailable" }, 404)
  await answerVisitorMessage(client, widget, conversationId, data.message_id, agentModel, { ip: null, visitorId: data.visitor_id, secret })
  return json({ ok: true })
}
