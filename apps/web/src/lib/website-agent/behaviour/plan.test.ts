import { initialVoice } from "./personality"
import { describe, expect, it } from "vitest"
import { asSnapshot, diffSnapshots } from "../../mcp/snapshot"
import type { Snapshot } from "../../mcp/types"
import {
  BehaviourError,
  checkRule,
  checkSettings,
  diffBehaviour,
  planRuleDelete,
  planRuleSave,
  planRuleToggle,
  planSettings,
  rulesOf,
} from "./plan"
import { ruleName, structuredMarkdown, toRule } from "./rules"
import { BEHAVIOUR_LIMITS, DEFAULT_BEHAVIOUR } from "./types"

const base = (): Snapshot => ({
  persona: "You are the consultant.",
  skills: [
    { name: "book-consultation", markdown: "---\nname: book-consultation\n---\nOffer a free 20-minute consultation when the visitor asks about the book formats and give the booking link." },
    { name: "lead-capture", markdown: "# Lead capture\n\nDeferred: not configured.", deferred: true },
  ],
  brain_item_ids: ["a"],
})

describe("settings", () => {
  it("accepts a partial patch and refuses unknown keys or bad values", () => {
    expect(checkSettings({ tone: "warm", language: "vi", always_ask: [" Bulk  orders ", "bulk orders", "Refunds and returns", ""] }))
      .toEqual({ tone: "warm", language: "vi", always_ask: ["Bulk orders"] })
    expect(checkSettings({ tone: null })).toEqual({ tone: null })
    for (const bad of [{ tone: "angry" }, { language: "fr" }, { colour: "red" }, { tone_note: "x".repeat(501) }, { always_ask: "refunds" }, null, []]) {
      expect(() => checkSettings(bad)).toThrow(BehaviourError)
    }
  })

  it("stores the full settings in the snapshot and skips a write that changes nothing", () => {
    const edit = planSettings(base(), { tone: "friendly", tone_note: "Use first names." })
    expect(edit?.snapshot.behaviour).toEqual({ ...DEFAULT_BEHAVIOUR, tone: "friendly", tone_note: "Use first names." })
    expect(edit?.snapshot.skills).toEqual(base().skills)
    expect(planSettings(edit!.snapshot, { tone: "friendly" })).toBeNull()
    expect(planSettings(base(), { language: "match" })).toBeNull()
  })

  it("lists changed settings in words, reading a missing block as the defaults", () => {
    const after = { ...DEFAULT_BEHAVIOUR, language: "vi" as const, always_ask: ["Wholesale"] }
    expect(diffBehaviour(undefined, after)).toEqual([
      { key: "language", label: "Reply language", before: "Match the visitor", after: "Always Vietnamese" },
      { key: "always_ask", label: "Always hand off these topics", before: "Only the built-in topics", after: "Wholesale" },
    ])
    expect(diffBehaviour(undefined, DEFAULT_BEHAVIOUR)).toEqual([])
  })
})

describe("rules", () => {
  it("reads a written rule back as its two sentences and a plain summary", () => {
    const rule = toRule({ name: "bulk-orders", markdown: structuredMarkdown("bulk-orders", "Bulk orders", "asks to buy 10 or more copies", "ask for their email and say the team will reply") })
    expect(rule).toMatchObject({
      title: "Bulk orders",
      structured: true,
      when: "asks to buy 10 or more copies.",
      steps: "ask for their email and say the team will reply.",
      summary: "When a visitor asks to buy 10 or more copies: the assistant should ask for their email and say the team will reply.",
      on: true,
    })
    expect(rule.summary).not.toMatch(/[#*`]/)
  })

  it("summarises a free-text skill without Markdown and names it from its id", () => {
    const rule = toRule(base().skills[0]!)
    expect(rule).toMatchObject({ title: "Book consultation", structured: false })
    expect(rule.summary).toBe("Offer a free 20-minute consultation when the visitor asks about the book formats and give the booking link.")
    expect(toRule({ name: "x", markdown: "# Short replies\n\n- **Keep** replies to [three](https://a.b) sentences.\n- Ask a follow-up." }).summary)
      .toBe("Keep replies to three sentences. Ask a follow-up.")
    expect(toRule(base().skills[1]!).on).toBe(false)
  })

  it("adds a rule with a unique name, edits it, switches it off and deletes it", () => {
    const created = planRuleSave(base(), checkRule({ title: "Book consultation", when: "asks for a call", steps: "share the booking link" }))!
    expect(created.name).toBe("book-consultation-2")
    expect(created.snapshot.skills.at(-1)).toEqual({ name: "book-consultation-2", markdown: expect.stringContaining("## When to use\nWhen a visitor asks for a call.") })

    const edited = planRuleSave(created.snapshot, checkRule({ name: "book-consultation-2", title: "Calls", when: "asks for a call", steps: "share the link" }))!
    expect(edited.snapshot.skills.at(-1)!.markdown).toContain("# Calls")
    expect(planRuleSave(edited.snapshot, checkRule({ name: "book-consultation-2", title: "Calls", when: "asks for a call", steps: "share the link" }))).toBeNull()

    const off = planRuleToggle(edited.snapshot, "book-consultation-2", false)!
    expect(off.snapshot.skills.at(-1)!.off).toBe(true)
    expect(planRuleToggle(off.snapshot, "book-consultation-2", false)).toBeNull()

    const gone = planRuleDelete(off.snapshot, "book-consultation-2")!
    expect(gone.snapshot.skills.map((skill) => skill.name)).toEqual(["book-consultation", "lead-capture"])
    expect(planRuleDelete(gone.snapshot, "book-consultation-2")).toBeNull()
  })

  it("puts a deleted rule back where it was, switched as it was (undo)", () => {
    const deleted = planRuleDelete(base(), "book-consultation")!
    const markdown = base().skills[0]!.markdown
    const restored = planRuleSave(deleted.snapshot, checkRule({ name: "book-consultation", markdown, on: false, at: 0 }))!
    expect(restored.snapshot.skills[0]).toEqual({ name: "book-consultation", markdown, off: true })
  })

  it("turning on a template placeholder makes it a real rule", () => {
    const on = planRuleToggle(base(), "lead-capture", true)!
    expect(on.snapshot.skills[1]).toEqual({ name: "lead-capture", markdown: "# Lead capture\n\nDeferred: not configured." })
  })

  it("refuses an unknown rule, a blank title and one rule over the limit", () => {
    expect(() => planRuleSave(base(), checkRule({ name: "missing", title: "T", when: "w", steps: "s" }))).toThrow(BehaviourError)
    expect(() => checkRule({ title: " ", when: "w", steps: "s" })).toThrow(BehaviourError)
    const full = { ...base(), skills: Array.from({ length: BEHAVIOUR_LIMITS.rules }, (_, i) => ({ name: `r${i}`, markdown: "x" })) }
    expect(() => planRuleSave(full, checkRule({ title: "One more", when: "w", steps: "s" }))).toThrow(expect.objectContaining({ code: "too_many_rules" }))
  })

  it("marks rules new or edited against the live version", () => {
    const live = base()
    const draft = planRuleToggle(planRuleSave(live, checkRule({ title: "New", when: "w", steps: "s" }))!.snapshot, "book-consultation", false)!.snapshot
    // The template placeholder (lead-capture, deferred) does nothing and is not listed.
    expect(rulesOf(draft, live).map((rule) => [rule.name, rule.status])).toEqual([["book-consultation", "edited"], ["new", "new"]])
  })

  it("does not count placeholders toward the rule limit", () => {
    const placeholders = Array.from({ length: 3 }, (_, i) => ({ name: `p${i}`, markdown: "Deferred", deferred: true }))
    const nearlyFull = { ...base(), skills: [...placeholders, ...Array.from({ length: 19 }, (_, i) => ({ name: `r${i}`, markdown: "x" }))] }
    expect(planRuleSave(nearlyFull, checkRule({ title: "Twentieth", when: "w", steps: "s" }))).not.toBeNull()
  })

  it("names rules from titles, Vietnamese included", () => {
    expect(ruleName("Không hứa ngày giao sách in", [])).toBe("khong-hua-ngay-giao-sach-in")
    expect(ruleName("!!!", ["rule"])).toBe("rule-2")
  })
})

describe("snapshot", () => {
  it("keeps the settings and the off switch through a read and a copy", () => {
    const edit = planRuleToggle(planSettings(base(), { tone: "warm" })!.snapshot, "book-consultation", false)!
    const read = asSnapshot(JSON.parse(JSON.stringify(edit.snapshot)))
    expect(read.behaviour?.tone).toBe("warm")
    expect(read.skills[0]!.off).toBe(true)
    expect(asSnapshot({ persona: "p", skills: [], brain_item_ids: [] }).behaviour).toBeUndefined()
  })

  it("counts a switched rule as a changed skill", () => {
    const after = planRuleToggle(base(), "book-consultation", false)!.snapshot
    expect(diffSnapshots(base(), after).skills_changed).toEqual(["book-consultation"])
  })
})

it("validates voice limits, reads older tones unchanged and compares personality edits in words", () => {
  const old = { ...DEFAULT_BEHAVIOUR, tone: "warm" as const, tone_note: "Take your time." }
  const personality = initialVoice(old.tone)
  for (const patch of [{ warmth: 101 }, { empathy: -1 }, { sales: 2.5 }, { preset: "Expert" }, { extra: 1 }, { emoji: "yes" }, { length: "Long" }]) {
    expect(() => checkSettings({ personality: { ...personality, ...patch } })).toThrow(BehaviourError)
  }
  const example = { visitor: "Hi", preferred: "Hello", avoid: "" }
  for (const examples of [[{ ...example, preferred: "  " }], Array(4).fill(example), [{ ...example, avoid: "a".repeat(241) }]]) {
    expect(() => checkSettings({ examples })).toThrow(BehaviourError)
  }
  expect(asSnapshot({ ...base(), behaviour: { ...old, personality: {} } }, "").behaviour).toEqual(old)
  const edit = planSettings({ ...base(), behaviour: old }, { personality, examples: [example] })!
  const read = asSnapshot(JSON.parse(JSON.stringify(edit.snapshot)), "").behaviour
  expect(read).toEqual({ ...old, personality, examples: [example] })
  expect(planSettings(base(), { examples: [] })).toBeNull()
  expect(planSettings(edit.snapshot, { tone: "professional" })?.snapshot.behaviour?.personality).toBeUndefined()
  expect(planSettings(edit.snapshot, { personality: { ...personality, warmth: 94, preset: "Custom" } })?.snapshot.behaviour?.tone).toBeNull()
  expect(diffBehaviour(old, read).map(change => change.after)).toEqual([expect.stringContaining("Warmth 95"), "Hi → Hello"])
})
