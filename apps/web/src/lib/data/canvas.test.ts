import { describe, expect, it } from "vitest"
import type { Row } from "@rr/db"
import { blackboardObjectName, canvasDocs, canvasTasks, parsePlan } from "./canvas"

const WS = "11111111-1111-4111-8111-111111111111"
const A = "aaaaaaaa-0000-4000-8000-000000000001"
const B = "bbbbbbbb-0000-4000-8000-000000000002"

describe("canvas on real data (#135)", () => {
  it("reads the plan Chief wrote, with no invented parts", () => {
    const plan = parsePlan({
      title: "Facebook-first launch",
      goal: "Launch the book",
      kpis: [{ k: "Sign-ups", v: "300", by: "2027-01-15" }, { v: "no name" }],
      steps: [{ id: "T1", title: "Brand", owner: "ollie", brief: "Read the site", dependsOn: [] }],
      channels: ["facebook"],
      budget: { ai: 40, ads: 0 },
    })
    expect(plan.title).toBe("Facebook-first launch")
    expect(plan.kpis).toEqual([{ k: "Sign-ups", v: "300", by: "2027-01-15" }])
    expect(plan.steps[0]).toMatchObject({ id: "T1", owner: "ollie" })
    expect(plan.channels).toEqual(["facebook"])
    expect(plan.budget).toBe("AI $40 · ads $0")
    expect(parsePlan(null, "the goal")).toMatchObject({ title: "", goal: "the goal", kpis: [], steps: [] })
  })

  it("lists only this campaign's tasks in code order, deps as codes", () => {
    const task = (id: string, code: string, campaign: string, deps: string[]) =>
      ({ id, code, campaign_id: campaign, title: code, state: "submitted", agent_id: "inky", depends_on: deps }) as unknown as Row<"tasks">
    const tasks = canvasTasks([task("3", "T10", A, ["1"]), task("1", "T2", A, []), task("9", "T1", B, [])], A)
    expect(tasks.map((t) => t.code)).toEqual(["T2", "T10"])
    expect(tasks[1].dependsOn).toEqual(["T2"])
  })

  it("maps a blackboard path to its bucket object, as the worker writes it", () => {
    expect(blackboardObjectName(WS, `blackboard/${A}/research-groups.md`)).toBe(`${WS}/${A}/research-groups.md`)
    expect(blackboardObjectName(WS, "brand/profile.md")).toBe(`${WS}/brand/profile.md`)
  })

  it("keeps this campaign's and the workspace's blackboard docs, latest version wins", () => {
    const file = (name: string, campaign: string | null, at: string, kind = "blackboard") =>
      ({ name, path: name, kind, campaign_id: campaign, created_by: "scout", created_at: at }) as unknown as Row<"files">
    const docs = canvasDocs(
      [
        file("research-groups", A, "2026-12-09T04:20:00Z"),
        file("research-groups", A, "2026-12-09T04:10:00Z"),
        file("research-audience", B, "2026-12-09T04:00:00Z"),
        file("brand/profile.md", null, "2026-12-09T04:06:00Z"),
        file("Personas matrix", A, "2026-12-09T04:00:00Z", "table"),
      ],
      A,
    )
    expect([...docs.keys()].sort()).toEqual(["brand/profile.md", "research-groups"])
    expect(docs.get("research-groups")?.updatedAt).toBe("2026-12-09T04:20:00Z")
  })
})
