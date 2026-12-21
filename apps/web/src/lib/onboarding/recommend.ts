// Onboarding step 3: which accounts to suggest connecting, and why. Pure, so
// it is tested without React. Signals: social links Ollie found on the
// website (meta.detected_socials), the channels the person ticked in step 1,
// the goal, and links they gave (a facebook.com page, Google Docs).

import { CONNECT_PROVIDERS, type ConnectProvider } from "../connect/catalog"

export type DetectedSocial = { provider: string; url: string }

export type RecommendInput = {
  detectedSocials?: DetectedSocial[]
  /** Ticked in step 1: facebook, linkedin, instagram, x, email. */
  channels?: string[]
  goal?: string
  pageUrl?: string
  website?: string
  references?: string[]
  hasDriveDocs?: boolean
}

export type Recommendation = { provider: ConnectProvider; reasons: string[] }
/** Not connectable here: Instagram and X (coming soon), YouTube Shorts and TikTok (share kit: you post what the crew writes). */
export type ComingSoon = { id: "instagram" | "x" | "youtube" | "tiktok"; name: string; reason: string; shareKit?: boolean }

export type Recommendations = {
  recommended: Recommendation[]
  /** Connectable, not recommended: shown under "Other accounts". */
  other: ConnectProvider[]
  /** Detected or ticked but not connectable yet. */
  comingSoon: ComingSoon[]
  /** No signal at all: every provider is suggested with a general line. */
  generic: boolean
}

const host = (url: string): string => {
  try {
    return new URL(url).hostname.toLowerCase()
  } catch {
    return ""
  }
}
const isHost = (url: string, re: RegExp) => re.test(host(url))
/** "facebook.com/workoptional" for a reason line. */
export const shortUrl = (url: string): string => url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "")

const FACEBOOK = /(^|\.)(facebook|fb)\.com$/
const LINKEDIN = /(^|\.)linkedin\.com$/
const DRIVE = /^(docs|drive)\.google\.com$/

export const GENERIC_REASON = "Most authors start with these."

export function recommendConnections(input: RecommendInput): Recommendations {
  const detected = (input.detectedSocials ?? []).filter((s) => typeof s?.url === "string")
  const channels = new Set(input.channels ?? [])
  const links = [...(input.references ?? []), ...(input.website ? [input.website] : [])]
  const reasons: Record<ConnectProvider, string[]> = { facebook: [], linkedin: [], google: [] }

  const found = (provider: string, re: RegExp) => detected.find((s) => s.provider === provider || isHost(s.url, re))
  const fb = found("facebook", FACEBOOK) ?? (input.pageUrl && isHost(input.pageUrl, FACEBOOK) ? { url: input.pageUrl } : undefined) ?? links.map((url) => ({ url })).find((l) => isHost(l.url, FACEBOOK))
  if (fb) reasons.facebook.push(`Found ${shortUrl(fb.url)} on your site`)
  if (channels.has("facebook")) reasons.facebook.push("You said you use Facebook")

  const li = found("linkedin", LINKEDIN) ?? links.map((url) => ({ url })).find((l) => isHost(l.url, LINKEDIN))
  if (li) reasons.linkedin.push(`Found ${shortUrl(li.url)} on your site`)
  if (channels.has("linkedin")) reasons.linkedin.push("You said you use LinkedIn")
  if (input.goal === "leads") reasons.linkedin.push("Good for leads")

  if (input.hasDriveDocs) reasons.google.push("You keep brand docs in Drive")
  if (links.some((l) => isHost(l, DRIVE))) reasons.google.push("Your links include Google Docs")

  const strong = CONNECT_PROVIDERS.filter((p) => reasons[p].length > 0)
  // "Good for leads" alone is a hint, not a signal that the person uses LinkedIn.
  const signals = strong.some((p) => reasons[p].some((r) => r !== "Good for leads"))
  const order: ConnectProvider[] = ["facebook", "linkedin", "google"]
  const recommended = signals
    ? order.filter((p) => reasons[p].length > 0).map((provider) => ({ provider, reasons: reasons[provider] }))
    : order.map((provider) => ({ provider, reasons: reasons[provider].length ? reasons[provider] : [GENERIC_REASON] }))

  const comingSoon: ComingSoon[] = []
  for (const [id, name, re] of [["instagram", "Instagram", /(^|\.)instagram\.com$/], ["x", "X", /(^|\.)(x|twitter)\.com$/]] as const) {
    const hit = found(id, re)
    if (hit) comingSoon.push({ id, name, reason: `Found ${shortUrl(hit.url)} on your site` })
    else if (channels.has(id)) comingSoon.push({ id, name, reason: `You said you use ${name}` })
  }
  for (const [id, name, re] of [["youtube", "YouTube Shorts", /(^|\.)(youtube\.com|youtu\.be)$/], ["tiktok", "TikTok", /(^|\.)tiktok\.com$/]] as const) {
    const hit = found(id, re)
    const why = hit ? `Found ${shortUrl(hit.url)} on your site` : channels.has(id) ? `You use ${name}` : ""
    if (why) comingSoon.push({ id, name, reason: `${why}. The crew writes scripts, captions and images as a share kit; you post them`, shareKit: true })
  }

  return {
    recommended,
    other: order.filter((p) => !recommended.some((r) => r.provider === p)),
    comingSoon,
    generic: !signals,
  }
}
