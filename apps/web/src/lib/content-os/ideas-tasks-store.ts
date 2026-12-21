import * as React from "react"
import type {
  ApprovalKanbanCard,
  ApprovalKanbanColumn,
  ContentItem,
  ContentScopeContext,
  IdeaGroup,
  IdeaNote,
  OperationalTask,
} from "./types"
import {
  BOOK2_PROJECT_ID,
  createSeedIdeas,
  createSeedTasks,
  platformLiveUrl,
  publishedMetrics,
  slugify,
} from "./seed"
import { filterContentItems, loadContentItems, updateContentItem } from "./content-store"

const IDEA_STORAGE_PREFIX = "rr.contentOs.ideas.v1."
const TASK_STORAGE_PREFIX = "rr.contentOs.tasks.v1."
const SERVER_SNAPSHOT_PREFIX = "server|"

const ideasByOrg = new Map<string, IdeaNote[]>()
const tasksByOrg = new Map<string, OperationalTask[]>()
const ideaListenersByOrg = new Map<string, Set<() => void>>()
const taskListenersByOrg = new Map<string, Set<() => void>>()
const ideaServerSnapshots = new Map<string, IdeaNote[]>()
const taskServerSnapshots = new Map<string, OperationalTask[]>()

let idSequence = 0

function nextId(prefix: string): string {
  idSequence += 1
  return `${prefix}-${Date.now().toString(36)}-${idSequence}`
}

function nowIso(): string {
  return new Date().toISOString()
}

function todayDate(): string {
  return new Date().toISOString().slice(0, 10)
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

function readStoredArray<T>(
  storageKey: string,
  validator: (value: unknown) => value is T[],
): T[] | null {
  const storage = getLocalStorage()
  if (!storage) return null
  try {
    const raw = storage.getItem(storageKey)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    return validator(parsed) ? parsed : null
  } catch {
    return null
  }
}

function isIdeaList(value: unknown): value is IdeaNote[] {
  return (
    Array.isArray(value) &&
    value.every(
      (entry) =>
        entry !== null &&
        typeof entry === "object" &&
        typeof (entry as IdeaNote).id === "string" &&
        typeof (entry as IdeaNote).title === "string",
    )
  )
}

function isTaskList(value: unknown): value is OperationalTask[] {
  return (
    Array.isArray(value) &&
    value.every(
      (entry) =>
        entry !== null &&
        typeof entry === "object" &&
        typeof (entry as OperationalTask).id === "string" &&
        typeof (entry as OperationalTask).title === "string",
    )
  )
}

function persist(storageKey: string, items: unknown[]): void {
  const storage = getLocalStorage()
  if (!storage) return
  try {
    storage.setItem(storageKey, JSON.stringify(items))
  } catch {
    // Ignore storage failures; in-memory state stays authoritative.
  }
}

function notify(listenersByOrg: Map<string, Set<() => void>>, orgSlug: string): void {
  const listeners = listenersByOrg.get(orgSlug)
  if (!listeners) return
  for (const listener of Array.from(listeners)) listener()
}

function subscribeTo(
  listenersByOrg: Map<string, Set<() => void>>,
  orgSlug: string,
  listener: () => void,
): () => void {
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

function refreshServerSnapshots<T>(
  snapshots: Map<string, T[]>,
  prefixBase: string,
  orgSlug: string,
  items: T[],
): void {
  const prefix = `${prefixBase}${SERVER_SNAPSHOT_PREFIX}${orgSlug}|`
  for (const key of Array.from(snapshots.keys())) {
    if (key.startsWith(prefix)) snapshots.set(key, items)
  }
}

export function getServerIdeas(orgSlug: string, defaultProjectId?: string): IdeaNote[] {
  const key = `ideas|${SERVER_SNAPSHOT_PREFIX}${orgSlug}|${defaultProjectId ?? ""}`
  const cached = ideaServerSnapshots.get(key)
  if (cached) return cached
  const seeded = createSeedIdeas(orgSlug, defaultProjectId)
  ideaServerSnapshots.set(key, seeded)
  return seeded
}

export function loadIdeas(orgSlug: string, defaultProjectId?: string): IdeaNote[] {
  const cached = ideasByOrg.get(orgSlug)
  if (cached) return cached
  const stored = readStoredArray(`${IDEA_STORAGE_PREFIX}${orgSlug}`, isIdeaList)
  if (stored) {
    ideasByOrg.set(orgSlug, stored)
    return stored
  }
  const seeded = createSeedIdeas(orgSlug, defaultProjectId)
  ideasByOrg.set(orgSlug, seeded)
  return seeded
}

export function subscribeIdeas(orgSlug: string, listener: () => void): () => void {
  return subscribeTo(ideaListenersByOrg, orgSlug, listener)
}

export function useIdeas(orgSlug: string, defaultProjectId?: string): IdeaNote[] {
  const subscribe = React.useCallback(
    (listener: () => void) => subscribeIdeas(orgSlug, listener),
    [orgSlug],
  )
  const getSnapshot = React.useCallback(
    () => loadIdeas(orgSlug, defaultProjectId),
    [orgSlug, defaultProjectId],
  )
  const getServerSnapshot = React.useCallback(
    () => getServerIdeas(orgSlug, defaultProjectId),
    [orgSlug, defaultProjectId],
  )
  return React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}

function commitIdeas(
  orgSlug: string,
  updater: (current: IdeaNote[]) => IdeaNote[],
): IdeaNote[] {
  const current = loadIdeas(orgSlug)
  const next = updater(current)
  ideasByOrg.set(orgSlug, next)
  persist(`${IDEA_STORAGE_PREFIX}${orgSlug}`, next)
  refreshServerSnapshots(ideaServerSnapshots, "ideas|", orgSlug, next)
  notify(ideaListenersByOrg, orgSlug)
  return next
}

export function getServerOperationalTasks(
  orgSlug: string,
  defaultProjectId?: string,
): OperationalTask[] {
  const key = `tasks|${SERVER_SNAPSHOT_PREFIX}${orgSlug}|${defaultProjectId ?? ""}`
  const cached = taskServerSnapshots.get(key)
  if (cached) return cached
  const seeded = createSeedTasks(orgSlug, defaultProjectId)
  taskServerSnapshots.set(key, seeded)
  return seeded
}

export function loadOperationalTasks(
  orgSlug: string,
  defaultProjectId?: string,
): OperationalTask[] {
  const cached = tasksByOrg.get(orgSlug)
  if (cached) return cached
  const stored = readStoredArray(`${TASK_STORAGE_PREFIX}${orgSlug}`, isTaskList)
  if (stored) {
    tasksByOrg.set(orgSlug, stored)
    return stored
  }
  const seeded = createSeedTasks(orgSlug, defaultProjectId)
  tasksByOrg.set(orgSlug, seeded)
  return seeded
}

export function subscribeOperationalTasks(
  orgSlug: string,
  listener: () => void,
): () => void {
  return subscribeTo(taskListenersByOrg, orgSlug, listener)
}

export function useOperationalTasks(
  orgSlug: string,
  defaultProjectId?: string,
): OperationalTask[] {
  const subscribe = React.useCallback(
    (listener: () => void) => subscribeOperationalTasks(orgSlug, listener),
    [orgSlug],
  )
  const getSnapshot = React.useCallback(
    () => loadOperationalTasks(orgSlug, defaultProjectId),
    [orgSlug, defaultProjectId],
  )
  const getServerSnapshot = React.useCallback(
    () => getServerOperationalTasks(orgSlug, defaultProjectId),
    [orgSlug, defaultProjectId],
  )
  return React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}

function commitTasks(
  orgSlug: string,
  updater: (current: OperationalTask[]) => OperationalTask[],
): OperationalTask[] {
  const current = loadOperationalTasks(orgSlug)
  const next = updater(current)
  tasksByOrg.set(orgSlug, next)
  persist(`${TASK_STORAGE_PREFIX}${orgSlug}`, next)
  refreshServerSnapshots(taskServerSnapshots, "tasks|", orgSlug, next)
  notify(taskListenersByOrg, orgSlug)
  return next
}

function matchesScope(projectId: string | null, scope: ContentScopeContext): boolean {
  if (!scope.canSeeAllProjects) {
    if (projectId === null) return false
    if (!scope.allowedProjectIds.includes(projectId)) return false
  }
  const showAll = scope.canSeeAllProjects && Boolean(scope.showAllCompany)
  if (!scope.activeProjectId || showAll) return true
  if (scope.canSeeAllProjects) {
    return projectId === scope.activeProjectId || projectId === null
  }
  return projectId === scope.activeProjectId
}

export function filterIdeasByScope(
  ideas: readonly IdeaNote[],
  scope: ContentScopeContext,
  tag?: string,
): IdeaNote[] {
  const normalizedTag = tag && tag !== "all" ? tag.trim().toLowerCase() : null
  return ideas.filter((idea) => {
    if (!matchesScope(idea.projectId, scope)) return false
    if (normalizedTag && idea.tag.trim().toLowerCase() !== normalizedTag) return false
    return true
  })
}

export function filterTasksByScope(
  tasks: readonly OperationalTask[],
  scope: ContentScopeContext,
): OperationalTask[] {
  return tasks.filter((task) => matchesScope(task.projectId, scope))
}

export type IdeaUpsertInput = {
  id?: string
  orgSlug?: string
  projectId: string | null
  group: IdeaGroup
  tag: string
  title: string
  note: string
  mediaUrl?: string | null
  source?: string
  updatedAt?: string
}

export function saveIdea(orgSlug: string, input: IdeaUpsertInput): IdeaNote {
  const current = loadIdeas(orgSlug)
  const existing = input.id ? current.find((idea) => idea.id === input.id) : undefined
  const timestamp = input.updatedAt ?? nowIso()
  const idea: IdeaNote = {
    id: existing?.id ?? input.id ?? nextId("idea"),
    orgSlug,
    projectId: input.projectId,
    group: input.group,
    tag: input.tag,
    title: input.title,
    note: input.note,
    mediaUrl: input.mediaUrl !== undefined ? input.mediaUrl : (existing?.mediaUrl ?? null),
    source: input.source ?? existing?.source ?? "Manual Note",
    updatedAt: timestamp,
  }
  if (existing) {
    commitIdeas(orgSlug, (items) =>
      items.map((entry) => (entry.id === idea.id ? idea : entry)),
    )
  } else {
    commitIdeas(orgSlug, (items) => [idea, ...items])
  }
  return idea
}

export function moveIdeaGroup(
  orgSlug: string,
  id: string,
  group: IdeaGroup,
): IdeaNote | null {
  let updated: IdeaNote | null = null
  commitIdeas(orgSlug, (items) =>
    items.map((idea) => {
      if (idea.id !== id) return idea
      updated = { ...idea, group, updatedAt: nowIso() }
      return updated
    }),
  )
  return updated
}

export function deleteIdea(orgSlug: string, id: string): boolean {
  const current = loadIdeas(orgSlug)
  if (!current.some((idea) => idea.id === id)) return false
  commitIdeas(orgSlug, (items) => items.filter((idea) => idea.id !== id))
  return true
}

const SCOUT_IDEA_POOL: ReadonlyArray<{
  tag: string
  title: string
  note: string
  mediaUrl: string
}> = [
  {
    tag: "Trend",
    title: "Calm AI interfaces beat feature walls",
    note: "Readers keep rewarding one clear next step. Build a three-slide calm teardown of a busy launch page.",
    mediaUrl: "/demo/workoptional/wo-campaign-06-commandment-four.jpg",
  },
  {
    tag: "Video",
    title: "The 45-minute team reading session",
    note: "Show how a small team runs one chapter, one rule, and one experiment before Friday.",
    mediaUrl: "/demo/workoptional/wo-campaign-05-the-reading-ritual.jpg",
  },
  {
    tag: "LinkedIn",
    title: "Why workflow order matters before model choice",
    note: "Open with a concrete intake story, name the human step, then point to Commandment #1.",
    mediaUrl: "/demo/workoptional/wo-campaign-11-automate-work-amplify-life.jpg",
  },
  {
    tag: "Newsletter",
    title: "Operator note: what we removed this week",
    note: "A short founder note on deleting one dashboard panel and keeping the one action readers use.",
    mediaUrl: "/demo/workoptional/wo-campaign-01-inside-woagentos.jpg",
  },
]

export function generateScoutIdea(
  orgSlug: string,
  projectId?: string | null,
  defaultProjectId?: string,
): IdeaNote {
  const current = loadIdeas(orgSlug, defaultProjectId)
  const template = SCOUT_IDEA_POOL[current.length % SCOUT_IDEA_POOL.length]!
  const resolvedProjectId =
    projectId !== undefined ? projectId : (defaultProjectId ?? BOOK2_PROJECT_ID)
  const idea: IdeaNote = {
    id: nextId("idea-scout"),
    orgSlug,
    projectId: resolvedProjectId,
    group: "unassigned",
    tag: template.tag,
    title: template.title,
    note: template.note,
    mediaUrl: template.mediaUrl,
    source: "Scout · Trend Radar",
    updatedAt: nowIso(),
  }
  commitIdeas(orgSlug, (items) => [idea, ...items])
  return idea
}

export type OperationalTaskInput = {
  id?: string
  projectId: string | null
  title: string
  subtitle?: string
  assignee?: string
  priority?: "high" | "normal"
  status?: ApprovalKanbanColumn
  dueLabel?: string
}

export function addOperationalTask(
  orgSlug: string,
  input: OperationalTaskInput,
): OperationalTask {
  const task: OperationalTask = {
    id: input.id ?? nextId("task"),
    orgSlug,
    projectId: input.projectId,
    title: input.title,
    subtitle: input.subtitle ?? "Operational follow-up",
    assignee: input.assignee ?? "Sonny",
    priority: input.priority ?? "normal",
    status: input.status ?? "waiting_go",
    dueLabel: input.dueLabel ?? "This week",
  }
  commitTasks(orgSlug, (items) => [task, ...items])
  return task
}

export function moveOperationalTaskStatus(
  orgSlug: string,
  id: string,
  targetCol: ApprovalKanbanColumn,
): OperationalTask | null {
  let updated: OperationalTask | null = null
  commitTasks(orgSlug, (items) =>
    items.map((task) => {
      if (task.id !== id) return task
      updated = { ...task, status: targetCol }
      return updated
    }),
  )
  return updated
}

export type OperationalTaskPatch = Partial<
  Pick<
    OperationalTask,
    "projectId" | "title" | "subtitle" | "assignee" | "priority" | "status" | "dueLabel"
  >
>

export function updateOperationalTask(
  orgSlug: string,
  id: string,
  patch: OperationalTaskPatch,
): OperationalTask | null {
  let updated: OperationalTask | null = null
  commitTasks(orgSlug, (items) =>
    items.map((task) => {
      if (task.id !== id) return task
      updated = { ...task, ...patch }
      return updated
    }),
  )
  return updated
}

export function deleteOperationalTask(orgSlug: string, id: string): boolean {
  const current = loadOperationalTasks(orgSlug)
  if (!current.some((task) => task.id === id)) return false
  commitTasks(orgSlug, (items) => items.filter((task) => task.id !== id))
  return true
}

export function mapContentToKanbanColumn(item: ContentItem): ApprovalKanbanColumn {
  if (item.releaseStatus === "published") return "done"
  if (item.approvalStatus === "waiting_go") return "waiting_go"
  if (item.approvalStatus === "approved") return "approved"
  return "in_progress"
}

const PLATFORM_LABELS: Record<ContentItem["platform"], string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  linkedin: "LinkedIn",
  x: "X",
  youtube: "YouTube",
  email: "Email",
  website: "Website",
}

const COLUMN_ORDER: Record<ApprovalKanbanColumn, number> = {
  waiting_go: 0,
  in_progress: 1,
  approved: 2,
  done: 3,
}

export function buildApprovalKanbanCards(
  items: readonly ContentItem[],
  tasks: readonly OperationalTask[],
  scope: ContentScopeContext,
  kindFilter: "all" | "go" | "task",
): ApprovalKanbanCard[] {
  const projectNames = new Map<string, string>()
  for (const item of items) {
    if (item.projectId) projectNames.set(item.projectId, item.projectName)
  }

  const cards: ApprovalKanbanCard[] = []

  if (kindFilter !== "task") {
    const visibleItems = filterContentItems(items, scope)
    for (const item of visibleItems) {
      cards.push({
        id: item.id,
        entityType: "content",
        column: mapContentToKanbanColumn(item),
        content: item,
        title: item.title,
        subtitle: `${PLATFORM_LABELS[item.platform]} · ${item.format}${item.campaignName ? ` · ${item.campaignName}` : ""}`,
        projectId: item.projectId,
        projectName: item.projectName,
      })
    }
  }

  if (kindFilter !== "go") {
    const visibleTasks = filterTasksByScope(tasks, scope)
    for (const task of visibleTasks) {
      const projectName =
        task.projectId === null
          ? "Company"
          : (projectNames.get(task.projectId) ?? task.projectId)
      cards.push({
        id: task.id,
        entityType: "task",
        column: task.status,
        task,
        title: task.title,
        subtitle: task.subtitle,
        projectId: task.projectId,
        projectName,
      })
    }
  }

  return cards.sort((a, b) => {
    const columnDiff = COLUMN_ORDER[a.column] - COLUMN_ORDER[b.column]
    if (columnDiff !== 0) return columnDiff
    return a.title.localeCompare(b.title)
  })
}

export function moveApprovalKanbanCard(
  orgSlug: string,
  cardId: string,
  entityType: "content" | "task",
  targetCol: ApprovalKanbanColumn,
): ContentItem | OperationalTask | null {
  if (entityType === "task") {
    return moveOperationalTaskStatus(orgSlug, cardId, targetCol)
  }

  const current = loadContentItems(orgSlug)
  const item = current.find((entry) => entry.id === cardId)
  if (!item) return null

  if (targetCol === "waiting_go") {
    return updateContentItem(orgSlug, cardId, {
      approvalStatus: "waiting_go",
      releaseStatus: "unscheduled",
      scheduledDate: null,
      scheduledTime: null,
      liveUrl: null,
      metrics: null,
      reviewerNote: null,
    })
  }

  if (targetCol === "in_progress") {
    return updateContentItem(orgSlug, cardId, {
      approvalStatus: "draft",
      releaseStatus: "unscheduled",
      scheduledDate: null,
      scheduledTime: null,
      liveUrl: null,
      metrics: null,
    })
  }

  if (targetCol === "approved") {
    const wasPublished = item.releaseStatus === "published"
    return updateContentItem(orgSlug, cardId, {
      approvalStatus: "approved",
      releaseStatus: wasPublished
        ? item.scheduledDate
          ? "scheduled"
          : "unscheduled"
        : item.releaseStatus === "failed"
          ? "unscheduled"
          : item.releaseStatus,
      liveUrl: wasPublished ? null : item.liveUrl,
      metrics: wasPublished ? null : item.metrics,
    })
  }

  const slug = slugify(item.title) || item.id
  return updateContentItem(orgSlug, cardId, {
    approvalStatus: "approved",
    releaseStatus: "published",
    scheduledDate: item.scheduledDate ?? todayDate(),
    scheduledTime: item.scheduledTime ?? "09:00",
    liveUrl: item.liveUrl ?? platformLiveUrl(item.platform, slug),
    metrics: item.metrics ?? publishedMetrics(1200, 64, 8, 32),
  })
}
