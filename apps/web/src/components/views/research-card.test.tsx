import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { ResearchCard } from "./research-card"
import { parseResearch } from "../../lib/data/research"

const research = parseResearch(
  JSON.stringify({
    summary: "Start with burned F0 investors.",
    segments: [
      {
        name: "Burned F0 investors",
        description: "Office workers who lost money in 2022",
        language: "Vietnamese",
        job: "When the market drops, I want a rule.",
        pains: [{ text: "Panic-selling", quote: "bán sạch đúng đáy", source: "https://voz.vn/t/1" }],
        objections: [],
        where: [{ name: "voz F17", url: "https://voz.vn/f/17" }],
        hook: "Năm 2022 tôi bán sạch danh mục.",
        proof: "30 years of investing",
      },
      { name: "Second", description: "d", language: "English", job: "", pains: [], objections: [], where: [], hook: "", proof: "" },
    ],
    queries: [{ query: "mất tiền chứng khoán", results: 10 }],
    sources: [{ url: "https://voz.vn/t/1", title: "t" }],
    gaps: ["No group sizes"],
  }),
)!

describe("ResearchCard", () => {
  it("shows the segments with language, the first opened with its quotes and links", () => {
    const html = renderToStaticMarkup(<ResearchCard research={research} answered={false} onSend={() => {}} />)
    expect(html).toContain("2 segments")
    expect(html).toContain("1 searches · 1 sources quoted")
    expect(html).toContain("Vietnamese")
    expect(html).toContain("bán sạch đúng đáy")
    expect(html).toContain("voz.vn/t/1")
    expect(html).toContain("Looks right, plan it")
    expect(html).toContain("No group sizes")
  })

  it("is read-only once reviewed", () => {
    const html = renderToStaticMarkup(<ResearchCard research={research} answered onSend={() => {}} />)
    expect(html).not.toContain("Looks right, plan it")
    expect(html).toContain("Reviewed")
  })

  it("parseResearch ignores bodies that are not research", () => {
    expect(parseResearch("hello")).toBeNull()
    expect(parseResearch('{"x":1}')).toBeNull()
  })
})
