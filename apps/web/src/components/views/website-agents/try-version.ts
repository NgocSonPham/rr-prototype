import type { QaVersion, QaVersions } from "@/lib/website-agent/qa/types"

type SelectionReason = "only" | "live" | "explicit"
export type TrySelection = { version: QaVersion; reason: SelectionReason }
export type TryBookmark = TrySelection & { runId?: string }

export function sameTryVersion(left: QaVersion | null | undefined, right: QaVersion | null | undefined) {
  return !!left && !!right && left.target === right.target && left.id === right.id && left.revision === right.revision
}

export function defaultTrySelection({ live, draft }: QaVersions): TrySelection | undefined {
  const version = live ?? draft
  return version ? { version, reason: live && draft ? "live" : "only" } : undefined
}

const bookmarkKey = (key: string) => `rr:try:v1:${key}`

export function readTryBookmark(key: string): TryBookmark | undefined {
  try {
    const value: TryBookmark | null = JSON.parse(window.sessionStorage.getItem(bookmarkKey(key)) ?? "null")
    const version = value?.version
    if (!version || (version.target !== "live" && version.target !== "draft")
      || typeof version.id !== "string" || typeof version.revision !== "string" || !Number.isInteger(version.number)
      || (value.reason !== "only" && value.reason !== "live" && value.reason !== "explicit")
      || (value.runId !== undefined && typeof value.runId !== "string")) return
    return value
  } catch {
    // A blocked or malformed bookmark leaves the current tab's session usable.
  }
}

export function writeTryBookmark(key: string, bookmark: TryBookmark) {
  try {
    // The transcript and question stay off browser storage. A reload reopens
    // the run by ID through the same signed QA endpoint as the report.
    window.sessionStorage.setItem(bookmarkKey(key), JSON.stringify(bookmark))
  } catch {
    // In-memory selection and transcript still survive panel remounts.
  }
}
