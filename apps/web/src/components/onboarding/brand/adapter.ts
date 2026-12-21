import type { Gallery } from "./media"
import type { BrandStudioState } from "./studio-engine"

export type Step = "source" | "review" | "crew"

export const labels = {
  name: "Brand name",
  tagline: "Tagline",
  title: "Product title",
  subtitle: "Subtitle",
  authors: "Authors",
  offer: "Offer",
  price: "Price",
  launchDate: "Launch date",
  ctaLink: "CTA link",
  description: "What you offer",
  audience: "Audience",
  voice: "Voice",
  color: "Brand color",
  language: "Brand language",
  hours: "Opening hours",
  contact: "Contact",
  avoid: "Avoid",
}

export type Field = keyof typeof labels

export type Entry = {
  value: string
  source: string
  accents?: string[]
  edited?: boolean
  version: number
}

export type Profile = Partial<Record<Field, Entry>>

export type Project = {
  id: string
  organizationId: string
  requestId: string
  name: string
  brief?: import("../../../lib/project-brief").Brief
  notes: string
  urls: string[]
  profile: Profile
  version: number
  direction?: Record<string,string>
  font?: string
  analyzedUrls?: string[]
  galleryEdited?: boolean
  gallery?: Gallery
  studio?: BrandStudioState
  step: Step
}

export type PanelProps = {
  p: Project
  update: (v: Partial<Project>) => void
}

export function createProject(id: string, organizationId: string): Project {
  return {
    id,
    organizationId,
    requestId: id,
    name: "",
    notes: "",
    urls: [""],
    profile: {},
    version: 0,
    step: "source",
  }
}

export function palette(profile: Profile) {
  const colors = [profile.color?.value || "#8c273c", ...(profile.color?.accents || [])]
  return [...new Set(colors.map((c) => c.toLowerCase()).filter((c) => /^#[0-9a-f]{6}$/.test(c)))].slice(
    0,
    5,
  )
}

// Keeps full public links (including www, path and query) but never credentials or fragments.
export function normalize(raw: string) {
  const value = raw.split("#", 1)[0].trim()
  try {
    if (!value || /\s|\\/.test(value) || /^(?!https?:)[a-z]+:/i.test(value)) return ""
    const url = new URL(/^https?:\/\//i.test(value) ? value : "https://" + value)
    if (
      !url.hostname.includes(".") ||
      url.username ||
      url.password ||
      url.port ||
      /^(?:https?:\/\/)?[^/?]*@/i.test(value)
    )
      return ""
    return "https://" + url.host + url.pathname + url.search
  } catch {
    return ""
  }
}
