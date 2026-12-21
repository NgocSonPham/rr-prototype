import { describe, expect, it } from "vitest"
import { classify, tagsOf } from "./assets"
import { redirectHiddenHash, releaseView } from "./release"

describe("asset catalog", () => {
  it.each([
    ["Primary LOGO.svg", "image/svg+xml", "Logo"],
    ["product-12.jpeg", "image/jpeg", "Product"],
    ["Team.webp", "image/webp", "Team"],
    ["film.mp4", "video/mp4", "Video"],
    ["Brief.pdf", "application/pdf", "Document"],
    ["profile.json", "application/json", null],
    ["cover.png", "text/html", null],
    ["source.html", "text/html", null],
    ["file.constructor", "application/pdf", null],
  ])("classifies %s", (name, mime, category) => {
    expect(classify(name!, mime!)).toBe(category)
  })

  it("deduplicates and bounds tags", () => {
    expect(tagsOf(" Light, light, Launch ; ; NEW")).toEqual(["Light", "Launch", "NEW"])
    expect(tagsOf("x".repeat(100))[0]).toHaveLength(32)
    expect(tagsOf(Array.from({ length: 12 }, (_, i) => i).join(","))).toHaveLength(10)
  })

  for (const view of ["assets", "attached-assets", "company-assets"] as const) {
    it(`keeps #${view} in Full only`, () => {
      expect(releaseView(view, "all")).toBe(view)
      expect(redirectHiddenHash("#" + view, [view], "website-agents")).toBe("#website-agents")
    })
  }
})

it.each(["ttf", "otf", "woff", "woff2"])("classifies %s fonts and rejects mismatched MIME types", ext => {
  expect(classify("Example." + ext, "font/" + ext)).toBe("Document")
  expect(classify("Example." + ext, "image/png")).toBeNull()
})
