// The crew's website review (worker tool `web.audit` + `audit.findings`):
// screenshots per section and the issues with their proposed fixes. Read
// from the campaign's `website-audit` blackboard file.
import * as React from "react"
import type { Row } from "@rr/db"
import { getClient } from "./client"
import { BLACKBOARD_BUCKET, blackboardObjectName } from "./canvas"
import { useLiveRows } from "./realtime"

export const WEBSITE_AUDIT_KEY = "website-audit"

export type AuditSeverity = "high" | "medium" | "low"
export type AuditSection = { index: number; tag: string; heading: string; text: string; ctas: string[]; forms: number; screenshot: string | null }
export type FindingCategory = "conversion" | "content" | "conflict" | "trust" | "seo" | "geo" | "screens" | "speed" | "accessibility"
/** `section` -1 is the whole page (search, AI answers, speed). */
export type AuditFinding = { section: number; severity: AuditSeverity; issue: string; proposal: string; category?: FindingCategory; sources?: string[]; evidence?: string }
export type CheckGroup = "conversion" | "seo" | "geo" | "screens" | "speed"
export type AuditCheck = { group: CheckGroup; label: string; status: "pass" | "warn" | "fail"; detail: string }
export type CtaTest = { text: string; href: string | null; section: number | null; result: "scrolls" | "navigates" | "new-tab" | "opens-dialog" | "none" | "hidden" | "error"; landsOn: string; formInView: boolean }
export type ScreenCheck = { width: number; label: string; overflow: boolean; ctaAboveFold: boolean; smallTargets: number; smallText: number; shot: string | null }
export type AuditSource = { id: string; label: string; ref: string; excerpt: string }
export type WebsiteAudit = {
  url: string
  takenAt: string
  page: { title: string; description: string; h1: number; imagesWithoutAlt: number; loadMs: number; mobileOverflow: boolean; mobileShot: string | null }
  sections: AuditSection[]
  summary: string
  findings: AuditFinding[]
  checks: AuditCheck[]
  ctaTests: CtaTest[]
  screens: ScreenCheck[]
  sources: AuditSource[]
}

const SEVERITY_ORDER: Record<AuditSeverity, number> = { high: 0, medium: 1, low: 2 }

/** Parses the stored audit; null when it is not one. */
export function parseWebsiteAudit(text: string | null | undefined): WebsiteAudit | null {
  if (!text) return null
  try {
    const raw = JSON.parse(text) as Partial<WebsiteAudit>
    if (typeof raw.url !== "string" || !Array.isArray(raw.sections)) return null
    return {
      url: raw.url,
      takenAt: String(raw.takenAt ?? ""),
      page: { title: "", description: "", h1: 0, imagesWithoutAlt: 0, loadMs: 0, mobileOverflow: false, mobileShot: null, ...(raw.page ?? {}) },
      sections: raw.sections,
      summary: String(raw.summary ?? ""),
      findings: Array.isArray(raw.findings) ? raw.findings : [],
      checks: Array.isArray(raw.checks) ? raw.checks : [],
      ctaTests: Array.isArray(raw.ctaTests) ? raw.ctaTests : [],
      screens: Array.isArray(raw.screens) ? raw.screens : [],
      sources: Array.isArray(raw.sources) ? raw.sources : [],
    }
  } catch {
    return null
  }
}

/** Basic page checks as findings-like rows, shown before the crew's own review. */
export function pageChecks(audit: WebsiteAudit): { ok: boolean; label: string; detail: string }[] {
  const p = audit.page
  return [
    { ok: p.title.length > 0 && p.title.length <= 65, label: "Page title", detail: p.title ? `${p.title.length} characters` : "missing" },
    { ok: p.description.length >= 70 && p.description.length <= 160, label: "Search description", detail: p.description ? `${p.description.length} characters` : "missing" },
    { ok: p.h1 === 1, label: "One main heading (H1)", detail: `${p.h1} found` },
    { ok: p.imagesWithoutAlt === 0, label: "Image descriptions (alt)", detail: p.imagesWithoutAlt === 0 ? "all images" : `${p.imagesWithoutAlt} missing` },
    { ok: p.loadMs > 0 && p.loadMs < 3000, label: "Load time", detail: `${(p.loadMs / 1000).toFixed(1)} s` },
    { ok: !p.mobileOverflow, label: "Fits a phone screen", detail: p.mobileOverflow ? "scrolls sideways" : "no sideways scroll" },
    { ok: audit.sections.some((s) => s.forms > 0), label: "Sign-up form on the page", detail: audit.sections.some((s) => s.forms > 0) ? "found" : "no form; buttons only" },
  ]
}

const bySeverity = (a: AuditFinding, b: AuditFinding) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]

/** Findings grouped by section, most severe first; sections without findings keep their place. */
export function findingsBySection(audit: WebsiteAudit): { section: AuditSection; findings: AuditFinding[] }[] {
  return audit.sections.map((section) => ({
    section,
    findings: audit.findings.filter((f) => f.section === section.index).sort(bySeverity),
  }))
}

/** Page-wide findings (search, AI answers, speed) and any whose section is gone. */
export function pageWideFindings(audit: WebsiteAudit): AuditFinding[] {
  const known = new Set(audit.sections.map((s) => s.index))
  return audit.findings.filter((f) => !known.has(f.section)).sort(bySeverity)
}

export const CHECK_GROUPS: { id: CheckGroup; label: string; hint: string }[] = [
  { id: "conversion", label: "Sign-up path", hint: "Every button clicked for real" },
  { id: "screens", label: "Phone, tablet, desktop", hint: "390, 820 and 1440 px" },
  { id: "seo", label: "Search (SEO)", hint: "Google and Bing basics" },
  { id: "geo", label: "AI answers (GEO)", hint: "ChatGPT, Claude, Perplexity, AI Overviews" },
  { id: "speed", label: "Speed", hint: "LCP, CLS, weight" },
]

/** The measured checks per group with how many passed; older audits fall back to the basic checks. */
export function checkGroups(audit: WebsiteAudit): { id: CheckGroup; label: string; hint: string; checks: AuditCheck[]; passed: number }[] {
  const checks: AuditCheck[] = audit.checks.length
    ? audit.checks
    : pageChecks(audit).map((c) => ({ group: c.label.includes("phone") ? "screens" : c.label.includes("Load") ? "speed" : c.label.includes("form") ? "conversion" : "seo", label: c.label, status: c.ok ? "pass" : "fail", detail: c.detail }))
  return CHECK_GROUPS.map((g) => {
    const list = checks.filter((c) => c.group === g.id)
    return { ...g, checks: list, passed: list.filter((c) => c.status === "pass").length }
  }).filter((g) => g.checks.length > 0)
}

/** "S1" → its label; other names ("Task brief", "Live page") stay as they are. */
export function sourceName(audit: WebsiteAudit, id: string): { label: string; ref: string } {
  const s = audit.sources.find((x) => x.id === id)
  return s ? { label: `${s.id} · ${s.label}`, ref: s.ref } : { label: id, ref: "" }
}

/** The campaign's website audit: undefined while loading, null when there is none. */
export function useWebsiteAudit(workspaceId: string | null, campaignId: string | null): WebsiteAudit | null | undefined {
  const client = getClient()
  const { rows } = useLiveRows("files")
  const row = (rows ?? []).find((r: Row<"files">) => r.name === WEBSITE_AUDIT_KEY && r.campaign_id === campaignId && r.kind === "blackboard")
  const key = workspaceId && row ? `${row.path}@${row.size ?? 0}@${row.created_at}` : null
  const [state, setState] = React.useState<{ key: string; audit: WebsiteAudit | null } | null>(null)
  React.useEffect(() => {
    if (!client || !key || !workspaceId || !row) return
    let active = true
    void client.storage
      .from(BLACKBOARD_BUCKET)
      .download(blackboardObjectName(workspaceId, row.path))
      .then(async ({ data }) => {
        const audit = parseWebsiteAudit(data ? await data.text() : null)
        if (active) setState({ key, audit })
      })
    return () => {
      active = false
    }
  }, [client, key, workspaceId, row])
  if (!rows) return undefined
  if (!row) return null
  return state && state.key === key ? state.audit : undefined
}

// --- Owner actions: analyze again, settle a conflict -----------------------------------------

type Rpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: { status?: string; message?: string } | null; error: { message: string } | null }>

/** Asks Inky to run the review again (after the page changed or a conflict was settled). */
export async function rerunWebsiteAudit(campaignId: string, note?: string): Promise<{ ok: boolean; error?: string }> {
  const client = getClient()
  if (!client) return { ok: true }
  const rpc = client.rpc.bind(client) as unknown as Rpc
  const { data, error } = await rpc("website_audit_rerun", { p_campaign_id: campaignId, p_note: note ?? null })
  if (error) return { ok: false, error: error.message }
  if (data?.status === "running") return { ok: false, error: "Inky is already reviewing the page." }
  return data?.status === "queued" ? { ok: true } : { ok: false, error: data?.message ?? `Could not start the review (${data?.status ?? "unknown"}).` }
}

/** Saves the owner's answer to a conflict as a confirmed fact in the company brain. */
export async function confirmFact(campaignId: string, title: string, body: string): Promise<{ ok: boolean; error?: string }> {
  const client = getClient()
  if (!client) return { ok: true }
  const rpc = client.rpc.bind(client) as unknown as Rpc
  const { data, error } = await rpc("brain_confirm_fact", { p_campaign_id: campaignId, p_title: title, p_body: body })
  if (error) return { ok: false, error: error.message }
  return data?.status === "saved" ? { ok: true } : { ok: false, error: data?.message ?? `Not saved (${data?.status ?? "unknown"}).` }
}

/** The brain title a settled conflict is saved under, so the view can tell it is done. */
export function confirmTitle(f: AuditFinding): string {
  const words = f.issue.replace(/\s+/g, " ").trim().split(" ").slice(0, 12).join(" ")
  return `Website fact: ${words}`.slice(0, 200)
}

/** The page quote and the source quote from a conflict's evidence ("Page: "…" Source S1: "…""). */
export function conflictQuotes(evidence: string | undefined): { page: string; source: string; sourceName: string } {
  const text = evidence ?? ""
  const quote = (from: number) => {
    const m = /["“]([^"”]{3,400})["”]/.exec(text.slice(from))
    return m ? m[1]!.trim() : ""
  }
  const p = text.search(/page[^:]{0,20}:/i)
  const s = text.search(/(source|S\d)[^:]{0,40}:/i)
  const name = s >= 0 ? (/(S\d+)/.exec(text.slice(s, s + 40))?.[1] ?? "Source") : "Source"
  return { page: p >= 0 ? quote(p) : "", source: s >= 0 ? quote(s) : "", sourceName: name }
}

/** The review task's state: Working while Inky reviews, so the button can say so. */
export function useAuditTaskState(campaignId: string | null): string | null {
  return useAuditTask(campaignId)?.state ?? null
}

/** The campaign's review step: its code, state and what it waits for. */
export function useAuditTask(campaignId: string | null): { code: string; state: string; after: string[] } | null {
  const { rows } = useLiveRows("tasks")
  // The plan's own review step (created by "Analyze again"), newest first.
  const task = (rows ?? [])
    .filter((t: Row<"tasks">) => t.campaign_id === campaignId && (t.meta as Record<string, unknown> | null)?.kind === "website_review")
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
  return task ? { code: task.code, state: task.state, after: Array.isArray(task.depends_on) ? (task.depends_on as unknown[]).map(String) : [] } : null
}

// --- Ignored findings -----------------------------------------------------------------------

/** A finding's stable key: its section and the start of its issue. */
export function findingKey(f: Pick<AuditFinding, "section" | "issue">): string {
  return `${f.section}:${f.issue.replace(/\s+/g, " ").trim().toLowerCase().slice(0, 200)}`
}

type DismissalTable = {
  select: (cols: string) => { eq: (col: string, v: string) => Promise<{ data: { finding_key: string }[] | null }> }
  insert: (row: Record<string, unknown>) => Promise<{ error: { message: string } | null }>
  delete: () => { eq: (col: string, v: string) => { eq: (col: string, v: string) => Promise<{ error: { message: string } | null }> } }
}

/** The campaign's ignored findings, with ignore and restore. Local state keeps it instant. */
/** A per-campaign set of finding keys in one table (ignored, reviewed), kept in step with the database. */
function useFindingSet(tableName: "audit_dismissals" | "audit_reviews", workspaceId: string | null, campaignId: string | null) {
  const client = getClient()
  const [keys, setKeys] = React.useState<Set<string>>(new Set())
  const table = React.useCallback(() => (client ? (client.from(tableName as never) as unknown as DismissalTable) : null), [client, tableName])
  React.useEffect(() => {
    const t = table()
    if (!t || !campaignId) return
    let active = true
    void t.select("finding_key").eq("campaign_id", campaignId).then(({ data }) => {
      if (active) setKeys(new Set((data ?? []).map((r) => r.finding_key)))
    })
    return () => {
      active = false
    }
  }, [table, campaignId])
  const add = React.useCallback(
    async (f: AuditFinding) => {
      const key = findingKey(f)
      setKeys((k) => new Set(k).add(key))
      const t = table()
      if (!t || !workspaceId || !campaignId) return
      const { error } = await t.insert({ workspace_id: workspaceId, campaign_id: campaignId, finding_key: key, issue: f.issue.slice(0, 1000) })
      if (error && !/duplicate/i.test(error.message)) setKeys((k) => { const n = new Set(k); n.delete(key); return n })
    },
    [table, workspaceId, campaignId],
  )
  const remove = React.useCallback(
    async (f: AuditFinding) => {
      const key = findingKey(f)
      setKeys((k) => { const n = new Set(k); n.delete(key); return n })
      const t = table()
      if (!t || !campaignId) return
      await t.delete().eq("campaign_id", campaignId).eq("finding_key", key)
    },
    [table, campaignId],
  )
  return { has: (f: AuditFinding) => keys.has(findingKey(f)), add, remove }
}

export function useIgnoredFindings(workspaceId: string | null, campaignId: string | null) {
  const set = useFindingSet("audit_dismissals", workspaceId, campaignId)
  return { isIgnored: set.has, ignore: set.add, restore: set.remove }
}

/** Findings the owner has marked as reviewed, so the contents show what is left. */
export function useReviewedFindings(workspaceId: string | null, campaignId: string | null) {
  const set = useFindingSet("audit_reviews", workspaceId, campaignId)
  return { isReviewed: set.has, toggle: (f: AuditFinding) => (set.has(f) ? set.remove(f) : set.add(f)) }
}
