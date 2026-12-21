import { describe, expect, it } from "vitest"
import { nextRunLabel, taskKind, taskWhen } from "./task-kinds"
import type { CrewTask } from "../mock"

const t = (id: string, agent: string, title: string, deps: string[] = []) => ({ id, agent, title, deps, start: 0, end: 0 }) as unknown as CrewTask

describe("task kinds", () => {
  it("sorts the WorkOptional tasks into one-time, triggered and recurring", () => {
    expect(taskKind(t("T1", "ollie", "Brand analysis and copy-fix checklist")).kind).toBe("once")
    expect(taskKind(t("T7", "zip", "Publish approved posts to the Facebook Page"))).toEqual({ kind: "trigger", event: "Each approved post's time" })
    expect(taskKind(t("T8", "coco", "Reply to comments on the launch posts"))).toEqual({ kind: "trigger", event: "Each new comment" })
    expect(taskKind(t("T9", "scout", "Weekly results report")).kind).toBe("recurring")
  })
  it("says when a one-time step starts", () => {
    const states = { T1: "completed", T2: "working" } as const
    expect(taskWhen(t("T4", "inky", "Posts", ["T1", "T2"]), "submitted", states)).toBe("Starts after T2")
    expect(taskWhen(t("T3", "inky", "Review", ["T1"]), "submitted", states)).toBe("Starts next")
    expect(taskWhen(t("T8", "coco", "Reply"), "completed", states, "Each new comment")).toBe("On: each new comment")
  })
  it("labels the next run", () => {
    const now = new Date("2026-12-10T08:00:00+07:00")
    expect(nextRunLabel("2026-12-10T08:30:00+07:00", now)).toBe("in 30 min")
    expect(nextRunLabel("2026-12-11T09:00:00+07:00", now)).toBe("tomorrow 09:00")
  })
})
