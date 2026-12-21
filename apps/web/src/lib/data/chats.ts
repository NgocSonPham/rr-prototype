"use client"

// Chat data for the Chats list and the workspace chat: reads from Supabase
// (`chats`, `chat_participants`, `messages`) and writes straight back to it, so
// a sent message, a reaction, a reply or a soft delete survives a reload and
// shows up in another browser. Mock mode keeps the prototype's in-memory data.

import * as React from "react"
import type { Json, Row } from "@rr/db"
import { getClient } from "./client"
import { mapChat } from "./mappers"
import { subscribeToTable } from "./realtime"
import { CAMPAIGN_FILES_BUCKET } from "./campaigns-files"
import { splitReasoning } from "@rr/agents/reasoning"
import { AGENTS, type AgentId } from "../mock"
import type { Chat } from "./types"

/** One chat message, mapped to what the message components render. */
export type ChatMessage = {
  id: string
  sender: string
  kind: string
  body: string
  replyTo: string | null
  /** Emoji the message carries, one entry per distinct reaction. */
  reactions: string[]
  deleted: boolean
  createdAt: string
  /** Files the owner attached (private Storage paths). */
  attachments: ChatAttachment[]
  /** The agent's reasoning (<think>), shown folded above the reply; null when none. */
  reasoning: string | null
  reasoningMs: number | null
}

export type ChatAttachment = { name: string; path: string; mime: string; size: number }

export function attachmentsOf(value: Json | null | undefined): ChatAttachment[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((a) => {
    if (typeof a !== "object" || a === null || Array.isArray(a)) return []
    const r = a as Record<string, Json | undefined>
    return typeof r.path === "string" && typeof r.name === "string"
      ? [{ name: r.name, path: r.path, mime: typeof r.mime === "string" ? r.mime : "", size: typeof r.size === "number" ? r.size : 0 }]
      : []
  })
}

/** Where a chat attachment is stored: `<workspace>/chat/<chat>/<time>-<safe name>`. */
export function chatAttachmentPath(workspaceId: string, chatId: string, fileName: string, now = Date.now()): string {
  const safe = fileName.normalize("NFKD").replace(/\p{M}+/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D").replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "").slice(-80) || "file"
  return `${workspaceId}/chat/${chatId}/${now}-${safe}`
}

/** Files over this size are refused before upload. */
export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024

/** `null` on success, a human-readable message when a write failed. */
export type ChatWriteError = string | null

/** The prototype's participant order, so a live chat reads like the mock one. */
const PARTICIPANT_ORDER: AgentId[] = ["chief", "scout", "ollie", "inky", "bea", "zip", "coco"]

/**
 * `messages.reactions` (jsonb) → emoji list. Accepts the map we write
 * (`{"👍": 1}`), a plain array (`["👍"]`) and anything malformed (→ `[]`).
 */
export function reactionsOf(value: Json | null | undefined): string[] {
  if (Array.isArray(value)) return value.filter((x): x is string => typeof x === "string")
  if (typeof value === "object" && value !== null) {
    return Object.entries(value)
      .filter(([, count]) => count === true || (typeof count === "number" && count > 0))
      .map(([emoji]) => emoji)
  }
  return []
}

/** A `messages` row → the shape the chat view renders. */
export function mapChatMessage(row: Row<"messages">): ChatMessage {
  // Older replies still carry <think> in the body: split them on read.
  const split = row.sender !== "you" && row.kind === "message" ? splitReasoning(row.body ?? "") : { body: row.body ?? "", reasoning: null }
  return {
    id: row.id,
    sender: row.sender,
    kind: row.kind,
    body: split.body,
    reasoning: row.reasoning ?? split.reasoning,
    reasoningMs: row.reasoning_ms ?? null,
    replyTo: row.reply_to,
    reactions: reactionsOf(row.reactions),
    deleted: row.deleted_at !== null,
    createdAt: row.created_at,
    attachments: attachmentsOf(row.attachments),
  }
}

/**
 * The chats list, newest first. Empty until the first fetch, so the workspace
 * never opens a mock chat id while the live rows are on their way.
 */
export function useChatList(): Chat[] {
  const client = getClient()
  const [chats, setChats] = React.useState<Chat[]>([])

  React.useEffect(() => {
    if (!client) return
    let active = true
    void (async () => {
      const { data } = await client.from("chats").select("*").order("updated_at", { ascending: false })
      if (active && data) setChats(data.map(mapChat))
    })()
    return () => {
      active = false
    }
  }, [client])

  return chats
}

/** How often an open chat refreshes when the realtime socket is not delivering. */
const CHAT_REFRESH_MS = 10_000

/** Fallback refresh for the participants bar if a realtime event is dropped. */
const PARTICIPANTS_REFRESH_MS = 10_000

/**
 * One chat's messages, oldest first. Realtime is the fast path (another
 * browser's send, reaction, reply or delete arrives in well under a second);
 * a slow refresh covers a socket that dropped, so the chat still catches up
 * inside the demo's 2 s window.
 */
export function useChatMessages(chatId: string | null): ChatMessage[] {
  const client = getClient()
  const [rows, setRows] = React.useState<Row<"messages">[]>([])

  const load = React.useCallback(async (): Promise<void> => {
    if (!client || !chatId) return
    const { data } = await client.from("messages").select("*").eq("chat_id", chatId).order("created_at", { ascending: true })
    if (data) {
      setRows(data)
      // A reply that landed while another tab was open still stops the dots.
      for (const row of data) clearTypingForRow(chatId, row)
    }
  }, [client, chatId])

  React.useEffect(() => {
    if (!client || !chatId) return
    let active = true
    const kick = window.setTimeout(() => void load(), 0)
    const unsubscribe = subscribeToTable(client, "messages", (event, row) => {
      if (!active) return
      if (event === "DELETE") {
        setRows((prev) => prev.filter((r) => r.id !== row.id))
        return
      }
      if (row.chat_id !== chatId) return
      if (event === "INSERT") clearTypingForRow(chatId, row)
      setRows((prev) => (prev.some((r) => r.id === row.id) ? prev.map((r) => (r.id === row.id ? row : r)) : [...prev, row]))
    })
    const timer = window.setInterval(() => void load(), CHAT_REFRESH_MS)
    return () => {
      active = false
      window.clearTimeout(kick)
      unsubscribe()
      window.clearInterval(timer)
    }
  }, [client, chatId, load])

  return React.useMemo(
    () =>
      chatId
        ? rows
            .filter((row) => row.chat_id === chatId)
            .map(mapChatMessage)
            .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        : [],
    [rows, chatId],
  )
}

/** The agents in one chat, in the prototype's order. Live via realtime so an
 * agent added in another tab (or by an @mention) appears without a reload. */
export function useChatParticipants(chatId: string | null): AgentId[] {
  const client = getClient()
  const [ids, setIds] = React.useState<AgentId[]>([])

  const load = React.useCallback(async (): Promise<void> => {
    if (!client || !chatId) return
    const { data } = await client.from("chat_participants").select("agent_id").eq("chat_id", chatId)
    if (!data) return
    const found = data.map((row) => row.agent_id as AgentId)
    found.sort((a, b) => PARTICIPANT_ORDER.indexOf(a) - PARTICIPANT_ORDER.indexOf(b))
    setIds(found)
  }, [client, chatId])

  React.useEffect(() => {
    if (!client || !chatId) return
    let active = true
    const kick = window.setTimeout(() => void load(), 0)
    const unsubscribe = subscribeToTable(client, "chat_participants", (_event, row) => {
      if (active && row.chat_id === chatId) void load()
    })
    const timer = window.setInterval(() => void load(), PARTICIPANTS_REFRESH_MS)
    return () => {
      active = false
      window.clearTimeout(kick)
      unsubscribe()
      window.clearInterval(timer)
    }
  }, [client, chatId, load])

  return ids
}

/* ---------------- Typing state ---------------- */

/** How long the typing dots stay if no reply lands; every live progress step refreshes it (#133). */
const TYPING_TTL_MS = 300_000

type TypingEntry = { since: number; until: number }
const TYPING_STORE_KEY = "rr.chat-typing.v1"

/** Kept in sessionStorage too, so a reload while an agent is still working keeps the dots (and the timer). */
function loadTyping(): Map<string, Map<AgentId, TypingEntry>> {
  const map = new Map<string, Map<AgentId, TypingEntry>>()
  if (typeof window === "undefined") return map
  try {
    const raw = window.sessionStorage.getItem(TYPING_STORE_KEY)
    const data = raw ? (JSON.parse(raw) as Record<string, Record<string, TypingEntry>>) : {}
    const now = Date.now()
    for (const [chatId, agents] of Object.entries(data)) {
      const live = Object.entries(agents).filter(([, e]) => typeof e?.until === "number" && e.until > now)
      if (live.length > 0) map.set(chatId, new Map(live.map(([a, e]) => [a as AgentId, { since: e.since, until: e.until }])))
    }
  } catch {
    // Unreadable storage: start empty.
  }
  return map
}

function saveTyping(): void {
  if (typeof window === "undefined") return
  try {
    const data: Record<string, Record<string, TypingEntry>> = {}
    for (const [chatId, agents] of typingByChat) data[chatId] = Object.fromEntries(agents)
    window.sessionStorage.setItem(TYPING_STORE_KEY, JSON.stringify(data))
  } catch {
    // Storage full or blocked: the dots just won't survive a reload.
  }
}

const typingByChat = loadTyping()
const typingListeners = new Set<() => void>()
let typingVersion = 0

function emitTyping(): void {
  typingVersion += 1
  saveTyping()
  for (const listener of typingListeners) listener()
}

function expireTyping(): void {
  const now = Date.now()
  let changed = false
  for (const [chatId, agents] of typingByChat) {
    for (const [agentId, entry] of agents) {
      if (entry.until <= now) {
        agents.delete(agentId)
        changed = true
      }
    }
    if (agents.size === 0) typingByChat.delete(chatId)
  }
  if (changed) emitTyping()
}

/** Show "<agent> is typing…" until the reply arrives or the TTL runs out. */
export function markChatAgentTyping(chatId: string, agentId: AgentId): void {
  let agents = typingByChat.get(chatId)
  if (!agents) {
    agents = new Map()
    typingByChat.set(chatId, agents)
  }
  const now = Date.now()
  // A progress step refreshes the deadline but keeps the original start for the timer.
  agents.set(agentId, { since: agents.get(agentId)?.since ?? now, until: now + TYPING_TTL_MS })
  emitTyping()
}

/** When the dots for this agent started (for the elapsed timer), or null. */
export function chatTypingSince(chatId: string, agentId: AgentId): number | null {
  return typingByChat.get(chatId)?.get(agentId)?.since ?? null
}

/** Stop the dots when a real message from that agent arrives (newer than the mark). */
export function clearChatAgentTyping(chatId: string, agentId: string, createdAt?: string): void {
  const agents = typingByChat.get(chatId)
  const entry = agents?.get(agentId as AgentId)
  if (!agents || !entry) return
  if (createdAt && Date.parse(createdAt) < entry.since) return
  agents.delete(agentId as AgentId)
  if (agents.size === 0) typingByChat.delete(chatId)
  emitTyping()
}

function clearTypingForRow(chatId: string, row: Row<"messages">): void {
  if (row.sender !== "you" && row.kind === "message") clearChatAgentTyping(chatId, row.sender, row.created_at)
}

function subscribeTyping(listener: () => void): () => void {
  typingListeners.add(listener)
  return () => {
    typingListeners.delete(listener)
  }
}

const EMPTY_TYPING: AgentId[] = []
let typingSnapshot: { version: number; chatId: string; ids: AgentId[] } = {
  version: -1,
  chatId: "",
  ids: EMPTY_TYPING,
}

/** The same array until the typing state changes, so React can compare it. */
function typingIds(chatId: string): AgentId[] {
  if (typingSnapshot.version === typingVersion && typingSnapshot.chatId === chatId) return typingSnapshot.ids
  const agents = typingByChat.get(chatId)
  const now = Date.now()
  const ids = agents
    ? [...agents.entries()]
        .filter(([, entry]) => entry.until > now)
        .map(([agentId]) => agentId)
        .sort((a, b) => PARTICIPANT_ORDER.indexOf(a) - PARTICIPANT_ORDER.indexOf(b))
    : EMPTY_TYPING
  typingSnapshot = { version: typingVersion, chatId, ids }
  return ids
}

/** The agents currently typing in this chat, in the prototype's order. */
export function useChatTyping(chatId: string): AgentId[] {
  React.useEffect(() => {
    const timer = window.setInterval(expireTyping, 1000)
    return () => window.clearInterval(timer)
  }, [])
  return React.useSyncExternalStore(
    subscribeTyping,
    () => typingIds(chatId),
    () => EMPTY_TYPING,
  )
}

/** The demo workspace's id, looked up once (RLS scopes every write to it). */
let workspaceId: Promise<string | null> | undefined
function demoWorkspaceId(client: NonNullable<ReturnType<typeof getClient>>): Promise<string | null> {
  if (workspaceId) return workspaceId
  const lookup = (async () => {
    const { data } = await client.from("workspaces").select("id").order("created_at").limit(1).maybeSingle()
    return data?.id ?? null
  })()
  workspaceId = lookup
  // Do not cache a miss: the workspace may not be seeded yet on a first run.
  void lookup.then((id) => {
    if (!id) workspaceId = undefined
  })
  return lookup
}

function errorOf(error: { message: string } | null): ChatWriteError {
  return error ? error.message : null
}

/**
 * The agent ids mentioned in a message (`@Inky`, `@inky`, `@ChiefofStaff`), in
 * the crew's order. One agent counts once even when mentioned twice.
 */
export function mentionsIn(text: string): AgentId[] {
  const found = new Set<AgentId>()
  const mention = /@([a-z0-9]+)/gi
  let match: RegExpExecArray | null
  while ((match = mention.exec(text)) !== null) {
    const token = match[1].toLowerCase()
    const agent = AGENTS.find(
      (a) => a.id === token || a.name.replace(/\s+/g, "").toLowerCase().startsWith(token),
    )
    if (agent) found.add(agent.id)
  }
  return AGENTS.filter((a) => found.has(a.id)).map((a) => a.id)
}

type EnsureChatAgentRpc = (
  fn: "ensure_chat_agent",
  args: { p_chat_id: string; p_agent_id: string; p_message_id: string | null },
) => Promise<{ data: { status?: string; message?: string } | null; error: { message: string } | null }>

/**
 * Add an agent to a chat (the participants bar or an @mention). The RPC inserts
 * `chat_participants`, posts the joined line once and queues one `chat_reply`
 * job — the ledger row makes two tabs safe. Returns a message on failure.
 */
export async function addChatAgent(
  chatId: string,
  agentId: AgentId,
  messageId?: string | null,
): Promise<ChatWriteError> {
  const client = getClient()
  if (!client) return null
  const rpc = client.rpc.bind(client) as unknown as EnsureChatAgentRpc
  const { data, error } = await rpc("ensure_chat_agent", {
    p_chat_id: chatId,
    p_agent_id: agentId,
    p_message_id: messageId ?? null,
  })
  if (error) return error.message
  const status = data?.status ?? "unknown"
  if (status === "queued") {
    markChatAgentTyping(chatId, agentId)
    return null
  }
  // Another tab already asked for this exact reply: it will arrive there.
  if (status === "already_queued") return null
  if (status === "not_found") return "That chat no longer exists."
  if (status === "unknown_agent") return "That agent is not in this workspace."
  return data?.message ?? `Could not add the agent (${status}).`
}

/** A short chat title from the first line of the goal ("New chat" when empty). */
export function chatTitleFrom(text: string, max = 60): string {
  const flat = text.replace(/\s+/g, " ").trim()
  if (!flat) return "New chat"
  return flat.length <= max ? flat : `${flat.slice(0, max - 1)}…`
}

/**
 * Start a real chat from Home (#87): a `chats` row for the workspace with Chief
 * as a participant, the user's message, and one `chat_reply` job for the
 * worker. The participant is inserted first, so `ensure_chat_agent` queues the
 * reply without posting a "joined" line in a chat that starts with Chief.
 * Selects the new chat; the caller opens `#workspace`.
 */
export async function createChat(
  text: string,
  /** A chat started from a campaign page belongs to it; `select: false` leaves the main chat as it is. */
  options: { campaignId?: string | null; select?: boolean; context?: Json | null } = {},
): Promise<{ chatId: string | null; error: ChatWriteError }> {
  const client = getClient()
  if (!client) return { chatId: null, error: null }
  const ws = await demoWorkspaceId(client)
  if (!ws) return { chatId: null, error: "No workspace to start the chat in." }

  const { data: chat, error: chatError } = await client
    .from("chats")
    .insert({ workspace_id: ws, title: chatTitleFrom(text), preview: text, campaign_id: options.campaignId ?? null })
    .select("id")
    .single()
  if (chatError || !chat) return { chatId: null, error: chatError?.message ?? "Could not start the chat." }

  const { error: participantError } = await client
    .from("chat_participants")
    .insert({ workspace_id: ws, chat_id: chat.id, agent_id: "chief" })
  if (participantError) return { chatId: chat.id, error: participantError.message }

  const { data: message, error: messageError } = await client
    .from("messages")
    .insert({ workspace_id: ws, chat_id: chat.id, sender: "you", kind: "message", body: text, context: options.context ?? null })
    .select("id")
    .single()
  if (messageError || !message) return { chatId: chat.id, error: messageError?.message ?? "Could not send the message." }

  const replyError = await addChatAgent(chat.id, "chief", message.id)
  if (replyError) return { chatId: chat.id, error: replyError }
  if (options.select !== false) selectChat(chat.id)
  return { chatId: chat.id, error: null }
}

/** Agents a sent message queues: the ones asked explicitly first, then the @mentions, once each. */
export function agentsToAsk(text: string, ask: AgentId[] = []): AgentId[] {
  return [...new Set([...ask, ...mentionsIn(text)])]
}

/** The same text sent to the same chat this soon again is a double click or a lag re-press. */
export const DUPLICATE_SEND_MS = 10_000
const recentSends = new Map<string, number>()

/**
 * True when `text` was already sent to `chatId` less than 10 s ago (and
 * remembers this send otherwise): the second press of a laggy Send button
 * must not post a second message or start a second agent turn.
 */
export function isDuplicateSend(chatId: string, text: string, now = Date.now()): boolean {
  const key = `${chatId}\n${text.trim()}`
  for (const [k, at] of recentSends) if (now - at >= DUPLICATE_SEND_MS) recentSends.delete(k)
  const last = recentSends.get(key)
  if (last !== undefined && now - last < DUPLICATE_SEND_MS) return true
  recentSends.set(key, now)
  return false
}

/** The server refuses the same text in the same chat within 10 s (migration 20261211050000). */
export const DUPLICATE_MESSAGE_ERROR = "duplicate_message"

/**
 * Send a message in a chat. `replyTo` is the id of the message being replied to.
 * Mentioned agents join the chat and get a `chat_reply` job for this message.
 * Also bumps the chat's preview and timestamp so the list reflects the message.
 */
export async function sendChatMessage(
  chatId: string,
  text: string,
  replyTo?: string | null,
  /** Agents that must answer even without an @mention, e.g. Chief for a Brief answer. */
  ask: AgentId[] = [],
  /** What the owner was looking at (the campaign chat panel), for Chief. */
  context: Json | null = null,
  /** Files attached in the composer: uploaded first; a failed upload sends nothing. */
  files: File[] = [],
): Promise<ChatWriteError> {
  const client = getClient()
  if (!client) return null
  if (isDuplicateSend(chatId, [text, ...files.map((f) => `${f.name}:${f.size}`)].join("\n"))) return null
  const ws = await demoWorkspaceId(client)
  if (!ws) return "No workspace to send the message to."
  const attachments: ChatAttachment[] = []
  for (const f of files) {
    if (f.size > MAX_ATTACHMENT_BYTES) return `${f.name} is too big (over 20 MB).`
    const path = chatAttachmentPath(ws, chatId, f.name)
    const { error: uploadError } = await client.storage.from(CAMPAIGN_FILES_BUCKET).upload(path, f, { contentType: f.type || "application/octet-stream" })
    if (uploadError) return `Could not upload ${f.name}: ${uploadError.message}. Your message was not sent.`
    attachments.push({ name: f.name, path, mime: f.type, size: f.size })
  }
  const { data, error } = await client
    .from("messages")
    .insert({
      workspace_id: ws,
      chat_id: chatId,
      sender: "you",
      kind: "message",
      body: text,
      reply_to: replyTo ?? null,
      ...(context ? { context } : {}),
      ...(attachments.length > 0 ? { attachments: attachments as unknown as Json } : {}),
    })
    .select("id")
    .single()
  // Already sent (another tab or a retry): the first send queued the agents.
  if (error) return error.message.includes(DUPLICATE_MESSAGE_ERROR) ? null : error.message
  // Refresh the list preview, but keep the seeded order: `updated_at` is the
  // demo's fixed timeline, and bumping it to `now` would jump the chat up the
  // list (and rewrite its "Today"/"Yesterday" label) on the next load.
  void client.from("chats").update({ preview: text }).eq("id", chatId)
  for (const agentId of agentsToAsk(text, ask)) {
    const mentionError = await addChatAgent(chatId, agentId, data?.id ?? null)
    if (mentionError) return mentionError
  }
  return null
}

/** Replace a message's reactions with `emojis` (one count each). */
export async function saveChatReactions(messageId: string, emojis: string[]): Promise<ChatWriteError> {
  const client = getClient()
  if (!client) return null
  const reactions = Object.fromEntries(emojis.map((emoji) => [emoji, 1])) as Json
  const { error } = await client.from("messages").update({ reactions }).eq("id", messageId)
  return errorOf(error)
}

/** Soft delete a message (`deleted_at`), or clear it to undo. */
export async function setChatMessageDeleted(messageId: string, deleted: boolean): Promise<ChatWriteError> {
  const client = getClient()
  if (!client) return null
  const { error } = await client
    .from("messages")
    .update({ deleted_at: deleted ? new Date().toISOString() : null })
    .eq("id", messageId)
  return errorOf(error)
}

/** The chat the workspace shows. Kept across reloads so #workspace reopens it. */
const SELECTED_KEY = "rr-chat"
let selectedId: string | null | undefined
const listeners = new Set<() => void>()

function readSelected(): string | null {
  if (selectedId === undefined) {
    try {
      selectedId = window.localStorage.getItem(SELECTED_KEY)
    } catch {
      selectedId = null
    }
  }
  return selectedId
}

export function selectChat(id: string): void {
  selectedId = id
  try {
    window.localStorage.setItem(SELECTED_KEY, id)
  } catch {
    // Private mode: the selection still holds for this page.
  }
  for (const listener of listeners) listener()
}

function subscribeSelected(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The selected chat id, or `null` before one is picked (falls back to the newest chat). */
export function useSelectedChatId(): string | null {
  return React.useSyncExternalStore(subscribeSelected, readSelected, () => null)
}

/**
 * The first of these chats where an agent is typing in this tab, or null: the
 * moment between sending and the worker's first step, which no server event
 * covers yet (the campaign lock reads it, Sonny 12/2026).
 */
export function useTypingInChats(chatIds: string[]): string | null {
  const key = chatIds.join(",")
  React.useEffect(() => {
    const timer = window.setInterval(expireTyping, 1000)
    return () => window.clearInterval(timer)
  }, [])
  return React.useSyncExternalStore(
    subscribeTyping,
    () => {
      if (!key) return null
      const now = Date.now()
      for (const id of key.split(",")) {
        const agents = typingByChat.get(id)
        if (agents && [...agents.values()].some((entry) => entry.until > now)) return id
      }
      return null
    },
    () => null,
  )
}

/** No worker check-in for this long: the crew is offline and replies wait. */
export const CREW_OFFLINE_MS = 30_000

/** True when a worker checked in within 30 s of `now` (null: unknown, e.g. the mock). */
export function crewOnline(seenAt: readonly (string | null)[], now = Date.now()): boolean | null {
  const times = seenAt.map((t) => (t ? Date.parse(t) : NaN)).filter((t) => !Number.isNaN(t))
  if (times.length === 0) return false
  return now - Math.max(...times) < CREW_OFFLINE_MS
}

/** Polls the worker heartbeat every 15 s; null until known or without a database. */
export function useCrewOnline(): boolean | null {
  const [online, setOnline] = React.useState<boolean | null>(null)
  React.useEffect(() => {
    const client = getClient()
    if (!client) return
    let alive = true
    const check = async () => {
      const { data, error } = await (client.from as unknown as (t: string) => { select: (c: string) => Promise<{ data: { seen_at: string }[] | null; error: unknown }> })("worker_heartbeats").select("seen_at")
      if (!alive) return
      setOnline(error ? null : crewOnline((data ?? []).map((r) => r.seen_at)))
    }
    void check()
    const timer = setInterval(() => void check(), 15_000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [])
  return online
}
