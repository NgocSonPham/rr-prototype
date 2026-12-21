import { describe, expect, it } from "vitest"
import { pageStep, scrollEdges, scrollToShow } from "./scroll-edges"

describe("scrollEdges", () => {
  it("shows no fade when everything fits", () => {
    expect(scrollEdges(0, 300, 300)).toEqual({ start: false, end: false })
  })
  it("fades the end while more items wait to the right", () => {
    expect(scrollEdges(0, 600, 390)).toEqual({ start: false, end: true })
  })
  it("fades both ends in the middle and only the start at the end", () => {
    expect(scrollEdges(100, 600, 390)).toEqual({ start: true, end: true })
    expect(scrollEdges(210, 600, 390)).toEqual({ start: true, end: false })
  })
  it("ignores sub-pixel leftovers", () => {
    expect(scrollEdges(1, 391.5, 390)).toEqual({ start: false, end: false })
  })
})

describe("scrollToShow", () => {
  const row = { scrollLeft: 0, clientWidth: 360, scrollWidth: 520 }
  it("leaves an item that is already in view alone", () => {
    expect(scrollToShow({ start: 0, end: 70 }, row, 32)).toBeNull()
  })
  it("scrolls a cut-off last tab fully into view, clamped to the end", () => {
    // "Website" at 440–520 in a 360px row: scroll to the end (160).
    expect(scrollToShow({ start: 440, end: 520 }, row, 32)).toBe(160)
  })
  it("keeps a middle item clear of the right fade", () => {
    expect(scrollToShow({ start: 300, end: 350 }, row, 32)).toBe(22)
  })
  it("scrolls back left for an item hidden under the left fade", () => {
    expect(scrollToShow({ start: 40, end: 120 }, { ...row, scrollLeft: 160 }, 32)).toBe(8)
    expect(scrollToShow({ start: 0, end: 60 }, { ...row, scrollLeft: 160 }, 32)).toBe(0)
  })
})

describe("pageStep", () => {
  it("moves most of the row, at least 80px", () => {
    expect(pageStep(400)).toBe(280)
    expect(pageStep(60)).toBe(80)
  })
})
