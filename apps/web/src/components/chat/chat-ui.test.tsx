import { readFileSync } from "node:fs"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/auth", () => ({ useSession: () => ({ user: null }) }))
vi.mock("@/lib/data/client", () => ({ IS_MOCK: true, getClient: () => null }))
vi.mock("@/lib/rr06", () => ({ RR06_ENABLED: true, RR06_FILES: false }))
vi.mock("@/lib/utils", () => import("../../lib/utils"))
vi.mock("@/components/ui/dialog", () => ({ Dialog: () => null, DialogContent: () => null, DialogTitle: () => null }))
vi.mock("@/components/onboarding/finish-setup", () => ({ FinishSetupCard: () => null }))
vi.mock("../assistant/conversation", () => ({ Conversation: () => null }))
vi.mock("../assistant/profile", () => ({ Welcome: () => null, ProfileDialog: () => null }))
vi.mock("../assistant/attachments6", () => ({
  useFiles: () => ({ list: { outputs: [], inputs: [], versions: [], bindings: [] }, refs: [], uploading: false, clear: () => {}, attach: () => {}, controls: null, tray: null, alerts: null, uploadMany: () => {} }),
}))

import { AssistantContext } from "../assistant/state"
import { AssistantHome } from "../assistant/home"
import { AssistantSidebar } from "../assistant/sidebar"
import { BriefBody, COMPANY_STARTER_IDEAS, PROJECT_STARTER_IDEAS } from "../assistant/brief"
import { Composer } from "../assistant/composer6"
import { COMPANY_MENTION_AGENTS, mergeMentionAgents } from "../shell/agent-team"
import {
  ChatApprovalCard,
  ChatArtifactCard,
  ChatAttachmentTray,
  ChatBackgroundJobBar,
  ChatComposer,
  ChatContextMeter,
  ChatInlineConfirm,
  ChatMarkdown,
  ChatMentionPill,
  ChatMessageActions,
  ChatReactionBadge,
  ChatReactionPicker,
  ChatReplyBanner,
  ChatScrollToBottom,
  ChatSplitPanel,
  ChatSystemJoin,
  computeFloatingPopoverPosition,
  computeMentionMenuPosition,
} from "./index"

const AGENTS = [
  { id: "a1", name: "Scout", role: "Market researcher" },
  { id: "a2", name: "Inky", role: "Copywriter" },
]

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("ChatComposer & Composer bridge", () => {
  it("disables Send when draft is empty and enables Send when text is non-empty", () => {
    const emptyHtml = renderToStaticMarkup(
      <Composer
        name="Milo"
        draft={{ text: "   ", mentions: [] }}
        setDraft={() => {}}
        agents={AGENTS}
        send={() => {}}
        stop={() => {}}
        busy={false}
        inspect={() => {}}
        usage="1 KB / 24 KB"
        ratio={0.1}
        model="opencode-go/deepseek-v4.1-flash"
      />,
    )
    expect(emptyHtml).toMatch(/<button[^>]*aria-label="Send"[^>]*disabled=""/)

    const filledHtml = renderToStaticMarkup(
      <Composer
        name="Milo"
        draft={{ text: "Draft launch plan", mentions: [] }}
        setDraft={() => {}}
        agents={AGENTS}
        send={() => {}}
        stop={() => {}}
        busy={false}
        inspect={() => {}}
        usage="1 KB / 24 KB"
        ratio={0.1}
        model="opencode-go/deepseek-v4.1-flash"
      />,
    )
    expect(filledHtml).toMatch(/<button[^>]*aria-label="Send"/)
    expect(filledHtml).not.toMatch(/<button[^>]*aria-label="Send"[^>]*disabled/)
  })

  it("renders Stop mode with button spinner ring when busy and Save mode in Note mode", () => {
    const busyHtml = renderToStaticMarkup(
      <ChatComposer value="hi" onChange={() => {}} onSubmit={() => {}} onStop={() => {}} busy actionMode="stop" />,
    )
    expect(busyHtml).toContain('aria-label="Stop"')
    expect(busyHtml).toContain('data-mode="stop"')
    expect(busyHtml).toContain('aria-busy="true"')
    expect(busyHtml).toContain("rr-chat-submit-ring")
    expect(busyHtml).toContain("rr-chat-spin")

    const busySaveHtml = renderToStaticMarkup(
      <ChatComposer value="note" onChange={() => {}} onSubmit={() => {}} busy actionMode="save" submitOnEnter={false} />,
    )
    expect(busySaveHtml).toContain('aria-busy="true"')
    expect(busySaveHtml).toContain("rr-chat-spin")

    const noteHtml = renderToStaticMarkup(
      <ChatComposer value="" onChange={() => {}} onSubmit={() => {}} actionMode="save" submitOnEnter={false} />,
    )
    expect(noteHtml).toMatch(/<button[^>]*aria-label="Save note"[^>]*disabled=""/)
    expect(noteHtml).toContain("Save")
  })

  it("renders replyBanner and attachmentsTray ABOVE the textarea", () => {
    const html = renderToStaticMarkup(
      <ChatComposer
        value="Review this"
        onChange={() => {}}
        onSubmit={() => {}}
        replyBanner={<ChatReplyBanner text="Previous launch copy" onClear={() => {}} />}
        attachmentsTray={
          <ChatAttachmentTray
            items={[
              {
                id: "rev-1",
                name: "launch-plan.md",
                version: 2,
                mime: "text/markdown",
                quote: "Hero headline section",
                onRemove: () => {},
              },
              {
                id: "rev-2",
                name: "banner.png",
                version: 1,
                mime: "image/png",
                pin: { x: 0.45, y: 0.6 },
                metadataOnly: true,
                onRemove: () => {},
              },
            ]}
          />
        }
      />,
    )
    const replyIdx = html.indexOf('id="quote"')
    const trayIdx = html.indexOf('id="tray"')
    const textareaIdx = html.indexOf("<textarea")
    expect(replyIdx).toBeGreaterThan(-1)
    expect(trayIdx).toBeGreaterThan(replyIdx)
    expect(textareaIdx).toBeGreaterThan(trayIdx)
    expect(html).toContain("launch-plan.md")
    expect(html).toContain("v2")
    expect(html).toContain("Hero headline section")
    expect(html).toContain("45%, 60%")
    expect(html).toContain("Metadata only")
  })

  it("shows character counter only when nearing the 4,000-character limit", () => {
    const shortHtml = renderToStaticMarkup(
      <ChatComposer value={"a".repeat(100)} onChange={() => {}} onSubmit={() => {}} maxLength={4000} />,
    )
    expect(shortHtml).not.toContain('id="count"')

    const nearLimitHtml = renderToStaticMarkup(
      <ChatComposer value={"a".repeat(3300)} onChange={() => {}} onSubmit={() => {}} maxLength={4000} />,
    )
    expect(nearLimitHtml).toContain('id="count"')
    expect(nearLimitHtml).toContain("3,300/4,000")
  })

  it("highlights mentions inline inside #paint without rendering a duplicate mention chip row", () => {
    const html = renderToStaticMarkup(
      <ChatComposer
        value="Ask @Scout to review"
        mentions={["a1"]}
        agents={AGENTS}
        onChange={() => {}}
        onSubmit={() => {}}
      />,
    )
    expect(html).toContain("<mark>@Scout</mark>")
    expect(html).not.toContain("rr-chat-mention-chips")
  })

  it("computes caret-anchored Portal mention menu placement above @ and flips below caret only when cramped", () => {
    const composer = { left: 350, right: 1090, width: 740 }

    // Home Desk typing `hi @Olli` (1 match) near top (spaceAbove >= 160) -> stays directly ABOVE `@`
    const homeSingle = computeMentionMenuPosition(
      { left: 388, top: 240, bottom: 262 },
      composer,
      { width: 1440, height: 900 },
      1,
    )
    expect(homeSingle.placement).toBe("above")
    expect(homeSingle.bottom).toBe(900 - 240 + 6)
    expect(homeSingle.top).toBeUndefined()
    expect(homeSingle.left).toBe(388)
    expect(homeSingle.width).toBe(320)
    expect(homeSingle.maxHeight).toBe(222)
    expect(900 - (homeSingle.bottom ?? 0) - homeSingle.maxHeight).toBeGreaterThanOrEqual(8)

    // Home Desk typing `@` (8 matches) at 1280x720 (spaceAbove = 228 >= 160) -> still stays ABOVE `@`, clamped with scroll
    const homeEight = computeMentionMenuPosition(
      { left: 360, top: 240, bottom: 262 },
      composer,
      { width: 1280, height: 720 },
      8,
    )
    expect(homeEight.placement).toBe("above")
    expect(homeEight.bottom).toBe(720 - 240 + 6)
    expect(homeEight.maxHeight).toBe(222)
    expect(720 - (homeEight.bottom ?? 0) - homeEight.maxHeight).toBeGreaterThanOrEqual(8)

    // Scrolled right to the very top of viewport (spaceAbove < 160 && spaceBelow > spaceAbove) -> flips directly BELOW `@` caret
    const nearTopCramped = computeMentionMenuPosition(
      { left: 410, top: 96, bottom: 118 },
      composer,
      { width: 1280, height: 720 },
      8,
    )
    expect(nearTopCramped.placement).toBe("below")
    expect(nearTopCramped.top).toBe(118 + 6)
    expect(nearTopCramped.bottom).toBeUndefined()
    expect(nearTopCramped.left).toBe(410)
    expect(nearTopCramped.maxHeight).toBe(280)
    expect((nearTopCramped.top ?? 0) + nearTopCramped.maxHeight).toBeLessThanOrEqual(720 - 8)

    // Caret near right edge of composer -> left is clamped within composer/viewport right bound
    const rightEdge = computeMentionMenuPosition(
      { left: 1020, top: 760, bottom: 782 },
      composer,
      { width: 1440, height: 900 },
      4,
    )
    expect(rightEdge.placement).toBe("above")
    expect(rightEdge.left).toBe(1090 - 320)
    expect(rightEdge.left + rightEdge.width).toBeLessThanOrEqual(1090)

    // Narrow mobile viewport (390x844) -> clamps horizontally inside viewport gutters
    const mobile = computeMentionMenuPosition(
      { left: 120, top: 230, bottom: 252 },
      { left: 16, right: 374, width: 358 },
      { width: 390, height: 844 },
      8,
    )
    expect(mobile.placement).toBe("above")
    expect(mobile.width).toBe(320)
    expect(mobile.left).toBe(374 - 320)
    expect(mobile.left + mobile.width).toBeLessThanOrEqual(390 - 8)
  })
})

describe("Chat primitives & Markdown", () => {
  it("renders hollow donut context meter with percentage and model name", () => {
    const html = renderToStaticMarkup(
      <ChatContextMeter
        ratio={0.78}
        usageLabel="18.7 KB / 24 KB"
        modelLabel="opencode-go/deepseek-v4.1-flash"
        onInspect={() => {}}
      />,
    )
    expect(html).toContain("deepseek-v4.1-flash")
    expect(html).toContain("78% context used")
    expect(html).toContain("rr-chat-meter-hole")
    expect(html).toContain("var(--chat-warning)")
  })

  it("renders ChatMarkdown with code block language header, table wrapper, and safe external links", () => {
    const md = [
      "Check [WorkOptional](https://workoptional.example) and [bad](javascript:alert(1)).",
      "",
      "```typescript",
      "const x = 42",
      "```",
      "",
      "| Channel | Status |",
      "| --- | --- |",
      "| Email | Live |",
    ].join("\n")

    const html = renderToStaticMarkup(<ChatMarkdown text={md} />)
    expect(html).toContain('href="https://workoptional.example/"')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noreferrer noopener"')
    expect(html).not.toContain("javascript:alert")
    expect(html).toContain("rr-chat-codeblock-bar")
    expect(html).toContain("typescript")
    expect(html).toContain("Copy")
    expect(html).toContain("rr-chat-table-wrap")
    expect(html).toContain("<th")
    expect(html).toContain("Channel")
  })

  it("renders mention pill, reaction picker, reaction badge, inline confirm, and scroll button", () => {
    const html = renderToStaticMarkup(
      <div>
        <ChatMentionPill agent={AGENTS[0]} text="@Scout" />
        <ChatReactionPicker current="👍" onSelect={() => {}} />
        <ChatReactionBadge emoji="👍" onToggle={() => {}} />
        <ChatInlineConfirm label="Remove turn?" onConfirm={() => {}} onCancel={() => {}} />
        <ChatScrollToBottom visible hasUnread onClick={() => {}} />
      </div>,
    )
    expect(html).toContain("@Scout")
    expect(html).toContain("Market researcher")
    expect(html).toContain('aria-label="React 👍"')
    expect(html).toContain('aria-label="React 👀"')
    expect(html).toContain("Remove turn?")
    expect(html).toContain("New reply")
  })
})

describe("AssistantSidebar draft sync", () => {
  it("marks a thread with the draft class when an RR06 :6 draft exists in sessionStorage", () => {
    const draftBase = "rr-assistant:u1:org1:p1:t1"
    const store: Record<string, string> = {
      [`${draftBase}:6`]: JSON.stringify({ text: "Half-written launch prompt", mentions: [] }),
    }
    vi.stubGlobal("window", {})
    vi.stubGlobal("sessionStorage", {
      getItem: (k: string) => store[k] ?? null,
    })

    const ctxValue = {
      data: {
        profile: { name: "Milo", avatar: 0, bio: "", revision: 1 },
        threads: [{ id: "t1", title: "Book launch", starred: false, project_id: "p1", label: "WorkOptional A1" }],
        selected: null,
        total: 1,
      },
      org: { id: "org1", slug: "wo", name: "WorkOptional", projects: [], canCreate: false },
      project: "p1",
      home: true,
      name: "Sonny",
      thread: undefined,
      loadedThread: undefined,
      q: "",
      search: () => {},
      limit: 3,
      more: () => {},
      reload: () => {},
      error: "",
      editing: false,
      edit: () => {},
      request: async () => ({}) as never,
      save: async () => {},
      open: () => {},
      getToken: async () => "",
      draftKey: (id?: string, scope = "p1") => `rr-assistant:u1:org1:${scope ?? "org"}:${id ?? "start"}`,
      draftTick: 1,
      mark: () => {},
    }

    const html = renderToStaticMarkup(
      <AssistantContext.Provider value={ctxValue as never}>
        <AssistantSidebar collapsed={false} />
      </AssistantContext.Provider>,
    )

    expect(html).toContain("conversation draft")
    expect(html).toContain("Unsent draft")
  })
})

describe("CSS hygiene and accessibility regressions", () => {
  it("contains zero !important hacks and stops spin animation under prefers-reduced-motion", () => {
    const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "")
    const tokensCss = stripComments(readFileSync("src/components/chat/chat-tokens.css", "utf8"))
    const convCss = stripComments(readFileSync("src/components/assistant/conversation.css", "utf8"))
    expect(tokensCss).not.toContain("!important")
    expect(convCss).not.toContain("!important")
    expect(tokensCss).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*animation:\s*none/)
    expect(tokensCss).toMatch(/@media\s*\(forced-colors:\s*active\)/)
  })
})

describe("Company-level @mentions", () => {
  it("falls back to canonical 8 fixed Company agents and merges project DB agents without duplicates", () => {
    expect(mergeMentionAgents([]).map((a) => a.id)).toEqual(COMPANY_MENTION_AGENTS.map((a) => a.id))
    const merged = mergeMentionAgents([
      { id: "db-scout", name: "Scout", role: "Custom project analyst" },
      { id: "db-custom", name: "Nova", role: "Custom helper" },
    ])
    expect(merged.some((a) => a.id === "db-scout" && a.role === "Custom project analyst")).toBe(true)
    expect(merged.some((a) => a.id === "db-custom" && a.name === "Nova")).toBe(true)
    // Does not duplicate Scout by name, still includes the other 7 fixed agents
    expect(merged.filter((a) => a.name === "Scout")).toHaveLength(1)
    expect(merged).toHaveLength(9)
  })

  it("renders the @mention button immediately on Company Home (project === null)", () => {
    const ctxValue = {
      data: {
        profile: { name: "Ikigai", avatar: 0, bio: "", revision: 1 },
        threads: [],
        selected: null,
        total: 0,
      },
      org: { id: "org1", slug: "workoptional", name: "WorkOptional", projects: [], canCreate: true },
      project: null,
      home: true,
      name: "review",
      thread: undefined,
      loadedThread: undefined,
      q: "",
      search: () => {},
      limit: 3,
      more: () => {},
      reload: () => {},
      error: "",
      editing: false,
      edit: () => {},
      request: async () => [] as never,
      save: async () => {},
      open: () => {},
      getToken: async () => "",
      draftKey: (id?: string, scope: string | null = null) => `rr-assistant:u1:org1:${scope ?? "org"}:${id ?? "start"}`,
      draftTick: 0,
      mark: () => {},
    }

    const html = renderToStaticMarkup(
      <AssistantContext.Provider value={ctxValue as never}>
        <AssistantHome />
      </AssistantContext.Provider>,
    )

    expect(html).toContain('aria-label="Mention an agent"')
    expect(html).toContain("Type @ to mention an agent")
    expect(html).toContain("Enter to send · Shift+Enter for new line")
    expect(html).toContain(", Review")
    expect(html).not.toContain(", Review.")
    expect(html).toContain("What would you like to work on today?")
    expect(html).toContain('class="hello-avatar"')
    expect(html).toContain('title="Edit Ikigai profile &amp; settings"')
    expect(html).not.toContain("Private")
    expect(html).not.toContain('class="bot-chip"')
    expect(html).not.toContain('id="focus"')
    expect(html).not.toContain("brief-focus-segment")
  })
})

describe("Today’s brief (no focus switch, open tasks summary, starter ideas)", () => {
  const org = {
    slug: "workoptional",
    projects: [
      { id: "p1", slug: "book-launch", name: "Book Launch" },
      { id: "p2", slug: "newsletter", name: "Newsletter" },
    ],
  }

  it("renders open tasks summary and deep links when tasks exist", () => {
    const html = renderToStaticMarkup(
      <BriefBody
        org={org as never}
        project={null}
        assistantName="Pin"
        loaded
        tasks={[
          { id: "t1", title: "Approve hero banner", workspace_id: "p1", kind: "approval" },
          { id: "t2", title: "Review launch email copy", workspace_id: "p2", kind: "task" },
          { id: "t-other", title: "Hidden from another org", workspace_id: "p-foreign", kind: "task" },
        ]}
        snapshot={null}
        sourceOpen={false}
        onToggleSource={() => {}}
        onFill={() => {}}
      />,
    )

    expect(html).toContain("You have 2 tasks waiting for you today")
    expect(html).toContain("/workoptional/book-launch?item=t1#inbox")
    expect(html).toContain("/workoptional/newsletter?item=t2#inbox")
    expect(html).not.toContain("Hidden from another org")
    expect(html).toContain("Prioritize today with Pin")
    expect(html).not.toContain("Creator")
    expect(html).not.toContain("Manager")
  })

  it("renders 3 clickable starter ideas when all caught up at Company and Project scopes", () => {
    const companyHtml = renderToStaticMarkup(
      <BriefBody
        org={org as never}
        project={null}
        assistantName="Pin"
        loaded
        tasks={[]}
        snapshot={{ at: "2026-12-17T08:00:00Z", count: 0, source: "Assets", label: "company assets added", href: "/workoptional?library=assets" }}
        sourceOpen={false}
        onToggleSource={() => {}}
        onFill={() => {}}
      />,
    )

    expect(companyHtml).toContain("You’re all caught up for today")
    expect(companyHtml).not.toContain("0 company assets added")
    for (const idea of COMPANY_STARTER_IDEAS) {
      expect(companyHtml).toContain(idea.label.replace(/&/g, "&amp;"))
    }

    const projectHtml = renderToStaticMarkup(
      <BriefBody
        org={org as never}
        project="p1"
        assistantName="Pin"
        loaded
        tasks={[]}
        snapshot={null}
        sourceOpen={false}
        onToggleSource={() => {}}
        onFill={() => {}}
      />,
    )

    expect(projectHtml).toContain("You’re all caught up for today")
    for (const idea of PROJECT_STARTER_IDEAS) {
      expect(projectHtml).toContain(idea.label.replace(/&/g, "&amp;"))
    }
  })
})

describe("Floating popovers, collision-flip, and zero-shift message actions", () => {
  it("flips ChatMentionPill / ChatReactionPicker popovers below when near top of viewport (rect.top < 80)", () => {
    // First message right under conversation header (top = 64 < 80) -> flips below
    const nearHeader = computeFloatingPopoverPosition(
      { left: 120, right: 240, top: 64, bottom: 86, width: 120 },
      { width: 240, height: 64 },
      { width: 1440, height: 900 },
      { gap: 6, gutter: 8, minAbove: 80, align: "start" },
    )
    expect(nearHeader.placement).toBe("below")
    expect(nearHeader.top).toBe(92)
    expect(nearHeader.bottom).toBeUndefined()
    expect(nearHeader.left).toBe(120)

    // Message further down the feed (top = 240 >= 80) -> opens above
    const midFeed = computeFloatingPopoverPosition(
      { left: 120, right: 240, top: 240, bottom: 262, width: 120 },
      { width: 240, height: 64 },
      { width: 1440, height: 900 },
      { gap: 6, gutter: 8, minAbove: 80, align: "start" },
    )
    expect(midFeed.placement).toBe("above")
    expect(midFeed.bottom).toBe(900 - 240 + 6)
    expect(midFeed.top).toBeUndefined()

    // Narrow mobile viewport (390x844) near right edge -> clamps inside [8, 390 - width - 8]
    const mobileClamped = computeFloatingPopoverPosition(
      { left: 300, right: 374, top: 72, bottom: 94, width: 74 },
      { width: 240, height: 64 },
      { width: 390, height: 844 },
      { gap: 6, gutter: 8, minAbove: 80, align: "start" },
    )
    expect(mobileClamped.placement).toBe("below")
    expect(mobileClamped.left).toBe(390 - 240 - 8)
    expect(mobileClamped.left + 240).toBeLessThanOrEqual(390 - 8)
  })

  it("renders floating hover-only ChatMessageActions and absolute-positioned ChatReactionBadge wrapper", () => {
    const hoverOnlyHtml = renderToStaticMarkup(
      <ChatMessageActions>
        <button type="button">Copy</button>
      </ChatMessageActions>,
    )
    expect(hoverOnlyHtml).toContain('class="rr-chat-actions"')
    expect(hoverOnlyHtml).not.toContain('data-visible="true"')

    const pinnedHtml = renderToStaticMarkup(
      <ChatMessageActions alwaysVisible>
        <button type="button">Copy</button>
      </ChatMessageActions>,
    )
    expect(pinnedHtml).toContain('data-visible="true"')

    const badgeHtml = renderToStaticMarkup(<ChatReactionBadge emoji="❤️" onToggle={() => {}} />)
    expect(badgeHtml).toContain('class="rr-chat-reaction-wrap"')
    expect(badgeHtml).toContain("rr-chat-reaction-badge")

    const tokensCss = readFileSync("src/components/chat/chat-tokens.css", "utf8")
    expect(tokensCss).toMatch(/\.rr-chat-actions\s*\{[^}]*position:\s*absolute[^}]*top:\s*calc\(100% \+ 4px\)/)
    expect(tokensCss).toMatch(/\.rr-chat-reaction-wrap\s*\{[^}]*position:\s*absolute[^}]*top:\s*calc\(100% \+ 4px\)/)
    expect(tokensCss).toMatch(/\.rr-chat-mention-tip\s*\{[^}]*position:\s*fixed/)
    expect(tokensCss).toMatch(/\.rr-chat-meter-tip\s*\{[^}]*position:\s*fixed/)
    const convCss = readFileSync("src/components/assistant/conversation.css", "utf8")
    expect(convCss).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*\.rr6-thinking-dots[\s\S]*animation:\s*none/)
  })

  it("renders ChatSplitPanel with a single unified tabs + controls header and no visible Assistant title row", () => {
    const html = renderToStaticMarkup(
      <ChatSplitPanel
        title="Assistant"
        tabs={[
          { id: "files", label: "Files" },
          { id: "activity", label: "Activity" },
          { id: "memory", label: "Memory" },
        ]}
        activeTab="files"
        onTabChange={() => {}}
        onClose={() => {}}
      >
        <div>Panel body</div>
      </ChatSplitPanel>,
    )

    expect(html).toContain('aria-label="Assistant"')
    expect(html).not.toContain("rr-chat-panel-title")
    expect(html).not.toContain(">Assistant<")
    expect(html).toContain('class="rr-chat-panel-header"')
    expect(html).toContain('role="tablist"')
    expect(html).toContain('aria-label="Maximize panel"')
    expect(html).toContain('aria-label="Close panel"')
    // Tabs and window controls live inside the single <header>
    const headerStart = html.indexOf('<header class="rr-chat-panel-header">')
    const headerEnd = html.indexOf("</header>", headerStart)
    const headerHtml = html.slice(headerStart, headerEnd)
    expect(headerHtml).toContain('role="tablist"')
    expect(headerHtml).toContain('aria-label="Close panel"')
  })

  it("renders ChatArtifactCard in idle and opening states", () => {
    const idleHtml = renderToStaticMarkup(
      <ChatArtifactCard
        title="30-Day Launch Plan"
        kind="md"
        version={1}
        sizeLabel="4.2 KB"
        onOpen={() => {}}
      />,
    )
    expect(idleHtml).toContain("30-Day Launch Plan")
    expect(idleHtml).toContain("Markdown · 4.2 KB · v1")
    expect(idleHtml).toContain("Open")

    const openingHtml = renderToStaticMarkup(
      <ChatArtifactCard
        title="Landing Hero"
        kind="html"
        opening
        onOpen={() => {}}
      />,
    )
    expect(openingHtml).toContain("Opening…")
    expect(openingHtml).toContain('aria-busy="true"')
    expect(openingHtml).toContain("rr-chat-spin")

    const thumbHtml = renderToStaticMarkup(
      <ChatArtifactCard
        title="Launch plan · WorkOptional"
        kind="md"
        coverUrl="/demo/workoptional/art-moonbridge.jpg"
        version={2}
        onOpen={() => {}}
      />,
    )
    expect(thumbHtml).toContain("rr-chat-artifact-thumb")
    expect(thumbHtml).toContain('src="/demo/workoptional/art-moonbridge.jpg"')
  })

  it("omits empty thead when markdown glance table has blank header cells", () => {
    const html = renderToStaticMarkup(
      <ChatMarkdown
        text={"### The week at a glance\n\n| | |\n| --- | --- |\n| Day 1–2 | Turn meeting notes into a clear action list. |"}
      />,
    )
    expect(html).toContain("<table")
    expect(html).not.toContain("<thead")
    expect(html).toContain("Day 1–2")
  })

  it("renders ChatApprovalCard pending, stale-locked, and decided states cleanly", () => {
    const pendingHtml = renderToStaticMarkup(
      <ChatApprovalCard
        title="LinkedIn Launch Post"
        revision="v2"
        status="pending"
        meta={[
          { label: "Channel", value: "LinkedIn" },
          { label: "Brand check", value: "Passed", tone: "ok" },
        ]}
        preview={<p>Draft post body</p>}
        onApprove={() => {}}
        onRequestChanges={() => {}}
        onReject={() => {}}
      />,
    )
    expect(pendingHtml).toContain("LinkedIn Launch Post")
    expect(pendingHtml).toContain("Pending approval")
    expect(pendingHtml).toContain("Approve")
    expect(pendingHtml).toContain("Request changes")
    expect(pendingHtml).toContain("Reject")
    expect(pendingHtml).toContain("nothing is published externally")

    const staleHtml = renderToStaticMarkup(
      <ChatApprovalCard
        title="LinkedIn Launch Post"
        revision="v2"
        status="pending"
        staleNotice={{ latestRevision: "v3", onOpenLatest: () => {} }}
        meta={[]}
        preview={<p>Old draft</p>}
        onApprove={() => {}}
      />,
    )
    expect(staleHtml).toContain("Superseded by v3")
    expect(staleHtml).toContain("Open v3")
    expect(staleHtml).toMatch(/<button[^>]*class="rr-chat-approval-btn--primary"[^>]*disabled=""/)

    const approvedHtml = renderToStaticMarkup(
      <ChatApprovalCard
        title="LinkedIn Launch Post"
        revision="v3"
        status="approved"
        meta={[]}
        preview={<p>Final draft</p>}
        decidedSummary="Approved by Sonny at 16:30"
      />,
    )
    expect(approvedHtml).toContain("Approved by Sonny at 16:30")
    expect(approvedHtml).not.toContain("Request changes")
  })

  it("renders ChatSystemJoin mascot stack and ChatBackgroundJobBar running/done/error states", () => {
    const joinHtml = renderToStaticMarkup(
      <ChatSystemJoin
        agents={[
          { id: "chief", name: "Chief of Staff" },
          { id: "inky", name: "Inky" },
          { id: "custom-1", name: "Nova" },
        ]}
      />,
    )
    expect(joinHtml).toContain("+ Chief of Staff, Inky, Nova joined this thread")
    expect(joinHtml).toContain("<svg")
    expect(joinHtml).toContain(">N</span>")

    const runningHtml = renderToStaticMarkup(
      <ChatBackgroundJobBar
        status="running"
        label="Drafting launch sequence"
        progress="Step 2/3"
        onAction={() => {}}
      />,
    )
    expect(runningHtml).toContain("Drafting launch sequence")
    expect(runningHtml).toContain("Step 2/3")
    expect(runningHtml).toContain("Stop")
    expect(runningHtml).toContain("rr-chat-spin")

    const doneHtml = renderToStaticMarkup(
      <ChatBackgroundJobBar
        status="done"
        label="30-day plan ready"
        onAction={() => {}}
        onDismiss={() => {}}
      />,
    )
    expect(doneHtml).toContain("View result")
    expect(doneHtml).toContain('aria-label="Dismiss status"')

    const errorHtml = renderToStaticMarkup(
      <ChatBackgroundJobBar
        status="error"
        label="Background send failed"
        onAction={() => {}}
      />,
    )
    expect(errorHtml).toContain('role="alert"')
    expect(errorHtml).toContain("Retry")
  })
})
