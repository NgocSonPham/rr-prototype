import { describe, expect, it } from "vitest"
import { formatClock, formatDateTime, formatSlot, vnDayKey } from "./time"

describe("Vietnam time", () => {
  it("formats every instant in Asia/Ho_Chi_Minh, whatever the runtime's zone", () => {
    const iso = "2026-12-14T20:30:00Z"
    expect(formatSlot(iso)).toBe("Tue 03:30")
    expect(formatDateTime(iso)).toBe("Tue 15 Dec 03:30")
    expect(formatClock(iso)).toBe("03:30")
    expect(vnDayKey(iso)).toBe("2026-12-15")
  })
  it("returns an empty string for a missing or invalid date", () => {
    expect(formatSlot(null)).toBe("")
    expect(formatDateTime("nope")).toBe("")
  })
})
