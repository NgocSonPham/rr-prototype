export function requestOrigin(value: string | null): URL | null {
  if (!value || value.length > 300) return null
  try {
    const url = new URL(value)
    return (url.protocol === "https:" || url.protocol === "http:") && value === url.origin ? url : null
  } catch {
    return null
  }
}

/** Exact entries in the effective visitor allowlist. Wildcards never count as an install origin. */
export function exactWidgetOrigins(patterns: readonly string[], legacyOrigins: readonly string[]): string[] {
  const candidates = patterns.length
    ? patterns.filter((pattern) => !pattern.includes("*")).map((pattern) => `https://${pattern}`)
    : legacyOrigins.map((origin) => origin.toLowerCase())
  return [...new Set(candidates.filter((origin) => !origin.includes("*") && requestOrigin(origin)))]
}

/** The check is for an origin. Discard the page path before making the request. */
export function installationOriginForUrl(input: string): string | null {
  const value = input.trim()
  if (!value || value.startsWith("/")) return null
  try {
    const url = new URL(value.includes("://") ? value : `https://${value}`)
    return url.username || url.password ? null : requestOrigin(url.origin)?.origin ?? null
  } catch {
    return null
  }
}
