// Website audit (Sonny 12/2026): the crew does not edit the landing page; it
// reviews it. `web.audit` opens the page in headless Chromium, screenshots
// each section, runs basic checks and saves the result as the campaign's
// `website-audit` artifact. `audit.findings` adds the agent's issues and
// proposals per section. The app shows both as a table with the screenshots.
import { randomUUID } from "node:crypto"
import { lookup } from "node:dns/promises"
import { isIP } from "node:net"
import { requireString, ToolError } from "../errors.ts"
import type { FileRecord, Tool, ToolContext } from "../types.ts"
import { blackboardPath } from "./blackboard.ts"
import { chromiumLaunchOptions, type ImageUploader } from "./media-render.ts"
import { buildChecks, jsonLdTypes, rawHtmlWords, type AuditCheck, type CtaTest, type ScreenCheck, type SiteFacts } from "./web-audit-checks.ts"

export const WEBSITE_AUDIT_KEY = "website-audit"
const MAX_SECTIONS = 14

export type AuditSection = { index: number; tag: string; heading: string; text: string; ctas: string[]; forms: number; screenshot: string | null }
export type FindingCategory = "conversion" | "content" | "conflict" | "trust" | "seo" | "geo" | "screens" | "speed" | "accessibility"
/** `section` -1 means the whole page (search, AI answers, speed). */
export type AuditFinding = { section: number; severity: "high" | "medium" | "low"; issue: string; proposal: string; category?: FindingCategory; sources?: string[]; evidence?: string }
/** What the review was checked against: the live page plus the crew's own sources. */
export type AuditSource = { id: string; label: string; ref: string; excerpt: string }
export type WebsiteAudit = {
  url: string
  takenAt: string
  page: { title: string; description: string; h1: number; imagesWithoutAlt: number; loadMs: number; mobileOverflow: boolean; mobileShot: string | null }
  sections: AuditSection[]
  summary: string
  findings: AuditFinding[]
  checks?: AuditCheck[]
  ctaTests?: CtaTest[]
  screens?: ScreenCheck[]
  sources?: AuditSource[]
}

const CATEGORIES: FindingCategory[] = ["conversion", "content", "conflict", "trust", "seo", "geo", "screens", "speed", "accessibility"]
const SCREENS = [
  { width: 390, height: 844, label: "Phone" },
  { width: 820, height: 1180, label: "Tablet" },
  { width: 1440, height: 900, label: "Desktop" },
] as const
/** Campaign files worth checking the page against, when the crew wrote them. */
const SOURCE_KEYS = ["brief", "brand-kit", "facts", "personas", "strategy", "voice-guide", "research"]

function publicIp(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number) as [number, number]
    return !(a === 10 || a === 127 || a === 0 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127))
  }
  const v6 = ip.toLowerCase()
  if (v6.startsWith("::ffff:")) return publicIp(v6.slice(7))
  return !(v6 === "::1" || v6 === "::" || v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe80"))
}

async function publicUrl(raw: string): Promise<URL> {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new ToolError("invalid_input", `"${raw}" is not a URL.`)
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new ToolError("invalid_input", "Only http(s) pages can be audited.")
  const host = url.hostname.replace(/^\[|\]$/g, "")
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => [])
  if (addresses.length === 0 || !addresses.every((a) => publicIp(a.address))) throw new ToolError("invalid_input", "Only public websites can be audited.")
  return url
}

async function loadAudit(ctx: ToolContext, campaignId: string): Promise<WebsiteAudit | null> {
  if (!ctx.files || !ctx.storage) return null
  const row = await ctx.files.findArtifact(campaignId, WEBSITE_AUDIT_KEY)
  const raw = row ? await ctx.storage.get(row.path) : null
  try {
    return raw ? (JSON.parse(raw) as WebsiteAudit) : null
  } catch {
    return null
  }
}

async function saveAudit(ctx: ToolContext, campaignId: string, audit: WebsiteAudit): Promise<void> {
  if (!ctx.files || !ctx.storage || !ctx.workspaceId) throw new ToolError("missing_context", "The website audit needs ctx.files, ctx.storage and ctx.workspaceId.")
  const value = JSON.stringify(audit, null, 2)
  const path = blackboardPath(campaignId, WEBSITE_AUDIT_KEY)
  await ctx.storage.put(path, value)
  const existing = await ctx.files.findArtifact(campaignId, WEBSITE_AUDIT_KEY)
  const record: FileRecord = {
    id: existing?.id ?? randomUUID(),
    workspace_id: existing?.workspace_id ?? ctx.workspaceId,
    campaign_id: campaignId,
    name: WEBSITE_AUDIT_KEY,
    path,
    kind: "blackboard",
    mime_type: "application/json",
    size: Buffer.byteLength(value, "utf8"),
  }
  await ctx.files.upsertArtifact(record)
}

const campaignOf = (ctx: ToolContext): string => {
  if (!ctx.campaignId) throw new ToolError("missing_context", "The website audit belongs to a campaign.")
  return ctx.campaignId
}

type CtaFact = { i: number; text: string; href: string | null; section: number | null }
type PageFacts = Omit<SiteFacts, "rawWords" | "robotsTxt" | "sitemap" | "llmsTxt" | "lcpMs" | "cls" | "bytes" | "requests" | "jsonLdTypes"> & {
  jsonLd: string[]
  sections: Omit<AuditSection, "screenshot">[]
  ctas: CtaFact[]
  mainCta: string
}

/**
 * Runs in the page (a string, so this package needs no DOM types). Marks each
 * section with data-rr-audit and each call to action with data-rr-cta.
 */
const PAGE_FACTS = `(max) => {
  const clean = (s) => (s || "").replace(/\\s+/g, " ").trim()
  const shown = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" }
  const visible = (el) => el.offsetHeight > 120 && (el.innerText || "").trim().length > 30 && !(el.parentElement && el.parentElement.closest("section, header, footer"))
  let candidates = Array.from(document.querySelectorAll("section, footer")).filter(visible)
  if (candidates.length < 3) candidates = Array.from(document.querySelectorAll("header, section, footer, main > div, body > div > div")).filter(visible)
  const unique = candidates.filter((el, i) => candidates.findIndex((o) => o.contains(el)) === i).slice(0, max)
  unique.forEach((el, i) => el.setAttribute("data-rr-audit", String(i)))
  const sectionOf = (el) => { const s = el.closest("[data-rr-audit]"); return s ? Number(s.getAttribute("data-rr-audit")) : null }
  const meta = (sel) => { const m = document.querySelector(sel); return m ? m.getAttribute("content") || "" : "" }
  // Calls to action: buttons and button-like links, never a form's submit button.
  const ACTION = /join|sign|get |buy|order|subscribe|register|start|book a|download|reserve|claim|apply|contact|try|learn more|read|see /i
  const seen = new Set()
  const found = []
  const freq = new Map()
  for (const el of Array.from(document.querySelectorAll("a, button, [role=button]"))) {
    const text = clean(el.textContent).replace(/[.!]$/, "")
    if (text.length < 2 || text.length > 48 || /^skip to/i.test(text)) continue
    if (el.closest("form") || el.getAttribute("type") === "submit") continue
    const href = el.tagName === "A" ? el.getAttribute("href") : null
    const styled = /btn|button|cta/i.test(String(el.className || "")) || el.tagName !== "A"
    const inNav = !!el.closest("nav")
    const action = ACTION.test(text + " ")
    if (inNav ? !action : !(styled || action || (href && href.startsWith("#") && href.length > 1))) continue
    if (action) freq.set(text.toLowerCase(), (freq.get(text.toLowerCase()) || 0) + 1)
    if (!shown(el)) continue
    found.push({ el, text, href, section: sectionOf(el), rank: (sectionOf(el) === 0 ? 0 : sectionOf(el) === null ? 2 : 1) + (action ? 0 : 3) })
  }
  const ctas = found.sort((x, y) => x.rank - y.rank).filter((c) => { const key = c.text.toLowerCase() + "|" + (c.href || ""); if (seen.has(key)) return false; seen.add(key); return true }).slice(0, 10).map((c, i) => { c.el.setAttribute("data-rr-cta", String(i)); return { i, text: c.text, href: c.href, section: c.section } })
  const mainCta = ([...freq.entries()].sort((x, y) => y[1] - x[1])[0] || [""])[0]
  const levels = Array.from(document.querySelectorAll("h1, h2, h3, h4, h5, h6")).map((h) => Number(h.tagName[1]))
  let skips = 0
  for (let k = 1; k < levels.length; k++) if (levels[k] > levels[k - 1] + 1) skips++
  const anchors = Array.from(new Set(Array.from(document.querySelectorAll('a[href^="#"]')).map((a) => a.getAttribute("href")).filter((h) => h && h.length > 1)))
  const broken = anchors.filter((h) => { try { return !document.getElementById(decodeURIComponent(h.slice(1))) } catch { return true } })
  const fields = Array.from(document.querySelectorAll("form input, form select, form textarea")).filter((f) => !["hidden", "submit", "button"].includes(f.getAttribute("type") || ""))
  const labelled = (f) => f.getAttribute("aria-label") || f.getAttribute("aria-labelledby") || f.closest("label") || (f.id && document.querySelector('label[for="' + f.id + '"]'))
  return {
    title: document.title,
    description: meta('meta[name="description"]'),
    canonical: (document.querySelector('link[rel="canonical"]') || {}).href || "",
    lang: document.documentElement.getAttribute("lang") || "",
    h1: document.querySelectorAll("h1").length,
    headingSkips: skips,
    imagesWithoutAlt: Array.from(document.images).filter((img) => !img.hasAttribute("alt")).length,
    images: document.images.length,
    og: { title: !!meta('meta[property="og:title"]'), description: !!meta('meta[property="og:description"]'), image: !!meta('meta[property="og:image"]') },
    noindex: /noindex/i.test(meta('meta[name="robots"]')),
    jsonLd: Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map((s) => s.textContent || ""),
    questionHeadings: Array.from(document.querySelectorAll("h2, h3, h4, summary, dt")).filter((h) => clean(h.textContent).endsWith("?")).length,
    renderedWords: clean(document.body.innerText).split(" ").filter((w) => /[A-Za-z0-9]/.test(w)).length,
    brokenAnchors: broken,
    forms: document.querySelectorAll("form").length,
    formsWithoutLabel: fields.filter((f) => !labelled(f)).length,
    ctas,
    mainCta,
    sections: unique.map((el, i) => {
      const h = el.querySelector("h1, h2, h3")
      return {
        index: i,
        tag: el.tagName.toLowerCase(),
        heading: clean(h && h.textContent).slice(0, 160),
        text: clean(el.innerText).slice(0, 700),
        ctas: Array.from(el.querySelectorAll("a, button")).filter(shown).map((a) => clean(a.textContent)).filter((t) => t.length > 1 && t.length < 40).slice(0, 6),
        forms: el.querySelectorAll("form").length,
      }
    }),
  }
}`

/** Where the visitor is after a click: the section in the middle of the screen, the focused field, an open dialog. */
const AFTER_CLICK = `(() => {
  const mid = innerHeight / 2
  const secs = Array.from(document.querySelectorAll("[data-rr-audit]"))
  let best = null, dist = Infinity
  for (const s of secs) { const r = s.getBoundingClientRect(); const d = r.top <= mid && r.bottom >= mid ? 0 : Math.min(Math.abs(r.top - mid), Math.abs(r.bottom - mid)); if (d < dist) { dist = d; best = s } }
  const a = document.activeElement
  const field = a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) ? (a.getAttribute("type") || a.tagName.toLowerCase()) + " field" : null
  const inView = (el) => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.height > 0 }
  const dialog = Array.from(document.querySelectorAll("dialog[open], [role=dialog], [aria-modal=true]")).some(inView)
  const overlays = Array.from(document.querySelectorAll("body *")).filter((e) => { const s = getComputedStyle(e); if (s.position !== "fixed" || s.display === "none" || s.visibility === "hidden" || Number(s.opacity) < 0.05) return false; const r = e.getBoundingClientRect(); return r.width * r.height > innerWidth * innerHeight * 0.3 }).length
  return { overlays, y: scrollY, section: best ? Number(best.getAttribute("data-rr-audit")) : null, field, dialog, formInView: Array.from(document.querySelectorAll("form")).some(inView) }
})()`

/** One screen size: overflow, the main button on the first screen and in a sticky bar, small targets and text. */
const SCREEN_FACTS = `async (cta) => {
  const shown = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.05 }
  const inView = (el) => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight }
  const ctas = () => Array.from(document.querySelectorAll("a, button")).filter((e) => shown(e) && cta && (e.textContent || "").replace(/\\s+/g, " ").toLowerCase().includes(cta))
  const fixed = (e) => { for (let n = e; n; n = n.parentElement) { const p = getComputedStyle(n).position; if (p === "fixed" || p === "sticky") return true } return false }
  const above = ctas().some(inView)
  const targets = Array.from(document.querySelectorAll("a, button, input, select, textarea")).filter(shown).filter((e) => { const r = e.getBoundingClientRect(); return (r.width < 24 || r.height < 24) && !e.closest("p, li") }).length
  const small = Array.from(document.querySelectorAll("p, li, span, a, small, label")).filter((e) => shown(e) && Array.from(e.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim().length > 3) && parseFloat(getComputedStyle(e).fontSize) < 12).length
  const overflow = document.documentElement.scrollWidth > innerWidth + 1
  window.scrollTo(0, Math.min(1600, document.body.scrollHeight / 3))
  await new Promise((r) => setTimeout(r, 700))
  const sticky = ctas().some((e) => inView(e) && fixed(e))
  window.scrollTo(0, 0)
  return { overflow, above: above || sticky, sticky, targets, small }
}`

/** Lab speed numbers from the load that just happened. */
const SPEED_FACTS = `new Promise((done) => {
  let lcp = 0, cls = 0
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) lcp = e.startTime }).observe({ type: "largest-contentful-paint", buffered: true }) } catch {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) cls += e.value }).observe({ type: "layout-shift", buffered: true }) } catch {}
  setTimeout(() => {
    const res = performance.getEntriesByType("resource")
    const nav = performance.getEntriesByType("navigation")[0]
    const bytes = res.reduce((s, r) => s + (r.transferSize || r.encodedBodySize || 0), 0) + (nav ? nav.transferSize || 0 : 0)
    done({ lcp: Math.round(lcp), cls: Math.round(cls * 1000) / 1000, bytes, requests: res.length + 1 })
  }, 400)
})`

/** A site file (robots.txt, sitemap.xml, llms.txt); null when missing or the SPA's HTML fallback. */
async function siteFile(origin: string, path: string, html = false): Promise<string | null> {
  try {
    const res = await fetch(new URL(path, origin), { signal: AbortSignal.timeout(8_000), redirect: "follow" })
    if (!res.ok) return null
    const text = (await res.text()).slice(0, 200_000)
    if (!html && /^\s*<(!doctype|html)/i.test(text)) return null
    return text
  } catch {
    return null
  }
}

/** The crew's own sources the page is checked against, numbered S1, S2… */
async function gatherSources(ctx: ToolContext, campaignId: string): Promise<(AuditSource & { body: string })[]> {
  const out: (AuditSource & { body: string })[] = []
  const add = (label: string, ref: string, body: string) => {
    const text = body.replace(/\s+/g, " ").trim()
    if (text) out.push({ id: `S${out.length + 1}`, label, ref, excerpt: text.slice(0, 280), body: text.slice(0, 2400) })
  }
  if (ctx.files && ctx.storage) {
    const brand = await ctx.files.findArtifact(null, "brand/profile.md").catch(() => null)
    const brandText = brand ? await ctx.storage.get(brand.path).catch(() => null) : null
    if (brandText) add("Brand kit", "Company brain · brand/profile.md", brandText)
    for (const key of SOURCE_KEYS) {
      const row = await ctx.files.findArtifact(campaignId, key).catch(() => null)
      const text = row ? await ctx.storage.get(row.path).catch(() => null) : null
      if (text) add(`Campaign ${key.replace(/-/g, " ")}`, `Brief & files · ${key}`, text)
    }
  }
  if (ctx.brain) {
    const hits = await ctx.brain.search("confirmed owner book facts prices launch dates claims proof endorsements bestseller", { kinds: ["fact", "product", "brand", "faq", "policy"], limit: 6 }).catch(() => [])
    // Facts the owner confirmed after an earlier review come first and win over the rest.
    const confirmed = (h: { content: string }) => h.content.startsWith("Confirmed by the owner")
    for (const h of [...hits.filter(confirmed), ...hits.filter((h) => !confirmed(h))])
      if (!out.some((o) => o.label === h.title)) add(confirmed(h) ? `Confirmed by you: ${h.title}` : h.title, `Company brain · ${h.kind}`, h.content)
  }
  return out
}

export function createWebAuditTools(options: { upload: ImageUploader | null }): Tool[] {
  const audit: Tool = {
    name: "web.audit",
    effect: "read",
    description:
      "Review a public web page without changing it: screenshots each section, clicks every call to action to see where it really leads, checks phone, tablet and desktop, search (SEO), AI-answer readiness (GEO: AI crawlers, text without JavaScript, structured data, FAQ, llms.txt) and speed (LCP, CLS, weight), and returns the crew's sources (brand kit, campaign files, company brain) to check the page's claims against. Saves the audit for the owner. Then call audit.findings.",
    input_schema: { type: "object", properties: { url: { type: "string", description: "The page to review, e.g. the landing page." } }, required: ["url"] },
    async run(input, ctx: ToolContext) {
      const url = await publicUrl(requireString(input, "url"))
      const campaignId = campaignOf(ctx)
      const { chromium } = await import("playwright-core")
      const browser = await chromium.launch(chromiumLaunchOptions())
      const stamp = Date.now()
      const shot = async (png: Buffer, name: string) =>
        options.upload && ctx.workspaceId
          ? await options.upload({ workspaceId: ctx.workspaceId, campaignId, fileName: `audit/${stamp}-${name}.png`, png }).catch(() => null)
          : null
      try {
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" })
        const started = Date.now()
        await page.goto(url.href, { waitUntil: "load", timeout: 30_000 })
        await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => {})
        const loadMs = Date.now() - started
        const speed = ((await page.evaluate(SPEED_FACTS).catch(() => null)) ?? { lcp: 0, cls: 0, bytes: 0, requests: 0 }) as { lcp: number; cls: number; bytes: number; requests: number }
        // Sections that fade in on scroll stay blank until they have been on screen once.
        await page.evaluate("(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 150)) } window.scrollTo(0, 0) })()")
        await page.waitForTimeout(800)
        const facts = (await page.evaluate(`(${PAGE_FACTS})(${MAX_SECTIONS})`)) as PageFacts
        const sections: AuditSection[] = []
        for (const s of facts.sections) {
          const el = page.locator(`[data-rr-audit="${s.index}"]`)
          await el.scrollIntoViewIfNeeded().catch(() => {})
          await page.waitForTimeout(500)
          const box = await page.evaluate(`(() => { const r = document.querySelector('[data-rr-audit="${s.index}"]').getBoundingClientRect(); return { y: r.top + window.scrollY, height: r.height } })()`).catch(() => null) as { y: number; height: number } | null
          const png = box && box.height > 0 ? await page.screenshot({ fullPage: true, clip: { x: 0, y: box.y, width: 1440, height: Math.min(box.height, 1400) } }).catch(() => null) : null
          sections.push({ ...s, screenshot: png ? await shot(png, `section-${s.index}`) : null })
        }

        // Click every call to action for real and record where it leads (never a form submit).
        const sectionName = (i: number | null) => (i === null ? "" : `Section ${i + 1}${facts.sections[i]?.heading ? ` (${facts.sections[i]!.heading.slice(0, 50)})` : facts.sections[i]?.tag === "footer" ? " (Footer)" : ""}`)
        const ctaTests: CtaTest[] = []
        for (const c of facts.ctas) {
          const base: Omit<CtaTest, "result" | "landsOn" | "formInView"> = { text: c.text, href: c.href, section: c.section }
          try {
            await page.evaluate(`(() => { history.replaceState(null, "", ${JSON.stringify(url.href)}); window.scrollTo(0, 0) })()`)
            const el = page.locator(`[data-rr-cta="${c.i}"]`)
            if (!(await el.isVisible().catch(() => false))) {
              ctaTests.push({ ...base, result: "hidden", landsOn: "not shown on desktop (may be phone-only)", formInView: false })
              continue
            }
            if (c.href && /^(mailto|tel|sms):/i.test(c.href)) {
              ctaTests.push({ ...base, result: "navigates", landsOn: `opens the ${c.href.startsWith("mailto") ? "email" : "phone"} app (${c.href.replace(/^[a-z]+:/i, "").slice(0, 60)})`, formInView: false })
              continue
            }
            const pre = (await page.evaluate(AFTER_CLICK)) as { overlays: number }
            const expandedBefore = await el.getAttribute("aria-expanded").catch(() => null)
            const popup = page.context().waitForEvent("page", { timeout: 2_500 }).catch(() => null)
            await el.scrollIntoViewIfNeeded().catch(() => {})
            const from = (await page.evaluate("scrollY")) as number
            await el.click({ timeout: 4_000, noWaitAfter: true })
            await page.waitForTimeout(1_400)
            const opened = await Promise.race([popup, new Promise<null>((r) => setTimeout(() => r(null), 300))])
            const now = new URL(page.url())
            if (opened) {
              ctaTests.push({ ...base, result: "new-tab", landsOn: `opens ${opened.url()}`, formInView: false })
              await opened.close().catch(() => {})
            } else if (now.origin + now.pathname !== url.origin + url.pathname) {
              ctaTests.push({ ...base, result: "navigates", landsOn: `goes to ${now.href}`, formInView: false })
              await page.goto(url.href, { waitUntil: "load", timeout: 30_000 })
              await page.evaluate(`(${PAGE_FACTS})(${MAX_SECTIONS})`)
            } else {
              const after = (await page.evaluate(AFTER_CLICK)) as { overlays: number; y: number; section: number | null; field: string | null; dialog: boolean; formInView: boolean }
              const expanded = (await el.getAttribute("aria-expanded").catch(() => null)) === "true" && expandedBefore !== "true"
              if (expanded || after.overlays > pre.overlays) after.dialog = true
              const moved = Math.abs(after.y - from) > 40
              const where = [sectionName(after.section), after.field ? `${after.field} focused` : "", after.formInView ? "sign-up form on screen" : ""].filter(Boolean).join(" · ")
              if (after.dialog) ctaTests.push({ ...base, result: "opens-dialog", landsOn: `opens a ${expanded ? "menu" : "panel"}${after.formInView ? " · sign-up form on screen" : ""}`, formInView: after.formInView })
              else if (moved || after.field) ctaTests.push({ ...base, result: "scrolls", landsOn: `scrolls to ${where || "another part of the page"}`, formInView: after.formInView })
              else ctaTests.push({ ...base, result: "none", landsOn: "nothing visible happens", formInView: after.formInView })
              await page.keyboard.press("Escape").catch(() => {})
            }
          } catch (error) {
            ctaTests.push({ ...base, result: "error", landsOn: `could not click: ${String((error as Error).message ?? error).slice(0, 80)}`, formInView: false })
          }
        }

        // Phone, tablet and desktop: overflow, the main button on the first screen, small targets and text.
        const mainCta = facts.mainCta || facts.ctas[0]?.text.toLowerCase() || ""
        const screens: ScreenCheck[] = []
        for (const sz of SCREENS) {
          const ctxScreen = await browser.newContext({ viewport: { width: sz.width, height: sz.height }, deviceScaleFactor: sz.width < 1000 ? 2 : 1, isMobile: sz.width < 600, hasTouch: sz.width < 1000, reducedMotion: "reduce" })
          const tab = await ctxScreen.newPage()
          try {
            await tab.goto(url.href, { waitUntil: "load", timeout: 30_000 })
            await tab.waitForTimeout(900)
            const png = await tab.screenshot().catch(() => null)
            const f = (await tab.evaluate(`(${SCREEN_FACTS})(${JSON.stringify(mainCta)})`)) as { overflow: boolean; above: boolean; sticky: boolean; targets: number; small: number }
            screens.push({ width: sz.width, label: sz.label + (f.sticky ? " · sticky sign-up bar" : ""), overflow: f.overflow, ctaAboveFold: f.above, smallTargets: f.targets, smallText: f.small, shot: png ? await shot(png, `screen-${sz.width}`) : null })
          } catch {
            screens.push({ width: sz.width, label: sz.label, overflow: false, ctaAboveFold: false, smallTargets: 0, smallText: 0, shot: null })
          } finally {
            await ctxScreen.close().catch(() => {})
          }
        }

        // What crawlers and AI assistants get without running JavaScript.
        const [rawHtml, robotsTxt, sitemap, llmsTxt] = await Promise.all([siteFile(url.href, url.pathname + url.search, true), siteFile(url.origin, "/robots.txt"), siteFile(url.origin, "/sitemap.xml"), siteFile(url.origin, "/llms.txt")])
        const site: SiteFacts = {
          ...facts,
          jsonLdTypes: jsonLdTypes(facts.jsonLd),
          rawWords: rawHtml ? rawHtmlWords(rawHtml) : 0,
          robotsTxt,
          sitemap: !!sitemap && /<(urlset|sitemapindex)/i.test(sitemap),
          llmsTxt: !!llmsTxt,
          lcpMs: speed.lcp,
          cls: speed.cls,
          bytes: speed.bytes,
          requests: speed.requests,
        }
        const checks = buildChecks(site, ctaTests, screens)
        const sources = await gatherSources(ctx, campaignId)
        const phone = screens.find((x) => x.width === 390)
        const result: WebsiteAudit = {
          url: url.href,
          takenAt: new Date(stamp).toISOString(),
          page: { title: facts.title, description: facts.description, h1: facts.h1, imagesWithoutAlt: facts.imagesWithoutAlt, loadMs, mobileOverflow: phone?.overflow ?? false, mobileShot: phone?.shot ?? null },
          sections,
          summary: "",
          findings: [],
          checks,
          ctaTests,
          screens,
          sources: sources.map(({ body: _body, ...s }) => s),
        }
        await saveAudit(ctx, campaignId, result)
        return {
          url: result.url,
          checks: checks.filter((c) => c.status !== "pass").map((c) => `${c.status.toUpperCase()} [${c.group}] ${c.label}: ${c.detail}`),
          passed: checks.filter((c) => c.status === "pass").length,
          ctaTests: ctaTests.map((c) => `"${c.text}" (${c.href ?? "button"}, ${sectionName(c.section) || "outside sections"}) → ${c.result}: ${c.landsOn}`),
          screens: screens.map((x) => `${x.label} ${x.width}px: ${x.overflow ? "scrolls sideways" : "fits"}, main button ${x.ctaAboveFold ? "on" : "NOT on"} the first screen, ${x.smallTargets} small targets, ${x.smallText} small text`),
          sections: sections.map(({ screenshot, ...rest }) => ({ ...rest, screenshot: screenshot ? "saved" : "none" })),
          sources: sources.map((x) => ({ id: x.id, label: x.label, ref: x.ref, text: x.body })),
          next:
            "Call audit.findings. Rules: (1) Say what a button does only from ctaTests (real clicks), never from form counts; do not propose something the page already has (a sticky bar, a form the button already scrolls to). (2) Turn FAIL/WARN checks into findings with section -1 when they are page-wide (search, AI answers, speed). (3) Compare every claim on the page (book facts, prices, dates, names, proof, endorsements) with the sources above and your task brief (a source labelled \"Confirmed by you\" is the truth and wins); each difference is a finding with category \"conflict\", the page quote and the source quote in evidence, and sources listing the ids (S1…) or \"Task brief\". (4) Your memory of people, organisations, dates and events is out of date: before a finding about a public fact (a birth or death year, a title, an event), check it with web.search and cite the result URL in sources; if the search agrees with the page there is no finding; if you cannot check it, do not propose a fix from memory: at most a low-severity finding that starts with \"Not verified:\" and asks the owner to confirm. Do not change the page.",
        }
      } finally {
        await browser.close()
      }
    },
  }

  const findings: Tool = {
    name: "audit.findings",
    effect: "write",
    description: "Save your website review for the owner: a short summary and one finding per problem, each tied to a section index from web.audit (-1 for the whole page), with severity, category, the issue, the concrete proposal (new copy, layout or fix), the evidence and the sources it rests on. Nothing on the site changes.",
    input_schema: {
      type: "object",
      properties: {
        summary: { type: "string" },
        findings: {
          type: "array",
          items: {
            type: "object",
            properties: {
              section: { type: "number", description: "Section index from web.audit; -1 for the whole page (search, AI answers, speed)." },
              severity: { type: "string", enum: ["high", "medium", "low"] },
              category: { type: "string", enum: CATEGORIES },
              issue: { type: "string" },
              proposal: { type: "string" },
              evidence: { type: "string", description: "What you measured or quoted: the page text and the source text when they differ." },
              sources: { type: "array", items: { type: "string" }, description: "Source ids from web.audit (S1…), \"Live page\" or \"Task brief\"." },
            },
            required: ["section", "severity", "issue", "proposal"],
          },
        },
      },
      required: ["summary", "findings"],
    },
    async run(input, ctx: ToolContext) {
      const campaignId = campaignOf(ctx)
      const current = await loadAudit(ctx, campaignId)
      if (!current) throw new ToolError("invalid_input", "Run web.audit on the page first.")
      const raw = input as { summary?: unknown; findings?: unknown }
      const list = Array.isArray(raw.findings) ? raw.findings : []
      const parsed: AuditFinding[] = list
        .map((f) => f as Record<string, unknown>)
        .map((f) => {
          const finding: AuditFinding = {
            section: Number(f.section) === -1 ? -1 : Math.max(0, Number(f.section) || 0),
            severity: (["high", "medium", "low"].includes(String(f.severity)) ? String(f.severity) : "medium") as AuditFinding["severity"],
            issue: String(f.issue ?? "").trim().slice(0, 600),
            proposal: String(f.proposal ?? "").trim().slice(0, 1200),
          }
          if (CATEGORIES.includes(f.category as FindingCategory)) finding.category = f.category as FindingCategory
          const evidence = String(f.evidence ?? "").trim().slice(0, 600)
          if (evidence) finding.evidence = evidence
          const sources = Array.isArray(f.sources) ? f.sources.map((x) => String(x).trim().slice(0, 60)).filter(Boolean).slice(0, 4) : []
          if (sources.length) finding.sources = sources
          return finding
        })
        .filter((f) => f.issue && f.proposal)
      if (parsed.length === 0) throw new ToolError("invalid_input", "Give at least one finding with an issue and a proposal.")
      await saveAudit(ctx, campaignId, { ...current, summary: String(raw.summary ?? "").trim().slice(0, 1200), findings: parsed })
      return { saved: parsed.length, high: parsed.filter((f) => f.severity === "high").length }
    },
  }
  return [audit, findings]
}
