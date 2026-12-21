import { describe, expect, it } from "vitest"
import { linkedinBody, linkedinVisibleText } from "./linkedin-preview"

describe("LinkedIn preview", () => {
  it("adds the link as its own paragraph unless the text has it", () => {
    expect(linkedinBody("Read this", "https://a.co")).toBe("Read this\n\nhttps://a.co")
    expect(linkedinBody("Read https://a.co", "https://a.co")).toBe("Read https://a.co")
  })

  it("shows a short post whole", () => {
    expect(linkedinVisibleText("Short and sweet.", "mobile")).toEqual({ shown: "Short and sweet.", cut: false })
    expect(linkedinVisibleText("One\nTwo\nThree", "desktop")).toEqual({ shown: "One\nTwo\nThree", cut: false })
  })

  it("cuts at about 210 characters on a phone, at a word", () => {
    const long = "word ".repeat(80).trim()
    const { shown, cut } = linkedinVisibleText(long, "mobile")
    expect(cut).toBe(true)
    expect(shown.length).toBeLessThanOrEqual(210)
    expect(shown.length).toBeGreaterThan(150)
    expect(shown.endsWith("word")).toBe(true)
  })

  it("keeps three lines, counting wrapped paragraphs on desktop", () => {
    const lines = "First\nSecond\nThird\nFourth\nFifth"
    expect(linkedinVisibleText(lines, "mobile")).toEqual({ shown: "First\nSecond\nThird", cut: true })
    expect(linkedinVisibleText(lines, "desktop")).toEqual({ shown: "First\nSecond\nThird", cut: true })
    const para = "x ".repeat(100).trim() // ~200 chars = 3 desktop lines
    const withTail = `Hook line\n${para}`
    const desktop = linkedinVisibleText(withTail, "desktop")
    expect(desktop.cut).toBe(true)
    expect(desktop.shown.startsWith("Hook line\n")).toBe(true)
    expect(desktop.shown.length).toBeLessThanOrEqual("Hook line\n".length + 160)
  })
})
