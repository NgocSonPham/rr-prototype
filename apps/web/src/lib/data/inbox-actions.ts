"use client"

// What the Inbox cards do when the user picks Approve, Answer or Request
// changes (#62).
//
// A decision is one call to the `inbox_decide` security-definer RPC. The RPC
// records the decision once and queues exactly one worker job; the worker is
// the only place that runs the decision (publish through ToolRuntime.approve,
// resume the task, start dependents, or queue a revision turn). That is why
// this file no longer writes `inbox_items.status` itself: the item stays open
// until the worker has actually done the work, and a second click returns
// `already_decided` (nothing new is queued).
//
// In mock mode there is no database; the view still drops the card so the demo
// keeps working without Supabase.

import type { Json } from "@rr/db"
import type { InboxItem } from "../campaign"
import { getClient } from "./client"
import { decideContentItem } from "./content-items"
import { parseSpacing, withShareRejected, withShareSchedule } from "./share-schedule"

export type InboxDecision = "approve" | "answer" | "request_changes" | "retry"

export type InboxDecisionInput = {
  decision: InboxDecision
  /** The answer, or the change request. Required for answer/request_changes. */
  note?: string
}

export type DecisionResult = {
  ok: boolean
  /** False when there is no database (mock data), so the view only updates locally. */
  persisted: boolean
  /** The RPC's answer: queued, already_decided, already_resolved, ... */
  status?: string
  error?: string
}

// `inbox_decide` is added by the #62 migration; the generated @rr/db types are
// refreshed separately, so the call is typed narrowly here.
type DecideRpc = (
  fn: "inbox_decide",
  args: { p_id: string; p_decision: InboxDecision; p_note: string | null },
) => Promise<{ data: { status?: string } | null; error: { message: string } | null }>

async function decide(item: InboxItem, input: InboxDecisionInput): Promise<DecisionResult> {
  const client = getClient()
  if (!client) return { ok: true, persisted: false }

  // Keep the call on the client: a detached `const rpc = client.rpc` loses its
  // `this` and supabase-js throws before it sends anything.
  const { data, error } = await (client.rpc as unknown as DecideRpc)("inbox_decide", {
    p_id: item.id,
    p_decision: input.decision,
    p_note: input.note ?? null,
  })
  if (error) return { ok: false, persisted: false, error: error.message }

  const status = data?.status ?? "unknown"
  const ok =
    status === "queued" || status === "already_decided" || status === "already_resolved"
  if (!ok) {
    return {
      ok: false,
      persisted: true,
      status,
      error: status === "needs_image" ? "This post has no image yet: generate it before approving." : `The Inbox item could not be decided (${status}).`,
    }
  }
  return { ok: true, persisted: true, status }
}

/**
 * Approve an Inbox item. Questions require an explicit answer.
 */
export async function approveInboxItem(item: InboxItem): Promise<DecisionResult> {
  if (item.kind === "question") {
    return { ok: false, persisted: getClient() !== null, error: "Choose or write an answer." }
  }
  if (item.reply) return await decideReply(item, "approve")
  if (item.profile) return await decideProfile(item.profile.contentItemId, "approve")
  return await decide(item, { decision: "approve" })
}

/**
 * A profile kit's card is decided on its content item (`content_item_decide`),
 * which also closes the card; the inbox RPC would run no tool for it.
 */
async function decideProfile(contentItemId: string, decision: "approve" | "request_changes", note?: string): Promise<DecisionResult> {
  const persisted = getClient() !== null
  const r = await decideContentItem(contentItemId, decision, note)
  return r.ok
    ? { ok: true, persisted, status: r.status }
    : { ok: false, persisted, status: r.status, error: r.error ?? `The profile kit could not be decided (${r.status}).` }
}

// `inbox_reply_decide` comes from the #125 migration (not in the generated types yet).
type ReplyRpc = (
  fn: "inbox_reply_decide",
  args: { p_id: string; p_decision: "approve" | "reject"; p_text: string | null },
) => Promise<{ data: { status?: string } | null; error: { message: string } | null }>

async function decideReply(
  item: InboxItem,
  decision: "approve" | "reject",
  text?: string,
): Promise<DecisionResult> {
  const client = getClient()
  if (!client) return { ok: true, persisted: false }
  const { data, error } = await (client.rpc as unknown as ReplyRpc)("inbox_reply_decide", {
    p_id: item.id,
    p_decision: decision,
    p_text: text ?? null,
  })
  if (error) return { ok: false, persisted: false, error: error.message }
  const status = data?.status ?? "unknown"
  const ok = ["queued", "already_decided", "already_resolved", "rejected"].includes(status)
  return ok
    ? { ok: true, persisted: true, status }
    : { ok: false, persisted: true, status, error: `The reply could not be decided (${status}).` }
}

/** Send a comment reply approval with Sonny's edited text (#125). */
export async function approveReplyWithText(item: InboxItem, text: string): Promise<DecisionResult> {
  const edited = text.trim()
  if (edited === "") return { ok: false, persisted: getClient() !== null, error: "Write the reply." }
  return await decideReply(item, "approve", edited)
}

/** Reject a comment reply approval: nothing is sent and the comment is ignored (#125). */
export async function rejectReply(item: InboxItem): Promise<DecisionResult> {
  return await decideReply(item, "reject")
}

/**
 * Send the chosen option or typed answer with the resumed task turn.
 */
export async function answerInboxItem(
  item: InboxItem,
  answer: string,
): Promise<DecisionResult> {
  const text = answer.trim()
  if (text === "") {
    return { ok: false, persisted: getClient() !== null, error: "Write an answer." }
  }
  const result = await decide(item, { decision: "answer", note: text })
  // No task waits for this answer (e.g. "Brand kit ready to review"): nothing would close the card, so close it here.
  if (result.ok && !item.task) return await dismissInboxItem(item)
  return result
}

/**
 * Try a failed step again (#151). The worker puts the task back to its author
 * for a fresh turn; the card leaves the list and the step runs once more.
 */
export async function retryInboxItem(item: InboxItem): Promise<DecisionResult> {
  if (item.kind !== "failed") {
    return { ok: false, persisted: getClient() !== null, error: "Only a failed step can be tried again." }
  }
  return await decide(item, { decision: "retry" })
}

/**
 * Request changes with a note (#88). The note goes to the task's author as a
 * revision turn, through the same `inbox_decide` -> `inbox_revision` path as
 * #62. An empty note is refused here, and the RPC refuses it again.
 */
export async function requestInboxChanges(
  item: InboxItem,
  note: string,
): Promise<DecisionResult> {
  const text = note.trim()
  if (text === "") {
    return { ok: false, persisted: getClient() !== null, error: "Write what should change." }
  }
  if (item.profile) return await decideProfile(item.profile.contentItemId, "request_changes", text)
  return await decide(item, { decision: "request_changes", note: text })
}

/**
 * Close a card that only points somewhere else (a website chat handed to you,
 * one of Ollie's plans): the work is done on that screen, so the card is
 * marked done here without starting any agent.
 */
export async function dismissInboxItem(item: InboxItem): Promise<DecisionResult> {
  const client = getClient()
  if (!client) return { ok: true, persisted: false }
  const { error } = await client
    .from("inbox_items")
    .update({ status: "done", resolved_at: new Date().toISOString() })
    .eq("id", item.id)
    .eq("status", "open")
  return error ? { ok: false, persisted: true, error: error.message } : { ok: true, persisted: true, status: "done" }
}

/* ---------------- Share kits: approve at a time, reject, mark posted ---------------- */

/** Reads the item's payload, applies `change` and writes it back (RLS: workspace members). */
async function updateSharePayload(
  item: InboxItem,
  change: (payload: unknown) => Record<string, unknown>,
): Promise<DecisionResult> {
  const client = getClient()
  if (!client) return { ok: true, persisted: false }
  const { data, error: readError } = await client.from("inbox_items").select("payload").eq("id", item.id).maybeSingle()
  if (readError) return { ok: false, persisted: false, error: readError.message }
  if (!data) return { ok: false, persisted: false, error: "The share kit is gone." }
  const { error } = await client
    .from("inbox_items")
    .update({ payload: change(data.payload) as Json })
    .eq("id", item.id)
  return error ? { ok: false, persisted: true, error: error.message } : { ok: true, persisted: true, status: "saved" }
}

/**
 * Approve a share kit at a time the owner picked (owner decision 2026-12-10):
 * only then do its groups go on the Google calendar, group i at
 * start + i * spacing. Changing the time is the same call. The item stays open
 * until the owner marks it posted.
 */
export async function approveShareKit(item: InboxItem, start: string, spacingMin: number): Promise<DecisionResult> {
  const startMs = Date.parse(start)
  if (Number.isNaN(startMs)) return { ok: false, persisted: false, error: "Pick a date and a time." }
  if (parseSpacing(spacingMin) === null) return { ok: false, persisted: false, error: "Spacing must be 0 to 1440 minutes." }
  return await updateSharePayload(item, (p) => withShareSchedule(p, new Date(startMs).toISOString(), spacingMin))
}

const REJECT_ANSWER = "Rejected: do not share this kit in the groups."
const POSTED_ANSWER = "Posted in the groups by hand."

/**
 * Reject a share kit: the schedule is dropped (the worker deletes its calendar
 * events) and the waiting step is told; a kit with no waiting step is closed.
 */
export async function rejectShareKit(item: InboxItem): Promise<DecisionResult> {
  const saved = await updateSharePayload(item, (p) => withShareRejected(p))
  if (!saved.ok || !saved.persisted) return saved
  return item.kind === "question" ? await answerInboxItem(item, REJECT_ANSWER) : await dismissInboxItem(item)
}

/** Mark a share kit posted: the step resumes, the item closes, its calendar events turn "✓ Done". */
export async function markShareKitPosted(item: InboxItem): Promise<DecisionResult> {
  return item.kind === "question" ? await answerInboxItem(item, POSTED_ANSWER) : await approveInboxItem(item)
}
