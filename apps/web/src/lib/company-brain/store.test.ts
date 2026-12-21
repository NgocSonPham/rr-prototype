import { afterEach, describe, expect, it, vi } from "vitest"
import {
  COMPANY_BRAIN_STORAGE_PREFIX,
  addCompanyBrainItem,
  applyCompanyBrainCompact,
  applyCompanyBrainImport,
  approveDocRevision,
  approveProposal,
  canApproveDocRevision,
  createDefaultCompanyBrainState,
  dismissProposal,
  getCompanyBrainState,
  getServerCompanyBrainState,
  previewCompanyBrainCompact,
  previewCompanyBrainImport,
  recallCompanyBrain,
  removeCompanyBrainItem,
  resetCompanyBrainStore,
  setDocConnectorRevoked,
  sha256Hex,
  shortContentHash,
  subscribeCompanyBrain,
  syncExternalSource,
  toggleCompanyBrainItem,
  togglePinCompanyBrainItem,
  undoCompanyBrainCompact,
  updateCompanyBrainItem,
  type CompanyBrainItem,
} from "."

afterEach(() => {
  vi.unstubAllGlobals()
  resetCompanyBrainStore()
})

const cloneJson = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T

describe("company brain seed and store core", () => {
  it("seeds clean realistic data across categories, visibilities, proposals and docs", () => {
    const state = createDefaultCompanyBrainState()
    expect(new Set(state.items.map((item) => item.category))).toEqual(
      new Set(["fact", "product", "policy", "faq", "brand"]),
    )
    expect(state.items.some((item) => item.visibility === "internal")).toBe(true)
    expect(state.items.some((item) => item.visibility === "public")).toBe(true)
    expect(
      state.items.some((item) => item.visibility === "channel" && item.channelTarget === "website"),
    ).toBe(true)
    expect(state.proposals).toHaveLength(2)
    expect(state.proposals.map((proposal) => proposal.proposedBy)).toEqual(["Ollie", "Coco"])
    expect(state.docs).toHaveLength(2)
    expect(state.connectedAgentCount).toBeGreaterThan(0)

    const serialized = JSON.stringify(state)
    expect(serialized).not.toContain("$")
    expect(serialized).not.toMatch(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u)
    for (const doc of state.docs) {
      expect(doc.contentHash).toMatch(/^sha256:[0-9a-f]{12}$/)
      expect(doc.ingestionStatus).toBe("indexed")
      expect(doc.approvalStatus).toBe("live")
      expect(canApproveDocRevision(doc)).toBe(true)
    }
  })

  it("supports CRUD mutations and notifies subscribers", () => {
    resetCompanyBrainStore("acme")
    const listener = vi.fn()
    const unsubscribe = subscribeCompanyBrain("acme", listener)

    const created = addCompanyBrainItem("acme", {
      title: "Support hours",
      content: "Support replies within one business day, Monday to Friday.",
      category: "faq",
      visibility: "internal",
      source: "Ops wiki",
    })
    expect(created.id).toMatch(/^brain-support-hours/)
    expect(created.pinned).toBe(false)
    expect(created.enabled).toBe(true)
    expect(created.hits).toBe(0)
    expect(listener).toHaveBeenCalled()

    const updated = updateCompanyBrainItem("acme", created.id, {
      title: "Support hours and response time",
      content: "Support replies within one business day.",
      category: "faq",
      visibility: "channel",
      channelTarget: "email",
      source: "Ops handbook",
    })
    expect(updated?.title).toBe("Support hours and response time")
    expect(updated?.visibility).toBe("channel")
    expect(updated?.channelTarget).toBe("email")
    expect(getCompanyBrainState("acme").activity[0]?.action).toBe("updated")

    const toggled = toggleCompanyBrainItem("acme", created.id)
    expect(toggled?.enabled).toBe(false)
    expect(toggleCompanyBrainItem("acme", created.id)?.enabled).toBe(true)

    const pinned = togglePinCompanyBrainItem("acme", created.id)
    expect(pinned?.pinned).toBe(true)
    expect(togglePinCompanyBrainItem("acme", created.id)?.pinned).toBe(false)

    expect(removeCompanyBrainItem("acme", created.id)).toBe(true)
    expect(removeCompanyBrainItem("acme", created.id)).toBe(false)
    expect(getCompanyBrainState("acme").items.some((item) => item.id === created.id)).toBe(false)

    expect(updateCompanyBrainItem("acme", "missing", { title: "x" })).toBeNull()
    expect(toggleCompanyBrainItem("acme", "missing")).toBeNull()
    expect(togglePinCompanyBrainItem("acme", "missing")).toBeNull()

    unsubscribe()
    const before = listener.mock.calls.length
    addCompanyBrainItem("acme", {
      title: "Another note",
      content: "Content for another note.",
      category: "fact",
      visibility: "internal",
    })
    expect(listener).toHaveBeenCalledTimes(before)
  })

  it("persists per-org state behind localStorage and exposes SSR-safe snapshots", () => {
    const storage = new Map<string, string>()
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => void storage.set(key, value),
        removeItem: (key: string) => void storage.delete(key),
      },
    })
    resetCompanyBrainStore("local-org")
    const created = addCompanyBrainItem("local-org", {
      title: "Local org note",
      content: "Persisted note content.",
      category: "fact",
      visibility: "internal",
    })
    const key = `${COMPANY_BRAIN_STORAGE_PREFIX}local-org`
    expect(storage.has(key)).toBe(true)
    const parsed = JSON.parse(storage.get(key)!) as { items: CompanyBrainItem[] }
    expect(parsed.items.some((item) => item.id === created.id)).toBe(true)

    resetCompanyBrainStore("acme")
    const a = getCompanyBrainState("acme")
    expect(getCompanyBrainState("acme")).toBe(a)
    expect(getCompanyBrainState("other")).not.toBe(a)

    const server = getServerCompanyBrainState()
    expect(server.items).toEqual([])
    expect(server.docs).toEqual([])
    expect(server.snapshots).toEqual([])
  })
})

describe("proposal approval and dismissal", () => {
  it("approves add proposals into new items and update proposals into target items", () => {
    resetCompanyBrainStore("acme")
    const addResult = approveProposal("acme", "proposal-ollie-claims")
    expect(addResult).not.toBeNull()
    expect(addResult?.action).toBe("add")
    expect(addResult?.item.title).toBe("Approved claims list")
    expect(addResult?.item.source).toContain("Ollie")

    const updateResult = approveProposal("acme", "proposal-coco-faq")
    expect(updateResult?.action).toBe("update")
    expect(updateResult?.item.id).toBe("brain-faq-get-started")
    expect(updateResult?.item.content).toContain("under three minutes")

    const state = getCompanyBrainState("acme")
    expect(state.proposals).toHaveLength(0)
    expect(state.activity.filter((entry) => entry.action === "approved")).toHaveLength(2)
    expect(state.items.find((item) => item.id === "brain-faq-get-started")?.content).toContain(
      "under three minutes",
    )
    expect(approveProposal("acme", "missing")).toBeNull()
  })

  it("dismisses proposals without changing items", () => {
    resetCompanyBrainStore("acme")
    const before = cloneJson(getCompanyBrainState("acme").items)
    expect(dismissProposal("acme", "proposal-ollie-claims")).toBe(true)
    expect(dismissProposal("acme", "proposal-ollie-claims")).toBe(false)
    const state = getCompanyBrainState("acme")
    expect(state.proposals.map((proposal) => proposal.id)).toEqual(["proposal-coco-faq"])
    expect(state.items).toEqual(before)
  })
})

describe("pre-import conflict and duplicate preview", () => {
  it("classifies new, duplicate and contradictory policy items", () => {
    resetCompanyBrainStore("acme")
    const state = getCompanyBrainState("acme")
    const preview = previewCompanyBrainImport(state, [
      {
        title: "Refund policy",
        content: "Customers can request a full refund within 14 days of purchase.",
        category: "policy",
        visibility: "internal",
      },
      {
        title: "Brand voice",
        content: "Write in a warm, direct tone. Lead with the benefit, then give one clear next step.",
        category: "brand",
        visibility: "public",
      },
      {
        title: "Office hours",
        content: "The team works from 9:00 to 17:00 Vietnam time on weekdays.",
        category: "fact",
        visibility: "internal",
      },
    ])

    expect(preview.items.map((item) => item.classification)).toEqual(["conflict", "duplicate", "new"])
    expect(preview.items[0].matchedItemId).toBe("brain-policy-refund")
    expect(preview.items[1].matchedItemId).toBe("brain-brand-voice")
    expect(preview.items[2].matchedItemId).toBeUndefined()
    expect(preview.summary).toEqual({ total: 3, newCount: 1, duplicateCount: 1, conflictCount: 1 })
  })

  it("detects negation contradictions in policy/disclaimer wording", () => {
    resetCompanyBrainStore("acme")
    const withGuarantee = addCompanyBrainItem("acme", {
      title: "Satisfaction guarantee",
      content: "We offer a satisfaction guarantee on every annual plan.",
      category: "policy",
      visibility: "internal",
    })
    expect(withGuarantee.id).toBeTruthy()
    const preview = previewCompanyBrainImport(getCompanyBrainState("acme"), [
      {
        title: "Satisfaction guarantee",
        content: "We do not offer a satisfaction guarantee on annual plans.",
        category: "policy",
        visibility: "internal",
      },
    ])
    expect(preview.items[0].classification).toBe("conflict")
    expect(preview.items[0].matchedItemId).toBe(withGuarantee.id)
  })

  it("applies import, replace and skip resolutions", () => {
    resetCompanyBrainStore("acme")
    const before = getCompanyBrainState("acme")
    const brandBefore = before.items.find((item) => item.id === "brain-brand-voice")!
    const preview = previewCompanyBrainImport(before, [
      {
        title: "Refund policy",
        content: "Customers can request a full refund within 14 days of purchase.",
        category: "policy",
        visibility: "internal",
      },
      {
        title: "Brand voice",
        content: "Write in a warm, direct tone with one clear next step.",
        category: "brand",
        visibility: "public",
      },
      {
        title: "Office hours",
        content: "The team works from 9:00 to 17:00 Vietnam time on weekdays.",
        category: "fact",
        visibility: "internal",
      },
    ])

    const result = applyCompanyBrainImport("acme", [
      {
        incoming: preview.items[0].incoming,
        resolution: "skip",
      },
      {
        incoming: preview.items[1].incoming,
        resolution: "replace",
        targetItemId: preview.items[1].matchedItemId,
      },
      {
        incoming: preview.items[2].incoming,
        resolution: "import",
      },
    ])

    expect(result.addedCount).toBe(1)
    expect(result.replacedCount).toBe(1)
    expect(result.skippedCount).toBe(1)
    expect(result.addedIds).toHaveLength(1)
    expect(result.replacedIds).toEqual([brandBefore.id])

    const state = getCompanyBrainState("acme")
    expect(state.items.find((item) => item.id === "brain-policy-refund")?.content).toContain("30 days")
    expect(state.items.find((item) => item.id === brandBefore.id)?.content).toBe(
      "Write in a warm, direct tone with one clear next step.",
    )
    expect(state.items.find((item) => item.id === result.addedIds[0])?.title).toBe("Office hours")
    expect(state.activity[0]?.action).toBe("imported")
  })
})

describe("safe and reversible Compact Company Brain", () => {
  it("previews duplicates, stale non-pinned items and protected pinned items without mutating", () => {
    resetCompanyBrainStore("acme")
    const dupA = addCompanyBrainItem("acme", {
      title: "Support hours",
      content: "Support replies within one business day.",
      category: "faq",
      visibility: "internal",
      hits: 2,
    })
    const dupB = addCompanyBrainItem("acme", {
      title: "Support Hours",
      content: "Support replies within one business day.",
      category: "faq",
      visibility: "internal",
      hits: 5,
    })
    const stale = addCompanyBrainItem("acme", {
      title: "Old promo note",
      content: "Legacy promotion copy that is no longer used.",
      category: "product",
      visibility: "internal",
      hits: 0,
    })
    const pinnedStale = addCompanyBrainItem("acme", {
      title: "Pinned evergreen note",
      content: "Always keep this note even with zero hits.",
      category: "fact",
      visibility: "internal",
      pinned: true,
      hits: 0,
    })

    const before = cloneJson(getCompanyBrainState("acme"))
    const preview = previewCompanyBrainCompact(before)

    expect(preview.duplicateGroups).toHaveLength(1)
    expect(preview.duplicateGroups[0].keepId).toBe(dupB.id)
    expect(preview.duplicateGroups[0].mergeIds).toEqual([dupA.id])
    expect(preview.duplicateGroups[0].mergedHits).toBe(7)
    expect(preview.mergeableCount).toBe(1)
    expect(preview.staleItems.map((item) => item.id)).toContain(stale.id)
    expect(preview.staleItems.map((item) => item.id)).not.toContain(pinnedStale.id)
    expect(preview.protectedPinnedItems.map((item) => item.id)).toContain(pinnedStale.id)
    expect(preview.protectedPinnedCount).toBe(
      before.items.filter((item) => item.pinned).length,
    )
    // Dry-run must not mutate state.
    expect(getCompanyBrainState("acme")).toEqual(before)
  })

  it("applies compact safely, preserves pinned items, logs snapshot and restores on undo", () => {
    resetCompanyBrainStore("acme")
    const dupA = addCompanyBrainItem("acme", {
      title: "Support hours",
      content: "Support replies within one business day.",
      category: "faq",
      visibility: "internal",
      hits: 2,
    })
    const dupB = addCompanyBrainItem("acme", {
      title: "Support Hours",
      content: "Support replies within one business day.",
      category: "faq",
      visibility: "internal",
      hits: 5,
    })
    const stale = addCompanyBrainItem("acme", {
      title: "Old promo note",
      content: "Legacy promotion copy that is no longer used.",
      category: "product",
      visibility: "internal",
      hits: 0,
    })
    const pinnedStale = addCompanyBrainItem("acme", {
      title: "Pinned evergreen note",
      content: "Always keep this note even with zero hits.",
      category: "fact",
      visibility: "internal",
      pinned: true,
      hits: 0,
    })
    const pinnedDuplicateA = addCompanyBrainItem("acme", {
      title: "Pinned FAQ",
      content: "Pinned FAQ canonical content.",
      category: "faq",
      visibility: "public",
      pinned: true,
      hits: 4,
    })
    addCompanyBrainItem("acme", {
      title: "Pinned FAQ",
      content: "Pinned FAQ canonical content.",
      category: "faq",
      visibility: "public",
      pinned: true,
      hits: 6,
    })
    syncExternalSource("acme", "doc-website-faq", "Refreshed FAQ copy before compact.")
    const preCompact = cloneJson(getCompanyBrainState("acme"))
    const prePinnedIds = preCompact.items.filter((item) => item.pinned).map((item) => item.id)

    const result = applyCompanyBrainCompact("acme", {
      label: "Before test compact",
      now: new Date("2026-12-17T12:00:00.000Z"),
    })
    const state = getCompanyBrainState("acme")

    expect(result.snapshotId).toBeTruthy()
    expect(result.snapshot.items).toEqual(preCompact.items)
    expect(result.snapshot.docs).toEqual(preCompact.docs)
    expect(state.snapshots.map((snapshot) => snapshot.id)).toContain(result.snapshotId)
    expect(state.lastIndexedAt).toBe("2026-12-17T12:00:00.000Z")
    expect(state.activity[0]?.action).toBe("compacted")
    expect(state.activity[0]?.snapshotId).toBe(result.snapshotId)

    // Duplicate merged into higher-hit keeper summing hits.
    expect(result.mergedItemIds).toContain(dupA.id)
    expect(state.items.some((item) => item.id === dupA.id)).toBe(false)
    expect(state.items.find((item) => item.id === dupB.id)?.hits).toBe(7)

    // Stale non-pinned archived, stale pinned preserved.
    expect(result.archivedItemIds).toContain(stale.id)
    expect(state.items.some((item) => item.id === stale.id)).toBe(false)
    expect(state.items.some((item) => item.id === pinnedStale.id)).toBe(true)

    // STRICT: every pinned item survives compact.
    for (const pinnedId of prePinnedIds) {
      expect(state.items.some((item) => item.id === pinnedId)).toBe(true)
    }
    expect(state.items.some((item) => item.id === pinnedDuplicateA.id)).toBe(true)
    expect(state.items.filter((item) => item.pinned)).toHaveLength(prePinnedIds.length)

    // Docs are still present; mutate one after compact then undo restores both items & docs.
    setDocConnectorRevoked("acme", "doc-website-faq", true)
    expect(getCompanyBrainState("acme").docs.find((doc) => doc.id === "doc-website-faq")?.connectorRevoked).toBe(
      true,
    )
    expect(undoCompanyBrainCompact("acme", result.snapshotId)).toBe(true)
    const restored = getCompanyBrainState("acme")
    expect(restored.items).toEqual(preCompact.items)
    expect(restored.docs).toEqual(preCompact.docs)
    expect(restored.snapshots.some((snapshot) => snapshot.id === result.snapshotId)).toBe(false)
    expect(restored.activity[0]?.action).toBe("reverted")
    expect(restored.activity[0]?.snapshotId).toBe(result.snapshotId)

    expect(undoCompanyBrainCompact("acme", "missing-snapshot")).toBe(false)
  })
})

describe("knowledge source ingestion and approval lifecycle", () => {
  it("computes short SHA-256 content hashes", () => {
    expect(sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    )
    expect(shortContentHash("abc")).toBe("sha256:ba7816bf8f01")
    expect(shortContentHash("abc")).not.toBe(shortContentHash("abd"))
  })

  it("syncs external content into in_review and only goes live when indexed + hash matches", () => {
    resetCompanyBrainStore("acme")
    const original = getCompanyBrainState("acme").docs.find((doc) => doc.id === "doc-website-faq")!
    const synced = syncExternalSource(
      "acme",
      "doc-website-faq",
      "Updated onboarding FAQ answer for website visitors.",
      { now: new Date("2026-12-17T11:00:00.000Z") },
    )
    expect(synced).not.toBeNull()
    expect(synced?.revision).toBe(original.revision + 1)
    expect(synced?.ingestionStatus).toBe("indexed")
    expect(synced?.approvalStatus).toBe("in_review")
    expect(synced?.contentHash).toBe(shortContentHash("Updated onboarding FAQ answer for website visitors."))
    expect(canApproveDocRevision(synced!)).toBe(true)

    // Unapproved revision is excluded from live recall until approved.
    const beforeApprove = recallCompanyBrain(
      getCompanyBrainState("acme"),
      "onboarding",
      { audience: "public", channel: "website" },
    )
    expect(beforeApprove.hits).toHaveLength(0)
    const previewHit = recallCompanyBrain(
      getCompanyBrainState("acme"),
      "onboarding",
      { audience: "public", channel: "website", includePreview: true },
    )
    expect(previewHit.hits.map((hit) => hit.sourceId)).toContain("doc-website-faq")
    expect(previewHit.hits[0]?.isLive).toBe(false)

    expect(approveDocRevision("acme", "doc-website-faq")).toBe(true)
    expect(getCompanyBrainState("acme").docs.find((doc) => doc.id === "doc-website-faq")?.approvalStatus).toBe(
      "live",
    )
    const afterApprove = recallCompanyBrain(
      getCompanyBrainState("acme"),
      "onboarding",
      { audience: "public", channel: "website" },
    )
    expect(afterApprove.hits.map((hit) => hit.sourceId)).toContain("doc-website-faq")
    expect(afterApprove.hits[0]?.isLive).toBe(true)
  })

  it("blocks approval while ingestion is not indexed or content hash mismatches", () => {
    resetCompanyBrainStore("acme")
    const processing = syncExternalSource(
      "acme",
      "doc-website-faq",
      "Processing content that is not indexed yet.",
      { ingestionStatus: "processing" },
    )!
    expect(processing.ingestionStatus).toBe("processing")
    expect(canApproveDocRevision(processing)).toBe(false)
    expect(approveDocRevision("acme", "doc-website-faq")).toBe(false)
    expect(getCompanyBrainState("acme").docs.find((doc) => doc.id === "doc-website-faq")?.approvalStatus).toBe(
      "in_review",
    )

    // Not visible in live recall, but visible as a non-live preview when requested.
    const live = recallCompanyBrain(getCompanyBrainState("acme"), "processing", {
      audience: "public",
      channel: "website",
    })
    expect(live.hits).toHaveLength(0)
    const preview = recallCompanyBrain(getCompanyBrainState("acme"), "processing", {
      audience: "public",
      channel: "website",
      includePreview: true,
    })
    expect(preview.hits.map((hit) => hit.sourceId)).toContain("doc-website-faq")
    expect(preview.hits[0]?.isLive).toBe(false)

    // Tampered hash cannot be approved.
    expect(canApproveDocRevision({ ...processing, contentHash: "sha256:000000000000" })).toBe(false)
    expect(
      canApproveDocRevision({ ...processing, ingestionStatus: "indexed", contentHash: "sha256:000000000000" }),
    ).toBe(false)
    expect(
      canApproveDocRevision({ ...processing, approvalStatus: "archived", ingestionStatus: "indexed" }),
    ).toBe(false)
  })

  it("excludes revoked connector sources immediately from all recall modes and blocks approval", () => {
    resetCompanyBrainStore("acme")
    const doc = getCompanyBrainState("acme").docs.find((item) => item.id === "doc-website-faq")!
    expect(doc.connectorRevoked).toBe(false)

    const liveBefore = recallCompanyBrain(getCompanyBrainState("acme"), "approved answers", {
      audience: "public",
      channel: "website",
    })
    expect(liveBefore.hits.map((hit) => hit.sourceId)).toContain("doc-website-faq")

    const revoked = setDocConnectorRevoked("acme", "doc-website-faq", true)
    expect(revoked?.connectorRevoked).toBe(true)
    expect(revoked?.approvalStatus).toBe("in_review")
    expect(canApproveDocRevision(revoked!)).toBe(false)
    expect(approveDocRevision("acme", "doc-website-faq")).toBe(false)
    expect(syncExternalSource("acme", "doc-website-faq", "Should not sync while revoked.")).toBeNull()

    const liveAfter = recallCompanyBrain(getCompanyBrainState("acme"), "approved answers", {
      audience: "public",
      channel: "website",
    })
    const previewAfter = recallCompanyBrain(getCompanyBrainState("acme"), "approved answers", {
      audience: "internal",
      includePreview: true,
    })
    expect(liveAfter.hits.map((hit) => hit.sourceId)).not.toContain("doc-website-faq")
    expect(previewAfter.hits.map((hit) => hit.sourceId)).not.toContain("doc-website-faq")
  })
})

describe("audience-filtered recall", () => {
  it("public recall NEVER returns internal items or docs and reports blockedInternalCount", () => {
    resetCompanyBrainStore("acme")
    const state = getCompanyBrainState("acme")

    const refund = recallCompanyBrain(state, "refund", {
      audience: "public",
      channel: "website",
    })
    expect(refund.matchMode).toBe("keyword")
    expect(refund.hits.some((hit) => hit.visibility === "internal")).toBe(false)
    expect(refund.hits.some((hit) => hit.sourceId === "brain-policy-refund")).toBe(false)
    expect(refund.hits).toHaveLength(0)
    expect(refund.blockedInternalCount).toBe(1)

    const checklist = recallCompanyBrain(state, "launch checklist", {
      audience: "public",
      channel: "website",
      includePreview: true,
    })
    expect(checklist.hits.some((hit) => hit.sourceId === "doc-launch-checklist")).toBe(false)
    expect(checklist.hits.some((hit) => hit.title === "WorkOptional launch checklist")).toBe(false)
    expect(checklist.hits.every((hit) => hit.visibility !== "internal")).toBe(true)
    expect(checklist.blockedInternalCount).toBeGreaterThanOrEqual(1)

    // Even with includePreview, internal stays hidden.
    const founding = recallCompanyBrain(state, "founding", {
      audience: "public",
      includePreview: true,
    })
    expect(founding.hits).toHaveLength(0)
    expect(founding.blockedInternalCount).toBe(1)
  })

  it("public recall respects channel targeting (website vs email) and public visibility", () => {
    resetCompanyBrainStore("acme")
    const emailItem = addCompanyBrainItem("acme", {
      title: "Launch waitlist confirmation",
      content: "Thanks for joining the WorkOptional launch list. We will email you when enrolment opens.",
      category: "faq",
      visibility: "channel",
      channelTarget: "email",
    })
    const state = getCompanyBrainState("acme")

    const website = recallCompanyBrain(state, "free account", {
      audience: "public",
      channel: "website",
    })
    expect(website.hits.map((hit) => hit.sourceId)).toContain("brain-faq-get-started")
    expect(website.hits.map((hit) => hit.sourceId)).toContain("doc-website-faq")
    expect(website.hits.map((hit) => hit.sourceId)).not.toContain(emailItem.id)
    expect(website.hits.every((hit) => hit.visibility !== "internal")).toBe(true)

    const publicLaunch = recallCompanyBrain(state, "WorkOptional", {
      audience: "public",
      channel: "website",
    })
    expect(publicLaunch.hits.map((hit) => hit.sourceId)).toContain("brain-product-launch")
    expect(publicLaunch.hits.every((hit) => hit.visibility === "public" || hit.visibility === "channel")).toBe(
      true,
    )

    const email = recallCompanyBrain(state, "waitlist", {
      audience: "public",
      channel: "email",
    })
    expect(email.hits.map((hit) => hit.sourceId)).toEqual([emailItem.id])

    const noChannel = recallCompanyBrain(state, "WorkOptional", { audience: "public" })
    expect(noChannel.hits.every((hit) => hit.visibility === "public")).toBe(true)

    // Hit shape carries source type, revision, live flag and score.
    const hit = website.hits.find((entry) => entry.sourceId === "doc-website-faq")!
    expect(hit.sourceType).toBe("knowledge")
    expect(hit.revision).toBe(2)
    expect(hit.isLive).toBe(true)
    expect(typeof hit.snippet).toBe("string")
    expect(hit.score).toBeGreaterThan(0)
    const memoryHit = website.hits.find((entry) => entry.sourceId === "brain-faq-get-started")!
    expect(memoryHit.sourceType).toBe("memory")
    expect(memoryHit.visibility).toBe("channel")
  })

  it("internal recall returns all enabled matching items/docs, boosts pinned and excludes disabled", () => {
    resetCompanyBrainStore("acme")
    const pinned = addCompanyBrainItem("acme", {
      title: "Retention playbook",
      content: "Retention playbook for customer success.",
      category: "fact",
      visibility: "internal",
      pinned: true,
    })
    const unpinned = addCompanyBrainItem("acme", {
      title: "Retention playbook",
      content: "Retention playbook for customer success.",
      category: "fact",
      visibility: "internal",
      pinned: false,
    })
    const disabled = addCompanyBrainItem("acme", {
      title: "Retention playbook draft",
      content: "Retention playbook disabled draft.",
      category: "fact",
      visibility: "internal",
      enabled: false,
    })

    const state = getCompanyBrainState("acme")
    const result = recallCompanyBrain(state, "retention playbook", { audience: "internal" })
    expect(result.matchMode).toBe("keyword")
    const ids = result.hits.map((hit) => hit.sourceId)
    expect(ids.indexOf(pinned.id)).toBeLessThan(ids.indexOf(unpinned.id))
    expect(ids).not.toContain(disabled.id)
    expect(result.blockedInternalCount).toBe(0)

    const pinnedHit = result.hits.find((hit) => hit.sourceId === pinned.id)!
    const unpinnedHit = result.hits.find((hit) => hit.sourceId === unpinned.id)!
    expect(pinnedHit.score).toBeGreaterThan(unpinnedHit.score)
    expect(pinnedHit.isLive).toBe(true)
    expect(pinnedHit.revision).toBe(1)

    // Exact keyword/title matches rank above body-only matches.
    const exact = recallCompanyBrain(getCompanyBrainState("acme"), "refund policy", {
      audience: "internal",
    })
    expect(exact.hits[0]?.sourceId).toBe("brain-policy-refund")

    // Internal recall still includes channel and public items and docs.
    const allPublic = recallCompanyBrain(getCompanyBrainState("acme"), "WorkOptional", {
      audience: "internal",
    })
    expect(allPublic.hits.some((hit) => hit.visibility === "public")).toBe(true)
    const allChannel = recallCompanyBrain(getCompanyBrainState("acme"), "account", {
      audience: "internal",
    })
    expect(allChannel.hits.some((hit) => hit.visibility === "channel")).toBe(true)

    // Disabled items are excluded at recall time.
    expect(recallCompanyBrain(getCompanyBrainState("acme"), "disabled draft", { audience: "internal" }).hits).toHaveLength(
      0,
    )
  })

  it("supports result limits and returns an empty list for limit 0", () => {
    resetCompanyBrainStore("acme")
    const state = getCompanyBrainState("acme")
    const limited = recallCompanyBrain(state, "WorkOptional", { audience: "internal", limit: 2 })
    expect(limited.hits).toHaveLength(2)
    expect(
      recallCompanyBrain(state, "WorkOptional", { audience: "internal", limit: 0 }).hits,
    ).toEqual([])
  })
})
