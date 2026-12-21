import { describe, expect, it } from "vitest"
import { mapAgent, mapActivityEvent, mapChat, mapInboxItem, mapTask } from "./mappers"
import { deriveCampaign, parsePersonas, parsePlan } from "./derive"
import type { Row } from "@rr/db"

const WS = "11111111-1111-4111-8111-111111111111"

const agentRow: Row<"agents"> = {
  workspace_id: WS,
  id: "inky",
  name: "Inky",
  kind: "the Octopus",
  role: "Content & Web Creator",
  tagline: "Posts, visuals, landing pages",
  color: "var(--agent-inky)",
  runtime: "opencode",
  provider: "opencode",
  model: "deepseek-v4.1-flash",
  effort: "medium",
  needs_approval: ["content.publish"],
  budget_per_day: 3,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
}

describe("mapAgent", () => {
  it("maps a row plus tools/skills into the Agent shape", () => {
    const a = mapAgent(agentRow, ["media.generate", "web.build"], ["post-facebook"])
    expect(a.id).toBe("inky")
    expect(a.name).toBe("Inky")
    expect(a.runtime).toBe("opencode")
    expect(a.effort).toBe("medium")
    expect(a.tools).toEqual(["media.generate", "web.build"])
    expect(a.skills).toEqual(["post-facebook"])
    expect(a.needsApproval).toEqual(["content.publish"])
    expect(a.budgetPerDay).toBe(3)
  })

  it("falls back for unknown enum strings", () => {
    const a = mapAgent({ ...agentRow, runtime: "other", effort: null })
    expect(a.runtime).toBe("opencode")
    expect(a.effort).toBe("medium")
  })
})

const taskRow: Row<"tasks"> = {
  workspace_id: WS,
  id: "66666666-6666-4666-8666-666666666603",
  campaign_id: "33333333-3333-4333-8333-333333333333",
  code: "T3",
  title: "Week 1 posts",
  state: "input-required",
  agent_id: "inky",
  depends_on: ["T1", "T2"],
  output: "12 drafts",
  revision_count: 0,
  meta: { start: 9, end: 14, ask_at: 11 },
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
}

describe("mapTask", () => {
  it("maps code, deps and meta into the CrewTask shape", () => {
    const t = mapTask(taskRow)
    expect(t.id).toBe("T3")
    expect(t.agent).toBe("inky")
    expect(t.deps).toEqual(["T1", "T2"])
    expect(t.start).toBe(9)
    expect(t.end).toBe(14)
    expect(t.askAt).toBe(11)
    expect(t.output).toBe("12 drafts")
  })
})

const inboxRow: Row<"inbox_items"> = {
  workspace_id: WS,
  id: "99999999-9999-4999-8999-999999999901",
  campaign_id: "33333333-3333-4333-8333-333333333333",
  kind: "question",
  agent_id: "inky",
  task_id: "66666666-6666-4666-8666-666666666603",
  title: "Can I quote the bestseller line in ads?",
  detail: "…",
  options: ["Send it back to the writer", "Approve despite the rules"],
  payload: {},
  due: "T3 is paused until you answer",
  urgency: "today",
  status: "open",
  created_at: "2026-12-01T00:00:00Z",
  resolved_at: null,
}

describe("mapInboxItem", () => {
  it("maps a row and resolves the task code", () => {
    const it = mapInboxItem(inboxRow, "T3")
    expect(it.kind).toBe("question")
    expect(it.agent).toBe("inky")
    expect(it.task).toBe("T3")
    expect(it.options).toEqual(["Send it back to the writer", "Approve despite the rules"])
    expect(it.urgency).toBe("today")
  })
})

const activityRow: Row<"activity_events"> = {
  workspace_id: WS,
  id: "88888888-8888-4888-8888-888888888806",
  campaign_id: "33333333-3333-4333-8333-333333333333",
  actor: "inky",
  kind: "ask",
  recipients: ["you"],
  text: "Can I quote the bestseller line?",
  artifact: { options: ["Yes, everywhere", "Organic posts only"] },
  created_at: "2026-12-11T08:00:00Z",
}

describe("mapActivityEvent", () => {
  it("maps recipients and artifact options", () => {
    const e = mapActivityEvent(activityRow)
    expect(e.actor).toBe("inky")
    expect(e.kind).toBe("ask")
    expect(e.recipients).toEqual(["you"])
    expect(e.artifact?.options).toEqual(["Yes, everywhere", "Organic posts only"])
  })

  it("reads the task code from the artifact, else from the text", () => {
    expect(mapActivityEvent({ ...activityRow, artifact: { task_code: "T4" }, text: "about T2" }).task).toBe("T4")
    expect(mapActivityEvent({ ...activityRow, artifact: {}, text: "Inky finished T12 — posts" }).task).toBe("T12")
    expect(mapActivityEvent({ ...activityRow, artifact: {}, text: "no code here" }).task).toBeUndefined()
  })
})

const chatRow: Row<"chats"> = {
  workspace_id: WS,
  id: "55555555-5555-4555-8555-555555555501",
  campaign_id: "33333333-3333-4333-8333-333333333333",
  title: "Book launch",
  preview: "Plan the launch…",
  is_campaign: true,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: new Date().toISOString(),
}

describe("mapChat", () => {
  it("maps a chat and derives a relative date", () => {
    const c = mapChat(chatRow)
    expect(c.title).toBe("Book launch")
    expect(c.campaign).toBe(true)
    expect(c.when).toBe("Today")
  })
})

const campaignRow: Row<"campaigns"> = {
  workspace_id: WS,
  id: "33333333-3333-4333-8333-333333333333",
  name: "Book launch · Jan 15",
  goal: "2,000 email sign-ups before Jan 15",
  status: "running",
  phase: "running",
  reply_mode: "approve",
  metrics: {
    kpis: [
      { k: "Sign-ups", v: "642", d: "+18% vs last week", goal: "of 2,000" },
      { k: "Cost per sign-up", v: "$0.06", d: "AI cost $38.40", goal: "target < $0.50" },
    ],
  },
  plan: {
    title: "Launch plan · The Ten Commandments of Investing",
    days: 69,
    phases: [{ name: "Warm-up", when: "Dec 15 – Jan 4", goal: "Build the list", items: ["Daily insight posts"] }],
    steps: [{ agent: "scout", what: "Research readers", out: "3 personas" }],
    kpis: [{ k: "Email sign-ups", v: "2,000", by: "Jan 15" }],
    budget: { ai: 40, ads: 0 },
  },
  start_date: "2026-12-01",
  end_date: "2027-02-15",
  budget_per_day: 12,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
}

describe("deriveCampaign", () => {
  const nowMs = new Date("2026-12-08T00:00:00Z").getTime()

  it("returns an empty bundle when there is no campaign", () => {
    const c = deriveCampaign(null, [], [], nowMs)
    expect(c.running).toBe(false)
    expect(c.items).toEqual([])
    expect(c.stuck).toEqual([])
    expect(c.plan).toEqual({ title: "", phases: [], steps: [], kpis: [], budget: { ai: 0, ads: 0 } })
  })

  it("derives metrics, inbox items and stuck tasks from rows", () => {
    const c = deriveCampaign(campaignRow, [taskRow], [inboxRow], nowMs)
    expect(c.running).toBe(true)
    expect(c.signups).toBe(642)
    expect(c.spend).toBe(38.4)
    expect(c.day).toBe(8)
    expect(c.plan.title).toBe("Launch plan · The Ten Commandments of Investing")
    expect(c.items).toHaveLength(1)
    expect(c.items[0].task).toBe("T3")
    expect(c.stuck.map((t) => t.id)).toEqual(["T3"])
  })
})

describe("parsePlan", () => {
  it("returns null for a non-object plan", () => {
    expect(parsePlan("nope")).toBeNull()
  })

  it("leaves missing parts empty instead of using the sample plan", () => {
    expect(parsePlan({ title: "Mine" })).toEqual({ title: "Mine", phases: [], steps: [], kpis: [], budget: { ai: 0, ads: 0 } })
    expect(parsePlan({})?.title).toBe("")
  })
})

describe("mapInboxItem comment replies (#125)", () => {
  it("carries the comment and Coco's draft from the payload", () => {
    const item = mapInboxItem({
      ...inboxRow,
      kind: "reply",
      agent_id: "coco",
      payload: { type: "comment_reply", channel: "facebook", author: "Minh", comment: "Is it free?", draft: "Yes.", reason: "each reply needs approval" },
    })
    expect(item.reply).toEqual({ channel: "facebook", author: "Minh", comment: "Is it free?", draft: "Yes.", reason: "each reply needs approval" })
  })

  it("leaves other items without a reply", () => {
    expect(mapInboxItem(inboxRow).reply).toBeUndefined()
  })
})

describe("parsePersonas", () => {
  it("is empty without personas in the plan", () => {
    expect(parsePersonas(null)).toEqual([])
    expect(parsePersonas({ title: "x" })).toEqual([])
    expect(deriveCampaign(null, [], []).personas).toEqual([])
  })

  it("maps persona cards, drops nameless ones and fills missing fields with empty text", () => {
    const personas = parsePersonas({ personas: [{ name: "Ambitious Anh", pain: "Saves but does not invest" }, { pain: "no name" }, "junk"] })
    expect(personas).toEqual([
      { id: "p1", name: "Ambitious Anh", age: "", where: "", job: "", pain: "Saves but does not invest", hook: "", channel: "", time: "", cta: "" },
    ])
  })
})
