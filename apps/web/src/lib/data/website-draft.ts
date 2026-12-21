"use client"

// Browser calls for Duplicate and draft import. Reads use the caller's RLS
// client so only revisions in their projects are offered; writes go through
// the signed-in API routes, which resolve the active project server-side.

import { getClient } from "./client"
import { postWebsiteRequest } from "./website-create"

type Client = NonNullable<ReturnType<typeof getClient>>

/** One assistant that can be copied, and the version a copy takes. */
export type DuplicateSource = {
  agentId: string
  agentName: string
  versionId: string
  number: number
  /** The exact content revision behind this row; a draft id survives edits. */
  revision: string
  /** "draft": its latest changes, published or not. "live": the published version. */
  from: "draft" | "live" | "version"
}

export type DraftTarget = {
  agentId: string
  agentName: string
  versionId: string
  number: number
  revision: string
}

export type AgentRow = { id: string; name: string; setup_locale: string; live_version_id: string | null }
export type VersionRow = { id: string; agent_id: string; number: number; state: string; revision: string }

async function readScope(client: Client, workspaceId: string): Promise<{ agents: AgentRow[]; versions: VersionRow[] }> {
  const [agents, versions] = await Promise.all([
    client.from("website_agents").select("id, name, setup_locale, live_version_id")
      .eq("workspace_id", workspaceId).order("name").order("id"),
    client.from("website_agent_versions").select("id, agent_id, number, state, revision")
      .eq("workspace_id", workspaceId).order("number", { ascending: false }).order("id"),
  ])
  if (agents.error || versions.error) throw new Error("The agent revisions could not be loaded.")
  return { agents: agents.data ?? [], versions: versions.data ?? [] }
}

/**
 * One row per assistant, in name order: its draft when it has one (its latest
 * changes), else its live version, else its newest version.
 */
export function duplicateSources(agents: readonly AgentRow[], versions: readonly VersionRow[]): DuplicateSource[] {
  const rows: DuplicateSource[] = []
  for (const agent of agents) {
    const own = versions.filter((version) => version.agent_id === agent.id)
    const draft = own.find((version) => version.state === "draft")
    const live = own.find((version) => version.id === agent.live_version_id)
    const newest = [...own].sort((a, b) => b.number - a.number)[0]
    const pick = draft ?? live ?? newest
    if (!pick) continue
    rows.push({
      agentId: agent.id, agentName: agent.name, versionId: pick.id, number: pick.number, revision: pick.revision,
      from: pick === draft ? "draft" : pick === live ? "live" : "version",
    })
  }
  return rows
}

export async function listDuplicateSources(client: Client, workspaceId: string): Promise<DuplicateSource[]> {
  const { agents, versions } = await readScope(client, workspaceId)
  return duplicateSources(agents, versions)
}

/** Agents that currently have an unpublished draft this import may write to. */
export async function listDraftTargets(client: Client, workspaceId: string): Promise<DraftTarget[]> {
  const { agents, versions } = await readScope(client, workspaceId)
  const byAgent = new Map(agents.map((agent) => [agent.id, agent]))
  const rows: DraftTarget[] = []
  for (const version of versions) {
    const agent = byAgent.get(version.agent_id)
    if (!agent || version.state !== "draft") continue
    rows.push({
      agentId: agent.id,
      agentName: agent.name,
      versionId: version.id,
      number: version.number,
      revision: version.revision,
    })
  }
  return rows
}

export type DuplicateRequest = {
  workspaceId: string
  requestId: string
  name: string
  sourceAgentId: string
  sourceVersionId: string
  sourceRevision: string
}

export async function duplicateAgent(client: Client, input: DuplicateRequest) {
  const result = await postWebsiteRequest(client, "/api/website-agent/duplicate", {
    workspace_id: input.workspaceId,
    request_id: input.requestId,
    name: input.name,
    source_agent_id: input.sourceAgentId,
    source_version_id: input.sourceVersionId,
    source_revision: input.sourceRevision,
  })
  if (typeof result.agent_id !== "string" || typeof result.version_id !== "string") {
    throw new Error("The agent could not be copied.")
  }
  return { agentId: result.agent_id, versionId: result.version_id, created: result.created === true }
}

export type ImportConflict = {
  kind: string
  message: string
  blocking: boolean
  id?: string
  title?: string
}

export type ImportChanges = {
  persona: { changed: boolean }
  skills: { added: string[]; changed: string[]; unchanged: string[] }
  brain: { added: { title: string; kind: string }[]; changed: { title: string; kind: string }[]; unchanged: number }
}

export type ImportPreview = {
  draft: { agentId: string; versionId: string; number: number; revision: string; liveVersionId: string | null }
  bundle: { format: string; version: number; bytes: number; digest: string }
  changes: ImportChanges
  conflicts: ImportConflict[]
  warnings: string[]
  can_apply: boolean
  can_write: boolean
  preview_digest: string
}

type PreviewPayload = Record<string, unknown>

function isImportPreview(value: PreviewPayload): value is PreviewPayload & ImportPreview {
  const draft = value.draft as Record<string, unknown> | undefined
  return !!draft
    && typeof draft.versionId === "string" && typeof draft.revision === "string" && typeof draft.number === "number"
    && typeof value.preview_digest === "string" && Array.isArray(value.conflicts) && Array.isArray(value.warnings)
    && typeof value.can_apply === "boolean" && typeof value.can_write === "boolean"
    && !!value.changes && typeof value.changes === "object"
}

export type ImportRequest = { workspaceId: string; agentId: string; bundle: string }

/** The server-authored preview. It is read-only and performs no write. */
export async function previewAgentBundle(client: Client, input: ImportRequest): Promise<ImportPreview> {
  const result = await postWebsiteRequest(client, "/api/website-agent/import", {
    action: "preview",
    workspace_id: input.workspaceId,
    agent_id: input.agentId,
    bundle: input.bundle,
  })
  if (!isImportPreview(result)) throw new Error("The preview could not be read.")
  return result
}

export type ApplyRequest = ImportRequest & { expectedRevision: string; expectedDigest: string }

/** Apply the exact previewed bundle to the exact previewed draft revision. */
export async function applyAgentBundle(client: Client, input: ApplyRequest): Promise<ImportPreview> {
  const result = await postWebsiteRequest(client, "/api/website-agent/import", {
    action: "apply",
    workspace_id: input.workspaceId,
    agent_id: input.agentId,
    bundle: input.bundle,
    expected_draft_revision: input.expectedRevision,
    expected_digest: input.expectedDigest,
  })
  if (!isImportPreview(result) || result.applied !== true) throw new Error("The bundle could not be applied.")
  return result
}