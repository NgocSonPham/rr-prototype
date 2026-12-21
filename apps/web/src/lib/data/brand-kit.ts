"use client"

// The Brand kit screen's data (#111 follow-up): the workspace's brand profile
// (`brand/profile.json`, written by Ollie's brand.analyze) and its logos, read
// from and written to the `campaign-files` bucket under the workspace folder,
// the same objects the worker reads into every agent turn. A save writes a new
// version and keeps the previous one in `brand/history/`, like brand.analyze.
//
// NEXT_PUBLIC_MOCK=1 keeps everything in memory, seeded with the demo profile.

import { demoProject, positioning, voice, audience } from "@/lib/mock/demo-onboarding"
import * as React from "react"
import {
  BRAND_HISTORY_FOLDER,
  BRAND_LOGO_FOLDER,
  BRAND_PROFILE_JSON,
  BRAND_PROFILE_MD,
  emptyProfile,
  normalizeProfile,
  parseSavedProfile,
  renderProfileMarkdown,
  withOnePrimary,
  type BrandLogo,
  type BrandProfile,
  type LogoVariant,
} from "@rr/tools/brand-profile"
import { brandDiff } from "@rr/tools/brain"
import { requestChange } from "./brain"
import { getClient } from "./client"
import { CAMPAIGN_FILES_BUCKET } from "./campaigns-files"

export type { BrandLogo, BrandProfile, LogoVariant }

/** A logo may not be larger than this. */
export const MAX_LOGO_BYTES = 5 * 1024 * 1024
/** Image types a logo may have. */
export const LOGO_TYPES = ["image/png", "image/jpeg", "image/svg+xml", "image/webp", "image/gif"]

export type BrandResult = { ok: boolean; error?: string }

// --- pure helpers (unit-tested) ---------------------------------------------------

/** `brand/logos/<stamp>-<safe name>.<ext>`, relative to the workspace folder. */
export function logoPath(fileName: string, stamp: number | string): string {
  const dot = fileName.lastIndexOf(".")
  const rawBase = dot > 0 ? fileName.slice(0, dot) : fileName
  const ext = (dot > 0 ? fileName.slice(dot + 1) : "").replace(/[^A-Za-z0-9]/g, "").slice(0, 10).toLowerCase()
  const base =
    rawBase
      .replace(/[^\w.-]+/g, "-")
      .replace(/-{2,}/g, "-")
      .replace(/^[.-]+/, "")
      .slice(0, 60) || "logo"
  return `${BRAND_LOGO_FOLDER}/${stamp}-${base}${ext ? `.${ext}` : ""}`
}

/** Why a file cannot be a logo, or null when it can. */
export function logoProblem(file: { name: string; type: string; size: number }): string | null {
  if (!LOGO_TYPES.includes(file.type)) return `${file.name} is not a PNG, JPG, SVG, WebP or GIF image.`
  if (file.size <= 0) return `${file.name} is empty.`
  if (file.size > MAX_LOGO_BYTES) return `${file.name} is larger than 5 MB.`
  return null
}

/** The profile to save: one version up, stamped as edited by you, normalised again. */
export function nextVersion(edited: BrandProfile, savedVersion: number, now: string): BrandProfile {
  return normalizeProfile(edited, {
    version: Math.max(savedVersion, edited.version) + 1,
    updatedAt: now,
    url: edited.source.url,
    hasText: edited.source.hasText,
    updatedBy: "you",
  })
}

/** Adds an uploaded logo; the first logo becomes the main one. */
export function addLogo(profile: BrandProfile, logo: BrandLogo): BrandProfile {
  const logos = withOnePrimary([...profile.identity.logos, { ...logo, isPrimary: profile.identity.logos.length === 0 }])
  return { ...profile, identity: { ...profile.identity, logos } }
}

export function removeLogo(profile: BrandProfile, id: string): BrandProfile {
  const logos = withOnePrimary(profile.identity.logos.filter((logo) => logo.id !== id))
  return { ...profile, identity: { ...profile.identity, logos } }
}

export function makePrimary(profile: BrandProfile, id: string): BrandProfile {
  const logos = profile.identity.logos.map((logo) => ({ ...logo, isPrimary: logo.id === id }))
  return { ...profile, identity: { ...profile.identity, logos } }
}

// --- mock -------------------------------------------------------------------------

/** The demo profile for NEXT_PUBLIC_MOCK=1: what Ollie learnt from workoptional.ai. */
export const MOCK_PROFILE: BrandProfile = normalizeProfile(
  {
    identity: {
      name: "WorkOptional.ai",
      tagline: "Automate work. Amplify life.",
      website: "https://workoptional.ai",
      description:
        positioning,
      logos: [],
    },
    audience:
      audience,
    product: {
      title: demoProject.name,
      price: "Net proceeds go to charity",
      launchDate: "23 February 2027",
      offer: "Join the Book 2 launch list",
      ctaLink: "https://workoptional.ai/book",
    },
    voice: {
      tone: voice,
      sentenceLength: "Short: most sentences under 15 words",
      maxSentenceWords: 15,
      wordsToUse: ["rules", "calm", "long term", "compounding", "plain"],
      wordsToAvoid: ["guaranteed", "10x", "get rich", "to the moon"],
    },
    visualStyle: {
      colours: ["#E11D48", "#0F172A", "#FAF7F0"],
      fonts: ["Inter", "Source Serif"],
      notes: "Rule cards with one big number, lots of white space.",
    },
    examples: {
      facebookPost: {
        do: "Automate the routine. Verify the answer. Join the Book 2 launch → workoptional.ai/book",
        dont: "🚀 10x your money with this one trick!!!",
      },
      commentReply: {
        do: "Good question, Linh. Start with one repeatable task, then check the result.",
        dont: "DM us for guaranteed returns.",
      },
      dmReply: {
        do: "Thanks for writing. Join the launch list at: workoptional.ai/book. Happy to answer anything in it.",
        dont: "Buy now before the price goes up!",
      },
    },
    custom: [],
  },
  { version: 2, updatedAt: "2026-12-08T09:10:00Z", url: "https://workoptional.ai", hasText: true, updatedBy: "ollie" },
)

let mockSaved: BrandProfile = MOCK_PROFILE
const mockBlobs = new Map<string, string>()

// --- Supabase -----------------------------------------------------------------------

let workspacePromise: Promise<string | null> | null = null

async function workspaceId(): Promise<string | null> {
  const client = getClient()
  if (!client) return null
  if (!workspacePromise) {
    workspacePromise = Promise.resolve(
      client.from("workspaces").select("id").order("created_at").limit(1).maybeSingle(),
    ).then(({ data, error }) => {
      if (error) throw new Error(error.message)
      return data?.id ?? null
    })
    workspacePromise.catch(() => {
      workspacePromise = null
    })
  }
  return workspacePromise
}

function objectName(ws: string, path: string): string {
  return `${ws}/${path}`
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

/** The saved profile, or an empty one (version 0) when Ollie never analysed the brand. */
export async function loadBrandKit(): Promise<BrandProfile> {
  const client = getClient()
  if (!client) return mockSaved
  const ws = await workspaceId()
  if (!ws) throw new Error("No active project found.")
  const { data: row } = await client
    .from("files")
    .select("path")
    .eq("workspace_id", ws)
    .is("campaign_id", null)
    .eq("name", BRAND_PROFILE_JSON)
    .maybeSingle()
  if (!row) return emptyProfile()
  const { data, error } = await client.storage.from(CAMPAIGN_FILES_BUCKET).download(objectName(ws, row.path))
  if (error || !data) return emptyProfile()
  return parseSavedProfile(await data.text()) ?? emptyProfile()
}

async function putText(ws: string, path: string, body: string, mime: string): Promise<void> {
  const client = getClient()
  if (!client) return
  const { error } = await client.storage
    .from(CAMPAIGN_FILES_BUCKET)
    .upload(objectName(ws, path), new Blob([body], { type: mime }), { contentType: mime, upsert: true })
  if (error) throw new Error(error.message)
}

/** Records a brand file on `files` (one row per name, campaign null), like the worker's saveFile. */
async function upsertRow(ws: string, path: string, mime: string, size: number): Promise<void> {
  const client = getClient()
  if (!client) return
  const { data: existing, error: lookupError } = await client
    .from("files")
    .select("id")
    .eq("workspace_id", ws)
    .is("campaign_id", null)
    .eq("name", path)
    .maybeSingle()
  if (lookupError) throw new Error(lookupError.message)
  const row = { workspace_id: ws, campaign_id: null, name: path, path, kind: "blackboard", mime_type: mime, size, created_by: "you" }
  const { error } = existing
    ? await client.from("files").update(row).eq("id", existing.id)
    : await client.from("files").insert(row)
  if (error) throw new Error(error.message)
}

/** Saves an edited profile as a new version; returns what was saved. */
export async function saveBrandKit(edited: BrandProfile, savedVersion: number, targetWorkspace?: string): Promise<BrandProfile> {
  const profile = nextVersion(edited, savedVersion, new Date().toISOString())
  const client = getClient()
  if (!client) {
    mockSaved = profile
    return profile
  }
  const ws = targetWorkspace ?? await workspaceId()
  if (!ws) throw new Error("No active project found.")
  if (savedVersion > 0) {
    // Keep the version we replace, as brand.analyze does.
    const { data } = await client.storage.from(CAMPAIGN_FILES_BUCKET).download(objectName(ws, BRAND_PROFILE_JSON))
    if (data) await putText(ws, `${BRAND_HISTORY_FOLDER}/profile-v${savedVersion}.json`, await data.text(), "application/json")
  }
  const json = JSON.stringify(profile, null, 2)
  const md = renderProfileMarkdown(profile)
  await putText(ws, BRAND_PROFILE_JSON, json, "application/json")
  await putText(ws, BRAND_PROFILE_MD, md, "text/markdown")
  await upsertRow(ws, BRAND_PROFILE_JSON, "application/json", new Blob([json]).size)
  await upsertRow(ws, BRAND_PROFILE_MD, "text/markdown", new Blob([md]).size)
  return profile
}

/**
 * Sends the Brand kit edits to Ollie as one change request (live mode). The
 * worker applies them after you approve his plan, together with every
 * Company brain item that still says the old value. Returns the fields sent.
 */
export async function requestBrandEdits(saved: BrandProfile, edited: BrandProfile): Promise<string[]> {
  const patches = brandDiff(saved, edited)
  if (patches.length === 0) return []
  const r = await requestChange(
    "brand",
    `Brand kit edits: ${patches.map((p) => p.path).join(", ")}`,
    { patches, fromVersion: saved.version },
  )
  if (!r.ok) throw new Error(r.error ?? "Could not send the edits to Ollie.")
  return patches.map((p) => p.path)
}

/** True when edits go to Ollie (a database is connected); the offline demo saves directly. */
export const editsGoThroughOllie = () => getClient() !== null

/** Uploads one logo file; the caller adds the returned logo to the draft and saves. */
export async function uploadLogo(
  file: File,
  variant: LogoVariant,
  targetWorkspace?: string,
  intakeId?: string,
): Promise<{ logo?: BrandLogo; error?: string }> {
  const problem = logoProblem(file)
  if (problem) return { error: problem }
  const now = Date.now()
  const stamp = intakeId ?? now
  const path = logoPath(file.name, stamp)
  const logo: BrandLogo = {
    id: intakeId ?? `${now}-${Math.random().toString(36).slice(2, 8)}`,
    path,
    name: file.name,
    variant,
    mimeType: file.type,
    size: file.size,
    isPrimary: false,
    uploadedAt: new Date(now).toISOString(),
  }
  const client = getClient()
  if (!client) {
    mockBlobs.set(path, URL.createObjectURL(file))
    return { logo }
  }
  try {
    const ws = targetWorkspace ?? await workspaceId()
    if (!ws) throw new Error("No active project found.")
    const { error } = await client.storage
      .from(CAMPAIGN_FILES_BUCKET)
      .upload(objectName(ws, path), file, { contentType: file.type, upsert: Boolean(intakeId) })
    if (error) throw new Error(error.message)
    return { logo }
  } catch (caught) {
    return { error: messageOf(caught, `Could not upload ${file.name}.`) }
  }
}

/** Deletes a logo object (after it is out of the saved profile). */
export async function deleteLogoObject(path: string): Promise<void> {
  const client = getClient()
  if (!client) {
    mockBlobs.delete(path)
    return
  }
  const ws = await workspaceId()
  if (!ws) return
  await client.storage.from(CAMPAIGN_FILES_BUCKET).remove([objectName(ws, path)])
}

/** Signed logo URLs live an hour and are renewed every 45 minutes. */
const LOGO_URL_SECONDS = 3600
const LOGO_URL_REFRESH_MS = 45 * 60 * 1000

/** Short-lived URLs to preview the logos, keyed by path. */
export function useLogoUrls(logos: BrandLogo[]): Record<string, string> {
  const [urls, setUrls] = React.useState<Record<string, string>>({})
  const key = logos.map((logo) => logo.path).join("|")
  const mock = !getClient()
  // Signed URLs expire: renew them before, so a Brand kit left open never shows broken logos (10 Dec, after 10 min).
  const [round, setRound] = React.useState(0)
  React.useEffect(() => {
    const timer = setInterval(() => setRound((n) => n + 1), LOGO_URL_REFRESH_MS)
    return () => clearInterval(timer)
  }, [])
  React.useEffect(() => {
    let live = true
    const paths = key ? key.split("|") : []
    const client = getClient()
    if (!client) return
    void (async () => {
      const ws = await workspaceId()
      if (!ws || paths.length === 0) return
      const { data } = await client.storage
        .from(CAMPAIGN_FILES_BUCKET)
        .createSignedUrls(paths.map((p) => objectName(ws, p)), LOGO_URL_SECONDS)
      if (!live || !data) return
      const out: Record<string, string> = {}
      data.forEach((item, i) => {
        if (item.signedUrl) out[paths[i]] = item.signedUrl
      })
      setUrls(out)
    })()
    return () => {
      live = false
    }
  }, [key, round])
  if (mock) {
    const paths = key ? key.split("|") : []
    return Object.fromEntries(paths.filter((p) => mockBlobs.has(p)).map((p) => [p, mockBlobs.get(p) as string]))
  }
  return urls
}

/** Loads the saved profile once; `reload` reads it again. */
export function useBrandKit(): {
  saved: BrandProfile | null
  error: string | null
  setSaved: (profile: BrandProfile) => void
  reload: () => void
} {
  const [saved, setSaved] = React.useState<BrandProfile | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    let live = true
    loadBrandKit()
      .then((profile) => live && (setSaved(profile), setError(null)))
      .catch((caught) => live && setError(messageOf(caught, "Could not load the brand kit.")))
    return () => {
      live = false
    }
  }, [tick])
  return { saved, error, setSaved, reload: () => setTick((n) => n + 1) }
}
