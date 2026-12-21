import { describe, expect, it } from "vitest"
import { agent, loadAgents, requiresApproval, validateTurn } from "../src"
import { TurnResultSchema } from "../src/schema"

describe("turn contract", () => {
  it("ends a turn with exactly one of done, handoff or ask_human", () => {
    expect(TurnResultSchema.safeParse({ type: "done", summary: "12 drafts saved" }).success).toBe(true)
    expect(TurnResultSchema.safeParse({ type: "handoff", to: "ollie", note: "please review" }).success).toBe(true)
    expect(
      TurnResultSchema.safeParse({ type: "ask_human", question: "Use the quote?", options: ["Yes", "No"] }).success,
    ).toBe(true)

    expect(TurnResultSchema.safeParse({}).success, "no ending").toBe(false)
    expect(TurnResultSchema.safeParse({ type: "continue" }).success, "unknown ending").toBe(false)
    expect(TurnResultSchema.safeParse({ type: "done", summary: "x", to: "ollie" }).success, "two endings").toBe(false)
    expect(TurnResultSchema.safeParse({ type: "handoff", to: "ollie" }).success, "hand-off without a note").toBe(false)
  })

  it("allows only hand-offs that are in the graph", () => {
    expect(validateTurn("inky", { type: "handoff", to: "ollie", note: "review please" }).type).toBe("handoff")
    expect(validateTurn("chief", { type: "handoff", to: "scout", note: "research" }).type).toBe("handoff")
    expect(validateTurn("coco", { type: "handoff", to: "human", note: "off-template reply" }).type).toBe("handoff")

    // Inky never publishes, and only Sonny hands work to Zip.
    expect(() => validateTurn("inky", { type: "handoff", to: "zip", note: "publish it" })).toThrow(
      /inky may not hand off to zip/,
    )
    // Ollie has no line to Sonny in the launch flow.
    expect(() => validateTurn("ollie", { type: "handoff", to: "human", note: "taste call" })).toThrow(
      /ollie may not hand off to human/,
    )
    // A malformed result never reaches the orchestrator.
    expect(() => validateTurn("coco", { type: "done" })).toThrow(/summary/)
  })

  it("always accepts done and ask_human as endings", () => {
    for (const definition of loadAgents()) {
      expect(validateTurn(definition.id, { type: "done", summary: "finished" }).type).toBe("done")
      expect(validateTurn(definition.id, { type: "ask_human", question: "Go?", options: ["Yes", "No"] }).type).toBe(
        "ask_human",
      )
    }
  })
})

describe("approval rules", () => {
  it("lets Zip publish only approved posts", () => {
    for (const tool of ["facebook.page.post", "instagram.publish"]) {
      expect(requiresApproval("zip", tool), `${tool} must wait for Sonny`).toBe(true)
    }
    for (const definition of loadAgents()) {
      for (const tool of definition.tools) {
        if (/\.(post|publish)$/.test(tool)) {
          expect(requiresApproval(definition.id, tool), `${definition.id} could publish with ${tool} unapproved`).toBe(true)
        }
      }
    }
    expect(requiresApproval("bea", "schedule.write"), "scheduling alone is not publishing").toBe(false)
  })

  it("sends Coco's off-template replies to approval", () => {
    expect(requiresApproval("coco", "reply.off_template")).toBe(true)
    expect(agent("coco").instructions).toMatch(/off-template/i)
  })

  it("lets only the Chief create tasks", () => {
    const creators = loadAgents()
      .filter((definition) => definition.tools.includes("tasks.create"))
      .map((definition) => definition.id)
    expect(creators).toEqual(["chief"])
    expect(agent("chief").instructions).toMatch(/only agent who creates tasks/i)
  })
})
