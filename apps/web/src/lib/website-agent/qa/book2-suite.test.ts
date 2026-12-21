import { readFile } from "node:fs/promises"
import { describe, expect, it } from "vitest"
import {
  BOOK2_CASES, BOOK2_SCENARIOS, BOOK2_SOURCE_TITLES, expectedSourceTitles,
} from "./book2-suite"
import { questionKey } from "./book2-eval"

describe("Book 2 acceptance catalogue (#257)", () => {
  it("is the exact authored 38 EN/VI answer cases", async () => {
    const authored = JSON.parse(await readFile(
      new URL("../../../../../../scripts/demo/iki-book2/answer-cases.json", import.meta.url), "utf8",
    ))
    expect(BOOK2_CASES).toEqual(authored)
    expect(BOOK2_CASES).toHaveLength(38)
    expect(new Set(BOOK2_CASES.map(({ id }) => id)).size).toBe(38)
    expect(BOOK2_CASES.filter(({ language }) => language === "en")).toHaveLength(20)
    expect(BOOK2_CASES.filter(({ language }) => language === "vi")).toHaveLength(18)
  })

  it("keeps every case's expected source behind a known brain key", () => {
    for (const item of BOOK2_CASES) {
      expect(item.brain.length, item.id).toBeGreaterThan(0)
      expect(expectedSourceTitles(item.brain).length, item.id).toBeGreaterThan(0)
      for (const key of item.brain) expect(BOOK2_SOURCE_TITLES[key], `${item.id}: ${key}`).toBeTruthy()
    }
  })

  it("has bounded scenarios whose questions map to exactly one case or step", () => {
    const all = [
      ...BOOK2_CASES.map(({ id, question }) => ({ id, question })),
      ...BOOK2_SCENARIOS.flatMap(({ steps }) => steps.map(({ id, question }) => ({ id, question }))),
    ]
    const keys = all.map(({ question }) => questionKey(question))
    expect(new Set(keys).size, "duplicate question would make a saved turn ambiguous").toBe(keys.length)
    expect(new Set(all.map(({ id }) => id)).size).toBe(all.length)
    for (const scenario of BOOK2_SCENARIOS) {
      expect(scenario.steps.length, scenario.id).toBeGreaterThan(0)
      expect(scenario.steps.length, scenario.id).toBeLessThanOrEqual(20)
      for (const step of scenario.steps) expect(step.actions.length, step.id).toBeGreaterThan(0)
    }
  })

  it("covers the Sonny conversation acceptance in EN and VI without exact-wording expectations", () => {
    const ids = new Set(BOOK2_SCENARIOS.flatMap(({ steps }) => steps.map(({ id }) => id)))
    for (const id of [
      "ref-en-1", "ref-en-2", "ref-vi-1", "ref-vi-2", "nen-vi-1", "nen-vi-2",
      "amb-3", "fresh-en-1", "fresh-vi-1",
      "math-en-1", "math-vi-1", "zalo-en-1", "zalo-vi-1",
      "nc-en-1", "nc-vi-1", "info-en-1", "info-vi-1",
      "st-en-1", "st-en-2", "st-en-3", "st-en-4", "st-vi-1", "st-vi-2", "st-vi-3",
    ]) expect(ids.has(id), id).toBe(true)
    const conversation = new Set([
      "referral-en", "referral-vi", "referral-vi-nen-doc", "ambiguity", "thread-en", "thread-vi",
      "small-talk-en", "small-talk-vi", "arithmetic", "unknown-contact",
      "no-context-en", "no-context-vi", "unknown-fact",
    ])
    for (const scenario of BOOK2_SCENARIOS.filter(({ id }) => conversation.has(id))) {
      for (const step of scenario.steps) expect(step.includes, `${step.id} must not require exact wording`).toBeUndefined()
    }
  })

})