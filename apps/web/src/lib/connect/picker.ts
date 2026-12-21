"use client"

// The Google Picker in the browser: "Pick files from Drive". It loads
// https://apis.google.com/js/api.js, asks our server for a short-lived
// drive.file access token (/api/connect/drive-token) and opens the Picker.
// Picked files are recorded as `files` rows (kind 'gdrive', path
// 'gdrive:<fileId>'), the rows the campaign's "Brief & files" tab lists and
// the worker's `google.drive.read` tool reads. With drive.file, Google only
// lets the app open the files picked here. The token is held in memory only.

import type { Database } from "@rr/db"
import { getClient } from "../data/client"
import { fetchDriveToken } from "./client"

export const GAPI_SRC = "https://apis.google.com/js/api.js"
export const DRIVE_FILE_KIND = "gdrive"

/** One file the Picker returned (Picker `Document` fields we keep). */
export type PickedDoc = { id: string; name: string; mimeType: string; url: string | null; sizeBytes: number | null }

type FileInsert = Database["public"]["Tables"]["files"]["Insert"]

/** `gdrive:<id>` → `<id>`; null for any other path. */
export function driveFileId(path: string): string | null {
  const m = /^gdrive:([\w-]{10,200})$/.exec(path)
  return m ? m[1]! : null
}

/** Where a picked file opens in Drive. */
export function driveFileUrl(fileId: string): string {
  return `https://drive.google.com/open?id=${encodeURIComponent(fileId)}`
}

/** The Picker callback's docs → our shape; anything without an id or name is dropped. */
export function pickedDocs(data: unknown): PickedDoc[] {
  const docs = (data && typeof data === "object" ? (data as { docs?: unknown }).docs : null) as unknown
  if (!Array.isArray(docs)) return []
  return docs.flatMap((raw) => {
    const d = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
    const id = typeof d.id === "string" ? d.id : ""
    const name = typeof d.name === "string" ? d.name : ""
    if (!/^[\w-]{10,200}$/.test(id) || !name) return []
    const size = typeof d.sizeBytes === "number" ? d.sizeBytes : typeof d.sizeBytes === "string" && /^\d+$/.test(d.sizeBytes) ? Number(d.sizeBytes) : null
    return [{ id, name, mimeType: typeof d.mimeType === "string" ? d.mimeType : "", url: typeof d.url === "string" && /^https:\/\//.test(d.url) ? d.url : null, sizeBytes: size }]
  })
}

/** The `files` rows for picked docs, skipping ones already recorded for the same campaign (or workspace). */
export function driveFileRows(docs: PickedDoc[], workspaceId: string, campaignId: string | null, existingPaths: ReadonlySet<string> = new Set()): FileInsert[] {
  const seen = new Set(existingPaths)
  return docs.flatMap((doc) => {
    const path = `gdrive:${doc.id}`
    if (seen.has(path)) return []
    seen.add(path)
    return [
      {
        workspace_id: workspaceId,
        campaign_id: campaignId,
        name: doc.name,
        path,
        mime_type: doc.mimeType || null,
        size: doc.sizeBytes,
        kind: DRIVE_FILE_KIND,
        created_by: "you",
      },
    ]
  })
}

/** The NEXT_PUBLIC_ settings the Picker needs; the API key is required, the app id optional. */
export function pickerConfig(env: Record<string, string | undefined> = { key: process.env.NEXT_PUBLIC_GOOGLE_PICKER_API_KEY, app: process.env.NEXT_PUBLIC_GOOGLE_APP_ID }) {
  const apiKey = (env.key ?? "").trim()
  const appId = (env.app ?? "").trim()
  return apiKey ? { apiKey, appId: appId || null } : null
}

// --- Browser only ----------------------------------------------------------

type PickerNs = {
  PickerBuilder: new () => PickerBuilder
  DocsView: new (viewId?: unknown) => { setIncludeFolders(v: boolean): unknown; setSelectFolderEnabled(v: boolean): unknown }
  ViewId: { DOCS: unknown }
  Feature: { MULTISELECT_ENABLED: unknown }
  Action: { PICKED: string; CANCEL: string }
  Response: { ACTION: string }
}
type PickerBuilder = {
  addView(view: unknown): PickerBuilder
  setOAuthToken(token: string): PickerBuilder
  setDeveloperKey(key: string): PickerBuilder
  setAppId(id: string): PickerBuilder
  enableFeature(feature: unknown): PickerBuilder
  setCallback(cb: (data: Record<string, unknown>) => void): PickerBuilder
  setTitle(title: string): PickerBuilder
  build(): { setVisible(v: boolean): void }
}
type GapiWindow = Window & { gapi?: { load(name: string, cb: () => void): void }; google?: { picker?: PickerNs } }

let loading: Promise<PickerNs> | null = null

/** Loads api.js once, then the `picker` module. */
function loadPicker(): Promise<PickerNs> {
  if (loading) return loading
  loading = new Promise<PickerNs>((resolve, reject) => {
    const w = window as GapiWindow
    const ready = () => w.gapi!.load("picker", () => (w.google?.picker ? resolve(w.google.picker) : reject(new Error("picker"))))
    if (w.gapi) return ready()
    const script = document.createElement("script")
    script.src = GAPI_SRC
    script.async = true
    script.onload = ready
    script.onerror = () => reject(new Error("api.js"))
    document.head.appendChild(script)
  }).catch((error: unknown) => {
    loading = null
    throw error
  })
  return loading
}

export type PickResult = { ok: true; added: number; picked: number } | { ok: false; error: string }

/**
 * Opens the Picker for the workspace's Google connection and records what the
 * member picks. Resolves when they pick or cancel.
 */
export async function pickDriveFiles(workspaceId: string, campaignId: string | null): Promise<PickResult> {
  const config = pickerConfig()
  if (!config) return { ok: false, error: "no_picker_key" }
  const client = getClient()
  if (!client) return { ok: false, error: "not_signed_in" }
  const token = await fetchDriveToken(workspaceId)
  if (!token.ok) return { ok: false, error: token.error }
  let picker: PickerNs
  try {
    picker = await loadPicker()
  } catch {
    return { ok: false, error: "picker_failed" }
  }
  const docs = await new Promise<PickedDoc[]>((resolve) => {
    const view = new picker.DocsView(picker.ViewId.DOCS)
    view.setIncludeFolders(true)
    let builder = new picker.PickerBuilder()
      .addView(view)
      .setOAuthToken(token.accessToken)
      .setDeveloperKey(config.apiKey)
      .enableFeature(picker.Feature.MULTISELECT_ENABLED)
      .setTitle("Pick files the crew may read")
      .setCallback((data) => {
        const action = data[picker.Response.ACTION]
        if (action === picker.Action.PICKED) resolve(pickedDocs(data))
        else if (action === picker.Action.CANCEL) resolve([])
      })
    const appId = token.appId ?? config.appId
    if (appId) builder = builder.setAppId(appId)
    builder.build().setVisible(true)
  })
  if (docs.length === 0) return { ok: true, added: 0, picked: 0 }

  // A file already picked for the same campaign (or the whole project) is not added twice.
  const sameScope = campaignId
    ? await client.from("files").select("path").eq("workspace_id", workspaceId).eq("kind", DRIVE_FILE_KIND).eq("campaign_id", campaignId)
    : await client.from("files").select("path").eq("workspace_id", workspaceId).eq("kind", DRIVE_FILE_KIND).is("campaign_id", null)
  const rows = driveFileRows(docs, workspaceId, campaignId, new Set((sameScope.data ?? []).map((r) => r.path)))
  if (rows.length === 0) return { ok: true, added: 0, picked: docs.length }
  const { error } = await client.from("files").insert(rows)
  if (error) return { ok: false, error: "server" }
  return { ok: true, added: rows.length, picked: docs.length }
}
