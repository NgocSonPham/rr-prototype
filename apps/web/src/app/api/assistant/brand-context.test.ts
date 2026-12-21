import { expect, it } from "vitest"
import { emptyProfile } from "@rr/tools/brand-profile"
import { formatBrandContext } from "./brand-context"

it("keeps personal details out of public copy and project facts out of the company", () => {
  const company = {
    profile: { voice: { value: "Analytical" }, audience: { value: "Builders" } },
    studio: { voiceExample: "Company example" }, privateNote: "not for agents",
  }
  const p = emptyProfile()
  p.product.title = "Long Trail"
  p.voice.tone = "Warm"
  p.custom = [{ id: "business", title: "Details", fields: [{ id: "authors", label: "Authors", value: "Ana" }] }]
  const summary = formatBrandContext(company, p, "Launch")
  expect(JSON.parse(summary)).toMatchObject({
    project: "Launch", voice: "Warm", audience: "Builders", product: { title: "Long Trail", authors: "Ana" },
  })
  expect(summary).not.toMatch(/not for agents|Company example|Analytical/)
  expect(formatBrandContext(company, null)).not.toMatch(/Long Trail|Ana"/)
  expect(formatBrandContext(company, emptyProfile())).toContain("Analytical")
  expect(formatBrandContext(null, null)).toBe("")
})

it("uses project goals and overrides for a fresh project without changing company defaults", () => {
  const company = { profile: { voice: { value: "Formal" }, audience: { value: "Builders" } } }
  const brief = { goal: "500 preorders", voice: "Direct", audience: "Readers", constraints: "No price claims" }
  expect(JSON.parse(formatBrandContext(company, null, "Book 2", brief))).toMatchObject({
    projectBrief: brief, voice: "Direct", audience: "Readers",
  })
  const shared = JSON.parse(formatBrandContext(company, null))
  expect(shared.voice).toBe("Formal")
  expect(shared.projectBrief).toBeUndefined()
})
