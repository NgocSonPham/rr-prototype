import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("../assistant/state", () => ({ useAssistant: () => null }))

import {
  clearPinScreenContext,
  consumePendingPinHandoff,
  getScreenContextChipLabel,
  publishPinScreenContext,
  setPendingPinHandoff,
} from "../../lib/pin-widget"
import { ChatComposer } from "../chat/ChatComposer"
import {
  PinFloatingWidget,
  sendPinWidgetTurn,
  type PinWidgetTurnPayload,
} from "./pin-floating-widget"
import { ComposerVoiceBar, ComposerVoiceButton, VoiceLangToggle, VoiceWaveform } from "./voice-waveform"

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u

afterEach(() => {
  clearPinScreenContext()
  consumePendingPinHandoff()
})

describe("PinFloatingWidget & Voice UI", () => {
  it("keeps voice controls inside the dock without an orb", () => {
    const html=renderToStaticMarkup(<PinFloatingWidget orgSlug="workoptional" onOpenInChat={()=>{}}/>)
    expect(html).not.toContain("pin-floating-orb")
    expect(html).toContain("composer-voice-btn")
    expect(html).toContain("Collapse Ikigai")
  })

  it("renders docked chat panel with live screen context chip and zero emojis", () => {
    publishPinScreenContext({
      section: "Approvals & Tasks",
      tab: "GO Approvals",
      entityId: "t-1",
      entityTitle: "Publish Facebook Launch Post",
      summary: "Waiting for GO approval before publishing.",
    })
    const expectedChip = getScreenContextChipLabel({
      section: "Approvals & Tasks",
      tab: "GO Approvals",
      entityId: "t-1",
      entityTitle: "Publish Facebook Launch Post",
      updatedAt: "2026-12-17T12:00:00Z",
    })

    expect(expectedChip).toContain("Viewing Approvals & Tasks")
    const html = renderToStaticMarkup(
      <PinFloatingWidget orgSlug="workoptional" onOpenInChat={() => {}} />,
    )
    expect(html).toContain('data-testid="pin-floating-panel"')
    expect(html).toContain('data-testid="pin-context-chip"')
    expect(html).toContain('data-testid="pin-panel-open-chat"')
    expect(html).toContain('data-testid="pin-widget-input"')
    expect(html).toContain('data-testid="composer-voice-btn"')
    expect(EMOJI_RE.test(html)).toBe(false)
  })

  it("offers campaign actions with Ikigai branding", () => {
    const html = renderToStaticMarkup(<PinFloatingWidget orgSlug="workoptional" onOpenInChat={() => {}} screen={{ section: "Campaigns" }} />)
    expect(html).toContain("Viewing Campaigns")
    expect(html).toContain("Create a new campaign")
    expect(html).toContain("Message Ikigai")
    expect(html).not.toMatch(/No screen context|\b(?:Pin|Milo)\b/)
  })

  it("renders compact Artifact Card handoff inside floating chat panel (never inline artifact editor)", () => {
    const html = renderToStaticMarkup(
      <PinFloatingWidget
        orgSlug="workoptional"
        onOpenInChat={() => {}}

        initialMessages={[
          {
            id: "u1",
            role: "user",
            text: "Write a 2-week launch plan",
          },
          {
            id: "a1",
            role: "pin",
            text: "I drafted the 2-week launch plan.",
            artifact: {
              id: "art-1",
              title: "WorkOptional 2-Week Launch Plan",
            },
          },
        ]}
      />,
    )
    expect(html).toContain('data-testid="pin-artifact-handoff-card"')
    expect(html).toContain("WorkOptional 2-Week Launch Plan")
    expect(html).toContain("Open in full chat")
    expect(EMOJI_RE.test(html)).toBe(false)
  })

  it("sets and consumes PinHandoffRequest for Open in chat / Artifact handoff", () => {
    setPendingPinHandoff({
      threadId: "thread-99",
      artifactId: "art-launch",
      draftPrompt: "Continue reviewing this launch plan",
    })
    const consumed = consumePendingPinHandoff()
    expect(consumed?.threadId).toBe("thread-99")
    expect(consumed?.artifactId).toBe("art-launch")
    expect(consumed?.draftPrompt).toBe("Continue reviewing this launch plan")
    expect(consumePendingPinHandoff()).toBeNull()
  })

  it("renders Mic button in main ChatComposer and VoiceWaveform / ComposerVoiceBar cleanly", () => {
    const composerHtml = renderToStaticMarkup(
      <ChatComposer
        value=""
        onChange={() => {}}
        onSubmit={() => {}}
        placeholder="Ask Ikigai anything..."
      />,
    )
    expect(composerHtml).toContain('data-testid="composer-voice-btn"')
    expect(composerHtml).toContain('aria-label="Ask by voice (EN)"')

    const barHtml = renderToStaticMarkup(
      <ComposerVoiceBar
        listening
        lang="en-US"
        interimText="Review launch post"
        notice={null}
        onLangChange={() => {}}
        onDone={() => {}}
        onCancel={() => {}}
        onDismissNotice={() => {}}
      />,
    )
    expect(barHtml).toContain('data-testid="composer-voice-bar"')
    expect(barHtml).toContain("Listening (EN)")
    expect(barHtml).toContain("Review launch post")
    expect(barHtml).toContain(">EN<")

    const controlsHtml = renderToStaticMarkup(
      <div>
        <VoiceWaveform active />
        <VoiceLangToggle lang="vi-VN" onChange={() => {}} />
        <ComposerVoiceButton listening onClick={() => {}} />
      </div>,
    )
    expect(controlsHtml).toContain('data-testid="voice-waveform"')
    expect(controlsHtml).toContain(">VI<")
    expect(controlsHtml).toContain('aria-pressed="true"')
  })

  it("sends thread === id on first rr06 conversation send, and reuses thread with a new turn id on second send", async () => {
    const calls: PinWidgetTurnPayload[] = []
    const reload = vi.fn()
    let seq = 0
    const generateId = () => `uuid-turn-${++seq}`

    const request = vi.fn(async (payload: PinWidgetTurnPayload) => {
      calls.push(payload)
      if (payload.kind === "page") {
        return {
          turns: [
            {
              id: payload.thread === "uuid-turn-1" && calls.length > 2 ? "uuid-turn-2" : "uuid-turn-1",
              answer: calls.length > 2 ? "Second reply from Ikigai" : "First reply from Ikigai",
            },
          ],
        }
      }
      return {}
    })

    // First send: thread MUST equal id so rr06 creates a brand-new thread instead of returning 403
    const first = await sendPinWidgetTurn({
      request: request as <T = unknown>(payload: PinWidgetTurnPayload) => Promise<T>,
      reload,
      threadCreated: false,
      existingThreadId: "",
      prompt: "Hello Ikigai",
      generateId,
    })

    expect(calls[0]).toMatchObject({
      op: "conversation",
      kind: "send",
      thread: "uuid-turn-1",
      id: "uuid-turn-1",
      prompt: "Hello Ikigai",
      mode: "chat",
    })
    expect(calls[0]!.thread).toBe(calls[0]!.id)
    expect(calls[1]).toMatchObject({ op: "conversation", kind: "page", thread: "uuid-turn-1" })
    expect(first.threadId).toBe("uuid-turn-1")
    expect(first.turnId).toBe("uuid-turn-1")
    expect(first.replyText).toBe("First reply from Ikigai")
    expect(reload).toHaveBeenCalledTimes(1)

    // Second send on the same thread: thread === firstThreadId && id !== firstThreadId
    const second = await sendPinWidgetTurn({
      request: request as <T = unknown>(payload: PinWidgetTurnPayload) => Promise<T>,
      reload,
      threadCreated: true,
      existingThreadId: first.threadId,
      prompt: "Follow up question",
      generateId,
    })

    expect(calls[2]).toMatchObject({
      op: "conversation",
      kind: "send",
      thread: "uuid-turn-1",
      id: "uuid-turn-2",
      prompt: "Follow up question",
      mode: "chat",
    })
    expect(calls[2]!.thread).toBe(first.threadId)
    expect(calls[2]!.id).not.toBe(first.threadId)
    expect(second.threadId).toBe("uuid-turn-1")
    expect(second.turnId).toBe("uuid-turn-2")
    expect(second.replyText).toBe("Second reply from Ikigai")
    expect(reload).toHaveBeenCalledTimes(2)
  })

  it("renders assistant replies as formatted Markdown (bold, italic, bullets) instead of raw asterisks", () => {
    const html = renderToStaticMarkup(
      <PinFloatingWidget
        orgSlug="workoptional"
        onOpenInChat={() => {}}

        initialMessages={[
          { id: "u1", role: "user", text: "Can you tell me about my campaign?" },
          {
            id: "a1",
            role: "pin",
            text: "Here is the snapshot for **The Ten Commandments for the AI Age**:\n\n**Positioning**\n- Book: *Ten Myths to Drop*\n- Ebook release: **23 February 2027**.",
          },
        ]}
      />,
    )
    expect(html).toContain('data-testid="pin-widget-reply"')
    expect(html).toContain("<strong>The Ten Commandments for the AI Age</strong>")
    expect(html).toContain("<em>Ten Myths to Drop</em>")
    expect(html).toContain("<ul>")
    expect(html).toContain("<li>")
    expect(html).not.toContain("**Positioning**")
  })
})
