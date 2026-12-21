import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { BriefCard } from "./brief-card"
import { parseBrief } from "../../lib/data/brief"

const brief = parseBrief(
  JSON.stringify({
    understood: [{ text: "Price is on the books page", source: "https://sandbox.digiex.ai/workoptional/workoptional-page/books/" }],
    questions: [
      { key: "offer", question: "Is there a pre-order bonus?", why: "The call to action depends on it.", options: ["A free summary", "No bonus"] },
      { key: "audience", question: "Who exactly?", why: "w", options: ["F0 investors"] },
    ],
    compliance: "Investing content: no return promises, disclaimer on every post.",
  }),
)!

describe("BriefCard", () => {
  it("shows what was understood and only the first question, with its options and a box", () => {
    const html = renderToStaticMarkup(<BriefCard brief={brief} answered={false} onSend={() => {}} />)
    expect(html).toContain("What I understood")
    expect(html).toContain("1/2")
    expect(html).toContain("Is there a pre-order bonus?")
    expect(html).not.toContain("Who exactly?")
    expect(html).toContain("A free summary")
    expect(html).toContain("Why it matters: The call to action depends on it.")
    expect(html).toContain("<textarea")
    expect(html).toContain("Skip the interview")
    expect(html).toContain("no return promises")
  })

  it("is read-only once answered", () => {
    const html = renderToStaticMarkup(<BriefCard brief={brief} answered onSend={() => {}} />)
    expect(html).not.toContain("<textarea")
    expect(html).toContain("Answered")
  })
})
