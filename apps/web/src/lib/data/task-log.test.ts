import { describe, expect, it } from "vitest"
import { logHealth, toLogLines } from "./task-log"

const now = Date.parse("2026-12-10T10:30:00Z")

describe("task live log", () => {
  it("tells a working step from a quiet or stuck one", () => {
    expect(logHealth("working", "2026-12-10T10:29:00Z", now).kind).toBe("active")
    expect(logHealth("working", "2026-12-10T10:22:00Z", now).kind).toBe("quiet")
    const stuck = logHealth("working", "2026-12-10T10:06:00Z", now)
    expect(stuck.kind).toBe("stuck")
    expect(stuck.label).toContain("24 min")
    expect(logHealth("submitted", null, now).label).toContain("Not started")
    expect(logHealth("completed", null, now).kind).toBe("done")
  })

  it("keeps the step's own calls and legacy rows, not another step's", () => {
    const rows = [
      { id: "1", created_at: "2026-12-10T10:06:00Z", actor: "scout", kind: "tool", text: "web.search · ok", artifact: { tool: "web.search", status: "ok", duration_ms: 83, input_summary: '{"query":"facebook groups AI"}', task_id: "t2" } },
      { id: "2", created_at: "2026-12-10T10:05:00Z", actor: "scout", kind: "tool", text: "web.read · ok", artifact: { tool: "web.read", status: "ok", input_summary: '{"url":"https://x.com"}' } },
      { id: "3", created_at: "2026-12-10T10:04:00Z", actor: "scout", kind: "tool", text: "metrics.read", artifact: { tool: "metrics.read", status: "error", task_id: "t8" } },
    ]
    const lines = toLogLines(rows, "t2")
    expect(lines.map((l) => l.id)).toEqual(["1", "2"])
    expect(lines[0]).toMatchObject({ tool: "web.search", status: "ok", ms: 83, what: "facebook groups AI" })
    expect(lines[1]?.what).toBe("https://x.com")
  })
})
