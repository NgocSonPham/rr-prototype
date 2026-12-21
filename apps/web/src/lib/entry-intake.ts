import { labels, type Entry, type Field, type Profile } from "../components/onboarding/brand/adapter"

export const PROFILE_FIELDS = Object.keys(labels) as Field[]

export type ProfileRead = { profile: Profile; dropped: number }
export type AnalysisResultRead =
  | { ok: true; profile: Profile; failed: string[]; warning?: string }
  | { ok: false; error: string }
export type ImportResultRead =
  | { ok: true; profile: Profile; warning?: string }
  | { ok: false; error: string }

export type ImageFileRecord = {
  id: string
  workspace_id: string
  name: string
  path: string
  kind: "image"
  mime_type: string
  size: number
  created_by: "you"
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i

/** Reads only valid brand-profile entries and reports how many fields were malformed. */
export function readProfile(input: unknown, fallbackSource = "AI suggestion"): ProfileRead | null {
  if (!isRecord(input)) return null
  const profile: Profile = {}
  let dropped = 0
  for (const field of PROFILE_FIELDS) {
    const raw = input[field]
    if (raw === undefined || raw === null) continue
    if (!isRecord(raw) || typeof raw.value !== "string" || !raw.value.trim()) {
      dropped += 1
      continue
    }
    if (field === "color" && !HEX_COLOR.test(raw.value)) {
      dropped += 1
      continue
    }
    const source = typeof raw.source === "string" && raw.source ? raw.source : fallbackSource
    const version = typeof raw.version === "number" && Number.isFinite(raw.version) ? raw.version : 1
    const entry: Entry = { value: raw.value, source, version }
    if (raw.edited === true) entry.edited = true
    if (Array.isArray(raw.accents)) {
      const accents = raw.accents
        .filter((value): value is string => typeof value === "string" && HEX_COLOR.test(value))
        .slice(0, 4)
      if (accents.length) entry.accents = accents
    }
    profile[field] = entry
  }
  return { profile, dropped }
}

function failedSources(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
}

/** The message for an error response from the analysis endpoint. */
export function analysisErrorMessage(result: unknown): string {
  if (isRecord(result) && typeof result.error === "string" && result.error.trim()) return result.error.trim()
  return "Could not read your sources right now. Check your connection and try again, or start from scratch."
}

/** Validates the `/api/entry` JSON before it is put on the review screen. */
export function readAnalysisResult(result: unknown): AnalysisResultRead {
  if (!isRecord(result)) {
    return { ok: false, error: "The analysis service returned an unreadable response. Try again or start from scratch." }
  }
  const read = readProfile(result.profile, "AI suggestion")
  if (!read) {
    return { ok: false, error: "The analysis response was malformed. Try again or start from scratch." }
  }
  if (!Object.keys(read.profile).length) {
    return read.dropped
      ? { ok: false, error: "The analysis response was malformed. Try another source or start from scratch." }
      : { ok: false, error: "No brand details found. Try another source or start from scratch." }
  }
  return {
    ok: true,
    profile: read.profile,
    failed: failedSources(result.failed),
    warning:
      read.dropped > 0
        ? "Some brand details couldn’t be read and were skipped. Check the Brand Kit or try another source."
        : undefined,
  }
}

/** Validates the `entry_import` RPC result before it is put on the review screen. */
export function readImportResult(data: unknown): ImportResultRead {
  if (data === undefined || data === null) {
    return { ok: false, error: "This project has no accessible onboarding Brand Kit. Choose another project." }
  }
  if (!isRecord(data)) {
    return { ok: false, error: "The imported Brand Kit was malformed. Choose another project." }
  }
  const read = readProfile(data, "Imported")
  if (!read) {
    return { ok: false, error: "The imported Brand Kit was malformed. Choose another project." }
  }
  if (!Object.keys(read.profile).length) {
    return read.dropped
      ? { ok: false, error: "The imported Brand Kit was malformed. Choose another project." }
      : { ok: false, error: "This project has no accessible onboarding Brand Kit. Choose another project." }
  }
  return {
    ok: true,
    profile: read.profile,
    warning:
      read.dropped > 0
        ? "Some imported brand details couldn’t be read and were skipped. Check the Brand Kit or choose another project."
        : undefined,
  }
}

/** The row `files` gets for an uploaded intake image, upserted by `id`. */
export function imageFileRecord(input: {
  workspaceId: string
  imageId: string
  name: string
  mimeType: string
  size: number
}): ImageFileRecord {
  // The project asset catalog checks both MIME type and file extension.
  const extension = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" }[input.mimeType]
  if (!extension) throw new Error("Unsupported brand image")
  const stem = input.name.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 90) || "image"
  return {
    id: input.imageId,
    workspace_id: input.workspaceId,
    name: input.name,
    path: `brand/images/${input.imageId}-${stem}.${extension}`,
    kind: "image",
    mime_type: input.mimeType,
    size: input.size,
    created_by: "you",
  }
}
