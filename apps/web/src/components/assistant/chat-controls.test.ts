import { describe, expect, it } from "vitest"
import { memoryAdditions, menuPosition } from "./chat-controls"

describe("memoryAdditions", () => {
  it("skips incoming entries already present in the draft after trimming", () => {
    const draft = ["keep", "  edited value  "]
    const incoming = ["keep", "edited value", "new value"]

    expect(memoryAdditions(draft, incoming)).toEqual(["new value"])
  })

  it("inserts trimmed values and ignores blank entries", () => {
    const incoming = ["", "   ", "\t\n", "  padded entry  "]

    expect(memoryAdditions([], incoming)).toEqual(["padded entry"])
  })

  it("deduplicates repeated entries within the batch while preserving order", () => {
    const incoming = [" two ", "one", "two", "  THREE  ", "one ", "three", "THREE"]

    expect(memoryAdditions([], incoming)).toEqual(["two", "one", "THREE", "three"])
  })

  it("compares entries case-sensitively", () => {
    const draft = ["alpha"]
    const incoming = ["Alpha", "ALPHA", "alpha"]

    expect(memoryAdditions(draft, incoming)).toEqual(["Alpha", "ALPHA"])
  })

  it("preserves distinct Unicode sequences without normalization", () => {
    const incoming = ["café", "cafe\u0301", "CAFÉ", "東京", "東京", " 東京 "]

    expect(memoryAdditions([], incoming)).toEqual(["café", "cafe\u0301", "CAFÉ", "東京"])
  })

  it("does not alter the draft or incoming arrays", () => {
    const draft = Object.freeze([" Alpha ", "beta"])
    const incoming = Object.freeze(["Alpha", " beta ", " Gamma ", "Gamma"])

    expect(memoryAdditions(draft, incoming)).toEqual(["Gamma"])
    expect(draft).toEqual([" Alpha ", "beta"])
    expect(incoming).toEqual(["Alpha", " beta ", " Gamma ", "Gamma"])
  })

  it("uses a fresh Set for each invocation", () => {
    const first = memoryAdditions([], ["shared", "first"])
    const second = memoryAdditions([], ["shared", "second"])

    expect(first).toEqual(["shared", "first"])
    expect(second).toEqual(["shared", "second"])
    expect(first).not.toBe(second)
    expect(memoryAdditions([], ["shared"])).toEqual(["shared"])
  })

  it("counts capacity after deduping the draft and the incoming batch", () => {
    const draft = ["keep", " keep ", "KEEP"]
    const incoming = ["keep", "one", " one ", "two", "TWO", "two", "   ", "three", "three"]

    const additions = memoryAdditions(draft, incoming)

    expect(additions).toEqual(["one", "two", "TWO", "three"])
    expect(additions).toHaveLength(4)
    expect(new Set(additions).size).toBe(4)
  })
})

describe("menuPosition", () => {
  it("positions the files menu at 390px viewport width", () => {
    expect(menuPosition({ left: 64 }, { top: 760 }, 390, 844)).toEqual({
      left: 64,
      width: 254,
      bottom: 91,
      maxHeight: 288,
    })
  })

  it("positions the files menu at 820px viewport width", () => {
    expect(menuPosition({ left: 300 }, { top: 700 }, 820, 900)).toEqual({
      left: 300,
      width: 254,
      bottom: 207,
      maxHeight: 288,
    })
  })

  it("positions the files menu at 1440px viewport width and clamps it to the right gutter", () => {
    expect(menuPosition({ left: 1400 }, { top: 700 }, 1440, 900)).toEqual({
      left: 1178,
      width: 254,
      bottom: 207,
      maxHeight: 288,
    })
  })

  it("keeps 8px side gutters in a narrow viewport and clamps the left edge", () => {
    expect(menuPosition({ left: 100 }, { top: 700 }, 240, 800)).toEqual({
      left: 8,
      width: 224,
      bottom: 107,
      maxHeight: 288,
    })

    expect(menuPosition({ left: -20 }, { top: 700 }, 390, 800)).toEqual({
      left: 8,
      width: 254,
      bottom: 107,
      maxHeight: 288,
    })
  })

  it("caps maxHeight to the space above the composer for short scrolling viewports", () => {
    expect(menuPosition({ left: 64 }, { top: 200 }, 390, 360)).toEqual({
      left: 64,
      width: 254,
      bottom: 167,
      maxHeight: 185,
    })

    expect(menuPosition({ left: 64 }, { top: 15 }, 390, 360)).toEqual({
      left: 64,
      width: 254,
      bottom: 352,
      maxHeight: 0,
    })
  })
})
