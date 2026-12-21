"use client"

// The company brain on the web side: read-only items, their history, what an
// agent would retrieve for a query, and change requests. Nothing here writes
// brain_items: a person files a request, Ollie (the worker) plans it, the
// person approves or rejects the plan, and the worker applies it.

import * as React from "react"
import type { Row } from "@rr/db"
import {
  BRAIN_KINDS,
  DEFAULT_BUDGET_TOKENS,
  chunkItem,
  packHits,
  type BrainHit,
  type BrainKind,
  type ChangePlan,
} from "@rr/tools/brain"
import { getClient } from "./client"
import { useLiveRows } from "./realtime"

export type { BrainHit, BrainKind, ChangePlan }

export type BrainItem = {
  id: string
  kind: BrainKind
  title: string
  body: string
  tags: string[]
  appliesTo: string[]
  status: "active" | "archived"
  version: number
  source: string
  createdBy: string
  updatedAt: string
  useCount: number
}

export type ChangeStatus = "chatting" | "pending" | "planning" | "proposed" | "approved" | "applying" | "applied" | "rejected" | "failed"

export type BrainChange = {
  id: string
  kind: "edit" | "lesson" | "brand"
  request: string
  context: Record<string, unknown>
  requestedBy: string
  status: ChangeStatus
  plan: ChangePlan | null
  summary: string
  error: string
  createdAt: string
  /** In a chat: the person wrote and Ollie has not answered yet. */
  replyDue: boolean
}

export type BrainMessage = { id: string; changeId: string; role: "you" | "ollie"; text: string; createdAt: string }

export type BrainRevision = { version: number; title: string; body: string; status: string; createdBy: string; createdAt: string }

export const LEARNING: readonly BrainKind[] = ["lesson", "instruction", "complaint"]

export const KIND_LABEL: Record<BrainKind, string> = {
  fact: "Fact",
  policy: "Policy",
  faq: "FAQ",
  product: "Product",
  brand: "Brand",
  lesson: "Lesson",
  instruction: "Instruction",
  complaint: "Complaint",
}

const asKind = (value: string): BrainKind => ((BRAIN_KINDS as readonly string[]).includes(value) ? (value as BrainKind) : "fact")
const STATUSES: ChangeStatus[] = ["chatting", "pending", "planning", "proposed", "approved", "applying", "applied", "rejected", "failed"]

export function mapItem(row: Row<"brain_items">): BrainItem {
  return {
    id: row.id,
    kind: asKind(row.kind),
    title: row.title,
    body: row.body,
    tags: row.tags ?? [],
    appliesTo: row.applies_to ?? [],
    status: row.status === "archived" ? "archived" : "active",
    version: row.version,
    source: row.source,
    createdBy: row.created_by ?? "",
    updatedAt: row.updated_at,
    useCount: row.use_count ?? 0,
  }
}

export function mapChange(row: Row<"brain_changes">): BrainChange {
  const kind = row.kind === "lesson" || row.kind === "brand" ? row.kind : "edit"
  return {
    id: row.id,
    kind,
    request: row.request,
    context: (row.context as Record<string, unknown> | null) ?? {},
    requestedBy: row.requested_by,
    status: (STATUSES as string[]).includes(row.status) ? (row.status as ChangeStatus) : "pending",
    plan: (row.plan as unknown as ChangePlan | null) ?? null,
    summary: row.summary ?? "",
    error: row.error ?? "",
    createdAt: row.created_at,
    replyDue: row.reply_due ?? false,
  }
}

export function mapMessage(row: Row<"brain_messages">): BrainMessage {
  return { id: row.id, changeId: row.change_id, role: row.role === "ollie" ? "ollie" : "you", text: row.text, createdAt: row.created_at }
}

/** A chat's draft can be approved once Ollie answered the last message and it changes something. */
export function canApproveDraft(change: Pick<BrainChange, "status" | "plan" | "replyDue">): boolean {
  if (change.status === "proposed") return true
  return change.status === "chatting" && !change.replyDue && change.plan !== null && change.plan.ops.length + change.plan.brand.length > 0
}

/** Words of a query, for the screen's own list filter. */
export function matchesQuery(item: Pick<BrainItem, "title" | "body" | "tags">, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return true
  const text = `${item.title}\n${item.body}\n${item.tags.join(" ")}`.toLowerCase()
  return words.every((word) => text.includes(word))
}

/** A request worth filing, or the reason it is not. */
export function requestProblem(text: string): string | null {
  if (text.trim().length < 8) return "Say what should change, with the new facts."
  if (text.length > 8000) return "Keep one request under 8,000 characters; split it."
  return null
}

/** True while Ollie or the worker still has the change. */
export const isBusy = (status: ChangeStatus) => status === "pending" || status === "planning" || status === "approved" || status === "applying"

// --- mock (no Supabase) -------------------------------------------------------------------

const now = () => new Date().toISOString()
const mi = (id: string, kind: BrainKind, title: string, body: string, extra: Partial<BrainItem> = {}): BrainItem => ({
  id, kind, title, body, tags: [], appliesTo: [], status: "active", version: 1, source: "manual", createdBy: "you", updatedAt: "2026-12-09T09:00:00Z", useCount: 0, ...extra,
})

/** The crew-built "Brand memory" item (source 'memory'): what the brand has and what worked. */
export const isBrandMemory = (item: BrainItem): boolean => item.source === "memory"

export const MOCK_ITEMS: BrainItem[] = [
  mi(
    "b-memory",
    "brand",
    "Brand memory: what we have and what works",
    "## What the brand has\n- logo: workoptional-mark.png (main)\n- colour: #0B3D2E, #F2B544\n- font: Lora, Inter\n- product: The Ten Commandments of Investing · $19 · 15 January 2027\n- Posts: 4 published, 2 approved or scheduled, 3 waiting.\n- Channels used: facebook, instagram. Languages: vi, en.\n\n## Audience segments the owner confirmed\n- F0 investors (Vietnamese): first-time investors aged 24-35 who sold at the bottom in 2022. Hook that fits: Bạn đã từng bán đáy chưa?\n- Expat professionals (English): foreigners in HCMC who want a simple plan for Vietnamese stocks.\n\n## What worked (keep doing this)\n- \"Rule 1: never invest money you need in 3 years\" (12 sign-ups · Ollie 4.4/5 · F0 investors · facebook)\n- \"The mistake that cost me 100 million\" (7 sign-ups · Ollie 4.2/5 · F0 investors · instagram)\n\n## What to improve\n- Generic hook that names no reader (flagged 3 times)\n- 1 published post has no sign-up yet: try another hook or segment before repeating it.",
    { source: "memory", createdBy: "ollie", version: 6, useCount: 21 },
  ),
  mi("b-price", "product", "Price and formats", "The Ten Commandments of Investing costs $19 as an ebook and $29 in print. Pre-orders open now; the book ships on 15 January 2027.", { version: 2, useCount: 14 }),
  mi("b-refund", "policy", "Refund policy", "Ebook buyers can ask for a full refund within 14 days. Print copies can be returned unopened within 30 days.", { useCount: 6 }),
  mi("b-pay", "faq", "How do I pay?", "Pay $19 by card at checkout on workoptional.ai/book. We charge in USD.", { useCount: 3 }),
  mi("b-chapter", "faq", "Free first chapter", "Everyone who signs up at workoptional.ai/book gets the first chapter free by email.", { source: "url", useCount: 9 }),
  mi("b-advice", "policy", "No personal advice", "WorkOptional teaches general rules. We never give personal investment advice or stock tips; for that, see a licensed adviser."),
  mi("b-brand", "brand", "Brand kit", "## Identity\nWorkOptional — rules for investing calmly, East and West.\n\n## Voice\nCalm, plain, no hype. Short sentences.", { source: "brand", createdBy: "ollie", version: 3 }),
  mi("b-l1", "lesson", "Quote prices in USD", "Quote prices in USD only, never VND.\n\nWhy: a post said 480,000 VND and the owner sent it back.", { appliesTo: ["inky", "coco"], source: "feedback", createdBy: "you (via Ollie)", useCount: 5 }),
  mi("b-l2", "instruction", "No countdown pressure", "Do not write \"only 2 days left\" or other pressure lines.\n\nWhy: the owner asked for calm launch posts.", { appliesTo: ["inky"], source: "feedback", createdBy: "you (via Ollie)", useCount: 2 }),
  mi("b-l3", "complaint", "Replies were too long", "Keep comment replies under 40 words.\n\nWhy: the owner complained that Bea's replies read like essays.", { appliesTo: ["bea"], source: "feedback", createdBy: "you (via Ollie)" }),
]

export const MOCK_CHANGES: BrainChange[] = [
  {
    id: "ch-1",
    kind: "edit",
    request: "The ebook price goes up to $24 from 1 January.",
    context: {},
    requestedBy: "you",
    status: "proposed",
    summary: "Raise the ebook price to $24 from 1 January",
    error: "",
    createdAt: "2026-12-09T11:40:00Z",
    replyDue: false,
    plan: {
      summary: "Raise the ebook price to $24 from 1 January",
      ops: [
        { op: "update", itemId: "b-price", title: "Price and formats", body: "The Ten Commandments of Investing costs $24 as an ebook (from 1 January 2027; $19 until then) and $29 in print. Pre-orders open now; the book ships on 15 January 2027.", tags: [], appliesTo: [], reason: "the price changes" },
      ],
      brand: [{ path: "product.price", value: "$24", reason: "the brand kit lists the price" }],
      impacts: ["Price and formats states $19: updated", "Refund policy does not mention a price: unchanged"],
      questions: [],
      checks: [{ name: "nothing left behind", ok: false, detail: "\"$19\" is still in: How do I pay?" }],
    },
  },
  {
    id: "ch-2",
    kind: "lesson",
    request: "instruction: Quote prices in USD, never VND.\nWhat happened: the owner sent T3 back to inky with this note.",
    context: {},
    requestedBy: "you",
    status: "applied",
    summary: "Merged into the lesson \"Quote prices in USD\"",
    error: "",
    createdAt: "2026-12-09T10:05:00Z",
    plan: null,
    replyDue: false,
  },
]

let mockItems = [...MOCK_ITEMS]
let mockChanges = [...MOCK_CHANGES]
let mockMessages: BrainMessage[] = [
  { id: "m-1", changeId: "ch-1", role: "you", text: "The ebook price goes up to $24 from 1 January.", createdAt: "2026-12-09T11:40:00Z" },
  {
    id: "m-2",
    changeId: "ch-1",
    role: "ollie",
    text: "This belongs in “Price and formats” (Product): I'd update it to $24 from 1 January and change the price in the Brand kit too.\n\nConflict: “How do I pay?” still says $19. Should I update it as well?\n\nThe draft is on the right; approve it when it looks right.",
    createdAt: "2026-12-09T11:40:40Z",
  },
]
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((fn) => fn())

function useMock<T>(read: () => T): T {
  const [value, setValue] = React.useState(read)
  React.useEffect(() => {
    const fn = () => setValue(read())
    listeners.add(fn)
    return () => void listeners.delete(fn)
  }, [read])
  return value
}

const readItems = () => [...mockItems]
const readChanges = () => [...mockChanges]
const readMessages = () => [...mockMessages]

/** Mock mode only: one chat as the hooks would show it (for tests). */
export function mockChat(changeId: string): { change: BrainChange | undefined; messages: BrainMessage[] } {
  return { change: mockChanges.find((c) => c.id === changeId), messages: mockMessages.filter((m) => m.changeId === changeId) }
}

/** The demo's Ollie: a short analysis and a draft, so the chat works without a worker. */
function mockOllie(changeId: string) {
  setTimeout(() => {
    const mine = mockMessages.filter((m) => m.changeId === changeId && m.role === "you")
    const last = mine.at(-1)?.text ?? ""
    const words = last.toLowerCase().split(/\W+/).filter((w) => w.length >= 4)
    const match = mockItems.find((i) => i.status === "active" && i.source !== "brand" && words.some((w) => `${i.title} ${i.body}`.toLowerCase().includes(w)))
    const title = match?.title ?? clipTitle(mine[0]?.text ?? "New note")
    const body = mine.map((m) => m.text).join(" ")
    const plan: ChangePlan = {
      summary: match ? `Update “${match.title}”` : `Add “${title}”`,
      ops: match
        ? [{ op: "update", itemId: match.id, title: match.title, body: `${match.body}\n\n${body}`, tags: [], appliesTo: [], reason: "what you said in the chat" }]
        : [{ op: "create", kind: "fact", title, body, tags: [], appliesTo: [], reason: "new knowledge from the chat" }],
      brand: [],
      impacts: [match ? `“${match.title}” is the closest existing item` : "No existing item covers this"],
      questions: [],
      checks: [{ name: "no duplicates", ok: true, detail: "no other item has this title" }],
    }
    const text = match
      ? `This fits in “${match.title}” (${KIND_LABEL[match.kind]}), so I'd update that item rather than add a copy. I found no other item that says something different. Check the draft and approve it, or tell me what to change.`
      : `Nothing in the brain covers this yet, so I'd add a new Fact, “${title}”. No conflicts found. Check the draft and approve it, or tell me what to change.`
    mockMessages = [...mockMessages, { id: `m-${Date.now()}`, changeId, role: "ollie", text, createdAt: now() }]
    mockChanges = mockChanges.map((c) => (c.id === changeId ? { ...c, plan, summary: plan.summary, replyDue: false } : c))
    emit()
  }, 900)
}

const clipTitle = (text: string) => {
  const first = text.replace(/\s+/g, " ").trim()
  return first.length <= 48 ? first : `${first.slice(0, 47)}…`
}

let workspacePromise: Promise<string | null> | null = null
export async function workspaceId(): Promise<string | null> {
  const client = getClient()
  if (!client) return null
  if (!workspacePromise) {
    workspacePromise = Promise.resolve(
      client.from("workspaces").select("id").order("created_at").limit(1).maybeSingle(),
    ).then(({ data }) => data?.id ?? null)
    workspacePromise.catch(() => {
      workspacePromise = null
    })
  }
  return workspacePromise
}

// --- hooks ------------------------------------------------------------------------------------

export function useBrainItems(): BrainItem[] | null {
  const mock = useMock(readItems)
  const { rows, loading } = useLiveRows("brain_items")
  const live = React.useMemo(() => rows.map(mapItem).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [rows])
  if (!getClient()) return mock
  return loading ? null : live
}

export function useBrainChanges(): BrainChange[] | null {
  const mock = useMock(readChanges)
  const { rows, loading } = useLiveRows("brain_changes")
  const live = React.useMemo(() => rows.map(mapChange).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [rows])
  if (!getClient()) return mock
  return loading ? null : live
}

/** The chat behind one change, oldest first, live. */
export function useBrainMessages(changeId: string | null): BrainMessage[] {
  const mock = useMock(readMessages)
  const { rows } = useLiveRows("brain_messages")
  const live = React.useMemo(() => rows.map(mapMessage), [rows])
  const all = getClient() ? live : mock
  return React.useMemo(
    () => (changeId ? all.filter((m) => m.changeId === changeId).sort((a, b) => a.createdAt.localeCompare(b.createdAt)) : []),
    [all, changeId],
  )
}

/** Opens a chat with Ollie. Returns the change id the chat belongs to. */
export async function startChat(text: string, itemIds: string[] = []): Promise<{ ok: boolean; id?: string; error?: string }> {
  const message = text.trim()
  if (message.length < 2) return { ok: false, error: "Write a message." }
  if (message.length > 8000) return { ok: false, error: "Keep a message under 8,000 characters." }
  const client = getClient()
  if (!client) {
    const id = `ch-${Date.now()}`
    mockChanges = [{ id, kind: "edit", request: message, context: { itemIds }, requestedBy: "you", status: "chatting", plan: null, summary: "", error: "", createdAt: now(), replyDue: true }, ...mockChanges]
    mockMessages = [...mockMessages, { id: `m-${Date.now()}`, changeId: id, role: "you", text: message, createdAt: now() }]
    emit()
    mockOllie(id)
    return { ok: true, id }
  }
  const ws = await workspaceId()
  if (!ws) return { ok: false, error: "No active project found." }
  const { data, error } = await client.rpc("brain_chat_start", { ws, message, item_ids: itemIds })
  return error ? { ok: false, error: error.message } : { ok: true, id: data as string }
}

/** One more message in a chat; a proposed plan goes back to Ollie to revise. */
export async function sendChat(changeId: string, text: string): Promise<{ ok: boolean; error?: string }> {
  const message = text.trim()
  if (message.length === 0) return { ok: false, error: "Write a message." }
  const client = getClient()
  if (!client) {
    mockMessages = [...mockMessages, { id: `m-${Date.now()}`, changeId, role: "you", text: message, createdAt: now() }]
    mockChanges = mockChanges.map((c) => (c.id === changeId ? { ...c, status: "chatting", replyDue: true } : c))
    emit()
    mockOllie(changeId)
    return { ok: true }
  }
  const { error } = await client.rpc("brain_chat_send", { change_id: changeId, message })
  return error ? { ok: false, error: error.message } : { ok: true }
}

export async function loadRevisions(itemId: string): Promise<BrainRevision[]> {
  const client = getClient()
  if (!client) {
    const item = mockItems.find((i) => i.id === itemId)
    return item ? [{ version: item.version, title: item.title, body: item.body, status: item.status, createdBy: item.createdBy, createdAt: item.updatedAt }] : []
  }
  const { data } = await client
    .from("brain_revisions")
    .select("version, title, body, status, created_by, created_at")
    .eq("item_id", itemId)
    .order("version", { ascending: false })
    .limit(20)
  return (data ?? []).map((r) => ({ version: r.version, title: r.title, body: r.body, status: r.status, createdBy: r.created_by ?? "", createdAt: r.created_at }))
}

/** What an agent would get for this query: the same search and token budget the worker uses. */
export async function previewRetrieval(query: string, budget = DEFAULT_BUDGET_TOKENS): Promise<{ hits: BrainHit[]; error?: string }> {
  const client = getClient()
  if (!client) {
    const words = query.toLowerCase().split(/\W+/).filter((w) => w.length >= 3)
    const hits: BrainHit[] = mockItems
      .filter((i) => i.status === "active")
      .flatMap((item) =>
        chunkItem(item.title, item.body).map((chunk) => ({
          chunkId: `${item.id}-${chunk.ord}`,
          itemId: item.id,
          kind: item.kind,
          title: item.title,
          heading: chunk.heading,
          content: chunk.content,
          tokens: chunk.tokens,
          rank: words.filter((w) => `${chunk.heading} ${chunk.content}`.toLowerCase().includes(w)).length,
        })),
      )
      .filter((hit) => hit.rank > 0)
      .sort((a, b) => b.rank - a.rank)
    return { hits: packHits(hits, budget) }
  }
  const ws = await workspaceId()
  if (!ws) return { hits: [], error: "No active project found." }
  const { data, error } = await client.rpc("brain_search", { ws, q: query, max_rows: 12 })
  if (error) return { hits: [], error: error.message }
  const hits: BrainHit[] = (data ?? []).map((r) => ({
    chunkId: r.chunk_id,
    itemId: r.item_id,
    kind: asKind(r.kind),
    title: r.title,
    heading: r.heading,
    content: r.content,
    tokens: r.tokens,
    rank: r.rank,
  }))
  return { hits: packHits(hits, budget) }
}

// --- requests ---------------------------------------------------------------------------------

export async function requestChange(
  kind: "edit" | "lesson" | "brand",
  request: string,
  context: Record<string, unknown> = {},
): Promise<{ ok: boolean; error?: string }> {
  const problem = requestProblem(request)
  if (problem) return { ok: false, error: problem }
  const client = getClient()
  if (!client) {
    const change: BrainChange = { id: `ch-${Date.now()}`, kind, request: request.trim(), context, requestedBy: "you", status: "pending", plan: null, summary: "", error: "", createdAt: now(), replyDue: false }
    mockChanges = [change, ...mockChanges]
    emit()
    return { ok: true }
  }
  const ws = await workspaceId()
  if (!ws) return { ok: false, error: "No active project found." }
  const { error } = await client.from("brain_changes").insert({
    workspace_id: ws,
    kind,
    request: request.trim(),
    context: context as never,
    requested_by: "you",
  })
  return error ? { ok: false, error: error.message } : { ok: true }
}

/** Approve or reject Ollie's plan. Approving hands it to the worker, which applies it in one go. */
export async function decideChange(id: string, approve: boolean): Promise<{ ok: boolean; error?: string }> {
  const client = getClient()
  if (!client) {
    const change = mockChanges.find((c) => c.id === id)
    if (!change || (approve ? !canApproveDraft(change) : change.status !== "proposed" && change.status !== "chatting")) return { ok: false, error: "Only a proposed plan can be decided." }
    if (!approve) {
      mockChanges = mockChanges.map((c) => (c.id === id ? { ...c, status: "rejected" } : c))
    } else {
      // The demo applies the plan at once, as the worker would.
      for (const op of change.plan?.ops ?? []) {
        if (op.op === "create") mockItems = [mi(`b-${Date.now()}`, op.kind, op.title, op.body, { appliesTo: op.appliesTo, createdBy: "you (via Ollie)", updatedAt: now() }), ...mockItems]
        if (op.op === "update") mockItems = mockItems.map((i) => (i.id === op.itemId ? { ...i, title: op.title, body: op.body, version: i.version + 1, updatedAt: now() } : i))
        if (op.op === "archive") mockItems = mockItems.map((i) => (i.id === op.itemId ? { ...i, status: "archived", version: i.version + 1 } : i))
      }
      mockChanges = mockChanges.map((c) => (c.id === id ? { ...c, status: "applied" } : c))
    }
    emit()
    return { ok: true }
  }
  const { error } = await client.rpc("decide_brain_change", { change_id: id, approve })
  return error ? { ok: false, error: error.message } : { ok: true }
}
