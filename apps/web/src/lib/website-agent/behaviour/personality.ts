import { z } from "zod"

export const traits = [
  ["warmth", "Warmth", "Reserved", "Welcoming"],
  ["humor", "Humor", "Serious", "Playful"],
  ["empathy", "Empathy", "Matter-of-fact", "Reassuring"],
  ["formality", "Formality", "Casual", "Formal"],
  ["proactiveness", "Proactiveness", "Answer only", "Suggest next steps"],
  ["sales", "Sales pressure", "No pitch", "Direct invitation"],
] as const

export const switches = [
  ["matchTone", "Match visitor tone"],
  ["emoji", "Allow emoji"],
  ["vary", "Avoid repetition"],
] as const

function levels(warmth: number, humor: number, empathy: number, formality: number, proactiveness: number, sales: number) {
  return { warmth, humor, empathy, formality, proactiveness, sales }
}

export const presets = {
  Friendly: levels(80, 35, 65, 25, 60, 25),
  Professional: levels(40, 5, 50, 90, 55, 20),
  Witty: levels(70, 85, 55, 20, 65, 30),
  Empathetic: levels(90, 10, 95, 35, 40, 5),
  Expert: levels(45, 10, 45, 75, 80, 15),
  Warm: levels(95, 20, 80, 30, 50, 10),
}

export function presetFor(values: ReturnType<typeof levels>) {
  const names = Object.keys(presets) as (keyof typeof presets)[]
  return names.find(name => traits.every(([key]) => presets[name][key] === values[key])) ?? "Custom"
}

const score = z.number().int().min(0).max(100)
export const personalitySchema = z.strictObject({
  preset: z.enum(["Friendly", "Professional", "Witty", "Empathetic", "Expert", "Warm", "Custom"]),
  warmth: score, humor: score, empathy: score, formality: score, proactiveness: score, sales: score,
  matchTone: z.boolean(), emoji: z.boolean(), vary: z.boolean(),
  length: z.enum(["Brief", "Balanced", "Detailed"]),
}).refine(({ preset, ...values }) => preset === "Custom" || traits.every(([key]) => presets[preset][key] === values[key]))
  .transform(value => ({ ...value, preset: presetFor(value) }))

export const exampleLimit = 3
export const exampleChars = 240
const phrase = z.string().trim().max(exampleChars)
export const examplesSchema = z.array(z.strictObject({
  visitor: phrase.min(1), preferred: phrase.min(1), avoid: phrase,
})).max(exampleLimit)
export type Example = z.infer<typeof examplesSchema>[number]
export type Personality = z.infer<typeof personalitySchema>

export function initialVoice(tone: string | null): Personality {
  const preset = tone === "professional" ? "Professional" : tone === "warm" ? "Warm" : "Friendly"
  return { preset, ...presets[preset], matchTone: true, emoji: false, vary: true, length: "Balanced" }
}

export function describeVoice(p: Personality) {
  return [p.preset, ...traits.map(([key, label]) => label + " " + p[key]),
    ...switches.map(([key, label]) => label + (p[key] ? " on" : " off")), p.length + " replies"].join(" · ")
}
