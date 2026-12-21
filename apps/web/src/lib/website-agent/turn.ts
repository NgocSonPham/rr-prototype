// The service around one turn: claim the visitor's message, load the live
// version, run the checks, and store the checked reply. Both the SSE route and
// the poll fallback call this function, so the claim in the store decides which
// one answers and the other replays the stored reply.

import type { AgentAction, AgentModel, HistoryTurn, TurnInput, TurnLimits, TurnResult } from "./types"
import type { Client, PausedRow, SiteWidget, StoredMessage, StoredReplyRow } from "./store"
import { checkDailyCost, checkLimits, recordCost } from "../widget-security/limits"
import {
  DECLINED_NOTE, PERMISSION_NOTE, activeThread, claimMessage, hasWidgetContact, loadAgentContext, loadHistory, loadThreadTail, releaseMessage, saveReply,
  savePausedAcknowledgement, storedCocoReply,
} from "./store"
import { CONTACT_OFFER_NOTE } from "./http"
import { PAUSED_ACK } from "./paused-ack"
import { safeBoundary, sensitiveTopic } from "./boundaries"
import { knowledgeRevision } from "./checkpoint"
import { openCheckpoint, participates } from "./checkpoint-store"
import { enabled as contextEnabled } from "./context-budget"
import { runTurn } from "./reply"
import { canTransfer, safeContactOffer, safeUnavailable } from "./checks"
import { acknowledgment } from "./reactions"
import { replyLanguage, type ReplyLanguage } from "./text"
import { contactFollowUp, contactPlan, emailDeclined, permissionQuestion, safeContactFollowUp, type ContactFollowUp } from "./contact-follow-up"

export type ReplyVisitor = { ip: string | null; visitorId: string; secret: string }

export type AnswerOutcome = { row: StoredReplyRow; result: TurnResult | null }

/**
 * No reply could be drafted: the owner sees the question and the visitor gets
 * the email form when it can be shown. Only a protected topic or an explicit
 * request for a person (`transfer`) flags the chat for a person (it keeps answering).
 */
function errorResult(
  version: number, blocked: string, language: ReplyLanguage, allowContact: boolean, followUp: ContactFollowUp | null, transfer: boolean, refusal: string | null,
): TurnResult {
  const needsPerson = !followUp && transfer
  const unanswered = !refusal && !needsPerson && (!followUp || followUp.status === "offer")
  const action: AgentAction = refusal ? "decline" : needsPerson ? "handoff" : "ask_contact"
  const offerEmail = (needsPerson || unanswered) && allowContact
  return {
    action,
    text: refusal ?? (followUp ? safeContactFollowUp(followUp) : offerEmail ? safeContactOffer(language) : safeUnavailable(language)),
    ...(offerEmail && { offerEmail: true }),
    ...(needsPerson && { needsPerson: true }),
    ...(unanswered && { unanswered: true }),
    citedIds: [],
    retrieved: [],
    checks: [],
    checkRuns: 0,
    versionNumber: version,
    confidence: null,
    usage: null,
    model: null,
    log: {
      version,
      retrievedIds: [],
      citedIds: [],
      checks: [],
      action,
      ...(needsPerson && { needsPerson: true }),
      ...(unanswered && { unanswered: true }),
      retried: false,
      blocked,
      costUsd: null,
      tokensIn: 0,
      tokensOut: 0,
      model: null,
    },
  }
}

/**
 * The safe reply when no reply could be drafted (model failure, no live
 * version). Visitors and the portal's practice chat both use it, so practice
 * shows exactly the fallback and contact offer a visitor would get.
 */
export function recoverTurn(input: {
  question: string
  history: HistoryTurn[]
  contactOnFile: boolean | null
  versionNumber: number
  reason: string
  behaviour?: TurnInput["behaviour"]
  alwaysAsk?: readonly string[]
}): TurnResult {
  const { question, history, contactOnFile, versionNumber, reason } = input
  const followUp = contactFollowUp(question, history, contactOnFile ?? undefined)
  const fixed = input.behaviour?.language
  const language = fixed && fixed !== "match" ? fixed : followUp?.language ?? replyLanguage(question, history)
  if (followUp && language) followUp.language = language
  const transfer = canTransfer(question, { alwaysAsk: input.alwaysAsk })
  const boundary = safeBoundary(sensitiveTopic(question), language)
  const plan = boundary ? "none" : contactPlan({ question, history, behaviour: input.behaviour, contactOnFile: contactOnFile ?? undefined }, transfer, followUp)
  const result = errorResult(versionNumber, reason, language, plan === "offer" || plan === "requested", followUp, transfer, boundary)
  if (plan === "permission") {
    result.text = permissionQuestion[language === "vi" ? "vi" : "en"]
    result.permission = true
  }
  return result
}

/**
 * Answer one visitor message on an agent widget. Returns null when another
 * request already claimed it (the caller then replays the stored reply).
 */
export async function answerVisitorMessage(
  client: Client,
  widget: SiteWidget,
  conversationId: string,
  messageId: string,
  model: AgentModel,
  visitor: ReplyVisitor,
): Promise<AnswerOutcome | null> {
  const claimed = await claimMessage(client, widget, conversationId, messageId, visitor.visitorId)
  if (!claimed) return null

  const policy = model.context
  if (policy?.mode === "live" && policy.livePercent !== undefined && !participates("live", {
    surface: "live", workspaceId: widget.workspace_id, widgetId: widget.id, agentId: widget.agent_id ?? "",
    visitorId: visitor.visitorId, conversationId,
  }, policy.livePercent)) {
    // Downgrade this invocation only. The model singleton is shared by requests.
    const original = model
    model = request => original(request)
    model.context = { ...policy, mode: "observe" }
  }
  const expanded = contextEnabled(model.context, "live")
  if (expanded) {
    try {
      if (!await activeThread(client, widget, conversationId, visitor.visitorId)) {
        await releaseMessage(client, widget.workspace_id, conversationId, messageId, "held")
        return null
      }
    } catch {
      await releaseMessage(client, widget.workspace_id, conversationId, messageId, "pending")
      return null
    }
  }

  let versionNumber = 0
  let contactOnFile: boolean | null = null
  let history: HistoryTurn[] = []
  let checkpoint: Awaited<ReturnType<typeof openCheckpoint>>
  let context: Awaited<ReturnType<typeof loadAgentContext>> = null
  const recover = (reason: string) =>
    recoverTurn({ question: claimed.body, history, contactOnFile, versionNumber, reason, behaviour: context?.behaviour, alwaysAsk: context?.alwaysAsk })
  let result: TurnResult
  try {
    const started = performance.now()
    const loaded = await Promise.all([
      loadHistory(client, widget.workspace_id, conversationId, claimed, expanded, claimed.body),
      hasWidgetContact(client, widget, conversationId, visitor.visitorId),
    ])
    history = loaded[0]
    contactOnFile = loaded[1]
    context = await loadAgentContext(client, widget)
    versionNumber = context?.versionNumber ?? 0
    if (context?.revision && context.versionId && widget.agent_id && expanded) {
      checkpoint = await openCheckpoint(client, {
        workspaceId: widget.workspace_id, agentId: widget.agent_id, widgetId: widget.id,
        surface: "live", conversationId, visitorId: visitor.visitorId, versionId: context.versionId, revision: context.revision,
      }, history, context.items)
    }
    const limits: TurnLimits = {
      checkLimits: async () => {
        const status = await checkLimits(client, { ...visitor, widgetId: widget.id, action: "reply" })
        return { ok: status === "allowed" }
      },
      checkDailyCost: async () => {
        const cost = await checkDailyCost(client, widget)
        return cost.allowed ? { ok: true, day: cost.day } : { ok: false }
      },
      recordCost: (usage, day) => recordCost(client, widget.id, day, {
        tokensIn: usage.promptTokens,
        tokensOut: usage.completionTokens,
        costUsd: usage.costUsd ?? 0,
      }),
    }

    result = context ? await runTurn(
      {
        checkpoint, queryMs: performance.now() - started,
        question: claimed.body,
        history,
        contactOnFile: contactOnFile ?? undefined,
        ...context,
      },
      { model, limits },
    ) : recover("no_live_version")
  } catch {
    console.error("website-agent turn failed")
    result = recover("error")
  }

  const reaction = widget.reactions_enabled && result.action === "answer" ? acknowledgment(claimed.body) : null
  let row: StoredReplyRow | null
  try {
    if (expanded && context) {
      const [fresh, active, receipt] = await Promise.all([
        loadAgentContext(client, widget), activeThread(client, widget, conversationId, visitor.visitorId),
        result.offerEmail || result.permission ? hasWidgetContact(client, widget, conversationId, visitor.visitorId) : contactOnFile,
      ])
      if (!active || receipt !== contactOnFile || !fresh || !fresh.revision || !context.revision ||
          fresh.versionId !== context.versionId ||
          knowledgeRevision(fresh.revision, fresh.items) !== knowledgeRevision(context.revision, context.items)) {
        await releaseMessage(client, widget.workspace_id, conversationId, messageId, active ? "pending" : "held")
        return null
      }
    }
    row = await saveReply(client, widget, conversationId, messageId, result, visitor.visitorId, reaction,
      emailDeclined(claimed.body, history.slice(-1)))
  } catch {
    console.error("website-agent completion failed")
    // Completion and release contend on the same visitor row. If completion
    // committed, the conditional release leaves its final state intact.
    if (await releaseMessage(client, widget.workspace_id, conversationId, messageId, "pending")) return null
    row = await storedCocoReply(client, widget.workspace_id, conversationId, messageId)
    return row ? { row, result: null } : null
  }
  if (row && !result.log.blocked) await checkpoint?.save?.()
  if (!row) await releaseMessage(client, widget.workspace_id, conversationId, messageId, "held")
  return row ? { row, result } : null
}

/** The poll fallback: answer the oldest pending visitor message, if there is one. */
export async function answerPendingMessage(
  client: Client,
  widget: SiteWidget,
  conversationId: string,
  model: AgentModel,
  visitor: ReplyVisitor,
): Promise<AnswerOutcome | null> {
  const { data } = await client
    .from("widget_messages")
    .select("id")
    .eq("conversation_id", conversationId)
    .eq("workspace_id", widget.workspace_id)
    .eq("sender", "visitor")
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(1)
    .maybeSingle()
  if (!data) return null
  return answerVisitorMessage(client, widget, conversationId, data.id, model, visitor)
}

export const PAUSED_ACK_NOTE = "paused: message added to the request"

/**
 * While a person has turned auto-reply off the bot stays quiet, so the visitor
 * gets one short note per pause instead of silence. A pause starts after the
 * bot's last real reply (its last answer before a person paused the chat); it already has its note once a held message was
 * acknowledged or a person replied. Rows are the thread before `question`, oldest first.
 */
export function pausedAcknowledgement(
  question: string, rows: readonly PausedRow[], contactOnFile: boolean | null,
): { text: string; offerEmail: boolean } | null {
  const history: HistoryTurn[] = rows.flatMap(({ id, sender, body, reply_to_visitor_id, note, priorContact }) =>
    sender === "visitor" || sender === "coco" || sender === "you"
      ? [{ id, sender, body, permission: note === PERMISSION_NOTE ? true : undefined, priorContact: note === DECLINED_NOTE ? "declined" : priorContact, replyTo: reply_to_visitor_id ?? undefined, offerEmail: note === CONTACT_OFFER_NOTE ? true : undefined }] : [])
  if (rows.findLast(row => row.sender !== "visitor")?.sender === "you") return null
  const lang = replyLanguage(question, history) === "vi" ? "vi" : "en"
  const followUp = contactFollowUp(question, history, contactOnFile ?? undefined)
  const plan = sensitiveTopic(question) ? "none" : contactPlan({ question, history, contactOnFile: contactOnFile ?? undefined }, canTransfer(question, {}), followUp)
  if (followUp) return { text: safeContactFollowUp(followUp), offerEmail: plan === "offer" }
  if (plan === "permission") return { text: permissionQuestion[lang], offerEmail: false }
  if (plan === "offer" || plan === "requested") return { text: PAUSED_ACK[lang].lead + " " + PAUSED_ACK[lang].ask, offerEmail: true }
  const status = new Map(rows.map(({ id, status }) => [id, status]))
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const row = rows[index]
    if (row.sender === "you") return null
    if (row.sender !== "coco") continue
    // A pause note answers a held message; the handoff reply that started the pause is flagged.
    if (!row.handed_off && row.reply_to_visitor_id && status.get(row.reply_to_visitor_id) === "held") return null
    break
  }
  const copy = PAUSED_ACK[lang]
  return { text: copy.lead + " " + (contactOnFile === true ? copy.saved : copy.here), offerEmail: false }
}

/**
 * A visitor wrote while the thread waits for a person: store the pause note
 * for this held message, at most once per pause. Never fails the send.
 */
export async function acknowledgeHeldMessage(
  client: Client, widget: SiteWidget, conversationId: string, message: Pick<StoredMessage, "id" | "body">, visitorId: string,
): Promise<boolean> {
  try {
    const [rows, contactOnFile] = await Promise.all([
      loadThreadTail(client, widget.workspace_id, conversationId),
      hasWidgetContact(client, widget, conversationId, visitorId),
    ])
    const index = rows.findIndex(({ id }) => id === message.id)
    if (index < 0) return false
    const ack = pausedAcknowledgement(message.body, rows.slice(0, index), contactOnFile)
    if (!ack) return false
    return await savePausedAcknowledgement(client, widget.workspace_id, conversationId, message.id, ack.text,
      ack.offerEmail ? CONTACT_OFFER_NOTE : Object.values(permissionQuestion).includes(ack.text) ? PERMISSION_NOTE : PAUSED_ACK_NOTE)
  } catch {
    console.error("website-agent pause acknowledgement failed")
    return false
  }
}
