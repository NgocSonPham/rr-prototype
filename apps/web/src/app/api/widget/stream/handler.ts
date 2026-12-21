// The SSE handler, with an injectable model so the stream path can be tested
// without @rr/llm (which is server-only). route.ts wires the real model.

import { isUuid } from "../../../../lib/widget-core"
import {
  allowedWidgetOrigin,
  readWidgetBody,
  requestOrigin,
  requestWidgetKey,
  widgetError,
  widgetService,
} from "../../../../lib/widget-security/http"
import { widgetClientIp } from "../../../../lib/widget-security/limits"
import { readVisitorToken } from "../../../../lib/widget-security/visitor"
import { replyMessage, sseFrame, sseHeaders } from "../../../../lib/website-agent/http"
import { hasWidgetContact, loadWidget, messageInConversation, ownConversation, storedCocoReply } from "../../../../lib/website-agent/store"
import { readWidgetReactions } from "../../../../lib/website-agent/reactions"
import { answerVisitorMessage } from "../../../../lib/website-agent/turn"
import { splitSentences } from "../../../../lib/website-agent/text"
import type { AgentModel } from "../../../../lib/website-agent/types"

export function widgetStreamHandler(model: AgentModel) {
  return async function POST(request: Request): Promise<Response> {
    const origin = requestOrigin(request.headers.get("origin"))
    if (!origin) return widgetError("origin_not_allowed", 403)
    const key = requestWidgetKey(request)
    if (!key) return widgetError("unknown_widget", 404)
    const service = widgetService()
    if (!service) return widgetError("chat_not_configured", 503)
    const { client, secret } = service

    let allowedOrigin: string | null = null
    try {
      const widget = await loadWidget(client, key)
      if (!widget) return widgetError("unknown_widget", 404)
      if (!allowedWidgetOrigin(origin, widget.allowed_patterns, widget.allowed_origins)) {
        return widgetError("origin_not_allowed", 403)
      }
      allowedOrigin = origin.origin
      const body = await readWidgetBody(request)
      if (!body) return widgetError("invalid_json", 400, allowedOrigin)
      if (body.key !== undefined && (!isUuid(body.key) || body.key.toLowerCase() !== key)) {
        return widgetError("unknown_widget", 404, allowedOrigin)
      }
      if (body.action !== "stream") return widgetError("unknown_action", 400, allowedOrigin)
      const visitor = readVisitorToken(body.visitorToken, key, allowedOrigin, secret)
      if (!visitor) return widgetError("bad_visitor_token", 401, allowedOrigin)
      if (!widget.agent_id) return widgetError("not_agent_widget", 409, allowedOrigin)
      if (!isUuid(body.messageId)) return widgetError("bad_message", 400, allowedOrigin)

      const conversation = await ownConversation(client, widget, body.conversation, visitor.id)
      if (!conversation) return widgetError("no_conversation", 404, allowedOrigin)
      const visitorMessage = await messageInConversation(client, widget.workspace_id, conversation.id, body.messageId)
      if (!visitorMessage || visitorMessage.sender !== "visitor") return widgetError("bad_message", 404, allowedOrigin)

      const replyVisitor = { visitorId: visitor.id, ip: widgetClientIp(request), secret }
      const encoder = new TextEncoder()
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          const send = (event: string, data: unknown) => controller.enqueue(encoder.encode(sseFrame(event, data)))
          try {
            const answer = conversation.status === "open" && visitorMessage.status === "pending"
              ? await answerVisitorMessage(client, widget, conversation.id, visitorMessage.id, model, replyVisitor)
              : null
            let reply = answer?.row ?? (conversation.status === "open"
              ? await storedCocoReply(client, widget.workspace_id, conversation.id, visitorMessage.id)
              : null)
            // A competing request may already be committing this exact turn.
            if (conversation.status === "open" && (visitorMessage.status === "pending" || visitorMessage.status === "working")) {
              for (let attempt = 0; attempt < 4 && !reply; attempt++) {
                await new Promise((resolve) => setTimeout(resolve, 250))
                reply = await storedCocoReply(client, widget.workspace_id, conversation.id, visitorMessage.id)
              }
            }
            const current = reply && await ownConversation(client, widget, conversation.id, visitor.id)
            if (!reply || !current) {
              // Replies saved before the association was introduced still use signed transcript catch-up.
              send("error", { error: "reply_unavailable" })
              return
            }
            // Checks passed before this point: stream the checked text, never model output.
            const [reactions, contactSent] = await Promise.all([
              readWidgetReactions(client, widget, visitor.id, conversation.id, [visitorMessage.id, reply.id]),
              hasWidgetContact(client, widget, conversation.id, visitor.id),
            ])
            const message = replyMessage(reply, contactSent)
            for (const sentence of splitSentences(message.text)) send("delta", { text: sentence })
            send("done", { message, handedOver: current.status !== "open", ...(contactSent !== null && { contactSent }), ...reactions })
          } catch {
            console.error("POST /api/widget/stream failed")
            send("error", { error: "stream_failed" })
          } finally {
            controller.close()
          }
        },
      })

      return new Response(stream, { status: 200, headers: sseHeaders(allowedOrigin) })
    } catch {
      return widgetError("chat_unavailable", 503, allowedOrigin)
    }
  }
}
