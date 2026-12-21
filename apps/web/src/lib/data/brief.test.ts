import { describe, expect, it } from "vitest"
import { briefAnswerText, interviewAnswerText, parseBrief, SKIP_BRIEF_TEXT, sourceLabel } from "./brief"

const body = JSON.stringify({
  understood: [{ text: "The book is The Ten Commandments of Investing", source: "https://sandbox.digiex.ai/workoptional/workoptional-page/books/" }],
  questions: [{ key: "highlights", question: "Paste 3 to 5 key passages.", why: "Posts quote the book." }],
  compliance: "Investing content: no return promises, disclaimer on every post.",
})

describe("brief message", () => {
  it("parses the brief body", () => {
    const brief = parseBrief(body)
    expect(brief?.understood[0].source).toMatch(/^https:\/\//)
    expect(brief?.questions[0]).toEqual({ key: "highlights", question: "Paste 3 to 5 key passages.", why: "Posts quote the book.", options: [] })
    expect(brief?.compliance).toContain("no return promises")
  })

  it("is null for text that is not a brief", () => {
    expect(parseBrief("Campaign proposal")).toBeNull()
    expect(parseBrief("{not json")).toBeNull()
    expect(parseBrief(JSON.stringify({ title: "plan", steps: [] }))).toBeNull()
    expect(parseBrief(null)).toBeNull()
  })

  it("Answer and plan sends the answer as typed; an empty box sends nothing", () => {
    expect(briefAnswerText("  \"Pay yourself first.\"\n\nBudget $500  ")).toBe('"Pay yourself first."\n\nBudget $500')
    expect(briefAnswerText("   ")).toBeNull()
  })

  it("Skip sends the exact text the worker recognises", () => {
    expect(SKIP_BRIEF_TEXT).toBe("Skip the brief, plan with what you found.")
  })

  it("shows a source as a short label", () => {
    expect(sourceLabel("https://www.facebook.com/profile.php?id=1")).toBe("facebook.com/profile.php?id=1")
  })
})


describe("interviewAnswerText", () => {
  it("joins answered questions, leaves out skipped ones", () => {
    const qs = [
      { key: "a", question: "Who?", why: "", options: [] },
      { key: "b", question: "When?", why: "", options: [] },
    ]
    expect(interviewAnswerText(qs, ["F0", null])).toBe("1. Who? — F0")
    expect(interviewAnswerText(qs, [null, " "])).toBeNull()
  })
})
