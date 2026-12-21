import { describe, expect, it } from "vitest"
import { MAX_FILES, fileStem, importCategory, importDuplicates, importRemovals, importSummary, pickedBundle, planJobs } from "./logic"

const file = (name: string, size = 10) => new File([new Uint8Array(size)], name)

describe("planJobs", () => {
  it("reads every importable file", () => {
    const plan = planJobs([file("a.md"), file("b.pdf")])
    expect("jobs" in plan && plan.jobs.map((job) => [job.name, job.status])).toEqual([["a.md", "waiting"], ["b.pdf", "waiting"]])
  })

  it("lists a bad file among good ones as failed instead of stopping the import", () => {
    const plan = planJobs([file("a.md"), file("b.json")])
    expect("jobs" in plan && plan.jobs.map((job) => [job.name, job.status, job.message ?? ""])).toEqual([
      ["a.md", "waiting", ""],
      ["b.json", "failed", "Only .md, .txt, .pdf and .docx files can be imported."],
    ])
  })

  it("gives the reason when no file can be read", () => {
    expect(planJobs([file("a.json")])).toEqual({ error: "Only .md, .txt, .pdf and .docx files can be imported." })
    expect(planJobs([file("a.json"), file("b.md", 0)])).toEqual({
      error: "a.json: Only .md, .txt, .pdf and .docx files can be imported. b.md: The file is empty.",
    })
  })

  it("takes at most ten files at a time", () => {
    expect(planJobs(Array.from({ length: MAX_FILES + 1 }, (_, i) => file(`${i}.md`)))).toEqual({ error: "Choose up to 10 files at a time." })
  })
})

describe("importCategory", () => {
  const cats = [{ id: "c-qa", name: "Q&A" }, { id: "c-notes", name: "Notes" }]
  it("files by kind, and pages and other kinds under Notes", () => {
    expect(importCategory("faq", cats)).toBe("c-qa")
    expect(importCategory("page", cats)).toBe("c-notes")
    expect(importCategory("policy", cats)).toBe("c-notes")
    expect(importCategory("page", [])).toBeNull()
  })
})

describe("importDuplicates", () => {
  it("tells a repeat from a newer version, ignoring case, accents and spacing", () => {
    const found = importDuplicates(
      [
        { key: "a", title: "Giá  sách?", body: "12 USD" },
        { key: "b", title: "When is it out?", body: "Out 23 February 2027." },
        { key: "c", title: "New one", body: "x" },
        { key: "d", title: "new ONE", body: "y" },
        { key: "e", title: "Gone", body: "z" },
      ],
      [
        { id: "1", title: "gia sach?", body: "12   USD", status: "unchanged" },
        { id: "2", title: "When is it out?", body: "Out in 2026.", status: "edited" },
        { id: "3", title: "Gone", body: "z", status: "deleted" },
      ],
    )
    expect([...found]).toEqual([
      ["a", { state: "same", id: "1" }],
      ["b", { state: "update", id: "2" }],
      ["d", { state: "repeated" }],
    ])
  })
})

describe("importSummary", () => {
  it("says what went where", () => {
    expect(importSummary(12, 2, 4, 14)).toBe("Added to the draft: 12 items, 2 updates, 4 rules and 14 tests.")
    expect(importSummary(1, 0, 0, 0)).toBe("Added to the draft: 1 item.")
    expect(importSummary(0, 0, -1, 0)).toBe("Nothing new to add.")
    expect(importSummary(30, 0, 9, 0, 18)).toBe("Added to the draft: 30 items and 9 rules. Removed 18 old items.")
    expect(importSummary(0, 0, 0, 0, 1)).toBe("Nothing new to add. Removed 1 old item.")
  })
})

describe("pickedBundle", () => {
  it("sends a .json file alone to the bundle import", () => {
    const bundle = file("iki-pack.JSON")
    expect(pickedBundle([bundle])).toEqual({ bundle })
  })

  it("asks for a bundle on its own when other files come with it", () => {
    expect(pickedBundle([file("a.json"), file("b.docx")])).toEqual({ error: "Import a .json bundle on its own, without other files." })
  })

  it("leaves documents to the file import", () => {
    expect(pickedBundle([file("a.md"), file("b.docx")])).toBeNull()
  })
})

describe("fileStem", () => {
  it("reads versions of one file as the same file", () => {
    const stem = fileStem("WorkOptional Knowledge Pack V2.docx")
    expect(stem).toBe("workoptional knowledge pack")
    for (const name of ["workoptional_knowledge_pack_v3 (1).docx", "WorkOptional Knowledge Pack v3.1 final.pdf", "WorkOptional-Knowledge-Pack-version 4.md", "WorkOptional Knowledge Pack 2026-12-14.docx", "261214 WorkOptional Knowledge Pack V3.docx"]) {
      expect(fileStem(name)).toBe(stem)
    }
  })
  it("keeps other files apart", () => {
    expect(fileStem("Pricing.md")).not.toBe(fileStem("Policies.md"))
    expect(fileStem("Revolver.md")).toBe("revolver")
  })
})

describe("importRemovals", () => {
  const item = (id: string, source: string, status: "new" | "deleted" | "unchanged" = "unchanged") =>
    ({ id, title: `Item ${id}`, body: `Body ${id}`, status, source: source as `import:${string}` })
  const OLD = "11111111-1111-4111-8111-111111111111"
  const OTHER = "22222222-2222-4222-8222-222222222222"
  const NEW = "33333333-3333-4333-8333-333333333333"
  const history = [
    { id: OLD, file_name: "Pack V2.docx", status: "accepted" as const },
    { id: OTHER, file_name: "Prices.md", status: "accepted" as const },
    { id: NEW, file_name: "Pack V3.docx", status: "ready" as const },
  ]
  const items = [item("a", `import:${OLD}`), item("b", `import:${OLD}`), item("c", `import:${OLD}`, "deleted"), item("d", `import:${OTHER}`), item("e", "manual")]
  const current = [{ id: NEW, file_name: "Pack V3.docx" }]

  it("takes away what the earlier copy of the same file added and this one no longer has", () => {
    const removals = importRemovals({ current, history, items, kept: new Set(["b"]), replaceAll: false })
    expect(removals.map((removal) => [removal.id, removal.from])).toEqual([["a", "Pack V2.docx"]])
  })

  it("replace all takes every other item and the rules this import does not write", () => {
    const removals = importRemovals({
      current, history, items, kept: new Set(["b"]), replaceAll: true,
      rules: [{ name: "r1", title: "Pricing", summary: "" }, { name: "r2", title: "Tone", summary: "" }],
      newRules: ["  TONE "],
    })
    expect(removals.map((removal) => removal.key)).toEqual(["item/a", "item/d", "item/e", "rule/r1"])
    expect(removals.find((removal) => removal.id === "d")?.from).toBeNull()
  })

  it("an upload that was never accepted takes nothing away", () => {
    const removals = importRemovals({ current, history: history.map((upload) => ({ ...upload, status: "discarded" as const })), items, kept: new Set(), replaceAll: false })
    expect(removals).toEqual([])
  })
})
