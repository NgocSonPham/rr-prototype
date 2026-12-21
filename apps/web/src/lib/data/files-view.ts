// How the Brief & files tab names and groups files (Sonny 12/2026): readable
// names instead of storage keys, and three groups (crew notes, screenshots,
// your uploads).
import type { CampaignFile } from "./campaigns-files"

export type FileGroup = "notes" | "images" | "uploads" | "drive"

export const FILE_GROUP_LABEL: Record<FileGroup, string> = {
  notes: "Crew notes",
  images: "Screenshots and images",
  uploads: "Your uploads",
  drive: "From Google Drive",
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi

const sentence = (words: string) => {
  const s = words.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim()
  return s ? s[0]!.toUpperCase() + s.slice(1) : ""
}

/** "browser-<uuid>-390-load.png" -> "Page check · phone"; "website-audit" -> "Website audit". */
export function friendlyFileName(file: Pick<CampaignFile, "name" | "kind">): string {
  const browser = file.name.match(/^browser-[0-9a-f-]{36}-(\d+)-([a-z]+)\.\w+$/i)
  if (browser) return `Page check · ${Number(browser[1]) < 700 ? "phone" : "desktop"} ${browser[1]} px${browser[2] && browser[2] !== "load" ? ` · ${browser[2]}` : ""}`
  const base = file.name.replace(/\.(md|json|txt)$/i, "").replace(UUID, "").replace(/^brand\//, "")
  return sentence(base) || file.name
}

export function fileGroup(file: Pick<CampaignFile, "kind" | "mimeType" | "createdBy">): FileGroup {
  if (file.kind === "gdrive") return "drive"
  if (file.kind === "blackboard" || file.kind === "plan" || file.kind === "table") return "notes"
  if (file.kind === "browser-qa" || file.kind === "image" || file.mimeType.startsWith("image/")) return "images"
  return "uploads"
}
