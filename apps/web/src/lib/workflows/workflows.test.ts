import { afterEach, describe, expect, it, vi } from "vitest"
import {
  DEFAULT_PUBLISHED_AGENT_IDS,
  WORKFLOWS_STORAGE_PREFIX,
  addWorkflowStep,
  createWorkflow,
  deleteWorkflow,
  discardWorkflowDraft,
  duplicateWorkflow,
  getServerWorkflowsState,
  getWorkflowConnectorHealth,
  getWorkflowsForAgent,
  getWorkflowsState,
  moveWorkflowStep,
  publishWorkflowVersion,
  removeWorkflowStep,
  resetWorkflowsStore,
  rollbackWorkflowVersion,
  runWorkflowDryRun,
  saveWorkflowDraft,
  subscribeWorkflows,
  toggleWorkflowStatus,
  updateTriggerBinding,
  updateWorkflowFollowers,
  updateWorkflowStep,
  validateWorkflowForPublish,
  type AgentWorkflowStep,
  type HumanGoWorkflowStep,
  type WorkflowDefinition,
  type WorkflowShowcaseArtifact,
  type WorkflowTriggerBinding,
} from "./index"

afterEach(() => {
  vi.unstubAllGlobals()
  resetWorkflowsStore()
})

function org(): string {
  return `acme-${Math.random().toString(36).slice(2, 10)}`
}

function simpleAgentStep(id: string, agentId = "inky"): AgentWorkflowStep {
  return {
    id,
    kind: "agent",
    name: `Step ${id}`,
    agentId,
    agentVersion: 1,
    promptTemplate: "Draft the thing.",
  }
}

function simpleGoStep(id: string): HumanGoWorkflowStep {
  return {
    id,
    kind: "human_go",
    name: `GO ${id}`,
    approverRole: "org_admin",
    artifactTitle: "Draft artifact",
    checkpointKey: `checkpoint_${id}`,
    expiryHours: 24,
    reason: "Human approval required.",
  }
}

function makeArtifact(overrides: Partial<WorkflowShowcaseArtifact> = {}): WorkflowShowcaseArtifact {
  return {
    title: "Sample Deliverable",
    kind: "strategy",
    markdown: "# Sample deliverable",
    metrics: [{ label: "Status", value: "Ready" }],
    recommendedActions: [
      {
        id: "act-1",
        title: "Review sample output",
        impact: "high",
        targetLabel: "Approvals & Tasks",
        targetSection: "tasks",
      },
    ],
    ...overrides,
  }
}

const trigger = (id: string, patch: Partial<WorkflowTriggerBinding> = {}): WorkflowTriggerBinding => ({
  id,
  kind: "manual",
  label: "Manual trigger",
  enabled: true,
  pinnedVersion: 1,
  runAs: "company_admin",
  dedupeKeyTemplate: "${bindingId}:${runId}",
  samplePayload: { topic: "Book 2" },
  ...patch,
})

describe("seeded workflows", () => {
  it("seeds 9 flagship workflows across all 4 categories with clean copy", () => {
    resetWorkflowsStore("seed-org")
    const state = getWorkflowsState("seed-org")
    expect(state.workflows).toHaveLength(9)
    expect(new Set(state.workflows.map((workflow) => workflow.category))).toEqual(
      new Set(["strategy_audit", "content_video", "channel_ops", "lead_sales"]),
    )
    expect(state.workflows.every((workflow) => workflow.status === "active")).toBe(true)
    expect(state.workflows.map((workflow) => workflow.id)).toEqual([
      "wf-market-strategy-leads",
      "wf-website-fanpage-analyst",
      "wf-high-retention-video",
      "wf-book2-weekly-campaign",
      "wf-fanpage-comment-guard",
      "wf-mail-watcher-triage",
      "wf-lead-convert-sales",
      "wf-daily-ops-optimizer",
      "wf-daily-trend-20-posts",
    ])

    const copyStrings: string[] = []
    for (const workflow of state.workflows) {
      expect(workflow.description.length).toBeLessThanOrEqual(1024)
      expect(workflow.publishedSteps.length).toBeGreaterThan(0)
      expect(workflow.versions.length).toBeGreaterThanOrEqual(1)
      expect(workflow.versions[workflow.versions.length - 1].steps).toEqual(workflow.publishedSteps)
      expect(workflow.triggers.every((item) => item.pinnedVersion >= 1)).toBe(true)
      expect(workflow.ownerId).toBeTruthy()
      expect(workflow.ownerName).toBeTruthy()
      expect(Array.isArray(workflow.followers)).toBe(true)
      expect(typeof workflow.notifyOn.completed).toBe("boolean")
      expect(["company", "project"]).toContain(workflow.outputAssetScope)
      expect(workflow.showcaseArtifact?.recommendedActions?.length ?? 0).toBeGreaterThan(0)
      copyStrings.push(
        workflow.name,
        workflow.description,
        workflow.showcaseArtifact?.title ?? "",
        workflow.showcaseArtifact?.markdown ?? "",
        JSON.stringify(workflow.showcaseArtifact?.metrics ?? []),
        JSON.stringify(workflow.showcaseArtifact?.recommendedActions ?? []),
      )
      for (const step of workflow.publishedSteps) copyStrings.push(step.name)
    }
    const serialized = copyStrings.join("\n")
    expect(serialized).not.toContain("$")
    expect(serialized).not.toMatch(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u)
  })

  it("includes the 8th 1-agent Daily Ops Optimizer owned by Scout with schedule 18:30 ICT", () => {
    resetWorkflowsStore("seed-org")
    const workflow = getWorkflowsState("seed-org").workflows.find(
      (item) => item.id === "wf-daily-ops-optimizer",
    )!
    expect(workflow.name).toBe("Daily Workflow Performance & Optimization Review")
    expect(workflow.category).toBe("strategy_audit")
    expect(workflow.status).toBe("active")
    expect(workflow.ownerId).toBe("scout")
    expect(workflow.ownerName).toBe("Scout")
    expect(workflow.publishedSteps).toHaveLength(2)
    expect(workflow.publishedSteps[0].kind).toBe("agent")
    expect(workflow.publishedSteps[0].kind === "agent" && workflow.publishedSteps[0].agentId).toBe("scout")
    expect(workflow.publishedSteps[1].kind).toBe("human_go")

    const schedule = workflow.triggers.find((item) => item.kind === "schedule")!
    expect(schedule.cronExpr).toBe("30 18 * * *")
    expect(schedule.timezone).toBe("Asia/Ho_Chi_Minh")
    expect(workflow.triggers.some((item) => item.kind === "manual")).toBe(true)

    const markdown = workflow.showcaseArtifact?.markdown ?? ""
    expect(markdown).toContain("Facebook")
    expect(markdown).toContain("web.search loop")
    expect(markdown).toContain("Coco Book 2 lead capture lift")
    expect(markdown).toContain("Owner and Followers")
    expect(workflow.showcaseArtifact?.recommendedActions?.some((a) => a.targetSection === "connectors")).toBe(
      true,
    )
    expect(workflow.showcaseArtifact?.recommendedActions?.some((a) => a.targetSection === "brain")).toBe(
      true,
    )
  })

  it("seeds realistic run history with savedAsset contract on flagship workflows", () => {
    resetWorkflowsStore("seed-org")
    const state = getWorkflowsState("seed-org")
    for (const id of [
      "wf-website-fanpage-analyst",
      "wf-high-retention-video",
      "wf-market-strategy-leads",
      "wf-daily-ops-optimizer",
    ]) {
      const workflow = state.workflows.find((item) => item.id === id)!
      expect(workflow.runHistory.length).toBeGreaterThanOrEqual(1)
      expect(workflow.lastRunId).toBe(workflow.runHistory[0].runId)
      expect(workflow.lastRunAt).toBe(workflow.runHistory[0].startedAt)
      for (const run of workflow.runHistory) {
        expect(run.externalSideEffectsBlocked).toBe(true)
        expect(run.mode).toBe("dry_run")
        expect(run.runId.startsWith("run_WF_DRY_")).toBe(true)
        expect(Array.isArray(run.notifiedFollowers)).toBe(true)
        expect(run.savedAsset).toBeTruthy()
        const asset = run.savedAsset!
        expect(asset.scope).toBe("company")
        expect(asset.projectId).toBeNull()
        expect(asset.shared).toBe(true)
        expect(asset.bucket).toBe("rr-assets")
        expect(asset.objectPathHint).toMatch(/^seed-org\/company\/[0-9a-f-]{36}$/)
        expect(asset.category).toMatch(/^(document|media|report)$/)
        expect(asset.originLabel.startsWith("Workflow · ")).toBe(true)
        expect(asset.originLabel).not.toContain(workflow.id)
        expect(asset.tags.join(" ")).not.toContain(workflow.id)
        expect(asset.tags.join(" ")).not.toContain(run.runId)
        expect(asset.deliverableLink).toMatchObject({
          workflowId: workflow.id,
          runId: run.runId,
        })
        expect(asset.deliverableLink.stepRunId).toContain(run.runId)
        expect(asset.deliverableLink.outputKey).toBeTruthy()
      }
    }
    const video = state.workflows.find((item) => item.id === "wf-high-retention-video")!
    expect(video.runHistory.length).toBe(2)
    expect(video.runHistory.some((run) => run.steps.some((step) => step.status === "rework_passed"))).toBe(
      true,
    )
    expect(video.runHistory[0].savedAsset?.category).toBe("media")
    expect(video.runHistory[0].savedAsset?.originLabel).toBe("Workflow · Content")
    expect(video.runHistory[0].notifiedFollowers).toEqual(["Sonny", "Scout"])
  })
})

describe("store core, CRUD and persistence", () => {
  it("persists per-org state and exposes SSR-safe snapshots", () => {
    const storage = new Map<string, string>()
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => void storage.set(key, value),
        removeItem: (key: string) => void storage.delete(key),
      },
    })
    const slug = org()
    resetWorkflowsStore(slug)
    const created = createWorkflow(slug, {
      name: "Local persistence flow",
      category: "channel_ops",
      steps: [simpleAgentStep("s1")],
    })
    expect(storage.has(`${WORKFLOWS_STORAGE_PREFIX}${slug}`)).toBe(true)
    const stored = JSON.parse(storage.get(`${WORKFLOWS_STORAGE_PREFIX}${slug}`)!) as {
      workflows: WorkflowDefinition[]
    }
    expect(stored.workflows.some((workflow) => workflow.id === created.id)).toBe(true)
    expect(getServerWorkflowsState()).toEqual({ workflows: [] })
  })

  it("creates, duplicates, toggles status, deletes and notifies subscribers", () => {
    const slug = org()
    resetWorkflowsStore(slug)
    const listener = vi.fn()
    const unsubscribe = subscribeWorkflows(slug, listener)

    const created = createWorkflow(slug, {
      name: "Launch Copy Flow",
      category: "content_video",
      description: "Draft and review launch copy.",
      steps: [simpleAgentStep("s1", "inky"), simpleGoStep("s2")],
      triggers: [trigger("trg-1")],
      followers: [{ id: "sonny", name: "Sonny", role: "org_admin" }],
    })
    expect(created.id).toBe("wf-launch-copy-flow")
    expect(created.slug).toBe("launch-copy-flow")
    expect(created.status).toBe("draft")
    expect(created.currentVersion).toBe(0)
    expect(created.hasDraft).toBe(true)
    expect(created.publishedSteps).toEqual([])
    expect(created.draftSteps).toHaveLength(2)
    expect(created.ownerId).toBe("sonny")
    expect(created.ownerName).toBe("Sonny")
    expect(created.outputAssetScope).toBe("company")
    expect(created.runHistory).toEqual([])
    expect(listener).toHaveBeenCalledTimes(1)

    const published = publishWorkflowVersion(slug, created.id, "Initial launch")
    expect(published).toEqual({ ok: true, version: 1 })
    const afterPublish = getWorkflowsState(slug).workflows.find((item) => item.id === created.id)!
    expect(afterPublish.status).toBe("active")
    expect(afterPublish.hasDraft).toBe(false)
    expect(afterPublish.versions).toHaveLength(1)

    const copy = duplicateWorkflow(slug, created.id)!
    expect(copy.id).not.toBe(created.id)
    expect(copy.slug).toBe("launch-copy-flow-copy")
    expect(copy.name).toBe("Launch Copy Flow (Copy)")
    expect(copy.status).toBe("draft")
    expect(copy.currentVersion).toBe(0)
    expect(copy.publishedSteps).toEqual([])
    expect(copy.draftSteps).toEqual(afterPublish.publishedSteps)
    expect(copy.versions).toEqual([])
    expect(copy.runHistory).toEqual([])

    const toggledPaused = toggleWorkflowStatus(slug, created.id)!
    expect(toggledPaused.status).toBe("paused")
    expect(toggleWorkflowStatus(slug, created.id)!.status).toBe("active")
    expect(toggleWorkflowStatus(slug, "missing")).toBeNull()

    expect(deleteWorkflow(slug, copy.id)).toBe(true)
    expect(deleteWorkflow(slug, copy.id)).toBe(false)
    expect(getWorkflowsState(slug).workflows.some((item) => item.id === copy.id)).toBe(false)

    unsubscribe()
    const callsBefore = listener.mock.calls.length
    createWorkflow(slug, { name: "Silent flow", category: "strategy_audit" })
    expect(listener).toHaveBeenCalledTimes(callsBefore)
  })

  it("adds, updates, reorders and removes steps in the draft without touching published steps", () => {
    const slug = org()
    resetWorkflowsStore(slug)
    const workflow = createWorkflow(slug, {
      name: "Step editor flow",
      category: "content_video",
      steps: [simpleAgentStep("s1", "inky"), simpleAgentStep("s2", "ollie")],
    })
    expect(publishWorkflowVersion(slug, workflow.id).ok).toBe(true)

    const added = addWorkflowStep(slug, workflow.id, simpleGoStep("s3"), "s1")!
    expect(added.draftSteps?.map((step) => step.id)).toEqual(["s1", "s3", "s2"])
    expect(added.publishedSteps.map((step) => step.id)).toEqual(["s1", "s2"])

    const updated = updateWorkflowStep(slug, workflow.id, "s2", { name: "Renamed review step" })!
    expect(updated.draftSteps?.find((step) => step.id === "s2")?.name).toBe("Renamed review step")

    const movedUp = moveWorkflowStep(slug, workflow.id, "s2", "up")!
    expect(movedUp.draftSteps?.map((step) => step.id)).toEqual(["s1", "s2", "s3"])
    const movedDown = moveWorkflowStep(slug, workflow.id, "s1", "down")!
    expect(movedDown.draftSteps?.map((step) => step.id)).toEqual(["s2", "s1", "s3"])
    // Boundary move is a safe no-op.
    expect(moveWorkflowStep(slug, workflow.id, "s2", "up")?.draftSteps?.map((step) => step.id)).toEqual([
      "s2",
      "s1",
      "s3",
    ])

    const removed = removeWorkflowStep(slug, workflow.id, "s1")!
    expect(removed.draftSteps?.map((step) => step.id)).toEqual(["s2", "s3"])

    const discarded = discardWorkflowDraft(slug, workflow.id)!
    expect(discarded.hasDraft).toBe(false)
    expect(discarded.draftSteps?.map((step) => step.id)).toEqual(["s1", "s2"])
    expect(discarded.publishedSteps.map((step) => step.id)).toEqual(["s1", "s2"])
    expect(addWorkflowStep(slug, "missing", simpleGoStep("x"))).toBeNull()
  })

  it("updates trigger bindings and followers/notification routing", () => {
    const slug = org()
    resetWorkflowsStore(slug)
    const workflow = createWorkflow(slug, {
      name: "Trigger flow",
      category: "channel_ops",
      steps: [simpleAgentStep("s1", "coco")],
      triggers: [trigger("trg-1")],
    })
    const updated = updateTriggerBinding(slug, workflow.id, "trg-1", {
      label: "Comment received",
      kind: "connector_event",
      connectorId: "facebook-page",
      eventType: "comment.created",
      dedupeKeyTemplate: "${bindingId}:${eventId}",
    })!
    const binding = updated.triggers.find((item) => item.id === "trg-1")!
    expect(binding.label).toBe("Comment received")
    expect(binding.connectorId).toBe("facebook-page")
    expect(binding.dedupeKeyTemplate).toBe("${bindingId}:${eventId}")
    expect(updateTriggerBinding(slug, workflow.id, "missing", { label: "x" })?.triggers).toHaveLength(1)

    const withFollowers = updateWorkflowFollowers(
      slug,
      workflow.id,
      [
        { id: "sonny", name: "Sonny", role: "org_admin" },
        { id: "mai", name: "Mai", role: "member" },
      ],
      { completed: true, waitingGo: false, failed: true },
    )!
    expect(withFollowers.followers.map((follower) => follower.name)).toEqual(["Sonny", "Mai"])
    expect(withFollowers.notifyOn).toEqual({ completed: true, waitingGo: false, failed: true })
    expect(updateWorkflowFollowers(slug, "missing", [])).toBeNull()
  })
})

describe("validation and versioning", () => {
  it("blocks publish for 0 steps, >50 steps, unpublished agents, bad versions and long descriptions", () => {
    const slug = org()
    resetWorkflowsStore(slug)
    const empty = createWorkflow(slug, { name: "Empty flow", category: "strategy_audit" })
    const emptyResult = publishWorkflowVersion(slug, empty.id)
    expect(emptyResult.ok).toBe(false)
    if (!emptyResult.ok) expect(emptyResult.error).toMatch(/at least 1 step/i)

    const fiftyOneSteps = Array.from({ length: 51 }, (_, index) => simpleAgentStep(`s${index}`))
    const tooMany = createWorkflow(slug, {
      name: "Huge flow",
      category: "content_video",
      steps: fiftyOneSteps,
    })
    const tooManyResult = publishWorkflowVersion(slug, tooMany.id)
    expect(tooManyResult.ok).toBe(false)
    if (!tooManyResult.ok) expect(tooManyResult.error).toMatch(/at most 50 steps/i)

    const unpublishedAgent = createWorkflow(slug, {
      name: "Ghost flow",
      category: "content_video",
      steps: [simpleAgentStep("s1", "ghost-agent")],
    })
    const ghostResult = publishWorkflowVersion(slug, unpublishedAgent.id)
    expect(ghostResult.ok).toBe(false)
    if (!ghostResult.ok) expect(ghostResult.error).toMatch(/unpublished agent/i)

    const badVersion = createWorkflow(slug, {
      name: "Bad version flow",
      category: "content_video",
      steps: [{ ...simpleAgentStep("s1", "inky"), agentVersion: 0 }],
    })
    expect(publishWorkflowVersion(slug, badVersion.id).ok).toBe(false)

    const longDescription = createWorkflow(slug, {
      name: "Long description flow",
      category: "content_video",
      description: "x".repeat(1025),
      steps: [simpleAgentStep("s1")],
    })
    expect(publishWorkflowVersion(slug, longDescription.id).ok).toBe(false)

    const emptyName = createWorkflow(slug, {
      name: "Empty step name flow",
      category: "content_video",
      steps: [{ ...simpleAgentStep("s1"), name: "   " }],
    })
    expect(publishWorkflowVersion(slug, emptyName.id).ok).toBe(false)

    const valid = createWorkflow(slug, {
      name: "Valid flow",
      category: "content_video",
      steps: [simpleAgentStep("s1", "inky"), simpleGoStep("s2")],
    })
    expect(validateWorkflowForPublish({ ...valid, publishedSteps: valid.draftSteps ?? [], hasDraft: false }, DEFAULT_PUBLISHED_AGENT_IDS).ok).toBe(true)
  })

  it("publishes incrementing versions with snapshots and rollback restores exact steps", () => {
    const slug = org()
    resetWorkflowsStore(slug)
    const workflow = createWorkflow(slug, {
      name: "Versioned flow",
      category: "content_video",
      description: "Version one description",
      steps: [simpleAgentStep("s1", "inky")],
    })
    expect(publishWorkflowVersion(slug, workflow.id, "First publish")).toEqual({ ok: true, version: 1 })
    const v1 = getWorkflowsState(slug).workflows.find((item) => item.id === workflow.id)!
    expect(v1.currentVersion).toBe(1)
    expect(v1.versions).toHaveLength(1)
    expect(v1.versions[0]).toMatchObject({
      version: 1,
      summary: "First publish",
      description: "Version one description",
    })

    saveWorkflowDraft(slug, workflow.id, {
      description: "Version two description",
      steps: [simpleAgentStep("s1", "inky"), simpleAgentStep("s2", "ollie")],
    })
    expect(publishWorkflowVersion(slug, workflow.id, "Second publish")).toEqual({ ok: true, version: 2 })
    const v2 = getWorkflowsState(slug).workflows.find((item) => item.id === workflow.id)!
    expect(v2.currentVersion).toBe(2)
    expect(v2.publishedSteps.map((step) => step.id)).toEqual(["s1", "s2"])
    expect(v2.versions).toHaveLength(2)

    const rolledBack = rollbackWorkflowVersion(slug, workflow.id, 1)!
    expect(rolledBack.publishedSteps).toEqual(v1.publishedSteps)
    expect(rolledBack.description).toBe("Version one description")
    expect(rolledBack.currentVersion).toBe(3)
    expect(rolledBack.versions).toHaveLength(3)
    expect(rolledBack.versions[2].summary).toBe("Rolled back to version 1")
    expect(rollbackWorkflowVersion(slug, workflow.id, 99)).toBeNull()
    expect(rollbackWorkflowVersion(slug, "missing", 1)).toBeNull()
  })
})

describe("cross-module selectors", () => {
  it("returns accurate workflow backlinks per agent across all 8 agents", () => {
    resetWorkflowsStore("agents-org")
    const state = getWorkflowsState("agents-org")
    const idsFor = (agentId: string) =>
      getWorkflowsForAgent(state, agentId)
        .map((workflow) => workflow.id)
        .sort()

    expect(idsFor("inky")).toEqual(
      [
        "wf-high-retention-video",
        "wf-book2-weekly-campaign",
        "wf-lead-convert-sales",
        "wf-daily-trend-20-posts",
      ].sort(),
    )
    expect(idsFor("ollie")).toEqual(
      [
        "wf-website-fanpage-analyst",
        "wf-high-retention-video",
        "wf-book2-weekly-campaign",
        "wf-lead-convert-sales",
        "wf-daily-trend-20-posts",
      ].sort(),
    )
    expect(idsFor("scout")).toEqual(
      [
        "wf-market-strategy-leads",
        "wf-website-fanpage-analyst",
        "wf-high-retention-video",
        "wf-book2-weekly-campaign",
        "wf-mail-watcher-triage",
        "wf-daily-ops-optimizer",
        "wf-daily-trend-20-posts",
      ].sort(),
    )
    expect(idsFor("coco")).toEqual(["wf-fanpage-comment-guard", "wf-mail-watcher-triage"].sort())
    expect(idsFor("cleo")).toEqual(["wf-market-strategy-leads", "wf-lead-convert-sales"].sort())
    expect(idsFor("bea")).toEqual(
      ["wf-high-retention-video", "wf-book2-weekly-campaign", "wf-lead-convert-sales"].sort(),
    )
    expect(idsFor("zip")).toEqual([])
    expect(idsFor("chief")).toEqual(["wf-market-strategy-leads"])
    expect(idsFor("milo")).toEqual(["wf-daily-trend-20-posts"])
    expect(idsFor("vero")).toEqual(["wf-daily-trend-20-posts"])
    expect(getWorkflowsForAgent(state, "unknown")).toEqual([])
  })

  it("includes draft steps in agent backlinks", () => {
    const slug = org()
    resetWorkflowsStore(slug)
    const workflow = createWorkflow(slug, {
      name: "Draft backlink flow",
      category: "lead_sales",
      steps: [simpleAgentStep("s1", "inky")],
    })
    addWorkflowStep(slug, workflow.id, simpleAgentStep("s2", "coco"))
    const state = getWorkflowsState(slug)
    expect(getWorkflowsForAgent(state, "coco").map((item) => item.id)).toContain(workflow.id)
  })

  it("flags expired connectors on impacted workflows via getWorkflowConnectorHealth", () => {
    resetWorkflowsStore("health-org")
    const state = getWorkflowsState("health-org")
    const impactedFacebook = state.workflows
      .filter(
        (workflow) =>
          !getWorkflowConnectorHealth(workflow, ["facebook-page"]).healthy,
      )
      .map((workflow) => workflow.id)
      .sort()
    expect(impactedFacebook).toEqual(
      [
        "wf-website-fanpage-analyst",
        "wf-high-retention-video",
        "wf-book2-weekly-campaign",
        "wf-fanpage-comment-guard",
      ].sort(),
    )
    for (const id of [
      "wf-high-retention-video",
      "wf-book2-weekly-campaign",
      "wf-fanpage-comment-guard",
    ]) {
      const workflow = state.workflows.find((item) => item.id === id)!
      expect(getWorkflowConnectorHealth(workflow, ["facebook-page"])).toEqual({
        healthy: false,
        impactedConnectorIds: ["facebook-page"],
      })
    }
    const mailWatcher = state.workflows.find((item) => item.id === "wf-mail-watcher-triage")!
    expect(getWorkflowConnectorHealth(mailWatcher, ["facebook-page"])).toEqual({
      healthy: true,
      impactedConnectorIds: [],
    })
    expect(getWorkflowConnectorHealth(mailWatcher, ["gmail", "slack"])).toEqual({
      healthy: false,
      impactedConnectorIds: ["gmail"],
    })
  })
})

describe("safe dry-run engine", () => {
  it("runs flagship video workflow safely, stops at Human GO, and records artifact + savedAsset + run history", () => {
    const slug = org()
    resetWorkflowsStore(slug)
    const video = getWorkflowsState(slug).workflows.find(
      (item) => item.id === "wf-high-retention-video",
    )!
    const result = runWorkflowDryRun(slug, video.id)!
    expect(result.mode).toBe("dry_run")
    expect(result.externalSideEffectsBlocked).toBe(true)
    expect(result.workflowId).toBe(video.id)
    expect(result.workflowVersion).toBe(1)
    expect(result.runId).toMatch(/^run_WF_DRY_HIGH_RETENTION_VIDEO_/)
    expect(result.overallStatus).toBe("waiting_go")
    expect(result.approvalId).toMatch(/^appr_DRY_HIGH_RETENTION_VIDEO_/)
    expect(result.blockedConnectorIds).toEqual([])
    expect(result.producedArtifact?.title).toContain("42-Second 9:16 Rule 1 Script")
    expect(result.notifiedFollowers).toEqual(["Sonny", "Scout"])

    const goIndex = result.steps.findIndex((step) => step.status === "waiting_go")
    expect(goIndex).toBeGreaterThan(0)
    expect(result.steps.slice(0, goIndex).every((step) => step.status === "passed")).toBe(true)
    expect(result.steps.slice(goIndex + 1).every((step) => step.status === "simulated_skipped")).toBe(true)

    const connectorStep = result.steps.find((step) => step.kind === "connector_action")!
    expect(connectorStep.status).toBe("simulated_skipped")

    const savedAsset = result.savedAsset!
    expect(savedAsset.scope).toBe("company")
    expect(savedAsset.projectId).toBeNull()
    expect(savedAsset.shared).toBe(true)
    expect(savedAsset.bucket).toBe("rr-assets")
    expect(savedAsset.objectPathHint).toMatch(new RegExp(`^${slug}/company/[0-9a-f-]{36}$`))
    expect(savedAsset.category).toBe("media")
    expect(savedAsset.originLabel).toBe("Workflow · Content")
    expect(savedAsset.originLabel).not.toContain(video.id)
    expect(savedAsset.tags).toEqual(["Video storyboard"])
    expect(savedAsset.deliverableLink.workflowId).toBe(video.id)
    expect(savedAsset.deliverableLink.runId).toBe(result.runId)
    expect(savedAsset.deliverableLink.stepRunId).toContain(result.runId)
    expect(savedAsset.deliverableLink.outputKey).toBeTruthy()

    const state = getWorkflowsState(slug)
    const updated = state.workflows.find((item) => item.id === video.id)!
    expect(updated.lastRunId).toBe(result.runId)
    expect(updated.lastRunAt).toBe(result.startedAt)
    expect(updated.runHistory[0].runId).toBe(result.runId)
    expect(updated.runHistory.length).toBe(video.runHistory.length + 1)
  })

  it("simulates Quality Gate bounce-back only when simulateQualityRework is enabled", () => {
    const slug = org()
    resetWorkflowsStore(slug)
    const video = getWorkflowsState(slug).workflows.find(
      (item) => item.id === "wf-high-retention-video",
    )!
    const normal = runWorkflowDryRun(slug, video.id)!
    const normalGate = normal.steps.find((step) => step.kind === "quality_gate")!
    expect(normalGate.status).toBe("passed")

    const reworked = runWorkflowDryRun(slug, video.id, { simulateQualityRework: true })!
    const reworkGate = reworked.steps.find((step) => step.kind === "quality_gate")!
    expect(reworkGate.status).toBe("rework_passed")
    expect(reworkGate.summary).toContain("video-inky-script")
    expect(reworkGate.summary).toContain("attempt 1 of 2")
  })

  it("blocks at expired/disconnected connectors and reports blockedConnectorIds", () => {
    const slug = org()
    resetWorkflowsStore(slug)
    const guard = getWorkflowsState(slug).workflows.find(
      (item) => item.id === "wf-fanpage-comment-guard",
    )!
    const result = runWorkflowDryRun(slug, guard.id, {
      expiredConnectorIds: ["facebook-page"],
    })!
    expect(result.overallStatus).toBe("blocked_connector")
    expect(result.blockedConnectorIds).toEqual(["facebook-page"])
    expect(result.externalSideEffectsBlocked).toBe(true)
    const blocked = result.steps.find((step) => step.status === "blocked")!
    expect(blocked).toBeTruthy()
    expect(blocked.summary).toContain("facebook-page")
    expect(blocked.externalBlockedNote).toMatch(/blocked/i)
    expect(result.steps.filter((step) => step.status === "blocked")).toHaveLength(1)
    expect(result.steps.slice(result.steps.indexOf(blocked) + 1).every((step) => step.status === "simulated_skipped")).toBe(
      true,
    )

    // Video workflow with expired Page still flags connector block overall.
    const video = getWorkflowsState(slug).workflows.find(
      (item) => item.id === "wf-high-retention-video",
    )!
    const videoBlocked = runWorkflowDryRun(slug, video.id, {
      expiredConnectorIds: ["facebook-page"],
    })!
    expect(videoBlocked.overallStatus).toBe("blocked_connector")
    expect(videoBlocked.blockedConnectorIds).toEqual(["facebook-page"])
    expect(videoBlocked.steps.some((step) => step.status === "blocked")).toBe(true)
  })

  it("completes a workflow without Human GO and uses draft steps when useDraft is true", () => {
    const slug = org()
    resetWorkflowsStore(slug)
    const workflow = createWorkflow(slug, {
      name: "Completed flow",
      category: "strategy_audit",
      steps: [simpleAgentStep("s1", "scout")],
      showcaseArtifact: makeArtifact(),
    })
    expect(publishWorkflowVersion(slug, workflow.id).ok).toBe(true)
    const completed = runWorkflowDryRun(slug, workflow.id)!
    expect(completed.overallStatus).toBe("completed")
    expect(completed.approvalId).toBeUndefined()
    expect(completed.steps[0].status).toBe("passed")
    expect(completed.savedAsset?.scope).toBe("company")
    expect(completed.savedAsset?.originLabel).toBe("Workflow · Strategy")

    addWorkflowStep(slug, workflow.id, simpleAgentStep("s2", "inky"))
    // Published run still has one step; draft run has two.
    const publishedRun = runWorkflowDryRun(slug, workflow.id)!
    expect(publishedRun.steps).toHaveLength(1)
    const draftRun = runWorkflowDryRun(slug, workflow.id, { useDraft: true })!
    expect(draftRun.steps).toHaveLength(2)
    expect(runWorkflowDryRun(slug, "missing")).toBeNull()
  })

  it("respects follower notification flags for waiting GO, completed and failed statuses", () => {
    const slug = org()
    resetWorkflowsStore(slug)
    const workflow = createWorkflow(slug, {
      name: "Notify flow",
      category: "content_video",
      steps: [simpleAgentStep("s1"), simpleGoStep("s2")],
      followers: [{ id: "sonny", name: "Sonny", role: "org_admin" }],
    })
    expect(publishWorkflowVersion(slug, workflow.id).ok).toBe(true)

    updateWorkflowFollowers(
      slug,
      workflow.id,
      [
        { id: "sonny", name: "Sonny", role: "org_admin" },
        { id: "mai", name: "Mai", role: "member" },
      ],
      { waitingGo: false },
    )
    expect(runWorkflowDryRun(slug, workflow.id)!.notifiedFollowers).toEqual([])

    updateWorkflowFollowers(
      slug,
      workflow.id,
      [
        { id: "sonny", name: "Sonny", role: "org_admin" },
        { id: "mai", name: "Mai", role: "member" },
      ],
      { waitingGo: true },
    )
    expect(runWorkflowDryRun(slug, workflow.id)!.notifiedFollowers).toEqual(["Sonny", "Mai"])
  })

  it("never falls a project-scoped output back into company scope", () => {
    const slug = org()
    resetWorkflowsStore(slug)
    const workflow = createWorkflow(slug, {
      name: "Project scoped flow",
      category: "content_video",
      steps: [simpleAgentStep("s1")],
      showcaseArtifact: makeArtifact({ kind: "video_storyboard", title: "Project Storyboard" }),
      outputAssetScope: "project",
    })
    expect(publishWorkflowVersion(slug, workflow.id).ok).toBe(true)

    const withoutProject = runWorkflowDryRun(slug, workflow.id)!
    expect(withoutProject.overallStatus).toBe("completed")
    expect(withoutProject.producedArtifact?.title).toBe("Project Storyboard")
    expect(withoutProject.savedAsset).toBeUndefined()

    const withProject = runWorkflowDryRun(slug, workflow.id, { projectId: "proj-123" })!
    expect(withProject.savedAsset).toBeTruthy()
    expect(withProject.savedAsset!.scope).toBe("project")
    expect(withProject.savedAsset!.projectId).toBe("proj-123")
    expect(withProject.savedAsset!.shared).toBe(false)
    expect(withProject.savedAsset!.objectPathHint).toMatch(
      new RegExp(`^${slug}/proj-123/[0-9a-f-]{36}$`),
    )
    expect(withProject.savedAsset!.category).toBe("media")
  })
})
