import { describe, expect, it } from "vitest"
import { normalizeWidgetPagePath } from "./page-path.js"

describe("widget page hints", () => {
  it.each([
    ["/", "/"],
    ["/books/../pricing/?colour=green#chapter", "/pricing/"],
    ["https://reader:sample@books.example:8080/Ví-dụ?colour=blue#cover", "/V%C3%AD-d%E1%BB%A5"],
    ["https://books.example?colour=blue#cover", "/"],
    ["/" + "a".repeat(239), "/" + "a".repeat(239)],
  ])("normalizes %s to %s", (input, expected) => {
    expect(normalizeWidgetPagePath(input)).toBe(expected)
    expect(normalizeWidgetPagePath(expected)).toBe(expected)
  })

  it.each([
    undefined, null, "", 7, "chapter", "//books.example/chapter", "https:///books.example/chapter",
    "ftp://books.example/chapter", "/books/..//chapter", "/chapter%2Fone", "/chapter%3Fone",
    "/chapter%00", "/chapter%ZZ", "/chapter\n", "/" + "a".repeat(240),
  ])("drops unavailable or ambiguous context (%s)", (input) => {
    expect(normalizeWidgetPagePath(input)).toBeUndefined()
  })
})
