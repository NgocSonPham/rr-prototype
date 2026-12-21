import { personalitySchema, examplesSchema, type Personality, type Example } from "./personality"

// The Behaviour tab's settings, stored in the version snapshot next to the
// persona and skills (`snapshot.behaviour`), so they are drafted, published,
// restored and compared like the rest of a version. The reply engine reads
// them from the version it answers with (store.ts → prompt.ts).

export const TONES = ["friendly", "professional", "warm"] as const
export type Tone = (typeof TONES)[number]

/** "match" answers in the visitor's language (English or Vietnamese). */
export const REPLY_LANGUAGES = ["match", "en", "vi"] as const
export type ReplyLanguageSetting = (typeof REPLY_LANGUAGES)[number]

/** What the assistant does when the sources do not answer a question. */
export const WHEN_UNSURE = ["offer_contact", "clarify_first"] as const
export type WhenUnsure = (typeof WHEN_UNSURE)[number]

export type Behaviour = {
  personality?: Personality
  examples?: Example[]
  tone: Tone | null
  tone_note: string
  language: ReplyLanguageSetting
  /** Extra topics always handed to a person, beyond the built-in ones. */
  always_ask: string[]
  when_unsure: WhenUnsure
  /** What the assistant tells the visitor when it offers the email form or hands off. */
  handoff_message: string
}

export const DEFAULT_BEHAVIOUR: Behaviour = {
  tone: null,
  tone_note: "",
  language: "match",
  always_ask: [],
  when_unsure: "offer_contact",
  handoff_message: "",
}

export const BEHAVIOUR_LIMITS = {
  toneNote: 500,
  topic: 60,
  topics: 12,
  handoffMessage: 300,
  ruleTitle: 80,
  ruleWhen: 500,
  ruleSteps: 2000,
  ruleMarkdown: 8000,
  rules: 40,
} as const

/**
 * Topics the engine always hands to a person (prompt.ts ALWAYS_ASK and the
 * bulk-order rule). Shown as fixed chips: they cannot be switched off.
 */
export const BUILT_IN_TOPICS = ["Refunds and returns", "Price promises and discounts", "Complaints", "Custom orders", "Bulk or company orders"] as const

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T => typeof value === "string" && (list as readonly string[]).includes(value)

/** Topics trimmed, without blanks, built-ins or case-insensitive repeats. */
export function cleanTopics(values: readonly unknown[]): string[] {
  const seen = new Set<string>(BUILT_IN_TOPICS.map((topic) => topic.toLowerCase()))
  const topics: string[] = []
  for (const value of values) {
    if (typeof value !== "string") continue
    const topic = value.replace(/\s+/g, " ").trim()
    const key = topic.toLowerCase()
    if (!topic || seen.has(key)) continue
    seen.add(key)
    topics.push(topic)
  }
  return topics
}

/** Read `snapshot.behaviour` defensively; undefined when the version has none. */
export function readBehaviour(value: unknown): Behaviour | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined
  const raw = value as Record<string, unknown>
  const personality = personalitySchema.safeParse(raw.personality)
  const examples = examplesSchema.safeParse(raw.examples)
  return {
    ...(personality.success && { personality: personality.data }),
    ...(examples.success && { examples: examples.data }),
    tone: isOneOf(TONES, raw.tone) ? raw.tone : null,
    tone_note: typeof raw.tone_note === "string" ? raw.tone_note : "",
    language: isOneOf(REPLY_LANGUAGES, raw.language) ? raw.language : "match",
    always_ask: Array.isArray(raw.always_ask) ? cleanTopics(raw.always_ask).slice(0, BEHAVIOUR_LIMITS.topics) : [],
    when_unsure: isOneOf(WHEN_UNSURE, raw.when_unsure) ? raw.when_unsure : "offer_contact",
    handoff_message: typeof raw.handoff_message === "string" ? raw.handoff_message : "",
  }
}

/** The settings with defaults filled in. */
export function behaviourOf(value: Behaviour | undefined): Behaviour {
  return value ? { ...value, always_ask: [...value.always_ask] } : { ...DEFAULT_BEHAVIOUR, always_ask: [] }
}
