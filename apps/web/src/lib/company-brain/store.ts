import * as React from "react"
import { shortContentHash } from "./hash"
import type {
  BrainChannelTarget,
  BrainVisibility,
  CompanyBrainActivity,
  CompanyBrainCompactOptions,
  CompanyBrainCompactPreview,
  CompanyBrainCompactResult,
  CompanyBrainDoc,
  CompanyBrainDuplicateGroup,
  CompanyBrainImportApplyResult,
  CompanyBrainImportPreview,
  CompanyBrainImportPreviewItem,
  CompanyBrainImportResolutionEntry,
  CompanyBrainItem,
  CompanyBrainItemInput,
  CompanyBrainItemPatch,
  CompanyBrainProposal,
  CompanyBrainRecallHit,
  CompanyBrainRecallOptions,
  CompanyBrainRecallResult,
  CompanyBrainSnapshot,
  CompanyBrainState,
  IncomingBrainItem,
  ProposalApprovalResult,
  SyncExternalSourceOptions,
} from "./types"

export const COMPANY_BRAIN_STORAGE_PREFIX = "rr:company-brain:v1:"

const EMPTY_COMPANY_BRAIN_STATE: CompanyBrainState = {
  items: [],
  docs: [],
  proposals: [],
  activity: [],
  snapshots: [],
  lastIndexedAt: "",
  connectedAgentCount: 0,
}

const memoryStorage = new Map<string, string>()
const cache = new Map<string, CompanyBrainState>()
const listeners = new Map<string, Set<() => void>>()
const knownOrgs = new Set<string>()

function storageKey(orgSlug: string): string {
  return `${COMPANY_BRAIN_STORAGE_PREFIX}${orgSlug}`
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

function toMs(value: Date | number | string = new Date()): number {
  if (value instanceof Date) return value.getTime()
  if (typeof value === "number") return value
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : Date.now()
}

function toIso(value: Date | number | string = new Date()): string {
  return new Date(toMs(value)).toISOString()
}

function cloneItem(item: CompanyBrainItem): CompanyBrainItem {
  return { ...item }
}

function cloneDoc(doc: CompanyBrainDoc): CompanyBrainDoc {
  return { ...doc }
}

function cloneProposal(proposal: CompanyBrainProposal): CompanyBrainProposal {
  return { ...proposal }
}

function cloneActivity(activity: CompanyBrainActivity): CompanyBrainActivity {
  return { ...activity }
}

function cloneSnapshot(snapshot: CompanyBrainSnapshot): CompanyBrainSnapshot {
  return {
    ...snapshot,
    items: snapshot.items.map(cloneItem),
    docs: snapshot.docs.map(cloneDoc),
  }
}

function cloneState(state: CompanyBrainState): CompanyBrainState {
  return {
    items: state.items.map(cloneItem),
    docs: state.docs.map(cloneDoc),
    proposals: state.proposals.map(cloneProposal),
    activity: state.activity.map(cloneActivity),
    snapshots: state.snapshots.map(cloneSnapshot),
    lastIndexedAt: state.lastIndexedAt,
    connectedAgentCount: state.connectedAgentCount,
  }
}

function normalizeStoredState(raw: unknown): CompanyBrainState | null {
  if (!raw || typeof raw !== "object") return null
  const rec = raw as Record<string, unknown>
  if (
    !Array.isArray(rec.items) ||
    !Array.isArray(rec.docs) ||
    !Array.isArray(rec.proposals) ||
    !Array.isArray(rec.activity) ||
    !Array.isArray(rec.snapshots)
  ) {
    return null
  }
  return cloneState({
    items: rec.items as CompanyBrainItem[],
    docs: rec.docs as CompanyBrainDoc[],
    proposals: rec.proposals as CompanyBrainProposal[],
    activity: rec.activity as CompanyBrainActivity[],
    snapshots: rec.snapshots as CompanyBrainSnapshot[],
    lastIndexedAt: typeof rec.lastIndexedAt === "string" ? rec.lastIndexedAt : "",
    connectedAgentCount: typeof rec.connectedAgentCount === "number" ? rec.connectedAgentCount : 0,
  })
}

function slugify(value: string): string {
  return (
    foldText(value)
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "item"
  )
}

function uniqueId(prefix: string, taken: Set<string>): string {
  if (!taken.has(prefix)) return prefix
  let counter = 2
  while (taken.has(`${prefix}-${counter}`)) counter += 1
  return `${prefix}-${counter}`
}

function allIds(state: CompanyBrainState): Set<string> {
  const taken = new Set<string>()
  for (const item of state.items) taken.add(item.id)
  for (const doc of state.docs) taken.add(doc.id)
  for (const proposal of state.proposals) taken.add(proposal.id)
  for (const activity of state.activity) taken.add(activity.id)
  for (const snapshot of state.snapshots) taken.add(snapshot.id)
  return taken
}

/* -------------------------------------------------------------------------- */
/* Starter seed                                                               */
/* -------------------------------------------------------------------------- */

export function createDefaultCompanyBrainState(): CompanyBrainState {
  const websiteFaqContent =
    "Create your free account, pick a project, and invite your team in under five minutes."
  const launchChecklistContent =
    "Step-by-step pre-launch checklist for the WorkOptional book campaign, covering assets, approvals, and publishing windows."
  return {
    items: [
      {
        id: "brain-company-fact",
        title: "Company founding",
        content:
          "WorkOptional was founded in 2024 to help knowledge workers build income streams that do not depend on trading hours for money.",
        category: "fact",
        visibility: "internal",
        pinned: true,
        enabled: true,
        source: "Founder brief",
        hits: 14,
        updatedAt: "2026-12-15T09:00:00.000Z",
      },
      {
        id: "brain-product-launch",
        title: "WorkOptional book launch",
        content:
          "WorkOptional is a practical guide for building income streams that do not depend on trading hours for money.",
        category: "product",
        visibility: "public",
        pinned: true,
        enabled: true,
        source: "Website listing",
        hits: 32,
        updatedAt: "2026-12-16T10:30:00.000Z",
      },
      {
        id: "brain-policy-refund",
        title: "Refund policy",
        content: "Customers can request a full refund within 30 days of purchase.",
        category: "policy",
        visibility: "internal",
        pinned: false,
        enabled: true,
        source: "Operations handbook",
        hits: 6,
        updatedAt: "2026-12-14T14:20:00.000Z",
      },
      {
        id: "brain-brand-voice",
        title: "Brand voice",
        content:
          "Write in a warm, direct tone. Lead with the benefit, then give one clear next step.",
        category: "brand",
        visibility: "public",
        pinned: false,
        enabled: true,
        source: "Brand guide",
        hits: 9,
        updatedAt: "2026-12-13T11:10:00.000Z",
      },
      {
        id: "brain-faq-get-started",
        title: "How do I get started?",
        content: websiteFaqContent,
        category: "faq",
        visibility: "channel",
        channelTarget: "website",
        pinned: false,
        enabled: true,
        source: "Website FAQ",
        hits: 21,
        updatedAt: "2026-12-16T08:45:00.000Z",
      },
      {
        id: "brain-product-plans",
        title: "Plans overview",
        content:
          "The Starter plan is free. The Growth plan is billed monthly and includes team workspaces and approval workflows.",
        category: "product",
        visibility: "channel",
        channelTarget: "website",
        pinned: false,
        enabled: true,
        source: "Website pricing page",
        hits: 18,
        updatedAt: "2026-12-16T09:20:00.000Z",
      },
    ],
    docs: [
      {
        id: "doc-launch-checklist",
        title: "WorkOptional launch checklist",
        kind: "reference",
        visibility: "internal",
        summary: "Step-by-step pre-launch checklist for the book campaign.",
        content: launchChecklistContent,
        sizeLabel: "24 KB",
        updatedAt: "2026-12-15T16:40:00.000Z",
        sourceKind: "upload",
        externalId: "launch-checklist.md",
        contentHash: shortContentHash(launchChecklistContent),
        revision: 1,
        ingestionStatus: "indexed",
        approvalStatus: "live",
      },
      {
        id: "doc-website-faq",
        title: "Website FAQ sheet",
        kind: "faq_sheet",
        visibility: "channel",
        channelTarget: "website",
        summary: "Approved answers for the public website FAQ and pricing page.",
        content: websiteFaqContent,
        sizeLabel: "16 KB",
        updatedAt: "2026-12-16T09:05:00.000Z",
        sourceKind: "connector",
        connectionId: "conn-google-drive",
        externalId: "drive-website-faq-sheet",
        contentHash: shortContentHash(websiteFaqContent),
        revision: 2,
        connectorRevoked: false,
        ingestionStatus: "indexed",
        approvalStatus: "live",
      },
    ],
    proposals: [
      {
        id: "proposal-ollie-claims",
        action: "add",
        proposedBy: "Ollie",
        title: "Approved claims list",
        content:
          "Only claim results that appear in customer case studies approved for public use.",
        category: "policy",
        visibility: "internal",
        reason: "Inky keeps asking which results can be quoted in public posts.",
        createdAt: "2026-12-16T13:15:00.000Z",
      },
      {
        id: "proposal-coco-faq",
        action: "update",
        targetItemId: "brain-faq-get-started",
        proposedBy: "Coco",
        title: "How do I get started?",
        content:
          "Create your account, choose a project, and invite your team in under three minutes.",
        category: "faq",
        visibility: "channel",
        reason: "Use the shorter onboarding copy from the website refresh.",
        conflictNote: "Existing website wording says five minutes.",
        createdAt: "2026-12-17T07:50:00.000Z",
      },
    ],
    activity: [
      {
        id: "act-seed-1",
        at: "2026-12-16T09:05:00.000Z",
        action: "updated",
        detail: "Website FAQ sheet synced from connector (revision 2).",
      },
      {
        id: "act-seed-2",
        at: "2026-12-15T16:40:00.000Z",
        action: "imported",
        detail: "Imported upload WorkOptional launch checklist.",
      },
    ],
    snapshots: [],
    lastIndexedAt: "2026-12-17T09:45:00.000Z",
    connectedAgentCount: 4,
  }
}

/* -------------------------------------------------------------------------- */
/* Store core                                                                 */
/* -------------------------------------------------------------------------- */

export function getCompanyBrainState(orgSlug: string): CompanyBrainState {
  knownOrgs.add(orgSlug)
  const cached = cache.get(orgSlug)
  if (cached) return cached

  const raw = readStorage(storageKey(orgSlug))
  let loaded: CompanyBrainState | null = null
  if (raw) {
    try {
      loaded = normalizeStoredState(JSON.parse(raw) as unknown)
    } catch {
      loaded = null
    }
  }
  const state = loaded ?? createDefaultCompanyBrainState()
  cache.set(orgSlug, state)
  return state
}

/** Stable empty snapshot for SSR / hydration. */
export function getServerCompanyBrainState(): CompanyBrainState {
  return EMPTY_COMPANY_BRAIN_STATE
}

export function subscribeCompanyBrain(orgSlug: string, listener: () => void): () => void {
  knownOrgs.add(orgSlug)
  let set = listeners.get(orgSlug)
  if (!set) {
    set = new Set()
    listeners.set(orgSlug, set)
  }
  set.add(listener)
  return () => {
    const current = listeners.get(orgSlug)
    if (!current) return
    current.delete(listener)
    if (current.size === 0) listeners.delete(orgSlug)
  }
}

function commitState(orgSlug: string, next: CompanyBrainState): void {
  knownOrgs.add(orgSlug)
  cache.set(orgSlug, next)
  writeStorage(storageKey(orgSlug), JSON.stringify(next))
  const set = listeners.get(orgSlug)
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
export function useCompanyBrainStore(orgSlug: string): CompanyBrainState {
  return React.useSyncExternalStore(
    (listener) => subscribeCompanyBrain(orgSlug, listener),
    () => getCompanyBrainState(orgSlug),
    () => getServerCompanyBrainState(),
  )
}

/** Clear cached state for an org (or all known orgs). */
export function resetCompanyBrainStore(orgSlug?: string): void {
  const targets = orgSlug ? [orgSlug] : [...knownOrgs]
  for (const slug of targets) {
    cache.delete(slug)
    removeStorage(storageKey(slug))
    knownOrgs.delete(slug)
    const set = listeners.get(slug)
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
  state: CompanyBrainState,
  action: CompanyBrainActivity["action"],
  detail: string,
  snapshotId?: string,
): CompanyBrainActivity {
  const at = toIso()
  const id = uniqueId(`act-${Date.parse(at)}`, allIds(state))
  return { id, at, action, detail, ...(snapshotId ? { snapshotId } : {}) }
}

function normalizeVisibilityFields(
  visibility: BrainVisibility,
  channelTarget?: BrainChannelTarget,
): { visibility: BrainVisibility; channelTarget?: BrainChannelTarget } {
  if (visibility === "channel") return { visibility, channelTarget }
  return { visibility }
}

function cleanItemInput(input: CompanyBrainItemInput, nowIso: string): Omit<CompanyBrainItem, "id"> {
  const title = input.title.trim()
  const content = input.content.trim()
  if (!title || !content) throw new Error("Company Brain items require a title and content.")
  const visibilityFields = normalizeVisibilityFields(input.visibility, input.channelTarget)
  return {
    title,
    content,
    category: input.category,
    ...visibilityFields,
    pinned: Boolean(input.pinned),
    enabled: input.enabled ?? true,
    source: input.source?.trim() || "manual",
    hits: Math.max(0, Math.floor(input.hits ?? 0)),
    updatedAt: input.updatedAt ?? nowIso,
  }
}

/* -------------------------------------------------------------------------- */
/* CRUD mutations                                                             */
/* -------------------------------------------------------------------------- */

export function addCompanyBrainItem(orgSlug: string, input: CompanyBrainItemInput): CompanyBrainItem {
  const state = getCompanyBrainState(orgSlug)
  const nowIso = toIso()
  const fields = cleanItemInput(input, nowIso)
  const id = uniqueId(`brain-${slugify(fields.title)}`, allIds(state))
  const item: CompanyBrainItem = { id, ...fields }
  commitState(orgSlug, { ...state, items: [...state.items, item] })
  return item
}

export function updateCompanyBrainItem(
  orgSlug: string,
  itemId: string,
  patch: CompanyBrainItemPatch,
): CompanyBrainItem | null {
  const state = getCompanyBrainState(orgSlug)
  const existing = state.items.find((item) => item.id === itemId)
  if (!existing) return null
  const nowIso = toIso()
  const title = (patch.title ?? existing.title).trim()
  const content = (patch.content ?? existing.content).trim()
  if (!title || !content) throw new Error("Company Brain items require a title and content.")
  const visibility = patch.visibility ?? existing.visibility
  const visibilityFields = normalizeVisibilityFields(
    visibility,
    patch.channelTarget ?? existing.channelTarget,
  )
  const updated: CompanyBrainItem = {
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
    updatedAt: nowIso,
  }
  if (!updated.channelTarget) delete updated.channelTarget
  const nextItems = state.items.map((item) => (item.id === itemId ? updated : item))
  const activity = pushActivity(state, "updated", `Updated Company Brain item "${updated.title}".`)
  commitState(orgSlug, { ...state, items: nextItems, activity: [activity, ...state.activity] })
  return updated
}

export function toggleCompanyBrainItem(orgSlug: string, itemId: string): CompanyBrainItem | null {
  const state = getCompanyBrainState(orgSlug)
  const existing = state.items.find((item) => item.id === itemId)
  if (!existing) return null
  const updated: CompanyBrainItem = { ...existing, enabled: !existing.enabled }
  commitState(orgSlug, {
    ...state,
    items: state.items.map((item) => (item.id === itemId ? updated : item)),
  })
  return updated
}

export function togglePinCompanyBrainItem(orgSlug: string, itemId: string): CompanyBrainItem | null {
  const state = getCompanyBrainState(orgSlug)
  const existing = state.items.find((item) => item.id === itemId)
  if (!existing) return null
  const updated: CompanyBrainItem = { ...existing, pinned: !existing.pinned }
  commitState(orgSlug, {
    ...state,
    items: state.items.map((item) => (item.id === itemId ? updated : item)),
  })
  return updated
}

export function removeCompanyBrainItem(orgSlug: string, itemId: string): boolean {
  const state = getCompanyBrainState(orgSlug)
  if (!state.items.some((item) => item.id === itemId)) return false
  commitState(orgSlug, { ...state, items: state.items.filter((item) => item.id !== itemId) })
  return true
}

/* -------------------------------------------------------------------------- */
/* Proposals                                                                  */
/* -------------------------------------------------------------------------- */

export function approveProposal(orgSlug: string, proposalId: string): ProposalApprovalResult | null {
  const state = getCompanyBrainState(orgSlug)
  const proposal = state.proposals.find((item) => item.id === proposalId)
  if (!proposal) return null
  const nowIso = toIso()
  let items = state.items
  let item: CompanyBrainItem

  if (proposal.action === "update" && proposal.targetItemId) {
    const existing = state.items.find((candidate) => candidate.id === proposal.targetItemId)
    if (!existing) return null
    const visibilityFields = normalizeVisibilityFields(
      proposal.visibility,
      existing.channelTarget,
    )
    item = {
      ...existing,
      title: proposal.title.trim(),
      content: proposal.content.trim(),
      category: proposal.category,
      ...visibilityFields,
      updatedAt: nowIso,
    }
    if (!item.channelTarget) delete item.channelTarget
    items = state.items.map((candidate) => (candidate.id === existing.id ? item : candidate))
  } else {
    const visibilityFields = normalizeVisibilityFields(proposal.visibility, undefined)
    item = {
      id: uniqueId(`brain-${slugify(proposal.title)}`, allIds(state)),
      title: proposal.title.trim(),
      content: proposal.content.trim(),
      category: proposal.category,
      ...visibilityFields,
      pinned: false,
      enabled: true,
      source: `Proposal from ${proposal.proposedBy}`,
      hits: 0,
      updatedAt: nowIso,
    }
    items = [...state.items, item]
  }

  const activity = pushActivity(
    state,
    "approved",
    `${proposal.proposedBy}'s proposal "${proposal.title}" approved.`,
  )
  const proposals = state.proposals.filter((candidate) => candidate.id !== proposalId)
  commitState(orgSlug, { ...state, items, proposals, activity: [activity, ...state.activity] })
  return { proposalId, action: proposal.action, item }
}

export function dismissProposal(orgSlug: string, proposalId: string): boolean {
  const state = getCompanyBrainState(orgSlug)
  if (!state.proposals.some((proposal) => proposal.id === proposalId)) return false
  commitState(orgSlug, {
    ...state,
    proposals: state.proposals.filter((proposal) => proposal.id !== proposalId),
  })
  return true
}

/* -------------------------------------------------------------------------- */
/* Text analysis helpers                                                      */
/* -------------------------------------------------------------------------- */

const STOPWORDS = new Set([
  "a",
  "an",
  "the",
  "and",
  "or",
  "of",
  "to",
  "in",
  "on",
  "for",
  "with",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "being",
  "by",
  "as",
  "at",
  "it",
  "this",
  "that",
  "these",
  "those",
  "from",
  "we",
  "you",
  "your",
  "our",
  "their",
  "they",
  "he",
  "she",
  "its",
  "have",
  "has",
  "had",
  "do",
  "does",
  "did",
  "will",
  "would",
  "shall",
  "should",
  "can",
  "could",
  "may",
  "might",
  "must",
  "about",
  "into",
  "than",
  "then",
  "so",
  "if",
  "but",
  "la",
  "va",
  "cua",
  "cho",
  "voi",
  "duoc",
  "se",
  "da",
  "dang",
  "trong",
  "ngoai",
  "tren",
  "duoi",
  "nhung",
  "hoac",
  "thi",
  "ma",
  "nen",
])

export function foldText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/['’]/g, "")
    .toLowerCase()
}

function tokenize(value: string): string[] {
  return foldText(value)
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 2 && !STOPWORDS.has(token))
}

function tokenSet(value: string): Set<string> {
  return new Set(tokenize(value))
}

function normalizeTitle(value: string): string {
  return foldText(value)
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function unionSets(a: Set<string>, b: Set<string>): Set<string> {
  const out = new Set(a)
  for (const token of b) out.add(token)
  return out
}

function intersectionCount(a: Set<string>, b: Set<string>): number {
  let count = 0
  for (const token of a) if (b.has(token)) count += 1
  return count
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0
  const union = unionSets(a, b)
  if (union.size === 0) return 0
  return intersectionCount(a, b) / union.size
}

const POLICY_PHRASES = [
  "policy",
  "disclaimer",
  "guarantee",
  "warranty",
  "refund",
  "terms of service",
  "privacy",
  "return policy",
  "chinh sach",
  "dieu khoan",
  "hoan tien",
  "bao hanh",
  "cam ket",
  "mien tru",
  "huy don",
]

function isPolicyLike(item: { title: string; content: string; category?: string }): boolean {
  if (item.category === "policy") return true
  const folded = foldText(`${item.title} ${item.content}`)
  return POLICY_PHRASES.some((phrase) => folded.includes(phrase))
}

const NEGATION_RE = /\b(no|not|never|none|without|cannot|dont|doesnt|isnt|arent|wont|khong|chua|mien tru)\b/

const UNIT_MAP: Record<string, string> = {
  day: "day",
  days: "day",
  ngay: "day",
  week: "week",
  weeks: "week",
  tuan: "week",
  month: "month",
  months: "month",
  thang: "month",
  hour: "hour",
  hours: "hour",
  gio: "hour",
  year: "year",
  years: "year",
  nam: "year",
  "%": "percent",
  percent: "percent",
}

const NUMBER_UNIT_RE =
  /(\d+(?:[.,]\d+)?)\s*(days?|ngay|weeks?|tuan|months?|thang|hours?|gio|years?|nam|%|percent)/g

function extractNumberUnits(folded: string): Map<string, Set<number>> {
  const out = new Map<string, Set<number>>()
  for (const match of folded.matchAll(NUMBER_UNIT_RE)) {
    const value = Number(match[1].replace(",", "."))
    const unit = UNIT_MAP[match[2]]
    if (!unit || !Number.isFinite(value)) continue
    let set = out.get(unit)
    if (!set) {
      set = new Set()
      out.set(unit, set)
    }
    set.add(value)
  }
  return out
}

function numbersContradict(a: string, b: string): boolean {
  const unitA = extractNumberUnits(a)
  const unitB = extractNumberUnits(b)
  for (const [unit, valuesA] of unitA) {
    const valuesB = unitB.get(unit)
    if (!valuesB) continue
    if (valuesA.size !== valuesB.size) return true
    for (const value of valuesA) if (!valuesB.has(value)) return true
  }
  return false
}

function hasNegation(folded: string): boolean {
  return NEGATION_RE.test(folded)
}

function hasContradiction(
  incoming: Pick<IncomingBrainItem, "title" | "content" | "category">,
  existing: Pick<CompanyBrainItem, "title" | "content" | "category">,
): boolean {
  const foldedA = foldText(`${incoming.title} ${incoming.content}`)
  const foldedB = foldText(`${existing.title} ${existing.content}`)
  const numbersDiffer = numbersContradict(foldedA, foldedB)
  const negationDiffers = hasNegation(foldedA) !== hasNegation(foldedB)
  if (!numbersDiffer && !negationDiffers) return false

  const tokensA = tokenSet(`${incoming.title} ${incoming.content}`)
  const tokensB = tokenSet(`${existing.title} ${existing.content}`)
  const shared = intersectionCount(tokensA, tokensB)
  const titleA = normalizeTitle(incoming.title)
  const titleB = normalizeTitle(existing.title)
  const sameTitle = titleA !== "" && titleA === titleB
  const titleOverlap = jaccard(tokenSet(incoming.title), tokenSet(existing.title))
  return shared >= 2 || (sameTitle && shared >= 1) || (titleOverlap >= 0.5 && shared >= 1)
}

function similarityScore(
  incoming: Pick<IncomingBrainItem, "title" | "content">,
  existing: Pick<CompanyBrainItem, "title" | "content">,
): { score: number; duplicate: boolean } {
  const titleA = normalizeTitle(incoming.title)
  const titleB = normalizeTitle(existing.title)
  if (titleA && titleA === titleB) return { score: 1, duplicate: true }

  const titleTokensA = tokenSet(incoming.title)
  const titleTokensB = tokenSet(existing.title)
  const contentTokensA = tokenSet(incoming.content)
  const contentTokensB = tokenSet(existing.content)
  const allA = unionSets(titleTokensA, contentTokensA)
  const allB = unionSets(titleTokensB, contentTokensB)

  const titleJac = jaccard(titleTokensA, titleTokensB)
  const contentJac = jaccard(contentTokensA, contentTokensB)
  const contentShared = intersectionCount(contentTokensA, contentTokensB)
  const allJac = jaccard(allA, allB)
  const score = Math.max(titleJac, contentJac, allJac)

  const duplicate =
    allJac >= 0.62 ||
    (contentJac >= 0.72 && contentShared >= 3) ||
    (titleJac >= 0.8 && intersectionCount(titleTokensA, titleTokensB) >= 2)

  return { score, duplicate }
}

function normalizeIncoming(item: IncomingBrainItem): IncomingBrainItem {
  const visibilityFields = normalizeVisibilityFields(item.visibility, item.channelTarget)
  return {
    title: item.title.trim(),
    content: item.content.trim(),
    category: item.category,
    ...visibilityFields,
    source: item.source?.trim() || "import",
    pinned: Boolean(item.pinned),
    enabled: item.enabled ?? true,
    hits: Math.max(0, Math.floor(item.hits ?? 0)),
  }
}

/* -------------------------------------------------------------------------- */
/* Pre-import conflict & duplicate preview                                    */
/* -------------------------------------------------------------------------- */

export function previewCompanyBrainImport(
  state: CompanyBrainState,
  incomingItems: readonly IncomingBrainItem[],
): CompanyBrainImportPreview {
  const items: CompanyBrainImportPreviewItem[] = incomingItems.map((rawIncoming, index) => {
    const incoming = normalizeIncoming(rawIncoming)
    let bestConflict: CompanyBrainImportPreviewItem | null = null
    let bestDuplicate: CompanyBrainImportPreviewItem | null = null

    for (const existing of state.items) {
      const similarity = similarityScore(incoming, existing)
      if (
        (isPolicyLike(incoming) || isPolicyLike(existing)) &&
        hasContradiction(incoming, existing)
      ) {
        const score = Math.max(similarity.score, 0.5)
        if (!bestConflict || score > bestConflict.score) {
          bestConflict = {
            index,
            incoming,
            classification: "conflict",
            matchedItemId: existing.id,
            matchedTitle: existing.title,
            score,
            reason: `Conflicts with existing item "${existing.title}" (contradictory terms or negation).`,
          }
        }
      } else if (similarity.duplicate) {
        if (!bestDuplicate || similarity.score > bestDuplicate.score) {
          bestDuplicate = {
            index,
            incoming,
            classification: "duplicate",
            matchedItemId: existing.id,
            matchedTitle: existing.title,
            score: similarity.score,
            reason: `Near-duplicate of existing item "${existing.title}".`,
          }
        }
      }
    }

    if (bestConflict) return bestConflict
    if (bestDuplicate) return bestDuplicate
    return {
      index,
      incoming,
      classification: "new",
      score: 0,
      reason: "No matching existing item.",
    }
  })

  return {
    items,
    summary: {
      total: items.length,
      newCount: items.filter((item) => item.classification === "new").length,
      duplicateCount: items.filter((item) => item.classification === "duplicate").length,
      conflictCount: items.filter((item) => item.classification === "conflict").length,
    },
  }
}

export function applyCompanyBrainImport(
  orgSlug: string,
  resolutions: readonly CompanyBrainImportResolutionEntry[],
): CompanyBrainImportApplyResult {
  const state = getCompanyBrainState(orgSlug)
  const nowIso = toIso()
  const taken = allIds(state)
  let items = state.items.map(cloneItem)
  const addedIds: string[] = []
  const replacedIds: string[] = []
  let skippedCount = 0

  for (const entry of resolutions) {
    if (entry.resolution === "skip") {
      skippedCount += 1
      continue
    }
    const incoming = normalizeIncoming(entry.incoming)
    const visibilityFields = normalizeVisibilityFields(incoming.visibility, incoming.channelTarget)

    if (entry.resolution === "replace") {
      const targetId = entry.targetItemId
      const targetIndex = items.findIndex((item) =>
        targetId ? item.id === targetId : normalizeTitle(item.title) === normalizeTitle(incoming.title),
      )
      if (targetIndex >= 0) {
        const existing = items[targetIndex]
        const replaced: CompanyBrainItem = {
          ...existing,
          title: incoming.title,
          content: incoming.content,
          category: incoming.category,
          ...visibilityFields,
          updatedAt: nowIso,
        }
        if (!replaced.channelTarget) delete replaced.channelTarget
        items = items.map((item, index) => (index === targetIndex ? replaced : item))
        replacedIds.push(existing.id)
        continue
      }
    }

    const id = uniqueId(`brain-${slugify(incoming.title)}`, taken)
    taken.add(id)
    const created: CompanyBrainItem = {
      id,
      title: incoming.title,
      content: incoming.content,
      category: incoming.category,
      ...visibilityFields,
      pinned: incoming.pinned ?? false,
      enabled: incoming.enabled ?? true,
      source: incoming.source ?? "import",
      hits: incoming.hits ?? 0,
      updatedAt: nowIso,
    }
    items = [...items, created]
    addedIds.push(id)
  }

  let nextState: CompanyBrainState = { ...state, items }
  if (addedIds.length > 0 || replacedIds.length > 0) {
    const activity = pushActivity(
      state,
      "imported",
      `Imported ${addedIds.length} new items and replaced ${replacedIds.length} existing items (${skippedCount} skipped).`,
    )
    nextState = { ...nextState, activity: [activity, ...state.activity] }
  }
  commitState(orgSlug, nextState)
  return {
    state: nextState,
    addedCount: addedIds.length,
    replacedCount: replacedIds.length,
    skippedCount,
    addedIds,
    replacedIds,
  }
}

/* -------------------------------------------------------------------------- */
/* Compact Company Brain (safe + reversible)                                  */
/* -------------------------------------------------------------------------- */

function duplicateGroupsFor(items: readonly CompanyBrainItem[]): {
  groups: CompanyBrainDuplicateGroup[]
  mergedHitsByKeeper: Map<string, number>
  mergedIds: Set<string>
} {
  const byTitle = new Map<string, CompanyBrainItem[]>()
  for (const item of items) {
    const key = normalizeTitle(item.title) || foldText(item.title).trim() || item.id
    const list = byTitle.get(key)
    if (list) list.push(item)
    else byTitle.set(key, [item])
  }

  const groups: CompanyBrainDuplicateGroup[] = []
  const mergedHitsByKeeper = new Map<string, number>()
  const mergedIds = new Set<string>()

  for (const [key, group] of byTitle) {
    if (group.length < 2) continue
    const pinnedMembers = group.filter((item) => item.pinned)
    const nonPinned = group.filter((item) => !item.pinned)
    const sortedNonPinned = [...nonPinned].sort(
      (a, b) =>
        Number(b.enabled) - Number(a.enabled) ||
        b.hits - a.hits ||
        b.updatedAt.localeCompare(a.updatedAt) ||
        a.id.localeCompare(b.id),
    )
    const keeper = pinnedMembers[0] ?? sortedNonPinned[0]
    if (!keeper) continue
    // Pinned items are NEVER merged away or deleted.
    const mergeIds = group.filter((item) => item.id !== keeper.id && !item.pinned).map((item) => item.id)
    if (mergeIds.length === 0) continue
    const byId = new Map(group.map((item) => [item.id, item]))
    const mergedHits =
      keeper.hits + mergeIds.reduce((sum, id) => sum + (byId.get(id)?.hits ?? 0), 0)
    groups.push({
      key,
      title: keeper.title,
      keepId: keeper.id,
      mergeIds,
      mergedHits,
    })
    mergedHitsByKeeper.set(keeper.id, mergedHits)
    for (const id of mergeIds) mergedIds.add(id)
  }

  return { groups, mergedHitsByKeeper, mergedIds }
}

export function previewCompanyBrainCompact(state: CompanyBrainState): CompanyBrainCompactPreview {
  const { groups, mergedHitsByKeeper, mergedIds } = duplicateGroupsFor(state.items)
  const working = state.items
    .filter((item) => !mergedIds.has(item.id))
    .map((item) => {
      const mergedHits = mergedHitsByKeeper.get(item.id)
      return mergedHits === undefined ? item : { ...item, hits: mergedHits }
    })
  const staleItems = working.filter((item) => item.hits === 0 && !item.pinned)
  const protectedPinnedItems = state.items.filter((item) => item.pinned)
  return {
    duplicateGroups: groups,
    staleItems,
    protectedPinnedItems,
    protectedPinnedCount: protectedPinnedItems.length,
    mergeableCount: mergedIds.size,
    staleCount: staleItems.length,
    totalItems: state.items.length,
    estimatedRemainingCount: working.length - staleItems.length,
  }
}

export function applyCompanyBrainCompact(
  orgSlug: string,
  options: CompanyBrainCompactOptions = {},
): CompanyBrainCompactResult {
  const state = getCompanyBrainState(orgSlug)
  const nowIso = toIso(options.now)
  const taken = allIds(state)
  const snapshotId = uniqueId(`snap-${Date.parse(nowIso)}`, taken)
  const snapshot: CompanyBrainSnapshot = {
    id: snapshotId,
    createdAt: nowIso,
    label: options.label ?? `Before compact (${state.items.length} items, ${state.docs.length} docs)`,
    items: state.items.map(cloneItem),
    docs: state.docs.map(cloneDoc),
  }

  const { groups, mergedHitsByKeeper, mergedIds } = duplicateGroupsFor(state.items)
  const staleIdSet = new Set(previewCompanyBrainCompact(state).staleItems.map((item) => item.id))

  const afterMerge = state.items
    .filter((item) => !mergedIds.has(item.id))
    .map((item) => {
      const mergedHits = mergedHitsByKeeper.get(item.id)
      return mergedHits === undefined ? cloneItem(item) : { ...item, hits: mergedHits }
    })

  const archivedItemIds: string[] = []
  const remainingItems: CompanyBrainItem[] = []
  for (const item of afterMerge) {
    const isStale = staleIdSet.has(item.id) || item.hits === 0
    if (isStale && !item.pinned) {
      archivedItemIds.push(item.id)
    } else {
      remainingItems.push(item)
    }
  }

  const mergedItemIds = groups.flatMap((group) => group.mergeIds)
  const activity = pushActivity(
    state,
    "compacted",
    `Compacted Company Brain: merged ${mergedItemIds.length} duplicate items and archived ${archivedItemIds.length} stale items. ${state.items.filter((item) => item.pinned).length} pinned items preserved.`,
    snapshotId,
  )
  const nextState: CompanyBrainState = {
    ...state,
    items: remainingItems,
    snapshots: [...state.snapshots, snapshot],
    activity: [activity, ...state.activity],
    lastIndexedAt: nowIso,
  }
  commitState(orgSlug, nextState)

  return {
    snapshotId,
    snapshot: cloneSnapshot(snapshot),
    archivedItemIds,
    mergedItemIds,
    state: nextState,
  }
}

export function undoCompanyBrainCompact(orgSlug: string, snapshotId: string): boolean {
  const state = getCompanyBrainState(orgSlug)
  const snapshot = state.snapshots.find((item) => item.id === snapshotId)
  if (!snapshot) return false
  const nowIso = toIso()
  const activity = pushActivity(
    state,
    "reverted",
    `Restored Company Brain from snapshot "${snapshot.label}".`,
    snapshotId,
  )
  commitState(orgSlug, {
    ...state,
    items: snapshot.items.map(cloneItem),
    docs: snapshot.docs.map(cloneDoc),
    snapshots: state.snapshots.filter((item) => item.id !== snapshotId),
    activity: [activity, ...state.activity],
    lastIndexedAt: nowIso,
  })
  return true
}

/* -------------------------------------------------------------------------- */
/* Knowledge source ingestion / approval lifecycle                            */
/* -------------------------------------------------------------------------- */

/** A source can be approved live only when indexed and its content hash matches. */
export function canApproveDocRevision(doc: CompanyBrainDoc): boolean {
  if (doc.connectorRevoked) return false
  if (doc.ingestionStatus !== "indexed") return false
  if (doc.approvalStatus === "archived") return false
  const content = doc.content ?? doc.summary
  return shortContentHash(content) === doc.contentHash
}

function humanSizeLabel(content: string): string {
  const bytes = new TextEncoder().encode(content).length
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${Math.max(1, bytes)} B`
}

export function syncExternalSource(
  orgSlug: string,
  docId: string,
  nextContent: string,
  options: SyncExternalSourceOptions = {},
): CompanyBrainDoc | null {
  const state = getCompanyBrainState(orgSlug)
  const existing = state.docs.find((doc) => doc.id === docId)
  if (!existing || existing.connectorRevoked) return null
  const content = nextContent.trim()
  if (!content) return null
  const nowIso = toIso(options.now)
  const revision = existing.revision + 1
  const updated: CompanyBrainDoc = {
    ...existing,
    content,
    summary: content.length > 180 ? `${content.slice(0, 177)}...` : content,
    sizeLabel: humanSizeLabel(content),
    contentHash: shortContentHash(content),
    revision,
    ingestionStatus: options.ingestionStatus ?? "indexed",
    approvalStatus: "in_review",
    updatedAt: nowIso,
    ...(options.connectionId ? { connectionId: options.connectionId } : {}),
    ...(options.externalId ? { externalId: options.externalId } : {}),
  }
  const activity = pushActivity(
    state,
    "updated",
    `Synced "${updated.title}" from ${updated.sourceKind} (revision ${revision}).`,
  )
  commitState(orgSlug, {
    ...state,
    docs: state.docs.map((doc) => (doc.id === docId ? updated : doc)),
    activity: [activity, ...state.activity],
  })
  return updated
}

export function approveDocRevision(orgSlug: string, docId: string): boolean {
  const state = getCompanyBrainState(orgSlug)
  const existing = state.docs.find((doc) => doc.id === docId)
  if (!existing) return false
  if (!canApproveDocRevision(existing)) return false
  if (existing.approvalStatus === "live" && !existing.connectorRevoked) return true
  const nowIso = toIso()
  const updated: CompanyBrainDoc = {
    ...existing,
    approvalStatus: "live",
    updatedAt: nowIso,
  }
  const activity = pushActivity(
    state,
    "approved",
    `Approved "${updated.title}" revision ${updated.revision} for live recall.`,
  )
  commitState(orgSlug, {
    ...state,
    docs: state.docs.map((doc) => (doc.id === docId ? updated : doc)),
    activity: [activity, ...state.activity],
  })
  return true
}

export function setDocConnectorRevoked(
  orgSlug: string,
  docId: string,
  revoked = true,
): CompanyBrainDoc | null {
  const state = getCompanyBrainState(orgSlug)
  const existing = state.docs.find((doc) => doc.id === docId)
  if (!existing) return null
  const nowIso = toIso()
  const updated: CompanyBrainDoc = {
    ...existing,
    connectorRevoked: revoked,
    approvalStatus: revoked ? "in_review" : existing.approvalStatus,
    updatedAt: nowIso,
  }
  const activity = pushActivity(
    state,
    "updated",
    revoked
      ? `Revoked connector source "${updated.title}"; live recall disabled.`
      : `Restored connector source "${updated.title}"; approval required before live recall.`,
  )
  commitState(orgSlug, {
    ...state,
    docs: state.docs.map((doc) => (doc.id === docId ? updated : doc)),
    activity: [activity, ...state.activity],
  })
  return updated
}

/* -------------------------------------------------------------------------- */
/* Audience-filtered recall                                                   */
/* -------------------------------------------------------------------------- */

function toSnippet(value: string, maxLength = 220): string {
  const clean = value.trim()
  if (clean.length <= maxLength) return clean
  return `${clean.slice(0, maxLength - 1).trimEnd()}…`
}

function scoreCandidate(
  query: string,
  queryTokens: readonly string[],
  title: string,
  body: string,
): { matched: boolean; score: number } {
  const foldedQuery = foldText(query).trim()
  if (!foldedQuery) return { matched: true, score: 1 }
  const foldedTitle = foldText(title)
  const foldedBody = foldText(body)
  const titleTokens = tokenSet(title)
  const bodyTokens = tokenSet(body)
  let score = 0
  let matched = false

  if (queryTokens.length === 0) {
    if (foldedTitle.includes(foldedQuery) || foldedBody.includes(foldedQuery)) {
      return { matched: true, score: 2 }
    }
    return { matched: false, score: 0 }
  }

  for (const token of queryTokens) {
    if (titleTokens.has(token)) {
      score += 3
      matched = true
    }
    if (bodyTokens.has(token)) {
      score += 1
      matched = true
    }
  }
  if (!matched) return { matched: false, score: 0 }
  if (
    foldedQuery.length >= 2 &&
    (foldedTitle.includes(foldedQuery) || foldedBody.includes(foldedQuery))
  ) {
    score += 4
  }
  return { matched: true, score }
}

function isDocLive(doc: CompanyBrainDoc): boolean {
  if (doc.connectorRevoked) return false
  if (doc.ingestionStatus !== "indexed") return false
  if (doc.approvalStatus !== "live") return false
  return shortContentHash(doc.content ?? doc.summary) === doc.contentHash
}

function isVisibleForAudience(
  visibility: BrainVisibility,
  channelTarget: BrainChannelTarget | undefined,
  opts: Pick<CompanyBrainRecallOptions, "audience" | "channel">,
): boolean {
  if (opts.audience === "internal") return true
  if (visibility === "public") return true
  if (visibility === "channel") {
    return opts.channel !== undefined && channelTarget === opts.channel
  }
  return false
}

type RankedHit = {
  hit: CompanyBrainRecallHit
  pinned: boolean
  updatedAt: string
  sourceId: string
}

/**
 * Audience-filtered keyword recall.
 * STRICT SECURITY RULE: `audience: "public"` NEVER returns `visibility: "internal"`
 * items or docs, even with `includePreview: true`.
 * Revoked connector sources are always excluded; non-live/unindexed sources only
 * appear as previews when `includePreview: true` (with `isLive: false`).
 */
export function recallCompanyBrain(
  state: CompanyBrainState,
  query: string,
  opts: CompanyBrainRecallOptions,
): CompanyBrainRecallResult {
  const queryTokens = tokenize(query)
  const ranked: RankedHit[] = []
  let blockedInternalCount = 0

  for (const item of state.items) {
    if (!item.enabled) continue
    const scored = scoreCandidate(query, queryTokens, item.title, item.content)
    if (!scored.matched) continue

    if (opts.audience === "public") {
      if (item.visibility === "internal") {
        blockedInternalCount += 1
        continue
      }
      if (!isVisibleForAudience(item.visibility, item.channelTarget, opts)) continue
    }

    let score = scored.score
    if (opts.audience === "internal" && item.pinned) score += 3
    ranked.push({
      hit: {
        sourceType: "memory",
        sourceId: item.id,
        title: item.title,
        snippet: toSnippet(item.content),
        visibility: item.visibility,
        ...(item.channelTarget ? { channelTarget: item.channelTarget } : {}),
        category: item.category,
        revision: 1,
        isLive: item.enabled,
        pinned: item.pinned,
        score,
      },
      pinned: opts.audience === "internal" ? item.pinned : false,
      updatedAt: item.updatedAt,
      sourceId: item.id,
    })
  }

  for (const doc of state.docs) {
    if (doc.connectorRevoked) continue
    const live = isDocLive(doc)
    if (!live && opts.includePreview !== true) continue
    const docBody = [doc.summary, doc.content].filter(Boolean).join(" ")
    const scored = scoreCandidate(query, queryTokens, doc.title, docBody)
    if (!scored.matched) continue

    if (opts.audience === "public") {
      if (doc.visibility === "internal") {
        blockedInternalCount += 1
        continue
      }
      if (!isVisibleForAudience(doc.visibility, doc.channelTarget, opts)) continue
    }

    ranked.push({
      hit: {
        sourceType: "knowledge",
        sourceId: doc.id,
        title: doc.title,
        snippet: toSnippet(doc.summary || doc.content || ""),
        visibility: doc.visibility,
        ...(doc.channelTarget ? { channelTarget: doc.channelTarget } : {}),
        docKind: doc.kind,
        revision: doc.revision,
        isLive: live,
        score: scored.score,
      },
      pinned: false,
      updatedAt: doc.updatedAt,
      sourceId: doc.id,
    })
  }

  ranked.sort(
    (a, b) =>
      b.hit.score - a.hit.score ||
      Number(b.pinned) - Number(a.pinned) ||
      b.updatedAt.localeCompare(a.updatedAt) ||
      a.sourceId.localeCompare(b.sourceId),
  )

  const limit = opts.limit === undefined ? ranked.length : Math.max(0, Math.floor(opts.limit))
  const hits = ranked.slice(0, limit).map((entry) => entry.hit)
  return { hits, blockedInternalCount, matchMode: "keyword" }
}
