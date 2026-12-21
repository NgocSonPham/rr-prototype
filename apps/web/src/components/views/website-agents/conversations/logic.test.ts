import { describe, expect, it } from "vitest"
import type { Json } from "@rr/db"
import type { WidgetConversation, WidgetMessage } from "../../../../lib/data/widget"
import { agentRepliesOn, mapConversation } from "../../../../lib/data/widget"
import { matchesWebsiteInboxQuery } from "../../../../lib/data/website-inbox"
import {
  conversationsInTab,
  linkedInboxTab,
  formatAgo,
  inTab,
  fixAnswerHash,
  questionBefore,
  summarizeConversation,
  lastMessageByConversation,
  rowState,
  tabCounts,
  tabOf,
  threadMeta,
  heldUnanswered,
  assistantHtml,
  previewText,
} from "./logic"

const NOW = Date.parse("2026-12-11T12:00:00Z")
const at = (minAgo: number) => new Date(NOW - minAgo * 60_000).toISOString()

function conversation(over: Partial<WidgetConversation> = {}): WidgetConversation {
  return {
    id: "c1",
    visitorName: "Chị Lan",
    visitorEmail: "",
    pagePath: "/bang-gia",
    status: "open",
    lastMessageAt: at(4),
    createdAt: at(20),
    ...over,
  }
}

function message(over: Partial<WidgetMessage> = {}): WidgetMessage {
  return {
    id: "m1",
    conversationId: "c1",
    sender: "visitor",
    body: "Chào em",
    status: "answered",
    sources: [],
    citedIds: [],
    confidence: null,
    note: "",
    createdAt: at(4),
    ...over,
  }
}

describe("Inbox filters", () => {
  it("sorts a chat into one filter by who has to act", () => {
    expect(inTab(conversation(), "answered")).toBe(true)
    expect(inTab(conversation({ unanswered: true }), "answered")).toBe(false)
    expect(inTab(conversation({ unanswered: true }), "unanswered")).toBe(true)
    expect(inTab(conversation({ status: "needs_human" }), "needsHuman")).toBe(true)
    expect(inTab(conversation({ status: "needs_human" }), "answered")).toBe(false)
    // A handoff flags the chat "Needs a person" while auto-reply stays on.
    expect(inTab(conversation({ needsPerson: true }), "needsHuman")).toBe(true)
    expect(inTab(conversation({ needsPerson: true }), "answered")).toBe(false)
    expect(tabOf(conversation({ needsPerson: true }))).toBe("needsHuman")
    expect(inTab(conversation({ visitorEmail: "a@b.co" }), "email")).toBe(true)
    expect(inTab(conversation(), "email")).toBe(false)
  })

  it("moves a done chat out of every filter but Done", () => {
    const done = conversation({ status: "closed", unanswered: true, visitorEmail: "a@b.co" })
    expect(inTab(done, "closed")).toBe(true)
    for (const tab of ["needsHuman", "unanswered", "answered", "email"] as const) expect(inTab(done, tab)).toBe(false)
  })

  it("counts each filter and lists the chosen one newest first", () => {
    const list = [
      conversation({ id: "a", lastMessageAt: at(30) }),
      conversation({ id: "b", unanswered: true }),
      conversation({ id: "c", status: "needs_human", visitorEmail: "c@x.co", lastMessageAt: at(9) }),
      conversation({ id: "d", status: "closed" }),
      conversation({ id: "e", visitorEmail: "e@x.co", lastMessageAt: at(1) }),
    ]
    expect(tabCounts(list)).toEqual({ all: 5, new: 0, needsHuman: 1, unanswered: 1, answered: 2, email: 2, closed: 1, spam: 0 })
    expect(conversationsInTab(list, "email").map((c) => c.id)).toEqual(["e", "c"])
  })
})

describe("Conversation rows", () => {
  it("labels each state with text", () => {
    expect(rowState(conversation({ needsPerson: true }))).toEqual({ label: "Needs a person", tone: "bad" })
    expect(rowState(conversation({ status: "needs_human" }))).toEqual({ label: "Taken over", tone: "info" })
    expect(rowState(conversation({ unanswered: true }))).toEqual({ label: "Couldn't answer", tone: "warn" })
    expect(rowState(conversation())).toEqual({ label: "Answered by assistant", tone: "ok" })
    expect(rowState(conversation({ status: "closed" }))).toEqual({ label: "Done", tone: "plain" })
  })

  it("keeps only the newest message per conversation", () => {
    const last = lastMessageByConversation([
      message({ id: "m1", createdAt: at(10) }),
      message({ id: "m2", createdAt: at(4) }),
      message({ id: "m3", conversationId: "c2", createdAt: at(8) }),
    ])
    expect(last.get("c1")?.id).toBe("m2")
    expect(last.get("c2")?.id).toBe("m3")
  })

  it("searches the visitor, page and last message", () => {
    const c = conversation()
    const m = message({ body: "đổi trả được không em?" })
    expect(matchesWebsiteInboxQuery(c, m.body, "lan")).toBe(true)
    expect(matchesWebsiteInboxQuery(c, m.body, "bang-gia")).toBe(true)
    expect(matchesWebsiteInboxQuery(c, m.body, "đổi trả")).toBe(true)
    expect(matchesWebsiteInboxQuery(c, m.body, "zzz")).toBe(false)
    expect(matchesWebsiteInboxQuery(c, m.body, "  ")).toBe(true)
  })

  it("limits historical page hints in the thread and Inbox search", () => {
    const historical = {
      id: "c1", widget_id: "site", workspace_id: "workspace", visitor_id: "visitor",
      visitor_name: null, visitor_email: null, status: "open", created_at: at(20), last_message_at: at(4), unanswered_at: null, unanswered_count: 0,
      seen_at: null, seen_by: null, spam_at: null, spam_by: null, taken_over_at: null, taken_over_by: null, needs_person_at: null, session_info: null,
      agent_id: null, agent_name: null, page_url: "https://archive.example/old-edition?colour=yellow#chapter",
    }
    const mapped = mapConversation(historical)
    expect(threadMeta(mapped, "Consultant", "v3", NOW)).toBe("/old-edition · Consultant v3 · 4m")
    expect(matchesWebsiteInboxQuery(mapped, "Older chat", "/old-edition")).toBe(true)
    for (const component of ["archive.example", "yellow", "chapter"]) {
      expect(matchesWebsiteInboxQuery(mapped, "Older chat", component)).toBe(false)
    }
  })
})

describe("Conversation time (#194)", () => {
  it("reads minutes under an hour, then hours, then days", () => {
    expect(formatAgo(at(4), NOW)).toBe("4m")
    expect(formatAgo(at(59), NOW)).toBe("59m")
    expect(formatAgo(at(60), NOW)).toBe("1h")
    expect(formatAgo(at(60 * 26), NOW)).toBe("1d")
    expect(formatAgo("not a date", NOW)).toBe("")
  })

  it("builds the thread line: page · agent version · how long ago", () => {
    expect(threadMeta(conversation(), "Consultant", "v3", NOW)).toBe("/bang-gia · Consultant v3 · 4m")
    expect(threadMeta(conversation({ pagePath: "" }), "Consultant", "v3", NOW)).toBe("Page unavailable · Consultant v3 · 4m")
  })
})

describe("Agent replies switch (#194)", () => {
  it("means open when on; off is needs_human so the agent stops for that chat", () => {
    expect(agentRepliesOn("open")).toBe(true)
    expect(agentRepliesOn("needs_human")).toBe(false)
    expect(agentRepliesOn("closed")).toBe(false)
  })

  it("turning one chat off leaves every other chat open", () => {
    const chats = [conversation({ id: "off", status: "needs_human" }), conversation({ id: "on-1" }), conversation({ id: "on-2" })]
    expect(chats.filter((c) => agentRepliesOn(c.status)).map((c) => c.id)).toEqual(["on-1", "on-2"])
  })
})

describe("A new visitor message (#194)", () => {
  it("becomes the row preview and moves that chat to the top of the list", () => {
    const chats = [
      conversation({ id: "older", lastMessageAt: at(30) }),
      conversation({ id: "newer", lastMessageAt: at(2) }),
    ]
    const before = [message({ id: "m1", conversationId: "older", body: "old", createdAt: at(30) }), message({ id: "m2", conversationId: "newer", body: "newer", createdAt: at(2) })]
    expect(conversationsInTab(chats, "answered").map((c) => c.id)).toEqual(["newer", "older"])

    // A visitor message lands on "older": the realtime hook hands us the new row.
    const afterMessages = [...before, message({ id: "m3", conversationId: "older", body: "Còn hàng không em?", createdAt: at(0) })]
    const afterChats = chats.map((c) => (c.id === "older" ? { ...c, lastMessageAt: at(0) } : c))
    expect(conversationsInTab(afterChats, "answered").map((c) => c.id)).toEqual(["older", "newer"])
    expect(lastMessageByConversation(afterMessages).get("older")?.body).toBe("Còn hàng không em?")
  })
})

describe("Deterministic summary", () => {
  it("names the first question, the outcome and the email", () => {
    const m = [message({ body: "Can I buy 50 copies?" }), message({ id: "m2", sender: "coco", body: "Leave your email." })]
    expect(summarizeConversation(conversation({ unanswered: true, visitorEmail: "lan@x.co" }), m))
      .toBe("The visitor asked: “Can I buy 50 copies?” The assistant could not answer fully. They left lan@x.co.")
    expect(summarizeConversation(conversation({ needsPerson: true }), m)).toContain("asked for a person and keeps answering")
    expect(summarizeConversation(conversation({ status: "needs_human" }), m)).toContain("Auto-reply is off")
    expect(summarizeConversation(conversation({ status: "needs_human" }), [...m, message({ id: "m3", sender: "you" })])).toContain("You replied")
    expect(summarizeConversation(conversation({ status: "closed" }), m)).toContain("marked done")
    expect(summarizeConversation(conversation(), [])).toContain("has not written yet")
  })

  it("shortens a long first question", () => {
    const text = summarizeConversation(conversation(), [message({ body: "x".repeat(300) })])
    expect(text.length).toBeLessThan(220)
    expect(text).toContain("…")
  })
})

describe("Fix this answer link", () => {
  it("opens Knowledge with a new item and the encoded question", () => {
    const hash = fixAnswerHash("Do you ship to Hà Nội: 50 books?", "Sorry, I can't say.")
    expect(hash.startsWith("#website-agents:knowledge:new?q=")).toBe(true)
    expect(hash.split(":")).toHaveLength(3)
    const params = new URLSearchParams(hash.split("?")[1])
    expect(params.get("q")).toBe("Do you ship to Hà Nội: 50 books?")
    expect(params.get("a")).toBe("Sorry, I can't say.")
    expect(fixAnswerHash("Q")).toBe("#website-agents:knowledge:new?q=Q")
  })

  it("finds the visitor question before an assistant message", () => {
    const list = [message({ id: "a", body: "first" }), message({ id: "b", sender: "coco" }), message({ id: "c", body: "second" }), message({ id: "d", sender: "coco" })]
    expect(questionBefore(list, "b")).toBe("first")
    expect(questionBefore(list, "d")).toBe("second")
    expect(questionBefore(list, "a")).toBe("")
  })
})

describe("linkedInboxTab", () => {
  it("opens the Couldn't answer filter from Home's link, old and new form", () => {
    expect(linkedInboxTab("#website-agents:conversations:unanswered")).toBe("unanswered")
    expect(linkedInboxTab("#website-agents:inbox:unanswered")).toBe("unanswered")
  })

  it("opens Needs a person from its link", () => {
    expect(linkedInboxTab("#website-agents:conversations:needs-person")).toBe("needsHuman")
    expect(linkedInboxTab("#website-agents:inbox:needs-person")).toBe("needsHuman")
  })

  it("leaves conversation deep links and other hashes alone", () => {
    expect(linkedInboxTab("#website-agents:conversations:widget-id:conversation-id")).toBeNull()
    expect(linkedInboxTab("#website-agents:inbox")).toBeNull()
    expect(linkedInboxTab("#website-agents:knowledge:unanswered")).toBeNull()
    expect(linkedInboxTab("#website-agents:inbox:toString")).toBeNull()
  })
})

describe("All, New and Spam", () => {
  it("All holds every chat but spam; spam shows up only under Spam", () => {
    const list = [
      conversation({ id: "a", unread: true }),
      conversation({ id: "b", status: "closed" }),
      conversation({ id: "s", spam: true, unread: true, status: "needs_human" }),
    ]
    expect(conversationsInTab(list, "all").map((c) => c.id).sort()).toEqual(["a", "b"])
    expect(conversationsInTab(list, "new").map((c) => c.id)).toEqual(["a"])
    expect(conversationsInTab(list, "spam").map((c) => c.id)).toEqual(["s"])
    for (const tab of ["needsHuman", "unanswered", "answered", "email", "closed", "new", "all"] as const) {
      expect(inTab(list[2], tab)).toBe(false)
    }
    expect(tabOf(list[2])).toBe("spam")
    expect(rowState(list[2]).label).toBe("Spam")
  })

  const row = {
    id: "c", widget_id: "w", workspace_id: "ws", visitor_id: "v", visitor_name: null, visitor_email: null, page_url: null,
    status: "open", created_at: at(5), last_message_at: at(1), unanswered_at: null, unanswered_count: 0, agent_id: null, agent_name: null,
    seen_at: null, seen_by: null, spam_at: null, spam_by: null, taken_over_at: null, taken_over_by: null,
    needs_person_at: null as string | null, session_info: null as Json,
  }

  it("reads New from a chat nobody opened since the visitor last wrote", () => {
    expect(mapConversation(row).unread).toBe(true)
    expect(mapConversation({ ...row, seen_at: at(0), seen_by: "u" }).unread).toBeUndefined()
    expect(mapConversation({ ...row, spam_at: at(0) }).spam).toBe(true)
    expect(mapConversation({ ...row, status: "needs_human", taken_over_by: "u1", taken_over_at: at(0) }).takenOverBy).toBe("u1")
  })

  it("reads Needs a person from the handoff flag, never on a done chat", () => {
    expect(mapConversation({ ...row, needs_person_at: at(1) }).needsPerson).toBe(true)
    expect(mapConversation({ ...row, needs_person_at: at(1) }).status).toBe("open")
    expect(mapConversation({ ...row, needs_person_at: at(1), status: "closed" }).needsPerson).toBeUndefined()
    expect(mapConversation(row).needsPerson).toBeUndefined()
  })

  it("reads the session back as plain known fields only", () => {
    const session = mapConversation({ ...row, session_info: { browser: "Chrome", device: "Mobile", country: "VN", city: "Hà Nội", evil: "<b>x</b>", referrer: "javascript:alert(1)" } }).session
    expect(session).toEqual({ browser: "Chrome", device: "Mobile", country: "VN", city: "Hà Nội" })
    expect(mapConversation({ ...row, session_info: ["x"] }).session).toBeUndefined()
    expect(mapConversation(row).session).toBeUndefined()
  })
})

describe("manual takeover", () => {
  it("says who took over instead of a handoff, and tags the chat Taken over", () => {
    const taken = conversation({ status: "needs_human", takenOverBy: "u1" })
    expect(summarizeConversation(taken, [message()], "Sonny")).toContain("Sonny took over.")
    expect(summarizeConversation(taken, [message()], "You")).toContain("You took over.")
    expect(summarizeConversation(taken, [message()])).not.toContain("handed it to you")
    expect(rowState(taken)).toEqual({ label: "Taken over", tone: "info" })
    // The assistant's own handoff still reads as one.
    expect(summarizeConversation(conversation({ needsPerson: true }), [message()])).toContain("The assistant asked for a person")
  })
})

describe("heldUnanswered", () => {
  it("finds the visitor's last message held while auto-reply was off and still unanswered", () => {
    const held = message({ id: "h", status: "held" })
    const note = message({ id: "n", sender: "coco", body: "Thanks, I’ve added this to your request. The team will reply here." })
    expect(heldUnanswered([message({ id: "q" }), held])).toBe(held)
    // The assistant's automatic pause note is not an answer.
    expect(heldUnanswered([held, note])).toBe(held)
    expect(heldUnanswered([held, message({ id: "y", sender: "you", body: "Hi" })])).toBeUndefined()
    expect(heldUnanswered([held, message({ id: "a", sender: "coco", body: "Here is the price." })])).toBeUndefined()
    expect(heldUnanswered([message({ id: "q", status: "answered" })])).toBeUndefined()
    expect(heldUnanswered([])).toBeUndefined()
  })
})

describe("assistantHtml", () => {
  it("renders markdown links as safe links that open in a new tab", () => {
    const html = assistantHtml("See [the book](https://workoptional.ai/book) or https://x.test")
    expect(html).toContain('<a href="https://workoptional.ai/book" target="_blank" rel="noopener noreferrer nofollow">the book</a>')
    expect(html).not.toContain("[the book]")
  })

  it("never renders raw HTML or a script link", () => {
    const html = assistantHtml('<img src=x onerror="alert(1)"> [click](javascript:alert(1)) **bold**')
    expect(html).not.toContain("<img")
    expect(html).toContain("&lt;img")
    expect(html).not.toContain("javascript:")
    expect(html).toContain("<strong>bold</strong>")
  })
})

describe("previewText", () => {
  it("shows a link's label and drops markdown markers in the list", () => {
    expect(previewText("Buy it [here](https://workoptional.ai/book), **today** with `CODE`")).toBe("Buy it here, today with CODE")
  })
})
