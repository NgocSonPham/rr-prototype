"use client"

// Campaign files (#17): the rows in `files` plus the bytes in the
// `campaign-files` Storage bucket. Uploads write the object first and then the
// row; downloads ask Storage for a short-lived signed URL. The pure helpers are
// exported so they can be unit-tested without a database, like the rest of
// lib/data.

import * as React from "react"
import type { Row } from "@rr/db"
import { getClient } from "./client"
import { useLiveRows } from "./realtime"

/** Bucket created by the #17 migration. */
export const CAMPAIGN_FILES_BUCKET = "campaign-files"
/** One upload may not be larger than this. */
export const MAX_FILE_BYTES = 25 * 1024 * 1024

/** A row of `files` in the shape the Files card draws. */
export type CampaignFile = {
  id: string
  name: string
  path: string
  mimeType: string
  size: number
  kind: string
  createdBy: string
  createdAt: string
}

/** What an upload writes to `public.files`. */
export type FileInsert = {
  workspace_id: string
  campaign_id: string
  name: string
  path: string
  mime_type: string
  size: number
  kind: string
  created_by: string
}

/** The outcome of an upload or download, for the banner above the list. */
export type FileResult = { ok: boolean; error?: string; file?: CampaignFile }

/** "4.7 KB", "1.5 MB", "482 B"; "—" when the size is unknown or zero. */
export function formatFileSize(size: number | null): string {
  if (size === null || !Number.isFinite(size) || size <= 0) return "—"
  if (size < 1024) return `${Math.round(size)} B`
  if (size < 1024 * 1024) return `${Number((size / 1024).toFixed(1))} KB`
  return `${Number((size / (1024 * 1024)).toFixed(1))} MB`
}

/** The kind the icon uses: image, table, plan, doc or a plain file. */
export function fileKind(mimeType: string, name: string): string {
  const mime = mimeType.toLowerCase()
  if (mime.startsWith("image/")) return "image"
  if (mime.includes("csv") || mime.includes("sheet") || /\.(csv|tsv|xlsx?)$/i.test(name)) return "table"
  if (mime.includes("json") || /\.json$/i.test(name)) return "plan"
  if (
    mime.includes("text") ||
    mime.includes("pdf") ||
    mime.includes("word") ||
    /\.(md|txt|pdf|docx?)$/i.test(name)
  ) {
    return "doc"
  }
  return "file"
}

/** A files row → the view shape; the nullable columns get an empty value. */
export function mapFile(row: Row<"files">): CampaignFile {
  return {
    id: row.id,
    name: row.name,
    path: row.path,
    mimeType: row.mime_type ?? "",
    size: row.size ?? 0,
    kind: row.kind ?? "file",
    createdBy: row.created_by ?? "",
    createdAt: row.created_at,
  }
}

/**
 * A Storage object name under the workspace and campaign:
 * `<workspace>/<campaign>/<stamp>-<name>`. The first folder is what the bucket
 * policies check against the caller's memberships. Only letters, digits, dot,
 * dash and underscore survive (Storage rejects the rest), the extension is kept
 * and the whole file name stays under 80 characters.
 */
export function storagePath(
  workspaceId: string,
  campaignId: string,
  file: { name: string },
  stamp: number,
): string {
  const dot = file.name.lastIndexOf(".")
  const rawBase = dot > 0 ? file.name.slice(0, dot) : file.name
  const rawExt = dot > 0 ? file.name.slice(dot + 1) : ""
  const ext = rawExt.replace(/[^A-Za-z0-9]/g, "").slice(0, 10)
  const room = 80 - (ext.length > 0 ? ext.length + 1 : 0)
  const base =
    rawBase
      .replace(/[^\w.-]+/g, "-")
      .replace(/-{2,}/g, "-")
      .replace(/^[.-]+/, "")
      .slice(0, room) || "file"
  return `${workspaceId}/${campaignId}/${stamp}-${base}${ext ? `.${ext}` : ""}`
}

/** The `files` row an uploaded object gets. */
export function fileInsert(
  campaignId: string,
  workspaceId: string,
  file: { name: string; type: string; size: number },
  path: string,
): FileInsert {
  return {
    workspace_id: workspaceId,
    campaign_id: campaignId,
    name: file.name,
    path,
    mime_type: file.type,
    size: file.size,
    kind: fileKind(file.type, file.name),
    created_by: "you",
  }
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

/** Save a signed URL as a download without leaving the app. */
function clickDownload(url: string, name: string): void {
  const link = document.createElement("a")
  link.href = url
  link.download = name
  link.rel = "noopener noreferrer"
  document.body.appendChild(link)
  link.click()
  link.remove()
}

/** Store one file and record it on `public.files`. */
export async function uploadCampaignFile(
  campaignId: string,
  file: { name: string; type: string; size: number },
): Promise<FileResult> {
  const client = getClient()
  if (!client) return { ok: false, error: "Connect Supabase to upload files." }
  if (file.size <= 0) return { ok: false, error: `${file.name} is empty.` }
  if (file.size > MAX_FILE_BYTES) return { ok: false, error: `${file.name} is larger than 25 MB.` }

  try {
    const { data: campaign, error: campaignError } = await client
      .from("campaigns")
      .select("workspace_id")
      .eq("id", campaignId)
      .single()
    if (campaignError || !campaign) throw new Error("The campaign could not be loaded.")

    const path = storagePath(campaign.workspace_id, campaignId, file, Date.now())
    const { error: storageError } = await client.storage
      .from(CAMPAIGN_FILES_BUCKET)
      .upload(path, file as unknown as File, { contentType: file.type || "application/octet-stream" })
    if (storageError) throw new Error(storageError.message)

    const { data: row, error: rowError } = await client
      .from("files")
      .insert(fileInsert(campaignId, campaign.workspace_id, file, path))
      .select("*")
      .single()
    if (rowError) throw new Error(rowError.message)
    return { ok: true, file: row ? mapFile(row) : undefined }
  } catch (caught) {
    return { ok: false, error: messageOf(caught, `Could not upload ${file.name}.`) }
  }
}

/** `gdrive:<id>` (a file picked with the Google Picker) → `<id>`; null for Storage paths. */
export function driveFileIdOf(path: string): string | null {
  const m = /^gdrive:([\w-]{10,200})$/.exec(path)
  return m ? m[1]! : null
}

/** Download one file through a one-minute signed URL; a Drive file opens in Google Drive. */
export async function downloadCampaignFile(file: CampaignFile): Promise<FileResult> {
  const driveId = driveFileIdOf(file.path)
  if (driveId) {
    window.open(`https://drive.google.com/open?id=${encodeURIComponent(driveId)}`, "_blank", "noopener,noreferrer")
    return { ok: true }
  }
  const client = getClient()
  if (!client) return { ok: false, error: "Connect Supabase to download files." }
  try {
    const { data, error } = await client.storage
      .from(CAMPAIGN_FILES_BUCKET)
      .createSignedUrl(file.path, 60, { download: file.name })
    if (error || !data?.signedUrl) {
      throw new Error(error?.message || "This file has no object in Storage yet.")
    }
    clickDownload(data.signedUrl, file.name)
    return { ok: true }
  } catch (caught) {
    return { ok: false, error: messageOf(caught, `Could not download ${file.name}.`) }
  }
}

/** The four artifact rows the seed puts on the campaign, for NEXT_PUBLIC_MOCK=1. */
const MOCK_FILES: CampaignFile[] = [
  {
    id: "dddddddd-dddd-4ddd-8ddd-dddddddddd01",
    name: "Campaign brief",
    path: "campaigns/book-launch/campaign-brief.md",
    mimeType: "text/markdown",
    size: 4820,
    kind: "doc",
    createdBy: "chief",
    createdAt: "2026-12-08T09:06:00+00:00",
  },
  {
    id: "dddddddd-dddd-4ddd-8ddd-dddddddddd04",
    name: "Launch plan",
    path: "campaigns/book-launch/launch-plan.json",
    mimeType: "application/json",
    size: 2890,
    kind: "plan",
    createdBy: "chief",
    createdAt: "2026-12-08T09:08:00+00:00",
  },
  {
    id: "dddddddd-dddd-4ddd-8ddd-dddddddddd03",
    name: "Brand voice guide v1",
    path: "campaigns/book-launch/brand-voice-guide.md",
    mimeType: "text/markdown",
    size: 3612,
    kind: "doc",
    createdBy: "ollie",
    createdAt: "2026-12-09T08:00:00+00:00",
  },
  {
    id: "dddddddd-dddd-4ddd-8ddd-dddddddddd02",
    name: "Personas and message matrix",
    path: "campaigns/book-launch/personas-matrix.csv",
    mimeType: "text/csv",
    size: 2048,
    kind: "table",
    createdBy: "scout",
    createdAt: "2026-12-10T00:00:00+00:00",
  },
]

/**
 * A row the campaign's Files list shows: its own files, plus the Drive files
 * picked for the whole project (campaign_id null, kind 'gdrive').
 */
export function isCampaignFile(
  row: Pick<Row<"files">, "campaign_id" | "workspace_id" | "kind">,
  campaignId: string | null,
  workspaceId: string | null,
): boolean {
  if (campaignId !== null && row.campaign_id === campaignId) return true
  return row.campaign_id === null && row.kind === "gdrive" && workspaceId !== null && row.workspace_id === workspaceId
}

/** The project a campaign belongs to (null while loading or in mock mode). */
export function useCampaignWorkspace(campaignId: string | null): string | null {
  const client = getClient()
  const [workspaceId, setWorkspaceId] = React.useState<string | null>(null)
  React.useEffect(() => {
    if (!client || !campaignId) return
    let active = true
    void client
      .from("campaigns")
      .select("workspace_id")
      .eq("id", campaignId)
      .maybeSingle()
      .then(({ data }) => {
        if (active) setWorkspaceId(data?.workspace_id ?? null)
      })
    return () => {
      active = false
    }
  }, [client, campaignId])
  return workspaceId
}

/**
 * The campaign's files, live from `files` when MOCK is off. Newest first, so a
 * fresh upload lands at the top. The seeded artifact rows stay in mock mode.
 */
export function useCampaignFiles(campaignId: string | null): CampaignFile[] {
  const client = getClient()
  const { rows } = useLiveRows("files")
  const workspaceId = useCampaignWorkspace(campaignId)

  const live = React.useMemo(
    () =>
      rows
        .filter((row) => isCampaignFile(row, campaignId, workspaceId))
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map(mapFile),
    [rows, campaignId, workspaceId],
  )

  if (!client) return MOCK_FILES
  return campaignId ? live : []
}
