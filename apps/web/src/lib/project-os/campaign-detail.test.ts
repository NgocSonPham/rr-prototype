import { afterEach, describe, expect, it, vi } from "vitest"
import {
  CAMPAIGN_DETAIL_STORAGE_PREFIX,
  addCampaignGoal,
  addCampaignMember,
  applyCampaignGoalPreset,
  approveCampaignDeliverable,
  createDefaultCampaignDetailState,
  createProjectCampaign,
  decideScoutRecommendation,
  deleteCampaignGoal,
  ensureCampaignDetail,
  evaluateCampaignHealth,
  getCampaignCrewContributions,
  getCampaignDetail,
  getCampaignDetailState,
  getCampaignGanttSummary,
  getCampaignGoalPresets,
  getProjectCampaignsState,
  getServerCampaignDetailState,
  publishCampaignDeliverableNow,
  removeCampaignMember,
  requestChangesCampaignDeliverable,
  rescheduleCampaignDeliverable,
  resetCampaignDetailStore,
  resetProjectCampaignsStore,
  subscribeCampaignDetail,
  triggerCampaignWorkflowRun,
  updateCampaignBrief,
  updateCampaignGoal,
  updateCampaignMember,
} from "./index"

afterEach(() => {
  vi.unstubAllGlobals()
  resetCampaignDetailStore()
  resetProjectCampaignsStore()
})

let seq = 0
function freshIds(): { orgSlug: string; projectId: string } {
  seq += 1
  return { orgSlug: `detail-org-${seq}-${Math.random().toString(36).slice(2, 7)}`, projectId: `detail-proj-${seq}` }
}

function preorder(orgSlug: string, projectId: string) {
  return getCampaignDetail(orgSlug, projectId, "camp-preorder-launch")!
}

describe("Campaign Detail seed quality", () => {
  it("seeds the full Book 2 Pre-Order Launch detail with phases, Gantt, deliverables, goals, team and recommendations", () => {
    const { orgSlug, projectId } = freshIds()
    const detail = preorder(orgSlug, projectId)
    expect(detail.campaignId).toBe("camp-preorder-launch")
    expect(detail.startDateIso).toBe("2027-01-05")
    expect(detail.totalDays).toBe(56)
    expect(detail.currentDay).toBe(22)
    expect(detail.phases.map((phase) => phase.name)).toEqual([
      "Warm-up & Chapter 1",
      "Pre-Order Push & Video Wave",
      "Launch Day · Feb 23",
      "Post-Launch & Bulk Orders",
    ])
    expect(detail.phases.filter((phase) => phase.status === "active")).toHaveLength(1)

    expect(detail.ganttTasks).toHaveLength(10)
    const channels = new Set(detail.ganttTasks.map((task) => task.channel))
    for (const channel of ["website", "linkedin", "facebook", "email", "video", "strategy"]) {
      expect(channels.has(channel as never)).toBe(true)
    }
    const lateTasks = detail.ganttTasks.filter((task) => task.status === "late")
    expect(lateTasks).toHaveLength(1)
    expect(lateTasks[0].daysLate).toBe(2)
    const waitingTasks = detail.ganttTasks.filter((task) => task.status === "waiting_go")
    expect(waitingTasks).toHaveLength(2)
    expect(waitingTasks.every((task) => Boolean(task.deliverableId))).toBe(true)
    expect(detail.ganttTasks.filter((task) => task.standing === true)).toHaveLength(1)
    expect(detail.ganttTasks.some((task) => task.deps.length > 0)).toBe(true)

    expect(detail.deliverables).toHaveLength(10)
    expect(detail.deliverables.map((item) => item.code)).toEqual([
      "OUT-101",
      "OUT-102",
      "OUT-103",
      "OUT-104",
      "OUT-105",
      "OUT-106",
      "OUT-107",
      "OUT-108",
      "OUT-109",
      "OUT-110",
    ])
    expect(detail.deliverables.filter((item) => item.status === "published")).toHaveLength(5)
    expect(detail.deliverables.filter((item) => item.status === "waiting_go")).toHaveLength(3)
    expect(detail.deliverables.filter((item) => item.status === "scheduled")).toHaveLength(2)

    const out101 = detail.deliverables.find((item) => item.code === "OUT-101")!
    expect(out101.publications.map((pub) => pub.channel).sort()).toEqual([
      "facebook",
      "linkedin",
      "website",
    ])
    const urls = out101.publications.map((pub) => pub.publishedUrl)
    expect(new Set(urls).size).toBe(3)
    expect(out101.publications.every((pub) => pub.status === "published" && pub.publishedAt)).toBe(true)
    expect(out101.publications.every((pub) => (pub.metrics?.views ?? 0) > 0)).toBe(true)

    const out102 = detail.deliverables.find((item) => item.code === "OUT-102")!
    expect(out102.kind).toBe("video")
    expect(out102.publications.map((pub) => pub.channel).sort()).toEqual(["facebook", "linkedin"])
    expect(out102.artifact.kind).toBe("video")

    const out103 = detail.deliverables.find((item) => item.code === "OUT-103")!
    expect(out103.publications.map((pub) => pub.channel).sort()).toEqual(["facebook", "linkedin"])
    const out104 = detail.deliverables.find((item) => item.code === "OUT-104")!
    expect(out104.publications.map((pub) => pub.channel).sort()).toEqual(["email", "website"])
    const out105 = detail.deliverables.find((item) => item.code === "OUT-105")!
    expect(out105.publications.map((pub) => pub.channel)).toEqual(["website"])

    for (const code of ["OUT-106", "OUT-107", "OUT-108"]) {
      const waiting = detail.deliverables.find((item) => item.code === code)!
      expect(waiting.status).toBe("waiting_go")
      expect(waiting.publications.every((pub) => pub.status === "waiting_go")).toBe(true)
      expect(waiting.approvalMeta?.approvalId).toBeTruthy()
    }
    const out109 = detail.deliverables.find((item) => item.code === "OUT-109")!
    expect(out109.publications.map((pub) => pub.channel).sort()).toEqual(["facebook", "linkedin"])
    const out110 = detail.deliverables.find((item) => item.code === "OUT-110")!
    expect(out110.publications.map((pub) => pub.channel).sort()).toEqual(["email", "linkedin"])
    expect(
      [...out109.publications, ...out110.publications].every(
        (pub) => pub.status === "scheduled" && Boolean(pub.scheduledFor),
      ),
    ).toBe(true)

    for (const deliverable of detail.deliverables) {
      expect(deliverable.savedAsset.scope).toBe("project")
      expect(deliverable.savedAsset.origin).not.toContain(deliverable.code)
      expect(deliverable.savedAsset.origin).not.toContain(deliverable.id)
    }

    expect(detail.goals).toHaveLength(4)
    expect(detail.goals.map((goal) => `${goal.title}:${goal.current}/${goal.target}`)).toEqual([
      "Consented Pre-Order Leads:420/1000",
      "Pre-Order Copies Reserved:215/500",
      "Published Launch Deliverables:14/20",
      "Warm Bulk-Order Handoffs:6/15",
    ])
    expect(detail.team).toHaveLength(4)
    expect(detail.team.find((member) => member.name === "Sonny")).toMatchObject({
      role: "owner",
      status: "active",
    })
    expect(detail.team.find((member) => member.name === "Elena Tran")).toMatchObject({
      role: "approver",
      status: "active",
    })
    expect(detail.team.find((member) => member.name === "Marcus Lee")).toMatchObject({
      role: "approver",
      status: "revoked",
    })
    expect(detail.team.find((member) => member.name === "San Eng")).toMatchObject({
      role: "follower",
      status: "active",
    })
    expect(detail.scoutRecommendations).toHaveLength(3)
    expect(detail.scoutRecommendations.every((rec) => rec.status === "open")).toBe(true)
    expect(detail.runs.length).toBeGreaterThanOrEqual(3)
    expect(detail.briefOverride.keyMessages.length).toBeGreaterThan(0)
  })

  it("seeds the Asia Keynote and Website/Fanpage Sprint campaigns with the required counts", () => {
    const { orgSlug, projectId } = freshIds()
    const asia = getCampaignDetail(orgSlug, projectId, "camp-asia-keynote-bulk")!
    expect(asia.deliverables).toHaveLength(6)
    expect(asia.deliverables.filter((item) => item.status === "published")).toHaveLength(2)
    expect(asia.deliverables.filter((item) => item.status === "waiting_go")).toHaveLength(2)
    expect(asia.deliverables.filter((item) => item.status === "scheduled")).toHaveLength(2)
    expect(asia.ganttTasks).toHaveLength(6)
    expect(asia.goals).toHaveLength(3)
    expect(asia.team).toHaveLength(3)

    const sprint = getCampaignDetail(orgSlug, projectId, "camp-website-fanpage-sprint")!
    expect(sprint.deliverables).toHaveLength(5)
    expect(sprint.deliverables.filter((item) => item.status === "published")).toHaveLength(3)
    expect(sprint.deliverables.filter((item) => item.status === "waiting_go")).toHaveLength(0)
    expect(sprint.deliverables.filter((item) => item.status === "scheduled")).toHaveLength(2)
    expect(sprint.ganttTasks).toHaveLength(5)
    expect(sprint.goals).toHaveLength(3)
    expect(sprint.team).toHaveLength(3)
  })

  it("contains zero currency/spend/cost fields or strings and zero emojis", () => {
    const serialized = JSON.stringify(createDefaultCampaignDetailState())
    expect(serialized).not.toContain("$")
    expect(serialized).not.toMatch(/\bUSD\b/i)
    expect(serialized).not.toMatch(/budgetUsd|adSpend|budget|spend|\bcpc\b|\broas\b|\bcost\b/i)
    expect(serialized).not.toMatch(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u)
    expect(serialized).toContain("Education, not investment advice")
  })
})

describe("Campaign Detail store core and ensureCampaignDetail", () => {
  it("provides stable SSR snapshot, hooks into localStorage, and isolates org/project scopes", () => {
    const server = getServerCampaignDetailState()
    expect(getServerCampaignDetailState()).toBe(server)
    expect(server).toEqual({ byCampaignId: {} })

    const storage = new Map<string, string>()
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => void storage.set(key, value),
        removeItem: (key: string) => void storage.delete(key),
      },
    })
    const { orgSlug, projectId } = freshIds()
    const state = getCampaignDetailState(orgSlug, projectId)
    expect(Object.keys(state.byCampaignId).sort()).toEqual([
      "camp-asia-keynote-bulk",
      "camp-daily-ai-trend-posts",
      "camp-preorder-launch",
      "camp-website-fanpage-sprint",
    ])
    addCampaignGoal(orgSlug, projectId, "camp-preorder-launch", {
      title: "Persisted goal",
      category: "output",
      unit: "outputs",
      current: 1,
      target: 5,
      sourceLabel: "Outputs Hub",
      paceStatus: "on_track",
    })
    expect(storage.has(`${CAMPAIGN_DETAIL_STORAGE_PREFIX}${orgSlug}.${projectId}`)).toBe(true)
    const other = getCampaignDetailState(orgSlug, `${projectId}-other`)
    expect(other).not.toBe(state)
    expect(
      getCampaignDetail(orgSlug, `${projectId}-other`, "camp-preorder-launch")!.goals.some(
        (goal) => goal.title === "Persisted goal",
      ),
    ).toBe(false)
  })

  it("ensures a default detail for any newly created campaign", () => {
    const { orgSlug, projectId } = freshIds()
    const campaign = createProjectCampaign(orgSlug, projectId, {
      name: "Chapter 1 Giveaway Push",
      goal: "Grow the Chapter 1 giveaway list.",
      timeframe: "Jan 2027",
      channels: ["website", "email"],
    })
    const detail = getCampaignDetail(orgSlug, projectId, campaign.id)
    expect(detail).not.toBeNull()
    expect(detail!.campaignId).toBe(campaign.id)
    expect(detail!.phases).toHaveLength(3)
    expect(detail!.phases[0].status).toBe("active")
    expect(detail!.goals).toHaveLength(4)
    expect(detail!.team[0]).toMatchObject({ role: "owner", status: "active" })
    expect(detail!.ganttTasks.length).toBeGreaterThanOrEqual(1)

    const again = ensureCampaignDetail(orgSlug, projectId, campaign)
    expect(again).toBe(detail)
    expect(getCampaignDetail(orgSlug, projectId, "missing-campaign")).toBeNull()
  })
})

describe("Campaign Detail evaluators", () => {
  it("evaluates health, counts and per-channel publication breakdown", () => {
    const { orgSlug, projectId } = freshIds()
    const detail = preorder(orgSlug, projectId)
    const evaluation = evaluateCampaignHealth(detail)
    expect(evaluation.health).toBe("needs_attention")
    expect(evaluation.score).toBe(79)
    expect(evaluation.waitingGoCount).toBe(3)
    expect(evaluation.publishedCount).toBe(5)
    expect(evaluation.scheduledCount).toBe(2)
    expect(evaluation.draftCount).toBe(0)
    expect(evaluation.lateTasksCount).toBe(1)
    expect(evaluation.reasons.join(" ")).toMatch(/late/i)
    expect(evaluation.reasons.join(" ")).toMatch(/waiting for Human GO/i)
    expect(evaluation.channelBreakdown).toHaveLength(5)

    const linkedin = evaluation.channelBreakdown.find((entry) => entry.channel === "linkedin")!
    expect(linkedin.published).toBe(3)
    expect(linkedin.scheduled).toBe(2)
    expect(linkedin.waitingGo).toBe(2)
    expect(linkedin.views).toBeGreaterThan(0)
    expect(linkedin.engagements).toBeGreaterThan(0)
    expect(linkedin.leads).toBeGreaterThan(0)
    const telegram = evaluation.channelBreakdown.find((entry) => entry.channel === "telegram")!
    expect(telegram.published).toBe(0)

    const sprint = getCampaignDetail(orgSlug, projectId, "camp-website-fanpage-sprint")!
    expect(evaluateCampaignHealth(sprint).health).toBe("on_track")
    expect(evaluateCampaignHealth(sprint).score).toBe(100)
    const alerted = evaluateCampaignHealth(sprint, 2)
    expect(alerted.health).toBe("at_risk")
    expect(alerted.score).toBe(80)
    expect(alerted.reasons.join(" ")).toMatch(/connector alerts/i)
  })

  it("summarizes the Gantt timeline and crew contributions", () => {
    const { orgSlug, projectId } = freshIds()
    const detail = preorder(orgSlug, projectId)
    const gantt = getCampaignGanttSummary(detail)
    expect(gantt.total).toBe(10)
    expect(gantt.done).toBe(4)
    expect(gantt.late.map((task) => task.code)).toEqual(["BK2-04"])
    expect(gantt.waitingGo.map((task) => task.code)).toEqual(["BK2-06", "BK2-07"])
    expect(gantt.activePhaseName).toBe("Pre-Order Push & Video Wave")

    const crew = getCampaignCrewContributions(detail)
    const inky = crew.find((entry) => entry.agentId === "inky")!
    expect(inky.deliverableCount).toBe(7)
    expect(inky.publishedCount).toBe(4)
    expect(inky.waitingGoCount).toBe(2)
    expect(inky.taskCount).toBe(7)
    const coco = crew.find((entry) => entry.agentId === "coco")!
    expect(coco).toMatchObject({ deliverableCount: 2, publishedCount: 1, waitingGoCount: 1, taskCount: 1 })
    expect(crew.find((entry) => entry.agentId === "cleo")?.taskCount).toBe(1)
    expect(crew.find((entry) => entry.agentId === "scout")?.taskCount).toBe(1)
  })

  it("returns goal presets for all three preset ids", () => {
    for (const presetId of ["book_launch", "lead_gen", "website_conversion"] as const) {
      const presets = getCampaignGoalPresets(presetId)
      expect(presets.length).toBeGreaterThanOrEqual(3)
      for (const preset of presets) {
        expect(preset.title.length).toBeGreaterThan(0)
        expect(["acquisition", "output", "conversion", "engagement"]).toContain(preset.category)
        expect(preset.target).toBeGreaterThan(0)
        expect(preset.current).toBe(0)
        expect(preset.sourceLabel.length).toBeGreaterThan(0)
      }
      expect(getCampaignGoalPresets(presetId)).toEqual(presets)
    }
    expect(getCampaignGoalPresets("book_launch")[0].title).toBe("Consented Pre-Order Leads")
  })
})

describe("Deliverable mutations and parent campaign sync", () => {
  it("approves a waiting deliverable into scheduled state and syncs parent summary", () => {
    const { orgSlug, projectId } = freshIds()
    const approved = approveCampaignDeliverable(
      orgSlug,
      projectId,
      "camp-preorder-launch",
      "deliv-out-106",
      "Elena Tran",
      "2027-02-15T09:00:00.000Z",
    )!
    expect(approved.status).toBe("scheduled")
    expect(approved.publications.every((pub) => pub.status === "scheduled")).toBe(true)
    expect(approved.publications.every((pub) => pub.scheduledFor === "2027-02-15T09:00:00.000Z")).toBe(
      true,
    )
    expect(approved.approvalMeta?.decidedBy).toBe("Elena Tran")
    expect(approved.approvalMeta?.decidedAt).toBeTruthy()

    const parent = getProjectCampaignsState(orgSlug, projectId).campaigns.find(
      (campaign) => campaign.id === "camp-preorder-launch",
    )!
    expect(parent.waitingGoCount).toBe(2)
    expect(parent.deliverablesTotal).toBe(10)
    expect(parent.deliverablesReady).toBe(8)
    expect(parent.health).toBe("needs_attention")
    expect(
      approveCampaignDeliverable(orgSlug, projectId, "camp-preorder-launch", "missing", "Sonny"),
    ).toBeNull()
  })

  it("requests changes with feedback and moves publications back to draft", () => {
    const { orgSlug, projectId } = freshIds()
    const changed = requestChangesCampaignDeliverable(
      orgSlug,
      projectId,
      "camp-preorder-launch",
      "deliv-out-107",
      "Tighten the Asia event call to action.",
      "Elena Tran",
    )!
    expect(changed.status).toBe("changes_requested")
    expect(changed.publications.every((pub) => pub.status === "draft")).toBe(true)
    expect(changed.publications.every((pub) => !pub.scheduledFor)).toBe(true)
    expect(changed.approvalMeta?.revisionNote).toBe("Tighten the Asia event call to action.")
    expect(changed.approvalMeta?.decidedBy).toBe("Elena Tran")
    const parent = getProjectCampaignsState(orgSlug, projectId).campaigns.find(
      (campaign) => campaign.id === "camp-preorder-launch",
    )!
    expect(parent.waitingGoCount).toBe(2)
    const evaluation = evaluateCampaignHealth(preorder(orgSlug, projectId))
    expect(evaluation.draftCount).toBe(1)
  })

  it("publishes now with live links and metrics, and reschedules pending deliverables", () => {
    const { orgSlug, projectId } = freshIds()
    const published = publishCampaignDeliverableNow(
      orgSlug,
      projectId,
      "camp-preorder-launch",
      "deliv-out-109",
      "Sonny",
    )!
    expect(published.status).toBe("published")
    expect(published.publications.every((pub) => pub.status === "published")).toBe(true)
    expect(published.publications.every((pub) => Boolean(pub.publishedUrl))).toBe(true)
    expect(published.publications.every((pub) => Boolean(pub.publishedAt))).toBe(true)
    expect(published.publications.every((pub) => pub.metrics !== undefined)).toBe(true)
    expect(published.publications.map((pub) => pub.publishedUrl)).toEqual([
      "https://www.linkedin.com/posts/saneng-out-109",
      "https://www.facebook.com/workoptional/posts/out-109",
    ])

    const rescheduled = rescheduleCampaignDeliverable(
      orgSlug,
      projectId,
      "camp-preorder-launch",
      "deliv-out-110",
      "2027-02-21T08:00:00.000Z",
    )!
    expect(rescheduled.status).toBe("scheduled")
    expect(rescheduled.publications.every((pub) => pub.scheduledFor === "2027-02-21T08:00:00.000Z")).toBe(
      true,
    )
    expect(
      rescheduleCampaignDeliverable(orgSlug, projectId, "camp-preorder-launch", "deliv-out-109", "2027-03-01"),
    ).toMatchObject({ status: "published" })
    expect(
      rescheduleCampaignDeliverable(orgSlug, projectId, "camp-preorder-launch", "missing", "2027-03-01"),
    ).toBeNull()
  })

  it("triggers a workflow run that appends a run and draft deliverable and syncs parent totals", () => {
    const { orgSlug, projectId } = freshIds()
    const result = triggerCampaignWorkflowRun(orgSlug, projectId, "camp-preorder-launch", {
      workflowId: "wf-book2-weekly-campaign",
      workflowName: "Book 2 Weekly Social Campaign",
      agentId: "inky",
      channels: ["linkedin", "facebook"],
      actorName: "Sonny",
    })!
    expect(result.run.id).toMatch(/^run_CAMP_CAMP_PREORDER_LAUNCH_/)
    expect(result.run.status).toBe("succeeded")
    expect(result.run.triggeredBy).toBe("Sonny")
    expect(result.run.workflowId).toBe("wf-book2-weekly-campaign")
    expect(result.run.deliverableIds).toEqual([result.deliverable.id])
    expect(result.run.summary).toContain("OUT-111")
    expect(result.deliverable.code).toBe("OUT-111")
    expect(result.deliverable.status).toBe("draft")
    expect(result.deliverable.workflowId).toBe("wf-book2-weekly-campaign")
    expect(result.deliverable.runId).toBe(result.run.id)
    expect(result.deliverable.publications.map((pub) => pub.channel)).toEqual(["linkedin", "facebook"])
    expect(result.deliverable.publications.every((pub) => pub.status === "draft")).toBe(true)
    expect(result.deliverable.savedAsset.scope).toBe("project")
    expect(result.deliverable.savedAsset.origin).toBe("Workflow · Book 2 Weekly Social Campaign")
    expect(result.deliverable.savedAsset.origin).not.toContain(result.deliverable.code)

    const detail = preorder(orgSlug, projectId)
    expect(detail.deliverables).toHaveLength(11)
    expect(detail.runs.some((run) => run.id === result.run.id)).toBe(true)
    const parent = getProjectCampaignsState(orgSlug, projectId).campaigns.find(
      (campaign) => campaign.id === "camp-preorder-launch",
    )!
    expect(parent.deliverablesTotal).toBe(11)
    expect(
      triggerCampaignWorkflowRun(orgSlug, projectId, "missing", {
        workflowId: "wf-x",
        workflowName: "Missing",
        actorName: "Sonny",
      }),
    ).toBeNull()
  })
})

describe("Goals, team, brief and Scout recommendations mutations", () => {
  it("adds, updates and deletes goals and applies presets without duplicating titles", () => {
    const { orgSlug, projectId } = freshIds()
    const added = addCampaignGoal(orgSlug, projectId, "camp-preorder-launch", {
      title: "Chapter 1 Giveaway Claims",
      category: "conversion",
      unit: "claims",
      current: 12,
      target: 100,
      sourceLabel: "Website Analytics",
      trendDelta: "+4 this week",
      paceStatus: "on_track",
    })!
    expect(added.id).toBe("goal-chapter-1-giveaway-claims")
    const updated = updateCampaignGoal(orgSlug, projectId, "camp-preorder-launch", added.id, {
      current: 25,
      target: 120,
      paceStatus: "ahead",
    })!
    expect(updated).toMatchObject({ current: 25, target: 120, paceStatus: "ahead", title: added.title })
    expect(
      updateCampaignGoal(orgSlug, projectId, "camp-preorder-launch", "missing", { current: 1 }),
    ).toBeNull()
    expect(deleteCampaignGoal(orgSlug, projectId, "camp-preorder-launch", added.id)).toBe(true)
    expect(deleteCampaignGoal(orgSlug, projectId, "camp-preorder-launch", added.id)).toBe(false)

    const before = preorder(orgSlug, projectId).goals
    const applied = applyCampaignGoalPreset(
      orgSlug,
      projectId,
      "camp-preorder-launch",
      "website_conversion",
    )!
    expect(applied).toHaveLength(before.length + 4)
    const titles = applied.map((goal) => goal.title)
    expect(titles.filter((title) => title === "Website FAQ Views")).toHaveLength(1)
    const again = applyCampaignGoalPreset(
      orgSlug,
      projectId,
      "camp-preorder-launch",
      "website_conversion",
    )!
    expect(again).toHaveLength(applied.length)
    const bookPreset = applyCampaignGoalPreset(
      orgSlug,
      projectId,
      "camp-preorder-launch",
      "book_launch",
    )!
    const leadsGoal = bookPreset.find((goal) => goal.title === "Consented Pre-Order Leads")!
    expect(leadsGoal.current).toBe(420)
    expect(leadsGoal.target).toBe(1000)
  })

  it("adds, updates, removes team members and updates the brief override", () => {
    const { orgSlug, projectId } = freshIds()
    const member = addCampaignMember(orgSlug, projectId, "camp-preorder-launch", {
      name: "Linh Nguyen",
      email: "linh@workoptional.ai",
      role: "approver",
      notifyOn: ["waiting_go", "published"],
    })!
    expect(member.id).toBe("tm-linh-workoptional-ai")
    expect(member.status).toBe("active")
    const updated = updateCampaignMember(orgSlug, projectId, "camp-preorder-launch", member.id, {
      role: "follower",
      status: "revoked",
      notifyOn: ["health_drop"],
    })!
    expect(updated).toMatchObject({ role: "follower", status: "revoked", notifyOn: ["health_drop"] })
    expect(
      updateCampaignMember(orgSlug, projectId, "camp-preorder-launch", "missing", { role: "owner" }),
    ).toBeNull()
    expect(removeCampaignMember(orgSlug, projectId, "camp-preorder-launch", member.id)).toBe(true)
    expect(removeCampaignMember(orgSlug, projectId, "camp-preorder-launch", member.id)).toBe(false)

    const brief = updateCampaignBrief(orgSlug, projectId, "camp-preorder-launch", {
      angle: "Lead with Chapter 1 reader stories.",
      keyMessages: ["Education, not investment advice.", "Start with the human problem."],
    })!
    expect(brief.angle).toBe("Lead with Chapter 1 reader stories.")
    expect(brief.keyMessages).toHaveLength(2)
    expect(brief.targetAudience).toContain("AI-ready founders")
  })

  it("decides Scout recommendations and rejects unknown ids", () => {
    const { orgSlug, projectId } = freshIds()
    const applied = decideScoutRecommendation(
      orgSlug,
      projectId,
      "camp-preorder-launch",
      "rec-preorder-approve-go",
      "applied",
    )!
    expect(applied.status).toBe("applied")
    const dismissed = decideScoutRecommendation(
      orgSlug,
      projectId,
      "camp-preorder-launch",
      "rec-preorder-carousel-slot",
      "dismissed",
    )!
    expect(dismissed.status).toBe("dismissed")
    expect(
      decideScoutRecommendation(orgSlug, projectId, "camp-preorder-launch", "missing", "applied"),
    ).toBeNull()
    const recs = preorder(orgSlug, projectId).scoutRecommendations
    expect(recs.find((rec) => rec.id === "rec-preorder-approve-go")?.status).toBe("applied")
    expect(recs.find((rec) => rec.id === "rec-preorder-facebook-health")?.status).toBe("open")
  })
})

describe("Campaign Detail edge cases and subscriptions", () => {
  it("returns null or safe no-ops for missing campaigns, deliverables and invalid inputs", () => {
    const { orgSlug, projectId } = freshIds()
    expect(
      approveCampaignDeliverable(orgSlug, projectId, "missing", "missing", "Sonny"),
    ).toBeNull()
    expect(
      requestChangesCampaignDeliverable(orgSlug, projectId, "missing", "missing", "feedback", "Sonny"),
    ).toBeNull()
    expect(
      publishCampaignDeliverableNow(orgSlug, projectId, "missing", "missing", "Sonny"),
    ).toBeNull()
    expect(
      addCampaignGoal(orgSlug, projectId, "missing", {
        title: "New goal",
        category: "output",
        unit: "outputs",
        current: 0,
        target: 1,
        sourceLabel: "Outputs Hub",
        paceStatus: "on_track",
      }),
    ).toBeNull()
    expect(
      addCampaignGoal(orgSlug, projectId, "camp-preorder-launch", {
        title: "   ",
        category: "output",
        unit: "outputs",
        current: 0,
        target: 1,
        sourceLabel: "Outputs Hub",
        paceStatus: "on_track",
      }),
    ).toBeNull()
    expect(
      addCampaignMember(orgSlug, projectId, "camp-preorder-launch", {
        name: "",
        email: "a@b.test",
        role: "follower",
      }),
    ).toBeNull()
    expect(
      removeCampaignMember(orgSlug, projectId, "camp-preorder-launch", "missing"),
    ).toBe(false)
    expect(updateCampaignBrief(orgSlug, projectId, "missing", { angle: "x" })).toBeNull()
    expect(
      applyCampaignGoalPreset(orgSlug, projectId, "missing", "book_launch"),
    ).toBeNull()
  })

  it("publishing a waiting deliverable now removes its waiting GO count and updates parent health", () => {
    const { orgSlug, projectId } = freshIds()
    const before = evaluateCampaignHealth(preorder(orgSlug, projectId))
    expect(before.waitingGoCount).toBe(3)

    const published = publishCampaignDeliverableNow(
      orgSlug,
      projectId,
      "camp-preorder-launch",
      "deliv-out-108",
      "Sonny",
    )!
    expect(published.status).toBe("published")
    expect(published.publications[0]).toMatchObject({
      channel: "email",
      status: "published",
      publishedUrl: "https://workoptional.ai/email/out-108",
    })
    expect(published.approvalMeta?.decidedBy).toBe("Sonny")

    const after = evaluateCampaignHealth(preorder(orgSlug, projectId))
    expect(after.waitingGoCount).toBe(2)
    expect(after.publishedCount).toBe(6)
    expect(after.score).toBeGreaterThan(before.score)
    const parent = getProjectCampaignsState(orgSlug, projectId).campaigns.find(
      (campaign) => campaign.id === "camp-preorder-launch",
    )!
    expect(parent.waitingGoCount).toBe(2)
    expect(parent.deliverablesReady).toBe(8)
  })

  it("treats approving an already-published deliverable as a safe no-op", () => {
    const { orgSlug, projectId } = freshIds()
    const before = preorder(orgSlug, projectId).deliverables.find((item) => item.code === "OUT-101")!
    const result = approveCampaignDeliverable(
      orgSlug,
      projectId,
      "camp-preorder-launch",
      "deliv-out-101",
      "Sonny",
    )
    expect(result).toEqual(before)
  })

  it("notifies detail subscribers on mutations and resets cleanly", () => {
    const { orgSlug, projectId } = freshIds()
    const listener = vi.fn()
    const unsubscribe = subscribeCampaignDetail(orgSlug, projectId, listener)
    addCampaignGoal(orgSlug, projectId, "camp-preorder-launch", {
      title: "Subscription goal",
      category: "output",
      unit: "outputs",
      current: 0,
      target: 4,
      sourceLabel: "Outputs Hub",
      paceStatus: "on_track",
    })
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
    addCampaignGoal(orgSlug, projectId, "camp-preorder-launch", {
      title: "Second goal",
      category: "output",
      unit: "outputs",
      current: 0,
      target: 4,
      sourceLabel: "Outputs Hub",
      paceStatus: "on_track",
    })
    expect(listener).toHaveBeenCalledTimes(1)
    resetCampaignDetailStore(orgSlug, projectId)
    expect(
      preorder(orgSlug, projectId).goals.some((goal) => goal.title === "Subscription goal"),
    ).toBe(false)
  })
})
