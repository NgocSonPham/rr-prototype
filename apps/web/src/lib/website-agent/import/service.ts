// Server side of Duplicate and draft import. Duplicate reads an explicitly
// selected revision of an agent in the caller's active project through RLS,
// then creates a new agent and its unpublished v1 draft with fresh row ids.
// Import previews and applies a versioned authoring bundle to the exact
// destination draft revision, through the existing save transaction and its
// brain-row insert. No widget, token, conversation or publish is involved.

import type { Json } from "@rr/db"
import type { Caller, Db } from "../../connect/server"
import { asSnapshot } from "../../mcp/snapshot"
import { readBrainRevisions } from "../../mcp/store"
import type { BrainRevision, Snapshot } from "../../mcp/types"
import { parseBundle, type ImportBundle } from "./bundle"
import { deterministicId } from "./ids"
import { planImport, type ImportConflict, type ImportPlan } from "./plan"
import { NAME_TAKEN } from "../agent-name"

export class DraftError extends Error {
  constructor(readonly code: string, readonly status: number, readonly details?: Record<string, unknown>) {
    super(code)
  }
}

export const DRAFT_MESSAGES: Record<string, string> = {
  source_not_found: "That agent is not in this project.",
  source_revision_not_found: "That revision is not available in this project.",
  source_revision_stale: "The selected revision changed. The list of revisions was refreshed; choose again.",
  source_incomplete: "The source revision references Brain items that cannot be read. Try another revision.",
  duplicate_failed: "The copy could not be created.",
  duplicate_forbidden: "Your workspace role cannot create a website agent.",
  name_taken: NAME_TAKEN,
  agent_not_found: "That agent is not in this project.",
  import_forbidden: "Your workspace role cannot edit this draft.",
  no_draft: "There is no unpublished draft to import into. Create or duplicate an agent first.",
  invalid_json: "The file is not valid JSON.",
  invalid_bundle: "The file is not a supported authoring bundle.",
  invalid_input: "The bundle does not pass the authoring limits.",
  bundle_too_large: "The bundle is larger than the supported size.",
  draft_conflict: "The draft changed since the preview. Preview again to review the latest revision.",
  preview_mismatch: "The bundle or the destination changed since the preview. Preview again.",
  bundle_conflict: "The bundle conflicts with this draft. Read the conflicts and correct the bundle.",
  not_signed_in: "Sign in again to continue.",
  not_member: "You do not have access to this project.",
  not_active_workspace: "The active project changed. Reopen this screen in the project you are working in.",
  library_write_failed: "The draft could not be read or saved.",
}

function messageFor(code: string): string {
  return DRAFT_MESSAGES[code] ?? "The request could not be completed."
}

export type DuplicateInput = {
  requestId: string
  name: string
  sourceAgentId: string
  sourceVersionId: string
  sourceRevision: string
}

export type DuplicateResult = { agent_id: string; version_id: string; created: boolean }

/** Must match the SQL key: trim, collapse runs of whitespace and fold case. */
function normalizeDuplicateName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase()
}

/**
 * Copy one explicitly selected revision into a new agent. The copy carries the
 * revision's persona, skills and the immutable Brain rows it references, with
 * new ids and new lineages. It starts as an unpublished v1 draft with no
 * widget, token, website binding or conversation.
 *
 * The agent, its v1 draft and the copied Brain rows are written by one
 * transaction keyed by the signed actor, workspace, request id and the exact
 * duplicate operation (selected source revision and normalized name). An
 * identical replay returns the first result unchanged, so it cannot overwrite
 * edits made to a completed copy. A deliberately changed selection after a
 * lost acknowledgement is a different operation and can never be reported as
 * the earlier copy. A failure rolls the whole copy back, so a partial agent is
 * never selectable.
 */
export async function duplicateWebsiteAgent(
  admin: Db,
  caller: Caller,
  workspaceId: string,
  input: DuplicateInput,
): Promise<DuplicateResult> {
  const { data: source, error: sourceError } = await caller.client.from("website_agents")
    .select("id, name, persona, setup_locale, live_version_id")
    .eq("workspace_id", workspaceId).eq("id", input.sourceAgentId).maybeSingle()
  if (sourceError) throw new DraftError("duplicate_failed", 500)
  if (!source) throw new DraftError("source_not_found", 404)

  const { data: version, error: versionError } = await caller.client.from("website_agent_versions")
    .select("id, number, state, snapshot, revision")
    .eq("workspace_id", workspaceId).eq("agent_id", source.id).eq("id", input.sourceVersionId)
    .maybeSingle()
  if (versionError) throw new DraftError("duplicate_failed", 500)
  if (!version) throw new DraftError("source_revision_not_found", 404)
  // The transaction is the idempotency boundary: a completed replay returns
  // the original copy even if this source revision has since changed. A new
  // request is checked against the exact revision inside the transaction.

  const snapshot = asSnapshot(version.snapshot, source.persona)
  const rows = await readBrainRevisions(caller.client, workspaceId, source.id, snapshot.brain_item_ids)

  // The same operation identity as the transaction's key. A changed source
  // revision or normalized name is a new copy, so its Brain rows need fresh
  // ids rather than colliding with the first copy's rows.
  const operation = [
    "duplicate", workspaceId, caller.user.id, input.requestId,
    source.id, version.id, input.sourceRevision, normalizeDuplicateName(input.name),
  ].join("\u0000")
  const copied: BrainRevision[] = []
  const identity = new Map<string, string>()
  for (const oldId of snapshot.brain_item_ids) {
    const row = rows.get(oldId)
    if (!row) throw new DraftError("source_incomplete", 409)
    const newId = deterministicId(`${operation}\u0000${oldId}`)
    identity.set(oldId, newId)
    copied.push({
      id: newId,
      website_lineage_id: newId,
      title: row.title,
      body: row.body,
      kind: row.kind,
      tags: [...row.tags],
      asks: [...row.asks],
      applies_to: [...row.applies_to],
      status: row.status,
      source_ref: row.source_ref,
      version: 1,
    })
  }
  const target: Snapshot = {
    persona: snapshot.persona,
    // Template placeholders (rules with no instructions) are not copied.
    skills: snapshot.skills.filter((skill) => skill.deferred !== true).map((skill) => ({ ...skill })),
    brain_item_ids: snapshot.brain_item_ids.map((id) => identity.get(id)!),
    ...(snapshot.behaviour && { behaviour: snapshot.behaviour }),
  }

  const locale = source.setup_locale === "vi" ? "vi" : "en"
  const created = await admin.rpc("duplicate_website_agent", {
    p_workspace_id: workspaceId,
    p_actor_id: caller.user.id,
    p_request_id: input.requestId,
    p_name: input.name,
    p_source_agent_id: source.id,
    p_source_version_id: version.id,
    p_source_revision: input.sourceRevision,
    p_setup_locale: locale,
    p_persona: target.persona,
    p_snapshot: target,
    // source_id: the item it copies, so the copy is filed under the same knowledge category.
    p_brain_revisions: copied.map((row, index) => ({ ...row, source_id: snapshot.brain_item_ids[index] })) as unknown as Json,
  }).single()
  if (created.error?.code === "23505") throw new DraftError("name_taken", 409)
  if (created.error?.code === "42501") throw new DraftError("duplicate_forbidden", 403)
  if (created.error?.code === "22023") throw new DraftError("invalid_input", 400)
  if (created.error?.code === "P0002") throw new DraftError("source_not_found", 404)
  if (created.error?.code === "P0007") throw new DraftError("source_revision_stale", 409)
  if (created.error?.code === "P0008") throw new DraftError("not_active_workspace", 409)
  if (created.error || !created.data) throw new DraftError("duplicate_failed", 500)

  return { agent_id: created.data.agent_id, version_id: created.data.version_id, created: created.data.created }
}

export type ImportScope = {
  agentId: string
  versionId: string
  number: number
  revision: string
  /** The agent's published pointer at preview time; null for an unpublished agent. */
  liveVersionId: string | null
}

export type PreviewResult = {
  draft: ImportScope
  bundle: { format: string; version: number; bytes: number; digest: string }
  changes: ImportPlan["changes"]
  conflicts: ImportConflict[]
  warnings: string[]
  can_apply: boolean
  /** The signed-in member may write this draft. A viewer sees a read-only preview. */
  can_write: boolean
  preview_digest: string
}

type Loaded = {
  scope: ImportScope
  bundle: ImportBundle
  parsed: { bytes: number; digest: string }
  plan: ImportPlan
  canWrite: boolean
}

/** A draft write has the same role boundary as Create and bind. */
async function canWriteDraft(caller: Caller, workspaceId: string): Promise<boolean> {
  const { data: member, error } = await caller.client.from("members")
    .select("role").eq("workspace_id", workspaceId).eq("user_id", caller.user.id).maybeSingle()
  if (error) throw new DraftError("library_write_failed", 500)
  return !!member && ["owner", "admin", "member"].includes(member.role)
}

/** Read the destination draft and plan the bundle against its exact revision. */
async function loadPlan(caller: Caller, workspaceId: string, agentId: string, text: unknown): Promise<Loaded> {
  const parsed = parseBundle(text)
  if (!parsed.ok) throw new DraftError(parsed.code, 400, { errors: parsed.errors })

  const { data: agent, error: agentError } = await caller.client.from("website_agents")
    .select("id, persona, live_version_id").eq("workspace_id", workspaceId).eq("id", agentId).maybeSingle()
  if (agentError) throw new DraftError("library_write_failed", 500)
  if (!agent) throw new DraftError("agent_not_found", 404)

  const { data: draft, error: draftError } = await caller.client.from("website_agent_versions")
    .select("id, number, revision, snapshot")
    .eq("workspace_id", workspaceId).eq("agent_id", agentId).eq("state", "draft")
    .maybeSingle()
  if (draftError) throw new DraftError("library_write_failed", 500)
  if (!draft) throw new DraftError("no_draft", 409)

  const current = asSnapshot(draft.snapshot, agent.persona)
  const rows = await readBrainRevisions(caller.client, workspaceId, agentId, current.brain_item_ids)
  const plan = planImport({
    current,
    rows,
    persona: parsed.bundle.persona,
    skills: parsed.bundle.skills,
    brainItems: parsed.bundle.brain_items,
    revision: draft.revision,
    bundleDigest: parsed.digest,
    warnings: parsed.warnings,
  })
  return {
    scope: {
      agentId, versionId: draft.id, number: draft.number, revision: draft.revision,
      liveVersionId: agent.live_version_id,
    },
    bundle: parsed.bundle,
    parsed: { bytes: parsed.bytes, digest: parsed.digest },
    plan,
    canWrite: await canWriteDraft(caller, workspaceId),
  }
}

function previewOf(loaded: Loaded): PreviewResult {
  return {
    draft: loaded.scope,
    bundle: { format: loaded.bundle.format, version: loaded.bundle.version, bytes: loaded.parsed.bytes, digest: loaded.parsed.digest },
    changes: loaded.plan.changes,
    conflicts: loaded.plan.conflicts,
    warnings: loaded.plan.warnings,
    can_apply: !loaded.plan.conflicts.some((conflict) => conflict.blocking),
    can_write: loaded.canWrite,
    preview_digest: loaded.plan.digest,
  }
}

export async function previewAgentImport(
  caller: Caller,
  workspaceId: string,
  agentId: string,
  text: unknown,
): Promise<PreviewResult> {
  return previewOf(await loadPlan(caller, workspaceId, agentId, text))
}

export type ApplyResult = PreviewResult & { applied: true; published: false }

/**
 * Apply only the previewed bundle to the previewed revision. A stale revision
 * or a different bundle/preview is refused before any write, and the save
 * transaction inserts the Brain rows and replaces the snapshot together.
 */
export async function applyAgentImport(
  admin: Db,
  caller: Caller,
  workspaceId: string,
  agentId: string,
  text: unknown,
  expectedRevision: string,
  expectedDigest: string,
): Promise<ApplyResult> {
  // Writing a draft from the portal has the same role boundary as Create and
  // bind. A viewer may read the preview but cannot apply it.
  if (!(await canWriteDraft(caller, workspaceId))) throw new DraftError("import_forbidden", 403)

  const loaded = await loadPlan(caller, workspaceId, agentId, text)
  if (loaded.scope.revision !== expectedRevision) throw new DraftError("draft_conflict", 409)
  if (loaded.plan.digest !== expectedDigest) throw new DraftError("preview_mismatch", 409)
  if (loaded.plan.conflicts.some((conflict) => conflict.blocking)) {
    throw new DraftError("bundle_conflict", 409, { conflicts: loaded.plan.conflicts })
  }

  const saved = await admin.rpc("save_website_agent_draft", {
    p_workspace_id: workspaceId,
    p_agent_id: agentId,
    // The draft may belong to a live agent. Carrying the pointer the preview
    // saw lets the existing transaction compare it while it writes the draft;
    // the published version and its snapshot are never touched.
    p_live_version_id: loaded.scope.liveVersionId,
    p_draft_revision: loaded.scope.revision,
    p_snapshot: loaded.plan.snapshot,
    p_source: "rr",
    p_brain_revisions: loaded.plan.newRows as unknown as Json,
  }).single()
  if (saved.error?.code === "40001") throw new DraftError("draft_conflict", 409)
  if (saved.error || !saved.data) throw new DraftError("library_write_failed", 500)

  return {
    ...previewOf(loaded),
    draft: {
      agentId, versionId: saved.data.id, number: saved.data.number, revision: saved.data.revision,
      liveVersionId: loaded.scope.liveVersionId,
    },
    applied: true,
    published: false,
  }
}

export { messageFor }