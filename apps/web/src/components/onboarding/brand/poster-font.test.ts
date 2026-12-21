import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { posterFont } from "./poster-font"

const brandCss = readFileSync(new URL("./brand.css", import.meta.url), "utf8")
const fontBase = "../../../../public/fonts/inter-tight/"

describe("Inter Tight poster font assets", () => {
  it.each([
    "inter-tight-vietnamese-wght-normal.woff2",
    "inter-tight-latin-wght-normal.woff2",
  ])("declares %s as a static woff2 with valid wOF2 magic", (file) => {
    expect(brandCss).toContain(
      `src: url("/fonts/inter-tight/${file}") format("woff2");`,
    )
    const bytes = readFileSync(new URL(`${fontBase}${file}`, import.meta.url))
    expect(bytes.subarray(0, 4).toString("latin1")).toBe("wOF2")
  })

  it("does not use local() or preload for Inter Tight", () => {
    expect(brandCss).not.toMatch(/local\(/)
    expect(brandCss).not.toMatch(/preload/i)
  })

  it("never assigns Inter Tight to an unrelated brand font or malicious name", () => {
    for (const name of [
      "RRGeist",
      "Playfair Display",
      "JetBrains Mono",
      'Inter Tight"; color: red',
      "Inter Tight; background: red",
      "Inter Tight\nTight",
      "url(https://example.com/inter-tight.woff2)",
    ]) {
      expect(posterFont(name)).not.toContain('"Inter Tight"')
    }
  })
})

describe("posterFont", () => {
  it("preserves the original serif when no font is provided", () => {
    expect(posterFont()).toBe("Georgia, serif")
    expect(posterFont(undefined)).toBe("Georgia, serif")
    expect(posterFont(null)).toBe("Georgia, serif")
    expect(posterFont("   ")).toBe("Georgia, serif")
  })

  it("uses system sans fallback for named sans families", () => {
    expect(posterFont("Inter Tight")).toBe('"Inter Tight", system-ui, sans-serif')
    expect(posterFont("Source Sans 3")).toBe('"Source Sans 3", system-ui, sans-serif')
  })

  it("uses Georgia serif fallback for named serif families", () => {
    expect(posterFont("Playfair Display")).toBe('"Playfair Display", Georgia, serif')
    expect(posterFont("Classic Serif")).toBe('"Classic Serif", Georgia, serif')
    expect(posterFont("Libre Baskerville")).toBe('"Libre Baskerville", Georgia, serif')
  })

  it("uses monospace fallback for named mono families", () => {
    expect(posterFont("JetBrains Mono")).toBe('"JetBrains Mono", ui-monospace, monospace')
  })

  it("normalizes surrounding and repeated whitespace", () => {
    expect(posterFont("  Inter   Tight  ")).toBe('"Inter Tight", system-ui, sans-serif')
  })

  it.each([
    'Inter"; color: red',
    "'Inter'",
    "Inter, sans-serif",
    "url(https://example.com/font.woff2)",
    "Inter; background: red",
    "Inter</style>",
    "Inter\\",
    "Inter\nTight",
  ])("rejects unsafe family value %j", (value) => {
    expect(posterFont(value)).toBe("Georgia, serif")
  })
})
