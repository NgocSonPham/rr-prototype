"use client"

// Comments subtab: `content_items` rows with `kind = 'comment'`, written by the
// Facebook/Instagram connector and sorted by Coco (status new / awaiting_approval /
// replied / escalated, `meta.intent`, `meta.suggested`, `meta.on`). Live mode reads
// them from Supabase; the prototype's COMMENTS are used only in mock mode.

import * as React from "react"
import type { Json, Row } from "@rr/db"
import { IS_MOCK } from "./client"
import { useLiveRows } from "./realtime"
import { COMMENTS } from "../mock"
import type { Comment } from "../mock"

export type CommentView = {
  id: string
  channel: string
  who: string
  text: string
  /** The post the comment is on. */
  on: string
  /** "Interested", "Question", "Praise", "Complaint", "Spam" or "" when unsorted. */
  intent: string
  /** The reply Coco drafted, or "". */
  suggested: string
  status: "new" | "replied" | "escalated"
  ago: string
}

function meta(row: Row<"content_items">): Record<string, Json | undefined> {
  const m = row.meta
  return typeof m === "object" && m !== null && !Array.isArray(m) ? m : {}
}

function str(v: Json | undefined): string {
  return typeof v === "string" ? v : ""
}

const INTENTS: Record<string, string> = {
  interest: "Interested",
  interested: "Interested",
  question: "Question",
  praise: "Praise",
  complaint: "Complaint",
  spam: "Spam",
}

/** "5m", "3h", "2d" since `iso`; "" when the date is unusable. */
export function agoLabel(iso: string, now: Date = new Date()): string {
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return ""
  const mins = Math.max(0, Math.round((now.getTime() - t) / 60000))
  if (mins < 60) return `${mins}m`
  if (mins < 60 * 24) return `${Math.floor(mins / 60)}h`
  return `${Math.floor(mins / 1440)}d`
}

/** A comment row → the card shape. `channelKind` comes from campaign_channels. */
export function mapComment(row: Row<"content_items">, channelKind = "", now?: Date): CommentView {
  const m = meta(row)
  return {
    id: row.id,
    channel: channelKind,
    who: row.author || row.title || "Someone",
    text: row.body ?? "",
    on: str(m.on),
    intent: INTENTS[str(m.intent).toLowerCase()] ?? "",
    suggested: str(m.suggested),
    // A reply waiting on Sonny's approval needs a person, like an escalation.
    status: row.status === "replied" ? "replied" : row.status === "escalated" || row.status === "awaiting_approval" ? "escalated" : "new",
    ago: agoLabel(row.created_at, now),
  }
}

/** The comment rows, newest first. */
export function commentViews(rows: readonly Row<"content_items">[], channelKinds: ReadonlyMap<string, string>, now?: Date): CommentView[] {
  return rows
    .filter((r) => r.kind === "comment")
    .slice()
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((r) => mapComment(r, r.channel_id ? channelKinds.get(r.channel_id) : undefined, now))
}

function fromMock(c: Comment): CommentView {
  return { ...c }
}

/** Comments for the Comments subtab and the nav dot. Mock: the prototype's list (pass the store's, so local status changes show). */
export function useComments(mock: readonly Comment[] = COMMENTS): CommentView[] {
  const { rows, loading } = useLiveRows("content_items")
  const { rows: channels } = useLiveRows("campaign_channels")
  const live = React.useMemo(
    () => commentViews(rows, new Map(channels.map((c) => [c.id, c.kind]))),
    [rows, channels],
  )
  const mocked = React.useMemo(() => mock.map(fromMock), [mock])
  if (IS_MOCK) return mocked
  return loading ? [] : live
}
