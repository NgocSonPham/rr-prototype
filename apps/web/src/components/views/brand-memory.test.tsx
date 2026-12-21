import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { BrandMemory } from "./brand-memory"
import { MOCK_ITEMS, isBrandMemory } from "../../lib/data/brain"

describe("Brand memory in the Company brain", () => {
  it("shows each section as its own card with its points", () => {
    const item = MOCK_ITEMS.find(isBrandMemory)!
    const html = renderToStaticMarkup(<BrandMemory item={item} />)
    for (const heading of ["What the brand has", "Audience segments the owner confirmed", "What worked (keep doing this)", "What to improve"]) {
      expect(html).toContain(`>${heading}</h3>`)
    }
    expect(html).toContain("<li class=\"leading-5\">logo: workoptional-mark.png (main)</li>")
    expect(html).toContain("rebuilt by the crew from real results")
  })
})
