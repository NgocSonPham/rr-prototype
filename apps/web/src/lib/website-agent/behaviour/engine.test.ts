import { initialVoice } from "./personality"
// The reply engine reads what the Behaviour tab writes: off rules are left
// out, tone, language and handoff wording reach the prompt, and extra
// always-ask topics are handed to a person.
import { describe, expect, it } from "vitest"
import type { LlmUsage } from "@rr/llm"
import { buildMessages } from "../prompt"
import { runTurn } from "../reply"
import { loadVersionContext, type Client } from "../store"
import type { AgentModelRequest, TurnInput } from "../types"
import { DEFAULT_BEHAVIOUR, type Behaviour } from "./types"

const usage: LlmUsage = { promptTokens: 10, completionTokens: 5, totalTokens: 15, costUsd: 0.001 }
const limits = { checkLimits: async () => ({ ok: true }), checkDailyCost: async () => ({ ok: true as const, day: "2026-12-13" }), recordCost: async () => {} }

const input = (behaviour: Partial<Behaviour>, question = "How much is the book?"): TurnInput => ({
  question,
  history: [],
  persona: "You are the WorkOptional consultant.",
  skills: [],
  versionNumber: 4,
  items: [],
  behaviour: { ...DEFAULT_BEHAVIOUR, ...behaviour },
  alwaysAsk: behaviour.always_ask,
})

const system = (turn: TurnInput) => String(buildMessages(turn, [])[0]!.content)

describe("engine reads the Behaviour tab", () => {
  it("loads settings and only the rules that are on from the version", async () => {
    const context = await loadVersionContext({} as Client, { workspaceId: "w", agentId: "a" }, {
      number: 4,
      snapshot: {
        persona: "Persona",
        brain_item_ids: [],
        skills: [
          { name: "short-replies", markdown: "Keep it short." },
          { name: "no-delivery-dates", markdown: "Never promise a print delivery date.", off: true },
          { name: "lead-capture", markdown: "Deferred.", deferred: true },
        ],
        behaviour: { ...DEFAULT_BEHAVIOUR, tone: "warm", always_ask: ["wholesale"] },
      },
    })
    expect(context.skills).toEqual(["short-replies\nKeep it short."])
    expect(context.behaviour?.tone).toBe("warm")
    expect(context.alwaysAsk).toEqual(["wholesale"])
  })

  it("puts the tone, the owner's note and the handoff wording in the prompt", () => {
    const prompt = system(input({ tone: "professional", tone_note: "Say  “we” for the team.", handoff_message: "I'll pass this to the WorkOptional team." }))
    expect(prompt).toContain("## Tone")
    expect(prompt).toContain("Professional: polite, clear and precise")
    expect(prompt).toContain("The owner adds: Say “we” for the team.")
    expect(prompt).toContain("Only for an actual handoff, adapt this wording to the reply language and contact restrictions: “I'll pass this to the WorkOptional team.”")
    expect(prompt.indexOf("## Persona")).toBeLessThan(prompt.indexOf("## Tone"))
  })

  it("leaves the prompt as before with default settings", () => {
    const plain: TurnInput = { ...input({}), behaviour: undefined }
    expect(system(input({}))).toBe(system(plain))
  })

  it("asks one question first when the owner chose it", () => {
    expect(system(input({ when_unsure: "clarify_first" }))).toContain("prefers one clarifying question first")
    expect(system(input({}))).not.toContain("clarifying question first")
  })

  it("answers in a fixed language whatever the visitor writes", () => {
    expect(system(input({}))).toContain("- Reply in English.")
    expect(system(input({ language: "vi" }))).toContain("- Reply in Vietnamese.")
  })

  it("hands an extra always-ask topic to a person", async () => {
    const requests: AgentModelRequest[] = []
    const result = await runTurn(input({ always_ask: ["wholesale"] }, "Can I get a wholesale price?"), {
      limits,
      onLog: () => {},
      model: async (request) => {
        requests.push(request)
        return { json: { action: "answer", reply: "Sure, wholesale is $10.", cited_ids: [], confidence: 0.9, outcome: "answered", next_step: "none" }, usage, model: "m", attempts: 1 }
      },
    })
    expect(String(requests[0]!.messages[0]!.content)).toContain("wholesale")
    expect(result.text).not.toContain("$10")
    expect(result.needsPerson).toBe(true)
  })
})

it("uses the voice only for wording", () => {
  const personality = { ...initialVoice("friendly"), preset: "Custom" as const, humor: 0, emoji: true, matchTone: false, vary: false, length: "Brief" as const }
  const turn = input({ personality, examples: [{ visitor: "Hello", preferred: "Welcome", avoid: "Yo" }] })
  const prompt = system(turn)
  for (const text of ["Warmth 80", "Humor 0", "Empathy 65", "Formality 25", "Proactiveness 60", "Sales pressure 25",
    "No jokes", "occasional emoji", "consistent voice", "Consistent phrasing", "one concise sentence", "Style samples only", '"avoid":"Yo"']) {
    expect(prompt).toContain(text)
  }
  expect(prompt.indexOf("Welcome")).toBeLessThan(prompt.indexOf("## Sources"))
  expect(prompt).toContain("one to three sentences")
  expect(prompt).not.toContain("Speak as iki")
})
