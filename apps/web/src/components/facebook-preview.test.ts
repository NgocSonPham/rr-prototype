import { describe, expect, it } from "vitest"
import { facebookCaption, isLargeText, visibleText } from "./facebook-preview"

describe("Facebook preview", () => {
  it("sends the link as its own paragraph unless the text has it", () => {
    expect(facebookCaption("Xin chào", "https://a.vn")).toBe("Xin chào\n\nhttps://a.vn")
    expect(facebookCaption("Đọc https://a.vn", "https://a.vn")).toBe("Đọc https://a.vn")
  })
  it("uses the large font only for short text-only posts", () => {
    expect(isLargeText("Có những thứ phải mất đi rồi mới thấy.", false)).toBe(true)
    expect(isLargeText("Có những thứ phải mất đi rồi mới thấy.", true)).toBe(false)
    expect(isLargeText("x".repeat(120), false)).toBe(false)
  })
  it("cuts long captions with See more, sooner on a phone with a photo", () => {
    const long = Array.from({ length: 10 }, (_, i) => `Dòng ${i} của bài tâm sự.`).join("\n")
    const phone = visibleText(long, "mobile", true)
    expect(phone.cut).toBe(true)
    expect(phone.shown.split("\n")).toHaveLength(3)
    expect(visibleText("Ngắn", "desktop", true)).toEqual({ shown: "Ngắn", cut: false })
  })
})
