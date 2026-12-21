import { describe, expect, it } from "vitest"
import {
  defaultShareStart, formatVnTime, fromVnLocal, isShareRejected, parseSpacing, readShareSchedule, sharePreview, shareTimes, toVnLocal, withShareRejected, withShareSchedule,
} from "./share-schedule"

describe("defaultShareStart", () => {
  it("is today 20:00 Vietnam time while that is still ahead", () => {
    // 10:00 in Vietnam (03:00 UTC) -> 20:00 the same day (13:00 UTC).
    expect(defaultShareStart(new Date("2026-12-10T03:00:00Z"))).toBe("2026-12-10T13:00:00.000Z")
  })
  it("is tomorrow 20:00 once 20:00 has passed", () => {
    expect(defaultShareStart(new Date("2026-12-10T13:00:00Z"))).toBe("2026-12-11T13:00:00.000Z")
    expect(defaultShareStart(new Date("2026-12-10T15:30:00Z"))).toBe("2026-12-11T13:00:00.000Z")
  })
  it("uses the Vietnam date, not the UTC date, just after local midnight", () => {
    // 00:30 on 11 Dec in Vietnam is still 10 Dec in UTC.
    expect(defaultShareStart(new Date("2026-12-10T17:30:00Z"))).toBe("2026-12-11T13:00:00.000Z")
  })
})

describe("Vietnam date and time pickers", () => {
  it("round-trips an ISO time", () => {
    expect(toVnLocal("2026-12-10T13:00:00.000Z")).toEqual({ date: "2026-12-10", time: "20:00" })
    expect(fromVnLocal({ date: "2026-12-10", time: "20:00" })).toBe("2026-12-10T13:00:00.000Z")
    expect(fromVnLocal({ date: "2026-12-11", time: "06:15" })).toBe("2026-12-10T23:15:00.000Z")
  })
  it("refuses empty or impossible values", () => {
    expect(fromVnLocal({ date: "", time: "20:00" })).toBeNull()
    expect(fromVnLocal({ date: "2026-02-31", time: "20:00" })).toBeNull()
    expect(fromVnLocal({ date: "2026-12-10", time: "24:00" })).toBeNull()
  })
})

describe("preview times", () => {
  it("puts group i at start + i * spacing", () => {
    expect(shareTimes("2026-12-10T13:00:00.000Z", 30, 3)).toEqual([
      "2026-12-10T13:00:00.000Z",
      "2026-12-10T13:30:00.000Z",
      "2026-12-10T14:00:00.000Z",
    ])
    expect(shareTimes("2026-12-10T13:00:00.000Z", 0, 2)).toEqual(["2026-12-10T13:00:00.000Z", "2026-12-10T13:00:00.000Z"])
  })
  it("labels each group in Vietnam time, across midnight", () => {
    const preview = sharePreview([{ name: "Vén Khéo" }, { name: "Mẹ bỉm" }], "2026-12-10T16:45:00.000Z", 30)
    expect(preview.map((p) => [p.name, p.label])).toEqual([
      ["Vén Khéo", "Thu 10 Dec · 23:45"],
      ["Mẹ bỉm", "Fri 11 Dec · 00:15"],
    ])
    expect(formatVnTime("2026-12-10T13:00:00.000Z")).toBe("Thu 10 Dec · 20:00")
  })
  it("accepts whole minutes from 0 to 1440 only", () => {
    expect(parseSpacing("30")).toBe(30)
    expect(parseSpacing(0)).toBe(0)
    expect(parseSpacing("")).toBeNull()
    expect(parseSpacing("12.5")).toBeNull()
    expect(parseSpacing(-5)).toBeNull()
    expect(parseSpacing(1441)).toBeNull()
  })
})

describe("payload", () => {
  const now = new Date("2026-12-10T05:00:00.000Z")
  it("stores and reads the schedule, keeping other keys", () => {
    const payload = withShareSchedule({ other: 1, share_rejected_at: "x" }, "2026-12-10T13:00:00.000Z", 45, now)
    expect(payload).toEqual({ other: 1, share_schedule: { start: "2026-12-10T13:00:00.000Z", spacing_min: 45, approved_at: now.toISOString() } })
    expect(readShareSchedule(payload)).toEqual({ start: "2026-12-10T13:00:00.000Z", spacingMin: 45, approvedAt: now.toISOString() })
  })
  it("has no schedule when unapproved, broken or rejected", () => {
    expect(readShareSchedule({})).toBeUndefined()
    expect(readShareSchedule({ share_schedule: { start: "soon", spacing_min: 30 } })).toBeUndefined()
    const rejected = withShareRejected(withShareSchedule({}, "2026-12-10T13:00:00.000Z", 30, now), now)
    expect(rejected).toEqual({ share_rejected_at: now.toISOString() })
    expect(readShareSchedule(rejected)).toBeUndefined()
    expect(isShareRejected(rejected)).toBe(true)
  })
})
