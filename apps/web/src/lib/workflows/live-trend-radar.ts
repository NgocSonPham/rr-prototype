import type {
  TrendSourceCategory,
  TrendSourceItem,
  TrendSourceKind,
} from "./trend-sources-store"

export type RawTrendSignal = {
  id: string
  sourceId: string
  sourceName: string
  category: TrendSourceCategory
  title: string
  summary: string
  sourceUrl: string
  publishedAt: string
  featuredPerson?: string
  memeFormat?: string
  weight: 1 | 2 | 3
  isLiveWebSignal: true
}

export type FetchTrendSignalsOptions = {
  focusTopic?: string
  timeoutMs?: number
  maxPerSource?: number
  fetchImpl?: typeof fetch
}

export interface TrendSourceAdapter {
  readonly name: string
  supports(kind: TrendSourceKind): boolean
  fetchSignals(
    source: TrendSourceItem,
    options: Required<Pick<FetchTrendSignalsOptions, "timeoutMs" | "maxPerSource" | "fetchImpl">> & {
      focusTopic?: string
    },
  ): Promise<RawTrendSignal[]>
}

const DEFAULT_TIMEOUT_MS = 4_500
const DEFAULT_MAX_PER_SOURCE = 6
const SUBREDDIT_RE = /^[a-z0-9_]{2,32}$/i
const INJECTION_LINE_RE =
  /\b(ignore previous instructions|system prompt|you are now|execute command|drop table)\b/gi

/**
 * Strict SSRF guard for custom RSS/Atom feed URLs:
 * allows ONLY public HTTPS URLs with no embedded credentials, loopback, private IPv4/IPv6, or metadata hosts.
 */
export function isSafePublicHttpsUrl(raw: string): boolean {
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > 1000) return false
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return false
  }
  if (parsed.protocol !== "https:") return false
  if (parsed.username || parsed.password) return false
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "")
  if (!host || !host.includes(".") && !host.includes(":")) return false
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    return false
  }
  // IPv4 literal check
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) {
    const octets = host.split(".").map((n) => Number(n))
    if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false
    const [a, b] = octets as [number, number, number, number]
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return false
    }
  }
  // IPv6 literal check (block loopback ::1, unspecified ::, ULA fc00::/7, link-local fe80::/10)
  if (host.includes(":")) {
    if (
      host === "::1" ||
      host === "::" ||
      host.startsWith("fc") ||
      host.startsWith("fd") ||
      host.startsWith("fe8") ||
      host.startsWith("fe9") ||
      host.startsWith("fea") ||
      host.startsWith("feb") ||
      host.includes("::ffff:127.") ||
      host.includes("::ffff:10.") ||
      host.includes("::ffff:169.254.") ||
      host.includes("::ffff:192.168.")
    ) {
      return false
    }
  }
  return true
}

/**
 * Strip HTML tags, decode common entities, strip control chars, and neutralize prompt-injection patterns.
 * All external web content is strictly treated as untrusted data.
 */
export function sanitizeExternalSignalText(raw: string, maxLen = 280): string {
  const withoutCdata = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, "$1")
  const decoded = withoutCdata
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/[\x00-\x1F\x7F]/g, " ")
    .replace(INJECTION_LINE_RE, "[redacted]")
    .replace(/\s+/g, " ")
    .trim()
  return decoded.slice(0, maxLen)
}

function extractTag(block: string, tagName: string): string {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, "i")
  const match = re.exec(block)
  return match?.[1]?.trim() ?? ""
}

function extractAtomLink(block: string): string {
  const hrefMatch = /<link\b[^>]*\bhref=["']([^"']+)["'][^>]*\/?>/i.exec(block)
  if (hrefMatch?.[1]) return hrefMatch[1].trim()
  return extractTag(block, "link")
}

export function parseRssOrAtomXml(
  xml: string,
  maxItems = DEFAULT_MAX_PER_SOURCE,
): Array<{ title: string; link: string; summary: string; publishedAt: string }> {
  const entries: Array<{ title: string; link: string; summary: string; publishedAt: string }> = []
  const itemMatches = xml.match(/<(?:item|entry)\b[\s\S]*?<\/(?:item|entry)>/gi) ?? []

  for (const block of itemMatches) {
    if (entries.length >= maxItems) break
    const title = sanitizeExternalSignalText(extractTag(block, "title"), 180)
    const rawLink = extractAtomLink(block) || extractTag(block, "guid")
    const link = rawLink.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, "$1").trim()
    if (!title || !isSafePublicHttpsUrl(link)) continue

    const rawDesc =
      extractTag(block, "description") ||
      extractTag(block, "summary") ||
      extractTag(block, "content") ||
      title
    const summary = sanitizeExternalSignalText(rawDesc, 260)
    const rawDate =
      extractTag(block, "pubDate") ||
      extractTag(block, "published") ||
      extractTag(block, "updated")
    const parsedMs = rawDate ? Date.parse(rawDate) : Number.NaN
    const publishedAt = Number.isFinite(parsedMs)
      ? new Date(parsedMs).toISOString()
      : new Date().toISOString()

    entries.push({ title, link, summary, publishedAt })
  }

  return entries
}

async function fetchTextWithTimeout(
  fetchImpl: typeof fetch,
  url: string,
  timeoutMs: number,
): Promise<string | null> {
  if (!isSafePublicHttpsUrl(url)) return null
  try {
    const res = await fetchImpl(url, {
      method: "GET",
      headers: {
        Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, application/json",
        "User-Agent": "RevenuesRocket-TrendRadar/1.0",
      },
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!res.ok) return null
    return await res.text()
  } catch {
    return null
  }
}

export const RssFeedAdapter: TrendSourceAdapter = {
  name: "rss_feed",
  supports: (kind) => kind === "rss_feed",
  async fetchSignals(source, { timeoutMs, maxPerSource, fetchImpl }) {
    if (!isSafePublicHttpsUrl(source.target)) return []
    const xml = await fetchTextWithTimeout(fetchImpl, source.target, timeoutMs)
    if (!xml) return []
    return parseRssOrAtomXml(xml, maxPerSource).map((entry, idx) => ({
      id: `sig-${source.id}-${idx}`,
      sourceId: source.id,
      sourceName: source.name,
      category: source.category,
      title: entry.title,
      summary: entry.summary,
      sourceUrl: entry.link,
      publishedAt: entry.publishedAt,
      weight: source.weight,
      isLiveWebSignal: true,
    }))
  },
}

export const KeywordQueryAdapter: TrendSourceAdapter = {
  name: "keyword_query",
  supports: (kind) => kind === "keyword_query",
  async fetchSignals(source, { focusTopic, timeoutMs, maxPerSource, fetchImpl }) {
    const queryText = [source.target, focusTopic?.trim() && source.category === "news" ? focusTopic.slice(0, 60) : ""]
      .filter(Boolean)
      .join(" ")
      .trim()
    if (!queryText) return []

    const results: RawTrendSignal[] = []
    const gnewsUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(queryText)}&hl=en-US&gl=US&ceid=US:en`
    const hnUrl = `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(source.target)}&tags=story&hitsPerPage=${Math.min(6, maxPerSource)}`

    const isTech = source.category === "tech_community"
    const [rssXml, hnRaw] = await Promise.all([
      isTech ? Promise.resolve(null) : fetchTextWithTimeout(fetchImpl, gnewsUrl, timeoutMs),
      isTech ? fetchTextWithTimeout(fetchImpl, hnUrl, timeoutMs) : Promise.resolve(null),
    ])

    if (rssXml) {
      for (const [idx, entry] of parseRssOrAtomXml(rssXml, maxPerSource).entries()) {
        results.push({
          id: `sig-${source.id}-gn-${idx}`,
          sourceId: source.id,
          sourceName: source.name,
          category: source.category,
          title: entry.title,
          summary: entry.summary,
          sourceUrl: entry.link,
          publishedAt: entry.publishedAt,
          weight: source.weight,
          isLiveWebSignal: true,
        })
      }
    }

    if (hnRaw) {
      try {
        const parsed = JSON.parse(hnRaw) as {
          hits?: Array<{
            objectID?: string
            title?: string
            url?: string
            created_at?: string
            points?: number
            num_comments?: number
          }>
        }
        for (const [idx, hit] of (parsed.hits ?? []).slice(0, maxPerSource).entries()) {
          const title = sanitizeExternalSignalText(hit.title ?? "", 180)
          const link =
            hit.url && isSafePublicHttpsUrl(hit.url)
              ? hit.url
              : hit.objectID
                ? `https://news.ycombinator.com/item?id=${encodeURIComponent(hit.objectID)}`
                : ""
          if (!title || !isSafePublicHttpsUrl(link)) continue
          results.push({
            id: `sig-${source.id}-hn-${idx}`,
            sourceId: source.id,
            sourceName: source.name,
            category: source.category,
            title,
            summary: `Hacker News discussion (${hit.points ?? 0} points, ${hit.num_comments ?? 0} comments): ${title}`,
            sourceUrl: link,
            publishedAt: hit.created_at ?? new Date().toISOString(),
            weight: source.weight,
            isLiveWebSignal: true,
          })
        }
      } catch {
        // Ignore malformed JSON.
      }
    }

    return results.slice(0, maxPerSource)
  },
}

export const SubredditAdapter: TrendSourceAdapter = {
  name: "subreddit",
  supports: (kind) => kind === "subreddit",
  async fetchSignals(source, { timeoutMs, maxPerSource, fetchImpl }) {
    const subs = source.target
      .split(/[\s,]+/)
      .map((s) => s.replace(/^\/?r\//i, "").trim())
      .filter((s) => SUBREDDIT_RE.test(s))
      .slice(0, 3)

    if (subs.length === 0) return []
    const perSub = Math.max(2, Math.ceil(maxPerSource / subs.length))

    const settled = await Promise.allSettled(
      subs.map(async (sub) => {
        const xml = await fetchTextWithTimeout(
          fetchImpl,
          `https://www.reddit.com/r/${encodeURIComponent(sub)}/hot.rss`,
          timeoutMs,
        )
        if (!xml) return []
        return parseRssOrAtomXml(xml, perSub).map((entry, idx): RawTrendSignal => ({
          id: `sig-${source.id}-${sub}-${idx}`,
          sourceId: source.id,
          sourceName: `r/${sub}`,
          category: source.category,
          title: entry.title,
          summary: entry.summary,
          sourceUrl: entry.link,
          publishedAt: entry.publishedAt,
          memeFormat: source.category === "memes_culture" ? `Community thread (r/${sub})` : undefined,
          weight: source.weight,
          isLiveWebSignal: true,
        }))
      }),
    )

    const out: RawTrendSignal[] = []
    for (const res of settled) {
      if (res.status === "fulfilled") out.push(...res.value)
    }
    return out.slice(0, maxPerSource)
  },
}

export const VoiceWatchlistAdapter: TrendSourceAdapter = {
  name: "voice_watchlist",
  supports: (kind) => kind === "voice_watchlist",
  async fetchSignals(source, { timeoutMs, maxPerSource, fetchImpl }) {
    const people = source.target
      .split(",")
      .map((p) => p.trim())
      .filter((p) => p.length >= 2 && p.length <= 60)
      .slice(0, 4)

    if (people.length === 0) return []
    const perPerson = Math.max(1, Math.ceil(maxPerSource / people.length))

    const settled = await Promise.allSettled(
      people.map(async (person) => {
        const url = `https://news.google.com/rss/search?q=${encodeURIComponent(`"${person}" AI`)}&hl=en-US&gl=US&ceid=US:en`
        const xml = await fetchTextWithTimeout(fetchImpl, url, timeoutMs)
        if (!xml) return []
        return parseRssOrAtomXml(xml, perPerson).map((entry, idx): RawTrendSignal => ({
          id: `sig-${source.id}-${person.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${idx}`,
          sourceId: source.id,
          sourceName: `Voice Watch: ${person}`,
          category: source.category,
          title: entry.title,
          summary: entry.summary,
          sourceUrl: entry.link,
          publishedAt: entry.publishedAt,
          featuredPerson: person,
          weight: source.weight,
          isLiveWebSignal: true,
        }))
      }),
    )

    const out: RawTrendSignal[] = []
    for (const res of settled) {
      if (res.status === "fulfilled") out.push(...res.value)
    }
    return out.slice(0, maxPerSource)
  },
}

export const ConnectorFeedAdapter: TrendSourceAdapter = {
  name: "connector_feed",
  supports: (kind) => kind === "connector_feed",
  async fetchSignals() {
    // Clean extension point for Company Connectors (YouTube, LinkedIn, X) and Custom MCP servers.
    return []
  },
}

export const DEFAULT_TREND_ADAPTERS: readonly TrendSourceAdapter[] = [
  RssFeedAdapter,
  KeywordQueryAdapter,
  SubredditAdapter,
  VoiceWatchlistAdapter,
  ConnectorFeedAdapter,
]

export async function fetchLiveTrendSignals(
  sources: readonly TrendSourceItem[],
  options: FetchTrendSignalsOptions = {},
  adapters: readonly TrendSourceAdapter[] = DEFAULT_TREND_ADAPTERS,
): Promise<{
  signals: RawTrendSignal[]
  sourceStats: Record<string, { fetched: number; ok: boolean }>
}> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const maxPerSource = options.maxPerSource ?? DEFAULT_MAX_PER_SOURCE
  const fetchImpl = options.fetchImpl ?? fetch

  const activeSources = sources.filter((s) => s.enabled && s.status !== "needs_connector")
  const sourceStats: Record<string, { fetched: number; ok: boolean }> = {}

  const settled = await Promise.allSettled(
    activeSources.map(async (source) => {
      const adapter = adapters.find((a) => a.supports(source.kind))
      if (!adapter) {
        sourceStats[source.id] = { fetched: 0, ok: false }
        return []
      }
      const fetched = await adapter.fetchSignals(source, {
        focusTopic: options.focusTopic,
        timeoutMs,
        maxPerSource,
        fetchImpl,
      })
      sourceStats[source.id] = { fetched: fetched.length, ok: fetched.length > 0 }
      return fetched
    }),
  )

  const seenUrls = new Set<string>()
  const seenTitles = new Set<string>()
  const merged: RawTrendSignal[] = []

  for (const res of settled) {
    if (res.status !== "fulfilled") continue
    for (const sig of res.value) {
      const normTitle = sig.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
      const normUrl = sig.sourceUrl.trim().toLowerCase()
      if (!normTitle || seenTitles.has(normTitle) || seenUrls.has(normUrl)) continue
      seenTitles.add(normTitle)
      seenUrls.add(normUrl)
      merged.push(sig)
    }
  }

  merged.sort((a, b) => {
    if (b.weight !== a.weight) return b.weight - a.weight
    return b.publishedAt.localeCompare(a.publishedAt)
  })

  return { signals: merged, sourceStats }
}
