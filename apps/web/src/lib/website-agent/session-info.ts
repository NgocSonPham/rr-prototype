// Session info of a website chat: where the visitor came from, roughly where
// they are and what they use. Captured once, when the chat starts (POST
// /api/widget "send"), and stored in widget_conversations.session_info.
// Everything here is untrusted visitor input: it is cleaned and length-limited
// on the server, read back defensively and only ever rendered as text.

export type SessionInfo = {
  /** The host page's referrer: origin and path, never the query. */
  referrer?: string
  utmSource?: string
  utmMedium?: string
  utmCampaign?: string
  /** ISO 3166-1 alpha-2, from the hosting's geo headers (approximate, from the IP; the IP is not kept). */
  country?: string
  /** ISO 3166-2 subdivision code, e.g. "CA" or "SG". */
  region?: string
  city?: string
  /** IANA time zone of the IP's location. */
  geoTimeZone?: string
  browser?: string
  os?: string
  device?: "Desktop" | "Mobile" | "Tablet"
  /** The browser's language (BCP 47), from the widget. */
  language?: string
  /** The browser's IANA time zone, from the widget. */
  timeZone?: string
}

const MAX_UA = 512
const MAX_UTM = 100
const MAX_REFERRER = 300
const MAX_CITY = 100

/** Plain text: no control or invisible characters, single spaces, at most `max` characters. */
export function cleanText(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined
  const clean = value.slice(0, max * 4).replace(/[\p{Cc}\p{Cf}]/gu, "").replace(/\s+/g, " ").trim().slice(0, max).trim()
  return clean || undefined
}

/** Origin and path of an http(s) URL; no credentials, query or fragment. */
export function cleanReferrer(value: unknown): string | undefined {
  if (typeof value !== "string" || !value || value.length > 2048) return undefined
  try {
    const url = new URL(value)
    if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password) return undefined
    if (/[\p{Cc}\p{Cf}\s]/u.test(url.pathname)) return undefined
    return (url.origin + url.pathname).slice(0, MAX_REFERRER)
  } catch {
    return undefined
  }
}

export function cleanLanguage(value: unknown): string | undefined {
  return typeof value === "string" && value.length <= 35 && /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8}){0,3}$/.test(value) ? value : undefined
}

export function cleanTimeZone(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 64 || !/^[A-Za-z][A-Za-z0-9_+\-/]*$/.test(value)) return undefined
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value })
    return value
  } catch {
    return undefined
  }
}

/** Browser, OS and device type from a User-Agent. Unknown parts are left out. */
export function parseUserAgent(value: unknown): Pick<SessionInfo, "browser" | "os" | "device"> {
  if (typeof value !== "string" || !value) return {}
  const ua = value.slice(0, MAX_UA)
  // Order matters: in-app browsers and Chromium forks also say "Chrome" and "Safari".
  const browser = /FBAN|FBAV|FB_IAB/.test(ua) ? "Facebook app"
    : /Instagram/.test(ua) ? "Instagram app"
      : /Edg(?:e|A|iOS)?\//.test(ua) ? "Edge"
        : /OPR\/|Opera/.test(ua) ? "Opera"
          : /SamsungBrowser\//.test(ua) ? "Samsung Internet"
            : /Firefox\/|FxiOS\//.test(ua) ? "Firefox"
              : /Chrome\/|CriOS\//.test(ua) ? "Chrome"
                : /Version\/[\d.]+.*Safari\//.test(ua) ? "Safari" : undefined
  const os = /iPhone|iPad|iPod/.test(ua) ? "iOS"
    : /Android/.test(ua) ? "Android"
      : /Windows/.test(ua) ? "Windows"
        : /CrOS/.test(ua) ? "ChromeOS"
          : /Macintosh|Mac OS X/.test(ua) ? "macOS"
            : /Linux/.test(ua) ? "Linux" : undefined
  const device = /iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua)) ? "Tablet"
    : /Mobi|iPhone|iPod/.test(ua) ? "Mobile"
      : os ? "Desktop" : undefined
  return { ...(browser && { browser }), ...(os && { os }), ...(device && { device }) }
}

function decodeCity(value: string | null): string | undefined {
  if (!value) return undefined
  try {
    return cleanText(decodeURIComponent(value), MAX_CITY)
  } catch {
    return undefined
  }
}

function compact(info: SessionInfo): SessionInfo | undefined {
  const entries = Object.entries(info).filter(([, value]) => value !== undefined)
  return entries.length ? Object.fromEntries(entries) as SessionInfo : undefined
}

/**
 * The session of a chat's first message. `visit` is what the widget sent
 * (referrer, UTM tags, language, time zone); the request gives the User-Agent
 * and, when `trustGeo` (on Vercel, which sets these headers and overwrites any
 * sent by the client), the approximate location. The IP address is never kept.
 */
export function cleanSessionInfo(visit: unknown, headers: Headers, trustGeo: boolean): SessionInfo | undefined {
  const v = visit && typeof visit === "object" && !Array.isArray(visit) ? visit as Record<string, unknown> : {}
  const country = trustGeo ? headers.get("x-vercel-ip-country")?.toUpperCase() : undefined
  const region = trustGeo ? headers.get("x-vercel-ip-country-region")?.toUpperCase() : undefined
  return compact({
    referrer: cleanReferrer(v.referrer),
    utmSource: cleanText(v.utmSource, MAX_UTM),
    utmMedium: cleanText(v.utmMedium, MAX_UTM),
    utmCampaign: cleanText(v.utmCampaign, MAX_UTM),
    country: country && /^[A-Z]{2}$/.test(country) ? country : undefined,
    region: region && /^[A-Z0-9]{1,3}$/.test(region) ? region : undefined,
    city: trustGeo ? decodeCity(headers.get("x-vercel-ip-city")) : undefined,
    geoTimeZone: trustGeo ? cleanTimeZone(headers.get("x-vercel-ip-timezone")) : undefined,
    ...parseUserAgent(headers.get("user-agent")),
    language: cleanLanguage(v.language),
    timeZone: cleanTimeZone(v.timeZone),
  })
}

/** A stored session read back: only known keys with plain-text values (the column takes any JSON object). */
export function readSessionInfo(value: unknown): SessionInfo | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined
  const v = value as Record<string, unknown>
  const device = v.device === "Desktop" || v.device === "Mobile" || v.device === "Tablet" ? v.device : undefined
  return compact({
    referrer: cleanReferrer(v.referrer),
    utmSource: cleanText(v.utmSource, MAX_UTM),
    utmMedium: cleanText(v.utmMedium, MAX_UTM),
    utmCampaign: cleanText(v.utmCampaign, MAX_UTM),
    country: typeof v.country === "string" && /^[A-Z]{2}$/.test(v.country) ? v.country : undefined,
    region: cleanText(v.region, 3),
    city: cleanText(v.city, MAX_CITY),
    geoTimeZone: cleanTimeZone(v.geoTimeZone),
    browser: cleanText(v.browser, 40),
    os: cleanText(v.os, 40),
    device,
    language: cleanLanguage(v.language),
    timeZone: cleanTimeZone(v.timeZone),
  })
}

export type SessionRow = { label: string; value: string; detail?: string; unknown?: boolean }

const UNKNOWN = "Unknown"

function displayName(type: "region" | "language", code: string): string | undefined {
  try {
    const name = new Intl.DisplayNames(["en"], { type }).of(code)
    return name && name !== code ? name : undefined
  } catch {
    return undefined
  }
}

/** "google.com/search" from "https://www.google.com/search". */
export function referrerLabel(referrer: string): string {
  try {
    const url = new URL(referrer)
    const path = url.pathname === "/" ? "" : url.pathname
    return url.hostname.replace(/^www\./, "") + path
  } catch {
    return referrer
  }
}

function localTime(timeZone: string, now: number): string | undefined {
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" }).format(now)
  } catch {
    return undefined
  }
}

/**
 * The Session panel's rows. A chat that started before sessions were recorded
 * has no session: only its landing page shows. In a recorded session a missing
 * part reads "Unknown" (a local run has no geo headers, so no location).
 */
export function sessionRows(pagePath: string, info: SessionInfo | undefined, now: number = Date.now()): SessionRow[] {
  const rows: SessionRow[] = [{ label: "Started on", value: pagePath || UNKNOWN, unknown: !pagePath }]
  if (!info) return rows

  const utm = [info.utmSource, info.utmMedium, info.utmCampaign].filter(Boolean).join(" · ")
  rows.push({
    label: "Came from",
    value: info.referrer ? referrerLabel(info.referrer) : "Direct",
    ...(utm && { detail: `UTM: ${utm}` }),
  })

  const country = info.country && (displayName("region", info.country) ?? info.country)
  const place = [info.city, info.region, country].filter(Boolean).join(", ")
  const zone = info.timeZone ?? info.geoTimeZone
  const time = zone && localTime(zone, now)
  rows.push({ label: "Location", value: place || UNKNOWN, unknown: !place, ...(time && { detail: `Local time ${time} (${zone})` }) })

  const device = [info.browser, info.os, info.device].filter(Boolean).join(" · ")
  rows.push({ label: "Device", value: device || UNKNOWN, unknown: !device })

  const language = info.language && displayName("language", info.language)
  rows.push({
    label: "Language",
    value: language ?? info.language ?? UNKNOWN,
    unknown: !info.language,
  })
  return rows
}
