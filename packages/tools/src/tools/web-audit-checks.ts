// Pure helpers for the website audit (Sonny 12/2026): SEO, GEO (answer
// engines such as ChatGPT, Claude, Perplexity and Google AI Overviews), several
// screens, speed and sign-up checks, each with a pass/warn/fail status, so the
// owner sees measured facts and Inky's proposals rest on them.

export type CheckGroup = "conversion" | "seo" | "geo" | "screens" | "speed"
export type CheckStatus = "pass" | "warn" | "fail"
export type AuditCheck = { group: CheckGroup; label: string; status: CheckStatus; detail: string }

/** What a real click on a call to action did. */
export type CtaTest = {
  text: string
  href: string | null
  section: number | null
  result: "scrolls" | "navigates" | "new-tab" | "opens-dialog" | "none" | "hidden" | "error"
  /** Where the visitor ends up, in words: "Section 10 (Footer) · email field focused". */
  landsOn: string
  formInView: boolean
}

export type ScreenCheck = { width: number; label: string; overflow: boolean; ctaAboveFold: boolean; smallTargets: number; smallText: number; shot: string | null }

/** Facts from the rendered page, the raw HTML and the site files, gathered by web.audit. */
export type SiteFacts = {
  title: string
  description: string
  canonical: string
  lang: string
  h1: number
  headingSkips: number
  imagesWithoutAlt: number
  images: number
  og: { title: boolean; description: boolean; image: boolean }
  noindex: boolean
  jsonLdTypes: string[]
  questionHeadings: number
  renderedWords: number
  rawWords: number
  brokenAnchors: string[]
  robotsTxt: string | null
  sitemap: boolean
  llmsTxt: boolean
  lcpMs: number
  cls: number
  bytes: number
  requests: number
  forms: number
  formsWithoutLabel: number
}

export const AI_CRAWLERS = ["GPTBot", "OAI-SearchBot", "ClaudeBot", "PerplexityBot", "Google-Extended"] as const

/** True when robots.txt lets `agent` fetch the home page (longest group match, `Disallow: /` blocks). */
export function robotsAllows(robots: string | null, agent: string): boolean {
  if (!robots) return true
  const groups: { agents: string[]; disallowAll: boolean; allowAll: boolean }[] = []
  let current: { agents: string[]; disallowAll: boolean; allowAll: boolean } | null = null
  let lastWasAgent = false
  for (const raw of robots.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim()
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/)
    if (!m) continue
    const key = m[1]!.toLowerCase()
    const value = m[2]!.trim()
    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], disallowAll: false, allowAll: false }
        groups.push(current)
      }
      current.agents.push(value.toLowerCase())
      lastWasAgent = true
      continue
    }
    lastWasAgent = false
    if (!current) continue
    if (key === "disallow" && value === "/") current.disallowAll = true
    if (key === "allow" && value === "/") current.allowAll = true
  }
  const name = agent.toLowerCase()
  const group = groups.find((g) => g.agents.includes(name)) ?? groups.find((g) => g.agents.includes("*"))
  return !group || group.allowAll || !group.disallowAll
}

/** Every `@type` in the page's JSON-LD blocks. */
export function jsonLdTypes(blocks: string[]): string[] {
  const out = new Set<string>()
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) return v.forEach(walk)
    if (!v || typeof v !== "object") return
    const t = (v as Record<string, unknown>)["@type"]
    if (typeof t === "string") out.add(t)
    if (Array.isArray(t)) t.forEach((x) => typeof x === "string" && out.add(x))
    Object.values(v as Record<string, unknown>).forEach(walk)
  }
  for (const b of blocks) {
    try {
      walk(JSON.parse(b))
    } catch {
      // a broken block counts as none
    }
  }
  return [...out]
}

/** Words in an HTML string as a crawler without JavaScript sees it. */
export function rawHtmlWords(html: string): number {
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ")
  return text.split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w)).length
}

const st = (ok: boolean, warn = false): CheckStatus => (ok ? "pass" : warn ? "warn" : "fail")

/** The measured checks, grouped; each has a plain detail the owner can read. */
export function buildChecks(f: SiteFacts, ctas: CtaTest[], screens: ScreenCheck[]): AuditCheck[] {
  const checks: AuditCheck[] = []
  const add = (group: CheckGroup, label: string, status: CheckStatus, detail: string) => checks.push({ group, label, status, detail })

  // Sign-up path: what the buttons really do when clicked.
  const tested = ctas.filter((c) => c.result !== "hidden")
  const dead = tested.filter((c) => c.result === "none" || c.result === "error")
  add("conversion", "Buttons lead somewhere (clicked each)", tested.length === 0 ? "warn" : st(dead.length === 0), tested.length === 0 ? "no call-to-action buttons found" : dead.length === 0 ? `${tested.length} of ${tested.length} work` : `${dead.length} do nothing: ${dead.map((c) => `"${c.text}"`).join(", ")}`)
  const toForm = tested.filter((c) => c.formInView)
  if (f.forms > 0) add("conversion", "Sign-up buttons reach the form", st(toForm.length > 0, true), toForm.length > 0 ? `${toForm.length} button(s) land on the form` : "no button lands on the form")
  add("conversion", "Form fields have labels", f.forms === 0 ? "warn" : st(f.formsWithoutLabel === 0, true), f.forms === 0 ? "no form on the page" : f.formsWithoutLabel === 0 ? "all labelled" : `${f.formsWithoutLabel} field(s) without a label`)
  if (f.brokenAnchors.length > 0) add("conversion", "In-page links point to real sections", "fail", `missing targets: ${f.brokenAnchors.slice(0, 5).join(", ")}`)

  // Search (SEO).
  add("seo", "Page title (30–65 characters)", st(f.title.length >= 30 && f.title.length <= 65, f.title.length > 0), f.title ? `${f.title.length} characters` : "missing")
  add("seo", "Search description (70–160)", st(f.description.length >= 70 && f.description.length <= 160, f.description.length > 0), f.description ? `${f.description.length} characters` : "missing")
  add("seo", "One main heading (H1)", st(f.h1 === 1), `${f.h1} found`)
  add("seo", "Headings in order (no skipped levels)", st(f.headingSkips === 0, true), f.headingSkips === 0 ? "in order" : `${f.headingSkips} skip(s)`)
  add("seo", "Image descriptions (alt)", st(f.imagesWithoutAlt === 0, f.imagesWithoutAlt <= 2), f.imagesWithoutAlt === 0 ? `all ${f.images} images` : `${f.imagesWithoutAlt} of ${f.images} missing`)
  add("seo", "Canonical address", st(!!f.canonical, true), f.canonical || "missing")
  add("seo", "Page language set", st(!!f.lang, true), f.lang || "missing")
  add("seo", "Share preview (Open Graph)", st(f.og.title && f.og.image, f.og.title || f.og.image), [f.og.title ? "title" : "", f.og.description ? "description" : "", f.og.image ? "image" : ""].filter(Boolean).join(", ") || "missing")
  add("seo", "Indexable", st(!f.noindex), f.noindex ? "noindex is set" : "yes")
  add("seo", "robots.txt and sitemap", st(f.robotsTxt !== null && f.sitemap, f.robotsTxt !== null || f.sitemap), `robots.txt ${f.robotsTxt !== null ? "found" : "missing"}, sitemap ${f.sitemap ? "found" : "missing"}`)

  // Answer engines (GEO): can AI search read, trust and quote the page?
  const blocked = AI_CRAWLERS.filter((a) => !robotsAllows(f.robotsTxt, a))
  add("geo", "AI crawlers allowed (GPTBot, ClaudeBot, Perplexity…)", st(blocked.length === 0), blocked.length === 0 ? "all allowed" : `blocked: ${blocked.join(", ")}`)
  const share = f.renderedWords > 0 ? Math.min(1, f.rawWords / f.renderedWords) : 0
  add("geo", "Text readable without JavaScript", st(share >= 0.7, share >= 0.3), `${Math.round(share * 100)}% of the words are in the HTML`)
  const wanted = ["Book", "Person", "Organization", "FAQPage"]
  const have = wanted.filter((t) => f.jsonLdTypes.includes(t))
  add("geo", "Structured data (Book, Person, Organization, FAQ)", st(have.length >= 2, have.length > 0 || f.jsonLdTypes.length > 0), f.jsonLdTypes.length ? `found: ${f.jsonLdTypes.slice(0, 6).join(", ")}` : "none")
  add("geo", "Questions answered on the page (FAQ)", st(f.questionHeadings >= 3, f.questionHeadings > 0), `${f.questionHeadings} question heading(s)`)
  add("geo", "llms.txt for AI assistants", st(f.llmsTxt, true), f.llmsTxt ? "found" : "missing")

  // Screens: phone, tablet, desktop.
  for (const s of screens) {
    const issues = [s.overflow ? "scrolls sideways" : "", !s.ctaAboveFold ? "sign-up button below the first screen" : "", s.smallTargets > 0 ? `${s.smallTargets} tap target(s) under 24 px` : "", s.smallText > 0 ? `${s.smallText} text block(s) under 12 px` : ""].filter(Boolean)
    add("screens", `${s.label} (${s.width} px)`, s.overflow ? "fail" : issues.length ? "warn" : "pass", issues.length ? issues.join(", ") : "fits; sign-up button on the first screen")
  }

  // Speed (lab numbers from one load).
  add("speed", "Largest content shows (LCP under 2.5 s)", st(f.lcpMs > 0 && f.lcpMs <= 2500, f.lcpMs <= 4000), f.lcpMs ? `${(f.lcpMs / 1000).toFixed(1)} s` : "not measured")
  add("speed", "Layout stays still (CLS under 0.1)", st(f.cls <= 0.1, f.cls <= 0.25), f.cls.toFixed(2))
  add("speed", "Page weight", st(f.bytes <= 2_500_000, f.bytes <= 5_000_000), `${(f.bytes / 1_000_000).toFixed(1)} MB in ${f.requests} requests`)
  return checks
}
