import { afterEach, describe, expect, it, vi } from "vitest"
import {
  DRAG_THRESHOLD_PX,
  EDGE_MARGIN,
  ORB_SIZE,
  analyzeReplyForVoice,
  clampFloatingPosition,
  clearPinScreenContext,
  consumePendingPinHandoff,
  createBrowserVoiceAdapter,
  formatScreenContextForPrompt,
  getDefaultFloatingPosition,
  getHoverFanDirection,
  getPinScreenContext,
  getPopoverPosition,
  getScreenContextChipLabel,
  getServerPinScreenContext,
  isDragGesture,
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  loadFloatingPosition,
  mergeSpeechSegments,
  publishPinScreenContext,
  sanitizeScreenContextText,
  sanitizeSpeechTranscript,
  saveFloatingPosition,
  setPendingPinHandoff,
  subscribePinHandoff,
  subscribePinScreenContext,
  type VoiceLanguage,
} from "."

afterEach(() => {
  clearPinScreenContext()
  consumePendingPinHandoff()
  vi.unstubAllGlobals()
})

describe("screen context store, sanitizer and handoff", () => {
  it("publishes, subscribes and clears screen context safely", () => {
    expect(getPinScreenContext()).toBeNull()
    expect(getServerPinScreenContext()).toBeNull()

    const listener = vi.fn()
    const unsubscribe = subscribePinScreenContext(listener)
    const published = publishPinScreenContext({
      section: "Approvals & Tasks",
      route: "/workoptional?tasks=mine",
      tab: "Brain Digest",
      entityId: "APR-2044",
      entityTitle: "Daily Learning Digest — 2 Flagged Lessons",
      summary: "Two lessons are flagged for review.",
      highlights: ["Lesson 1 needs a source", "Lesson 2 is ready"],
    })
    expect(listener).toHaveBeenCalledTimes(1)
    expect(published.section).toBe("Approvals & Tasks")
    expect(published.updatedAt).toBeTruthy()
    expect(getPinScreenContext()).toEqual(published)

    // Clearing for a different section is a no-op.
    clearPinScreenContext("Runs & Traces")
    expect(getPinScreenContext()).not.toBeNull()
    expect(listener).toHaveBeenCalledTimes(1)

    clearPinScreenContext("Approvals & Tasks")
    expect(getPinScreenContext()).toBeNull()
    expect(listener).toHaveBeenCalledTimes(2)

    publishPinScreenContext({ section: "Runs & Traces" })
    clearPinScreenContext()
    expect(getPinScreenContext()).toBeNull()

    unsubscribe()
    publishPinScreenContext({ section: "Company Brain" })
    expect(listener).toHaveBeenCalledTimes(4)
  })

  it("redacts secret-like patterns and trims to <= 1200 chars", () => {
    const raw = [
      "Key sk-proj-abcdefghijklmnop1234567890 here",
      "Auth: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload.sig",
      "GitHub ghp_abcdefghijklmnopqrstuvwxyz123456",
      "Slack xoxb-1234567890-abcdefghij",
      "api_key=supersecretvalue",
      "token=another-secret-value",
    ].join("\n")
    const clean = sanitizeScreenContextText(raw)
    expect(clean).toContain("[redacted]")
    for (const secret of [
      "sk-proj-abcdefghijklmnop1234567890",
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9",
      "ghp_abcdefghijklmnopqrstuvwxyz123456",
      "xoxb-1234567890-abcdefghij",
      "supersecretvalue",
      "another-secret-value",
    ]) {
      expect(clean).not.toContain(secret)
    }

    const long = sanitizeScreenContextText("a".repeat(2000))
    expect(long.length).toBeLessThanOrEqual(1200)
    expect(long).not.toBe(long.trimEnd() + "x")
    expect(sanitizeScreenContextText("  padded text  ")).toBe("padded text")
  })

  it("sanitizes published fields and limits highlights to 6", () => {
    const ctx = publishPinScreenContext({
      section: "Connectors",
      summary: "Token api_key=hidden-value is visible on screen",
      highlights: Array.from({ length: 9 }, (_, index) =>
        index === 0 ? "Bearer abcdefghijklmnop" : `Highlight ${index + 1}`,
      ),
    })
    expect(ctx.summary).not.toContain("hidden-value")
    expect(ctx.summary).toContain("[redacted]")
    expect(ctx.highlights).toHaveLength(6)
    expect(ctx.highlights?.[0]).not.toContain("abcdefghijklmnop")
    expect(ctx.highlights?.[0]).toContain("[redacted]")
  })

  it("formats structured prompt context and concise chip labels", () => {
    expect(formatScreenContextForPrompt(null)).toBeNull()
    expect(getScreenContextChipLabel(null)).toBe("Viewing Overview")

    const ctx = publishPinScreenContext({
      section: "Approvals & Tasks",
      route: "/workoptional?tasks=mine",
      tab: "Brain Digest",
      entityId: "APR-2044",
      entityTitle: "Daily Learning Digest",
      summary: "Two flagged lessons need a decision.",
      highlights: ["Lesson 1 needs a source", "Lesson 2 is ready"],
    })

    const prompt = formatScreenContextForPrompt(ctx)!
    expect(prompt).toContain("[Active screen context]")
    expect(prompt).toContain("Section: Approvals & Tasks")
    expect(prompt).toContain("Route: /workoptional?tasks=mine")
    expect(prompt).toContain("Tab: Brain Digest")
    expect(prompt).toContain("Entity: APR-2044 · Daily Learning Digest")
    expect(prompt).toContain("Summary: Two flagged lessons need a decision.")
    expect(prompt).toContain("- Lesson 1 needs a source")

    expect(getScreenContextChipLabel(ctx)).toBe("Viewing Approvals & Tasks · Daily Learning Dige…")

    const sectionOnly = publishPinScreenContext({ section: "Runs & Traces" })
    expect(getScreenContextChipLabel(sectionOnly)).toBe("Viewing Runs & Traces")

    const longLabel = getScreenContextChipLabel(
      publishPinScreenContext({
        section: "Approvals & Tasks",
        entityId: "APR-2044-VERY-LONG-IDENTIFIER",
        tab: "Brain Digest Extra Long Tab Name",
      }),
    )
    expect(longLabel.length).toBeLessThanOrEqual(48)
    expect(longLabel.endsWith("…")).toBe(true)
  })

  it("stores and consumes a pending widget-to-chat handoff", () => {
    expect(consumePendingPinHandoff()).toBeNull()
    const listener = vi.fn()
    const unsubscribe = subscribePinHandoff(listener)

    const handoff = setPendingPinHandoff({
      threadId: "thread-1",
      artifactId: "artifact-2",
      draftPrompt: "  Summarize this artifact  ",
      contextLabel: "Viewing: APR-2044",
    })
    expect(handoff.requestedAt).toBeGreaterThan(0)
    expect(handoff.draftPrompt).toBe("Summarize this artifact")
    expect(listener).toHaveBeenCalledTimes(1)

    const consumed = consumePendingPinHandoff()
    expect(consumed?.threadId).toBe("thread-1")
    expect(consumed?.artifactId).toBe("artifact-2")
    expect(consumePendingPinHandoff()).toBeNull()
    expect(listener).toHaveBeenCalledTimes(2)

    unsubscribe()
    setPendingPinHandoff({ artifactId: "artifact-3" })
    expect(listener).toHaveBeenCalledTimes(2)
  })
})

describe("analyzeReplyForVoice", () => {
  it("keeps plain short replies silent (no auto-open) with a clean spoken summary", () => {
    const analysis = analyzeReplyForVoice("Sure, the launch draft is ready for review.")
    expect(analysis.shouldAutoOpenWidget).toBe(false)
    expect(analysis.reasons).toEqual([])
    expect(analysis.spokenSummary).toBe("Sure, the launch draft is ready for review.")
    expect(analysis.hasArtifact).toBe(false)
    expect(analysis.hasTable).toBe(false)
    expect(analysis.hasCode).toBe(false)
    expect(analysis.hasList).toBe(false)
    expect(analysis.hasLinks).toBe(false)
    expect(analysis.hasImage).toBe(false)
  })

  it("flags artifact envelopes and strips raw tags from spoken output", () => {
    const analysis = analyzeReplyForVoice(
      '<rr_artifact kind="markdown">{"title":"Draft"}</rr_artifact>Here is your launch draft.',
    )
    expect(analysis.shouldAutoOpenWidget).toBe(true)
    expect(analysis.reasons).toContain("artifact")
    expect(analysis.hasArtifact).toBe(true)
    expect(analysis.spokenSummary).toContain("Here is your launch draft.")
    expect(analysis.spokenSummary).toContain("I opened the details on screen for you.")
    expect(analysis.spokenSummary).not.toContain("<rr_artifact")
    expect(analysis.spokenSummary).not.toContain("</rr_artifact>")

    const jsonMarker = analyzeReplyForVoice('Result ready {"type":"artifact","title":"Plan"}')
    expect(jsonMarker.hasArtifact).toBe(true)
    expect(jsonMarker.shouldAutoOpenWidget).toBe(true)
  })

  it("flags markdown tables, code blocks, lists, links and images", () => {
    const table = analyzeReplyForVoice(
      "Here is the summary:\n\n| Metric | Value |\n| --- | --- |\n| Reach | 1200 |\n| Clicks | 80 |",
    )
    expect(table.hasTable).toBe(true)
    expect(table.shouldAutoOpenWidget).toBe(true)
    expect(table.spokenSummary).not.toContain("|")
    expect(table.spokenSummary).not.toContain("---")
    expect(table.spokenSummary).toContain("Here is the summary:")

    const code = analyzeReplyForVoice("Use this snippet:\n```ts\nconst x = 1\n```\nThen publish.")
    expect(code.hasCode).toBe(true)
    expect(code.shouldAutoOpenWidget).toBe(true)
    expect(code.spokenSummary).not.toContain("```")
    expect(code.spokenSummary).not.toContain("const x = 1")
    expect(code.spokenSummary).toContain("Use this snippet:")
    expect(code.spokenSummary).toContain("Then publish.")

    const list = analyzeReplyForVoice("Steps:\n- Draft\n- Review\n- Approve\n- Publish")
    expect(list.hasList).toBe(true)
    expect(list.shouldAutoOpenWidget).toBe(true)
    expect(list.spokenSummary).not.toMatch(/-\s/)
    expect(list.spokenSummary).not.toContain("Draft -")

    const links = analyzeReplyForVoice(
      "See [the launch plan](https://example.com/launch-plan) and https://example.com/docs for details.",
    )
    expect(links.hasLinks).toBe(true)
    expect(links.shouldAutoOpenWidget).toBe(true)
    expect(links.spokenSummary).toContain("the launch plan")
    expect(links.spokenSummary).not.toContain("https://")
    expect(links.spokenSummary).not.toContain("](")

    const image = analyzeReplyForVoice("Here is the chart:\n![Reach chart](https://example.com/chart.png)")
    expect(image.hasImage).toBe(true)
    expect(image.shouldAutoOpenWidget).toBe(true)
    expect(image.spokenSummary).not.toContain("![")
    expect(image.spokenSummary).not.toContain("chart.png")
  })

  it("flags multi-agent envelopes and strips markers from spoken output", () => {
    const analysis = analyzeReplyForVoice(
      '<!-- rr:multi-agent {"agents":["Inky","Ollie"]} -->Inky drafted the post and Ollie checked the schedule.',
    )
    expect(analysis.shouldAutoOpenWidget).toBe(true)
    expect(analysis.reasons).toContain("multi_agent")
    expect(analysis.spokenSummary).not.toContain("multi-agent")
    expect(analysis.spokenSummary).not.toContain("<!--")
    expect(analysis.spokenSummary).toContain("Inky drafted the post and Ollie checked the schedule.")
  })

  it("flags long replies and long visual replies while capping spoken output at ~280 chars", () => {
    const longPlain = `${"This is a detailed update about the launch plan. ".repeat(20)}`
    const longAnalysis = analyzeReplyForVoice(longPlain)
    expect(longAnalysis.shouldAutoOpenWidget).toBe(true)
    expect(longAnalysis.reasons).toContain("long_reply")
    expect(longAnalysis.spokenSummary.length).toBeLessThanOrEqual(280)

    const longVisual = `| Col | Value |\n| --- | --- |\n| A | 1 |\n\n${"Sentence about the launch plan. ".repeat(25)}`
    const visualAnalysis = analyzeReplyForVoice(longVisual)
    expect(visualAnalysis.shouldAutoOpenWidget).toBe(true)
    expect(visualAnalysis.spokenSummary.length).toBeLessThanOrEqual(280)
    expect(visualAnalysis.spokenSummary.endsWith("I opened the details on screen for you.")).toBe(true)

    // Not triggered by 3 list items.
    const threeItems = analyzeReplyForVoice("- One\n- Two\n- Three")
    expect(threeItems.hasList).toBe(false)
    expect(threeItems.shouldAutoOpenWidget).toBe(false)
  })
})

type MockRecognitionInstance = {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives?: number
  started: boolean
  stopped: boolean
  aborted: boolean
  onresult: ((event: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null
  onerror: ((event: { error?: string; message?: string }) => void) | null
  onend: (() => void) | null
  onstart?: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
  emitInterim: (text: string) => void
  emitFinal: (text: string) => void
}

const recognitionInstances: MockRecognitionInstance[] = []

class MockSpeechRecognition implements MockRecognitionInstance {
  lang = ""
  continuous = false
  interimResults = false
  maxAlternatives = 1
  started = false
  stopped = false
  aborted = false
  onresult: MockRecognitionInstance["onresult"] = null
  onerror: MockRecognitionInstance["onerror"] = null
  onend: (() => void) | null = null
  onstart: (() => void) | null = null
  throwOnStart = false

  constructor() {
    recognitionInstances.push(this)
  }

  start(): void {
    if (this.throwOnStart) throw new Error("start failed")
    this.started = true
  }

  stop(): void {
    this.stopped = true
    this.onend?.()
  }

  abort(): void {
    this.aborted = true
    this.onend?.()
  }

  emitInterim(text: string): void {
    this.onresult?.({
      results: [{ isFinal: false, 0: { transcript: text } }],
    })
  }

  emitFinal(text: string): void {
    this.onresult?.({
      results: [{ isFinal: true, 0: { transcript: text } }],
    })
  }
}

describe("browser voice adapter STT lifecycle", () => {
  it("reports unsupported gracefully when window or APIs are missing", () => {
    expect(isSpeechRecognitionSupported()).toBe(false)
    expect(isSpeechSynthesisSupported()).toBe(false)

    const adapter = createBrowserVoiceAdapter()
    const onError = vi.fn()
    expect(adapter.mode).toBe("browser-stt-tts")
    expect(adapter.lang).toBe("en-US")
    expect(adapter.startListening({ onError })).toBe(false)
    expect(onError).toHaveBeenCalledWith(expect.stringMatching(/not supported/i))
    expect(adapter.speak("Hello", { onError })).toBe(false)
    expect(onError).toHaveBeenCalledWith(expect.stringMatching(/not supported/i))
    expect(() => adapter.stopListening()).not.toThrow()
    expect(() => adapter.cancelListening()).not.toThrow()
    expect(() => adapter.stopSpeaking()).not.toThrow()
    expect(() => adapter.dispose()).not.toThrow()
  })

  it("starts recognition, emits interim/final/end and stops gracefully", () => {
    recognitionInstances.length = 0
    vi.stubGlobal("window", { SpeechRecognition: MockSpeechRecognition })
    expect(isSpeechRecognitionSupported()).toBe(true)

    const adapter = createBrowserVoiceAdapter()
    const callbacks = {
      onInterim: vi.fn(),
      onFinal: vi.fn(),
      onEnd: vi.fn(),
      onError: vi.fn(),
    }
    expect(adapter.startListening(callbacks)).toBe(true)
    const rec = recognitionInstances[0]
    expect(rec.started).toBe(true)
    expect(rec.lang).toBe("en-US")
    expect(rec.continuous).toBe(true)
    expect(rec.interimResults).toBe(true)

    rec.emitInterim("hel")
    expect(callbacks.onInterim).toHaveBeenCalledWith("hel")
    rec.emitFinal("hello world")
    expect(callbacks.onFinal).toHaveBeenCalledWith("hello world")

    adapter.setLang("vi-VN" as VoiceLanguage)
    expect(adapter.lang).toBe("vi-VN")
    expect(rec.lang).toBe("vi-VN")

    adapter.stopListening()
    expect(rec.stopped).toBe(true)
    expect(callbacks.onEnd).toHaveBeenCalledWith("hello world")
    expect(callbacks.onError).not.toHaveBeenCalled()
    expect(adapter.startListening({ ...callbacks })).toBe(true)
  })

  it("cancels listening without submitting and reports friendly errors", () => {
    recognitionInstances.length = 0
    vi.stubGlobal("window", { SpeechRecognition: MockSpeechRecognition })
    const adapter = createBrowserVoiceAdapter()
    const callbacks = {
      onInterim: vi.fn(),
      onFinal: vi.fn(),
      onEnd: vi.fn(),
      onError: vi.fn(),
    }
    expect(adapter.startListening(callbacks)).toBe(true)
    const rec = recognitionInstances[0]
    rec.emitInterim("partial words")
    adapter.cancelListening()
    expect(rec.aborted).toBe(true)
    expect(callbacks.onEnd).not.toHaveBeenCalled()
    expect(callbacks.onFinal).not.toHaveBeenCalled()

    const nextCallbacks = { onError: vi.fn(), onEnd: vi.fn() }
    expect(adapter.startListening(nextCallbacks)).toBe(true)
    const second = recognitionInstances[1]
    second.onerror?.({ error: "not-allowed" })
    expect(nextCallbacks.onError).toHaveBeenCalledWith(expect.stringMatching(/permission/i))
    second.onerror?.({ error: "no-speech" })
    expect(nextCallbacks.onError).toHaveBeenCalledWith(expect.stringMatching(/No speech/i))
    second.onerror?.({ error: "network" })
    expect(nextCallbacks.onError).toHaveBeenCalledWith(expect.stringMatching(/network/i))
    adapter.cancelListening()

    const throwCallbacks = { onError: vi.fn() }
    const throwing = new MockSpeechRecognition()
    throwing.throwOnStart = true
    void throwing
    const originalCtor = MockSpeechRecognition
    vi.stubGlobal("window", {
      SpeechRecognition: class extends originalCtor {
        constructor() {
          super()
          this.throwOnStart = true
        }
      },
    })
    expect(adapter.startListening(throwCallbacks)).toBe(false)
    expect(throwCallbacks.onError).toHaveBeenCalledWith(expect.stringMatching(/could not start/i))
  })

  it("disposes cleanly and refuses new speech", () => {
    vi.stubGlobal("window", { SpeechRecognition: MockSpeechRecognition })
    const adapter = createBrowserVoiceAdapter()
    adapter.dispose()
    const onError = vi.fn()
    expect(adapter.startListening({ onError })).toBe(false)
    expect(onError).toHaveBeenCalled()
    expect(adapter.speak("hello", { onError })).toBe(false)
  })

  it("strips ASR control tokens and prevents duplicate finals/interims in continuous mode", () => {
    recognitionInstances.length = 0
    vi.stubGlobal("window", { SpeechRecognition: MockSpeechRecognition })

    expect(sanitizeSpeechTranscript("agent too </S> Like 300 <s> [BLANK_AUDIO]  now")).toBe(
      "agent too Like 300 now",
    )
    expect(
      mergeSpeechSegments([
        "Launch Book 2 this Friday",
        "Launch Book 2 this Friday on LinkedIn",
      ]),
    ).toBe("Launch Book 2 this Friday on LinkedIn")
    expect(
      mergeSpeechSegments([
        "Schedule five daily posts for Book 2",
        "for Book 2 across LinkedIn and X",
      ]),
    ).toBe("Schedule five daily posts for Book 2 across LinkedIn and X")
    expect(
      mergeSpeechSegments([
        "Draft the launch email",
        "the launch email",
      ]),
    ).toBe("Draft the launch email")

    const adapter = createBrowserVoiceAdapter()
    const onFinal = vi.fn()
    const onInterim = vi.fn()
    expect(adapter.startListening({ onFinal, onInterim })).toBe(true)
    const rec = recognitionInstances[0]

    // 1) First utterance interim -> final
    rec.onresult?.({
      results: [{ isFinal: false, 0: { transcript: "Draft the launch" } }],
    })
    rec.onresult?.({
      results: [{ isFinal: true, 0: { transcript: "Draft the launch post </S>" } }],
    })
    expect(onFinal).toHaveBeenCalledTimes(1)
    expect(onFinal).toHaveBeenLastCalledWith("Draft the launch post")

    // 2) Next interim arrives while previous final stays in results[] -> must NOT re-fire onFinal
    rec.onresult?.({
      results: [
        { isFinal: true, 0: { transcript: "Draft the launch post </S>" } },
        { isFinal: false, 0: { transcript: "for LinkedIn" } },
      ],
    })
    expect(onFinal).toHaveBeenCalledTimes(1)
    expect(onInterim).toHaveBeenLastCalledWith("Draft the launch post for LinkedIn")

    // 3) Second phrase finalizes cleanly without duplicating the first phrase
    rec.onresult?.({
      results: [
        { isFinal: true, 0: { transcript: "Draft the launch post </S>" } },
        { isFinal: true, 0: { transcript: "for LinkedIn and Facebook" } },
      ],
    })
    expect(onFinal).toHaveBeenCalledTimes(2)
    expect(onFinal).toHaveBeenLastCalledWith("Draft the launch post for LinkedIn and Facebook")

    // 4) Dropped interim noise restores the committed final text cleanly
    rec.onresult?.({
      results: [
        { isFinal: true, 0: { transcript: "Draft the launch post </S>" } },
        { isFinal: true, 0: { transcript: "for LinkedIn and Facebook" } },
        { isFinal: false, 0: { transcript: "uh" } },
      ],
    })
    expect(onInterim).toHaveBeenLastCalledWith("Draft the launch post for LinkedIn and Facebook uh")
    rec.onresult?.({
      results: [
        { isFinal: true, 0: { transcript: "Draft the launch post </S>" } },
        { isFinal: true, 0: { transcript: "for LinkedIn and Facebook" } },
      ],
    })
    expect(onInterim).toHaveBeenLastCalledWith("Draft the launch post for LinkedIn and Facebook")
  })
})

class MockUtterance {
  text: string
  lang = ""
  rate = 1
  pitch = 1
  voice: { name: string; lang: string } | null = null
  onstart: (() => void) | null = null
  onend: (() => void) | null = null
  onerror: ((event?: { error?: string }) => void) | null = null

  constructor(text?: string) {
    this.text = text ?? ""
  }
}

function mockSynthesisWindow(voices: Array<{ name: string; lang: string }>) {
  const spoken: MockUtterance[] = []
  const cancel = vi.fn()
  vi.stubGlobal("window", {
    speechSynthesis: {
      getVoices: () => voices,
      speak: (utterance: MockUtterance) => {
        spoken.push(utterance)
      },
      cancel,
    },
    SpeechSynthesisUtterance: MockUtterance,
  })
  return { spoken, cancel }
}

describe("browser voice adapter TTS", () => {
  it("speaks with a preferred natural en-US voice and reports lifecycle callbacks", () => {
    const { spoken, cancel } = mockSynthesisWindow([
      { name: "Vietnamese Voice", lang: "vi-VN" },
      { name: "Google US English", lang: "en-US" },
      { name: "Samantha", lang: "en-US" },
    ])
    expect(isSpeechSynthesisSupported()).toBe(true)

    const adapter = createBrowserVoiceAdapter({ rate: 1.1, pitch: 0.9 })
    const onStart = vi.fn()
    const onEnd = vi.fn()
    const onError = vi.fn()
    expect(adapter.speak("Hello from Ikigai", { onStart, onEnd, onError })).toBe(true)
    expect(spoken).toHaveLength(1)
    expect(spoken[0].text).toBe("Hello from Ikigai")
    expect(spoken[0].lang).toBe("en-US")
    expect(spoken[0].rate).toBe(1.1)
    expect(spoken[0].pitch).toBe(0.9)
    expect(spoken[0].voice?.name).toBe("Samantha")

    spoken[0].onstart?.()
    expect(onStart).toHaveBeenCalledTimes(1)
    spoken[0].onend?.()
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(onError).not.toHaveBeenCalled()

    adapter.stopSpeaking()
    expect(cancel).toHaveBeenCalled()

    adapter.setLang("vi-VN")
    expect(adapter.lang).toBe("vi-VN")
    expect(adapter.speak("Xin chào")).toBe(true)
    expect(spoken[1].lang).toBe("vi-VN")
    expect(spoken[1].voice?.name).toBe("Vietnamese Voice")

    const emptyError = vi.fn()
    expect(adapter.speak("   ", { onError: emptyError })).toBe(false)
    expect(emptyError).toHaveBeenCalledWith(expect.stringMatching(/nothing/i))
  })

  it("falls back to an en voice when no en-US voice exists and errors gracefully on speak failure", () => {
    const { spoken } = mockSynthesisWindow([{ name: "Daniel", lang: "en-GB" }])
    const adapter = createBrowserVoiceAdapter()
    expect(adapter.speak("Fallback voice")).toBe(true)
    expect(spoken[0].voice?.name).toBe("Daniel")

    vi.stubGlobal("window", {
      speechSynthesis: {
        getVoices: () => [],
        speak: () => {
          throw new Error("speak failed")
        },
        cancel: () => {},
      },
      SpeechSynthesisUtterance: MockUtterance,
    })
    const onError = vi.fn()
    expect(adapter.speak("Will fail", { onError })).toBe(false)
    expect(onError).toHaveBeenCalledWith(expect.stringMatching(/could not start/i))
  })
})

describe("floating orb geometry and persistence", () => {
  it("computes default bottom-right positions and clamps edges", () => {
    expect(ORB_SIZE).toBe(52)
    expect(EDGE_MARGIN).toBe(16)
    expect(DRAG_THRESHOLD_PX).toBe(5)

    expect(getDefaultFloatingPosition({ width: 1440, height: 900 })).toEqual({ x: 1364, y: 824 })
    expect(getDefaultFloatingPosition({ width: 390, height: 844 })).toEqual({ x: 314, y: 768 })

    expect(clampFloatingPosition({ x: -50, y: 1000 }, { width: 390, height: 844 })).toEqual({
      x: 16,
      y: 844 - 52 - 16,
    })
    expect(clampFloatingPosition({ x: 5000, y: -20 }, { width: 390, height: 844 })).toEqual({
      x: 390 - 52 - 16,
      y: 16,
    })
    expect(clampFloatingPosition({ x: 100, y: 100 }, { width: 390, height: 844 })).toEqual({
      x: 100,
      y: 100,
    })
    // Tiny viewport still keeps the orb inside the viewport bounds.
    const tiny = clampFloatingPosition({ x: 999, y: 999 }, { width: 60, height: 60 })
    expect(tiny.x).toBeGreaterThanOrEqual(0)
    expect(tiny.y).toBeGreaterThanOrEqual(0)
    expect(tiny.x + ORB_SIZE).toBeLessThanOrEqual(60)
    expect(tiny.y + ORB_SIZE).toBeLessThanOrEqual(60)
  })

  it("separates drag gestures from clicks using the 5px threshold", () => {
    expect(isDragGesture({ x: 20, y: 20 }, { x: 24, y: 20 })).toBe(false)
    expect(isDragGesture({ x: 20, y: 20 }, { x: 23, y: 23 })).toBe(false)
    expect(isDragGesture({ x: 20, y: 20 }, { x: 26, y: 20 })).toBe(true)
  })

  it("fans hover controls away from viewport edges", () => {
    const viewport = { width: 1440, height: 900 }
    expect(getHoverFanDirection({ x: 16, y: 400 }, viewport)).toEqual({
      horizontal: "right",
      vertical: "down",
    })
    expect(getHoverFanDirection({ x: 1440 - 52 - 16, y: 400 }, viewport)).toEqual({
      horizontal: "left",
      vertical: "down",
    })
    expect(getHoverFanDirection({ x: 600, y: 16 }, viewport)).toEqual({
      horizontal: "right",
      vertical: "down",
    })
    expect(getHoverFanDirection({ x: 600, y: 900 - 52 - 16 }, viewport)).toEqual({
      horizontal: "right",
      vertical: "up",
    })
    expect(getHoverFanDirection({ x: 1364, y: 824 }, viewport)).toEqual({
      horizontal: "left",
      vertical: "up",
    })
  })

  it("positions and clamps the popover inside desktop and mobile viewports", () => {
    const desktop = { width: 1440, height: 900 }
    const desktopPopover = getPopoverPosition({ x: 1364, y: 824 }, desktop, {
      width: 380,
      height: 560,
    })
    expect(desktopPopover).toEqual({ x: 1364 - 380 - 12, y: 824 - 560 - 12 })
    expect(desktopPopover.x).toBeGreaterThanOrEqual(16)
    expect(desktopPopover.y).toBeGreaterThanOrEqual(16)
    expect(desktopPopover.x + 380).toBeLessThanOrEqual(1440 - 16)
    expect(desktopPopover.y + 560).toBeLessThanOrEqual(900 - 16)

    const mobile = { width: 390, height: 844 }
    const mobilePopover = getPopoverPosition({ x: 314, y: 768 }, mobile, {
      width: 360,
      height: 520,
    })
    expect(mobilePopover.x).toBeGreaterThanOrEqual(0)
    expect(mobilePopover.y).toBeGreaterThanOrEqual(0)
    expect(mobilePopover.x + 360).toBeLessThanOrEqual(390)
    expect(mobilePopover.y + 520).toBeLessThanOrEqual(844)

    const orbLeft = getPopoverPosition({ x: 16, y: 800 }, desktop, { width: 380, height: 560 })
    expect(orbLeft.x).toBe(16 + 52 + 12)
    expect(orbLeft.x + 380).toBeLessThanOrEqual(1440 - 16)

    // Short viewport where above/below does not fit neatly still clamps inside.
    const shortViewport = { width: 390, height: 460 }
    const clamped = getPopoverPosition({ x: 314, y: 408 }, shortViewport, {
      width: 300,
      height: 440,
    })
    expect(clamped.x).toBeGreaterThanOrEqual(0)
    expect(clamped.y).toBeGreaterThanOrEqual(0)
    expect(clamped.x + 300).toBeLessThanOrEqual(390)
    expect(clamped.y + 440).toBeLessThanOrEqual(460)
  })

  it("loads and saves position per org with SSR-safe fallback and clamping", () => {
    const viewport = { width: 1440, height: 900 }
    // No window: SSR-safe default.
    expect(loadFloatingPosition("acme", viewport)).toEqual({ x: 1364, y: 824 })
    expect(() => saveFloatingPosition("acme", { x: 10, y: 20 })).not.toThrow()

    const storage = new Map<string, string>()
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => void storage.set(key, value),
        removeItem: (key: string) => void storage.delete(key),
      },
    })

    saveFloatingPosition("acme", { x: 200, y: 300 })
    expect(storage.has("rr.pinWidget.pos.acme")).toBe(true)
    expect(loadFloatingPosition("acme", viewport)).toEqual({ x: 200, y: 300 })

    // Stored position from a large screen is clamped on a smaller viewport.
    saveFloatingPosition("acme", { x: 1300, y: 800 })
    expect(loadFloatingPosition("acme", { width: 390, height: 844 })).toEqual({
      x: 390 - 52 - 16,
      y: 844 - 52 - 16,
    })

    // Invalid stored data falls back to the default.
    storage.set("rr.pinWidget.pos.broken", "{not json")
    expect(loadFloatingPosition("broken", viewport)).toEqual({ x: 1364, y: 824 })
    storage.set("rr.pinWidget.pos.broken", JSON.stringify({ x: "nope", y: 10 }))
    expect(loadFloatingPosition("broken", viewport)).toEqual({ x: 1364, y: 824 })
  })
})

describe("cloud Azure Neural TTS + seamless browser fallback", () => {
  it("plays audio/mpeg from ttsEndpoint, emits azure-neural engine, and cleans up on stopSpeaking", async () => {
    const createdUrls: string[] = []
    const revokedUrls: string[] = []
    const audioInstances: Array<{
      src: string
      paused: boolean
      currentTime: number
      onended: (() => void) | null
      onerror: (() => void) | null
      play: () => Promise<void>
      pause: () => void
    }> = []

    class MockAudio {
      src: string
      paused = true
      currentTime = 0
      onended: (() => void) | null = null
      onerror: (() => void) | null = null
      constructor(src: string) {
        this.src = src
        audioInstances.push(this)
      }
      async play(): Promise<void> {
        this.paused = false
      }
      pause(): void {
        this.paused = true
      }
    }

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(new Uint8Array([0x49, 0x44, 0x33]), {
        status: 200,
        headers: { "Content-Type": "audio/mpeg" },
      }),
    )

    vi.stubGlobal("Audio", MockAudio)
    vi.stubGlobal("fetch", fetchMock)
    const createUrlSpy = vi.spyOn(URL, "createObjectURL").mockImplementation(() => {
      const u = `blob:mock-audio-${createdUrls.length + 1}`
      createdUrls.push(u)
      return u
    })
    const revokeUrlSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation((u) => {
      revokedUrls.push(u)
    })

    try {
      const adapter = createBrowserVoiceAdapter({
        lang: "en-US",
        ttsEndpoint: "/api/voice/tts",
        getAuthToken: async () => "jwt-token-xyz",
      })
      const onStart = vi.fn()
      const onEnd = vi.fn()
      const onEngineChange = vi.fn()

      expect(adapter.speak("Hello Sonny!", { onStart, onEnd, onEngineChange })).toBe(true)
      await new Promise((r) => setTimeout(r, 25))

      expect(fetchMock).toHaveBeenCalledWith(
        "/api/voice/tts",
        expect.objectContaining({
          method: "POST",
          headers: expect.objectContaining({
            Authorization: "Bearer jwt-token-xyz",
          }),
        }),
      )
      expect(onEngineChange).toHaveBeenCalledWith("azure-neural")
      expect(onStart).toHaveBeenCalledTimes(1)
      expect(audioInstances).toHaveLength(1)
      expect(audioInstances[0]!.paused).toBe(false)

      // Stopping mid-playback pauses audio and revokes blob URL cleanly
      adapter.stopSpeaking()
      expect(audioInstances[0]!.paused).toBe(true)
      expect(revokedUrls).toEqual(["blob:mock-audio-1"])
    } finally {
      createUrlSpy.mockRestore()
      revokeUrlSpy.mockRestore()
    }
  })

  it("falls back seamlessly to browser speechSynthesis when cloud TTS returns 503", async () => {
    const spokenUtterances: Array<{ text: string; lang: string; onstart: (() => void) | null }> = []
    class MockUtterance {
      text: string
      lang = ""
      rate = 1
      pitch = 1
      voice = null
      onstart: (() => void) | null = null
      onend: (() => void) | null = null
      onerror: (() => void) | null = null
      constructor(text = "") {
        this.text = text
      }
    }
    const synth = {
      getVoices: () => [{ name: "Samantha", lang: "en-US" }],
      cancel: vi.fn(),
      speak: vi.fn((u: MockUtterance) => {
        spokenUtterances.push(u)
        u.onstart?.()
      }),
    }
    class MockAudio {
      async play(): Promise<void> {}
      pause(): void {}
    }

    vi.stubGlobal("window", { speechSynthesis: synth, SpeechSynthesisUtterance: MockUtterance })
    vi.stubGlobal("Audio", MockAudio)
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ error: "Azure Speech TTS is not configured." }, { status: 503 }),
      ),
    )

    const adapter = createBrowserVoiceAdapter({
      lang: "en-US",
      ttsEndpoint: "/api/voice/tts",
    })
    const onStart = vi.fn()
    const onError = vi.fn()
    const onEngineChange = vi.fn()

    expect(adapter.speak("Fallback works cleanly.", { onStart, onError, onEngineChange })).toBe(true)
    await new Promise((r) => setTimeout(r, 25))

    expect(onError).not.toHaveBeenCalled()
    expect(onEngineChange).toHaveBeenCalledWith("browser")
    expect(onStart).toHaveBeenCalledTimes(1)
    expect(spokenUtterances).toHaveLength(1)
    expect(spokenUtterances[0]!.text).toBe("Fallback works cleanly.")
  })
})
