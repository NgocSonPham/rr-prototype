import { describe, expect, it } from "vitest"
import { campaignDays, campaignStartMs, goalDateMs, groupGantt, stageSpans, planGantt, plannedDay, stageLabel, type GanttTask } from "./gantt"

const START = "2026-12-08"
const startMs = campaignStartMs(START)!
const at = (day: number, hour = 12) => new Date(startMs + (day - 1) * 86_400_000 + hour * 3_600_000).toISOString()

const t = (code: string, deps: string[] = [], extra: Partial<GanttTask> = {}): GanttTask => ({
  code,
  title: `Task ${code}`,
  agent: "scout",
  state: "submitted",
  deps,
  meta: {},
  createdAt: at(1, 8),
  updatedAt: at(1, 8),
  ...extra,
})

describe("plannedDay", () => {
  it("reads a 1-based day number and an ISO day", () => {
    expect(plannedDay(3, startMs, "start")).toBe(2)
    expect(plannedDay(3, startMs, "end")).toBe(3)
    expect(plannedDay("2026-12-10", startMs, "start")).toBe(2)
    expect(plannedDay("2026-12-10", startMs, "end")).toBe(3)
    expect(plannedDay("soon", startMs, "start")).toBeNull()
    expect(plannedDay(undefined, startMs, "start")).toBeNull()
  })
})

describe("planGantt", () => {
  it("plans each step after the steps it waits for, 2 days each", () => {
    const g = planGantt([t("T1"), t("T2"), t("T3", ["T1", "T2"]), t("T4", ["T3"])], { startMs, days: 69, nowMs: Date.parse(at(1)) })
    const span = Object.fromEntries(g.bars.map((b) => [b.task.code, [b.plannedStart, b.plannedEnd]]))
    expect(span).toEqual({ T1: [0, 2], T2: [0, 2], T3: [2, 4], T4: [4, 6] })
    expect(g.totalDays).toBe(69)
    expect(g.late).toEqual([])
  })

  it("uses meta.planned_start / planned_end when they exist", () => {
    const g = planGantt(
      [t("T1", [], { meta: { planned_start: 2, planned_end: 5 } }), t("T2", ["T1"]), t("T3", [], { meta: { planned_start: "2026-12-15" } })],
      { startMs, days: 30, nowMs: Date.parse(at(1)) },
    )
    const span = Object.fromEntries(g.bars.map((b) => [b.task.code, [b.plannedStart, b.plannedEnd]]))
    expect(span).toEqual({ T1: [1, 5], T2: [5, 7], T3: [7, 9] })
  })

  it("flags open steps past their planned end as late, most late first", () => {
    const g = planGantt(
      [t("T1", [], { state: "completed", updatedAt: at(2) }), t("T2", [], { state: "working" }), t("T3", ["T2"], { state: "input-required" }), t("T4", ["T3"])],
      { startMs, days: 69, nowMs: Date.parse(at(6)) },
    )
    const by = Object.fromEntries(g.bars.map((b) => [b.task.code, b]))
    expect(by.T1!.status).toBe("done")
    expect(by.T1!.daysLate).toBe(0)
    expect(by.T2!.status).toBe("late")
    expect(by.T2!.daysLate).toBe(4)
    expect(by.T3!.status).toBe("late")
    expect(by.T4!.status).toBe("not-started")
    expect(g.late.map((b) => b.task.code)).toEqual(["T2", "T3"])
    expect(g.done).toBe(1)
    expect(g.total).toBe(4)
    expect(g.day).toBe(6)
  })

  it("keeps running, waiting and not-started colours while in time", () => {
    const g = planGantt([t("T1", [], { state: "working" }), t("T2", [], { state: "input-required" }), t("T3")], { startMs, days: 69, nowMs: Date.parse(at(1)) })
    expect(g.bars.map((b) => b.status)).toEqual(["running", "waiting", "not-started"])
  })

  it("runs the actual bar from the start to completion or to now", () => {
    const nowMs = Date.parse(at(4))
    const g = planGantt(
      [
        t("T1", [], { state: "completed", createdAt: at(1, 0), updatedAt: at(3, 0) }),
        t("T2", [], { state: "working", createdAt: at(1, 0), meta: { started_at: at(2, 0) } }),
        t("T3"),
      ],
      { startMs, days: 69, nowMs },
    )
    const by = Object.fromEntries(g.bars.map((b) => [b.task.code, b]))
    expect([by.T1!.actualStart, by.T1!.actualEnd]).toEqual([0, 2])
    expect(by.T1!.daysLate).toBe(0)
    expect([by.T2!.actualStart, by.T2!.actualEnd]).toEqual([1, 3.5])
    expect(by.T3!.actualStart).toBeNull()
  })

  it("counts a step finished after its planned end as done late", () => {
    const g = planGantt([t("T1", [], { state: "completed", updatedAt: at(5) })], { startMs, days: 69, nowMs: Date.parse(at(6)) })
    expect(g.bars[0]!.status).toBe("done")
    expect(g.bars[0]!.daysLate).toBe(3)
    expect(g.late).toEqual([])
  })

  it("spans standing jobs to the end of the campaign and never marks them late", () => {
    const g = planGantt([t("T1"), t("T2", ["T1"], { standing: true, agent: "coco" }), t("T3", ["T2"])], { startMs, days: 40, nowMs: Date.parse(at(30)) })
    const by = Object.fromEntries(g.bars.map((b) => [b.task.code, b]))
    expect([by.T2!.plannedStart, by.T2!.plannedEnd]).toEqual([2, 40])
    expect(by.T2!.status).toBe("not-started")
    expect(by.T2!.daysLate).toBe(0)
    // What waits on a standing job may start once it has started.
    expect([by.T3!.plannedStart, by.T3!.plannedEnd]).toEqual([2, 4])
    expect(g.total).toBe(2)
  })

  it("survives a dependency cycle and unknown dependencies", () => {
    const g = planGantt([t("T1", ["T2", "T9"]), t("T2", ["T1"])], { startMs, days: 10, nowMs: Date.parse(at(1)) })
    expect(g.bars).toHaveLength(2)
    for (const b of g.bars) expect(b.plannedEnd).toBeGreaterThan(b.plannedStart)
  })

  it("sizes the timeline from the plan when the campaign length is unknown", () => {
    const g = planGantt([t("T1"), t("T2", ["T1"])], { startMs, nowMs: Date.parse(at(1)) })
    expect(g.totalDays).toBe(14)
  })
})

describe("groupGantt", () => {
  it("groups by listed phase, else by the stage of the planned start, standing jobs last", () => {
    const g = planGantt(
      [t("T1"), t("T2", [], { meta: { planned_start: 10 } }), t("T3", [], { standing: true }), t("T4", [], { meta: { planned_start: 30 } })],
      { startMs, days: 69, nowMs: Date.parse(at(1)) },
    )
    const groups = groupGantt(g.bars, [{ name: "Setup", tasks: ["T1", "T4"] }, { name: "Warm-up" }])
    expect(groups.map((x) => [x.name, x.bars.map((b) => b.task.code)])).toEqual([
      ["Stage 1 · Setup", ["T1", "T4"]],
      ["Stage 2 · Warm-up", ["T2"]],
      ["Ongoing · on a schedule or when something happens", ["T3"]],
    ])
  })

  it("names the current stage", () => {
    expect(stageLabel(3, [{ name: "Setup" }])).toBe("Stage 1 · Setup")
    expect(stageLabel(12, [{ name: "Setup" }])).toBe("Stage 2 · Warm-up")
  })

  it("spans the whole campaign to its goal date, with the stages as segments", () => {
    const startMs = Date.UTC(2026, 11, 10)
    expect(goalDateMs("1,000 VIP sign-ups by 23 Feb 2027")).toBe(Date.UTC(2027, 1, 23))
    expect(campaignDays({ startMs, endDate: "2027-02-16", goal: "by 23 Feb 2027" })).toBe(76)
    const spans = stageSpans(76, [])
    expect(spans.map((x) => x.name)).toEqual(["Setup", "Warm-up", "Launch push", "Keep going"])
    expect(spans[0]).toMatchObject({ from: 0, to: 7 })
    expect(spans.at(-1)?.to).toBe(76)
  })
})

describe("platforms", () => {
  it("reads the platform from meta, the title prefix or the title words", async () => {
    const { platformOf, titleWithoutPlatform } = await import("./gantt")
    expect(platformOf({ title: "LinkedIn: week-1 posts" })).toBe("LinkedIn")
    expect(platformOf({ title: "Facebook Page: set up the Page profile" })).toBe("Facebook Page")
    expect(platformOf({ title: "Find and vet Facebook groups, with one adapted post per group" })).toBe("Facebook groups")
    expect(platformOf({ title: "Week-1 posts for LinkedIn and the Page" })).toBe("All channels")
    expect(platformOf({ title: "Website review", meta: { kind: "website_review" } })).toBe("Website")
    expect(platformOf({ title: "Anything", meta: { platform: "linkedin" } })).toBe("LinkedIn")
    expect(platformOf({ title: "Quality and brand review of posts" })).toBe("All channels")
    expect(titleWithoutPlatform("LinkedIn: week-1 posts")).toBe("week-1 posts")
    expect(titleWithoutPlatform("Note: keep this")).toBe("Note: keep this")
  })
})
