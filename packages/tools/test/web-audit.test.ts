import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { createWebAuditTools, WEBSITE_AUDIT_KEY, type WebsiteAudit } from "../src/index.ts"

function memoryCtx() {
  const store = new Map<string, string>()
  const rows = new Map<string, { name: string; path: string }>()
  return {
    store,
    ctx: {
      workspaceId: "ws",
      campaignId: "c1",
      storage: { put: async (p: string, v: string) => void store.set(p, v), get: async (p: string) => store.get(p) ?? null },
      files: { findArtifact: async (_c: string, n: string) => rows.get(n) ?? null, upsertArtifact: async (r: { name: string; path: string }) => void rows.set(r.name, r) },
    } as never,
    rows,
  }
}

describe("website audit", () => {
  const [audit, findings] = createWebAuditTools({ upload: null })

  it("refuses private and local addresses", async () => {
    const { ctx } = memoryCtx()
    await assert.rejects(audit!.run({ url: "http://127.0.0.1:3000" }, ctx), /public/)
    await assert.rejects(audit!.run({ url: "http://192.168.0.54/" }, ctx), /public/)
    await assert.rejects(audit!.run({ url: "file:///etc/passwd" }, ctx), /http/)
  })

  it("needs an audit before findings, then keeps the sections and adds the findings", async () => {
    const { ctx, store, rows } = memoryCtx()
    await assert.rejects(findings!.run({ summary: "x", findings: [] }, ctx), /web.audit/)
    const base: WebsiteAudit = {
      url: "https://example.com/", takenAt: "2026-12-10T00:00:00Z",
      page: { title: "t", description: "", h1: 1, imagesWithoutAlt: 0, loadMs: 900, mobileOverflow: false, mobileShot: null },
      sections: [{ index: 0, tag: "section", heading: "Hero", text: "Hi", ctas: ["Join"], forms: 0, screenshot: "https://x/s0.png" }],
      summary: "", findings: [],
    }
    store.set("blackboard/c1/website-audit.md", JSON.stringify(base))
    rows.set(WEBSITE_AUDIT_KEY, { name: WEBSITE_AUDIT_KEY, path: "blackboard/c1/website-audit.md" })
    const out = await findings!.run({ summary: "Weak CTA", findings: [{ section: 0, severity: "high", issue: "No form", proposal: "Add an email form" }, { section: 0, severity: "odd", issue: "", proposal: "drop me" }] }, ctx)
    assert.deepEqual(out, { saved: 1, high: 1 })
    const saved = JSON.parse(store.get("blackboard/c1/website-audit.md")!) as WebsiteAudit
    assert.equal(saved.sections[0]!.screenshot, "https://x/s0.png")
    assert.deepEqual(saved.findings, [{ section: 0, severity: "high", issue: "No form", proposal: "Add an email form" }])
    assert.equal(saved.summary, "Weak CTA")
  })
})

import { buildChecks, jsonLdTypes, rawHtmlWords, robotsAllows, type SiteFacts } from "../src/tools/web-audit-checks.ts"

describe("website audit checks", () => {
  it("reads robots.txt groups for AI crawlers", () => {
    const robots = "User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nAllow: /\n"
    assert.equal(robotsAllows(robots, "GPTBot"), false)
    assert.equal(robotsAllows(robots, "ClaudeBot"), true)
    assert.equal(robotsAllows("User-agent: *\nDisallow: /", "PerplexityBot"), false)
    assert.equal(robotsAllows(null, "GPTBot"), true)
  })

  it("collects JSON-LD types and counts words without JavaScript", () => {
    assert.deepEqual(jsonLdTypes(['{"@type":"Book","author":{"@type":"Person"}}', "not json"]).sort(), ["Book", "Person"])
    assert.equal(rawHtmlWords("<html><script>var a = 1</script><h1>Hello world</h1><p>Two&nbsp;more</p></html>"), 4)
  })

  it("judges buttons by the real click, not by where the form is", () => {
    const facts: SiteFacts = {
      title: "WorkOptional: The Ten Commandments for the AI Age", description: "x".repeat(120), canonical: "https://x/", lang: "en", h1: 1, headingSkips: 0,
      imagesWithoutAlt: 0, images: 4, og: { title: true, description: true, image: true }, noindex: false, jsonLdTypes: [], questionHeadings: 0,
      renderedWords: 1000, rawWords: 100, brokenAnchors: [], robotsTxt: "User-agent: ClaudeBot\nDisallow: /", sitemap: false, llmsTxt: false,
      lcpMs: 1800, cls: 0.02, bytes: 1_000_000, requests: 20, forms: 1, formsWithoutLabel: 0,
    }
    const checks = buildChecks(facts, [{ text: "Join", href: "#vip", section: 0, result: "scrolls", landsOn: "scrolls to the footer", formInView: true }], [])
    const by = (label: string) => checks.find((c) => c.label.startsWith(label))!
    assert.equal(by("Buttons lead somewhere").status, "pass")
    assert.equal(by("Sign-up buttons reach the form").status, "pass")
    assert.equal(by("AI crawlers").status, "fail")
    assert.match(by("AI crawlers").detail, /ClaudeBot/)
    assert.equal(by("Text readable without JavaScript").status, "fail")
    assert.equal(by("Structured data").status, "fail")
  })

  it("keeps category, evidence and sources on findings, and page-wide findings as -1", async () => {
    const [, findings] = createWebAuditTools({ upload: null })
    const store = new Map<string, string>([["p", JSON.stringify({ url: "https://x/", takenAt: "", page: {}, sections: [], summary: "", findings: [] })]])
    const ctx = { workspaceId: "ws", campaignId: "c1", storage: { put: async (p: string, v: string) => void store.set(p, v), get: async (p: string) => store.get(p) ?? null }, files: { findArtifact: async () => ({ id: "f", name: WEBSITE_AUDIT_KEY, path: "p" }), upsertArtifact: async () => {} } } as never
    await findings!.run({ summary: "s", findings: [{ section: -1, severity: "high", category: "conflict", issue: "Date differs", proposal: "Use 23 Feb 2027", evidence: "Page: 'Feb 2026' · S1: '23 Feb 2027'", sources: ["S1", "Live page"] }] }, ctx)
    const saved = JSON.parse([...store.entries()].find(([k]) => k !== "p")?.[1] ?? store.get("p")!) as WebsiteAudit
    const f = saved.findings[0]!
    assert.equal(f.section, -1)
    assert.equal(f.category, "conflict")
    assert.deepEqual(f.sources, ["S1", "Live page"])
    assert.match(f.evidence!, /23 Feb 2027/)
  })
})
