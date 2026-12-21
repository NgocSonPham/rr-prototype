"use client"

import * as React from "react"
import { isBrainKind } from "@rr/tools/brain"
import { asSnapshot, itemSummary } from "@/lib/mcp/snapshot"
import { isUuid } from "@/lib/widget-core"
import { lessonSourceHash, parseLessonSource } from "@/lib/website-agent/lesson-source"
import { WEBSITE_AGENT, type BrainDetail, type BrainItem, type SkillDetail, type SkillItem, type VersionRow, type WebsiteAgentData as MockData } from "@/lib/mock/website-agent"
import type { compareDraft, listVersions } from "@/lib/website-agent/versions/service"
import { getClient, IS_MOCK } from "./client"
import { demoWebsite } from "../mock/demo-website"
import { demoAssistant, DEMO_SELECTION, DEMO_WORKSPACE } from "../mock/website-portal"
import { readSelectedAgentId, rememberSelectedAgent } from "./website-agent-selection"
export { readSelectedAgentId } from "./website-agent-selection"
import { mapWebsite, type WebsiteLook } from "./websites"
import { readSelectedWebsiteAgent, readSelectedWebsiteSite, type SiteRow } from "./website-site"
import { exactWidgetOrigins } from "../widget-security/origins"
import { agentLook } from "../agent-avatar"
import { greetingFor } from "../website-agent/greeting"
import { readWebsiteInboxSummary } from "./website-inbox"
import { agentNameError, NAME_TAKEN, normalizeAgentName } from "../website-agent/agent-name"
import type { MemberRole } from "../project-settings"
import { readMyRole } from "./project-role"

export type {
  BrainDetail, BrainItem, BundleChange, FailedTest, SkillDetail, SkillItem,
  Template, TestGroup, Tone, VersionRow, Warning, WebsiteAgentSummary,
} from "@/lib/mock/website-agent"
export { WEBSITE_AGENT }

type Client = NonNullable<ReturnType<typeof getClient>>
type History = Awaited<ReturnType<typeof listVersions>>
type Comparison = Awaited<ReturnType<typeof compareDraft>>
type Version = History["versions"][number]
type Scope = { workspaceId: string; agentId: string; agentName: string }
type InboxSummary = Awaited<ReturnType<typeof readWebsiteInboxSummary>>

export type VersionSelection = {
  action: "publish" | "rollback"
  version: string
  versionId: string
  liveId: string | null
  liveVersion: string
  draftRevision?: string
  changes: string
}

export type WebsiteAgentData = Omit<MockData, "website"> & {
  website: MockData["website"] & { look: WebsiteLook }
  demo?: ReturnType<typeof demoAssistant>["demo"]
  live?: {
    scope: Scope
    site: SiteRow | null
    brain: Record<string, BrainDetail & { sourceHref?: string }>
    skills: Record<string, SkillDetail>
    versions: Record<string, VersionSelection>
    diff: DiffEntry[]
    inboxSummary: { data: InboxSummary; error?: never } | { data?: never; error: string } | null
    overview: {
      publishedVersion: string | null
      draftVersion: string | null
      syncedAt: string | null
      latestSyncSource: string | null
    }
  }
  loading?: boolean
  empty?: boolean
  error?: string
  /** The English/Vietnamese choice saved at Create. Setup metadata only. */
  setupLocale?: string
  /** The signed-in person's role in the project: what the screens offer (canEditContent, canEditGeneral). */
  role?: MemberRole | null
}

function versionName(number: number): string {
  return `v${number}`
}

function sourceName(source: string): string {
  return source.startsWith("mcp:") ? source.slice(4) : "RR"
}

function formatDate(value: string): string {
  return new Date(value).toLocaleString("en-GB", {
    day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
  })
}

const VERSION_ERRORS: Record<string, string> = {
  version_conflict: "The draft or live version changed. Reopen the confirmation to review the latest changes.",
  version_change_forbidden: "Your workspace role cannot confirm this version change.",
  invalid_publish_reason: "Enter a reason of 500 characters or fewer to publish with a QA override.",
  not_signed_in: "Sign in again to change versions.",
}

export class VersionRequestError extends Error {
  constructor(readonly code: string) {
    super(VERSION_ERRORS[code] ?? "The version request could not be completed.")
  }
}

async function versionRequest<T>(client: Client, scope: Scope, action: string, payload = {}): Promise<T> {
  const { data, error } = await client.auth.getSession()
  if (error || !data.session) throw new Error(VERSION_ERRORS.not_signed_in)
  const response = await fetch("/api/website-agent/versions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${data.session.access_token}` },
    body: JSON.stringify({ action, workspace_id: scope.workspaceId, agent_id: scope.agentId, ...payload }),
  })
  const result = await response.json()
  if (!response.ok) throw new VersionRequestError(result.error)
  return result
}

export async function confirmVersion(scope: Scope, target: VersionSelection, makeLive: boolean, overrideQa: boolean, reason: string) {
  const client = getClient()
  if (!client) return
  try {
    await versionRequest(client, scope, target.action, {
      version_id: target.versionId,
      expected_live_version_id: target.liveId,
      expected_draft_revision: target.draftRevision,
      make_live: makeLive,
      override_qa: overrideQa,
      reason,
    })
  } catch (error) {
    if (error instanceof VersionRequestError && error.code === "version_conflict") await refreshWebsiteAgent()
    throw error
  }
  await refreshWebsiteAgent()
}

export async function renameWebsiteAgent(scope: Scope, typed: string) {
  const problem = agentNameError(typed)
  if (problem) throw new Error(problem)
  const name = normalizeAgentName(typed)
  const client = getClient()
  if (!client) return
  const { error } = await client.from("website_agents").update({ name, updated_at: new Date().toISOString() })
    .eq("id", scope.agentId).eq("workspace_id", scope.workspaceId).select("id").single()
  if (error) throw new Error(error.code === "23505" ? NAME_TAKEN : "The agent name could not be saved.")
  await refreshWebsiteAgent()
}

type DiffEntry = {
  icon: "+" | "~" | "−"
  tag: string
  title: string
  before?: string
  after?: string
}

/** Behaviour settings shown in Settings › Personality; the rest are under Knowledge › Handing off. */
const PERSONALITY_KEYS = new Set<string>(["tone", "tone_note", "language", "personality", "examples"])

function makeDiff(diff: Comparison["diff"]): DiffEntry[] {
  if (!diff) return []
  return [
    ...(diff.persona ? [{ icon: "~" as const, tag: "Persona", title: "Agent persona", ...diff.persona }] : []),
    ...(diff.behaviour ?? []).map(({ key, label, before, after }): DiffEntry => ({ icon: "~", tag: PERSONALITY_KEYS.has(key) ? "Personality" : "Handing off", title: label, before, after })),
    ...diff.skills.added.map((skill): DiffEntry => ({ icon: "+", tag: "Skill", title: skill.name, after: skill.markdown })),
    ...diff.skills.changed.map(({ before, after }): DiffEntry => ({
      icon: "~", tag: "Skill", title: after.name, before: before.markdown, after: after.markdown,
    })),
    ...diff.skills.removed.map((skill): DiffEntry => ({ icon: "−", tag: "Skill", title: skill.name, before: skill.markdown })),
    ...diff.brain.added.map((item): DiffEntry => ({ icon: "+", tag: item.kind ?? "Brain", title: item.title ?? item.id, after: item.body ?? "" })),
    ...diff.brain.changed.map(({ before, after }): DiffEntry => ({
      icon: "~", tag: after.kind ?? "Brain", title: after.title ?? after.id, before: before.body ?? "", after: after.body ?? "",
    })),
    ...diff.brain.removed.map((item): DiffEntry => ({ icon: "−", tag: item.kind ?? "Brain", title: item.title ?? item.id, before: item.body ?? "" })),
  ]
}

function versionRow(row: Version, changes: string): VersionRow {
  const draft = row.state === "draft"
  const rolledBack = row.state === "rolled_back"
  return {
    version: versionName(row.number),
    state: row.is_live ? "Live" : draft ? "Draft" : rolledBack ? "Rolled back" : "Published",
    tone: row.is_live ? "ok" : draft ? "warn" : rolledBack ? "bad" : "plain",
    changes: draft ? changes : row.publish_reason ?? "Published",
    bundle: sourceName(row.source),
    qa: draft ? WEBSITE_AGENT.versions.rows[0].qa : WEBSITE_AGENT.versions.rows[1].qa,
    publishedBy: row.published_by ?? "Not published",
    publishedAt: row.published_at ? formatDate(row.published_at) : "",
    action: row.is_live ? undefined : draft ? "publish" : "rollback",
  }
}

function versionTargets(history: History, comparison: Comparison, changes: string, liveVersion: string) {
  const targets: Record<string, VersionSelection> = {}
  for (const row of history.versions) {
    const version = versionName(row.number)
    if (row.is_live) continue
    if (row.state === "draft") {
      const confirmed = comparison.confirmation
      if (!confirmed || confirmed.version_id !== row.id || confirmed.expected_draft_revision !== row.revision ||
        confirmed.expected_live_version_id !== history.agent.live_version_id) continue
      targets[version] = {
        action: "publish", version, versionId: row.id, liveId: confirmed.expected_live_version_id,
        liveVersion, draftRevision: confirmed.expected_draft_revision, changes,
      }
    } else {
      targets[version] = {
        action: "rollback", version, versionId: row.id, liveId: history.agent.live_version_id,
        liveVersion, changes: row.publish_reason ?? "",
      }
    }
  }
  return targets
}

/**
 * Every agent in the workspace, so the directory can offer a way back to an
 * agent other than the selected one. The selected id is still a convenience:
 * the caller re-reads it with `.eq("workspace_id")`.
 */
async function readAgentDirectory(client: Client, workspaceId: string): Promise<WebsiteAgentData["agents"]> {
  const [agentsRead, versionsRead, sitesRead] = await Promise.all([
    client.from("website_agents").select("id, name, live_version_id")
      .eq("workspace_id", workspaceId).order("created_at").order("id"),
    client.from("website_agent_versions").select("id, number").eq("workspace_id", workspaceId),
    client.from("chat_widgets").select("id, agent_id, name, allowed_patterns, allowed_origins, avatar_url, accent")
      .eq("workspace_id", workspaceId).not("agent_id", "is", null)
      .order("created_at").order("id"),
  ])
  if (agentsRead.error) throw new Error("The website agents could not be loaded.")
  const numbers = new Map((versionsRead.data ?? []).map((row) => [row.id, row.number] as const))
  const sites = new Map<string, NonNullable<typeof sitesRead.data>>()
  for (const row of sitesRead.data ?? []) {
    if (row.agent_id) sites.set(row.agent_id, [...sites.get(row.agent_id) ?? [], row])
  }
  return (agentsRead.data ?? []).map((row) => {
    const own = sites.get(row.id) ?? []
    const site = own[0]
    const [origin] = site ? exactWidgetOrigins(site.allowed_patterns ?? [], site.allowed_origins ?? []) : []
    const domain = origin ? new URL(origin).host : site?.name ?? ""
    const number = row.live_version_id ? numbers.get(row.live_version_id) : undefined
    return {
      id: row.id, name: row.name, live: number !== undefined,
      site: domain || undefined, version: number !== undefined ? versionName(number) : undefined,
      ...agentLook(own.map((s) => ({ avatarUrl: s.avatar_url, accent: s.accent }))),
    }
  })
}

async function readWebsiteAgent(client: Client, workspaceId: string, agentId?: string | null): Promise<WebsiteAgentData> {
  const agent = await readSelectedWebsiteAgent(client, workspaceId, agentId)
  if (!agent) return { ...initial, loading: false, empty: true, role: await readMyRole(client, workspaceId) }

  const stored = await readSelectedWebsiteSite(client, workspaceId, agent.id)
  // A greeting the owner never wrote is shown (and edited) as the one visitors get.
  const site = stored && { ...stored, greeting: greetingFor(stored.greeting, agent.name, agent.setup_locale) }
  const inboxRead = site ? readWebsiteInboxSummary(client, { workspaceId, widgetId: site.id }).then(
    (data) => ({ data }),
    () => ({ error: "The site's conversation counts could not be loaded." }),
  ) : null

  const scope = { workspaceId, agentId: agent.id, agentName: agent.name }
  const [history, comparison, { data: usage, error: usageError }, { data: syncCall, error: syncError }, directory, role] = await Promise.all([
    versionRequest<History>(client, scope, "list"),
    versionRequest<Comparison>(client, scope, "diff"),
    site ? client.from("widget_usage_daily").select("cost_usd").eq("widget_id", site.id)
      .eq("workspace_id", workspaceId).eq("day", new Date().toISOString().slice(0, 10)).maybeSingle()
      : { data: null, error: null },
    client.from("mcp_calls").select("created_at").eq("workspace_id", workspaceId).eq("agent_id", agent.id)
      .eq("tool", "sync_agent").eq("status", "ok").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    readAgentDirectory(client, workspaceId),
    readMyRole(client, workspaceId),
  ])
  if (usageError) throw new Error("Website usage could not be loaded.")
  const draft = history.versions.find((row) => row.state === "draft")
  const live = history.versions.find((row) => row.is_live)
  const published = history.versions.find((row) => row.state === "published")
  const latest = draft ?? live
  const refs = [draft?.id, live?.id].filter((id): id is string => !!id)
  const { data: snapshots, error: snapshotError } = refs.length ? await client.from("website_agent_versions")
    .select("id, snapshot").eq("workspace_id", scope.workspaceId).eq("agent_id", scope.agentId).in("id", refs)
    : { data: [], error: null }
  if (snapshotError) throw new Error("Version content could not be loaded.")
  const snapshot = asSnapshot(snapshots?.find((row) => row.id === latest?.id)?.snapshot, agent.persona)
  const liveSnapshot = asSnapshot(snapshots?.find((row) => row.id === live?.id)?.snapshot)
  const brainIds = snapshot.brain_item_ids.filter(isUuid)
  const brainQueries = []
  for (let i = 0; i < brainIds.length; i += 100) {
    brainQueries.push(client.from("brain_items").select("id, title, body, kind, source, source_ref, status, version, updated_at")
      .eq("agent_id", scope.agentId).eq("workspace_id", scope.workspaceId).in("id", brainIds.slice(i, i + 100)))
  }
  const brainResults = await Promise.all(brainQueries)
  if (brainResults.some(({ error }) => error)) throw new Error("The agent brain could not be loaded.")
  const brainRows = new Map(brainResults.flatMap(({ data }) => (data ?? []).map((row) => [row.id, row] as const)))
  const brainItems: BrainItem[] = []
  const brainDetails: NonNullable<WebsiteAgentData["live"]>["brain"] = Object.create(null)
  const liveIds = new Set(liveSnapshot.brain_item_ids)
  for (const id of brainIds) {
    const row = brainRows.get(id)
    if (!row) continue
    const inDraft = !!draft && !liveIds.has(id)
    const source = row.source.startsWith("mcp") ? sourceName(draft?.source ?? live?.source ?? "rr") : row.source
    const meta = `${row.kind} · updated ${formatDate(row.updated_at)}`
    const kind = isBrainKind(row.kind) ? row.kind : "other"
    brainItems.push({ id, kind, name: row.title, meta, tag: inDraft ? "Draft" : source, tone: inDraft ? "warn" : "info", dim: row.status === "archived" })
    const sourceConversation = row.kind === "lesson" ? parseLessonSource(row.source_ref ?? "", "conversations") : undefined
    const sourceHref = sourceConversation && sourceConversation.widgetId === site?.id
      ? lessonSourceHash("conversations", sourceConversation) : undefined
    brainDetails[id] = { title: row.title, source, sourceHref, editLabel: inDraft ? "Draft" : "", meta, body: row.body, editHighlight: "", editNote: "" }
  }
  if (snapshot.persona) {
    const meta = latest ? versionName(latest.number) : "Agent settings"
    brainItems.unshift({ id: "persona", kind: "persona", name: "Agent persona", meta, tag: "Persona", tone: "plain" })
    brainDetails.persona = { title: "Agent persona", source: sourceName(latest?.source ?? "rr"), editLabel: "",
      meta, body: snapshot.persona, editHighlight: "", editNote: "" }
  }

  const liveSkills = new Map(liveSnapshot.skills.map((skill) => [skill.name, skill.markdown]))
  const skillDetails: Record<string, SkillDetail> = Object.create(null)
  const skills: SkillItem[] = snapshot.skills.map((skill) => {
    const changed = !!draft && liveSkills.get(skill.name) !== skill.markdown
    const deferred = skill.deferred === true
    skillDetails[skill.name] = {
      id: skill.name,
      source: sourceName(latest?.source ?? "rr"),
      draftEdit: changed && !deferred ? "Draft edit" : "",
      rows: skill.markdown ? [{ label: "SKILL.md", value: skill.markdown }] : [],
    }
    return {
      id: skill.name,
      status: deferred ? "Off" : changed ? "Draft" : "On",
      tone: deferred ? "plain" : changed ? "warn" : "ok",
      summary: deferred ? "Not turned on for this assistant." : itemSummary(skill.markdown),
    }
  })
  const diff = makeDiff(comparison.diff)
  const changes = `${diff.length} ${diff.length === 1 ? "change" : "changes"}`
  const liveVersion = live ? versionName(live.number) : ""
  const [installOrigin] = site ? exactWidgetOrigins(site.allowed_patterns, site.allowed_origins) : []
  const domain = installOrigin ? new URL(installOrigin).host : site?.name ?? ""
  const syncVersions = history.versions.filter((row) => row.source.startsWith("mcp:"))
    .map((row) => ({ source: sourceName(row.source), at: row.state === "draft" ? row.updated_at : row.created_at }))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  const latestSync = syncVersions[0]
  const syncedAt = syncCall && (!latestSync || Date.parse(syncCall.created_at) > Date.parse(latestSync.at))
    ? syncCall.created_at : latestSync?.at ?? null
  const lastSync = syncedAt ? formatDate(syncedAt) : syncError ? "Sync history unavailable" : "No MCP sync yet"
  const draftName = draft ? `${versionName(draft.number)} draft` : "No draft"
  const mock = WEBSITE_AGENT
  return {
    ...mock,
    role,
    setupLocale: agent.setup_locale,
    site: { ...mock.site, domain, liveVersion },
    website: site ? mapWebsite(site, agent.name, liveVersion, usage?.cost_usd ?? 0)
      : {
        ...mock.website,
        endpoints: { ...mock.website.endpoints, mcp: `${window.location.origin}/api/mcp` },
        apps: [],
        tokens: [],
      },
    agent: {
      ...mock.agent, id: agent.id, name: agent.name, initial: Array.from(agent.name)[0]?.toUpperCase() ?? "",
      syncedVia: syncedAt ? "MCP" : "RR", syncedAt: lastSync,
      live: { label: domain, version: liveVersion },
      draft: draftName,
      knows: { ...mock.agent.knows, brain: brainRows.size, skills: skills.length },
    },
    agents: directory,
    brain: { ...mock.brain, total: brainRows.size, items: brainItems },
    skills: { ...mock.skills, items: skills },
    versions: { ...mock.versions, rows: history.versions.map((row) => versionRow(row, changes)) },
    publish: { ...mock.publish, reason: "", domain, version: draft ? versionName(draft.number) : "", changes },
    sync: { ...mock.sync, title: draft ? `Compare ${versionName(draft.number)} draft` : "No draft to compare",
      summary: draft ? `${changes} from ${sourceName(draft.source)}${liveVersion ? ` compared with ${liveVersion} live` : ""}.` : "" },
    live: {
      scope, site, brain: brainDetails, skills: skillDetails,
      versions: versionTargets(history, comparison, changes, liveVersion), diff,
      inboxSummary: await inboxRead,
      overview: {
        publishedVersion: published ? versionName(published.number) : null,
        draftVersion: draft ? versionName(draft.number) : null,
        syncedAt,
        latestSyncSource: latestSync?.at === syncedAt ? latestSync.source : null,
      },
    },
  }
}

const initial: WebsiteAgentData = IS_MOCK ? { ...demoAssistant(null), role: "owner" } : {
  ...WEBSITE_AGENT,
  // Before the signed read resolves, never show the prototype's connected-app
  // fixture or mock tokens.
  website: { ...WEBSITE_AGENT.website, apps: [], tokens: [] },
  agents: [],
  site: { ...WEBSITE_AGENT.site, domain: "", liveVersion: "" },
  agent: { ...WEBSITE_AGENT.agent, name: "", live: { label: "", version: "" } },
  loading: true,
}
function demoSnapshot(): WebsiteAgentData {
  try {
    return { ...demoAssistant(window.sessionStorage.getItem(DEMO_SELECTION)), role: "owner" }
  } catch {
    return initial
  }
}

let snapshot = IS_MOCK && typeof window !== "undefined" ? demoSnapshot() : initial
let request = 0
let stop: (() => void) | undefined
const listeners = new Set<() => void>()

function broadcast(data: WebsiteAgentData) {
  snapshot = data
  listeners.forEach((listener) => listener())
}

// Remember the agent the operator just created (or is looking at) per
// workspace and signed user, so a reload reopens that exact scoped agent
// instead of whichever row sorts first. The id is always re-read with
// `.eq("workspace_id")`, so a stale id from another workspace falls back to
// the first agent. See ./website-agent-selection for the in-memory handoff
// and the optional, user-scoped persistence.
export async function rememberWebsiteAgent(workspaceId: string, agentId: string): Promise<void> {
  if (IS_MOCK) {
    if (workspaceId !== DEMO_WORKSPACE || !snapshot.agents.some((row) => row.id === agentId)) return
    try { window.sessionStorage.setItem(DEMO_SELECTION, agentId) } catch { /* keep the in-memory selection */ }
    broadcast({ ...demoAssistant(agentId), role: "owner" })
    return
  }
  const client = getClient()
  if (!client) return
  await rememberSelectedAgent(client, workspaceId, agentId)
}

export async function refreshWebsiteAgent() {
  if (IS_MOCK && snapshot.demo) {
    const state = demoWebsite(snapshot.demo.scope)
    broadcast({
      ...snapshot,
      agent: { ...snapshot.agent, live: { ...snapshot.agent.live, version: `v${state.live}` }, draft: state.draft ? `v${state.next}` : "" },
      publish: { ...snapshot.publish, version: state.draft ? `v${state.next}` : "", changes: state.draft ? "1 change" : "" },
    })
    return
  }
  const client = getClient()
  if (!client || !listeners.size) return
  const id = ++request
  try {
    const { data: projects, error } = await client.rpc("list_projects")
    if (id !== request) return
    if (error) throw new Error("The active project could not be loaded.")
    const workspaceId = projects.find((project) => project.active)?.id
    if (!workspaceId) throw new Error("There is no active project.")
    if (snapshot.live?.scope.workspaceId !== workspaceId && snapshot !== initial) broadcast(initial)
    const { data: sessionRead } = await client.auth.getSession()
    const userId = sessionRead.session?.user.id ?? null
    const data = await readWebsiteAgent(client, workspaceId, readSelectedAgentId(workspaceId, userId))
    if (id === request) broadcast(data)
  } catch (error) {
    if (id !== request) return
    broadcast({ ...initial, loading: false, error: error instanceof Error ? error.message : "The website agent could not be loaded." })
  }
}

/**
 * Resolve when the store shows this exact agent. Focus, visibility or the
 * regular interval can start a replacement refresh while navigation is
 * waiting; listening to the store means any winning request satisfies the
 * wait instead of the one call returning early. False means the portal could
 * not open that agent (error, empty workspace or timeout); the caller must not
 * navigate to the previous agent's surface.
 */
export function waitForWebsiteAgent(workspaceId: string, agentId: string, timeoutMs = 15_000): Promise<boolean> {
  if (IS_MOCK) return Promise.resolve(workspaceId === DEMO_WORKSPACE && snapshot.agent.id === agentId)
  const shown = () =>
    snapshot.live?.scope.workspaceId === workspaceId && snapshot.live?.scope.agentId === agentId && !snapshot.loading
  if (shown()) return Promise.resolve(true)
  return new Promise((resolve) => {
    const clock: { timer?: ReturnType<typeof setTimeout> } = {}
    const finish = (value: boolean) => {
      listeners.delete(listener)
      if (clock.timer) clearTimeout(clock.timer)
      resolve(value)
    }
    const listener = () => {
      if (shown()) finish(true)
      else if (!snapshot.loading && (snapshot.error || snapshot.empty)) finish(false)
    }
    listeners.add(listener)
    clock.timer = setTimeout(() => finish(shown()), timeoutMs)
    void refreshWebsiteAgent()
  })
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  if (IS_MOCK) return () => { listeners.delete(listener) }
  if (!stop) {
    void refreshWebsiteAgent()
    // The version tables aren't in the Realtime publication. Refresh when
    // returning from the MCP client, and while an agent screen remains open.
    const refreshVisible = () => {
      if (!document.hidden) void refreshWebsiteAgent()
    }
    const interval = window.setInterval(() => {
      const hash = window.location.hash
      if (hash.startsWith("#website-agents") || hash === "#connections:apps") refreshVisible()
    }, 10_000)
    window.addEventListener("focus", refreshVisible)
    document.addEventListener("visibilitychange", refreshVisible)
    stop = () => {
      window.clearInterval(interval)
      window.removeEventListener("focus", refreshVisible)
      document.removeEventListener("visibilitychange", refreshVisible)
    }
  }
  return () => {
    listeners.delete(listener)
    // Shell breakpoints remount their views in the same commit. Keep the
    // snapshot across that handoff, and clear it when the app actually unmounts.
    queueMicrotask(() => {
      if (listeners.size) return
      stop?.()
      stop = undefined
      request++
      snapshot = initial
    })
  }
}

export function useWebsiteAgent(): WebsiteAgentData {
  return React.useSyncExternalStore(subscribe, () => snapshot, () => initial)
}
