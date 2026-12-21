import * as React from "react"
import {
  applyCompanyBrainImport,
  foldText,
  previewCompanyBrainCompact,
  previewCompanyBrainImport,
  recallCompanyBrain,
  shortContentHash,
  type BrainChannelTarget,
  type BrainVisibility,
  type CompanyBrainRecallOptions,
  type CompanyBrainState,
  type CompanyBrainImportResolutionEntry,
  type IncomingBrainItem,
} from "../company-brain"
import type {
  ProjectBrainActivity,
  ProjectBrainActivityAction,
  ProjectBrainCompactPreview,
  ProjectBrainCompactResult,
  ProjectBrainImportApplyResult,
  ProjectBrainImportPreview,
  ProjectBrainItem,
  ProjectBrainItemPatch,
  ProjectBrainSnapshot,
  ProjectBrainState,
  ProjectCombinedRecallHit,
  ProjectCombinedRecallResult,
  PromotePreviewResult,
  PromoteToCompanyResolution,
  PromoteToCompanyResult,
} from "./types"

export const PROJECT_BRAIN_STORAGE_PREFIX = "rr.projectBrain.v1."

const EMPTY_PROJECT_BRAIN_STATE: ProjectBrainState = {
  items: [],
  docs: [],
  activity: [],
  snapshots: [],
  lastIndexedAt: "",
}

const memoryStorage = new Map<string, string>()
const cache = new Map<string, ProjectBrainState>()
const listeners = new Map<string, Set<() => void>>()
const knownKeys = new Set<string>()

function storageKey(orgSlug: string, projectId: string): string {
  return `${PROJECT_BRAIN_STORAGE_PREFIX}${orgSlug}.${projectId}`
}

function readStorage(key: string): string | null {
  if (typeof window !== "undefined") {
    try {
      const value = window.localStorage.getItem(key)
      if (value !== null) return value
    } catch {
      // Ignore privacy/quota errors and fall back to memory.
    }
  }
  return memoryStorage.get(key) ?? null
}

function writeStorage(key: string, value: string): void {
  memoryStorage.set(key, value)
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(key, value)
    } catch {
      // Ignore quota/privacy errors; memory keeps the store functional.
    }
  }
}

function removeStorage(key: string): void {
  memoryStorage.delete(key)
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(key)
    } catch {
      // Ignore.
    }
  }
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function toIso(value: Date | number | string = new Date()): string {
  if (value instanceof Date) return value.toISOString()
  if (typeof value === "number") return new Date(value).toISOString()
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : new Date().toISOString()
}

function slugify(value: string): string {
  return (
    foldText(value)
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "item"
  )
}

function normalizeTitleKey(value: string): string {
  return foldText(value)
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function uniqueId(prefix: string, taken: Set<string>): string {
  if (!taken.has(prefix)) return prefix
  let counter = 2
  while (taken.has(`${prefix}-${counter}`)) counter += 1
  return `${prefix}-${counter}`
}

function allIds(state: ProjectBrainState): Set<string> {
  const taken = new Set<string>()
  for (const item of state.items) taken.add(item.id)
  for (const doc of state.docs) taken.add(doc.id)
  for (const activity of state.activity) taken.add(activity.id)
  for (const snapshot of state.snapshots) taken.add(snapshot.id)
  return taken
}

function cloneState(state: ProjectBrainState): ProjectBrainState {
  return clone(state)
}

function normalizeStoredState(raw: unknown): ProjectBrainState | null {
  if (!raw || typeof raw !== "object") return null
  const rec = raw as Record<string, unknown>
  if (
    !Array.isArray(rec.items) ||
    !Array.isArray(rec.docs) ||
    !Array.isArray(rec.activity) ||
    !Array.isArray(rec.snapshots)
  ) {
    return null
  }
  return cloneState({
    items: rec.items as ProjectBrainItem[],
    docs: rec.docs as ProjectBrainState["docs"],
    activity: rec.activity as ProjectBrainActivity[],
    snapshots: rec.snapshots as ProjectBrainSnapshot[],
    lastIndexedAt: typeof rec.lastIndexedAt === "string" ? rec.lastIndexedAt : "",
  })
}

function toCompanyCompatibleState(state: ProjectBrainState): CompanyBrainState {
  return {
    items: state.items,
    docs: state.docs,
    proposals: [],
    activity: [],
    snapshots: [],
    lastIndexedAt: state.lastIndexedAt,
    connectedAgentCount: 0,
  }
}

/* -------------------------------------------------------------------------- */
/* Starter seed (Book 2 project-only isolated knowledge)                      */
/* -------------------------------------------------------------------------- */

export function createDefaultProjectBrainState(projectId = "book2-launch"): ProjectBrainState {
  const launchBriefContent =
    "Project-only launch timeline for The Ten Commandments for the AI Age (Feb 23, 2027). Covers pre-order countdown hooks, Chapter 1 giveaway, KDP and Draft2Digital checks, and Asia keynote outreach. Education, not investment advice."
  const faqSheetContent =
    "Readers can request the Chapter 1 giveaway preview on the public website. Always mention the Feb 23, 2027 release date and the education, not investment advice note."
  return {
    items: [
      {
        id: "pb-san-eng-speaking-schedule",
        projectId,
        title: "San Eng Q1 2027 Speaking Schedule [Internal project-only]",
        content:
          "San Eng is available for selected Asia keynote and podcast recordings in Q1 2027. Keep the schedule project-only until bookings are confirmed.",
        category: "fact",
        visibility: "internal",
        pinned: true,
        enabled: true,
        source: "Project brief",
        hits: 9,
        updatedAt: "2026-12-16T09:00:00.000Z",
      },
      {
        id: "pb-preorder-countdown-hooks",
        projectId,
        title: "Pre-Order Launch Countdown Hooks",
        content:
          "Use short countdown hooks for the Book 2 pre-order window: seven days, three days, and launch day. Pair each hook with one practical rule from the book.",
        category: "brand",
        visibility: "public",
        pinned: false,
        enabled: true,
        source: "Campaign brief",
        hits: 12,
        updatedAt: "2026-12-16T10:15:00.000Z",
      },
      {
        id: "pb-kdp-draft2digital-checklist",
        projectId,
        title: "Book 2 KDP + Draft2Digital Checklist",
        content:
          "Checklist: final manuscript export, cover dimensions, ISBN check, pricing review without invented batch figures, metadata keywords, and pre-order link verification.",
        category: "product",
        visibility: "internal",
        pinned: false,
        enabled: true,
        source: "Publishing operations",
        hits: 4,
        updatedAt: "2026-12-15T14:30:00.000Z",
      },
      {
        id: "pb-chapter1-giveaway-faq",
        projectId,
        title: "Reader FAQ Draft for Chapter 1 Giveaway",
        content:
          "Readers can request the Chapter 1 giveaway preview on the public website. Mention the Feb 23, 2027 release date and the education, not investment advice note.",
        category: "faq",
        visibility: "channel",
        channelTarget: "website",
        pinned: false,
        enabled: true,
        source: "Website draft",
        hits: 7,
        updatedAt: "2026-12-16T11:20:00.000Z",
      },
    ],
    docs: [
      {
        id: "pdoc-book2-launch-brief",
        projectId,
        title: "Book 2 Launch Project Brief",
        kind: "reference",
        visibility: "internal",
        summary: "Project-only launch timeline for The Ten Commandments for the AI Age.",
        content: launchBriefContent,
        sizeLabel: "18 KB",
        updatedAt: "2026-12-15T16:10:00.000Z",
        sourceKind: "upload",
        externalId: "book2-launch-brief.md",
        contentHash: shortContentHash(launchBriefContent),
        revision: 1,
        ingestionStatus: "indexed",
        approvalStatus: "live",
      },
      {
        id: "pdoc-chapter1-faq",
        projectId,
        title: "Chapter 1 Giveaway FAQ Sheet",
        kind: "faq_sheet",
        visibility: "channel",
        channelTarget: "website",
        summary: "Approved public FAQ answers for the Chapter 1 giveaway.",
        content: faqSheetContent,
        sizeLabel: "12 KB",
        updatedAt: "2026-12-16T09:40:00.000Z",
        sourceKind: "text",
        contentHash: shortContentHash(faqSheetContent),
        revision: 2,
        ingestionStatus: "indexed",
        approvalStatus: "live",
      },
    ],
    activity: [
      {
        id: "pact-seed-1",
        at: "2026-12-16T09:40:00.000Z",
        action: "updated",
        detail: "Updated Chapter 1 Giveaway FAQ Sheet for the project website.",
      },
    ],
    snapshots: [],
    lastIndexedAt: "2026-12-17T09:30:00.000Z",
  }
}

/* -------------------------------------------------------------------------- */
/* Store core                                                                 */
/* -------------------------------------------------------------------------- */

export function getProjectBrainState(orgSlug: string, projectId: string): ProjectBrainState {
  const key = storageKey(orgSlug, projectId)
  knownKeys.add(key)
  const cached = cache.get(key)
  if (cached) return cached

  const raw = readStorage(key)
  let loaded: ProjectBrainState | null = null
  if (raw) {
    try {
      loaded = normalizeStoredState(JSON.parse(raw) as unknown)
    } catch {
      loaded = null
    }
  }
  const state = loaded ?? createDefaultProjectBrainState(projectId)
  cache.set(key, state)
  return state
}

/** Stable empty snapshot for SSR / hydration. */
export function getServerProjectBrainState(): ProjectBrainState {
  return EMPTY_PROJECT_BRAIN_STATE
}

export function subscribeProjectBrain(
  orgSlug: string,
  projectId: string,
  listener: () => void,
): () => void {
  const key = storageKey(orgSlug, projectId)
  knownKeys.add(key)
  let set = listeners.get(key)
  if (!set) {
    set = new Set()
    listeners.set(key, set)
  }
  set.add(listener)
  return () => {
    const current = listeners.get(key)
    if (!current) return
    current.delete(listener)
    if (current.size === 0) listeners.delete(key)
  }
}

function commitState(orgSlug: string, projectId: string, next: ProjectBrainState): void {
  const key = storageKey(orgSlug, projectId)
  knownKeys.add(key)
  cache.set(key, next)
  writeStorage(key, JSON.stringify(next))
  const set = listeners.get(key)
  if (!set) return
  for (const listener of [...set]) {
    try {
      listener()
    } catch {
      // One broken subscriber must not block others.
    }
  }
}

/** useSyncExternalStore-compatible hook (SSR-safe). */
export function useProjectBrainStore(orgSlug: string, projectId: string): ProjectBrainState {
  return React.useSyncExternalStore(
    (listener) => subscribeProjectBrain(orgSlug, projectId, listener),
    () => getProjectBrainState(orgSlug, projectId),
    () => getServerProjectBrainState(),
  )
}

export function resetProjectBrainStore(orgSlug?: string, projectId?: string): void {
  const keys =
    orgSlug && projectId
      ? [storageKey(orgSlug, projectId)]
      : orgSlug
        ? [...knownKeys].filter((key) =>
            key.startsWith(`${PROJECT_BRAIN_STORAGE_PREFIX}${orgSlug}.`),
          )
        : [...knownKeys]
  for (const key of keys) {
    cache.delete(key)
    removeStorage(key)
    knownKeys.delete(key)
    const set = listeners.get(key)
    if (set) {
      for (const listener of [...set]) {
        try {
          listener()
        } catch {
          // Ignore subscriber errors during reset.
        }
      }
    }
  }
}

function pushActivity(
  state: ProjectBrainState,
  action: ProjectBrainActivityAction,
  detail: string,
  extra: { snapshotId?: string; companyItemId?: string } = {},
): ProjectBrainActivity {
  const at = toIso()
  const taken = allIds(state)
  const id = uniqueId(`pact-${Date.parse(at)}`, taken)
  return {
    id,
    at,
    action,
    detail,
    ...(extra.snapshotId ? { snapshotId: extra.snapshotId } : {}),
    ...(extra.companyItemId ? { companyItemId: extra.companyItemId } : {}),
  }
}

/* -------------------------------------------------------------------------- */
/* Basic CRUD / toggles                                                       */
/* -------------------------------------------------------------------------- */

function normalizeVisibility(visibility: BrainVisibility, channelTarget?: BrainChannelTarget) {
  if (visibility === "channel") return { visibility, channelTarget }
  return { visibility }
}

export function addProjectBrainItem(
  orgSlug: string,
  projectId: string,
  input: IncomingBrainItem,
): ProjectBrainItem {
  const state = getProjectBrainState(orgSlug, projectId)
  const title = input.title.trim()
  const content = input.content.trim()
  if (!title || !content) throw new Error("Project Brain items require a title and content.")
  const nowIso = toIso()
  const visibilityFields = normalizeVisibility(input.visibility, input.channelTarget)
  const id = uniqueId(`pb-${slugify(title)}`, allIds(state))
  const item: ProjectBrainItem = {
    id,
    projectId,
    title,
    content,
    category: input.category,
    ...visibilityFields,
    pinned: Boolean(input.pinned),
    enabled: input.enabled ?? true,
    source: input.source?.trim() || "project",
    hits: Math.max(0, Math.floor(input.hits ?? 0)),
    updatedAt: nowIso,
  }
  commitState(orgSlug, projectId, { ...state, items: [...state.items, item] })
  return item
}

export function updateProjectBrainItem(
  orgSlug: string,
  projectId: string,
  itemId: string,
  patch: ProjectBrainItemPatch,
): ProjectBrainItem | null {
  const state = getProjectBrainState(orgSlug, projectId)
  const existing = state.items.find((item) => item.id === itemId)
  if (!existing) return null
  const title = (patch.title ?? existing.title).trim()
  const content = (patch.content ?? existing.content).trim()
  if (!title || !content) throw new Error("Project Brain items require a title and content.")
  const visibility = patch.visibility ?? existing.visibility
  const visibilityFields = normalizeVisibility(
    visibility,
    patch.channelTarget ?? existing.channelTarget,
  )
  const updated: ProjectBrainItem = {
    ...existing,
    ...patch,
    title,
    content,
    ...visibilityFields,
    channelTarget: visibilityFields.channelTarget,
    pinned: patch.pinned ?? existing.pinned,
    enabled: patch.enabled ?? existing.enabled,
    source: patch.source?.trim() || existing.source,
    hits: patch.hits !== undefined ? Math.max(0, Math.floor(patch.hits)) : existing.hits,
    updatedAt: toIso(),
  }
  if (!updated.channelTarget) delete updated.channelTarget
  const activity = pushActivity(state, "updated", `Updated project item "${updated.title}".`)
  commitState(orgSlug, projectId, {
    ...state,
    items: state.items.map((item) => (item.id === itemId ? updated : item)),
    activity: [activity, ...state.activity],
  })
  return updated
}

export function removeProjectBrainItem(
  orgSlug: string,
  projectId: string,
  itemId: string,
): boolean {
  const state = getProjectBrainState(orgSlug, projectId)
  if (!state.items.some((item) => item.id === itemId)) return false
  commitState(orgSlug, projectId, {
    ...state,
    items: state.items.filter((item) => item.id !== itemId),
  })
  return true
}

export function toggleProjectBrainItem(
  orgSlug: string,
  projectId: string,
  itemId: string,
): ProjectBrainItem | null {
  const state = getProjectBrainState(orgSlug, projectId)
  const existing = state.items.find((item) => item.id === itemId)
  if (!existing) return null
  const updated: ProjectBrainItem = { ...existing, enabled: !existing.enabled }
  commitState(orgSlug, projectId, {
    ...state,
    items: state.items.map((item) => (item.id === itemId ? updated : item)),
  })
  return updated
}

export function togglePinProjectBrainItem(
  orgSlug: string,
  projectId: string,
  itemId: string,
): ProjectBrainItem | null {
  const state = getProjectBrainState(orgSlug, projectId)
  const existing = state.items.find((item) => item.id === itemId)
  if (!existing) return null
  const updated: ProjectBrainItem = { ...existing, pinned: !existing.pinned }
  commitState(orgSlug, projectId, {
    ...state,
    items: state.items.map((item) => (item.id === itemId ? updated : item)),
  })
  return updated
}

/* -------------------------------------------------------------------------- */
/* Pre-import conflict/duplicate preview (reuses Company Brain logic)          */
/* -------------------------------------------------------------------------- */

export function previewProjectBrainImport(
  state: ProjectBrainState,
  incomingItems: readonly IncomingBrainItem[],
): ProjectBrainImportPreview {
  return previewCompanyBrainImport(toCompanyCompatibleState(state), incomingItems)
}

function normalizeIncomingProjectItem(
  item: IncomingBrainItem,
  projectId: string,
  nowIso: string,
): Omit<ProjectBrainItem, "id"> {
  const visibilityFields = normalizeVisibility(item.visibility, item.channelTarget)
  return {
    projectId,
    title: item.title.trim(),
    content: item.content.trim(),
    category: item.category,
    ...visibilityFields,
    pinned: Boolean(item.pinned),
    enabled: item.enabled ?? true,
    source: item.source?.trim() || "import",
    hits: Math.max(0, Math.floor(item.hits ?? 0)),
    updatedAt: nowIso,
  }
}

export function applyProjectBrainImport(
  orgSlug: string,
  projectId: string,
  resolutions: readonly CompanyBrainImportResolutionEntry[],
): ProjectBrainImportApplyResult {
  const state = getProjectBrainState(orgSlug, projectId)
  const nowIso = toIso()
  const taken = allIds(state)
  let items = state.items.map((item) => ({ ...item }))
  const addedIds: string[] = []
  const replacedIds: string[] = []
  let skippedCount = 0

  for (const entry of resolutions) {
    if (entry.resolution === "skip") {
      skippedCount += 1
      continue
    }
    const incoming = normalizeIncomingProjectItem(entry.incoming, projectId, nowIso)
    if (entry.resolution === "replace") {
      const targetIndex = items.findIndex((item) =>
        entry.targetItemId
          ? item.id === entry.targetItemId
          : normalizeTitleKey(item.title) === normalizeTitleKey(incoming.title),
      )
      if (targetIndex >= 0) {
        const existing = items[targetIndex]
        const replaced: ProjectBrainItem = {
          ...existing,
          title: incoming.title,
          content: incoming.content,
          category: incoming.category,
          ...(incoming.visibility === "channel"
            ? { visibility: incoming.visibility, channelTarget: incoming.channelTarget }
            : { visibility: incoming.visibility }),
          updatedAt: nowIso,
        }
        if (!replaced.channelTarget) delete replaced.channelTarget
        items = items.map((item, index) => (index === targetIndex ? replaced : item))
        replacedIds.push(existing.id)
        continue
      }
    }
    const id = uniqueId(`pb-${slugify(incoming.title)}`, taken)
    taken.add(id)
    const created: ProjectBrainItem = { id, ...incoming }
    items = [...items, created]
    addedIds.push(id)
  }

  let nextState: ProjectBrainState = { ...state, items }
  if (addedIds.length > 0 || replacedIds.length > 0) {
    const activity = pushActivity(
      state,
      "imported",
      `Imported ${addedIds.length} project items and replaced ${replacedIds.length} existing items (${skippedCount} skipped).`,
    )
    nextState = { ...nextState, activity: [activity, ...state.activity] }
  }
  commitState(orgSlug, projectId, nextState)
  return { state: nextState, addedCount: addedIds.length, replacedCount: replacedIds.length, skippedCount, addedIds, replacedIds }
}

/* -------------------------------------------------------------------------- */
/* Safe reversible Project Brain compact                                      */
/* -------------------------------------------------------------------------- */

export function previewProjectBrainCompact(state: ProjectBrainState): ProjectBrainCompactPreview {
  const preview = previewCompanyBrainCompact(toCompanyCompatibleState(state))
  return {
    ...preview,
    staleItems: preview.staleItems as ProjectBrainItem[],
    protectedPinnedItems: preview.protectedPinnedItems as ProjectBrainItem[],
  }
}

export function applyProjectBrainCompact(
  orgSlug: string,
  projectId: string,
  options: { label?: string; now?: Date | number | string } = {},
): ProjectBrainCompactResult {
  const state = getProjectBrainState(orgSlug, projectId)
  const nowIso = toIso(options.now)
  const taken = allIds(state)
  const snapshotId = uniqueId(`psnap-${Date.parse(nowIso)}`, taken)
  const snapshot: ProjectBrainSnapshot = {
    id: snapshotId,
    createdAt: nowIso,
    label: options.label ?? `Before project compact (${state.items.length} items, ${state.docs.length} docs)`,
    projectId,
    items: state.items.map((item) => ({ ...item })),
    docs: state.docs.map((doc) => ({ ...doc })),
  }
  const preview = previewProjectBrainCompact(state)
  const mergedIds = new Set(preview.duplicateGroups.flatMap((group) => group.mergeIds))
  const mergedHitsByKeeper = new Map(
    preview.duplicateGroups.map((group) => [group.keepId, group.mergedHits]),
  )
  const staleIds = new Set(preview.staleItems.map((item) => item.id))

  const afterMerge = state.items
    .filter((item) => !mergedIds.has(item.id))
    .map((item) => {
      const mergedHits = mergedHitsByKeeper.get(item.id)
      return mergedHits === undefined ? { ...item } : { ...item, hits: mergedHits }
    })
  const archivedItemIds: string[] = []
  const remainingItems: ProjectBrainItem[] = []
  for (const item of afterMerge) {
    if (staleIds.has(item.id) && !item.pinned) archivedItemIds.push(item.id)
    else remainingItems.push(item)
  }
  const mergedItemIds = preview.duplicateGroups.flatMap((group) => group.mergeIds)
  const activity = pushActivity(
    state,
    "compacted",
    `Compacted project brain: merged ${mergedItemIds.length} duplicate items and archived ${archivedItemIds.length} stale items. Pinned items preserved.`,
    { snapshotId },
  )
  const nextState: ProjectBrainState = {
    ...state,
    items: remainingItems,
    snapshots: [...state.snapshots, snapshot],
    activity: [activity, ...state.activity],
    lastIndexedAt: nowIso,
  }
  commitState(orgSlug, projectId, nextState)
  return {
    snapshotId,
    snapshot: clone(snapshot),
    archivedItemIds,
    mergedItemIds,
    state: nextState,
  }
}

export function undoProjectBrainCompact(
  orgSlug: string,
  projectId: string,
  snapshotId: string,
): boolean {
  const state = getProjectBrainState(orgSlug, projectId)
  const snapshot = state.snapshots.find((item) => item.id === snapshotId)
  if (!snapshot) return false
  const nowIso = toIso()
  const activity = pushActivity(
    state,
    "reverted",
    `Restored project brain from snapshot "${snapshot.label}".`,
    { snapshotId },
  )
  commitState(orgSlug, projectId, {
    ...state,
    items: snapshot.items.map((item) => ({ ...item })),
    docs: snapshot.docs.map((doc) => ({ ...doc })),
    snapshots: state.snapshots.filter((item) => item.id !== snapshotId),
    activity: [activity, ...state.activity],
    lastIndexedAt: nowIso,
  })
  return true
}

/* -------------------------------------------------------------------------- */
/* Combined scoped recall (project + inherited Company Brain)                 */
/* -------------------------------------------------------------------------- */

const PROJECT_OVERRIDE_BOOST = 1

export function recallProjectAndCompanyBrain(
  projectState: ProjectBrainState,
  companyState: CompanyBrainState,
  query: string,
  opts: CompanyBrainRecallOptions,
): ProjectCombinedRecallResult {
  const baseOpts: CompanyBrainRecallOptions = { ...opts, limit: undefined }
  const projectResult = recallCompanyBrain(toCompanyCompatibleState(projectState), query, baseOpts)
  const companyResult = recallCompanyBrain(companyState, query, baseOpts)

  const merged: ProjectCombinedRecallHit[] = [
    ...projectResult.hits.map(
      (hit): ProjectCombinedRecallHit => ({
        ...hit,
        score: hit.score + PROJECT_OVERRIDE_BOOST,
        originScope: "project_only",
      }),
    ),
    ...companyResult.hits.map(
      (hit): ProjectCombinedRecallHit => ({
        ...hit,
        originScope: "company_inherited",
      }),
    ),
  ]

  merged.sort(
    (a, b) =>
      b.score - a.score ||
      (a.originScope === "project_only" ? -1 : 0) -
        (b.originScope === "project_only" ? -1 : 0) ||
      Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
      a.sourceId.localeCompare(b.sourceId),
  )

  const limit =
    opts.limit === undefined ? merged.length : Math.max(0, Math.floor(opts.limit))
  const hits = merged.slice(0, limit)
  return {
    hits,
    projectHitCount: hits.filter((hit) => hit.originScope === "project_only").length,
    inheritedCompanyHitCount: hits.filter((hit) => hit.originScope === "company_inherited")
      .length,
    blockedInternalCount: projectResult.blockedInternalCount + companyResult.blockedInternalCount,
    matchMode: "keyword",
  }
}

/* -------------------------------------------------------------------------- */
/* Explicit, admin-only Promote to Company Brain                              */
/* -------------------------------------------------------------------------- */

function toIncomingFromProjectItem(item: ProjectBrainItem): IncomingBrainItem {
  return {
    title: item.title,
    content: item.content,
    category: item.category,
    visibility: item.visibility,
    ...(item.visibility === "channel" && item.channelTarget
      ? { channelTarget: item.channelTarget }
      : {}),
    source: item.source,
    pinned: item.pinned,
    enabled: item.enabled,
    hits: item.hits,
  }
}

export function previewPromoteToCompany(
  projectItem: ProjectBrainItem,
  companyState: CompanyBrainState,
): PromotePreviewResult {
  const preview = previewCompanyBrainImport(companyState, [
    toIncomingFromProjectItem(projectItem),
  ])
  const entry = preview.items[0]
  const classification = entry.classification
  const warningNote =
    classification === "new"
      ? "This will add a new item to Company Brain. Project-scoped details stay isolated until you confirm."
      : classification === "duplicate"
        ? "A similar Company Brain item already exists. Replace it only if the project version is canonical."
        : "This contradicts an existing Company Brain policy or disclaimer. Review carefully before promoting."
  return {
    projectItem,
    classification,
    ...(entry.matchedItemId ? { matchedCompanyItemId: entry.matchedItemId } : {}),
    ...(entry.matchedTitle ? { matchedCompanyTitle: entry.matchedTitle } : {}),
    reason: entry.reason,
    warningNote,
  }
}

export function applyPromoteToCompany(
  orgSlug: string,
  projectId: string,
  projectItemId: string,
  resolution: PromoteToCompanyResolution,
  targetCompanyItemId?: string,
): PromoteToCompanyResult | null {
  const projectState = getProjectBrainState(orgSlug, projectId)
  const item = projectState.items.find((candidate) => candidate.id === projectItemId)
  if (!item) return null

  if (resolution === "skip") {
    return {
      ok: true,
      resolution,
      projectItem: item,
      addedCount: 0,
      replacedCount: 0,
      skippedCount: 1,
    }
  }

  const incoming = toIncomingFromProjectItem(item)
  const companyResult = applyCompanyBrainImport(orgSlug, [
    {
      incoming,
      resolution,
      ...(targetCompanyItemId ? { targetItemId: targetCompanyItemId } : {}),
    },
  ])
  const companyItemId = companyResult.addedIds[0] ?? companyResult.replacedIds[0]
  if (!companyItemId) {
    return {
      ok: false,
      resolution,
      projectItem: item,
      addedCount: companyResult.addedCount,
      replacedCount: companyResult.replacedCount,
      skippedCount: companyResult.skippedCount,
      reason: "Company Brain did not produce an item for this promotion.",
    }
  }

  const nowIso = toIso()
  const updated: ProjectBrainItem = {
    ...item,
    promotedToCompanyId: companyItemId,
    promotedAt: nowIso,
    updatedAt: nowIso,
  }
  const activity = pushActivity(
    projectState,
    "promoted",
    `Promoted "${item.title}" to Company Brain (${resolution}).`,
    { companyItemId },
  )
  commitState(orgSlug, projectId, {
    ...projectState,
    items: projectState.items.map((candidate) =>
      candidate.id === projectItemId ? updated : candidate,
    ),
    activity: [activity, ...projectState.activity],
  })
  return {
    ok: true,
    resolution,
    projectItem: updated,
    companyItemId,
    addedCount: companyResult.addedCount,
    replacedCount: companyResult.replacedCount,
    skippedCount: companyResult.skippedCount,
  }
}
