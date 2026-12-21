import { describe, expect, it } from "vitest"
import { deriveCampaignRows, planForCreation } from "./campaigns"
import { PLAN } from "../mock"
import type { Row } from "@rr/db"

const WS = "11111111-1111-4111-8111-111111111111"

function campaign(over: Partial<Row<"campaigns">> = {}): Row<"campaigns"> {
  return {
    id: "33333333-3333-4333-8333-333333333333",
    workspace_id: WS,
    name: "Book launch · Jan 15",
    goal: "2,000 email sign-ups before Jan 15",
    status: "running",
    phase: "running",
    reply_mode: "approve",
    metrics: {
      kpis: [
        { k: "Sign-ups", v: "642", d: "+18% vs last week", goal: "of 2,000" },
        { k: "Cost per sign-up", v: "$0.06", d: "AI cost $38.40", goal: "< $0.50" },
      ],
    },
    plan: {
      days: 69,
      phases: [
        { name: "Warm-up", when: "Dec 15 – Jan 4", goal: "Build the list", items: [] },
        { name: "Launch week", when: "Jan 5 – Jan 15", goal: "Pre-orders", items: [] },
      ],
      kpis: [{ k: "Email sign-ups", v: "2,000", by: "Jan 15" }],
    },
    start_date: "2026-12-08",
    end_date: "2027-02-15",
    budget_per_day: 12,
    created_at: "2026-12-08T08:00:00Z",
    updated_at: "2026-12-15T08:00:00Z",
    ...over,
  }
}

const task = (id: string, campaignId: string, state = "completed"): Row<"tasks"> => ({
  id,
  workspace_id: WS,
  campaign_id: campaignId,
  code: id,
  title: `Task ${id}`,
  state,
  agent_id: "inky",
  depends_on: [],
  output: null,
  revision_count: 0,
  meta: {},
  created_at: "2026-12-08T09:00:00Z",
  updated_at: "2026-12-08T09:00:00Z",
})

const inbox = (id: string, campaignId: string, status: "open" | "done"): Row<"inbox_items"> => ({
  id,
  workspace_id: WS,
  campaign_id: campaignId,
  kind: "question",
  agent_id: "inky",
  task_id: null,
  title: `Item ${id}`,
  detail: "",
  options: [],
  payload: {},
  due: null,
  urgency: "today",
  status,
  created_at: "2026-12-08T10:00:00Z",
  resolved_at: status === "done" ? "2026-12-08T11:00:00Z" : null,
})

describe("deriveCampaignRows", () => {
  it("builds a running row: day, phase, health, progress, spend and open items", () => {
    const now = Date.parse("2026-12-08T12:00:00Z")
    const rows = deriveCampaignRows([campaign()], [task("T1", "33333333-3333-4333-8333-333333333333")], [inbox("i1", "33333333-3333-4333-8333-333333333333", "open"), inbox("i2", "33333333-3333-4333-8333-333333333333", "done")], now)
    expect(rows).toHaveLength(1)
    const [r] = rows
    expect(r.name).toBe("Book launch · Jan 15")
    expect(r.sub).toBe("Day 1 of 69 · Warm-up")
    expect(r.health).toBe("On track")
    expect(r.kpi).toBe("642 / 2,000 sign-ups")
    expect(r.needs).toBe(1)
    expect(r.spend).toBe("$38.40")
    expect(r.href).toBe("overview")
  })

  it("marks a running campaign behind plan as off track", () => {
    const late = Date.parse("2026-12-20T12:00:00Z")
    const [r] = deriveCampaignRows([campaign()], [], [], late)
    expect(r.health).toBe("Off track")
    expect(r.sub).toContain("Day 13 of 69")
  })

  it("shows a draft campaign with its status as the pill and the goal as progress", () => {
    const [r] = deriveCampaignRows(
      [campaign({ status: "draft", phase: "interview", start_date: null, end_date: null })],
      [],
      [],
    )
    expect(r.sub).toBe("In chat")
    expect(r.health).toBe("Draft")
    expect(r.kpi).toBe("2,000 sign-ups")
    expect(r.needs).toBe(0)
  })

  it("falls back to the goal text when the plan has no sign-up KPI", () => {
    const [r] = deriveCampaignRows([campaign({ plan: {}, metrics: {} })], [], [])
    expect(r.kpi).toBe("0 / 2,000 sign-ups")
  })

  it("lists running campaigns first", () => {
    const rows = deriveCampaignRows(
      [
        campaign({ id: "b", name: "Older draft", status: "draft", created_at: "2026-12-01T08:00:00Z" }),
        campaign({ created_at: "2026-12-02T08:00:00Z" }),
      ],
      [],
      [],
    )
    expect(rows.map((r) => r.name)).toEqual(["Book launch · Jan 15", "Older draft"])
  })
})

describe("planForCreation", () => {
  it("writes the eight book-launch tasks with their owners and dependencies", () => {
    const plan = planForCreation()
    expect(plan.title).toBe(PLAN.title)
    expect(plan.campaign_name).toBe("Book launch · Jan 15")
    expect(plan.goal).toBe("2,000 email sign-ups before Jan 15")
    expect(plan.steps.map((s) => s.id)).toEqual(["T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8"])
    expect(plan.steps.map((s) => s.owner)).toEqual(["scout", "ollie", "inky", "ollie", "bea", "inky", "zip", "coco"])
    expect(plan.steps.map((s) => s.title)).toEqual([
      "Reader research",
      "Brand voice guide",
      "Week 1 posts",
      "Brand check week 1",
      "Schedule and approvals",
      "Landing page QA in browser",
      "Publish approved posts",
      "Reply to comments",
    ])
  })

  it("starts T1, T2 and T8 first and gates the rest", () => {
    const plan = planForCreation()
    const first = plan.steps.filter((s) => s.dependsOn.length === 0).map((s) => s.id)
    expect(first).toEqual(["T1", "T2", "T8"])
    expect(plan.steps.find((s) => s.id === "T3")?.dependsOn).toEqual(["T1", "T2"])
    expect(plan.steps.find((s) => s.id === "T7")?.dependsOn).toEqual(["T5"])
  })

  it("keeps the plan card's phases, KPIs and budget in the campaign plan", () => {
    const plan = planForCreation(PLAN, "Probe launch")
    expect(plan.campaign_name).toBe("Probe launch")
    expect(plan.phases).toBe(PLAN.phases)
    expect(plan.kpis).toBe(PLAN.kpis)
    expect(plan.budget).toBe(PLAN.budget)
    expect(plan.days).toBe(69)
    expect(plan.launch).toBe("2027-01-15")
  })
})
