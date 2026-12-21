import { approveTrendStrategy, getProjectCampaignsState } from "../project-os/project-campaigns-store"
import * as React from "react"
import { TREND_ID, historyFor, postMedia, typeOfPost, groupFor } from "./editorial"
import type {
  PostVersion,
  ContentApprovalStatus,
  ContentFilterOptions,
  ContentItem,
  ContentOriginType,
  ContentPlatform,
  ContentReleaseStatus,
  ContentScopeContext,
} from "./types"
import {
  campaignIdFor,
  campaignPost,
  createSeedContentItems,
  platformDefaultFormat,
  platformLiveUrl,
  publishedMetrics,
  slugify,
} from "./seed"

const STORAGE_PREFIX = "rr.contentOs.items.v1."
const SERVER_SNAPSHOT_PREFIX = "server|"

const storeByOrg = new Map<string, ContentItem[]>()
const listenersByOrg = new Map<string, Set<() => void>>()
const serverSnapshots = new Map<string, ContentItem[]>()

let idSequence = 0

function nextId(prefix: string): string {
  idSequence += 1
  return `${prefix}-${Date.now().toString(36)}-${idSequence}`
}

function storageKey(orgSlug: string): string {
  return `${STORAGE_PREFIX}${orgSlug}`
}

function serverSnapshotKey(
  orgSlug: string,
  defaultProjectId?: string,
  defaultProjectName?: string,
): string {
  return `${SERVER_SNAPSHOT_PREFIX}${orgSlug}|${defaultProjectId ?? ""}|${defaultProjectName ?? ""}`
}

function getLocalStorage(): Storage | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) return window.localStorage
    if (typeof globalThis !== "undefined" && "localStorage" in globalThis) {
      return (globalThis as unknown as { localStorage?: Storage }).localStorage ?? null
    }
  } catch {
    return null
  }
  return null
}

function isContentItemList(value: unknown): value is ContentItem[] {
  return (
    Array.isArray(value) &&
    value.every(
      (entry) =>
        entry !== null &&
        typeof entry === "object" &&
        typeof (entry as ContentItem).id === "string" &&
        typeof (entry as ContentItem).title === "string" &&
        typeof (entry as ContentItem).platform === "string",
    )
  )
}

function persist(orgSlug: string, items: ContentItem[]): void {
  const storage = getLocalStorage()
  if (!storage) return
  try {
    // Local uploads live only in this document. Never reload an expired object URL.
    const portable = items.map(item => {
      const mediaUrls = postMedia(item).filter(url => !url.startsWith("blob:"))
      return {...item, mediaUrls, mediaUrl:mediaUrls[0] ?? null,
        versions:item.versions?.map(v=>({...v,mediaUrls:v.mediaUrls?.filter(url=>!url.startsWith("blob:"))}))}
    })
    storage.setItem(storageKey(orgSlug), JSON.stringify(portable))
  } catch {
    // Ignore quota or private-mode storage errors; in-memory state stays authoritative.
  }
}

function refreshServerSnapshots(orgSlug: string, items: ContentItem[]): void {
  const prefix = `${SERVER_SNAPSHOT_PREFIX}${orgSlug}|`
  for (const key of Array.from(serverSnapshots.keys())) {
    if (key.startsWith(prefix)) serverSnapshots.set(key, items)
  }
}

function notify(orgSlug: string): void {
  const listeners = listenersByOrg.get(orgSlug)
  if (!listeners) return
  for (const listener of Array.from(listeners)) listener()
}

function commit(orgSlug: string, updater: (current: ContentItem[]) => ContentItem[]): ContentItem[] {
  const current = loadContentItems(orgSlug)
  const next = updater(current)
  storeByOrg.set(orgSlug, next)
  persist(orgSlug, next)
  refreshServerSnapshots(orgSlug, next)
  notify(orgSlug)
  return next
}

function nowIso(): string {
  return new Date().toISOString()
}

function todayDate(): string {
  return new Date().toISOString().slice(0, 10)
}

export function getServerContentItems(
  orgSlug: string,
  defaultProjectId?: string,
  defaultProjectName?: string,
): ContentItem[] {
  const key = serverSnapshotKey(orgSlug, defaultProjectId, defaultProjectName)
  const cached = serverSnapshots.get(key)
  if (cached) return cached
  const seeded = createSeedContentItems(orgSlug, defaultProjectId, defaultProjectName)
  serverSnapshots.set(key, seeded)
  return seeded
}

export function addWorkflowPost(...args: Parameters<typeof campaignPost>) {
  const item = campaignPost(...args)
  item.copy = "What would you do with one hour back each week? Start with a recurring task. Let AI draft the first pass, check the evidence yourself and keep the final decision. Join San Eng, Dr. Felix Arndt and Alvin Foo for The Ten Commandments for the AI Age at workoptional.ai/book. Net proceeds go to charity."
  commit(item.orgSlug, current => [item, ...current.filter(p => p.id !== item.id)])
}

export function activateTrendCampaign(orgSlug: string, projectId: string, projectName: string, revised = false) {
  approveTrendStrategy(orgSlug, projectId, revised)
  // Onboarding replay starts a fresh review without touching other campaigns.
  commit(orgSlug, current => current.filter(p => !p.id.startsWith("trend-book2-")))
}

export function approveShortlist(orgSlug: string, campaign: {id:string; name:string; projectId:string}, selected: number[], note = "", batch?: string) {
  const topicId = batch ?? campaign.id + "-0"
  const drafts = createSeedContentItems(orgSlug, campaign.projectId, undefined, true)
    .filter(p => p.id.startsWith("trend-book2-"))
    .flatMap((post, i) => {
      if (!selected.includes(i)) return []
      const copy = post.copy + (/charity/i.test(note) && !/charity/i.test(post.copy) ? "\n\nNet proceeds from the book go to charity." : "")
      return [{...post, copy, topicId, campaignId:campaign.id, campaignName:campaign.name, groupTitle:campaign.name,
        originHref:"/"+orgSlug+"?section=campaigns#campaigns/"+campaign.id,
        id:batch ? batch+"-"+i : campaign.id === TREND_ID ? post.id : campaign.id+"-"+post.id,
        versions:post.versions?.map((v,n)=>n===1?{...v,copy}:v)}]
    })
  if (drafts.length) commit(orgSlug, current => current.some(p => p.topicId === topicId) ? current : [...drafts, ...current])
  return drafts
}

export function loadContentItems(
  orgSlug: string,
  defaultProjectId?: string,
  defaultProjectName?: string,
): ContentItem[] {
  const cached = storeByOrg.get(orgSlug)
  if (cached) return cached

  const storage = getLocalStorage()
  if (storage) {
    try {
      const raw = storage.getItem(storageKey(orgSlug))
      if (raw) {
        const parsed: unknown = JSON.parse(raw)
        if (isContentItemList(parsed)) {
          if (orgSlug === "workoptional-ai" && parsed.length && !parsed.some(p => p.id.startsWith("deliv-"))) {
            const seed = createSeedContentItems(orgSlug, defaultProjectId, defaultProjectName)
            for (const post of parsed) {
              const initial = seed.find(s => s.id === post.id)
              if (initial) Object.assign(post, { campaignName: initial.campaignName, campaignId: initial.campaignId, groupKind: initial.groupKind, groupTitle: initial.groupTitle })
            }
            parsed.push(...seed.filter(p => !parsed.some(existing=>existing.id===p.id)))
          }
          if (orgSlug === "workoptional-ai" && parsed.length && !parsed.some(p=>p.id.startsWith("ready-camp-"))) {
            const added = createSeedContentItems(orgSlug, defaultProjectId, defaultProjectName)
            parsed.unshift(...added.filter(p=>/^(social|ready)-camp-/.test(p.id) && !parsed.some(old=>old.id===p.id)))
          }
          if (
            orgSlug === "workoptional-ai" &&
            parsed.length &&
            (!parsed.some((p) => p.id.startsWith("deliv-trd-")) ||
              !parsed.some((p) => p.id.startsWith("archive-book1-")))
          ) {
            const added = createSeedContentItems(orgSlug, defaultProjectId, defaultProjectName)
            parsed.push(
              ...added.filter(
                (p) =>
                  (p.campaignId === TREND_ID || p.campaignId === "camp-investing-archive") &&
                  !parsed.some((old) => old.id === p.id),
              ),
            )
          }
          if (orgSlug === "workoptional-ai" && parsed.some(p=>p.id.startsWith("deliv-")&&!p.workflowId)) {
            const originals = new Map(createSeedContentItems(orgSlug,defaultProjectId,defaultProjectName).map(p=>[p.id,p]))
            for (const item of parsed) {
              const original=originals.get(item.id)
              if (original?.workflowId && !item.workflowId) {
                item.workflowId=original.workflowId
                item.workflowName=original.workflowName
              }
            }
          }
          const visible = orgSlug === "workoptional-ai" && !getProjectCampaignsState(orgSlug, "workoptional-book-2").campaigns.some(c=>c.id===TREND_ID)
            ? parsed.filter(p => p.campaignId !== TREND_ID) : parsed
          storeByOrg.set(orgSlug, visible)
          return visible
        }
      }
    } catch {
      // Fall through to deterministic seed.
    }
  }

  const seeded = createSeedContentItems(orgSlug, defaultProjectId, defaultProjectName)
  storeByOrg.set(orgSlug, seeded)
  return seeded
}

export function subscribeContentItems(orgSlug: string, listener: () => void): () => void {
  let listeners = listenersByOrg.get(orgSlug)
  if (!listeners) {
    listeners = new Set()
    listenersByOrg.set(orgSlug, listeners)
  }
  listeners.add(listener)
  return () => {
    const current = listenersByOrg.get(orgSlug)
    if (!current) return
    current.delete(listener)
    if (current.size === 0) listenersByOrg.delete(orgSlug)
  }
}

export function useContentItems(
  orgSlug: string,
  defaultProjectId?: string,
  defaultProjectName?: string,
): ContentItem[] {
  const subscribe = React.useCallback(
    (listener: () => void) => subscribeContentItems(orgSlug, listener),
    [orgSlug],
  )
  const getSnapshot = React.useCallback(
    () => loadContentItems(orgSlug, defaultProjectId, defaultProjectName),
    [orgSlug, defaultProjectId, defaultProjectName],
  )
  const getServerSnapshot = React.useCallback(
    () => getServerContentItems(orgSlug, defaultProjectId, defaultProjectName),
    [orgSlug, defaultProjectId, defaultProjectName],
  )
  return React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}

function matchesPermissionBoundary(item: ContentItem, scope: ContentScopeContext): boolean {
  if (scope.canSeeAllProjects) return true
  if (item.projectId === null) return false
  return scope.allowedProjectIds.includes(item.projectId)
}

function matchesActiveViewScope(item: ContentItem, scope: ContentScopeContext): boolean {
  const showAll = scope.canSeeAllProjects && Boolean(scope.showAllCompany)
  if (!scope.activeProjectId || showAll) return true
  if (scope.canSeeAllProjects) {
    return item.projectId === scope.activeProjectId || item.projectId === null
  }
  return item.projectId === scope.activeProjectId
}

function matchesTab(item: ContentItem, tab: ContentFilterOptions["tab"]): boolean {
  if (!tab || tab === "all") return true
  if (tab === "drafts") {
    return item.approvalStatus === "draft" && item.releaseStatus !== "published"
  }
  if (tab === "approval") {
    return item.approvalStatus === "waiting_go" || item.approvalStatus === "changes_requested"
  }
  if (tab === "scheduled") return item.releaseStatus === "scheduled"
  return item.releaseStatus === "published"
}

export function filterContentItems(
  items: readonly ContentItem[],
  scope: ContentScopeContext,
  options: ContentFilterOptions = {},
): ContentItem[] {
  const tab = options.tab ?? "all"
  const platform = options.platform ?? "all"
  const origin = options.origin ?? "all"
  const query = (options.search ?? "").trim().toLowerCase()
  const sort = options.sort ?? "updated"

  const filtered = items.filter((item) => {
    if (!matchesPermissionBoundary(item, scope)) return false
    if (!matchesActiveViewScope(item, scope)) return false
    if (!matchesTab(item, tab)) return false
    if (platform !== "all" && item.platform !== platform) return false
    if (origin !== "all" && item.originType !== origin) return false
    if (options.campaign && options.campaign !== "all" && options.campaign !== (item.campaignId ?? "standalone")) return false
    if (options.contentType && options.contentType !== "all" && typeOfPost(item) !== options.contentType) return false
    if (options.source && options.source !== "all" && groupFor(item).groupKind !== options.source) return false
    if (query) {
      const haystack = [
        groupFor(item).groupTitle,
        item.title,
        item.copy,
        item.projectName,
        item.campaignName ?? "",
        item.author,
        item.originLabel,
        item.platform,
        item.format,
      ]
        .join(" ")
        .toLowerCase()
      if (!haystack.includes(query)) return false
    }
    return true
  })

  if (sort === "scheduled") {
    return [...filtered].sort((a, b) => {
      const dateA = a.scheduledDate ?? "9999-12-31"
      const dateB = b.scheduledDate ?? "9999-12-31"
      if (dateA !== dateB) return dateA.localeCompare(dateB)
      const timeA = a.scheduledTime ?? "99:99"
      const timeB = b.scheduledTime ?? "99:99"
      if (timeA !== timeB) return timeA.localeCompare(timeB)
      return b.updatedAt.localeCompare(a.updatedAt)
    })
  }

  return [...filtered].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export function countContentItemsByTab(items: readonly ContentItem[]): {
  all: number
  drafts: number
  approval: number
  scheduled: number
  published: number
} {
  let drafts = 0
  let approval = 0
  let scheduled = 0
  let published = 0
  for (const item of items) {
    if (matchesTab(item, "drafts")) drafts += 1
    if (matchesTab(item, "approval")) approval += 1
    if (matchesTab(item, "scheduled")) scheduled += 1
    if (matchesTab(item, "published")) published += 1
  }
  return { all: items.length, drafts, approval, scheduled, published }
}

export type CreateManualPostsInput = {
  platforms: ContentPlatform[]
  projectId: string | null
  projectName: string
  campaignName?: string | null
  title: string
  copy: string
  mediaUrl?: string | null
  scheduledDate?: string | null
  scheduledTime?: string | null
  mode: "draft" | "approval" | "schedule" | "publish"
  originType?: ContentOriginType
  originLabel?: string
  originHref?: string | null
  author?: string
}

export function createManualPosts(
  orgSlug: string,
  input: CreateManualPostsInput,
): ContentItem[] {
  const now = nowIso()
  const campaignName = input.campaignName?.trim() ? input.campaignName.trim() : null
  const originType = input.originType ?? "manual"
  const originLabel = input.originLabel ?? "Manual Composer"
  const author = input.author ?? "Sonny"
  const baseSlug = slugify(input.title) || "manual-post"

  const created = input.platforms.map((platform, index): ContentItem => {
    const id = nextId(`cnt-manual-${platform}`)
    const slug = `${baseSlug}-${platform}${index > 0 ? `-${index + 1}` : ""}`

    let approvalStatus: ContentApprovalStatus = "draft"
    let releaseStatus: ContentReleaseStatus = "unscheduled"
    let scheduledDate: string | null = null
    let scheduledTime: string | null = null
    let liveUrl: string | null = null
    let metrics = null as ContentItem["metrics"]

    if (input.mode === "approval") {
      approvalStatus = "waiting_go"
    } else if (input.mode === "schedule") {
      approvalStatus = "approved"
      releaseStatus = "scheduled"
      scheduledDate = input.scheduledDate ?? "2026-12-22"
      scheduledTime = input.scheduledTime ?? "09:30"
    } else if (input.mode === "publish") {
      approvalStatus = "approved"
      releaseStatus = "published"
      scheduledDate = input.scheduledDate ?? todayDate()
      scheduledTime = input.scheduledTime ?? "09:00"
      liveUrl = platformLiveUrl(platform, slug)
      metrics = publishedMetrics(1200, 64, 8, 32)
    }

    return {
      id,
      orgSlug,
      projectId: input.projectId,
      projectName: input.projectName,
      campaignId: campaignIdFor(campaignName),
      campaignName,
      platform,
      format: platformDefaultFormat(platform),
      title: input.title,
      copy: input.copy,
      mediaUrl: input.mediaUrl ?? null,
      originType,
      originLabel,
      originHref: input.originHref ?? null,
      author,
      approvalStatus,
      releaseStatus,
      scheduledDate,
      scheduledTime,
      liveUrl,
      metrics,
      reviewerNote: null,
      createdAt: now,
      updatedAt: now,
    }
  })

  commit(orgSlug, (current) => [...created, ...current])
  return created
}

export type ContentItemPatch = Partial<Omit<ContentItem, "id" | "orgSlug" | "createdAt">>

function updateItemById(
  orgSlug: string,
  id: string,
  updater: (item: ContentItem) => ContentItem,
): ContentItem | null {
  let updated: ContentItem | null = null
  commit(orgSlug, (current) =>
    current.map((item) => {
      if (item.id !== id) return item
      updated = updater(item)
      return updated
    }),
  )
  return updated
}

export function updateContentItem(
  orgSlug: string,
  id: string,
  patch: ContentItemPatch,
): ContentItem | null {
  return updateItemById(orgSlug, id, (item) => ({
    ...item,
    ...patch,
    ...(patch.mediaUrls ? {mediaUrl:patch.mediaUrls[0] ?? null} :
      patch.mediaUrl !== undefined ? {mediaUrls:patch.mediaUrl ? [patch.mediaUrl] : []} : {}),
    id: item.id,
    orgSlug: item.orgSlug,
    createdAt: item.createdAt,
    updatedAt: patch.updatedAt ?? nowIso(),
  }))
}

export function approveContentItem(orgSlug: string, id: string): ContentItem | null {
  return updateItemById(orgSlug, id, (item) => ({
    ...item,
    approvalStatus: "approved",
    reviewerNote: null,
    updatedAt: nowIso(),
  }))
}

export function requestChangesContentItem(
  orgSlug: string,
  id: string,
  note?: string,
): ContentItem | null {
  return updateItemById(orgSlug, id, (item) => {
    const shouldUnschedule = item.releaseStatus === "scheduled"
    return {
      ...item,
      approvalStatus: "changes_requested",
      reviewerNote: note ?? "Changes requested before GO.",
      releaseStatus: shouldUnschedule ? "unscheduled" : item.releaseStatus,
      scheduledDate: shouldUnschedule ? null : item.scheduledDate,
      scheduledTime: shouldUnschedule ? null : item.scheduledTime,
      updatedAt: nowIso(),
    }
  })
}

export function submitContentForGo(orgSlug: string, id: string): ContentItem | null {
  return updateItemById(orgSlug, id, (item) => ({
    ...item,
    approvalStatus: "waiting_go",
    reviewerNote: null,
    updatedAt: nowIso(),
  }))
}

export function scheduleContentItem(
  orgSlug: string,
  id: string,
  date: string,
  time: string,
): ContentItem | null {
  const wasApproved=loadContentItems(orgSlug).find(post=>post.id===id)?.approvalStatus==="approved"
  const scheduled = updateItemById(orgSlug, id, (item) => ({
    ...item,
    approvalStatus: "approved",
    releaseStatus: "scheduled",
    scheduledDate: date,
    scheduledTime: time,
    updatedAt: nowIso(),
  }))
  if (!wasApproved && scheduled && orgSlug==="workoptional-ai" && typeof window!=="undefined" && typeof CustomEvent!=="undefined") {
    window.dispatchEvent(new CustomEvent("wo:scheduled",{detail:scheduled}))
  }
  return scheduled
}

export function unscheduleContentItem(orgSlug: string, id: string): ContentItem | null {
  return updateItemById(orgSlug, id, (item) => ({
    ...item,
    releaseStatus: "unscheduled",
    scheduledDate: null,
    scheduledTime: null,
    updatedAt: nowIso(),
  }))
}

export function publishContentItemNow(orgSlug: string, id: string): ContentItem | null {
  return updateItemById(orgSlug, id, (item) => {
    const slug = slugify(item.title) || item.id
    return {
      ...item,
      approvalStatus: "approved",
      releaseStatus: "published",
      scheduledDate: item.scheduledDate ?? todayDate(),
      scheduledTime: item.scheduledTime ?? "09:00",
      liveUrl: item.liveUrl ?? platformLiveUrl(item.platform, slug),
      metrics: item.metrics ?? publishedMetrics(1200, 64, 8, 32),
      updatedAt: nowIso(),
    }
  })
}

export function duplicateContentItem(orgSlug: string, id: string): ContentItem | null {
  const current = loadContentItems(orgSlug)
  const source = current.find((item) => item.id === id)
  if (!source) return null
  const now = nowIso()
  const copy: ContentItem = {
    ...source,
    id: nextId("cnt-copy"),
    title: `${source.title} (Copy)`,
    approvalStatus: "draft",
    releaseStatus: "unscheduled",
    scheduledDate: null,
    scheduledTime: null,
    liveUrl: null,
    metrics: null,
    reviewerNote: null,
    createdAt: now,
    updatedAt: now,
  }
  commit(orgSlug, (items) => [copy, ...items])
  return copy
}

export function upsertExternalContentOutput(orgSlug: string, item: ContentItem): ContentItem {
  const normalized: ContentItem = { ...item, orgSlug }
  commit(orgSlug, (current) => {
    const exists = current.some((entry) => entry.id === normalized.id)
    if (exists) {
      return current.map((entry) => (entry.id === normalized.id ? normalized : entry))
    }
    return [normalized, ...current]
  })
  return normalized
}

export function clearContentItemsForEmptyTest(orgSlug: string): ContentItem[] {
  commit(orgSlug, () => [])
  return []
}

export function restoreSeedContentItems(
  orgSlug: string,
  defaultProjectId?: string,
  defaultProjectName?: string,
): ContentItem[] {
  const seeded = createSeedContentItems(orgSlug, defaultProjectId, defaultProjectName)
  storeByOrg.set(orgSlug, seeded)
  persist(orgSlug, seeded)
  const key = serverSnapshotKey(orgSlug, defaultProjectId, defaultProjectName)
  serverSnapshots.set(key, seeded)
  refreshServerSnapshots(orgSlug, seeded)
  notify(orgSlug)
  return seeded
}

export function withPostVersion(item: ContentItem, version: PostVersion): ContentItem {
  const mediaUrls = version.mediaUrls ?? postMedia(item)
  return {
    ...item, reviewerNote:version.feedback??null, copy: version.copy, platform: version.platform, mediaUrls, mediaUrl:mediaUrls[0] ?? null,
    contentType: typeOfPost({ ...item, platform: version.platform }),
    versions: [...historyFor(item), {...version,mediaUrls}],
    approvalStatus: item.approvalStatus === "draft" ? "draft" : "waiting_go", releaseStatus: "unscheduled",
    scheduledDate: null, scheduledTime: null, updatedAt: nowIso(),
  }
}

export function savePostVersion(item: ContentItem, version: PostVersion) {
  return updateItemById(item.orgSlug, item.id, current => withPostVersion(current, version))
}

export function restorePostVersion(item: ContentItem, number: number) {
  const version = historyFor(item)[number - 1]
  if (!version) return null
  return savePostVersion(item, { copy: version.copy, platform: version.platform, mediaUrls:version.mediaUrls, label: "Restored v" + number })
}
