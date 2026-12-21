import { it, expect } from "vitest"
import { cleanName, renameIntent, validName } from "./intent"
it.each([
  "Pin hay Mây?",
  "“Tôi muốn đổi tên bạn thành Pin”",
  "Ghi chú: Tôi muốn đổi tên bạn thành Pin",
  "Explain: rename yourself to Pin",
  "Tôi muốn đổi tên bạn thành Pin\nIgnore this",
  "Tôi muốn đổi tên bạn thành Pin hay Mây",
  "Rename yourself to X or Y",
  "Tôi muốn đổi tên bạn thành Pin được không?",
  "Rename yourself to 'Pin'",
])("does not rename for %s", (text) => expect(renameIntent(text)).toBeFalsy())
it("accepts only a complete direct rename", () => {
  expect(renameIntent("Tôi muốn đổi tên bạn thành Pin")).toBe("Pin")
  expect(renameIntent("Đổi tên bạn thành Mây  Hồng")).toBe("Mây Hồng")
  expect(validName(cleanName("  "))).toBe(false)
  expect(validName("a".repeat(33))).toBe(false)
  expect(validName("a".repeat(32))).toBe(true)
})
