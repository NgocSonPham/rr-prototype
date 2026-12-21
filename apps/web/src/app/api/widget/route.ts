// Public website-chat API. The site key identifies a widget; a signed visitor
// token and an allowed origin are required for access to conversation data.

import { randomUUID } from "node:crypto"
import { after } from "next/server"
import { cleanEmail, cleanMessage, isUuid, MAX_MESSAGE_CHARS, publicMessage } from "@/lib/widget-core"
import { agentModel } from "@/lib/website-agent/model"
import { hasWidgetContact, loadWidget, messageInConversation, ownConversation, type SiteWidget, type StoredMessage } from "@/lib/website-agent/store"
import { publicWidgetMessage, replyMessage } from "@/lib/website-agent/http"
import { firstConversationId, listWidgetHistory, openWidgetThread, widgetMessageId } from "@/lib/website-agent/widget-history"
import { acknowledgeHeldMessage, answerPendingMessage, answerVisitorMessage, type ReplyVisitor } from "@/lib/website-agent/turn"
import { isWidgetReaction, reactionMessageIds, readWidgetReactions } from "@/lib/website-agent/reactions"
import {
  allowedWidgetOrigin,
  readWidgetBody,
  requestOrigin,
  requestWidgetKey,
  widgetError,
  widgetJson as json,
  widgetPreflight,
  widgetService,
  type WidgetBody as Body,
  type WidgetDb as Client,
} from "@/lib/widget-security/http"
import { checkDailyCost, checkLimits, widgetClientIp } from "@/lib/widget-security/limits"
import { exactWidgetOrigins } from "@/lib/widget-security/origins"
import { suspectedWidgetBot, verifyWidgetTurnstile, widgetTurnstile } from "@/lib/widget-security/turnstile"
import { exchangeVisitorToken, readVisitorToken } from "@/lib/widget-security/visitor"
import { normalizeWidgetPagePath } from "@/widget/page-path"
import { cleanSessionInfo } from "@/lib/website-agent/session-info"
import { widgetLook } from "./config"

export const runtime = "nodejs"

export async function OPTIONS(request: Request) {
  return widgetPreflight(request)
}

export async function POST(request: Request): Promise<Response> {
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
    const action = body.action
    if (action !== "config" && action !== "send" && action !== "poll" && action !== "contact" && action !== "history" && action !== "open_thread" && action !== "reaction") {
      return widgetError("unknown_action", 400, allowedOrigin)
    }

    const visitor = action === "config" ? null : readVisitorToken(body.visitorToken, key, allowedOrigin, secret)
    if (action !== "config" && !visitor) return widgetError("bad_visitor_token", 401, allowedOrigin)

    if (action === "send") {
      if (typeof body.text === "string" && body.text.length > MAX_MESSAGE_CHARS) {
        return widgetError("message_too_long", 422, allowedOrigin)
      }
      if (!cleanMessage(body.text)) return widgetError("empty_message", 422, allowedOrigin)
      if (body.firstSendKey !== undefined && (typeof body.firstSendKey !== "string" || !/^[0-9a-f]{32}$/.test(body.firstSendKey))) {
        return widgetError("invalid_first_send_key", 400, allowedOrigin)
      }
    }

    const ip = widgetClientIp(request)
    const budget = action === "history" || action === "open_thread" || action === "reaction" ? "poll" : action
    const limit = { widgetId: key, action: budget, ip, visitorId: visitor?.id ?? null, secret } as const
    const turnstile = action === "send" || action === "contact" ? widgetTurnstile() : null
    const challenge = turnstile ? { suspectedBot: suspectedWidgetBot(request), passed: false } : undefined
    let status = await checkLimits(client, { ...limit, challenge })
    if (status === "challenge_required" && turnstile && challenge) {
      if (await verifyWidgetTurnstile(body.turnstileToken, turnstile, origin.hostname, ip)) {
        status = await checkLimits(client, { ...limit, challenge: { ...challenge, passed: true } })
      } else {
        return json({ ok: false, error: "challenge_required", turnstileSiteKey: turnstile.siteKey }, 403, allowedOrigin)
      }
    }
    if (status !== "allowed") return widgetError("rate_limited", 429, allowedOrigin)

    if (action === "config") {
      const { hasAgent, look } = await widgetLook(client, widget)
      const response = json({
        ok: true,
        ...look,
        ...(widget.agent_id ? { streaming: true, streamUrl: "/api/widget/stream" } : {}),
        ...exchangeVisitorToken(body.visitorToken, key, allowedOrigin, secret),
      }, 200, allowedOrigin)
      const agentId = widget.agent_id
      if (agentId && hasAgent && exactWidgetOrigins(widget.allowed_patterns, widget.allowed_origins).includes(origin.origin)) {
        after(async () => {
          await client.rpc("observe_widget_installation", {
            p_workspace_id: widget.workspace_id,
            p_widget_id: widget.id,
            p_agent_id: agentId,
            p_origin: origin.origin,
          }).abortSignal(AbortSignal.timeout(1500))
        })
      }
      return response
    }
    if (!visitor) return widgetError("bad_visitor_token", 401, allowedOrigin)

    if (action === "send") {
      // The website agent applies its reply policy at the cap when it processes the turn.
      if (!widget.agent_id && !(await checkDailyCost(client, widget)).allowed) {
        return widgetError("cost_cap_reached", 429, allowedOrigin)
      }
      return await send(client, widget, body, visitor.id, allowedOrigin, request.headers, async () => (
        await checkLimits(client, { ...limit, action: "conversation" })
      ) === "allowed")
    }
    if (action === "history") {
      return json({ ok: true, threads: await listWidgetHistory(client, widget, visitor.id) }, 200, allowedOrigin)
    }
    if (action === "open_thread") {
      const transcript = await openWidgetThread(client, widget, visitor.id, body.conversation)
      return transcript
        ? json({ ok: true, ...transcript }, 200, allowedOrigin)
        : widgetError("no_conversation", 404, allowedOrigin)
    }
    if (action === "reaction") return await reactToMessage(client, widget, body, visitor.id, allowedOrigin)
    if (action === "poll") return await poll(client, widget, body, { ip, visitorId: visitor.id, secret }, allowedOrigin)
    return await contact(client, widget, body, visitor.id, allowedOrigin)
  } catch {
    return widgetError("chat_unavailable", 503, allowedOrigin)
  }
}

async function send(
  client: Client, widget: SiteWidget, body: Body, visitor: string, origin: string, headers: Headers,
  allowNewConversation: () => Promise<boolean>,
): Promise<Response> {
  const text = cleanMessage(body.text)
  if (!text) return widgetError("empty_message", 422, origin)

  if (body.conversation == null) {
    const id = typeof body.firstSendKey === "string" ? firstConversationId(widget, visitor, body.firstSendKey) : randomUUID()
    const existing = await ownConversation(client, widget, id, visitor)
    if (!existing && !await allowNewConversation()) return widgetError("rate_limited", 429, origin)
    const pagePath = normalizeWidgetPagePath(body.page)
    // Where the visitor came from, roughly where they are and what they use. Geo headers only on Vercel,
    // which sets them itself; the IP address is never stored.
    const session = cleanSessionInfo(body.visit, headers, process.env.VERCEL === "1")
    const { data: message, error } = await client.rpc("start_widget_conversation", {
      p_conversation_id: id,
      p_widget_id: widget.id,
      p_workspace_id: widget.workspace_id,
      p_visitor_id: visitor,
      p_body: text,
      ...(pagePath !== undefined && { p_page_url: pagePath }),
      ...(session && { p_session_info: session }),
    }).maybeSingle()
    if (error || !message) return widgetError("send_failed", 500, origin)
    // A retry of the original first-send key can arrive after the turn ran.
    const [conversation, stored] = await Promise.all([
      ownConversation(client, widget, id, visitor),
      messageInConversation(client, widget.workspace_id, id, message.id),
    ])
    if (!conversation || !stored) return widgetError("send_failed", 500, origin)
    return sendAcknowledgement(id, conversation.status, stored, origin)
  }

  if (!isUuid(body.conversation)) return widgetError("no_conversation", 404, origin)

  // The RPC returns the existing message on an exact, signed retry and uses
  // the persisted conversation state under the same lock as operator actions.
  const conversationId = body.conversation.toLowerCase()
  const messageId = typeof body.firstSendKey === "string"
    ? widgetMessageId(widget, visitor, conversationId, body.firstSendKey)
    : randomUUID()
  const { data: message, error } = await client.rpc("append_widget_visitor_message", {
    p_workspace_id: widget.workspace_id,
    p_widget_id: widget.id,
    p_conversation_id: conversationId,
    p_visitor_id: visitor,
    p_message_id: messageId,
    p_body: text,
  }).maybeSingle()
  if (error) return widgetError("send_failed", 500, origin)
  if (!message) return widgetError("no_conversation", 404, origin)
  // Waiting for a person: one short note per pause, so the message isn't met with silence.
  if (widget.agent_id && message.conversation_status === "needs_human" && message.status === "held") {
    await acknowledgeHeldMessage(client, widget, conversationId, message, visitor)
  }
  return sendAcknowledgement(conversationId, message.conversation_status, message, origin)
}

function sendAcknowledgement(
  conversation: string, status: string, message: StoredMessage, origin: string,
) {
  const replyState = status !== "open" || message.status === "held" ? "held"
    : message.status === "answered" ? "complete" : "pending"
  return json({ ok: true, conversation, message: publicMessage(message), replyState }, 201, origin)
}

async function poll(client: Client, widget: SiteWidget, body: Body, visitor: ReplyVisitor, origin: string): Promise<Response> {
  const conversation = await ownConversation(client, widget, body.conversation, visitor.visitorId)
  if (!conversation) return json({
    ok: true,
    messages: [],
    typing: false,
    ...(widget.agent_id && { reactions: { enabled: false, entries: {} } }),
  }, 200, origin)

  const target = body.messageId == null ? null : isUuid(body.messageId)
    ? await messageInConversation(client, widget.workspace_id, conversation.id, body.messageId) : null
  if (body.messageId != null && target?.sender !== "visitor") return widgetError("bad_message", 404, origin)
  // Website-agent widgets also answer through poll when SSE is unavailable.
  if (widget.agent_id && conversation.status === "open") {
    if (!target) await answerPendingMessage(client, widget, conversation.id, agentModel, visitor)
    else if (target.status === "pending") await answerVisitorMessage(client, widget, conversation.id, target.id, agentModel, visitor)
  }
  let query = client
    .from("widget_messages")
    .select("id, sender, body, created_at, sources, note")
    .eq("conversation_id", conversation.id)
    .eq("workspace_id", widget.workspace_id)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(100)
  if (typeof body.after === "string" && !Number.isNaN(Date.parse(body.after))) query = query.gt("created_at", body.after)
  let active = client
    .from("widget_messages")
    .select("id", { count: "exact", head: true })
    .eq("conversation_id", conversation.id)
    .eq("workspace_id", widget.workspace_id)
    .eq("sender", "visitor")
    .in("status", ["pending", "working"])
  if (target) active = active.eq("id", target.id)
  const [{ data, error }, pending, current, contactSent] = await Promise.all([
    query,
    active,
    ownConversation(client, widget, conversation.id, visitor.visitorId),
    hasWidgetContact(client, widget, conversation.id, visitor.visitorId),
  ])
  if (error || pending.error || !current) return widgetError("chat_unavailable", 503, origin)
  const ids = [...data.map(({ id }) => id), ...reactionMessageIds(body.reactionMessageIds)]
  const reactions = await readWidgetReactions(client, widget, visitor.visitorId, conversation.id, ids)
  const handedOver = current.status !== "open"
  return json(
    {
      ok: true,
      messages: data.map((row) => row.sender === "coco" ? replyMessage(row, contactSent) : publicWidgetMessage(row)),
      typing: !handedOver && (pending.count ?? 0) > 0,
      handedOver,
      ...(contactSent !== null && { contactSent }),
      ...reactions,
    },
    200,
    origin,
  )

}

async function reactToMessage(client: Client, widget: SiteWidget, body: Body, visitorId: string, origin: string) {
  if (!isUuid(body.conversation) || !isUuid(body.messageId)) return widgetError("bad_message", 404, origin)
  const remove = body.operation === "remove" && body.reaction === undefined
  const reaction = body.operation === "set" && isWidgetReaction(body.reaction) ? body.reaction : null
  if (!remove && !reaction) return widgetError("invalid_reaction", 422, origin)

  const { data, error } = await client.rpc("set_widget_visitor_reaction", {
    p_widget_id: widget.id,
    p_workspace_id: widget.workspace_id,
    p_visitor_id: visitorId,
    p_conversation_id: body.conversation,
    p_message_id: body.messageId,
    p_reaction: reaction,
  })
  if (error) throw new Error("Widget reaction save failed")
  if (data === "reactions_disabled") return widgetError(data, 409, origin)
  if (data === "bad_message") return widgetError(data, 404, origin)
  if (data !== "ok") return widgetError("invalid_reaction", 422, origin)
  return json({ ok: true, reaction }, 200, origin)
}

async function contact(client: Client, widget: SiteWidget, body: Body, visitor: string, origin: string): Promise<Response> {
  const conversation = await ownConversation(client, widget, body.conversation, visitor)
  if (!conversation) return json({ ok: false, error: "no_conversation" }, 404, origin)
  const email = cleanEmail(body.email)
  if (!email) return json({ ok: false, error: "email_required" }, 422, origin)
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 120) || null : null
  const { data: saved, error } = await client.from("widget_conversations")
    .update({ visitor_email: email, visitor_name: name })
    .eq("id", conversation.id)
    .eq("workspace_id", widget.workspace_id)
    .eq("widget_id", widget.id)
    .eq("visitor_id", visitor)
    .is("visitor_email", null)
    .select("id")
    .maybeSingle()
  if (error) return widgetError("contact_failed", 503, origin)
  if (!saved) {
    return await hasWidgetContact(client, widget, conversation.id, visitor)
      ? json({ ok: true }, 200, origin)
      : widgetError("contact_failed", 503, origin)
  }

  // Saving the email made the visitor a project lead (trigger capture_chat_lead:
  // once per email, any case, linked to this chat, site and assistant). With
  // consent, the visitor also becomes a lead on the workspace's latest campaign.
  if (body.consent === true) {
    const { data: campaign } = await client
      .from("campaigns")
      .select("id")
      .eq("workspace_id", widget.workspace_id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()
    if (campaign) {
      const { error } = await client.from("leads").insert({
        workspace_id: widget.workspace_id,
        campaign_id: campaign.id,
        email,
        name,
        source: "Website chat",
        consent_at: new Date().toISOString(),
      })
      if (error && error.code !== "23505") console.error("POST /api/widget lead insert failed")
    }
  }
  return json({ ok: true }, 200, origin)
}
