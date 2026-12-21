"use client"

// The Leads view's data: the project's leads, and add, import, update and
// delete. Mock mode (no Supabase) keeps a few fake leads in memory.

import * as React from "react"
import { demoContacts } from "@/lib/data/widget"
import { getClient } from "@/lib/data/client"
import type { LeadInput } from "@/lib/data/lead-import"
import { useInfiniteList } from "@/lib/use-infinite-list"
import {
  addLeads,
  deleteLeads,
  deleteMatchingLeads,
  filterLeads,
  LEAD_STAGES,
  LEADS_PAGE_SIZE,
  readLeadCounts,
  readLeadTags,
  readProjectLead,
  readProjectLeadsPage,
  updateLead,
  type AddLeadsResult,
  type LeadQuery,
  type LeadStage,
  type ProjectLead,
} from "@/lib/data/project-crm"

const at = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString()
let mockLeads: ProjectLead[] = demoContacts.map(({name,channel,topic}, i) => ({
  id: "mock-" + (i+1), email: name.toLowerCase().replace(" ", ".")+"@example.com", name,
  stage: LEAD_STAGES[i % 4], source: channel, widgetId: null, agentId: null, conversationId: null,
  tags: [topic, "Book 2"], createdAt: at(i),
}))

type LeadCounts = Awaited<ReturnType<typeof readLeadCounts>>

/**
 * The Leads list for `q`: pages from the server as the list scrolls (shared
 * infinite list), the number that match, counts per status and the tags in
 * use. `reload` after an add, import, change or delete.
 */
export function useProjectLeads(workspaceId: string | undefined, q: LeadQuery) {
  const [revision, reload] = React.useReducer((value: number) => value + 1, 0)
  const client = getClient()
  const enabled = Boolean(workspaceId)
  const key = JSON.stringify([workspaceId, q, revision])
  const list = useInfiniteList<ProjectLead, number, { items: ProjectLead[]; next?: number; total: number }>({
    key,
    enabled,
    errorMessage: "The leads could not be loaded.",
    fetchPage: async (offset = 0, signal) => {
      if (client && workspaceId) return readProjectLeadsPage(client, workspaceId, q, offset, signal)
      const found = filterLeads(mockLeads, q)
      const items = found.slice(offset, offset + LEADS_PAGE_SIZE)
      const end = offset + items.length
      return { items, total: found.length, next: end < found.length ? end : undefined }
    },
  })
  const [extra, setExtra] = React.useState<{ key: string; counts?: LeadCounts; tags?: { tag: string; leads: number }[] }>()
  React.useEffect(() => {
    if (!workspaceId) return
    const request = new AbortController()
    const done = (value: Omit<NonNullable<typeof extra>, "key">) => { if (!request.signal.aborted) setExtra({ key, ...value }) }
    if (!client) {
      const counts = Object.fromEntries(LEAD_STAGES.map((stage) => [stage, filterLeads(mockLeads, { ...q, stage }).length])) as Record<LeadStage, number>
      done({ counts: { project: mockLeads.length, anyStage: filterLeads(mockLeads, { ...q, stage: "" }).length, stages: counts }, tags: [] })
      return
    }
    void Promise.all([readLeadCounts(client, workspaceId, q, request.signal), readLeadTags(client, workspaceId).catch(() => [])]).then(
      ([counts, tags]) => done({ counts, tags }),
      () => done({}),
    )
    return () => request.abort()
  }, [client, key, workspaceId, q])
  const mine = extra?.key === key ? extra : undefined
  return {
    leads: list.items,
    /** Leads that match the search and filters. */
    matching: list.last?.total,
    counts: mine?.counts,
    tags: mine?.tags ?? [],
    loading: list.loading,
    error: list.error,
    control: list.control,
    reload,
  }
}

/** One lead by id (a profile opened by link or from the list). */
export function useProjectLead(workspaceId: string | undefined, id: string | undefined, revision: number) {
  const [result, setResult] = React.useState<{ key: string; lead: ProjectLead | null; error?: string }>()
  const key = JSON.stringify([workspaceId, id, revision])
  React.useEffect(() => {
    const client = getClient()
    if (!workspaceId || !id) return
    let cancelled = false
    const read = client ? readProjectLead(client, workspaceId, id) : Promise.resolve(mockLeads.find((lead) => lead.id === id) ?? null)
    void read.then(
      (lead) => { if (!cancelled) setResult({ key, lead }) },
      (error: Error) => { if (!cancelled) setResult({ key, lead: null, error: error.message }) },
    )
    return () => { cancelled = true }
  }, [key, workspaceId, id])
  const mine = result?.key === key ? result : undefined
  return { lead: mine?.lead ?? undefined, loading: !mine, error: mine?.error }
}

export async function saveLeads(workspaceId: string, rows: LeadInput[], source: "Manual" | "Import"): Promise<AddLeadsResult> {
  const client = getClient()
  if (client) return addLeads(client, workspaceId, rows, source)
  const known = new Set(mockLeads.map((lead) => lead.email))
  const fresh = rows.filter((row) => !known.has(row.email))
  const added = fresh.map((row, index) => ({
    id: `mock-${Date.now()}-${index}`, email: row.email, name: row.name, stage: "new" as const, source, widgetId: null, agentId: null,
    conversationId: null, tags: [], createdAt: new Date().toISOString(),
  }))
  mockLeads = [...added, ...mockLeads]
  return { added: added.length, duplicates: rows.length - added.length, invalid: 0, firstId: added[0]?.id ?? null }
}

export async function changeLead(id: string, patch: { stage?: LeadStage; tags?: string[]; name?: string | null }) {
  const client = getClient()
  if (client) return updateLead(client, id, patch)
  mockLeads = mockLeads.map((lead) => lead.id === id ? { ...lead, ...patch, name: patch.name === undefined ? lead.name : patch.name ?? "" } : lead)
}

export async function removeLeads(ids: string[]) {
  const client = getClient()
  if (client) return deleteLeads(client, ids)
  mockLeads = mockLeads.filter((lead) => !ids.includes(lead.id))
}

/** Deletes every lead that matches `q` (on the server, not just the loaded pages). */
export async function removeMatchingLeads(workspaceId: string, q: LeadQuery) {
  const client = getClient()
  if (client) return deleteMatchingLeads(client, workspaceId, q)
  const gone = new Set(filterLeads(mockLeads, q).map((lead) => lead.id))
  mockLeads = mockLeads.filter((lead) => !gone.has(lead.id))
  return gone.size
}
