import type { Database } from "@rr/db"
import type { Caller } from "../../connect/server"
import { asSnapshot, diffSnapshots, emptySnapshot } from "../../mcp/snapshot"
import { diffBehaviour } from "../behaviour/plan"
import { readBrainRevisions } from "../../mcp/store"
import { isEmptyKnowledge, knowledgeChanges } from "./publishable"

type Version = Database["public"]["Tables"]["website_agent_versions"]["Row"]
const metadata = "id, number, revision, state, source, published_by, published_at, publish_reason, created_at, updated_at"
type VersionMetadata = Omit<Version, "agent_id" | "workspace_id" | "snapshot">

export type VersionScope = { workspaceId: string; agentId: string }
export type VersionConfirmation = {
  action: "publish" | "rollback"
  versionId: string
  expectedLiveVersionId: string | null
  expectedDraftRevision: string | null
  makeLive: boolean
  overrideQa: boolean
  reason: string | null
}

export class VersionError extends Error {
  constructor(readonly code: string, readonly status: number) {
    super(code)
  }
}

export async function listVersions(client: Caller["client"], scope: VersionScope) {
  const { agentId, workspaceId } = scope
  const { data: agent, error: agentError } = await client.from("website_agents")
    .select("id, name, live_version_id").eq("id", agentId).eq("workspace_id", workspaceId).maybeSingle()
  if (agentError) throw new Error("Website agent lookup failed")
  if (!agent) throw new VersionError("agent_not_found", 404)

  const { data: versions, error } = await client.from("website_agent_versions")
    .select(metadata).eq("agent_id", agentId).eq("workspace_id", workspaceId)
    .order("number", { ascending: false })
  if (error) throw new Error("Version history lookup failed")
  return {
    agent,
    versions: (versions ?? []).map((version) => ({ ...version, is_live: version.id === agent.live_version_id })),
  }
}

export async function compareDraft(client: Caller["client"], scope: VersionScope) {
  const { agentId, workspaceId } = scope
  const { data: agent, error: agentError } = await client.from("website_agents")
    .select("id, persona, live_version_id").eq("id", agentId).eq("workspace_id", workspaceId).maybeSingle()
  if (agentError) throw new Error("Website agent lookup failed")
  if (!agent) throw new VersionError("agent_not_found", 404)

  const scopeVersions = () => client.from("website_agent_versions")
    .select(`${metadata}, snapshot`).eq("agent_id", agentId).eq("workspace_id", workspaceId)
  const [draft, live] = await Promise.all([
    scopeVersions().eq("state", "draft").maybeSingle(),
    agent.live_version_id ? scopeVersions().eq("id", agent.live_version_id).maybeSingle() : null,
  ])
  if (draft.error || live?.error) throw new Error("Version snapshot lookup failed")

  const liveVersion = live?.data ? versionMetadata(live.data) : null
  if (!draft.data) return { live: liveVersion, draft: null, diff: null, confirmation: null }

  const previous = live?.data ? asSnapshot(live.data.snapshot, agent.persona) : emptySnapshot()
  const next = asSnapshot(draft.data.snapshot, agent.persona)
  const rows = await readBrainRevisions(client, workspaceId, agentId, [...previous.brain_item_ids, ...next.brain_item_ids])
  const changes = diffSnapshots(previous, next, rows)
  const beforeSkills = new Map(previous.skills.map((skill) => [skill.name, skill]))
  const afterSkills = new Map(next.skills.map((skill) => [skill.name, skill]))
  const brainItem = (id: string) => {
    const { title, kind, body, tags, asks } = rows.get(id)!
    return { id, title, kind, body, tags, asks }
  }
  const brain = knowledgeChanges(changes, (id) => rows.has(id))

  return {
    live: liveVersion,
    draft: versionMetadata(draft.data),
    diff: {
      persona: changes.persona_changed ? { before: previous.persona, after: next.persona } : null,
      behaviour: diffBehaviour(previous.behaviour, next.behaviour),
      skills: {
        added: changes.skills_added.map((name) => afterSkills.get(name)!),
        changed: changes.skills_changed.map((name) => ({ before: beforeSkills.get(name)!, after: afterSkills.get(name)! })),
        removed: changes.skills_removed.map((name) => beforeSkills.get(name)!),
      },
      brain: {
        added: brain.added.map(brainItem),
        changed: brain.changed.map(({ before_id, after_id }) => ({ before: brainItem(before_id), after: brainItem(after_id) })),
        removed: brain.removed.map(brainItem),
      },
    },
    confirmation: {
      version_id: draft.data.id,
      expected_draft_revision: draft.data.revision,
      expected_live_version_id: agent.live_version_id,
    },
  }
}

function versionMetadata({
  id, number, revision, state, source, published_by, published_at, publish_reason, created_at, updated_at,
}: VersionMetadata): VersionMetadata {
  return { id, number, revision, state, source, published_by, published_at, publish_reason, created_at, updated_at }
}

/** Refuses to publish a draft that holds a knowledge item with no title and no text. */
export async function assertPublishable(client: Caller["client"], scope: VersionScope, versionId: string) {
  const { agentId, workspaceId } = scope
  const { data, error } = await client.from("website_agent_versions")
    .select("snapshot").eq("id", versionId).eq("agent_id", agentId).eq("workspace_id", workspaceId).maybeSingle()
  if (error) throw new Error("Version snapshot lookup failed")
  // A missing version is the publish call's own error to report.
  if (!data) return
  const rows = await readBrainRevisions(client, workspaceId, agentId, asSnapshot(data.snapshot, "").brain_item_ids)
  if ([...rows.values()].some(isEmptyKnowledge)) throw new VersionError("empty_knowledge_item", 422)
}

export async function changeVersion(admin: Caller["client"], caller: Caller, scope: VersionScope, input: VersionConfirmation) {
  const { data, error } = await admin.rpc("change_website_agent_version", {
    p_workspace_id: scope.workspaceId,
    p_agent_id: scope.agentId,
    p_version_id: input.versionId,
    p_live_version_id: input.expectedLiveVersionId,
    p_draft_revision: input.expectedDraftRevision,
    p_actor_id: caller.user.id,
    p_actor_name: caller.name,
    p_action: input.action,
    p_make_live: input.makeLive,
    p_override_qa: input.overrideQa,
    p_reason: input.reason,
  }).single()
  if (error?.code === "40001") throw new VersionError("version_conflict", 409)
  if (error?.code === "42501") throw new VersionError("version_change_forbidden", 403)
  if (error?.code === "P0002") throw new VersionError("version_not_found", 404)
  if (error?.code === "22023") throw new VersionError("invalid_version_change", 400)
  if (error || !data) throw new Error("Version change failed")

  return {
    version: versionMetadata(data),
    live_version_id: input.makeLive || input.action === "rollback" ? data.id : input.expectedLiveVersionId,
  }
}
