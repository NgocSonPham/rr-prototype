import { describe, expect, it } from "vitest"
import { activeFilterCount, CLEARED_FILTERS, conversationsHash, inboxRedirect, initialFilters, parseConversationsHash } from "./route"

const AGENT = "11111111-1111-4111-8111-111111111111"
const SITE = "22222222-2222-4222-8222-222222222222"
const CHAT = "33333333-3333-4333-8333-333333333333"

describe("conversations hash", () => {
  it("round-trips filters, an assistant and one chat", () => {
    for (const route of [{}, { tab: "unanswered" as const }, { agentId: AGENT }, { agentId: AGENT, tab: "needsHuman" as const }, { chat: { widgetId: SITE, conversationId: CHAT } }]) {
      expect(parseConversationsHash(conversationsHash(route))).toEqual(route)
    }
    expect(conversationsHash({ agentId: AGENT, tab: "closed" })).toBe(`#conversations:agent:${AGENT}:done`)
  })

  it("ignores other views and malformed parts", () => {
    expect(parseConversationsHash("#leads")).toEqual({})
    expect(parseConversationsHash("#conversations:agent:not-a-uuid")).toEqual({})
    expect(parseConversationsHash(`#conversations:chat:${SITE}`)).toEqual({})
    expect(parseConversationsHash("#conversations:whatever")).toEqual({})
  })

  it("rewrites assistant Inbox links to the assistant's conversations", () => {
    expect(inboxRedirect("#website-agents:inbox", AGENT)).toBe(`#conversations:agent:${AGENT}`)
    expect(inboxRedirect("#website-agents:conversations:needs-person", AGENT)).toBe(`#conversations:agent:${AGENT}:needs-person`)
    expect(inboxRedirect("#website-agents:inbox:unanswered", AGENT)).toBe(`#conversations:agent:${AGENT}:unanswered`)
    expect(inboxRedirect(`#website-agents:conversations:${SITE}:${CHAT}`, AGENT)).toBe(`#conversations:chat:${SITE}:${CHAT}`)
    expect(inboxRedirect("#website-agents:inbox", undefined)).toBe("#conversations")
    expect(inboxRedirect("#website-agents:knowledge", AGENT)).toBeNull()
  })
})

describe("conversation filters", () => {
  it("starts on All, or on what the link asks for", () => {
    expect(initialFilters(parseConversationsHash("#conversations"))).toEqual({ tab: "all", site: "", assistant: "" })
    expect(initialFilters(parseConversationsHash(`#conversations:agent:${AGENT}`))).toEqual({ tab: "all", site: "", assistant: AGENT })
    expect(initialFilters(parseConversationsHash(`#conversations:agent:${AGENT}:needs-person`))).toEqual({ tab: "needsHuman", site: "", assistant: AGENT })
    expect(initialFilters(parseConversationsHash("#conversations:spam"))).toEqual({ tab: "spam", site: "", assistant: "" })
    expect(initialFilters({}, "spam").tab).toBe("spam")
  })

  it("round-trips the new filters", () => {
    for (const tab of ["all", "new", "spam"] as const) {
      expect(parseConversationsHash(conversationsHash({ tab }))).toEqual({ tab })
      expect(parseConversationsHash(conversationsHash({ agentId: AGENT, tab }))).toEqual({ agentId: AGENT, tab })
    }
  })

  it("counts the filters that differ from the default for the badge", () => {
    expect(activeFilterCount(CLEARED_FILTERS)).toBe(0)
    expect(activeFilterCount({ tab: "needsHuman", site: "", assistant: "" })).toBe(1)
    expect(activeFilterCount({ tab: "spam", site: SITE, assistant: AGENT })).toBe(3)
  })
})
