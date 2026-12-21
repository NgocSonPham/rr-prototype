import { describe, expect, it } from "vitest"
import { COMPANY_MENTION_AGENTS } from "../shell/agent-team"
import {
  computeAutoGrow,
  contextMeterColor,
  detectMentionTrigger,
  draftStorageKeys,
  extractMentionIds,
  filterMentionAgents,
  hasUnsentDraft,
  insertAtCursor,
  insertMentionToken,
  isImeComposing,
  pruneMentionIds,
  shouldSubmitComposerKey,
  splitMentionSegments,
  type ChatAgent,
} from "./index"

const AGENTS: ChatAgent[] = [
  { id: "a1", name: "Scout", role: "Market researcher" },
  { id: "a2", name: "Inky", role: "Copywriter & editor" },
  { id: "a3", name: "Inky Pro", role: "Senior brand strategist" },
]

describe("detectMentionTrigger", () => {
  it("detects @ at start of text and mid-sentence", () => {
    expect(detectMentionTrigger("@", 1)).toEqual({ start: 0, query: "" })
    expect(detectMentionTrigger("@sc", 3)).toEqual({ start: 0, query: "sc" })
    expect(detectMentionTrigger("Ask @Ink about launch", 8)).toEqual({ start: 4, query: "Ink" })
    expect(detectMentionTrigger("Nhờ @Sc viết lại nhé", 7)).toEqual({ start: 4, query: "Sc" })
  })

  it("ignores email addresses and inline code spans", () => {
    expect(detectMentionTrigger("sonny@workoptional.io", 21)).toBeNull()
    expect(detectMentionTrigger("Use `@Sc", 8)).toBeNull()
    expect(detectMentionTrigger("Use `code` and @Sc", 18)).toEqual({ start: 15, query: "Sc" })
  })
})

describe("insertAtCursor", () => {
  it("inserts @ without a leading space when text is empty", () => {
    expect(insertAtCursor("", 0, 0)).toEqual({ text: "@", cursor: 1 })
  })

  it("inserts @ without adding a duplicate space after whitespace", () => {
    expect(insertAtCursor("Hello ", 6, 6)).toEqual({ text: "Hello @", cursor: 7 })
    expect(insertAtCursor("Line 1\n", 7, 7)).toEqual({ text: "Line 1\n@", cursor: 8 })
  })

  it("prepends a single space when immediately following a word, even mid-sentence", () => {
    expect(insertAtCursor("Hello world", 5, 5)).toEqual({ text: "Hello @ world", cursor: 7 })
  })

  it("replaces an active text selection cleanly", () => {
    expect(insertAtCursor("Ask someone now", 4, 11)).toEqual({ text: "Ask @ now", cursor: 5 })
  })
})

describe("insertMentionToken & filterMentionAgents", () => {
  it("replaces trigger text with @Name + trailing space and tracks agent ID", () => {
    const res = insertMentionToken("Ask @sc", 4, 7, AGENTS[0], [], AGENTS)
    expect(res).toEqual({
      text: "Ask @Scout ",
      mentions: ["a1"],
      cursor: 11,
    })
  })

  it("avoids double space when text after cursor already starts with whitespace", () => {
    const res = insertMentionToken("Ask @sc to review", 4, 7, AGENTS[0], [], AGENTS)
    expect(res).toEqual({
      text: "Ask @Scout to review",
      mentions: ["a1"],
      cursor: 10,
    })
  })

  it("filters agents by name or role case-insensitively with 3-tier ranking", () => {
    expect(filterMentionAgents(AGENTS, "brand").map((a) => a.id)).toEqual(["a3"])
    expect(filterMentionAgents(AGENTS, "ink").map((a) => a.id)).toEqual(["a2", "a3"])
    expect(filterMentionAgents(AGENTS, "")).toHaveLength(3)

    // Typing @c ranks name-prefix matches (Coco, Cleo) first,
    // then name-contains (Scout), then role-contains (Inky, Bea, etc.), preserving tier order.
    const cMatches = filterMentionAgents(COMPANY_MENTION_AGENTS, "c").map((a) => a.name)
    expect(cMatches.slice(0, 4)).toEqual(["Coco", "Cleo", "Scout", "Ikigai"])
    expect(cMatches).toContain("Inky")
    expect(cMatches).toContain("Bea")

    // Name-prefix beats name-contains which beats role-only matches
    const oMatches = filterMentionAgents(COMPANY_MENTION_AGENTS, "o").map((a) => a.name)
    expect(oMatches[0]).toBe("Ollie")
    expect(oMatches.slice(1, 4)).toEqual(["Scout", "Coco", "Cleo"])
  })

  it("prunes mention IDs whose @Name was deleted from text", () => {
    expect(pruneMentionIds("Hello @Scout", ["a1", "a2", "a1"], AGENTS)).toEqual(["a1"])
  })

  it("extracts matching agent IDs from pre-filled prompts without double-matching prefixes", () => {
    expect(
      extractMentionIds(
        "Help me plan this week’s marketing priorities with @Ikigai.",
        COMPANY_MENTION_AGENTS,
      ),
    ).toEqual(["chief"])
    expect(
      extractMentionIds("Suggest three fresh content angles with @Inky.", COMPANY_MENTION_AGENTS),
    ).toEqual(["inky"])
    // Longer name `@Inky Pro` should not also extract `@Inky`
    expect(extractMentionIds("Ask @Inky Pro and @Scout", AGENTS)).toEqual(["a1", "a3"])
  })

  it("splits mention segments prioritizing longer names first", () => {
    const segs = splitMentionSegments("Ask @Inky Pro and @Scout", AGENTS, ["a1", "a2", "a3"])
    expect(segs.filter((s) => s.agent).map((s) => s.agent?.id)).toEqual(["a3", "a1"])
  })
})

describe("auto-grow and keyboard / IME guards", () => {
  it("clamps auto-grow height at maxHeight and enables overflow only when exceeding maxHeight", () => {
    expect(computeAutoGrow(42, 200)).toEqual({ height: 42, overflowY: "hidden" })
    expect(computeAutoGrow(200, 200)).toEqual({ height: 200, overflowY: "hidden" })
    expect(computeAutoGrow(280, 200)).toEqual({ height: 200, overflowY: "auto" })
  })

  it("blocks submit during IME composition (isComposing or keyCode 229)", () => {
    expect(isImeComposing({ isComposing: true })).toBe(true)
    expect(isImeComposing({ keyCode: 229 })).toBe(true)
    expect(isImeComposing({ isComposing: false, keyCode: 13 })).toBe(false)

    expect(
      shouldSubmitComposerKey(
        { key: "Enter", shiftKey: false, metaKey: false, ctrlKey: false, isComposing: true },
        { submitOnEnter: true, menuOpen: false, canSubmit: true, isStopMode: false },
      ),
    ).toBe(false)

    expect(
      shouldSubmitComposerKey(
        { key: "Enter", shiftKey: false, metaKey: false, ctrlKey: false, keyCode: 229 },
        { submitOnEnter: true, menuOpen: false, canSubmit: true, isStopMode: false },
      ),
    ).toBe(false)
  })

  it("respects Chat Enter vs Shift+Enter and Note Cmd/Ctrl+Enter submission rules", () => {
    const baseOpts = { submitOnEnter: true, menuOpen: false, canSubmit: true, isStopMode: false }
    expect(
      shouldSubmitComposerKey({ key: "Enter", shiftKey: false, metaKey: false, ctrlKey: false }, baseOpts),
    ).toBe(true)
    expect(
      shouldSubmitComposerKey({ key: "Enter", shiftKey: true, metaKey: false, ctrlKey: false }, baseOpts),
    ).toBe(false)
    expect(
      shouldSubmitComposerKey(
        { key: "Enter", shiftKey: false, metaKey: false, ctrlKey: false },
        { ...baseOpts, menuOpen: true },
      ),
    ).toBe(false)
    expect(
      shouldSubmitComposerKey(
        { key: "Enter", shiftKey: false, metaKey: false, ctrlKey: false },
        { ...baseOpts, canSubmit: false },
      ),
    ).toBe(false)

    // Note mode: plain Enter inserts newline; Cmd+Enter or Ctrl+Enter saves
    const noteOpts = { ...baseOpts, submitOnEnter: false }
    expect(
      shouldSubmitComposerKey({ key: "Enter", shiftKey: false, metaKey: false, ctrlKey: false }, noteOpts),
    ).toBe(false)
    expect(
      shouldSubmitComposerKey({ key: "Enter", shiftKey: false, metaKey: true, ctrlKey: false }, noteOpts),
    ).toBe(true)
    expect(
      shouldSubmitComposerKey({ key: "Enter", shiftKey: false, metaKey: false, ctrlKey: true }, noteOpts),
    ).toBe(true)
  })
})

describe("sidebar draft key synchronization", () => {
  const makeStorage = (entries: Record<string, string>) => ({
    getItem: (k: string) => entries[k] ?? null,
  })

  it("checks both the Desk key and the RR06 :6 key", () => {
    const base = "rr-assistant:u1:org1:p1:t1"
    expect(draftStorageKeys(base)).toEqual([base, `${base}:6`])

    expect(hasUnsentDraft(makeStorage({ [base]: JSON.stringify({ text: "hello", mode: "chat" }) }), base)).toBe(true)
    expect(
      hasUnsentDraft(makeStorage({ [`${base}:6`]: JSON.stringify({ text: "unsent rr06", mentions: [] }) }), base),
    ).toBe(true)
    expect(
      hasUnsentDraft(makeStorage({ [`${base}:6`]: JSON.stringify({ text: "   ", mentions: [] }) }), base),
    ).toBe(false)
    expect(
      hasUnsentDraft(makeStorage({ [`${base}:6`]: JSON.stringify({ text: "", mentions: ["a1"] }) }), base),
    ).toBe(true)
    expect(hasUnsentDraft(makeStorage({}), base)).toBe(false)
  })
})

describe("contextMeterColor", () => {
  it("transitions from neutral to warning at 70% and accent/danger at 85%", () => {
    expect(contextMeterColor(0.35)).toBe("#475569")
    expect(contextMeterColor(0.7)).toBe("var(--chat-warning)")
    expect(contextMeterColor(0.85)).toBe("var(--chat-accent)")
  })
})
