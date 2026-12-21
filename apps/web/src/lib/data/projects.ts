"use client"

import { useEffect, useState } from "react"
import { getClient, IS_MOCK } from "./client"

/** A project: one brand (page, book) with its own crew, campaigns and Inbox. */
export type Project = {
  id: string
  name: string
  slug: string
  active: boolean
  website?: string
  references: string[]
  description?: string
  pageUrl?: string
  language?: string
  /** IANA time zone from Project settings (meta.time_zone). */
  timeZone?: string
  /** The project's logo image (meta.logo_url), uploaded in Project settings. */
  logoUrl?: string
  /** Ollie drafting the brand kit from the onboarding sources (stage/at while running: onboarding progress). */
  brandKit?: {
    status: "queued" | "running" | "ready" | "failed" | "skipped"
    unreadable: string[]
    error?: string
    at?: string
    stage?: "reading" | "socials" | "writing" | "logos"
    detail?: string
    done?: number
    total?: number
  }
  /** First-run onboarding: what step 1 asked. */
  goal?: string
  channels: string[]
  hasDriveDocs: boolean
  /** Social accounts Ollie found on the website (onboarding step 3). */
  detectedSocials: { provider: string; url: string }[]
  /** Onboarding progress; undefined for projects from before onboarding. */
  onboarding?: { step: string; completed: boolean; connectSkipped: boolean; checklistDismissed: boolean }
}

export type NewProject = {
  name: string
  description?: string
  website?: string
  pageUrl?: string
  /** Author profile, posts, articles: anything the crew should read first. */
  references?: string[]
  /** Pasted about-the-brand text: author bio, book blurb, tone notes. */
  brandText?: string
  language?: "vi" | "en"
}

const str = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v.trim() : undefined)

export function mapProject(row: { id: string; name: string; slug: string; active: boolean; meta: unknown }): Project {
  const meta = (row.meta && typeof row.meta === "object" ? row.meta : {}) as Record<string, unknown>
  const refs = Array.isArray(meta.references) ? meta.references.filter((r): r is string => typeof r === "string" && r.trim() !== "") : []
  const pick = (key: string) => (str(meta[key]) ? { [key]: str(meta[key])! } : {})
  const kit = (meta.brand_kit && typeof meta.brand_kit === "object" ? meta.brand_kit : null) as Record<string, unknown> | null
  const kitStr = (k: string) => (kit && typeof kit[k] === "string" ? { [k]: kit[k] as string } : {})
  const kitNum = (k: string) => (kit && typeof kit[k] === "number" ? { [k]: kit[k] as number } : {})
  const brandKit = kit && typeof kit.status === "string"
    ? {
        status: kit.status as NonNullable<Project["brandKit"]>["status"],
        unreadable: Array.isArray(kit.unreadable) ? kit.unreadable.filter((u): u is string => typeof u === "string") : [],
        ...kitStr("error"),
        ...kitStr("at"),
        ...(kitStr("stage") as { stage?: NonNullable<Project["brandKit"]>["stage"] }),
        ...kitStr("detail"),
        ...kitNum("done"),
        ...kitNum("total"),
      }
    : undefined
  const ob = (meta.onboarding && typeof meta.onboarding === "object" ? meta.onboarding : null) as Record<string, unknown> | null
  const onboarding = ob
    ? { step: typeof ob.step === "string" ? ob.step : "profile", completed: ob.completed_at != null, connectSkipped: ob.connect_skipped === true, checklistDismissed: ob.checklist_dismissed === true }
    : undefined
  const socials = Array.isArray(meta.detected_socials)
    ? meta.detected_socials.filter((x): x is { provider: string; url: string } => !!x && typeof x === "object" && typeof (x as { url?: unknown }).url === "string" && typeof (x as { provider?: unknown }).provider === "string")
    : []
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    active: row.active,
    references: refs,
    ...pick("website"),
    ...pick("description"),
    ...pick("pageUrl"),
    ...pick("language"),
    ...(str(meta.time_zone) ? { timeZone: str(meta.time_zone)! } : {}),
    ...(str(meta.logo_url) ? { logoUrl: str(meta.logo_url)! } : {}),
    ...pick("goal"),
    channels: Array.isArray(meta.channels_used) ? meta.channels_used.filter((c): c is string => typeof c === "string") : [],
    hasDriveDocs: meta.has_drive_docs === true,
    detectedSocials: socials.map((x) => ({ provider: x.provider, url: x.url })),
    ...(brandKit ? { brandKit } : {}),
    ...(onboarding ? { onboarding } : {}),
  }
}

/** Links typed one per line or separated by spaces/commas → clean http(s) URLs. */
export function parseLinks(text: string): string[] {
  return [...new Set(text.split(/[\s,]+/).map((s) => s.trim()).filter((s) => /^https?:\/\/\S+\.\S+/.test(s)))]
}

/** The meta stored on the workspace: what the crew reads first in a new project. */
export function projectMeta(input: NewProject): Record<string, unknown> {
  return {
    ...(str(input.description) ? { description: str(input.description) } : {}),
    ...(str(input.website) ? { website: str(input.website) } : {}),
    ...(str(input.pageUrl) ? { pageUrl: str(input.pageUrl) } : {}),
    ...(str(input.brandText) ? { brand_text: str(input.brandText)!.slice(0, 8000) } : {}),
    references: input.references ?? [],
    language: input.language ?? "en",
    created_from: "app",
  }
}

const MOCK: Project[] = [{ id: "mock", name: "WorkOptional", slug: "workoptional", active: true, references: [], channels: [], hasDriveDocs: false, detectedSocials: [] }]

const PROJECTS_CHANGED = "rr:projects-changed"

/** A project setting shown in the shell changed (its logo): every useProjects reads again. */
export function projectsChanged() {
  window.dispatchEvent(new Event(PROJECTS_CHANGED))
}

export function useProjects(pollMs = 0): { projects: Project[]; loading: boolean } {
  const [projects, setProjects] = useState<Project[]>(IS_MOCK ? MOCK : [])
  const [loading, setLoading] = useState(!IS_MOCK)
  useEffect(() => {
    const client = getClient()
    if (IS_MOCK || !client) return
    let live = true
    const load = async () => {
      const { data } = await client.rpc("list_projects" as never)
      if (!live) return
      setProjects(((data ?? []) as Parameters<typeof mapProject>[0][]).map(mapProject))
      setLoading(false)
    }
    void load()
    const timer = pollMs > 0 ? window.setInterval(() => void load(), pollMs) : undefined
    const reload = () => void load()
    window.addEventListener(PROJECTS_CHANGED, reload)
    return () => {
      live = false
      if (timer) window.clearInterval(timer)
      window.removeEventListener(PROJECTS_CHANGED, reload)
    }
  }, [pollMs])
  return { projects, loading }
}

/** Switch the app to another project; the page reloads so every view reads it. */
export async function switchProject(id: string): Promise<{ ok: boolean; error?: string }> {
  const client = getClient()
  if (!client) return { ok: false, error: "Not connected." }
  const { error } = await client.rpc("set_active_project" as never, { ws: id } as never)
  if (error) return { ok: false, error: error.message }
  // This section resolves its agent and widget relative to the active project.
  if (window.location.hash.split(":")[0] !== "#website-agents") window.location.hash = ""
  window.location.reload()
  return { ok: true }
}

/**
 * Create a project (onboarding step 1) and make it active. The crew comes from
 * the current project, or the template crew for a first project. The same
 * requestId twice returns the first project (slow network, double click).
 */
export async function createProject(name: string, meta: Record<string, unknown>, requestId: string): Promise<{ ok: boolean; id?: string; error?: string }> {
  const client = getClient()
  if (!client) return { ok: false, error: "Not connected." }
  const { data, error } = await client.rpc("create_project", { project_name: name.trim(), project_meta: meta as never, client_request_id: requestId })
  if (error) return { ok: false, error: error.message }
  return { ok: true, id: data as string }
}

/** Ask Ollie to draft the active project's brand kit again from its sources. */
export async function regenerateBrandKit(): Promise<{ ok: boolean; error?: string }> {
  const client = getClient()
  if (!client) return { ok: false, error: "Not connected." }
  const { error } = await client.rpc("request_brand_kit" as never)
  return error ? { ok: false, error: error.message } : { ok: true }
}

export type EffortLevel = "Low" | "Medium" | "High"
const EFFORTS: EffortLevel[] = ["Low", "Medium", "High"]
let effortCache: Promise<EffortLevel> | null = null
const effortListeners = new Set<(e: EffortLevel) => void>()

/** The active project's effort (what the smart router is asked for); Medium until set. */
export function useProjectEffort(): [EffortLevel, (e: EffortLevel) => void] {
  const [effort, setLocal] = useState<EffortLevel>("Medium")
  useEffect(() => {
    const client = getClient()
    effortListeners.add(setLocal)
    if (!IS_MOCK && client) {
      effortCache ??= (async () => {
        const { data } = await client.rpc("list_projects" as never)
        const active = ((data ?? []) as { active: boolean; meta: Record<string, unknown> | null }[]).find((p) => p.active)
        const v = String(active?.meta?.effort ?? "").toLowerCase()
        return EFFORTS.find((e) => e.toLowerCase() === v) ?? "Medium"
      })()
      void effortCache.then(setLocal)
    }
    return () => {
      effortListeners.delete(setLocal)
    }
  }, [])
  const set = (e: EffortLevel) => {
    effortCache = Promise.resolve(e)
    for (const listener of effortListeners) listener(e)
    const client = getClient()
    // The query builder only runs once awaited.
    if (!IS_MOCK && client) void (async () => { await client.rpc("update_project_meta" as never, { patch: { effort: e.toLowerCase() } } as never) })()
  }
  return [effort, set]
}
