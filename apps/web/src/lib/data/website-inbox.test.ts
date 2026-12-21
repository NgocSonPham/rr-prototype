import { describe, expect, it } from "vitest"
import type { Row } from "@rr/db"
import { mapConversation } from "./widget"

const row = (over: Partial<Row<"widget_conversations">>): Row<"widget_conversations"> => ({
  id: "c", widget_id: "w", workspace_id: "ws", visitor_id: "v", visitor_name: null, visitor_email: null, page_url: null,
  status: "open", created_at: "2026-12-13T00:00:00Z", last_message_at: "2026-12-13T00:00:00Z",
  unanswered_at: null, unanswered_count: 0, agent_id: null, agent_name: null,
  seen_at: null, seen_by: null, spam_at: null, spam_by: null, taken_over_at: null, taken_over_by: null,
  needs_person_at: null, session_info: null, ...over,
})

describe("unanswered conversations", () => {
  it("marks a thread with a question the agent could not answer, and keeps the record when it is marked done", () => {
    expect(mapConversation(row({})).unanswered).toBeUndefined()
    expect(mapConversation(row({ unanswered_at: "2026-12-13T01:00:00Z", unanswered_count: 2 })).unanswered).toBe(true)
    expect(mapConversation(row({ unanswered_at: "2026-12-13T01:00:00Z", status: "needs_human" })).unanswered).toBe(true)
    // Done clears unanswered_at but keeps the count: reopened, the chat is still not "answered".
    expect(mapConversation(row({ unanswered_count: 1, status: "closed" })).unanswered).toBe(true)
    expect(mapConversation(row({ unanswered_count: 1, status: "open" })).unanswered).toBe(true)
  })
})
