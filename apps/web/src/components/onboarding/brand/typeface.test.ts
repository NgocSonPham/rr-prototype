import { expect, it } from "vitest"
import { googleFamily } from "./poster-font"

it("accepts family names and Google specimen links", () => {
  expect(googleFamily("  DM   Sans ")).toBe("DM Sans")
  expect(googleFamily("https://fonts.google.com/specimen/Be+Vietnam+Pro?query=Be")).toBe("Be Vietnam Pro")
  expect(googleFamily("https://fonts.google.com/specimen/Source%20Serif%204")).toBe("Source Serif 4")
})

it.each(["", "Arial; color:red", "https://example.org/Roboto", "A".repeat(81)])("rejects invalid Google family %s", name => {
  expect(() => googleFamily(name)).toThrow()
})
