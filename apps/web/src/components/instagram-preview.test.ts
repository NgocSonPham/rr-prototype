import { describe, expect, it } from "vitest"
import { instagramRatio, instagramVisibleText } from "./instagram-preview"
import { facebookTime } from "./facebook-preview"
import { taskEndOf } from "../lib/data/tasks"

describe("Instagram preview", () => {
  it("cuts the caption near 125 characters with … more", () => {
    const long = "word ".repeat(60)
    const { shown, cut } = instagramVisibleText(long)
    expect(cut).toBe(true)
    expect(shown.length).toBeLessThanOrEqual(125)
    expect(instagramVisibleText("Short caption")).toEqual({ shown: "Short caption", cut: false })
  })
  it("draws Reels 9:16 and photos between 1.91:1 and 4:5", () => {
    expect(instagramRatio("reel", null)).toBeCloseTo(9 / 16)
    expect(instagramRatio("single", null)).toBeCloseTo(0.8)
    expect(instagramRatio("single", 0.5)).toBeCloseTo(0.8)
    expect(instagramRatio("carousel", 1)).toBe(1)
  })
})

describe("Facebook post time", () => {
  it("prints the schedule in Vietnam time", () => {
    expect(facebookTime("2026-12-14T20:30:00Z", false)).toBe("15 December at 03:30")
    expect(facebookTime("2026-12-14T20:30:00Z", true)).toBe("15 tháng 12 lúc 03:30")
    expect(facebookTime(undefined, false)).toBeNull()
  })
})

describe("taskEndOf", () => {
  it("keeps failed and canceled apart from blocked", () => {
    expect(taskEndOf("failed")).toBe("failed")
    expect(taskEndOf("canceled")).toBe("canceled")
    expect(taskEndOf("blocked")).toBeUndefined()
  })
})
