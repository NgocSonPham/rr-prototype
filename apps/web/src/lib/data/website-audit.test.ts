import { describe, expect, it } from "vitest"
import { checkGroups, findingsBySection, pageChecks, pageWideFindings, parseWebsiteAudit, sourceName } from "./website-audit"

const audit = {
  url: "https://example.com/", takenAt: "2026-12-10T06:00:00Z",
  page: { title: "Example", description: "", h1: 2, imagesWithoutAlt: 1, loadMs: 1500, mobileOverflow: false, mobileShot: null },
  sections: [
    { index: 0, tag: "section", heading: "Hero", text: "", ctas: ["Join"], forms: 0, screenshot: null },
    { index: 1, tag: "footer", heading: "", text: "", ctas: [], forms: 0, screenshot: null },
  ],
  summary: "s",
  findings: [
    { section: 0, severity: "low", issue: "a", proposal: "b" },
    { section: 0, severity: "high", issue: "c", proposal: "d" },
  ],
}

describe("website audit", () => {
  it("parses the stored JSON and rejects other text", () => {
    expect(parseWebsiteAudit(JSON.stringify(audit))?.sections).toHaveLength(2)
    expect(parseWebsiteAudit("# notes")).toBeNull()
    expect(parseWebsiteAudit(null)).toBeNull()
  })
  it("orders findings by severity within each section", () => {
    const rows = findingsBySection(parseWebsiteAudit(JSON.stringify(audit))!)
    expect(rows[0]!.findings.map((f) => f.severity)).toEqual(["high", "low"])
    expect(rows[1]!.findings).toEqual([])
  })
  it("flags the basic page checks", () => {
    const checks = Object.fromEntries(pageChecks(parseWebsiteAudit(JSON.stringify(audit))!).map((c) => [c.label, c.ok]))
    expect(checks["One main heading (H1)"]).toBe(false)
    expect(checks["Search description"]).toBe(false)
    expect(checks["Load time"]).toBe(true)
    expect(checks["Sign-up form on the page"]).toBe(false)
  })
  it("groups measured checks, keeps page-wide findings apart and names the sources", () => {
    const full = parseWebsiteAudit(JSON.stringify({
      ...audit,
      findings: [...audit.findings, { section: -1, severity: "medium", category: "geo", issue: "No structured data", proposal: "Add Book JSON-LD", sources: ["S1", "Task brief"] }],
      checks: [
        { group: "geo", label: "AI crawlers allowed", status: "pass", detail: "all allowed" },
        { group: "geo", label: "Structured data", status: "fail", detail: "none" },
        { group: "conversion", label: "Buttons lead somewhere", status: "pass", detail: "3 of 3 work" },
      ],
      sources: [{ id: "S1", label: "Brand kit", ref: "Company brain · brand/profile.md", excerpt: "Out 23 Feb 2027" }],
    }))!
    const groups = checkGroups(full)
    expect(groups.map((g) => [g.id, g.passed, g.checks.length])).toEqual([["conversion", 1, 1], ["geo", 1, 2]])
    expect(pageWideFindings(full).map((f) => f.issue)).toEqual(["No structured data"])
    expect(sourceName(full, "S1").label).toBe("S1 · Brand kit")
    expect(sourceName(full, "Task brief").label).toBe("Task brief")
  })
  it("falls back to the basic checks for an older audit", () => {
    expect(checkGroups(parseWebsiteAudit(JSON.stringify(audit))!).some((g) => g.id === "seo")).toBe(true)
  })
})

import { confirmTitle, conflictQuotes } from "./website-audit"

describe("conflicts", () => {
  it("pulls the page quote and the source quote out of the evidence", () => {
    const q = conflictQuotes('Page: "the earlier you pre-order, the less you pay." Source S1 offer: "Join the Book 2 VIP List. Free."')
    expect(q).toEqual({ page: "the earlier you pre-order, the less you pay.", source: "Join the Book 2 VIP List. Free.", sourceName: "S1" })
    expect(conflictQuotes(undefined)).toEqual({ page: "", source: "", sourceName: "Source" })
  })
  it("names the brain fact after the issue", () => {
    expect(confirmTitle({ section: 0, severity: "high", issue: "The page asserts Amazon bestseller for Book 1 while the brand kit bans it", proposal: "x" })).toBe("Website fact: The page asserts Amazon bestseller for Book 1 while the brand kit")
  })
})

import { findingKey } from "./website-audit"

describe("ignored findings", () => {
  it("keys a finding by section and the start of its issue, ignoring spacing and case", () => {
    expect(findingKey({ section: 3, issue: "  The  H1 is weak " })).toBe("3:the h1 is weak")
    expect(findingKey({ section: -1, issue: "No sitemap" })).not.toBe(findingKey({ section: 0, issue: "No sitemap" }))
  })
})
