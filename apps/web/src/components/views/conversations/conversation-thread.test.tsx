import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import type { WidgetConversation, WidgetMessage } from "../../../lib/data/widget"
import { ConversationThread } from "./conversation-thread"

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u
const COST_RE = /\$\s*\d/

const CONVERSATION: WidgetConversation = {
  id: "conv-1",
  visitorName: "Hannah Lim",
  visitorEmail: "hannah@example.com",
  pagePath: "/keynote-press",
  status: "open",
  lastMessageAt: "2026-12-18T09:30:00Z",
  createdAt: "2026-12-18T09:00:00Z",
  widgetId: "site-1",
}

const MESSAGES: WidgetMessage[] = [
  {
    id: "msg-1",
    conversationId: "conv-1",
    sender: "visitor",
    body: "Can you share the keynote press kit for Book 2?",
    status: "answered",
    sources: [],
    citedIds: [],
    confidence: null,
    note: "",
    createdAt: "2026-12-18T09:30:00Z",
  },
  {
    id: "msg-2",
    conversationId: "conv-1",
    sender: "coco",
    body: "Yes, the press kit is available on the media page.",
    status: "answered",
    sources: [{ id: "src-1", title: "Press Kit" }],
    citedIds: [],
    confidence: 0.9,
    note: "",
    createdAt: "2026-12-18T09:31:00Z",
  },
]

function renderThread(extra: { defaultDetailsOpen?: boolean; detailsExtra?: React.ReactNode } = {}) {
  return renderToStaticMarkup(
    <ConversationThread
      conversation={CONVERSATION}
      messages={MESSAGES}
      loading={false}
      onRetry={() => {}}
      agentName="Coco"
      context="workoptional.ai · Followed by Coco"
      subtitle="workoptional.ai · Score 98"
      canOperate
      onChanged={async () => {}}
      onToggleTakeover={() => {}}
      takeoverActive={false}
      detailsExtra={extra.detailsExtra}
      defaultDetailsOpen={extra.defaultDetailsOpen}
    />,
  )
}

describe("Customer Conversations compact thread header", () => {
  it("renders one compact header bar with visitor, subtitle, status pill, Take over, Auto-reply and Details", () => {
    const html = renderThread()

    expect(html).toContain(">Hannah Lim<")
    expect(html).toContain('data-testid="conversation-thread-subtitle"')
    expect(html).toContain("workoptional.ai · Score 98")
    expect(html).toContain("Auto-reply")
    expect(html).toContain('data-testid="conversation-takeover-btn"')
    expect(html).toContain("Take over")
    expect(html).toContain('data-testid="conversation-details-toggle"')
    expect(html).toContain('aria-expanded="false"')
    expect(html).toContain("Mark done")

    // Messages render immediately in the main scroll region.
    expect(html).toContain('role="region"')
    expect(html).toContain('aria-label="Messages"')
    expect(html).toContain("Can you share the keynote press kit for Book 2?")
    expect(html).toContain("Yes, the press kit is available on the media page.")
    expect(html).toContain('id="inbox-reply"')
    expect(html).toContain("Send")

    expect(EMOJI_RE.test(html)).toBe(false)
    expect(COST_RE.test(html)).toBe(false)
  })

  it("keeps Summary, Contact, and AI triage provenance folded out of the default thread view", () => {
    const html = renderThread({
      detailsExtra: <div data-testid="ai-triage-provenance">Handed off to Cleo · Score 98</div>,
    })

    expect(html).not.toContain('data-testid="conversation-details-drawer"')
    expect(html).not.toContain('aria-label="Summary"')
    expect(html).not.toContain('aria-label="Visitor contact"')
    expect(html).not.toContain('data-testid="ai-triage-provenance"')
    expect(html).not.toContain("Handed off to Cleo")
    expect(html).not.toContain("Public sources cited:")
  })

  it("reveals Summary, Contact, and AI triage provenance inside the Details drawer when expanded", () => {
    const html = renderThread({
      defaultDetailsOpen: true,
      detailsExtra: <div data-testid="ai-triage-provenance">Handed off to Cleo · Score 98</div>,
    })

    expect(html).toContain('data-testid="conversation-details-drawer"')
    expect(html).toContain('aria-expanded="true"')
    expect(html).toContain('aria-label="Summary"')
    expect(html).toContain('aria-label="Visitor contact"')
    expect(html).toContain("hannah@example.com")
    expect(html).toContain('data-testid="ai-triage-provenance"')
    expect(html).toContain("Handed off to Cleo · Score 98")
    expect(html).toContain("workoptional.ai · Followed by Coco")
  })
})
