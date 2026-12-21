import { TREND_ID, TREND_THREAD } from "../content-os/editorial"
import { rehearsalCampaign } from "./rehearsal"
import * as React from "react"
import type {
  CreateProjectCampaignInput,
  ProjectCampaign,
  ProjectCampaignStatus,
  ProjectCampaignsState,
} from "./types"

export const PROJECT_CAMPAIGNS_STORAGE_PREFIX = "rr.projectCampaigns.v1."

const EMPTY_CAMPAIGNS_STATE: ProjectCampaignsState = { campaigns: [] }

const memoryStorage = new Map<string, string>()
const cache = new Map<string, ProjectCampaignsState>()
const listeners = new Map<string, Set<() => void>>()
const knownKeys = new Set<string>()

function storageKey(orgSlug: string, projectId: string): string {
  return `${PROJECT_CAMPAIGNS_STORAGE_PREFIX}${orgSlug}.${projectId}`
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
    value
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "campaign"
  )
}

function uniqueId(prefix: string, taken: Iterable<string>): string {
  const set = taken instanceof Set ? taken : new Set(taken)
  if (!set.has(prefix)) return prefix
  let counter = 2
  while (set.has(`${prefix}-${counter}`)) counter += 1
  return `${prefix}-${counter}`
}

function cloneState(state: ProjectCampaignsState): ProjectCampaignsState {
  return clone(state)
}

function normalizeStoredState(raw: unknown): ProjectCampaignsState | null {
  if (!raw || typeof raw !== "object") return null
  const rec = raw as Record<string, unknown>
  if (!Array.isArray(rec.campaigns)) return null
  return cloneState({ campaigns: rec.campaigns as ProjectCampaign[] })
}

export function createDefaultProjectCampaignsState(projectId = "book2-launch"): ProjectCampaignsState {
  return {
    campaigns: [
      {
        id: "camp-preorder-launch",
        projectId,
        name: "Book 2 Pre-Order Launch · Jan–Feb 2027",
        goal: "Launch pre-orders for The Ten Commandments for the AI Age across website, Facebook, LinkedIn, and email.",
        timeframe: "Jan–Feb 2027",
        status: "active",
        health: "on_track",
        deliverablesReady: 14,
        deliverablesTotal: 20,
        waitingGoCount: 2,
        attachedWorkflowIds: [
          "wf-high-retention-video",
          "wf-book2-weekly-campaign",
          "wf-lead-convert-sales",
        ],
        channels: ["website", "facebook", "linkedin", "email"],
        ownerName: "Sonny",
        updatedAt: "2026-12-17T08:00:00.000Z",
      },
      {
        id: "camp-asia-keynote-bulk",
        projectId,
        name: "San Eng Asia Keynote & Bulk-Order Drive",
        goal: "Secure keynote conversations and bulk-order partners across Asia using approved Book 2 materials.",
        timeframe: "Feb–Apr 2027",
        status: "active",
        health: "needs_attention",
        deliverablesReady: 5,
        deliverablesTotal: 12,
        waitingGoCount: 1,
        attachedWorkflowIds: [
          "wf-market-strategy-leads",
          "wf-mail-watcher-triage",
          "wf-lead-convert-sales",
        ],
        channels: ["email", "linkedin", "facebook"],
        ownerName: "San Eng",
        updatedAt: "2026-12-17T08:30:00.000Z",
      },
      {
        id: "camp-website-fanpage-sprint",
        projectId,
        name: "WorkOptional Website & Fanpage Conversion Sprint",
        goal: "Turn website and Facebook Page readers into launch-list subscribers and Book 2 pre-orders.",
        timeframe: "Jan 2027",
        status: "active",
        health: "on_track",
        deliverablesReady: 6,
        deliverablesTotal: 8,
        waitingGoCount: 0,
        attachedWorkflowIds: [
          "wf-website-fanpage-analyst",
          "wf-fanpage-comment-guard",
          "wf-daily-ops-optimizer",
        ],
        channels: ["website", "facebook", "telegram"],
        ownerName: "Sonny",
        updatedAt: "2026-12-17T09:00:00.000Z",
      },
      {
        id: "camp-daily-ai-trend-posts",
        projectId,
        name: "Book 2 Daily AI Trend & 5-Post Content Engine",
        goal: "Scan daily AI trends and publish 5 brand-matched Book 2 posts per day across LinkedIn, Facebook, X/Threads, Reels, and Website.",
        timeframe: "Jan–Feb 2027 · Daily",
        status: "active",
        health: "on_track",
        deliverablesReady: 3,
        deliverablesTotal: 5,
        waitingGoCount: 2,
        attachedWorkflowIds: ["wf-daily-trend-20-posts", "wf-book2-weekly-campaign", "wf-daily-ops-optimizer"],
        channels: ["linkedin", "facebook", "website", "email"],
        ownerName: "Sonny",
        updatedAt: "2026-12-17T09:30:00.000Z",
      },
    ],
  }
}

export function getProjectCampaignsState(
  orgSlug: string,
  projectId: string,
): ProjectCampaignsState {
  const key = storageKey(orgSlug, projectId)
  knownKeys.add(key)
  const cached = cache.get(key)
  if (cached) return cached

  const raw = readStorage(key)
  let loaded: ProjectCampaignsState | null = null
  if (raw) {
    try {
      loaded = normalizeStoredState(JSON.parse(raw) as unknown)
    } catch {
      loaded = null
    }
  }
  const state = loaded ?? createDefaultProjectCampaignsState(projectId)
  if (orgSlug === "workoptional-ai") {
    // Backfill existing demo sessions without replacing any user-changed statuses.
    // A sample run can be reviewed independently of the chat strategy proposal.
    if (!state.campaigns.some(c => c.id === TREND_ID)) {
      state.campaigns.push(createDefaultProjectCampaignsState(projectId).campaigns.find(c => c.id === TREND_ID)!)
    }
    // Both seeded review requests belong to real attached workflows.
    for (const campaign of state.campaigns) {
      if ([TREND_ID,"camp-preorder-launch","camp-asia-keynote-bulk","camp-website-fanpage-sprint"].includes(campaign.id)) {
        campaign.attachedWorkflowIds = Array.from(new Set(["wf-daily-trend-20-posts","wf-book2-weekly-campaign",...campaign.attachedWorkflowIds]))
      }
    }
    const examples: ProjectCampaign[] = [
      {
        id: "camp-executive-tour", projectId,
        name: "Q2 2027 Executive Podcast & Speaking Tour",
        goal: "Book six leadership podcasts and three executive roundtables on keeping human judgment in AI-assisted work.",
        timeframe: "Apr–Jun 2027", status: "draft", health: "on_track",
        deliverablesReady: 0, deliverablesTotal: 9, waitingGoCount: 0,
        attachedWorkflowIds: [], channels: ["linkedin", "email"],
        ownerName: "San Eng", updatedAt: "2026-12-16T09:00:00.000Z",
      },
      {
        id: "camp-investing-archive", projectId,
        name: "Book 1 · Ten Commandments of Investing (Archive)",
        goal: "Share San Eng’s author interviews and reader study guides with the original WorkOptional book club.",
        timeframe: "Sep–Nov 2026", status: "archived", health: "on_track",
        deliverablesReady: 12, deliverablesTotal: 12, waitingGoCount: 0,
        attachedWorkflowIds: [], channels: ["website", "facebook", "email"],
        ownerName: "San Eng", updatedAt: "2026-11-30T09:00:00.000Z",
      },
    ]
    for (const example of examples) {
      if (!state.campaigns.some(c => c.id === example.id)) state.campaigns.push(example)
    }
  }
  const demo = rehearsalCampaign(orgSlug, projectId)
  if (demo && !state.campaigns.some(c => c.id === demo.campaign.id || c.sourceTurn === demo.campaign.sourceTurn)) {
    state.campaigns.unshift(demo.campaign)
  }
  cache.set(key, state)
  return state
}

/** Stable empty snapshot for SSR / hydration. */
export function getServerProjectCampaignsState(): ProjectCampaignsState {
  return EMPTY_CAMPAIGNS_STATE
}

export function subscribeProjectCampaigns(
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

function commitState(orgSlug: string, projectId: string, next: ProjectCampaignsState): void {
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
export function approveTrendStrategy(orgSlug: string, projectId: string, revised: boolean) {
  const state = getProjectCampaignsState(orgSlug, projectId)
  if (state.campaigns.some(c => c.sourceTurn === TREND_THREAD)) return
  const template = createDefaultProjectCampaignsState(projectId).campaigns.find(c => c.id === TREND_ID)!
  const campaign: ProjectCampaign = {
    ...template, sourceTurn: TREND_THREAD, updatedAt: new Date().toISOString(),
    goal: "100 confirmed opt-ins at workoptional.ai/book in 14 days. Review conversions on Day 3 before scaling." + (revised ? " Test a shorter invitation if fewer than 22 readers opt in." : ""),
    timeframe: "14 days · Daily 07:00", deliverablesReady: 0, waitingGoCount: 0,
  }
  commitState(orgSlug, projectId, {...state, campaigns: [campaign, ...state.campaigns.filter(c => c.id !== TREND_ID)]})
}

export function useProjectCampaignsStore(
  orgSlug: string,
  projectId: string,
): ProjectCampaignsState {
  return React.useSyncExternalStore(
    (listener) => subscribeProjectCampaigns(orgSlug, projectId, listener),
    () => getProjectCampaignsState(orgSlug, projectId),
    () => getServerProjectCampaignsState(),
  )
}

export function resetProjectCampaignsStore(orgSlug?: string, projectId?: string): void {
  const keys =
    orgSlug && projectId
      ? [storageKey(orgSlug, projectId)]
      : orgSlug
        ? [...knownKeys].filter((key) =>
            key.startsWith(`${PROJECT_CAMPAIGNS_STORAGE_PREFIX}${orgSlug}.`),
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

export function createProjectCampaign(
  orgSlug: string,
  projectId: string,
  input: CreateProjectCampaignInput,
): ProjectCampaign {
  const state = getProjectCampaignsState(orgSlug, projectId)
  if (input.sourceTurn) {
    const existing = state.campaigns.find(c => c.sourceTurn === input.sourceTurn)
    if (existing) return existing
  }
  const taken = new Set(state.campaigns.map((campaign) => campaign.id))
  const id = uniqueId(`camp-${slugify(input.name)}`, taken)
  const campaign: ProjectCampaign = {
    id,
    projectId,
    ...(input.sourceTurn ? { sourceTurn: input.sourceTurn } : {}),
    name: input.name.trim(),
    goal: input.goal.trim(),
    timeframe: input.timeframe.trim(),
    status: input.status ?? "draft",
    health: input.health ?? "on_track",
    deliverablesReady: Math.max(0, Math.floor(input.deliverablesReady ?? 0)),
    deliverablesTotal: Math.max(0, Math.floor(input.deliverablesTotal ?? 0)),
    waitingGoCount: Math.max(0, Math.floor(input.waitingGoCount ?? 0)),
    attachedWorkflowIds: [...(input.attachedWorkflowIds ?? [])],
    channels: [...(input.channels ?? [])],
    ownerName: input.ownerName?.trim() || "Sonny",
    updatedAt: toIso(),
  }
  commitState(orgSlug, projectId, { ...state, campaigns: [...state.campaigns, campaign] })
  return campaign
}

export function toggleCampaignWorkflow(
  orgSlug: string,
  projectId: string,
  campaignId: string,
  workflowId: string,
): ProjectCampaign | null {
  const state = getProjectCampaignsState(orgSlug, projectId)
  const campaign = state.campaigns.find((item) => item.id === campaignId)
  if (!campaign) return null
  const cleanWorkflowId = workflowId.trim()
  if (!cleanWorkflowId) return campaign
  const attached = campaign.attachedWorkflowIds.includes(cleanWorkflowId)
  const updated: ProjectCampaign = {
    ...campaign,
    attachedWorkflowIds: attached
      ? campaign.attachedWorkflowIds.filter((id) => id !== cleanWorkflowId)
      : [...campaign.attachedWorkflowIds, cleanWorkflowId],
    updatedAt: toIso(),
  }
  commitState(orgSlug, projectId, {
    ...state,
    campaigns: state.campaigns.map((item) => (item.id === campaignId ? updated : item)),
  })
  return updated
}

export function updateProjectCampaignStatus(
  orgSlug: string,
  projectId: string,
  campaignId: string,
  status: ProjectCampaignStatus,
): ProjectCampaign | null {
  const state = getProjectCampaignsState(orgSlug, projectId)
  const campaign = state.campaigns.find((item) => item.id === campaignId)
  if (!campaign) return null
  const updated: ProjectCampaign = { ...campaign, status, updatedAt: toIso() }
  commitState(orgSlug, projectId, {
    ...state,
    campaigns: state.campaigns.map((item) => (item.id === campaignId ? updated : item)),
  })
  return updated
}

export type ProjectCampaignSummaryPatch = Partial<
  Pick<
    ProjectCampaign,
    | "deliverablesReady"
    | "deliverablesTotal"
    | "waitingGoCount"
    | "health"
    | "status"
    | "channels"
    | "goal"
    | "timeframe"
    | "name"
    | "ownerName"
  >
>

/** Sync parent campaign summary counters/health from the campaign detail store. */
export function updateProjectCampaignSummary(
  orgSlug: string,
  projectId: string,
  campaignId: string,
  patch: ProjectCampaignSummaryPatch,
): ProjectCampaign | null {
  const state = getProjectCampaignsState(orgSlug, projectId)
  const campaign = state.campaigns.find((item) => item.id === campaignId)
  if (!campaign) return null
  const nextCount = (value: number | undefined, fallback: number) =>
    value === undefined ? fallback : Math.max(0, Math.floor(value))
  const updated: ProjectCampaign = {
    ...campaign,
    ...patch,
    deliverablesReady: nextCount(patch.deliverablesReady, campaign.deliverablesReady),
    deliverablesTotal: nextCount(patch.deliverablesTotal, campaign.deliverablesTotal),
    waitingGoCount: nextCount(patch.waitingGoCount, campaign.waitingGoCount),
    ...(patch.channels ? { channels: [...patch.channels] } : {}),
    updatedAt: toIso(),
  }
  commitState(orgSlug, projectId, {
    ...state,
    campaigns: state.campaigns.map((item) => (item.id === campaignId ? updated : item)),
  })
  return updated
}
