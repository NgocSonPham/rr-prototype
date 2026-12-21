import { describe, expect, it } from "vitest"
import type { Row } from "@rr/db"
import { chatProgressEvent, durationLabel, elapsedLabel, foldSteps, isStalled, stepsAfter } from "./chat-progress"

const CHAT = "55555555-5555-4555-8555-555555555501"
const row = (over: Partial<Row<"activity_events">>): Row<"activity_events"> => ({
  id: "a1",
  workspace_id: "w",
  campaign_id: null,
  actor: "chief",
  kind: "chat_progress",
  recipients: [],
  text: "Drafting the brief…",
  artifact: { chat_id: CHAT, agent_id: "chief" },
  created_at: "2026-12-09T10:00:00Z",
  ...over,
})

describe("chatProgressEvent", () => {
  it("reads a step of this chat", () => {
    expect(chatProgressEvent(row({}), CHAT)).toMatchObject({ type: "progress", text: "Drafting the brief…", agentId: "chief" })
  })
  it("ignores another chat and other kinds", () => {
    expect(chatProgressEvent(row({ artifact: { chat_id: "other" } }), CHAT)).toBeNull()
    expect(chatProgressEvent(row({ kind: "retry" }), CHAT)).toBeNull()
  })
  it("reads a failure with its error", () => {
    const event = chatProgressEvent(row({ kind: "failed", artifact: { chat_id: CHAT, agent_id: "chief", error: "boom" } }), CHAT)
    expect(event).toMatchObject({ type: "failed", error: "boom" })
  })
})

describe("timer and stall", () => {
  it("shows the timer after 10 s", () => {
    expect(elapsedLabel(0, 9_000)).toBeNull()
    expect(elapsedLabel(0, 42_000)).toBe("42 s")
    expect(elapsedLabel(0, 125_000)).toBe("2 min 05 s")
  })
  it("stalls after 180 s without progress", () => {
    expect(isStalled(0, 179_000)).toBe(false)
    expect(isStalled(0, 180_000)).toBe(true)
  })
})

describe("finished steps under the turn (#135)", () => {
  const ev = (stepId: string, text: string, status: "running" | "done" | "failed", at: string, ms?: number) => ({
    type: "progress" as const, agentId: "chief" as const, text, error: "", createdAt: at, stepId, status, ...(ms === undefined ? {} : { ms }),
  })
  const events = [
    ev("t:1", "Reading sandbox.digiex.ai…", "running", "2026-12-09T04:00:01Z"),
    ev("t:1", "Reading sandbox.digiex.ai…", "done", "2026-12-09T04:00:02.2Z", 1200),
    ev("t:2", "Reading facebook.com…", "running", "2026-12-09T04:00:02.3Z"),
    ev("t:2", "Reading facebook.com…", "failed", "2026-12-09T04:00:03Z", 700),
    ev("t:3", "Building the plan…", "running", "2026-12-09T04:00:03.1Z"),
  ]

  it("folds by step id: latest status wins, start order kept, ellipsis dropped", () => {
    expect(foldSteps(events).map((s) => [s.label, s.status, s.ms])).toEqual([
      ["Reading sandbox.digiex.ai", "done", 1200],
      ["Reading facebook.com", "failed", 700],
      ["Building the plan", "running", null],
    ])
  })

  it("a late duplicate running event does not reopen a finished step", () => {
    const again = [...events, ev("t:1", "Reading sandbox.digiex.ai…", "running", "2026-12-09T04:00:05Z")]
    expect(foldSteps(again)[0].status).toBe("done")
  })

  it("skips #133 rows that have no step id", () => {
    expect(foldSteps([{ type: "progress", agentId: "chief", text: "Reading x…", error: "", createdAt: "2026-12-09T04:00:00Z" }])).toEqual([])
  })

  it("groups a turn's steps between its message and the next one, whatever the timestamp format", () => {
    const steps = foldSteps(events)
    expect(stepsAfter(steps, "2026-12-09 04:00:00+00", "2026-12-09T04:00:02.25Z").map((s) => s.label)).toEqual(["Reading sandbox.digiex.ai"])
    expect(stepsAfter(steps, "2026-12-09T04:00:00Z", null)).toHaveLength(3)
  })

  it("labels durations", () => {
    expect(durationLabel(1234)).toBe("1.2 s")
    expect(durationLabel(65_000)).toBe("1 min 05 s")
  })
})
