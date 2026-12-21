// Pure origin rules for the deliberate Website binding. Shared by the server
// service and the browser form so both accept exactly the same values.
//
// A binding stores exact origins, for example https://workoptional.ai. A bare
// domain is read as https. Wildcards, credentials and ports are refused: a
// binding is for a known site, not a pattern.

import { requestOrigin } from "../../widget-security/origins"

const HOST = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/

/** One exact origin, or a bare domain read as https. Null when it is not usable. */
export function normalizeOrigin(value: string): string | null {
  const input = value.trim()
  if (input.includes("://")) {
    let url: URL
    try {
      url = new URL(input)
    } catch {
      return null
    }
    if (url.username || url.password || url.port) return null
    const exact = requestOrigin(input)
    if (!exact || exact.hostname.includes("*")) return null
    if (url.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(url.hostname)) return null
    return exact.origin.toLowerCase()
  }
  const host = input.toLowerCase().replace(/\.$/, "")
  if (!HOST.test(host)) return null
  return `https://${host}`
}

/** Read a list of origins, keeping the order and dropping duplicates. */
export function readOriginList(values: readonly unknown[]): { origins: string[] } | { invalid: true } {
  const origins: string[] = []
  for (const raw of values) {
    if (typeof raw !== "string") return { invalid: true }
    const value = raw.trim()
    if (!value) continue
    const origin = normalizeOrigin(value)
    if (!origin) return { invalid: true }
    if (!origins.includes(origin)) origins.push(origin)
  }
  if (!origins.length || origins.length > 10) return { invalid: true }
  return { origins }
}

/** Host patterns for the widget's origin check, in the same order as the origins. */
export function originPatterns(origins: readonly string[]): string[] {
  return [...new Set(origins.map((origin) => new URL(origin).hostname))]
}