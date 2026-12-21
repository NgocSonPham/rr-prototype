import { describe, expect, it } from "vitest"
import { cadenceLabel, campaignProgress } from "./campaign-progress"

const C = "camp-1"
const task = (code: string, state: string, output: string | null = null, campaign = C) =>
  ({ id: code, campaign_id: campaign, code, title: `Task ${code}`, state, agent_id: "inky", output, depends_on: [], meta: {} }) as never
const event = (text: string, at: string) => ({ id: at, campaign_id: C, actor: "ollie", text, created_at: at }) as never
const post = (id: string, status: string, meta: Record<string, unknown>) =>
  ({ id, campaign_id: C, kind: "post", status, title: id, body: `Body ${id}`, author: "inky", created_at: "2026-12-09T10:00:00Z", scheduled_at: null, meta }) as never

describe("campaign progress in the chat", () => {
  it("orders steps by code, maps states, notes the first output line and counts done", () => {
    const p = campaignProgress(C, [task("T10", "submitted"), task("T2", "completed", "## Week 1\n\n6 posts written for F0 and expats"), task("T1", "input-required"), task("T1", "working", null, "other")], [], [])
    expect(p.steps.map((s) => [s.code, s.state, s.note])).toEqual([
      ["T1", "needs-you", ""],
      ["T2", "done", "Week 1"],
      ["T10", "waiting", ""],
    ])
    expect(p.done).toBe(1)
  })

  it("keeps the newest four activity lines and previews posts with an image and the best score first", () => {
    const events = ["a", "b", "c", "d", "e"].map((t, i) => event(t, `2026-12-09T10:0${i}:00Z`))
    const p = campaignProgress(C, [task("T1", "working")], events, [
      post("p1", "pending", { channel: "facebook", quality: { average: 3.2, pass: false, problem: "x" } }),
      post("p2", "published", { channel: "facebook", image_url: "https://x.supabase.co/a.png", segment: "F0", language: "vi" }),
      post("p3", "approved", { channel: "instagram", quality: { average: 4.6, pass: true } }),
      post("p4", "skipped", {}),
    ])
    expect(p.activity.map((a) => a.text)).toEqual(["e", "d", "c", "b"])
    expect(p.posts).toMatchObject({ total: 4, waiting: 1, approved: 1, published: 1 })
    expect(p.posts.preview.map((v) => v.id)).toEqual(["p2", "p3", "p1"])
    expect(p.posts.preview[0]).toMatchObject({ segment: "F0", language: "vi", channel: "facebook" })
  })

  it("lists the campaign's recurring runs, most frequent first", () => {
    const sched = (id: string, name: string, every: number, campaign = C) =>
      ({ id, campaign_id: campaign, name, every_minutes: every, next_run_at: "2026-12-10T08:00:00Z", enabled: true, runs: 1, steps: [{ title: "Scan" }] }) as never
    const p = campaignProgress(C, [task("T1", "working")], [], [], [sched("b", "Daily posts", 1440), sched("a", "Trend scan", 360), sched("x", "Other", 60, "other")])
    expect(p.schedules.map((s) => [s.name, s.cadence, s.steps])).toEqual([["Trend scan", "every 6 hours", ["Scan"]], ["Daily posts", "every day", ["Scan"]]])
    expect(cadenceLabel(10080)).toBe("every week")
  })
})
