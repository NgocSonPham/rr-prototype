// One website-agent turn: retrieve from the live version's brain, let the model
// draft, check the draft in code, retry once with the failures, then decide.
// Nothing here touches the database or the network (the model and the limits
// are injected), so the rules are unit-tested with a fake model.

import { visitorEvidence, memoryReply } from "./visitor-memory"
import type { LlmUsage } from "@rr/llm"
import type { AgentDraft, AgentModel, CheckFailure, TurnInput, TurnLimits, TurnLog, TurnResult } from "./types"
import { packContext } from "./context-pack"
import { enabled, observe, type PackMeasurement } from "./context-budget"
import { confirmationPressure, linkedAnswer, MIN_SCORE, refersToHistory, searchTurnSources } from "./retrieval"
import { isNeutralTurn, translationTarget, words } from "./text"
import { buildMessages, REPLY_SCHEMA, sourcesInBudget, turnLanguage } from "./prompt"
import { dateSpans } from "./dates"
import { conversationLimit, repeatDate } from "./guidance"
import { faqRecovery } from "./faq-recovery"
import { channelInquiry, channelReply, channelSource, chatPrivacy, deletionRequest, faqRoute, directFaq, safeBoundary, hasDestination, sensitiveTopic } from "./boundaries"
import { casualIntent, safeCasualReply } from "./policy"
import { dialogueRepair, LINKED_REPLY_ACKNOWLEDGMENT } from "./dialogue-repair"
import { canTransfer, checkDraft, coerceDraft, isHandoff, isUnanswered, labelOutcome, offersFollowUp, safeClarification, safeContactOffer, safeHandoff } from "./checks"
import { ambiguousChoice, contactPlan, permissionQuestion, contactFollowUp, emailDeclined, safeContactFollowUp } from "./contact-follow-up"

export type TurnDeps = {
  model: AgentModel
  limits: TurnLimits
  /** Where the turn log goes; defaults to the server console. */
  onLog?: (log: TurnLog) => void
}

function defaultLog(log: TurnLog): void {
  console.log("[website-agent] turn", JSON.stringify({ ...log, checks: log.checks.map(check => check.split(":")[0]) }))
}

/**
 * Retrieve, draft, check, then retry once within the same limits. The model
 * decides the outcome and the next step; code checks the facts.
 * Only a real handoff (needs_person, a protected topic, an explicit request for
 * a person) pauses the bot; any other non-answer only flags the conversation
 * for the owner.
 */
export async function runTurn(input: TurnInput, deps: TurnDeps): Promise<TurnResult> {
  const started = performance.now()
  const onLog = deps.onLog ?? defaultLog
  const followUp = contactFollowUp(input.question, input.history, input.contactOnFile)
  const language = turnLanguage(input, followUp)
  if (followUp && language) followUp.language = language
  const neutral = isNeutralTurn(input.question)
  const ambiguous = !followUp && ambiguousChoice(input.question, input.history)
  const casual = !followUp && !ambiguous ? casualIntent(input.question) : null
  const repair = !followUp ? dialogueRepair(input.question, input.history) : null
  const policyMeter = deps.model.context
  const expanded = enabled(policyMeter, input.surface ?? "live")
  const policy = { alwaysAsk: input.alwaysAsk, competitors: input.competitors }
  const translation = translationTarget(input.question)
  const sensitive = sensitiveTopic(input.question)
  const transfer = canTransfer(input.question, policy)
  const memory = !transfer && !sensitive && !casual && !followUp && !repair ? visitorEvidence(input.question, input.history) : null
  const sources = memory || neutral || casual || repair || followUp ? [] : searchTurnSources(input.items, input.question, input.history)
  let hits = expanded ? sources : sourcesInBudget(sources)
  const limitReply = conversationLimit(input.question, input.history, language)
  const context = {
    expanded, repair,
    contactFollowUp: followUp,
    clarificationOnly: ambiguous || !limitReply && !memory && !casual && !repair && !followUp && hits.length === 0 &&
      (refersToHistory(input.question) || refersToHistory(words(input.question).join(" ").replace(/ (?:though|exactly|vay|nhi)$/, ""))),
    emailDeclined: emailDeclined(input.question, input.history),
  }
  const deletion = deletionRequest(input.question) && !transfer && !sensitive
  const privacyQuestion = chatPrivacy(input.question) && !transfer && !sensitive && !followUp
  const channel = !language && !transfer && !followUp && channelInquiry(input.question)
  const plan = translation || channel || privacyQuestion || deletion || memory || sensitive || casual || repair || context.clarificationOnly ? "none" : contactPlan(input, transfer, followUp)
  const allowContact = plan === "offer" || plan === "requested"
  // What the owner wrote (persona, rules, greeting) may be repeated without a cited source.
  const ownerText = [input.persona, ...input.skills, input.greeting ?? ""].join("\n")
  const simulated = input.surface === "practice" || input.surface === "preview"
  const checkOptions = { simulated, ...context, ...policy, behaviour: input.behaviour, language, allowContact, permissionRequired: plan === "permission", formRequested: plan === "requested", history: input.history, ownerText }

  let usage: LlmUsage | null = null
  let model: string | null = null
  let checkRuns = 0
  let retried = false
  let draft: AgentDraft | null = null
  let failures: CheckFailure[] = []

  /** `fallback` says what a code fallback leaves: a paused chat for a person, or an open question for the owner. */
  const finish = (proposed: TurnResult["action"], text: string, blocked?: string, fallback?: "handoff" | "unanswered"): TurnResult => {
    const retrieved = hits.map((hit) => ({ id: hit.item.id, title: hit.item.title }))
    const checkedDraft = blocked === undefined ? draft : null
    const citedIds = (checkedDraft?.cited_ids ?? []).filter((id) => hits.some((hit) => hit.item.id === id))
    // Only a real handoff pauses the bot. An unanswered fact stays open.
    const needsPerson = checkedDraft === null ? fallback === "handoff" : isHandoff(checkedDraft) ||
      (proposed === "handoff" && checkedDraft.outcome !== "cannot_answer" && checkedDraft.outcome !== "partial") ||
      (transfer && (proposed === "handoff" || proposed === "ask_contact"))
    // A checked small-talk answer ("I don't have live weather data") is complete: no open question, no form.
    const everyday = Boolean(casual) && checkedDraft !== null && proposed === "answer"
    const unanswered = !needsPerson && !everyday && (checkedDraft === null ? fallback === "unanswered" : isUnanswered(checkedDraft))
    const action = proposed === "handoff" && !needsPerson ? "ask_contact" : proposed
    // An existing destination is already the visitor's next step. Do not
    // append a second email form when a reply routes them to that channel.
    const routed = checkedDraft && hasDestination(text, hits)
    const overflow = blocked === "context_budget" || blocked === "context_meter"
    const offerEmail = !overflow && allowContact && !everyday && !routed &&
      (plan === "requested" || needsPerson || unanswered || (checkedDraft !== null && offersFollowUp(checkedDraft)))
    const conversational = checkedDraft !== null && action === "answer" &&
      (Boolean(casual || repair) || checkedDraft.conversational === true && citedIds.length === 0)
    const permission = !overflow && plan === "permission" && !routed && (needsPerson || unanswered) && !citedIds.length
    if (permission) {
      text = permissionQuestion[language === "vi" ? "vi" : "en"]
    }
    const log: TurnLog = {
      version: input.versionNumber,
      retrievedIds: retrieved.map((item) => item.id),
      citedIds,
      checks: failures.map((failure) => `${failure.check}: ${failure.detail}`),
      action,
      ...(checkedDraft?.outcome && { outcome: checkedDraft.outcome }),
      ...(checkedDraft?.next_step && { nextStep: checkedDraft.next_step }),
      ...(needsPerson && { needsPerson: true }),
      ...(unanswered && { unanswered: true }),
      retried,
      blocked,
      costUsd: usage?.costUsd ?? null,
      tokensIn: usage?.promptTokens ?? 0,
      tokensOut: usage?.completionTokens ?? 0,
      model,
    }
    onLog(log)
    return {
      action,
      text,
      ...(conversational && { conversational: true }),
      ...(permission && { permission: true }),
      ...(offerEmail && { offerEmail: true }),
      ...(needsPerson && { needsPerson: true }),
      ...(unanswered && { unanswered: true }),
      citedIds,
      retrieved,
      checks: failures,
      checkRuns,
      versionNumber: input.versionNumber,
      confidence: checkedDraft?.confidence ?? null,
      usage,
      model,
      log,
    }
  }

  // Deterministic replies must pass the same checks as a model draft.
  const checkedFallback = (candidate: AgentDraft) => {
    if (checkDraft(candidate, hits, input.question, checkOptions).length) return null
    draft = candidate
    failures = []
    return finish(candidate.action, candidate.reply)
  }

  const recoverLimit = () => {
    if (!limitReply) return null
    const clarify = limitReply.includes("?")
    return checkedFallback({ action: clarify ? "answer" : "decline", reply: limitReply,
      next_step: clarify ? "clarify" : "none", conversational: clarify, cited_ids: [], confidence: 1 })
  }

  const exactRecovery = () => {
    if (language === "vi" || sensitive || transfer || casual || repair || followUp || plan !== "none" || context.clarificationOnly) return null
    const direct = directFaq(input.question, hits)
    if (!direct || (!language && !/^(?:will|can|do|is|are|what|how|where|when|who) /i.test(input.question))) return null
    const candidate = faqRecovery(direct, context.emailDeclined || input.history.some(row => row.offerEmail || row.priorContact))
    return candidate && checkedFallback(candidate)
  }

  // Keep failed factual drafts visible for review without claiming a handoff.
  const clarifyTranslation = () => finish("answer", language === "vi" ? "Bạn muốn mình dịch câu trả lời nào?"
    : language === "en" ? "Which answer would you like me to translate?" : "请问你想让我翻译哪一段回答？")
  const recover = (reason: string): TurnResult => {
    if (translation && !transfer && !sensitive) return clarifyTranslation()
    const casualReply = casual
      ? safeCasualReply(casual, input.question, language, input)
      : repair?.kind === "acknowledge" ? (language === "vi" ? "Cảm ơn bạn đã thử nhé!" : "Thanks for trying it out!") : null
    if (casualReply && !transfer) {
      const answer = checkedFallback({ action: "answer", reply: casualReply, cited_ids: [], confidence: 1, conversational: true })
      if (answer) return answer
    }

    const refusal = safeBoundary(sensitive, language)
    if (refusal) return finish("decline", refusal, reason)
    if (reason === "context_budget" || reason === "context_meter") {
      return finish(transfer ? "handoff" : "ask_contact", safeClarification(language), reason, transfer ? "handoff" : "unanswered")
    }
    if ((repair && repair.kind !== "acknowledge") || context.clarificationOnly) {
      return finish("ask_contact", safeClarification(language), reason, "unanswered")
    }
    if (followUp) return finish("ask_contact", safeContactFollowUp(followUp), reason, followUp.status === "offer" ? "unanswered" : undefined)
    if ((reason === "checks_failed" || reason === "error") && !transfer && plan === "none" && !casual && !repair) {
      const page = hits.find(({ item }) => /\b(?:pre order|preorder|store links?|purchase links?|dat truoc)\b/.test(words(item.body).join(" ")) &&
        /^\/[a-z][a-z0-9-]*$/i.test(faqRoute({ item }) ?? ""))
      if (page && /\b(?:pre order|preorder|purchase link|store link|checkout|dat truoc)\b/.test(words(input.question).join(" "))) {
        const route = faqRoute(page)
        const reply = language === "vi" ? `Mình chưa thể xác nhận đường dẫn đã mở. [Xem cập nhật](${route})`
          : `I can’t confirm that the link is live. [Check for updates](${route})`
        const answer = checkedFallback({ action: "answer", reply, cited_ids: [page.item.id], confidence: 1 })
        if (answer) return answer
      }
      if (limitReply) {
        const answer = recoverLimit()
        if (answer) return answer
      }
    }
    if (reason === "checks_failed" && !transfer && plan === "none" &&
        /^(?:do you (?:sell|carry|stock)|(?:ban|ben ban) (?:co )?ban) /.test(words(input.question).join(" ")) &&
        !hits.some(hit => hit.score >= MIN_SCORE)) {
      const reply = language === "vi" ? "Mình chưa thấy mặt hàng đó trong thông tin trên trang này."
        : "I can’t find that item in the information I have for this site."
      return finish("ask_contact", reply, reason, "unanswered")
    }
    const text = allowContact ? safeContactOffer(language) : transfer && !simulated ? safeHandoff(language)
      : language === "vi" ? "Mình chưa xác nhận được thông tin này." : "I can’t verify that detail right now."
    return transfer ? finish("handoff", text, reason, "handoff") : finish("ask_contact", text, reason, "unanswered")
  }

  const limits = deps.limits
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const allowed = await limits.checkLimits()
    if (!allowed.ok) return recover(allowed.reason ?? "rate_limited")
    const withinCap = await limits.checkDailyCost()
    if (!withinCap.ok) return recover(withinCap.reason ?? "cost_cap")

    if (deletion) {
      const privacy = hits.find(hit => faqRoute(hit) === "/privacy")
      if (privacy) {
        const reply = language === "vi" ? "Mình không thể xóa dữ liệu tại đây. Xem [chính sách quyền riêng tư](/privacy) để gửi yêu cầu."
          : "I can’t delete stored data here. See the [privacy policy](/privacy) for data requests."
        const answer = checkedFallback({ action: "answer", reply, cited_ids: [privacy.item.id], confidence: 1, next_step: "link" })
        if (answer) return answer
      }
      return finish("decline", language === "vi" ? "Mình không thể xóa dữ liệu trong cuộc trò chuyện này." : "I can’t delete stored data from this chat.")
    }
    if (channel && (!hits.length || hits.some(hit => channelSource(input.question, hit)))) {
      const source = hits.find(hit => channelSource(input.question, hit))
      if (source && !context.emailDeclined && !input.history.some(row => row.offerEmail || row.priorContact)) {
        const answer = checkedFallback({ action: "answer", reply: channelReply, cited_ids: [source.item.id], confidence: 1, next_step: "link" })
        if (answer) return answer
      }
      return finish("decline", "我无法确认这个官方账号。")
    }
    // An insistence on availability is not new evidence. Do not turn
    // a linked, explicitly uncertain source into a positive confirmation.
    if (confirmationPressure(input.question) && plan === "none" && !transfer && !followUp &&
        hits.length === 1 && /\b(?:not sure|not confirmed|unconfirmed|chua xac nhan)\b/.test(words(hits[0].item.body).join(" "))) {
      const answer = recoverLimit()
      if (answer) return answer
    }
    if (privacyQuestion) {
      const privacy = hits.find(hit => faqRoute(hit) === "/privacy" && /(?:^|[.!?]\s+)chats may be stored (?:&|and) reviewed\b/i.test(hit.item.body))
      if (privacy) {
        const reply = language === "vi" ? "Mình không thể xác nhận những điều đó. Cuộc trò chuyện có thể được lưu và xem xét. Đừng chia sẻ thông tin nhạy cảm. Xem [chính sách quyền riêng tư](/privacy)."
          : "I can’t confirm those protections. Chats may be stored and reviewed. Please don’t share sensitive information. See the [privacy policy](/privacy)."
        const answer = checkedFallback({ action: "answer", reply, cited_ids: [privacy.item.id], confidence: 1, next_step: "link" })
        if (answer) return answer
      }
      return finish("decline", language === "vi" ? "Mình không thể đảm bảo các biện pháp bảo mật đó. Đừng chia sẻ thông tin nhạy cảm." : "I can’t confirm those protections. Please don’t share sensitive information.")
    }
    if (memory) {
      const reply = memoryReply(memory, language === "vi")
      if (reply) {
        const answer = checkedFallback({ action: "answer", reply, cited_ids: [], confidence: 1, conversational: true })
        if (answer) return answer
      }
      const clarify = language === "vi" ? "Bạn nhắc lại chi tiết đó giúp mình nhé?" : "Could you remind me of that detail?"
      return checkedFallback({ action: "answer", next_step: "clarify", reply: clarify, cited_ids: [], confidence: 1, conversational: true })
        ?? finish("answer", safeClarification(language))
    }
    retried = attempt > 0
    let request
    const measurement: PackMeasurement = { strategy: "baseline" }
    if (expanded) {
      let packed
      try {
        packed = packContext(input, sources, failures, checkOptions, policyMeter)
      } catch {
        return recover("context_meter")
      }
      if (!packed) return recover("context_budget")
      measurement.originalRatio = packed.originalRatio
      measurement.strategy = packed.compacted ? "checkpoint" : packed.originalRatio > 1 ? "overflow"
        : input.checkpoint?.candidate ? "shadow" : "full"
      hits = packed.hits
      checkOptions.history = packed.history
      request = packed.request
    } else request = { messages: buildMessages(input, hits, failures, checkOptions), jsonSchema: REPLY_SCHEMA }
    if (translation && !transfer && !sensitive) {
      const prior = linkedAnswer(checkOptions.history)
      if (!prior || !hits.length || prior.citedIds?.some(id => !hits.some(hit => hit.item.id === id))) return clarifyTranslation()
    }
    const sent = performance.now()
    let result
    try {
      result = await deps.model(request)
    } catch (error) {
      if (error instanceof Error && /does not match the schema/i.test(error.message)) {
        const answer = exactRecovery()
        if (answer) return answer
      }
      if (translation || limitReply || sensitive || casual || transfer || plan !== "none" || repair || context.clarificationOnly || context.emailDeclined || followUp) return recover("error")
      throw error
    }
    const received = performance.now()
    observe(deps.model.context, request, result, { ...measurement, surface: input.surface ?? "live", language, attempt: attempt + 1,
      queryMs: input.queryMs ?? 0, modelMs: received - sent, totalMs: received - started + (input.queryMs ?? 0) })
    const spent = result.usage
    model = result.model
    await limits.recordCost(spent, withinCap.day)
    usage = usage ? {
      promptTokens: usage.promptTokens + spent.promptTokens,
      completionTokens: usage.completionTokens + spent.completionTokens,
      totalTokens: usage.totalTokens + spent.totalTokens,
      costUsd: usage.costUsd === null || spent.costUsd === null ? null : usage.costUsd + spent.costUsd,
    } : spent

    draft = casual ? coerceDraft(result.json) : labelOutcome(coerceDraft(result.json))
    checkRuns += 1
    failures = checkDraft(draft, hits, input.question, hasDestination(draft.reply, hits)
      ? { ...checkOptions, routed: true, allowContact: false } : checkOptions)
    if (plan === "none" && !sensitive && !transfer && !context.clarificationOnly &&
        (failures.length || draft.next_step === "clarify" || draft.action !== "answer" || !draft.cited_ids.length || !dateSpans(draft.reply).length ||
          !language && /[\u4e00-\u9fff]/.test(input.question) && !/\p{Script=Han}/u.test(draft.reply))) {
      const date = repeatDate(input.question, checkOptions.history, hits, language)
      if (date && (attempt > 0 || !translation && !failures.length)) {
        const answer = checkedFallback(date)
        if (answer) return answer
      }
    }
    if (!failures.length && limitReply && !casual && !repair && !followUp && !sensitive && !transfer && plan === "none" &&
        !draft.cited_ids.length && draft.outcome === "cannot_answer" && draft.next_step !== "clarify") {
      const answer = recoverLimit()
      if (answer) return answer
    }
    if (!failures.length) return finish(casual && draft.action === "ask_contact" ? "answer" : draft.action, draft.reply)
  }

  // A rejected draft cannot invalidate a complete exchange. Use a checked
  // acknowledgment when the draft failed the dialogue text checks alone.
  if (repair?.kind === "explain" && draft?.action === "answer" && draft.conversational &&
    !draft.offer_email && !draft.cited_ids.length && failures.every(({ check }) => check === "dialogue_repair" || check === "cited_ids")) {
    const acknowledgment = checkedFallback({
      action: "answer",
      reply: LINKED_REPLY_ACKNOWLEDGMENT[language === "vi" ? "vi" : "en"],
      cited_ids: [],
      confidence: 1,
      conversational: true,
    })
    if (acknowledgment) return acknowledgment
  }

  if (failures.some(f => ["faq_route", "contact_request", "transfer_receipt", "transfer_intent", "faq_source"].includes(f.check))) {
    const answer = exactRecovery()
    if (answer) return answer
  }
  return recover("checks_failed")
}
