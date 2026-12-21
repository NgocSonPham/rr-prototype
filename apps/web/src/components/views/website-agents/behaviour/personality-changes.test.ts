import { expect, it } from "vitest"
import { initialVoice, personalitySchema, presetFor, presets, traits } from "../../../../lib/website-agent/behaviour/personality"
import { DEFAULT_BEHAVIOUR } from "../../../../lib/website-agent/behaviour/types"
import { changes } from "./personality-changes"

it("derives the preset from all six scores, including older Custom records", () => {
  for (const [preset, scores] of Object.entries(presets)) {
    const voice = { ...initialVoice(null), ...scores, emoji: true, preset: "Custom" }
    expect(personalitySchema.parse(voice)).toEqual({ ...voice, preset })
    for (const [key] of traits) expect(presetFor({ ...scores, [key]: scores[key] + 1 })).toBe("Custom")
  }
})

it("treats legacy selections, trimmed text and empty examples as unchanged", () => {
  for (const tone of [null, "professional", "warm", "friendly"] as const) {
    const base = { ...DEFAULT_BEHAVIOUR, tone }
    expect(changes(base, { personality: initialVoice(tone), examples: [], language: "match", tone_note: "  " })).toEqual({})
    expect(changes(base, { tone_note: "  " }, true)).toEqual({ tone_note: "  " })
  }
})

it("compares edits to the last acknowledged snapshot after an in-flight change", () => {
  const original = initialVoice("warm")
  const saved = { ...DEFAULT_BEHAVIOUR, personality: original, tone_note: "Short" }
  const edit = { personality: { ...original, length: "Detailed" as const, emoji: true } }
  expect(changes(saved, { ...edit, tone_note: "Short " })).toEqual(edit)
  const after = { ...saved, ...edit }
  expect(changes(after, edit)).toEqual({})
  expect(changes(after, { personality: original })).toEqual({ personality: original })
})
