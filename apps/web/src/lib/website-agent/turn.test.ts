import { beforeEach, describe, expect, it, vi } from "vitest"
import { checkDailyCost, checkLimits } from "../widget-security/limits"
import {
  PERMISSION_NOTE, activeThread, releaseMessage, claimMessage, hasWidgetContact, loadAgentContext, loadHistory, loadThreadTail, saveReply, savePausedAcknowledgement,
  type Client, type SiteWidget,
} from "./store"
import { acknowledgeHeldMessage, answerVisitorMessage, pausedAcknowledgement, recoverTurn } from "./turn"
import { CONTACT_OFFER_NOTE } from "./http"
import { isPausedAcknowledgement } from "./paused-ack"
import { safeUnavailable } from "./checks"
import { permissionQuestion, contactFollowUp, safeContactFollowUp } from "./contact-follow-up"

vi.mock("./store")
vi.mock("../widget-security/limits")

const widget: SiteWidget = {
  id: "widget", agent_id: "agent", workspace_id: "workspace", enabled: true, daily_cost_cap_usd: 5,
  reactions_enabled: false, allowed_origins: [], allowed_patterns: [], name: "iki", greeting: "", accent: "",
}
const client = {} as Client
const visitor = { ip: null, visitorId: "visitor", secret: "fixture" }
const model = vi.fn()
const answer = () => answerVisitorMessage(client, widget, "thread", "message", model, visitor)

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(claimMessage).mockResolvedValue({ id: "message", sender: "visitor", body: "có", created_at: "", status: "working" })
  vi.mocked(hasWidgetContact).mockResolvedValue(false)
  vi.mocked(loadHistory).mockResolvedValue([
    { id: "previous", sender: "visitor", body: "Tôi muốn đặt mua sách số lượng lớn." },
    { sender: "coco", permission: true, body: permissionQuestion.vi, replyTo: "previous" },
  ])
  vi.mocked(loadAgentContext).mockResolvedValue({ persona: "", skills: [], items: [], versionNumber: 2 })
  vi.mocked(checkLimits).mockResolvedValue("allowed")
  vi.mocked(checkDailyCost).mockResolvedValue({ allowed: true, day: "fixture" })
  vi.mocked(saveReply).mockResolvedValue({ id: "reply", sender: "coco", body: "", sources: [], created_at: "" })
})

describe("signed contact recovery", () => {
  const offer = () => safeContactFollowUp(contactFollowUp("có", [
    { id: "previous", sender: "visitor", body: "Tôi muốn đặt mua sách số lượng lớn." },
    { sender: "coco", permission: true, body: permissionQuestion.vi, replyTo: "previous" },
  ], false)!)

  it.each([
    ["rate lookup error", () => vi.mocked(checkLimits).mockRejectedValue(new Error("fixture")), "error"],
    ["cost lookup error", () => vi.mocked(checkDailyCost).mockRejectedValue(new Error("fixture")), "error"],
    ["revision lookup error", () => vi.mocked(loadAgentContext).mockRejectedValue(new Error("fixture")), "error"],
    ["absent active revision", () => vi.mocked(loadAgentContext).mockResolvedValue(null), "no_live_version"],
  ] as const)("keeps the linked form and flags the thread after a %s", async (_label, fail, blocked) => {
    fail()
    const outcome = await answer()
    expect(outcome?.result).toMatchObject({ action: "ask_contact", text: offer(), offerEmail: true, unanswered: true, log: { blocked } })
    expect(model).not.toHaveBeenCalled()
    expect(saveReply).toHaveBeenCalledOnce()
  })

  it("keeps the linked form when a retry guard fails after a rejected draft", async () => {
    vi.mocked(checkDailyCost).mockResolvedValueOnce({ allowed: true, day: "fixture" }).mockRejectedValueOnce(new Error("fixture"))
    model.mockResolvedValue({ json: {}, model: "controlled", usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2, costUsd: 0 } })
    const outcome = await answer()
    expect(outcome?.result).toMatchObject({ action: "ask_contact", text: offer(), offerEmail: true, unanswered: true, log: { blocked: "error" } })
    expect(model).toHaveBeenCalledOnce()
  })

  it("keeps the trusted continuation when the model fails after both guards pass", async () => {
    model.mockRejectedValue(new Error("fixture"))
    const outcome = await answer()
    expect(outcome?.result).toMatchObject({ action: "ask_contact", offerEmail: true, unanswered: true, log: { blocked: "error" } })
    expect(outcome?.result?.text).toContain("số lượng lớn")
  })

  it("flags an unlinked turn for the owner without the form when the model fails, without pausing the bot", async () => {
    vi.mocked(loadHistory).mockResolvedValue([
      { sender: "visitor", id: "short", body: "có" },
      { sender: "coco", body: "Đội hỗ trợ có thể giúp bạn.", replyTo: "short", offerEmail: true },
    ])
    model.mockRejectedValue(new Error("fixture"))
    const outcome = await answer()
    expect(outcome?.result).toMatchObject({ action: "ask_contact", unanswered: true })
    expect(outcome?.result?.offerEmail).toBeUndefined()
    expect(outcome?.result?.needsPerson).toBeUndefined()
  })

  it("flags the thread without a form when the contact state is unknown", async () => {
    vi.mocked(hasWidgetContact).mockResolvedValue(null)
    vi.mocked(claimMessage).mockResolvedValue({ id: "message", sender: "visitor", body: "Tôi cần hỏi về hóa đơn công ty", created_at: "", status: "working" })
    model.mockRejectedValue(new Error("fixture"))
    const outcome = await answer()
    expect(outcome?.result).toMatchObject({ action: "ask_contact", text: safeUnavailable("vi"), unanswered: true })
    expect(outcome?.result?.offerEmail).toBeUndefined()
    expect(outcome?.result?.needsPerson).toBeUndefined()
  })

  it("offers neither contact nor a transfer when an ordinary detail cannot be loaded", () => {
    const result = recoverTurn({ question: "How much is Book 2?", history: [], contactOnFile: false, versionNumber: 0, reason: "error" })
    expect(result).toMatchObject({ text: safeUnavailable("en"), unanswered: true, log: { blocked: "error" } })
    expect(result.offerEmail).toBeUndefined()
    expect(result.needsPerson).toBeFalsy()
  })

  it.each(["Can a lawyer give me legal advice?", "Is my purchase tax deductible?"])("declines %s when the revision is unavailable", async body => {
    vi.mocked(claimMessage).mockResolvedValue({ id: "message", sender: "visitor", body, created_at: "", status: "working" })
    vi.mocked(loadAgentContext).mockResolvedValue(null)
    const result = (await answer())?.result
    expect(result).toMatchObject({ action: "decline", text: "I can't provide legal or tax advice.", log: { action: "decline" } })
    expect(result?.needsPerson || result?.offerEmail || result?.log.needsPerson).toBeFalsy()
  })

  it("is the same fallback the practice chat gets (recoverTurn)", async () => {
    model.mockRejectedValue(new Error("fixture"))
    const outcome = await answer()
    const history = await vi.mocked(loadHistory).mock.results[0]!.value
    expect(outcome?.result).toEqual(recoverTurn({ question: "có", history, contactOnFile: false, versionNumber: 2, reason: "error" }))
  })

  it("still pauses the bot for a protected topic or a request for a person when the model fails", async () => {
    for (const body of ["Tôi muốn hoàn tiền", "Please connect me to a person"]) {
      vi.mocked(claimMessage).mockResolvedValue({ id: "message", sender: "visitor", body, created_at: "", status: "working" })
      model.mockRejectedValue(new Error("fixture"))
      const outcome = await answer()
      expect(outcome?.result).toMatchObject({ action: "handoff", needsPerson: true, log: { blocked: "error" } })
      expect(outcome?.result?.unanswered).toBeUndefined()
    }
  })
})

describe("pause acknowledgement", () => {
  const bot = [
    // A handoff reply holds the message it answers.
    { id: "q1", sender: "visitor", body: "Can a person help me with an invoice?", status: "held", reply_to_visitor_id: null, handed_off: false },
    { id: "r1", sender: "coco", body: "I’ve passed this to the team.", status: "answered", reply_to_visitor_id: "q1", handed_off: true },
  ]
  const held = (id: string, body = "Any update?") => ({ id, sender: "visitor", body, status: "held", reply_to_visitor_id: null, handed_off: false })
  const ack = (id: string, to: string) => ({ id, sender: "coco", body: "Thanks", status: "answered", reply_to_visitor_id: to, handed_off: false })

  it("acknowledges the first message of a pause without unsolicited email", () => {
    expect(pausedAcknowledgement("Any update?", bot, false)).toEqual({
      text: "Thanks, I’ve added this to your request. The team will reply here.",
      offerEmail: false,
    })
  })

  it("never reopens a stale handoff offer without fresh permission", () => {
    const prior = [...bot, { ...bot[1], note: CONTACT_OFFER_NOTE }]
    expect(pausedAcknowledgement("Any update?", prior, false)?.offerEmail).toBe(false)
    const question = "Could I have a custom quote?"
    expect(pausedAcknowledgement(question, prior, false)).toEqual({ text: permissionQuestion.en, offerEmail: false })
    const pending = [...prior, held("q", question), { ...ack("a", "q"), note: PERMISSION_NOTE, body: permissionQuestion.en }]
    expect(pausedAcknowledgement("Yes", pending, false)?.offerEmail).toBe(true)
    expect(pausedAcknowledgement("No", pending, false)?.offerEmail).toBe(false)
    expect(pausedAcknowledgement("Yes", [...pending, held("q2", "Other topic")], false)).toBeNull()
  })

  it("says the team replies here or by email when the contact is on file", () => {
    expect(pausedAcknowledgement("Any update?", bot, true)).toEqual({
      text: "Thanks, I’ve added this to your request. The team will reply here or by email.", offerEmail: false,
    })
  })

  it("does not push for an email when it is unknown or the visitor declined", () => {
    expect(pausedAcknowledgement("Any update?", bot, null)?.offerEmail).toBe(false)
    expect(pausedAcknowledgement("No email please, just answer here", bot, false)).toMatchObject({
      text: "Thanks, I’ve added this to your request. The team will reply here.", offerEmail: false,
    })
  })

  it("answers in the visitor's language", () => {
    expect(pausedAcknowledgement("Có ai trả lời mình không?", bot, false)?.text).toBe(
      "Cảm ơn bạn, mình đã thêm tin nhắn này vào yêu cầu của bạn. Đội hỗ trợ sẽ trả lời tại đây.",
    )
  })

  it("sends at most one note per pause", () => {
    expect(pausedAcknowledgement("Hello?", [...bot, held("h1"), ack("a1", "h1")], false)).toBeNull()
    expect(pausedAcknowledgement("Hello?", [...bot, held("h1"), ack("a1", "h1"), held("h2")], false)).toBeNull()
  })

  it("stays quiet once a person has replied in this pause", () => {
    expect(pausedAcknowledgement("Thanks!", [...bot, { id: "p1", sender: "you", body: "Hi, I’m on it.", status: "answered", reply_to_visitor_id: null, handed_off: false }], false)).toBeNull()
  })

  it("starts a new pause after the bot answered again", () => {
    const resumed = [...bot, held("h1"), ack("a1", "h1"),
      { id: "q2", sender: "visitor", body: "Another question", status: "answered", reply_to_visitor_id: null, handed_off: false },
      { id: "r2", sender: "coco", body: "Passing this on.", status: "answered", reply_to_visitor_id: "q2", handed_off: false }]
    expect(pausedAcknowledgement("Hello?", resumed, true)).not.toBeNull()
  })

  it("acknowledges after a person paused the chat on an answered thread", () => {
    const answered = [
      { id: "q1", sender: "visitor", body: "How much is it?", status: "answered", reply_to_visitor_id: null, handed_off: false },
      { id: "r1", sender: "coco", body: "$19.", status: "answered", reply_to_visitor_id: "q1", handed_off: false },
    ]
    expect(pausedAcknowledgement("Hello?", answered, true)).not.toBeNull()
  })

  it("stores the note for the held message with the form note when it offers the email form", async () => {
    vi.mocked(loadThreadTail).mockResolvedValue([...bot, held("h1")])
    vi.mocked(savePausedAcknowledgement).mockResolvedValue(true)
    await expect(acknowledgeHeldMessage(client, widget, "thread", { id: "h1", body: "Please email me" }, "visitor")).resolves.toBe(true)
    expect(savePausedAcknowledgement).toHaveBeenCalledWith(client, "workspace", "thread", "h1", expect.stringContaining("Leave your email"), CONTACT_OFFER_NOTE)
  })

  it("stores nothing for a second message in the same pause, and never throws", async () => {
    vi.mocked(loadThreadTail).mockResolvedValue([...bot, held("h1"), ack("a1", "h1"), held("h2")])
    await expect(acknowledgeHeldMessage(client, widget, "thread", { id: "h2", body: "Hello?" }, "visitor")).resolves.toBe(false)
    expect(savePausedAcknowledgement).not.toHaveBeenCalled()
    vi.mocked(loadThreadTail).mockRejectedValue(new Error("fixture"))
    await expect(acknowledgeHeldMessage(client, widget, "thread", { id: "h2", body: "Hello?" }, "visitor")).resolves.toBe(false)
  })
})

describe("isPausedAcknowledgement", () => {
  it("recognises the pause note in both languages, so the Inbox labels it instead of offering a fix", () => {
    const rows = [{ id: "q", sender: "visitor", body: "Hi", status: "held", reply_to_visitor_id: null, handed_off: false }]
    expect(isPausedAcknowledgement(pausedAcknowledgement("Any update?", rows, true)!.text)).toBe(true)
    expect(isPausedAcknowledgement(pausedAcknowledgement("Có ai không?", rows, false)!.text)).toBe(true)
    expect(isPausedAcknowledgement("I’ve passed your question to the team.")).toBe(false)
  })
})

describe("expanded live thread validation", () => {
  const run = () => answerVisitorMessage(client, widget, "thread", "message", Object.assign(async () => {
    throw new Error("fixture")
  }, { context: { mode: "live" as const, routes: [{ budget: 50000, route: "fixture", count: (s: string) => s.length, wire: JSON.stringify }] } }), visitor)
  const current = { versionId: "v", revision: "1", persona: "", skills: [], items: [], versionNumber: 1 }
  it("does not load history for a rebound or taken-over thread", async () => {
    vi.mocked(activeThread).mockResolvedValue(false)
    expect(await run()).toBeNull()
    expect(loadHistory).not.toHaveBeenCalled()
    expect(saveReply).not.toHaveBeenCalled()
  })
  it.each(["receipt", "revision", "source", "takeover"])("discards in-flight results after a changed %s", async change => {
    vi.mocked(activeThread).mockResolvedValueOnce(true).mockResolvedValue(change !== "takeover")
    vi.mocked(hasWidgetContact).mockResolvedValueOnce(false).mockResolvedValue(change === "receipt")
    vi.mocked(loadAgentContext).mockResolvedValueOnce(current).mockResolvedValue({
      ...current, revision: change === "revision" ? "2" : "1",
      items: change === "source" ? [{ id: "1", kind: "faq", title: "edited", body: "edited", asks: [] }] : [],
    })
    expect(await run()).toBeNull()
    expect(saveReply).not.toHaveBeenCalled()
    expect(releaseMessage).toHaveBeenCalledWith(client, "workspace", "thread", "message", change === "takeover" ? "held" : "pending")
  })
})
