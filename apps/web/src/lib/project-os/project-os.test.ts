import { afterEach, describe, expect, it, vi } from "vitest"
import {
  addCompanyBrainItem,
  getCompanyBrainState,
  resetCompanyBrainStore,
} from "../company-brain"
import {
  PROJECT_BRAIN_STORAGE_PREFIX,
  PROJECT_CAMPAIGNS_STORAGE_PREFIX,
  addProjectBrainItem,
  applyProjectBrainCompact,
  applyProjectBrainImport,
  applyPromoteToCompany,
  computeBrandFieldInheritance,
  createProjectCampaign,
  deriveConversationIntel,
  deriveLeadSmartIntel,
  getProjectBrainState,
  getProjectCampaignsState,
  getServerProjectBrainState,
  getServerProjectCampaignsState,
  previewProjectBrainCompact,
  previewProjectBrainImport,
  previewPromoteToCompany,
  recallProjectAndCompanyBrain,
  removeProjectBrainItem,
  resetProjectBrainStore,
  resetProjectCampaignsStore,
  subscribeProjectBrain,
  toggleCampaignWorkflow,
  togglePinProjectBrainItem,
  toggleProjectBrainItem,
  undoProjectBrainCompact,
  updateProjectBrainItem,
  updateProjectCampaignStatus,
} from "./index"

afterEach(() => {
  vi.unstubAllGlobals()
  resetProjectBrainStore()
  resetProjectCampaignsStore()
  resetCompanyBrainStore()
})

let seq = 0
function freshIds(): { orgSlug: string; projectId: string } {
  seq += 1
  return { orgSlug: `org-${seq}-${Math.random().toString(36).slice(2, 7)}`, projectId: `proj-${seq}` }
}

const cloneJson = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T

describe("Project Brain store, isolation and seed", () => {
  it("seeds Book 2 project-only knowledge with clean copy and stamps projectId", () => {
    const { orgSlug, projectId } = freshIds()
    const state = getProjectBrainState(orgSlug, projectId)
    expect(state.items).toHaveLength(4)
    expect(state.docs).toHaveLength(2)
    expect(state.items.every((item) => item.projectId === projectId)).toBe(true)
    expect(state.docs.every((doc) => doc.projectId === projectId)).toBe(true)
    expect(state.items.some((item) => item.title.includes("Internal project-only"))).toBe(true)
    expect(state.items.some((item) => item.title === "Pre-Order Launch Countdown Hooks")).toBe(true)
    expect(state.items.some((item) => item.title === "Book 2 KDP + Draft2Digital Checklist")).toBe(true)
    expect(state.items.some((item) => item.title === "Reader FAQ Draft for Chapter 1 Giveaway")).toBe(true)

    const serialized = JSON.stringify({ items: state.items, docs: state.docs })
    expect(serialized).not.toContain("$")
    expect(serialized).not.toMatch(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u)
    expect(serialized.toLowerCase()).not.toContain("fabricated batch pricing")
    expect(serialized).toContain("Education, not investment advice")
  })

  it("strictly isolates Project Brain mutations from Company Brain and other projects", () => {
    const { orgSlug, projectId } = freshIds()
    const companyBefore = cloneJson(getCompanyBrainState(orgSlug))
    const item = addProjectBrainItem(orgSlug, projectId, {
      title: "Project-Only Secret Launch Note",
      content: "Only this project should know about the surprise bonus chapter.",
      category: "fact",
      visibility: "internal",
      source: "Project note",
      pinned: true,
    })
    expect(item.projectId).toBe(projectId)
    expect(getCompanyBrainState(orgSlug)).toEqual(companyBefore)
    expect(getCompanyBrainState(orgSlug).items.some((entry) => entry.id === item.id)).toBe(false)

    const otherProject = getProjectBrainState(orgSlug, `${projectId}-other`)
    expect(otherProject.items.some((entry) => entry.id === item.id)).toBe(false)

    const updated = updateProjectBrainItem(orgSlug, projectId, item.id, {
      content: "Updated project-only note.",
    })
    expect(updated?.content).toBe("Updated project-only note.")
    expect(getProjectBrainState(orgSlug, projectId).activity[0]?.action).toBe("updated")
    expect(removeProjectBrainItem(orgSlug, projectId, item.id)).toBe(true)
    expect(removeProjectBrainItem(orgSlug, projectId, item.id)).toBe(false)
  })

  it("supports pin/enable toggles, persistence, subscriptions and SSR-safe snapshots", () => {
    const { orgSlug, projectId } = freshIds()
    const listener = vi.fn()
    const unsubscribe = subscribeProjectBrain(orgSlug, projectId, listener)
    const pinned = togglePinProjectBrainItem(orgSlug, projectId, "pb-preorder-countdown-hooks")
    expect(pinned?.pinned).toBe(true)
    const toggled = toggleProjectBrainItem(orgSlug, projectId, "pb-preorder-countdown-hooks")
    expect(toggled?.enabled).toBe(false)
    expect(listener).toHaveBeenCalledTimes(2)
    unsubscribe()
    toggleProjectBrainItem(orgSlug, projectId, "pb-preorder-countdown-hooks")
    expect(listener).toHaveBeenCalledTimes(2)

    expect(getServerProjectBrainState()).toEqual({
      items: [],
      docs: [],
      activity: [],
      snapshots: [],
      lastIndexedAt: "",
    })

    const storage = new Map<string, string>()
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => void storage.set(key, value),
        removeItem: (key: string) => void storage.delete(key),
      },
    })
    const ids = freshIds()
    addProjectBrainItem(ids.orgSlug, ids.projectId, {
      title: "Persisted project item",
      content: "Persisted content.",
      category: "fact",
      visibility: "internal",
    })
    expect(storage.has(`${PROJECT_BRAIN_STORAGE_PREFIX}${ids.orgSlug}.${ids.projectId}`)).toBe(true)
  })
})

describe("Project Brain import preview and apply", () => {
  it("classifies duplicates/conflicts/new against project items and applies resolutions", () => {
    const { orgSlug, projectId } = freshIds()
    addProjectBrainItem(orgSlug, projectId, {
      title: "Project refund policy",
      content: "Customers can request a full refund within 30 days of purchase.",
      category: "policy",
      visibility: "internal",
    })
    const state = getProjectBrainState(orgSlug, projectId)
    const preview = previewProjectBrainImport(state, [
      {
        title: "Project refund policy",
        content: "Customers can request a full refund within 14 days of purchase.",
        category: "policy",
        visibility: "internal",
      },
      {
        title: "Pre-Order Launch Countdown Hooks",
        content: "Use short countdown hooks for the Book 2 pre-order window: seven days, three days, and launch day. Pair each hook with one practical rule from the book.",
        category: "brand",
        visibility: "public",
      },
      {
        title: "Project Beta Reader Guide",
        content: "Invite beta readers to review Chapter 2 before the launch window.",
        category: "faq",
        visibility: "internal",
      },
    ])
    expect(preview.items.map((entry) => entry.classification)).toEqual([
      "conflict",
      "duplicate",
      "new",
    ])

    const result = applyProjectBrainImport(orgSlug, projectId, [
      { incoming: preview.items[0].incoming, resolution: "skip" },
      {
        incoming: preview.items[1].incoming,
        resolution: "replace",
        targetItemId: preview.items[1].matchedItemId,
      },
      { incoming: preview.items[2].incoming, resolution: "import" },
    ])
    expect(result.addedCount).toBe(1)
    expect(result.replacedCount).toBe(1)
    expect(result.skippedCount).toBe(1)
    const updated = getProjectBrainState(orgSlug, projectId)
    expect(updated.items.some((item) => item.title === "Project Beta Reader Guide")).toBe(true)
    expect(updated.items.find((item) => item.id === "pb-preorder-countdown-hooks")?.projectId).toBe(
      projectId,
    )
    expect(updated.activity[0]?.action).toBe("imported")
  })
})

describe("Project Brain compact and undo", () => {
  it("previews and applies compact while strictly protecting pinned items, then restores via undo", () => {
    const { orgSlug, projectId } = freshIds()
    const dupA = addProjectBrainItem(orgSlug, projectId, {
      title: "Project FAQ",
      content: "Project FAQ canonical answer.",
      category: "faq",
      visibility: "public",
      hits: 2,
    })
    const dupB = addProjectBrainItem(orgSlug, projectId, {
      title: "Project FAQ",
      content: "Project FAQ canonical answer.",
      category: "faq",
      visibility: "public",
      hits: 5,
    })
    const stale = addProjectBrainItem(orgSlug, projectId, {
      title: "Old project note",
      content: "Stale project note with no hits.",
      category: "fact",
      visibility: "internal",
      hits: 0,
    })
    const pinnedStale = addProjectBrainItem(orgSlug, projectId, {
      title: "Pinned project note",
      content: "Pinned note with zero hits must survive compact.",
      category: "fact",
      visibility: "internal",
      pinned: true,
      hits: 0,
    })
    const before = cloneJson(getProjectBrainState(orgSlug, projectId))
    const preview = previewProjectBrainCompact(before)
    expect(preview.duplicateGroups).toHaveLength(1)
    expect(preview.duplicateGroups[0].keepId).toBe(dupB.id)
    expect(preview.duplicateGroups[0].mergeIds).toEqual([dupA.id])
    expect(preview.staleItems.map((item) => item.id)).toContain(stale.id)
    expect(preview.staleItems.map((item) => item.id)).not.toContain(pinnedStale.id)
    expect(preview.protectedPinnedItems.map((item) => item.id)).toContain("pb-san-eng-speaking-schedule")
    expect(getProjectBrainState(orgSlug, projectId)).toEqual(before)

    const result = applyProjectBrainCompact(orgSlug, projectId, {
      label: "Project snapshot before compact",
      now: new Date("2026-12-17T12:00:00.000Z"),
    })
    const state = getProjectBrainState(orgSlug, projectId)
    expect(result.snapshot.items).toEqual(before.items)
    expect(result.snapshot.docs).toEqual(before.docs)
    expect(result.mergedItemIds).toContain(dupA.id)
    expect(result.archivedItemIds).toContain(stale.id)
    expect(state.items.some((item) => item.id === dupA.id)).toBe(false)
    expect(state.items.find((item) => item.id === dupB.id)?.hits).toBe(7)
    expect(state.items.some((item) => item.id === stale.id)).toBe(false)
    expect(state.items.some((item) => item.id === pinnedStale.id)).toBe(true)
    expect(state.items.some((item) => item.id === "pb-san-eng-speaking-schedule")).toBe(true)
    expect(state.activity[0]?.action).toBe("compacted")
    expect(state.activity[0]?.snapshotId).toBe(result.snapshotId)

    expect(undoProjectBrainCompact(orgSlug, projectId, result.snapshotId)).toBe(true)
    const restored = getProjectBrainState(orgSlug, projectId)
    expect(restored.items).toEqual(before.items)
    expect(restored.docs).toEqual(before.docs)
    expect(restored.activity[0]?.action).toBe("reverted")
    expect(undoProjectBrainCompact(orgSlug, projectId, "missing")).toBe(false)
  })
})

describe("Combined Project + Company Brain recall", () => {
  it("merges project_only and company_inherited hits, boosts project overrides, and respects internal audience", () => {
    const { orgSlug, projectId } = freshIds()
    const projectState = getProjectBrainState(orgSlug, projectId)
    const companyState = getCompanyBrainState(orgSlug)

    const internal = recallProjectAndCompanyBrain(projectState, companyState, "launch", {
      audience: "internal",
    })
    expect(internal.matchMode).toBe("keyword")
    expect(internal.projectHitCount).toBeGreaterThan(0)
    expect(internal.inheritedCompanyHitCount).toBeGreaterThan(0)
    expect(internal.projectHitCount + internal.inheritedCompanyHitCount).toBe(internal.hits.length)
    expect(
      internal.hits.some((hit) => hit.originScope === "project_only"),
    ).toBe(true)
    expect(
      internal.hits.some((hit) => hit.originScope === "company_inherited"),
    ).toBe(true)

    const sanEng = recallProjectAndCompanyBrain(
      projectState,
      companyState,
      "san eng speaking schedule",
      { audience: "internal" },
    )
    expect(sanEng.hits[0]?.sourceId).toBe("pb-san-eng-speaking-schedule")
    expect(sanEng.hits[0]?.originScope).toBe("project_only")

    const limited = recallProjectAndCompanyBrain(projectState, companyState, "launch", {
      audience: "internal",
      limit: 2,
    })
    expect(limited.hits).toHaveLength(2)
    expect(limited.projectHitCount + limited.inheritedCompanyHitCount).toBe(2)
  })

  it("ranks a project-specific match above an equal inherited Company Brain match", () => {
    const { orgSlug, projectId } = freshIds()
    addProjectBrainItem(orgSlug, projectId, {
      title: "Launch FAQ Override",
      content: "Canonical FAQ for the Book 2 launch.",
      category: "faq",
      visibility: "public",
    })
    addCompanyBrainItem(orgSlug, {
      title: "Launch FAQ Override",
      content: "Canonical FAQ for the Book 2 launch.",
      category: "faq",
      visibility: "public",
    })
    const combined = recallProjectAndCompanyBrain(
      getProjectBrainState(orgSlug, projectId),
      getCompanyBrainState(orgSlug),
      "launch faq override",
      { audience: "internal" },
    )
    expect(combined.hits.length).toBeGreaterThanOrEqual(2)
    expect(combined.hits[0].originScope).toBe("project_only")
    expect(combined.hits[1].originScope).toBe("company_inherited")
    expect(combined.hits[0].score).toBeGreaterThan(combined.hits[1].score)
  })

  it("never leaks internal project or company items/docs in public mode", () => {
    const { orgSlug, projectId } = freshIds()
    const projectState = getProjectBrainState(orgSlug, projectId)
    const companyState = getCompanyBrainState(orgSlug)

    const publicSanEng = recallProjectAndCompanyBrain(
      projectState,
      companyState,
      "san eng speaking schedule",
      { audience: "public", channel: "website" },
    )
    expect(publicSanEng.hits.some((hit) => hit.visibility === "internal")).toBe(false)
    expect(publicSanEng.hits.some((hit) => hit.sourceId === "pb-san-eng-speaking-schedule")).toBe(false)
    expect(publicSanEng.blockedInternalCount).toBeGreaterThanOrEqual(1)

    const publicRefund = recallProjectAndCompanyBrain(projectState, companyState, "refund", {
      audience: "public",
      channel: "website",
      includePreview: true,
    })
    expect(publicRefund.hits).toHaveLength(0)
    expect(publicRefund.blockedInternalCount).toBeGreaterThanOrEqual(1)

    const publicCountdown = recallProjectAndCompanyBrain(
      projectState,
      companyState,
      "countdown hooks",
      { audience: "public", channel: "website" },
    )
    expect(publicCountdown.hits.every((hit) => hit.visibility !== "internal")).toBe(true)
    expect(publicCountdown.hits.some((hit) => hit.originScope === "project_only")).toBe(true)

    const publicChapter = recallProjectAndCompanyBrain(
      projectState,
      companyState,
      "chapter 1 giveaway",
      { audience: "public", channel: "website" },
    )
    expect(publicChapter.hits.every((hit) => hit.visibility !== "internal")).toBe(true)
    expect(publicChapter.hits.some((hit) => hit.sourceId === "pdoc-chapter1-faq")).toBe(true)
    expect(publicChapter.hits.some((hit) => hit.sourceId === "pdoc-book2-launch-brief")).toBe(false)
  })
})

describe("Explicit admin-only Promote to Company Brain", () => {
  it("previews new items without writing and promotes only on explicit import", () => {
    const { orgSlug, projectId } = freshIds()
    const item = addProjectBrainItem(orgSlug, projectId, {
      title: "Verified Book 2 Media Fact",
      content: "Book 2 releases on Feb 23, 2027 from WorkOptional.ai.",
      category: "fact",
      visibility: "public",
      source: "Project notes",
    })
    const companyBefore = cloneJson(getCompanyBrainState(orgSlug))
    const preview = previewPromoteToCompany(item, getCompanyBrainState(orgSlug))
    expect(preview.classification).toBe("new")
    expect(preview.matchedCompanyItemId).toBeUndefined()
    expect(preview.warningNote).toMatch(/new item/i)
    expect(getCompanyBrainState(orgSlug)).toEqual(companyBefore)

    const result = applyPromoteToCompany(orgSlug, projectId, item.id, "import")!
    expect(result.ok).toBe(true)
    expect(result.addedCount).toBe(1)
    expect(result.companyItemId).toBeTruthy()
    expect(result.projectItem.promotedToCompanyId).toBe(result.companyItemId)
    expect(result.projectItem.promotedAt).toBeTruthy()
    expect(result.companyItemId).not.toBe(item.id)

    const companyAfter = getCompanyBrainState(orgSlug)
    expect(companyAfter.items.some((entry) => entry.id === result.companyItemId)).toBe(true)
    expect(companyAfter.items.find((entry) => entry.id === result.companyItemId)?.title).toBe(
      "Verified Book 2 Media Fact",
    )
    const projectAfter = getProjectBrainState(orgSlug, projectId)
    expect(projectAfter.items.find((entry) => entry.id === item.id)?.promotedToCompanyId).toBe(
      result.companyItemId,
    )
    expect(projectAfter.activity[0]?.action).toBe("promoted")
  })

  it("detects duplicate and conflict promotions and supports replace/skip", () => {
    const { orgSlug, projectId } = freshIds()
    // Duplicate of company seed "Brand voice".
    const companyBrand = getCompanyBrainState(orgSlug).items.find(
      (item) => item.id === "brain-brand-voice",
    )!
    const duplicateItem = addProjectBrainItem(orgSlug, projectId, {
      title: companyBrand.title,
      content: companyBrand.content,
      category: "brand",
      visibility: "public",
    })
    const dupPreview = previewPromoteToCompany(duplicateItem, getCompanyBrainState(orgSlug))
    expect(dupPreview.classification).toBe("duplicate")
    expect(dupPreview.matchedCompanyItemId).toBe("brain-brand-voice")
    expect(dupPreview.warningNote).toMatch(/similar Company Brain item/i)

    // Conflict against company "Refund policy" (30 days vs 14 days).
    const conflictItem = addProjectBrainItem(orgSlug, projectId, {
      title: "Refund policy",
      content: "Customers can request a full refund within 14 days of purchase.",
      category: "policy",
      visibility: "internal",
    })
    const conflictPreview = previewPromoteToCompany(conflictItem, getCompanyBrainState(orgSlug))
    expect(conflictPreview.classification).toBe("conflict")
    expect(conflictPreview.matchedCompanyItemId).toBe("brain-policy-refund")
    expect(conflictPreview.warningNote).toMatch(/contradicts/i)

    const companyBeforeSkip = cloneJson(getCompanyBrainState(orgSlug))
    const skipped = applyPromoteToCompany(orgSlug, projectId, conflictItem.id, "skip")!
    expect(skipped.ok).toBe(true)
    expect(skipped.skippedCount).toBe(1)
    expect(getCompanyBrainState(orgSlug)).toEqual(companyBeforeSkip)
    expect(
      getProjectBrainState(orgSlug, projectId).items.find((item) => item.id === conflictItem.id)
        ?.promotedToCompanyId,
    ).toBeUndefined()

    const replaced = applyPromoteToCompany(
      orgSlug,
      projectId,
      conflictItem.id,
      "replace",
      "brain-policy-refund",
    )!
    expect(replaced.ok).toBe(true)
    expect(replaced.replacedCount).toBe(1)
    expect(replaced.companyItemId).toBe("brain-policy-refund")
    expect(
      getCompanyBrainState(orgSlug).items.find((item) => item.id === "brain-policy-refund")?.content,
    ).toContain("14 days")
    expect(
      getProjectBrainState(orgSlug, projectId).items.find((item) => item.id === conflictItem.id)
        ?.promotedToCompanyId,
    ).toBe("brain-policy-refund")

    // Duplicate replace also works.
    const dupReplaced = applyPromoteToCompany(
      orgSlug,
      projectId,
      duplicateItem.id,
      "replace",
      "brain-brand-voice",
    )!
    expect(dupReplaced.ok).toBe(true)
    expect(dupReplaced.projectItem.promotedToCompanyId).toBe("brain-brand-voice")
    expect(applyPromoteToCompany(orgSlug, projectId, "missing", "import")).toBeNull()
  })
})

describe("Project Campaigns store", () => {
  it("seeds 4 Book 2 campaigns with workflows, zero currency strings and zero emojis", () => {
    const { orgSlug, projectId } = freshIds()
    const state = getProjectCampaignsState(orgSlug, projectId)
    expect(state.campaigns).toHaveLength(4)
    const [preorder, keynote, sprint] = state.campaigns
    expect(preorder.name).toBe("Book 2 Pre-Order Launch · Jan–Feb 2027")
    expect(preorder).toMatchObject({
      projectId,
      status: "active",
      health: "on_track",
      deliverablesReady: 14,
      deliverablesTotal: 20,
      waitingGoCount: 2,
    })
    expect(preorder.attachedWorkflowIds).toEqual([
      "wf-high-retention-video",
      "wf-book2-weekly-campaign",
      "wf-lead-convert-sales",
    ])
    expect(keynote.name).toBe("San Eng Asia Keynote & Bulk-Order Drive")
    expect(keynote).toMatchObject({
      status: "active",
      health: "needs_attention",
      deliverablesReady: 5,
      deliverablesTotal: 12,
      waitingGoCount: 1,
    })
    expect(keynote.attachedWorkflowIds).toEqual([
      "wf-market-strategy-leads",
      "wf-mail-watcher-triage",
      "wf-lead-convert-sales",
    ])
    expect(sprint.name).toBe("WorkOptional Website & Fanpage Conversion Sprint")
    expect(sprint).toMatchObject({
      status: "active",
      health: "on_track",
      deliverablesReady: 6,
      deliverablesTotal: 8,
      waitingGoCount: 0,
    })
    expect(sprint.attachedWorkflowIds).toEqual([
      "wf-website-fanpage-analyst",
      "wf-fanpage-comment-guard",
      "wf-daily-ops-optimizer",
    ])

    const serialized = JSON.stringify(state)
    expect(serialized).not.toContain("$")
    expect(serialized).not.toMatch(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u)
  })

  it("creates campaigns, toggles attached workflows, updates status, and isolates project scopes", () => {
    const { orgSlug, projectId } = freshIds()
    const campaign = createProjectCampaign(orgSlug, projectId, {
      name: "Chapter 1 Giveaway Sprint",
      goal: "Grow the Chapter 1 giveaway list before Feb 23.",
      timeframe: "Jan 2027",
      channels: ["website", "telegram"],
    })
    expect(campaign.id).toBe("camp-chapter-1-giveaway-sprint")
    expect(campaign.status).toBe("draft")
    expect(campaign.health).toBe("on_track")
    expect(campaign.attachedWorkflowIds).toEqual([])
    expect(campaign.projectId).toBe(projectId)

    const attached = toggleCampaignWorkflow(orgSlug, projectId, campaign.id, "wf-book2-weekly-campaign")!
    expect(attached.attachedWorkflowIds).toEqual(["wf-book2-weekly-campaign"])
    const detached = toggleCampaignWorkflow(orgSlug, projectId, campaign.id, "wf-book2-weekly-campaign")!
    expect(detached.attachedWorkflowIds).toEqual([])
    expect(toggleCampaignWorkflow(orgSlug, projectId, "missing", "wf-x")).toBeNull()

    const paused = updateProjectCampaignStatus(orgSlug, projectId, campaign.id, "paused")!
    expect(paused.status).toBe("paused")
    expect(updateProjectCampaignStatus(orgSlug, projectId, "missing", "completed")).toBeNull()

    expect(getServerProjectCampaignsState()).toEqual({ campaigns: [] })
    expect(getProjectCampaignsState(orgSlug, `${projectId}-other`).campaigns).toHaveLength(4)

    const storage = new Map<string, string>()
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => void storage.set(key, value),
        removeItem: (key: string) => void storage.delete(key),
      },
    })
    const ids = freshIds()
    createProjectCampaign(ids.orgSlug, ids.projectId, {
      name: "Persisted campaign",
      goal: "Test persistence.",
      timeframe: "2027",
    })
    expect(
      storage.has(`${PROJECT_CAMPAIGNS_STORAGE_PREFIX}${ids.orgSlug}.${ids.projectId}`),
    ).toBe(true)
  })
})

describe("Omnichannel conversation intel", () => {
  it("classifies bulk, keynote, escalation, chapter and FAQ intents deterministically", () => {
    const bulk = deriveConversationIntel({
      source: "facebook",
      visitorName: "Lan",
      text: "Can we order 40 copies for our consulting team? We love WorkOptional Book 2.",
    })
    expect(bulk.channel).toBe("facebook")
    expect(bulk.channelLabel).toBe("Facebook Page")
    expect(bulk.intentTag).toBe("Bulk Order Inquiry")
    expect(bulk.handler).toBe("cleo_handoff")
    expect(bulk.cleoScore).toBeGreaterThanOrEqual(90)
    expect(bulk.citedPublicSources).toContain("Website FAQ · Bulk and team orders")
    expect(bulk.blockedInternalCount).toBeGreaterThanOrEqual(1)
    expect(bulk.summary).toContain("Lan")
    expect(deriveConversationIntel({ source: "facebook", visitorName: "Lan", text: "Can we order 40 copies for our consulting team? We love WorkOptional Book 2." })).toEqual(bulk)

    const keynote = deriveConversationIntel({
      source: "email",
      text: "Would San Eng keynote our podcast?",
    })
    expect(keynote.channel).toBe("email")
    expect(keynote.channelLabel).toBe("Email Inbox")
    expect(keynote.intentTag).toBe("Keynote / Press")
    expect(keynote.handler).toBe("cleo_handoff")
    expect(keynote.citedPublicSources.join(" ")).toContain("San Eng")

    const escalation = deriveConversationIntel({
      source: "website",
      text: "Should I invest my savings in stocks this year?",
    })
    expect(escalation.intentTag).toBe("Investment Advice Escalation")
    expect(escalation.handler).toBe("human_takeover")
    expect(escalation.cleoScore).toBeLessThanOrEqual(35)
    expect(escalation.citedPublicSources).toEqual([])

    const chapter = deriveConversationIntel({
      source: "website",
      text: "Can I get the Chapter 1 giveaway preview?",
    })
    expect(chapter.intentTag).toBe("Chapter 1 Request")
    expect(chapter.handler).toBe("coco_auto")
    expect(chapter.citedPublicSources).toContain("Website FAQ · Chapter 1 giveaway")

    const manualChapter = deriveConversationIntel({
      source: "website",
      text: "Can I get the Chapter 1 giveaway preview?",
      autoReply: false,
    })
    expect(manualChapter.handler).toBe("human_takeover")

    const faq = deriveConversationIntel({
      source: "telegram",
      text: "When does Book 2 release?",
    })
    expect(faq.channel).toBe("telegram")
    expect(faq.channelLabel).toBe("Telegram Bot")
    expect(faq.intentTag).toBe("General FAQ")
    expect(faq.handler).toBe("coco_auto")
    expect(faq.blockedInternalCount).toBe(0)
  })

  it("counts blocked internal knowledge mentions without leaking internal titles", () => {
    const intel = deriveConversationIntel({
      source: "email",
      text: "Can we align with the internal Q1 2027 speaking schedule?",
    })
    expect(intel.blockedInternalCount).toBeGreaterThanOrEqual(1)
    expect(intel.summary).not.toContain("San Eng Q1 2027 Speaking Schedule [Internal project-only]")
  })

  it("maps source aliases to canonical channels and keeps scores within 0-100", () => {
    expect(deriveConversationIntel({ source: "coco-website", text: "Hello" }).channel).toBe("website")
    expect(deriveConversationIntel({ source: "fb", text: "Hello" }).channel).toBe("facebook")
    expect(deriveConversationIntel({ source: "Facebook Messenger", text: "Hello" }).channel).toBe(
      "facebook",
    )
    expect(deriveConversationIntel({ source: "gmail", text: "Hello" }).channel).toBe("email")
    expect(deriveConversationIntel({ source: "Telegram", text: "Hello" }).channel).toBe("telegram")
    expect(deriveConversationIntel({ text: "Hello there" }).channelLabel).toBe("Website Chat")

    for (const text of [
      "Bulk order for 200 corporate team copies of WorkOptional Book 2 and Ten Commandments",
      "Investment advice for stocks and crypto portfolio",
      "Can I interview San Eng on our podcast about WorkOptional Book 2?",
    ]) {
      const intel = deriveConversationIntel({ source: "facebook", visitorName: "Guest", text })
      expect(intel.cleoScore).toBeGreaterThanOrEqual(0)
      expect(intel.cleoScore).toBeLessThanOrEqual(100)
    }
  })
})

describe("Smart leads intel", () => {
  it("scores bulk corporate leads and recommends lead-convert with consent metadata", () => {
    const intel = deriveLeadSmartIntel({
      email: "ops@example-consulting.com",
      name: "Minh",
      source: "website",
      note: "Bulk order for 40 consulting team copies of Book 2 from WorkOptional",
      createdAt: "2026-12-17T10:00:00.000Z",
    })
    expect(intel.sourceChannel).toBe("website")
    expect(intel.intentSignal).toBe("Bulk order / team purchase interest")
    expect(intel.icpScore).toBeGreaterThanOrEqual(90)
    expect(intel.consentAt).toBe("2026-12-17T10:00:00.000Z")
    expect(intel.consentSource).toBe("Lead capture form consent")
    expect(intel.credibilityNote).toContain("example-consulting.com")
    expect(intel.recommendedWorkflowId).toBe("wf-lead-convert-sales")
    expect(intel.recommendedTone).toMatch(/Consultative/i)

    expect(
      deriveLeadSmartIntel({
        email: "ops@example-consulting.com",
        name: "Minh",
        source: "website",
        note: "Bulk order for 40 consulting team copies of Book 2 from WorkOptional",
        createdAt: "2026-12-17T10:00:00.000Z",
      }),
    ).toEqual(intel)
  })

  it("routes speaking event leads to mail watcher and handles missing consent/free inboxes", () => {
    const speaking = deriveLeadSmartIntel({
      email: "director@press-network.org",
      name: "Claire",
      source: "Speaking Event — Asia Conference",
      note: "Podcast interview request for San Eng",
    })
    expect(speaking.sourceChannel).toBe("speaking_event")
    expect(speaking.intentSignal).toBe("Speaking and media inquiry")
    expect(speaking.recommendedWorkflowId).toBe("wf-mail-watcher-triage")
    expect(speaking.consentAt).toBeNull()
    expect(speaking.consentSource).toBe("Consent not recorded")
    expect(speaking.credibilityNote).toContain("press-network.org")
    expect(speaking.recommendedTone).toMatch(/Professional/i)

    const reader = deriveLeadSmartIntel({
      email: "reader@gmail.com",
      name: "An",
      source: "facebook",
      note: "Looking for the Chapter 1 giveaway for my book club",
      createdAt: "2026-12-16T08:00:00.000Z",
    })
    expect(reader.sourceChannel).toBe("facebook")
    expect(reader.intentSignal).toBe("Reader engagement and Chapter 1 interest")
    expect(reader.credibilityNote).toContain("Consumer inbox domain gmail.com")
    expect(reader.credibilityNote).toContain("verify organization")
    expect(reader.consentSource).toBe("Lead capture form consent")
    expect(reader.icpScore).toBeLessThan(70)
    expect(reader.recommendedWorkflowId).toBe("wf-mail-watcher-triage")

    const csv = deriveLeadSmartIntel({
      source: "CSV Import",
      createdAt: "2026-12-15T08:00:00.000Z",
    })
    expect(csv.sourceChannel).toBe("csv_import")
    expect(csv.credibilityNote).toBe("No email provided; verify identity before follow-up.")
    expect(csv.consentSource).toBe("CSV import consent column")
  })
})

describe("Project Brand Kit inheritance diff", () => {
  it("computes inherited, overridden and unset statuses with effective values", () => {
    const fields = computeBrandFieldInheritance(
      {
        voice: "Warm, direct, practical",
        color: "#123456",
        disclaimer: "Education, not investment advice",
        tagline: "WorkOptional",
        empty: undefined,
      },
      {
        voice: "Snappy for the Book 2 launch",
        color: "#123456",
        disclaimer: "   ",
        accent: "Gold",
      },
    )
    const byKey = new Map(fields.map((field) => [field.key, field]))
    expect(byKey.get("voice")).toEqual({
      key: "voice",
      status: "overridden",
      effectiveValue: "Snappy for the Book 2 launch",
      companyValue: "Warm, direct, practical",
      projectValue: "Snappy for the Book 2 launch",
    })
    expect(byKey.get("color")).toEqual({
      key: "color",
      status: "inherited",
      effectiveValue: "#123456",
      companyValue: "#123456",
      projectValue: "#123456",
    })
    expect(byKey.get("disclaimer")).toEqual({
      key: "disclaimer",
      status: "inherited",
      effectiveValue: "Education, not investment advice",
      companyValue: "Education, not investment advice",
      projectValue: undefined,
    })
    expect(byKey.get("tagline")).toEqual({
      key: "tagline",
      status: "inherited",
      effectiveValue: "WorkOptional",
      companyValue: "WorkOptional",
      projectValue: undefined,
    })
    expect(byKey.get("accent")).toEqual({
      key: "accent",
      status: "overridden",
      effectiveValue: "Gold",
      companyValue: undefined,
      projectValue: "Gold",
    })
    expect(byKey.get("empty")).toEqual({
      key: "empty",
      status: "unset",
      effectiveValue: undefined,
      companyValue: undefined,
      projectValue: undefined,
    })
  })
})
