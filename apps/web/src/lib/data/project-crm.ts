// Project-level Conversations and Leads: the project's sites and assistants
// (for filters and labels) and the leads list. Functions take the Supabase
// client so the system test (project-crm.system.test.ts) runs them as a signed
// in member. RLS decides who may write: owner, admin and Editor.

import type { Row } from "@rr/db"
import { agentLook, type AgentLook } from "../agent-avatar"
import type { getClient } from "./client"
import type { LeadInput } from "./lead-import"
import { LEAD_STAGES, leadStage, type LeadStage } from "./leads-core"

type Client = NonNullable<ReturnType<typeof getClient>>

export { LEAD_STAGES, type LeadStage }
export const LEAD_STAGE_LABEL: Record<LeadStage, string> = { new: "New", engaged: "Engaged", offered: "Offered", won: "Won", lost: "Lost" }

export type ProjectSite = { id: string; label: string; agentId: string | null }
/** An assistant with its picture and color (agent-avatar.ts: its first website with a picture). */
export type ProjectAssistant = { id: string; name: string } & Partial<AgentLook>
export type ProjectDirectory = { sites: ProjectSite[]; assistants: ProjectAssistant[] }

type SiteFields = Pick<Row<"chat_widgets">, "name" | "allowed_patterns" | "allowed_origins">

/** A site's domain: its first allowed host, else its first origin's host, else its name. */
export function siteLabel(site: SiteFields): string {
  if (site.allowed_patterns[0]) return site.allowed_patterns[0]
  for (const origin of site.allowed_origins) {
    try { return new URL(origin).hostname } catch { /* not a URL: try the next one */ }
  }
  return site.name
}

export async function readProjectDirectory(client: Client, workspaceId: string): Promise<ProjectDirectory> {
  const [sites, assistants] = await Promise.all([
    client.from("chat_widgets").select("id, name, allowed_patterns, allowed_origins, agent_id, avatar_url, accent").eq("workspace_id", workspaceId).order("created_at"),
    client.from("website_agents").select("id, name").eq("workspace_id", workspaceId).order("created_at"),
  ])
  if (sites.error || assistants.error) throw new Error("The project's sites and assistants could not be loaded.")
  return {
    sites: sites.data.map((site) => ({ id: site.id, label: siteLabel(site), agentId: site.agent_id })),
    assistants: assistants.data.map((assistant) => ({
      ...assistant,
      ...agentLook(sites.data.filter((site) => site.agent_id === assistant.id).map((site) => ({ avatarUrl: site.avatar_url, accent: site.accent }))),
    })),
  }
}

/**
 * Who took a chat or brought a lead: the assistant's current name (and the
 * assistant, for its avatar), or "No assistant" once it was deleted (with the
 * name it had, when known).
 */
export function assistantLabel(
  item: { agentId?: string | null; agentName?: string }, assistants: readonly ProjectAssistant[],
): { name: string; deleted: boolean; was?: string; assistant?: ProjectAssistant } {
  const current = item.agentId ? assistants.find((a) => a.id === item.agentId) : undefined
  if (current) return { name: current.name, deleted: false, assistant: current }
  if (item.agentId) return { name: item.agentName || "Assistant", deleted: false }
  return { name: "No assistant", deleted: true, ...(item.agentName ? { was: item.agentName } : {}) }
}

// --- leads ---------------------------------------------------------------------------

export type ProjectLead = {
  id: string
  email: string
  name: string
  stage: LeadStage
  /** "Website chat", "Manual", "Import" or a campaign source. */
  source: string
  widgetId: string | null
  agentId: string | null
  conversationId: string | null
  tags: string[]
  createdAt: string
}

export function mapProjectLead(row: Pick<Row<"leads">, "id" | "email" | "name" | "stage" | "source" | "widget_id" | "agent_id" | "conversation_id" | "tags" | "created_at">): ProjectLead {
  return {
    id: row.id,
    email: row.email ?? "",
    name: row.name ?? "",
    stage: leadStage(row.stage),
    source: row.source ?? "",
    widgetId: row.widget_id,
    agentId: row.agent_id,
    conversationId: row.conversation_id,
    tags: row.tags ?? [],
    createdAt: row.created_at,
  }
}

// The Leads list pages on the server: PostgREST returns at most max_rows
// (1000) rows per request, so search, filters, sort and totals run in SQL.

export const LEADS_PAGE_SIZE = 50
/** The Assistant filter value for leads whose assistant was deleted (or never had one). */
export const NO_ASSISTANT = "none"
/** The sources the Source filter offers. */
export const LEAD_SOURCES = ["Website chat", "Manual", "Import"] as const
const LEAD_COLUMNS = "id, email, name, stage, source, widget_id, agent_id, conversation_id, tags, created_at"

/** What the Leads list shows. "" is no filter; `tags` matches leads with any of them. */
export type LeadQuery = { search: string; sort: LeadSort; stage: LeadStage | ""; source: string; assistant: string; tags: string[] }
export const ALL_LEADS: LeadQuery = { search: "", sort: "newest", stage: "", source: "", assistant: "", tags: [] }

/** The filter methods of a Supabase select, count or delete builder (they change it in place). */
export type LeadFilterBuilder = {
  eq(column: string, value: string): unknown
  is(column: string, value: null): unknown
  or(filters: string): unknown
  overlaps(column: string, value: string[]): unknown
}

/** A value inside a PostgREST or() filter: quoted, with backslashes and quotes escaped. */
const quoted = (value: string) => JSON.stringify(value)

/**
 * Narrows a leads query to the project and the filters (not the sort). The same
 * rules build the page, the counts and "delete all matching", so they can't drift.
 * `except` leaves one filter out (the Status counts ignore the chosen status).
 */
export function applyLeadQuery<B extends LeadFilterBuilder>(query: B, workspaceId: string, q: Omit<LeadQuery, "sort">, except?: "stage"): B {
  query.eq("workspace_id", workspaceId)
  if (q.stage && except !== "stage") {
    // Rows with an unknown or empty stage show as New (leadStage), so New matches them too.
    if (q.stage === "new") query.or(`stage.is.null,stage.not.in.(${LEAD_STAGES.filter((s) => s !== "new").join(",")})`)
    else query.eq("stage", q.stage)
  }
  if (q.source) query.eq("source", q.source)
  if (q.assistant === NO_ASSISTANT) query.is("agent_id", null)
  else if (q.assistant) query.eq("agent_id", q.assistant)
  if (q.tags.length) query.overlaps("tags", q.tags)
  const term = q.search.trim()
  if (term) {
    const like = quoted(`%${term.replace(/[\\%_]/g, (char) => `\\${char}`)}%`)
    // Email and name contain the text; a tag matches whole (tags are lowercase).
    query.or(`email.ilike.${like},name.ilike.${like},tags.cs.{${quoted(term.toLowerCase())}}`)
  }
  return query
}

/** One page of the list and the number of leads that match. `next` is the offset of the next page. */
export async function readProjectLeadsPage(client: Client, workspaceId: string, q: LeadQuery, offset = 0, signal?: AbortSignal) {
  const query = applyLeadQuery(client.from("leads").select(LEAD_COLUMNS, { count: "exact" }), workspaceId, q)
  if (q.sort === "email") query.order("email", { ascending: true }).order("id", { ascending: true })
  else query.order("created_at", { ascending: q.sort === "oldest" }).order("id", { ascending: q.sort === "oldest" })
  query.range(offset, offset + LEADS_PAGE_SIZE - 1)
  if (signal) query.abortSignal(signal)
  const { data, error, count } = await query
  if (error || count === null) throw new Error("The leads could not be loaded.")
  const end = offset + data.length
  return { items: data.map(mapProjectLead), total: count, next: data.length === LEADS_PAGE_SIZE && end < count ? end : undefined }
}

/** How many leads the project has, and how many match `q` in each status (ignoring the chosen status). */
export async function readLeadCounts(client: Client, workspaceId: string, q: LeadQuery, signal?: AbortSignal) {
  const count = (stage: LeadStage | "") => {
    const query = applyLeadQuery(client.from("leads").select("id", { count: "exact", head: true }), workspaceId, { ...q, stage }, stage ? undefined : "stage")
    if (signal) query.abortSignal(signal)
    return query
  }
  const all = applyLeadQuery(client.from("leads").select("id", { count: "exact", head: true }), workspaceId, ALL_LEADS)
  if (signal) all.abortSignal(signal)
  const results = await Promise.all([all, count(""), ...LEAD_STAGES.map(count)])
  if (results.some((result) => result.error || result.count === null)) throw new Error("The lead counts could not be loaded.")
  const [project, matching, ...stages] = results.map((result) => result.count!)
  return { project, anyStage: matching, stages: Object.fromEntries(LEAD_STAGES.map((stage, index) => [stage, stages[index]])) as Record<LeadStage, number> }
}

/** The tags in use, most used first (for the Tag filter). */
export async function readLeadTags(client: Client, workspaceId: string): Promise<{ tag: string; leads: number }[]> {
  const { data, error } = await client.rpc("lead_tag_counts", { p_workspace_id: workspaceId })
  if (error) throw new Error("The lead tags could not be loaded.")
  return data
}

/** One lead, for a profile opened by link (it may not be on a loaded page). */
export async function readProjectLead(client: Client, workspaceId: string, id: string): Promise<ProjectLead | null> {
  const { data, error } = await client.from("leads").select(LEAD_COLUMNS).eq("workspace_id", workspaceId).eq("id", id).maybeSingle()
  if (error) throw new Error("This lead could not be loaded.")
  return data ? mapProjectLead(data) : null
}

/** Deletes every lead that matches `q` (the "all N matching" selection). Returns how many went. */
export async function deleteMatchingLeads(client: Client, workspaceId: string, q: LeadQuery): Promise<number> {
  const { error, count } = await applyLeadQuery(client.from("leads").delete({ count: "exact" }), workspaceId, q)
  if (error || !count) throw new Error("The leads could not be deleted. Your role may not allow it.")
  return count
}

export type AddLeadsResult = { added: number; duplicates: number; invalid: number; firstId: string | null }

/** Manual add or one import batch. Duplicates (any case, already in the project) are skipped, not errors. */
export async function addLeads(client: Client, workspaceId: string, leads: LeadInput[], source: "Manual" | "Import"): Promise<AddLeadsResult> {
  const { data, error } = await client.rpc("add_leads", { p_workspace_id: workspaceId, p_leads: leads, p_source: source })
  if (error) throw new Error(error.code === "42501" ? "Your role can see leads but not add them." : "The leads could not be saved. Try again.")
  const result = data as { added: number; duplicates: number; invalid: number; first_id: string | null }
  return { added: result.added, duplicates: result.duplicates, invalid: result.invalid, firstId: result.first_id }
}

export async function updateLead(client: Client, id: string, patch: { stage?: LeadStage; name?: string | null; tags?: string[] }) {
  const { error, count } = await client.from("leads").update(patch, { count: "exact" }).eq("id", id)
  if (error || count === 0) throw new Error("The lead could not be updated. Your role may not allow it.")
}

export async function deleteLeads(client: Client, ids: string[]) {
  const { error, count } = await client.from("leads").delete({ count: "exact" }).in("id", ids)
  if (error || count === 0) throw new Error("The leads could not be deleted. Your role may not allow it.")
}

export type LeadConversation = Pick<Row<"widget_conversations">, "id" | "widget_id" | "status" | "needs_person_at" | "created_at" | "last_message_at" | "agent_id" | "agent_name"> & {
  /** The chat's last message, for the lead's Activity list ("" when it has none). */
  preview: string
}

type LeadConversationRow = Omit<LeadConversation, "preview"> & { widget_messages: { body: string }[] }

/** The chats a lead had: the linked one and any other chat that left the same email. */
export async function readLeadConversations(client: Client, workspaceId: string, lead: Pick<ProjectLead, "email" | "conversationId">): Promise<LeadConversation[]> {
  const escaped = lead.email.replace(/[\\%_]/g, (char) => `\\${char}`)
  const filters = [`visitor_email.ilike.${JSON.stringify(escaped)}`]
  if (lead.conversationId) filters.push(`id.eq.${lead.conversationId}`)
  const { data, error } = await client.from("widget_conversations")
    .select("id, widget_id, status, needs_person_at, created_at, last_message_at, agent_id, agent_name, widget_messages!widget_messages_conversation_id_fkey(body)")
    .eq("workspace_id", workspaceId).or(filters.join(","))
    .eq("widget_messages.workspace_id", workspaceId)
    .order("last_message_at", { ascending: false }).limit(20)
    .order("created_at", { referencedTable: "widget_messages", ascending: false })
    .order("id", { referencedTable: "widget_messages", ascending: false })
    .limit(1, { referencedTable: "widget_messages" })
    .overrideTypes<LeadConversationRow[], { merge: false }>()
  if (error) throw new Error("This lead's conversations could not be loaded.")
  return data.map(({ widget_messages: last, ...chat }) => ({ ...chat, preview: last[0]?.body ?? "" }))
}

/** When the lead agreed to be contacted (leads.consent_at), or null. */
export async function readLeadConsent(client: Client, leadId: string): Promise<string | null> {
  const { data, error } = await client.from("leads").select("consent_at").eq("id", leadId).maybeSingle()
  if (error) throw new Error("This lead's consent could not be loaded.")
  return data?.consent_at ?? null
}

export type LeadSort = "newest" | "oldest" | "email"

/** Pure, the same rules as applyLeadQuery: mock mode and unit tests. */
export function filterLeads(leads: readonly ProjectLead[], q: LeadQuery): ProjectLead[] {
  const term = q.search.trim().toLowerCase()
  const found = leads.filter((lead) =>
    (!term || lead.email.toLowerCase().includes(term) || lead.name.toLowerCase().includes(term) || lead.tags.includes(term))
    && (!q.stage || lead.stage === q.stage)
    && (!q.source || lead.source === q.source)
    && (!q.assistant || (q.assistant === NO_ASSISTANT ? !lead.agentId : lead.agentId === q.assistant))
    && (!q.tags.length || lead.tags.some((tag) => q.tags.includes(tag))))
  return found.sort((a, b) =>
    q.sort === "email" ? a.email.localeCompare(b.email) || a.id.localeCompare(b.id)
      : q.sort === "oldest" ? a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)
        : b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))
}

/** Lowercase tags, no blanks or repeats, at most 20 of 40 characters. */
export function cleanTags(text: string): string[] {
  return [...new Set(text.split(",").map((tag) => tag.trim().toLowerCase().slice(0, 40)).filter(Boolean))].slice(0, 20)
}
