import { renderToStaticMarkup } from "react-dom/server"
import { expect, it } from "vitest"
import { PendingAnalysis } from "./source-controls"
import { Showcase } from "./brand/artwork"

it("keeps the florist example inside the Sources artwork", () => {
  const html = renderToStaticMarkup(<Showcase />)
  expect(html).toContain("Poppy &amp; Pine")
  expect(html).toContain("orbit")
  expect(html).not.toMatch(/<input|<textarea|<button|preview-onboarding/)
})

it("shows submitted sources without claiming that a pending analysis has read them", () => {
  const html = renderToStaticMarkup(
    <PendingAnalysis
      name="Orchid Studio"
      urls={["https://orchid.example/"]}
      files={[new File(["%PDF"], "orchid.pdf", { type: "application/pdf" })]}
    />,
  )
  expect(html).toContain("Your team at work.")
  expect(html).toContain("Orchid Studio")
  expect(html).toContain('<div class="hub">O</div>')
  expect(html).not.toContain("✿")
  expect(html).toContain("orchid.example")
  expect(html).toContain("orchid.pdf")
  for (const mascot of ["scout", "coco", "ollie", "inky", "bea"]) {
    expect(html).toContain(mascot + ".png")
  }
  expect(html).not.toMatch(/>Read<|Simulation|Poppy|Team complete|preview-onboarding|aria-valuenow/)
})
