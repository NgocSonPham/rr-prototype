import { existsSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import {
  ACADEMY_PROJECT_ID,
  BOOK2_PROJECT_ID,
  DEFAULT_CONTENT_TEMPLATES,
  DEFAULT_TREND_FEEDS,
  DEMO_BRAND_ASSETS,
  addOperationalTask,
  approveContentItem,
  buildApprovalKanbanCards,
  clearContentItemsForEmptyTest,
  computeInsightsReport,
  countContentItemsByTab,
  createManualPosts,
  createSeedContentItems,
  createSeedIdeas,
  createSeedTasks,
  deleteIdea,
  duplicateContentItem,
  filterContentItems,
  filterIdeasByScope,
  filterTasksByScope,
  generateScoutIdea,
  getServerContentItems,
  getServerIdeas,
  getServerOperationalTasks,
  loadContentItems,
  loadIdeas,
  loadOperationalTasks,
  mapContentToKanbanColumn,
  moveApprovalKanbanCard,
  moveIdeaGroup,
  moveOperationalTaskStatus,
  publishContentItemNow,
  requestChangesContentItem,
  restoreSeedContentItems,
  saveIdea,
  scheduleContentItem,
  serializeInsightsCsv,
  submitContentForGo,
  unscheduleContentItem,
  updateContentItem,
  upsertExternalContentOutput,
  type ContentItem,
  type ContentScopeContext,
} from "./index"

const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u

let orgCounter = 0
function freshOrg(): string {
  orgCounter += 1
  return `wo-test-${orgCounter}-${Math.random().toString(36).slice(2, 7)}`
}

function adminScope(overrides: Partial<ContentScopeContext> = {}): ContentScopeContext {
  return {
    activeProjectId: null,
    showAllCompany: false,
    canSeeAllProjects: true,
    allowedProjectIds: [],
    ...overrides,
  }
}

function restrictedScope(
  allowedProjectIds: string[],
  overrides: Partial<ContentScopeContext> = {},
): ContentScopeContext {
  return {
    activeProjectId: null,
    showAllCompany: false,
    canSeeAllProjects: false,
    allowedProjectIds,
    ...overrides,
  }
}

describe("content-os seed data", () => {
  it("seeds 12 rich multilingual-platform content items across all projects, origins and states", () => {
    const orgSlug = freshOrg()
    const items = createSeedContentItems(orgSlug)
    expect(items).toHaveLength(12)
    expect(new Set(items.map((item) => item.platform))).toEqual(
      new Set(["facebook", "instagram", "linkedin", "x", "youtube", "email", "website"]),
    )
    expect(new Set(items.map((item) => item.originType))).toEqual(
      new Set(["workflow", "idea", "chat", "campaign", "manual"]),
    )
    expect(items.some((item) => item.approvalStatus === "draft")).toBe(true)
    expect(items.some((item) => item.approvalStatus === "waiting_go")).toBe(true)
    expect(items.some((item) => item.approvalStatus === "approved" && item.releaseStatus === "scheduled")).toBe(true)
    expect(items.some((item) => item.releaseStatus === "published")).toBe(true)
    expect(items.some((item) => item.projectId === ACADEMY_PROJECT_ID)).toBe(true)
    expect(items.some((item) => item.projectId === BOOK2_PROJECT_ID)).toBe(true)
    expect(items.some((item) => item.projectId === null)).toBe(true)
    for (const item of items) {
      expect(item.orgSlug).toBe(orgSlug)
      expect(item.title.length).toBeGreaterThan(8)
      expect(item.copy.length).toBeGreaterThan(20)
      if (item.releaseStatus === "published") {
        expect(item.liveUrl).toBeTruthy()
        expect(item.metrics).not.toBeNull()
        expect(item.metrics!.impressions).toBeGreaterThan(0)
        expect(item.metrics!.engagementRate).toBeGreaterThan(0)
      }
    }
  })

  it("binds defaultProjectId to Book 2 items while keeping Academy items on proj-academy", () => {
    const items = createSeedContentItems("acme", "live-book-project", "Live Book Project")
    const bookItems = items.filter((item) => item.projectId === "live-book-project")
    expect(bookItems.length).toBeGreaterThan(5)
    expect(bookItems.every((item) => item.projectName === "Live Book Project")).toBe(true)
    expect(items.filter((item) => item.projectId === ACADEMY_PROJECT_ID).length).toBeGreaterThan(0)
  })

  it("seeds ideas across every group and tasks across every kanban column", () => {
    const orgSlug = freshOrg()
    const ideas = createSeedIdeas(orgSlug)
    expect(ideas).toHaveLength(5)
    expect(new Set(ideas.map((idea) => idea.group))).toEqual(
      new Set(["unassigned", "todo", "in_progress", "done"]),
    )
    const tasks = createSeedTasks(orgSlug)
    expect(tasks).toHaveLength(4)
    expect(new Set(tasks.map((task) => task.status))).toEqual(
      new Set(["waiting_go", "in_progress", "approved", "done"]),
    )
  })

  it("ships 4 templates, 6 trend feeds, and verified demo media assets", () => {
    expect(DEFAULT_CONTENT_TEMPLATES).toHaveLength(4)
    expect(new Set(DEFAULT_CONTENT_TEMPLATES.map((template) => template.platform)).size).toBe(4)
    expect(DEFAULT_TREND_FEEDS).toHaveLength(6)
    expect(DEFAULT_TREND_FEEDS.filter((feed) => feed.active).length).toBeGreaterThan(0)
    expect(DEMO_BRAND_ASSETS.length).toBeGreaterThanOrEqual(12)

    const assetUrls = new Set(DEMO_BRAND_ASSETS.map((entry) => entry.url))
    for (const url of assetUrls) {
      expect(url.startsWith("/demo/workoptional/")).toBe(true)
      const filePath = fileURLToPath(new URL(`../../../public${url}`, import.meta.url))
      expect(existsSync(filePath)).toBe(true)
    }
    for (const item of createSeedContentItems("media-check")) {
      if (item.mediaUrl) {
        expect(assetUrls.has(item.mediaUrl)).toBe(true)
      }
    }
  })
})

describe("RBAC scope filtering", () => {
  it("lets an Org Admin see all projects, scope to one project, or toggle showAllCompany", () => {
    const items = createSeedContentItems("acme")
    const all = filterContentItems(items, adminScope())
    expect(all).toHaveLength(12)

    const scopedToBook = filterContentItems(
      items,
      adminScope({ activeProjectId: BOOK2_PROJECT_ID }),
    )
    expect(scopedToBook).toHaveLength(10)
    expect(scopedToBook.every((item) => item.projectId === BOOK2_PROJECT_ID || item.projectId === null)).toBe(true)
    expect(scopedToBook.some((item) => item.projectId === ACADEMY_PROJECT_ID)).toBe(false)

    const showAll = filterContentItems(
      items,
      adminScope({ activeProjectId: BOOK2_PROJECT_ID, showAllCompany: true }),
    )
    expect(showAll).toHaveLength(12)
  })

  it("never leaks academy or company-wide items to restricted project members", () => {
    const items = createSeedContentItems("acme")
    const scope = restrictedScope([BOOK2_PROJECT_ID])

    const visible = filterContentItems(items, scope)
    expect(visible.length).toBeGreaterThan(0)
    expect(visible.every((item) => item.projectId === BOOK2_PROJECT_ID)).toBe(true)
    expect(visible.some((item) => item.projectId === ACADEMY_PROJECT_ID)).toBe(false)
    expect(visible.some((item) => item.projectId === null)).toBe(false)

    // showAllCompany is ignored for restricted members.
    const withShowAll = filterContentItems(items, {
      ...scope,
      showAllCompany: true,
    })
    expect(withShowAll.map((item) => item.id)).toEqual(visible.map((item) => item.id))

    // Active project outside allowedProjectIds yields nothing.
    const blockedProject = filterContentItems(items, {
      ...scope,
      activeProjectId: ACADEMY_PROJECT_ID,
      showAllCompany: true,
    })
    expect(blockedProject).toHaveLength(0)

    // Active allowed project keeps only allowed project rows.
    const activeAllowed = filterContentItems(items, {
      ...scope,
      activeProjectId: BOOK2_PROJECT_ID,
    })
    expect(activeAllowed).toHaveLength(visible.length)
  })

  it("applies tab, platform, origin, search and sort filters with accurate tab counts", () => {
    const items = createSeedContentItems("acme")
    const scope = adminScope()
    const counts = countContentItemsByTab(items)
    expect(counts.all).toBe(12)
    expect(counts.drafts).toBe(2)
    expect(counts.approval).toBe(3)
    expect(counts.scheduled).toBe(3)
    expect(counts.published).toBe(4)

    expect(filterContentItems(items, scope, { tab: "drafts" })).toHaveLength(counts.drafts)
    expect(filterContentItems(items, scope, { tab: "approval" })).toHaveLength(counts.approval)
    expect(filterContentItems(items, scope, { tab: "scheduled" })).toHaveLength(counts.scheduled)
    expect(filterContentItems(items, scope, { tab: "published" })).toHaveLength(counts.published)

    const linkedin = filterContentItems(items, scope, { platform: "linkedin" })
    expect(linkedin.length).toBeGreaterThan(0)
    expect(linkedin.every((item) => item.platform === "linkedin")).toBe(true)

    const campaigns = filterContentItems(items, scope, { origin: "campaign" })
    expect(campaigns.length).toBeGreaterThan(0)
    expect(campaigns.every((item) => item.originType === "campaign")).toBe(true)

    const search = filterContentItems(items, scope, { search: "commandment four" })
    expect(search.map((item) => item.id)).toEqual(["cnt-book2-01"])

    const scheduled = filterContentItems(items, scope, { sort: "scheduled" })
    const dates = scheduled.map((item) => item.scheduledDate)
    const firstNullIndex = dates.indexOf(null)
    expect(firstNullIndex === -1 || dates.slice(firstNullIndex).every((value) => value === null)).toBe(true)
    for (let i = 1; i < firstNullIndex; i += 1) {
      expect(dates[i]! >= dates[i - 1]!).toBe(true)
    }
  })
})

describe("content-store CRUD and lifecycle", () => {
  it("creates one distinct item per selected platform with mode-specific statuses", () => {
    const orgSlug = freshOrg()
    loadContentItems(orgSlug)

    const draft = createManualPosts(orgSlug, {
      platforms: ["linkedin", "instagram"],
      projectId: BOOK2_PROJECT_ID,
      projectName: "Book 2 Launch",
      campaignName: "Manual Sprint",
      title: "Calm launch reminder",
      copy: "One clear next step beats five competing banners.",
      mode: "draft",
    })
    expect(draft).toHaveLength(2)
    expect(draft[0]!.id).not.toBe(draft[1]!.id)
    expect(draft.map((item) => item.platform)).toEqual(["linkedin", "instagram"])
    expect(draft.every((item) => item.approvalStatus === "draft")).toBe(true)
    expect(draft.every((item) => item.releaseStatus === "unscheduled")).toBe(true)
    expect(draft.every((item) => item.originType === "manual")).toBe(true)
    expect(draft.every((item) => item.campaignId === "camp-manual-sprint")).toBe(true)

    const approval = createManualPosts(orgSlug, {
      platforms: ["x"],
      projectId: null,
      projectName: "Company",
      title: "Approval queue note",
      copy: "Send this to the GO queue before publishing.",
      mode: "approval",
    })
    expect(approval[0]!.approvalStatus).toBe("waiting_go")
    expect(approval[0]!.releaseStatus).toBe("unscheduled")

    const scheduled = createManualPosts(orgSlug, {
      platforms: ["email"],
      projectId: BOOK2_PROJECT_ID,
      projectName: "Book 2 Launch",
      title: "Scheduled newsletter",
      copy: "Monday brief goes out at 07:30.",
      scheduledDate: "2026-12-24",
      scheduledTime: "07:30",
      mode: "schedule",
    })
    expect(scheduled[0]!.approvalStatus).toBe("approved")
    expect(scheduled[0]!.releaseStatus).toBe("scheduled")
    expect(scheduled[0]!.scheduledDate).toBe("2026-12-24")
    expect(scheduled[0]!.scheduledTime).toBe("07:30")

    const published = createManualPosts(orgSlug, {
      platforms: ["youtube", "website"],
      projectId: BOOK2_PROJECT_ID,
      projectName: "Book 2 Launch",
      title: "Published launch note",
      copy: "Shipped to both channels.",
      mode: "publish",
    })
    expect(published).toHaveLength(2)
    expect(published.every((item) => item.approvalStatus === "approved")).toBe(true)
    expect(published.every((item) => item.releaseStatus === "published")).toBe(true)
    expect(published.every((item) => Boolean(item.liveUrl))).toBe(true)
    expect(published.every((item) => item.metrics !== null)).toBe(true)

    const stored = loadContentItems(orgSlug)
    expect(stored.length).toBe(12 + draft.length + approval.length + scheduled.length + published.length)
    expect(stored.some((item) => item.id === draft[0]!.id)).toBe(true)
  })

  it("walks a post through the complete lifecycle, unschedules, duplicates and edits cleanly", () => {
    const orgSlug = freshOrg()
    loadContentItems(orgSlug)

    const [created] = createManualPosts(orgSlug, {
      platforms: ["linkedin"],
      projectId: BOOK2_PROJECT_ID,
      projectName: "Book 2 Launch",
      title: "Lifecycle test post",
      copy: "Draft copy to walk through every state.",
      mode: "draft",
    })
    const id = created!.id

    const submitted = submitContentForGo(orgSlug, id)
    expect(submitted?.approvalStatus).toBe("waiting_go")

    const approved = approveContentItem(orgSlug, id)
    expect(approved?.approvalStatus).toBe("approved")

    const scheduled = scheduleContentItem(orgSlug, id, "2026-12-25", "10:15")
    expect(scheduled?.approvalStatus).toBe("approved")
    expect(scheduled?.releaseStatus).toBe("scheduled")
    expect(scheduled?.scheduledDate).toBe("2026-12-25")
    expect(scheduled?.scheduledTime).toBe("10:15")

    const changes = requestChangesContentItem(orgSlug, id, "Tighten the opening line.")
    expect(changes?.approvalStatus).toBe("changes_requested")
    expect(changes?.reviewerNote).toBe("Tighten the opening line.")
    expect(changes?.releaseStatus).toBe("unscheduled")
    expect(changes?.scheduledDate).toBeNull()

    scheduleContentItem(orgSlug, id, "2026-12-26", "11:00")
    const published = publishContentItemNow(orgSlug, id)
    expect(published?.releaseStatus).toBe("published")
    expect(published?.approvalStatus).toBe("approved")
    expect(published?.liveUrl).toContain("linkedin.com")
    expect(published?.metrics?.impressions).toBeGreaterThan(0)

    const unscheduled = unscheduleContentItem(orgSlug, id)
    expect(unscheduled?.releaseStatus).toBe("unscheduled")
    expect(unscheduled?.scheduledDate).toBeNull()
    expect(unscheduled?.scheduledTime).toBeNull()

    const copy = duplicateContentItem(orgSlug, id)
    expect(copy).not.toBeNull()
    expect(copy!.id).not.toBe(id)
    expect(copy!.title).toBe("Lifecycle test post (Copy)")
    expect(copy!.approvalStatus).toBe("draft")
    expect(copy!.releaseStatus).toBe("unscheduled")
    expect(copy!.liveUrl).toBeNull()
    expect(copy!.metrics).toBeNull()

    const edited = updateContentItem(orgSlug, copy!.id, {
      title: "Lifecycle test post edited",
      copy: "Updated manual copy.",
    })
    expect(edited?.title).toBe("Lifecycle test post edited")

    const externalItem: ContentItem = {
      ...created!,
      id: "ext-output-1",
      title: "External workflow output",
      originType: "workflow",
      originLabel: "Automation Sync",
    }
    upsertExternalContentOutput(orgSlug, externalItem)
    upsertExternalContentOutput(orgSlug, { ...externalItem, title: "External workflow output v2" })
    const afterUpsert = loadContentItems(orgSlug)
    expect(afterUpsert.filter((item) => item.id === "ext-output-1")).toHaveLength(1)
    expect(afterUpsert.find((item) => item.id === "ext-output-1")?.title).toBe("External workflow output v2")

    expect(duplicateContentItem(orgSlug, "missing-id")).toBeNull()
    expect(updateContentItem(orgSlug, "missing-id", { title: "Nope" })).toBeNull()
  })

  it("clears items for empty-state tests, restores seeds, and keeps stable server snapshots", () => {
    const orgSlug = freshOrg()
    const serverA = getServerContentItems(orgSlug)
    const serverB = getServerContentItems(orgSlug)
    expect(serverA).toBe(serverB)
    expect(serverA).toHaveLength(12)

    expect(clearContentItemsForEmptyTest(orgSlug)).toEqual([])
    expect(loadContentItems(orgSlug)).toEqual([])

    const restored = restoreSeedContentItems(orgSlug)
    expect(restored).toHaveLength(12)
    expect(loadContentItems(orgSlug)).toHaveLength(12)
    expect(getServerContentItems(orgSlug)).toHaveLength(12)
  })
})

describe("unified Approvals & Tasks Kanban", () => {
  it("maps content lifecycle states to the four kanban columns", () => {
    const items = createSeedContentItems("acme")
    const byId = new Map(items.map((item) => [item.id, item]))
    expect(mapContentToKanbanColumn(byId.get("cnt-book2-01")!)).toBe("done")
    expect(mapContentToKanbanColumn(byId.get("cnt-book2-03")!)).toBe("waiting_go")
    expect(mapContentToKanbanColumn(byId.get("cnt-book2-04")!)).toBe("approved")
    expect(mapContentToKanbanColumn(byId.get("cnt-academy-08")!)).toBe("in_progress")
    expect(
      mapContentToKanbanColumn({
        ...byId.get("cnt-book2-03")!,
        approvalStatus: "changes_requested",
      }),
    ).toBe("in_progress")
  })

  it("builds RBAC-scoped unified cards for all, GO content and operational tasks", () => {
    const items = createSeedContentItems("acme")
    const tasks = createSeedTasks("acme")

    const allAdmin = buildApprovalKanbanCards(items, tasks, adminScope(), "all")
    expect(allAdmin).toHaveLength(16)
    expect(allAdmin.filter((card) => card.entityType === "content")).toHaveLength(12)
    expect(allAdmin.filter((card) => card.entityType === "task")).toHaveLength(4)

    const goOnly = buildApprovalKanbanCards(items, tasks, adminScope(), "go")
    expect(goOnly).toHaveLength(12)
    expect(goOnly.every((card) => card.entityType === "content")).toBe(true)

    const tasksOnly = buildApprovalKanbanCards(items, tasks, adminScope(), "task")
    expect(tasksOnly).toHaveLength(4)
    expect(tasksOnly.every((card) => card.entityType === "task")).toBe(true)

    const restricted = buildApprovalKanbanCards(
      items,
      tasks,
      restrictedScope([BOOK2_PROJECT_ID]),
      "all",
    )
    expect(restricted.every((card) => card.projectId === BOOK2_PROJECT_ID)).toBe(true)
    expect(restricted.some((card) => card.id === "cnt-academy-08")).toBe(false)
    expect(restricted.some((card) => card.id === "cnt-company-07")).toBe(false)
    expect(restricted.filter((card) => card.entityType === "task")).toHaveLength(3)
  })

  it("atomically syncs content and task kanban drops across all four columns", () => {
    const orgSlug = freshOrg()
    loadContentItems(orgSlug)
    loadOperationalTasks(orgSlug)

    const nextWaiting = moveApprovalKanbanCard(orgSlug, "cnt-book2-03", "content", "in_progress")
    expect(nextWaiting).not.toBeNull()
    let item = loadContentItems(orgSlug).find((entry) => entry.id === "cnt-book2-03")!
    expect(item.approvalStatus).toBe("draft")
    expect(mapContentToKanbanColumn(item)).toBe("in_progress")

    moveApprovalKanbanCard(orgSlug, "cnt-book2-03", "content", "approved")
    item = loadContentItems(orgSlug).find((entry) => entry.id === "cnt-book2-03")!
    expect(item.approvalStatus).toBe("approved")
    expect(mapContentToKanbanColumn(item)).toBe("approved")

    moveApprovalKanbanCard(orgSlug, "cnt-book2-03", "content", "done")
    item = loadContentItems(orgSlug).find((entry) => entry.id === "cnt-book2-03")!
    expect(item.releaseStatus).toBe("published")
    expect(item.liveUrl).toBeTruthy()
    expect(item.metrics).not.toBeNull()
    expect(mapContentToKanbanColumn(item)).toBe("done")

    moveApprovalKanbanCard(orgSlug, "cnt-book2-03", "content", "waiting_go")
    item = loadContentItems(orgSlug).find((entry) => entry.id === "cnt-book2-03")!
    expect(item.approvalStatus).toBe("waiting_go")
    expect(item.releaseStatus).toBe("unscheduled")
    expect(item.liveUrl).toBeNull()
    expect(mapContentToKanbanColumn(item)).toBe("waiting_go")

    const movedTask = moveApprovalKanbanCard(orgSlug, "task-01", "task", "approved")
    expect(movedTask).not.toBeNull()
    const task = loadOperationalTasks(orgSlug).find((entry) => entry.id === "task-01")!
    expect(task.status).toBe("approved")

    moveOperationalTaskStatus(orgSlug, "task-02", "done")
    expect(loadOperationalTasks(orgSlug).find((entry) => entry.id === "task-02")?.status).toBe("done")
    expect(moveApprovalKanbanCard(orgSlug, "missing-card", "content", "done")).toBeNull()
    expect(moveApprovalKanbanCard(orgSlug, "missing-task", "task", "done")).toBeNull()
  })
})

describe("ideas and operational tasks store", () => {
  it("supports idea CRUD, grouping, scout generation and RBAC filtering", () => {
    const orgSlug = freshOrg()
    const seeded = loadIdeas(orgSlug)
    expect(seeded).toHaveLength(5)

    const saved = saveIdea(orgSlug, {
      projectId: BOOK2_PROJECT_ID,
      group: "todo",
      tag: "LinkedIn",
      title: "New founder lesson",
      note: "Open with the concrete intake scene.",
    })
    expect(saved.id).toBeTruthy()
    expect(loadIdeas(orgSlug)).toHaveLength(6)

    const updated = saveIdea(orgSlug, {
      id: saved.id,
      projectId: BOOK2_PROJECT_ID,
      group: "in_progress",
      tag: "LinkedIn",
      title: "Updated founder lesson",
      note: "Tighter opening line.",
    })
    expect(updated.id).toBe(saved.id)
    expect(updated.title).toBe("Updated founder lesson")
    expect(loadIdeas(orgSlug)).toHaveLength(6)

    const moved = moveIdeaGroup(orgSlug, saved.id, "done")
    expect(moved?.group).toBe("done")
    expect(moveIdeaGroup(orgSlug, "missing", "todo")).toBeNull()

    expect(deleteIdea(orgSlug, saved.id)).toBe(true)
    expect(deleteIdea(orgSlug, saved.id)).toBe(false)
    expect(loadIdeas(orgSlug)).toHaveLength(5)

    const scout = generateScoutIdea(orgSlug, BOOK2_PROJECT_ID)
    expect(scout.group).toBe("unassigned")
    expect(scout.source).toContain("Scout")
    expect(scout.projectId).toBe(BOOK2_PROJECT_ID)
    expect(loadIdeas(orgSlug)).toHaveLength(6)

    const allIdeas = loadIdeas(orgSlug)
    expect(filterIdeasByScope(allIdeas, adminScope())).toHaveLength(6)
    expect(filterIdeasByScope(allIdeas, adminScope({ activeProjectId: BOOK2_PROJECT_ID }))).toHaveLength(5)
    const restrictedIdeas = filterIdeasByScope(
      allIdeas,
      restrictedScope([BOOK2_PROJECT_ID], { showAllCompany: true }),
    )
    expect(restrictedIdeas.every((idea) => idea.projectId === BOOK2_PROJECT_ID)).toBe(true)
    expect(restrictedIdeas.some((idea) => idea.projectId === ACADEMY_PROJECT_ID)).toBe(false)
    expect(filterIdeasByScope(allIdeas, adminScope(), "newsletter").map((idea) => idea.id)).toEqual([
      "idea-05",
    ])

    const beforeCount = loadIdeas(orgSlug).length
    const studioIdea = saveIdea(orgSlug, {
      projectId: null,
      group: "unassigned",
      tag: "Studio",
      title: "Company wide note",
      note: "Visible to admins only.",
    })
    expect(loadIdeas(orgSlug)).toHaveLength(beforeCount + 1)
    expect(
      filterIdeasByScope(
        loadIdeas(orgSlug),
        restrictedScope([BOOK2_PROJECT_ID]),
      ).some((idea) => idea.id === studioIdea.id),
    ).toBe(false)
  })

  it("supports operational task creation and RBAC filtering", () => {
    const orgSlug = freshOrg()
    const tasks = loadOperationalTasks(orgSlug)
    expect(tasks).toHaveLength(4)

    const added = addOperationalTask(orgSlug, {
      projectId: BOOK2_PROJECT_ID,
      title: "Proofread launch email",
      assignee: "Linh Pham",
      priority: "high",
      status: "waiting_go",
      dueLabel: "Tomorrow",
    })
    expect(added.id).toBeTruthy()
    expect(loadOperationalTasks(orgSlug)).toHaveLength(5)

    const companyTask = addOperationalTask(orgSlug, {
      projectId: null,
      title: "Company all-hands note",
    })
    expect(companyTask.projectId).toBeNull()

    const all = loadOperationalTasks(orgSlug)
    expect(filterTasksByScope(all, adminScope())).toHaveLength(6)
    expect(filterTasksByScope(all, adminScope({ activeProjectId: BOOK2_PROJECT_ID })).length).toBe(5)
    const restricted = filterTasksByScope(all, restrictedScope([BOOK2_PROJECT_ID]))
    expect(restricted.every((task) => task.projectId === BOOK2_PROJECT_ID)).toBe(true)
    expect(restricted.some((task) => task.projectId === null)).toBe(false)
    expect(restricted.some((task) => task.projectId === ACADEMY_PROJECT_ID)).toBe(false)
  })

  it("returns stable SSR snapshots for ideas and tasks", () => {
    const orgSlug = freshOrg()
    expect(getServerIdeas(orgSlug)).toBe(getServerIdeas(orgSlug))
    expect(getServerOperationalTasks(orgSlug)).toBe(getServerOperationalTasks(orgSlug))
  })
})

describe("insights engine", () => {
  it("computes populated insights across ranges and channels deterministically", () => {
    const items = createSeedContentItems("acme")
    const report = computeInsightsReport(items, { range: "30d", channel: "all" })
    expect(report.isEmpty).toBe(false)
    expect(report.summary.impressions).toBe(56350)
    expect(report.summary.likes).toBe(2703)
    expect(report.summary.comments).toBe(305)
    expect(report.summary.clicks).toBe(2705)
    expect(report.summary.engagementRate).toBe(5.3)
    expect(Number.isFinite(report.summary.impressionsDeltaPct)).toBe(true)
    expect(Number.isFinite(report.summary.likesDeltaPct)).toBe(true)
    expect(report.byChannel.length).toBe(4)
    expect(report.byChannel[0]?.channel).toBe("facebook")
    expect(report.topPosts.length).toBe(3)
    expect(report.topPosts[0]?.id).toBe("cnt-book2-01")
    expect(report.opportunities.length).toBeGreaterThanOrEqual(2)
    expect(report.csv).toContain("Channel,Posts,Impressions")

    const week = computeInsightsReport(items, { range: "7d", channel: "all" })
    expect(week.isEmpty).toBe(false)
    expect(week.summary.impressions).toBe(18400)
    expect(week.byChannel).toHaveLength(1)
    expect(week.byChannel[0]?.channel).toBe("facebook")

    const mtd = computeInsightsReport(items, { range: "mtd", channel: "all" })
    expect(mtd.isEmpty).toBe(false)
    expect(mtd.summary.impressions).toBe(40500)
    expect(mtd.byChannel).toHaveLength(3)

    const last = computeInsightsReport(items, { range: "last", channel: "all" })
    expect(last.isEmpty).toBe(false)
    expect(last.summary.impressions).toBe(15850)
    expect(last.byChannel[0]?.channel).toBe("youtube")

    const linkedin = computeInsightsReport(items, { range: "30d", channel: "linkedin" })
    expect(linkedin.isEmpty).toBe(false)
    expect(linkedin.summary.impressions).toBe(12680)
    expect(linkedin.byChannel).toHaveLength(1)
    expect(linkedin.byChannel[0]?.channel).toBe("linkedin")
    expect(linkedin.topPosts.every((post) => post.platform === "linkedin")).toBe(true)

    const again = computeInsightsReport(items, { range: "30d", channel: "all" })
    expect(again).toEqual(report)
  })

  it("returns a clean empty report when no published items match the scope", () => {
    const items = createSeedContentItems("acme")
    const noWebsite = computeInsightsReport(items, { range: "30d", channel: "website" })
    expect(noWebsite.isEmpty).toBe(true)
    expect(noWebsite.summary).toEqual({
      impressions: 0,
      likes: 0,
      comments: 0,
      clicks: 0,
      engagementRate: 0,
      impressionsDeltaPct: 0,
      likesDeltaPct: 0,
    })
    expect(noWebsite.byChannel).toEqual([])
    expect(noWebsite.topPosts).toEqual([])
    expect(noWebsite.opportunities).toEqual([])

    const empty = computeInsightsReport([], { range: "30d", channel: "all" })
    expect(empty.isEmpty).toBe(true)
    expect(empty.summary.impressions).toBe(0)

    const emailWeek = computeInsightsReport(items, { range: "7d", channel: "email" })
    expect(emailWeek.isEmpty).toBe(true)
  })

  it("serializes RFC-4180 CSV with quotes, commas and newlines escaped", () => {
    const items = createSeedContentItems("acme")
    const report = computeInsightsReport(items, { range: "30d", channel: "all" })
    const lines = report.csv.split("\r\n")
    expect(lines[0]).toBe("Channel,Posts,Impressions,Likes,Comments,Clicks,Engagement Rate (%)")
    expect(report.csv).toContain("Facebook,1,18400")

    const tricky: ContentItem = {
      ...items[0]!,
      id: "csv-1",
      title: 'He said "calm, clear"\nnext line',
      liveUrl: "https://example.com/a,b?q=\"x\"",
    }
    const csv = serializeInsightsCsv([tricky], report.byChannel)
    expect(csv).toContain('"He said ""calm, clear""\nnext line"')
    expect(csv).toContain('"https://example.com/a,b?q=""x"""')
    expect(csv.endsWith("\r\n")).toBe(false)
  })
})

describe("content guardrails", () => {
  it("ships zero emojis and zero dollar currency strings across all seeded data and registry content", () => {
    const orgSlug = freshOrg()
    const payloads: unknown[] = [
      createSeedContentItems(orgSlug),
      createSeedIdeas(orgSlug),
      createSeedTasks(orgSlug),
      DEFAULT_CONTENT_TEMPLATES,
      DEFAULT_TREND_FEEDS,
      DEMO_BRAND_ASSETS,
    ]
    for (const payload of payloads) {
      const serialized = JSON.stringify(payload)
      expect(serialized).not.toContain("$")
      expect(serialized.toLowerCase()).not.toContain("usd")
      expect(serialized.toLowerCase()).not.toContain("adspend")
      expect(serialized).not.toMatch(/\bcpc\b/i)
      expect(serialized).not.toMatch(EMOJI_RE)
    }
  })

  it("produces zero dollar strings in insights CSV output", () => {
    const items = createSeedContentItems("acme")
    const report = computeInsightsReport(items, { range: "30d", channel: "all" })
    expect(report.csv).not.toContain("$")
    expect(report.csv).not.toMatch(EMOJI_RE)
  })
})
