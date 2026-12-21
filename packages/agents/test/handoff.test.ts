import { describe, expect, it } from "vitest"
import { HUMAN_APPROVAL, handoffsFrom, hasHandoff, launchFlow, loadAgents } from "../src"
import { AGENT_IDS, HANDOFF_TARGETS, type AgentId } from "../src/schema"

// The book-launch flow from the issue: Scout/Ollie -> Inky -> Ollie review -> Bea -> you -> Zip.
const bookLaunchFlow: [string, string][] = [
  ["scout", "inky"],
  ["ollie", "inky"],
  ["inky", "ollie"],
  ["ollie", "bea"],
  ["bea", "human"],
  ["human", "zip"],
  ["coco", "human"],
  ["closer", "human"],
]

describe("hand-off graph", () => {
  it("matches the book-launch flow", () => {
    const edges = launchFlow()
    for (const [from, to] of bookLaunchFlow) {
      expect(
        edges.some((edge) => edge.from === from && edge.to === to),
        `missing hand-off ${from} -> ${to}`,
      ).toBe(true)
    }
  })

  it("runs the review loop Inky -> Ollie and back", () => {
    expect(hasHandoff("inky", "ollie")).toBe(true)
    expect(hasHandoff("ollie", "inky")).toBe(true)
  })

  it("lets only Sonny's approval hand work to Zip", () => {
    expect(launchFlow().filter((edge) => edge.to === "zip")).toEqual([HUMAN_APPROVAL])
    expect(HUMAN_APPROVAL.from).toBe("human")
    expect(hasHandoff("bea", "zip")).toBe(false)
  })

  it("starts and ends every edge at a known agent, or at Sonny", () => {
    for (const edge of launchFlow()) {
      expect(edge.from === "human" || AGENT_IDS.includes(edge.from), `unknown from ${edge.from}`).toBe(true)
      expect(HANDOFF_TARGETS.includes(edge.to), `unknown to ${edge.to}`).toBe(true)
      expect(edge.from, `${edge.from} hands work to itself`).not.toBe(edge.to)
      expect(edge.when.length, `${edge.from} -> ${edge.to} needs a reason`).toBeGreaterThanOrEqual(3)
    }
  })

  it("never has a definition hand work to itself", () => {
    for (const definition of loadAgents()) {
      for (const rule of definition.handoffs) {
        expect(rule.to, `${definition.id} hands work to itself`).not.toBe(definition.id)
      }
    }
  })

  it("returns only that agent's links from handoffsFrom", () => {
    const fromInky = handoffsFrom("inky")
    expect(fromInky.length).toBeGreaterThanOrEqual(1)
    for (const edge of fromInky) expect(edge.from).toBe("inky")
    expect(fromInky.some((edge) => edge.to === "ollie")).toBe(true)
    expect(() => handoffsFrom("nobody" as AgentId)).toThrow(/unknown agent/)
  })
})
