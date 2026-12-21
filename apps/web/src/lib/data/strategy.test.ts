import { describe, expect, it } from "vitest"
import { parseStrategy, platformStatus } from "./strategy"

const plan = {
  title: "t",
  strategy: {
    headline: "h",
    funnel: [{ stage: "Reach", target: "100k", how: "posts" }],
    segments: [{ name: "B", who: "w", priority: 2, where: [{ platform: "x", place: "#ai", url: "javascript:x" }] }, { name: "A", who: "w", priority: 1, where: [] }],
    platforms: [{ id: "facebook", role: "r" }, { id: "instagram", role: "r" }, { id: "x", role: "r", phase: "later" }, { id: "", role: "bad" }],
  },
}

describe("strategy", () => {
  it("parses a plan body, orders segments and drops unsafe links and empty platforms", () => {
    const s = parseStrategy(JSON.stringify(plan))!
    expect(s.segments.map((x) => x.name)).toEqual(["A", "B"])
    expect(s.segments[1]!.where[0]!.url).toBeUndefined()
    expect(s.platforms.map((p) => p.id)).toEqual(["facebook", "instagram", "x"])
  })
  it("marks platforms connected, missing (suggest connecting) or later", () => {
    const s = parseStrategy(plan)!
    expect(s.platforms.map((p) => platformStatus(p, ["facebook"]))).toEqual(["connected", "missing", "later"])
  })
  it("is null for plans without a strategy", () => {
    expect(parseStrategy({ title: "t" })).toBeNull()
    expect(parseStrategy("not json")).toBeNull()
  })
})
