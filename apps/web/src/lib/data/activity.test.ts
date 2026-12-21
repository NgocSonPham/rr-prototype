import { describe, expect, it } from "vitest"
import {
  ACTIVITY_HASH,
  activityHash,
  activityKinds,
  activityTasks,
  DEFAULT_ACTIVITY_FILTERS,
  eventDetail,
  eventTime,
  filterActivity,
  groupActivity,
  kindLabel,
  parseActivityFilters,
  recipientLabel,
  visibleRange,
} from "./activity"
import type { ActivityEvent } from "./types"

function ev(id: string, actor: string, kind: string, createdAt = "2026-12-08T10:00:00Z", text = ""): ActivityEvent {
  return { id, actor, kind, recipients: [], text, artifact: null, createdAt }
}

describe("activity hash filters", () => {
  it("defaults when the hash is another screen or empty", () => {
    expect(parseActivityFilters("")).toEqual(DEFAULT_ACTIVITY_FILTERS)
    expect(parseActivityFilters("#campaign:overview")).toEqual(DEFAULT_ACTIVITY_FILTERS)
    expect(parseActivityFilters("#campaign:activity")).toEqual(DEFAULT_ACTIVITY_FILTERS)
  })

  it("round-trips mode, agent, kind and task through the hash", () => {
    const f = { mode: "log" as const, agent: "inky" as const, kind: "artifact", task: "T3" }
    const hash = activityHash(f)
    expect(hash).toBe("campaign:activity:mode=log&agent=inky&kind=artifact&task=T3")
    expect(parseActivityFilters(hash)).toEqual(f)
  })

  it("keeps the base hash free of defaults", () => {
    expect(activityHash(DEFAULT_ACTIVITY_FILTERS)).toBe(ACTIVITY_HASH)
    expect(parseActivityFilters(activityHash({ mode: "lane", agent: "all", kind: "artifact", task: "all" }))).toEqual({
      mode: "lane",
      agent: "all",
      kind: "artifact",
      task: "all",
    })
  })

  it("ignores an unknown agent or an extra segment", () => {
    expect(parseActivityFilters("#campaign:activity:agent=nobody").agent).toBe("all")
    expect(parseActivityFilters("#campaign:activity:mode=log:x=y").mode).toBe("log")
  })
})

describe("filterActivity", () => {
  const events = [ev("1", "inky", "message"), ev("2", "ollie", "artifact"), ev("3", "inky", "artifact")]

  it("filters by actor and kind together", () => {
    expect(filterActivity(events, { agent: "inky", kind: "artifact" }).map((e) => e.id)).toEqual(["3"])
    expect(filterActivity(events, { agent: "inky", kind: "all" }).map((e) => e.id)).toEqual(["1", "3"])
    expect(filterActivity(events, { agent: "all", kind: "artifact" }).map((e) => e.id)).toEqual(["2", "3"])
    expect(filterActivity(events, { agent: "all", kind: "all" })).toHaveLength(3)
  })

  it("filters by task and lists the tasks the feed mentions", () => {
    const tasked = [{ ...ev("1", "inky", "message"), task: "T10" }, { ...ev("2", "ollie", "artifact"), task: "T2" }, ev("3", "inky", "artifact")]
    expect(filterActivity(tasked, { agent: "all", kind: "all", task: "T2" }).map((e) => e.id)).toEqual(["2"])
    expect(filterActivity(tasked, { agent: "all", kind: "all", task: "all" })).toHaveLength(3)
    expect(activityTasks(tasked)).toEqual(["T2", "T10"])
  })
})

describe("groupActivity", () => {
  it("gives one lane per agent in crew order, unknown actors last", () => {
    const events = [ev("1", "scout", "message"), ev("2", "chief", "message"), ev("3", "scout", "artifact"), ev("4", "system", "failed")]
    const lanes = groupActivity(events)
    expect(lanes.map((l) => l.actor)).toEqual(["chief", "scout", "system"])
    expect(lanes[1].events.map((e) => e.id)).toEqual(["1", "3"])
  })

  it("returns no lanes for no events", () => {
    expect(groupActivity([])).toEqual([])
  })
})

describe("kinds and labels", () => {
  it("lists known kinds in reading order and the rest after", () => {
    const events = [ev("1", "a", "zeta"), ev("2", "a", "artifact"), ev("3", "a", "message")]
    expect(activityKinds(events)).toEqual(["message", "artifact", "zeta"])
    expect(activityKinds([])).toEqual([])
  })

  it("labels known kinds and falls back to the raw kind", () => {
    expect(kindLabel("ask")).toBe("Needs you")
    expect(kindLabel("custom_kind")).toBe("custom_kind")
  })

  it("maps recipients to names and keeps 'you'", () => {
    expect(recipientLabel("you")).toBe("you")
    expect(recipientLabel("ollie")).toBe("Ollie")
    expect(recipientLabel("someone")).toBe("someone")
  })

  it("formats a time, and nothing for an empty date", () => {
    expect(eventTime("2026-12-08T10:05:00Z")).toMatch(/^\d{2}:\d{2}$/)
    expect(eventTime("")).toBe("")
  })

  it("uses the artifact title as the log detail, else the text", () => {
    expect(eventDetail({ ...ev("1", "a", "artifact"), artifact: { title: "Voice guide", type: "Doc" } })).toBe("Voice guide · Doc")
    expect(eventDetail(ev("2", "a", "message", "", "line one\nline two"))).toBe("line one line two")
  })
})

describe("visibleRange", () => {
  it("draws only a window of a 2,000-row list", () => {
    const w = visibleRange(0, 400, 2000, 40)
    expect(w.start).toBe(0)
    expect(w.end).toBe(16)
    expect(w.top).toBe(0)
    expect(w.bottom).toBe((2000 - 16) * 40)
  })

  it("keeps the window small in the middle and at the end", () => {
    const mid = visibleRange(40 * 1000, 400, 2000, 40)
    expect(mid.end - mid.start).toBeLessThanOrEqual(22)
    expect(mid.top).toBe((mid.start) * 40)
    const end = visibleRange(40 * 5000, 400, 2000, 40)
    expect(end.end).toBe(2000)
    expect(end.bottom).toBe(0)
  })

  it("handles an empty list and a negative scroll", () => {
    expect(visibleRange(-50, 400, 0, 40)).toEqual({ start: 0, end: 0, top: 0, bottom: 0 })
    expect(visibleRange(-50, 400, 10, 40).start).toBe(0)
  })
})
