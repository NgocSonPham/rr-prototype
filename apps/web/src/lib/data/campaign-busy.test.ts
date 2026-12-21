import { describe, expect, it } from "vitest"
import type { Row } from "@rr/db"
import { BUSY_STALE_MS, busyFrom } from "./campaign-busy"

const T0 = Date.parse("2026-12-10T07:00:00Z")
function ev(step: string, status: string, at: number, text = "Writing the reply…"): Row<"activity_events"> {
  return { id: `${step}-${status}`, workspace_id: "w", campaign_id: "c", actor: "chief", kind: "chat_progress", recipients: null, text, artifact: { chat_id: "chat1", agent_id: "chief", step_id: step, status }, created_at: new Date(at).toISOString() } as unknown as Row<"activity_events">
}

describe("busyFrom", () => {
  it("is busy while a step is running", () => {
    const busy = busyFrom([ev("t:1", "running", T0)], T0 + 1000)
    expect(busy).toMatchObject({ chatId: "chat1", agentId: "chief", label: "Writing the reply…" })
  })
  it("is free once the step closed, done or failed", () => {
    expect(busyFrom([ev("t:1", "running", T0), ev("t:1", "done", T0 + 500)], T0 + 1000)).toBeNull()
    expect(busyFrom([ev("t:1", "running", T0), ev("t:1", "failed", T0 + 500)], T0 + 1000)).toBeNull()
  })
  it("follows the newest open step across steps", () => {
    const rows = [ev("t:1", "running", T0, "Reading the page…"), ev("t:1", "done", T0 + 100), ev("t:2", "running", T0 + 100, "Writing the reply…")]
    expect(busyFrom(rows, T0 + 200)?.label).toBe("Writing the reply…")
  })
  it("stops locking after a crashed turn goes stale", () => {
    expect(busyFrom([ev("t:1", "running", T0)], T0 + BUSY_STALE_MS + 1)).toBeNull()
  })
  it("ignores other kinds and rows without a step", () => {
    const other = { ...ev("t:1", "running", T0), kind: "task_started" } as Row<"activity_events">
    expect(busyFrom([other], T0 + 1)).toBeNull()
  })
})
