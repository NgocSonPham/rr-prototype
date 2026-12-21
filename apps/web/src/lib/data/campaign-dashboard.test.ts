import { describe, expect, it } from "vitest"
import { signupSeries, targetNumber } from "./campaign-dashboard"

describe("campaign dashboard numbers", () => {
  it("reads the first number of a target", () => {
    expect(targetNumber("1,000 VIP sign-ups")).toBe(1000)
    expect(targetNumber("150k impressions")).toBe(150000)
    expect(targetNumber("200 book sales by 2 March 2027")).toBe(200)
    expect(targetNumber("none")).toBe(0)
  })
  it("builds a cumulative series per day from the start", () => {
    const series = signupSeries(["2026-12-01T10:00:00Z", "2026-12-09T09:00:00Z", "2026-12-09T20:00:00Z", "2026-12-10T08:00:00Z"], new Date("2026-12-08"), new Date("2026-12-10"))
    expect(series).toEqual([{ day: "2026-12-08", total: 1 }, { day: "2026-12-09", total: 3 }, { day: "2026-12-10", total: 4 }])
  })
})
