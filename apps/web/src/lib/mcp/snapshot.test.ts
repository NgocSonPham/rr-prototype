import { describe, expect, it } from "vitest"
import { asSnapshot, diffSnapshots, emptySnapshot, itemSummary, putBrainId, putSkill, removeBrainIds } from "./snapshot"

const live = {
  persona: "Live voice",
  skills: [
    { name: "pricing", markdown: "# Pricing" },
    { name: "hours", markdown: "# Hours" },
  ],
  brain_item_ids: ["a", "b"],
}

describe("asSnapshot", () => {
  it("normalises a stored snapshot and drops junk", () => {
    expect(
      asSnapshot({
        persona: "Voice",
        skills: [{ name: "pricing", markdown: "# Pricing" }, { name: "old", body: "# Old" }, "seeded", { markdown: "x" }],
        brain_item_ids: ["a", "a", 3, "b"],
      }),
    ).toEqual({
      persona: "Voice",
      skills: [
        { name: "pricing", markdown: "# Pricing" },
        { name: "old", markdown: "# Old" },
        { name: "seeded", markdown: "" },
      ],
      brain_item_ids: ["a", "b"],
    })
  })

  it("uses the fallback persona for an empty value", () => {
    expect(asSnapshot(null, "Agent persona")).toEqual(emptySnapshot("Agent persona"))
  })
})

describe("putSkill", () => {
  it("replaces in place and reports added vs updated", () => {
    const snapshot = { ...live, skills: [...live.skills], brain_item_ids: [...live.brain_item_ids] }
    expect(putSkill(snapshot, { name: "pricing", markdown: "# New pricing" })).toBe("updated")
    expect(snapshot.skills[0]).toEqual({ name: "pricing", markdown: "# New pricing" })
    expect(putSkill(snapshot, { name: "returns", markdown: "# Returns" })).toBe("added")
    expect(snapshot.skills.map((skill) => skill.name)).toEqual(["pricing", "hours", "returns"])
  })
})

describe("putBrainId", () => {
  it("replaces an old id in place", () => {
    const snapshot = emptySnapshot()
    snapshot.brain_item_ids = ["a", "b"]
    putBrainId(snapshot, "c", "b")
    expect(snapshot.brain_item_ids).toEqual(["a", "c"])
  })

  it("appends a new id once", () => {
    const snapshot = emptySnapshot()
    putBrainId(snapshot, "a")
    putBrainId(snapshot, "a")
    expect(snapshot.brain_item_ids).toEqual(["a"])
  })
})

describe("removeBrainIds", () => {
  it("removes what is present and reports the rest as missing", () => {
    const snapshot = emptySnapshot()
    snapshot.brain_item_ids = ["a", "b"]
    expect(removeBrainIds(snapshot, ["a", "z"])).toEqual({ removed: ["a"], missing: ["z"] })
    expect(snapshot.brain_item_ids).toEqual(["b"])
  })
})

describe("diffSnapshots", () => {
  it("lists persona, skill and brain changes against live", () => {
    const draft = {
      persona: "New voice",
      skills: [
        { name: "pricing", markdown: "# New pricing" },
        { name: "hours", markdown: "# Hours" },
        { name: "returns", markdown: "# Returns" },
      ],
      brain_item_ids: ["b", "c"],
    }
    expect(diffSnapshots(live, draft)).toEqual({
      persona_changed: true,
      skills_added: ["returns"],
      skills_removed: [],
      skills_changed: ["pricing"],
      brain_added: ["c"],
      brain_changed: [],
      brain_removed: ["a"],
    })
  })

  it("treats skills removed from the draft as removed", () => {
    const draft = { persona: live.persona, skills: [live.skills[0]], brain_item_ids: [...live.brain_item_ids] }
    expect(diffSnapshots(live, draft).skills_removed).toEqual(["hours"])
  })

  it("reports no change for an equal snapshot", () => {
    expect(diffSnapshots(live, structuredClone(live))).toEqual({
      persona_changed: false,
      skills_added: [],
      skills_removed: [],
      skills_changed: [],
      brain_added: [],
      brain_changed: [],
      brain_removed: [],
    })
  })

  it("pairs revisions through their lineage even if both sides were edited", () => {
    const draft = { ...live, brain_item_ids: ["b-revision", "c"] }
    const original = { website_lineage_id: "root", title: "Book price", body: "Costs $19.", kind: "fact", status: "active", tags: [], asks: [] }
    const revisions = new Map([["b", original], ["b-revision", { ...original, body: "Costs $25." }]])
    expect(diffSnapshots(live, draft, revisions)).toMatchObject({
      brain_added: ["c"],
      brain_changed: [{ before_id: "b", after_id: "b-revision" }],
      brain_removed: ["a"],
    })
    revisions.set("b-revision", original)
    expect(diffSnapshots(live, draft, revisions).brain_changed).toEqual([])
  })
})

describe("itemSummary", () => {
  it("strips frontmatter, collapses whitespace and truncates", () => {
    expect(itemSummary("---\nname: hours\n---\nOpen  9–5\nevery day.", 40)).toBe("Open 9–5 every day.")
    expect(itemSummary("a".repeat(60), 10)).toBe("aaaaaaaaa…")
  })
})
