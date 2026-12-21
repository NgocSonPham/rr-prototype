// Run with NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and
// SUPABASE_SERVICE_ROLE_KEY against an isolated disposable stack. Proves the
// #246 boundaries: an explicitly selected source revision is copied into a
// separate unpublished draft with new identities and no widget, token or
// conversation; a versioned bundle preview/apply writes only the exact
// previewed draft revision; the copy gets the source's knowledge categories
// with each item filed the same way; stale revisions, repeated submits and invalid
// input leave the saved draft untouched; another project sees nothing.
import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import type { Database, Json } from "@rr/db"
import { expect, it } from "vitest"
import type { Caller } from "../../connect/server"
import { templateById, templateSnapshot } from "../templates"
import { parseBundle } from "./bundle"
import { applyAgentImport, duplicateWebsiteAgent, previewAgentImport } from "./service"

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const service = process.env.SUPABASE_SERVICE_ROLE_KEY
const auth = { persistSession: false, autoRefreshToken: false }

function local(target: string) {
  return ["localhost", "127.0.0.1"].includes(new URL(target).hostname)
}

async function callerFor(target: string, key: string, email: string, password: string, workspaceId: string): Promise<Caller> {
  const client = createClient<Database>(target, key, { auth })
  const login = await client.auth.signInWithPassword({ email, password })
  if (login.error || !login.data.user) throw new Error("Could not sign the local QA user in.")
  const active = await client.rpc("set_active_project", { ws: workspaceId })
  if (active.error) throw new Error("Could not set the local active project.")
  return { user: login.data.user, client, name: login.data.user.email ?? "QA" }
}

async function readDraft(admin: SupabaseClient<Database>, workspaceId: string, agentId: string) {
  const { data, error } = await admin.from("website_agent_versions")
    .select("id, number, revision, state, snapshot").eq("workspace_id", workspaceId).eq("agent_id", agentId).eq("state", "draft").maybeSingle()
  if (error || !data) throw new Error("Could not read the QA draft.")
  return data
}

it.skipIf(!url || !anon || !service)("copies an explicit revision and imports a bundle into the exact draft revision", async () => {
  if (!url || !anon || !service || !local(url)) throw new Error("An isolated disposable local stack is required.")
  const admin = createClient<Database>(url, service, { auth })
  const password = randomUUID()
  async function localUser() {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const created = await admin.auth.admin.createUser({ email: `${randomUUID()}@example.com`, password, email_confirm: true })
      if (created.data.user) return created.data.user
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
    throw new Error("Could not create the local QA users.")
  }
  const owner = await localUser()
  const viewer = await localUser()
  const outsider = await localUser()
  const member = await localUser()

  const workspace = { id: randomUUID(), name: "Draft QA", slug: `draft-qa-${randomUUID()}` }
  const other = { id: randomUUID(), name: "Other QA", slug: `other-qa-${randomUUID()}` }
  expect((await admin.from("workspaces").insert([
    { ...workspace, created_at: "2026-01-01T00:00:00Z" },
    { ...other, created_at: "2026-01-02T00:00:00Z" },
  ])).error).toBeNull()
  expect((await admin.from("members").insert([
    { workspace_id: workspace.id, user_id: owner.id, role: "owner" },
    { workspace_id: workspace.id, user_id: viewer.id, role: "viewer" },
    { workspace_id: workspace.id, user_id: member.id, role: "member" },
    { workspace_id: other.id, user_id: outsider.id, role: "owner" },
  ])).error).toBeNull()

  const ownerCaller = await callerFor(url, anon, owner.email!, password, workspace.id)
  const viewerCaller = await callerFor(url, anon, viewer.email!, password, workspace.id)
  const memberCaller = await callerFor(url, anon, member.email!, password, workspace.id)
  const outsiderCaller = await callerFor(url, anon, outsider.email!, password, other.id)

  // A source revision with real persona, skills and immutable Brain rows.
  const template = templateById("sales")
  if (!template) throw new Error("Missing the sales template.")
  const sourceCreate = await admin.rpc("create_website_agent", {
    p_workspace_id: workspace.id, p_actor_id: owner.id, p_request_id: randomUUID(),
    p_name: "Consultant", p_template: template.id, p_setup_locale: "vi",
    p_persona: template.persona, p_snapshot: templateSnapshot(template),
  }).single()
  const sourceAgent = sourceCreate.data?.agent_id
  const sourceVersion = sourceCreate.data?.version_id
  if (!sourceAgent || !sourceVersion) throw new Error("Could not create the source agent.")

  const sourceDraft = await readDraft(admin, workspace.id, sourceAgent)
  const brainOne = randomUUID()
  const brainTwo = randomUUID()
  const sourceSnapshot = {
    ...(sourceDraft.snapshot as Record<string, Json>),
    brain_item_ids: [brainOne, brainTwo],
  }
  const sourceRows = [
    { id: brainOne, website_lineage_id: brainOne, title: "Opening hours", body: "Monday to Friday.", kind: "faq", tags: ["hours"], asks: ["open?"], applies_to: [], status: "active", source_ref: null, version: 1 },
    { id: brainTwo, website_lineage_id: brainTwo, title: "Refunds", body: "Thirty days.", kind: "policy", tags: ["refund"], asks: ["refund?"], applies_to: [], status: "active", source_ref: null, version: 1 },
  ]
  expect((await admin.rpc("save_website_agent_draft", {
    p_workspace_id: workspace.id, p_agent_id: sourceAgent, p_live_version_id: null,
    p_draft_revision: sourceDraft.revision, p_snapshot: sourceSnapshot,
    p_source: "rr", p_brain_revisions: sourceRows as unknown as Json,
  }).single()).error).toBeNull()
  expect((await admin.from("website_agent_versions").update({ state: "published" }).eq("id", sourceVersion)).error).toBeNull()
  expect((await admin.from("website_agents").update({ live_version_id: sourceVersion }).eq("id", sourceAgent)).error).toBeNull()

  // The revision the operator selects is the one the save produced, not the
  // original v1 draft row identity.
  const sourceRevision = (await admin.from("website_agent_versions")
    .select("revision").eq("id", sourceVersion).single()).data?.revision
  if (!sourceRevision) throw new Error("Could not read the published source revision.")

  // Knowledge categories: the source starts with the defaults (trigger); the owner adds one and files both items.
  const sourceCategories = await admin.from("knowledge_categories").select("id, name").eq("agent_id", sourceAgent).order("position")
  expect(sourceCategories.data?.map(({ name }) => name)).toEqual(["Q&A", "Products & prices", "Policies", "Notes"])
  const hours = (await admin.from("knowledge_categories").insert({ workspace_id: workspace.id, agent_id: sourceAgent, name: "Hours", position: 4 }).select("id").single()).data!.id
  const policies = sourceCategories.data!.find(({ name }) => name === "Policies")!.id
  expect((await admin.from("brain_items").update({ category_id: hours }).eq("workspace_id", workspace.id).eq("id", brainOne)).error).toBeNull()
  expect((await admin.from("brain_items").update({ category_id: policies }).eq("workspace_id", workspace.id).eq("id", brainTwo)).error).toBeNull()

  // Duplicate the explicitly selected live revision.
  const requestId = randomUUID()
  const copied = await duplicateWebsiteAgent(admin, ownerCaller, workspace.id, {
    requestId, name: "Consultant (copy)", sourceAgentId: sourceAgent, sourceVersionId: sourceVersion,
    sourceRevision,
  })
  expect(copied.created).toBe(true)
  expect(copied.agent_id).not.toBe(sourceAgent)

  const copyAgent = await admin.from("website_agents").select("name, setup_locale, live_version_id").eq("id", copied.agent_id).single()
  expect(copyAgent.data).toEqual({ name: "Consultant (copy)", setup_locale: "vi", live_version_id: null })
  const copyDraft = await readDraft(admin, workspace.id, copied.agent_id)
  expect(copyDraft.id).toBe(copied.version_id)
  expect(copyDraft.number).toBe(1)
  expect(copyDraft.state).toBe("draft")

  // The copy is separate: same content, new identities, no shared rows.
  const copyBrain = await admin.from("brain_items")
    .select("id, website_lineage_id, title, body, kind, tags, asks, version")
    .eq("workspace_id", workspace.id).eq("agent_id", copied.agent_id).order("title")
  expect(copyBrain.data?.map((row) => row.id).sort()).not.toEqual([brainOne, brainTwo].sort())
  expect(copyBrain.data?.map((row) => row.website_lineage_id)).toEqual(copyBrain.data?.map((row) => row.id))
  expect(copyBrain.data?.map((row) => row.title)).toEqual(["Opening hours", "Refunds"])
  expect(copyBrain.data?.every((row) => row.version === 1)).toBe(true)
  expect((copyDraft.snapshot as { brain_item_ids: string[] }).brain_item_ids.sort())
    .toEqual(copyBrain.data?.map((row) => row.id).sort())

  // The copy has the source's categories (not just the defaults), each copied item filed like its source; the source is unchanged.
  const copyCategories = await admin.from("knowledge_categories").select("id, name").eq("agent_id", copied.agent_id).order("position")
  expect(copyCategories.data?.map(({ name }) => name)).toEqual(["Q&A", "Products & prices", "Policies", "Notes", "Hours"])
  expect(copyCategories.data?.some(({ id }) => id === hours)).toBe(false)
  const nameOf = new Map(copyCategories.data!.map(({ id, name }) => [id, name]))
  const filed = await admin.from("brain_items").select("title, category_id").eq("agent_id", copied.agent_id).order("title")
  expect(filed.data?.map(({ title, category_id }) => `${title}:${category_id ? nameOf.get(category_id) : "none"}`)).toEqual(["Opening hours:Hours", "Refunds:Policies"])
  expect((await admin.from("knowledge_categories").select("id").eq("agent_id", sourceAgent)).data).toHaveLength(5)
  expect((await admin.from("brain_items").select("category_id").eq("id", brainOne).single()).data?.category_id).toBe(hours)

  // No widget, token or conversation is copied.
  expect((await admin.from("chat_widgets").select("id").eq("workspace_id", workspace.id).eq("agent_id", copied.agent_id)).data).toEqual([])
  expect((await admin.from("widget_conversations").select("id").eq("workspace_id", workspace.id)).data).toEqual([])
  expect((await admin.from("mcp_tokens").select("id").eq("workspace_id", workspace.id).eq("agent_id", copied.agent_id)).data).toEqual([])

  // A retry of the same request converges; it never adds an agent or rows.
  const replay = await duplicateWebsiteAgent(admin, ownerCaller, workspace.id, {
    requestId, name: "Consultant (copy)", sourceAgentId: sourceAgent, sourceVersionId: sourceVersion,
    sourceRevision,
  })
  expect(replay).toMatchObject({ agent_id: copied.agent_id, version_id: copied.version_id, created: false })
  expect((await admin.from("website_agents").select("id").eq("workspace_id", workspace.id)).data).toHaveLength(2)
  expect((await admin.from("brain_items").select("id").eq("agent_id", copied.agent_id)).data).toHaveLength(2)

  // A replay after the copy was edited (a lost acknowledgement, then a real
  // edit) returns the same copy and leaves that edit in place.
  const beforeEdit = await readDraft(admin, workspace.id, copied.agent_id)
  const edited = await admin.rpc("save_website_agent_draft", {
    p_workspace_id: workspace.id, p_agent_id: copied.agent_id, p_live_version_id: null,
    p_draft_revision: beforeEdit.revision,
    p_snapshot: { ...(beforeEdit.snapshot as Record<string, Json>), persona: "Edited after the copy" },
    p_source: "rr", p_brain_revisions: [] as unknown as Json,
  }).single()
  expect(edited.error).toBeNull()
  const afterEdit = await readDraft(admin, workspace.id, copied.agent_id)
  const lateReplay = await duplicateWebsiteAgent(admin, ownerCaller, workspace.id, {
    requestId, name: "Consultant (copy)", sourceAgentId: sourceAgent, sourceVersionId: sourceVersion,
    sourceRevision,
  })
  expect(lateReplay).toMatchObject({ agent_id: copied.agent_id, version_id: copied.version_id, created: false })
  expect(await readDraft(admin, workspace.id, copied.agent_id)).toMatchObject({
    revision: afterEdit.revision, snapshot: afterEdit.snapshot,
  })

  // A failure inside the copy transaction leaves no selectable partial agent:
  // two Brain rows with the same id make the insert fail after the agent and
  // draft inserts, and the whole transaction rolls back.
  const partialRequest = randomUUID()
  const badRow = {
    id: randomUUID(), website_lineage_id: randomUUID(), title: "Rollback", body: "Never written.",
    kind: "faq", tags: [], asks: [], applies_to: [], status: "active", source_ref: null, version: 1,
  }
  const partial = await admin.rpc("duplicate_website_agent", {
    p_workspace_id: workspace.id, p_actor_id: owner.id, p_request_id: partialRequest,
    p_name: "Must not exist", p_source_agent_id: sourceAgent, p_source_version_id: sourceVersion,
    p_source_revision: sourceRevision, p_setup_locale: "en", p_persona: "Rollback",
    p_snapshot: { persona: "Rollback", skills: [], brain_item_ids: [badRow.id] } as unknown as Json,
    p_brain_revisions: [badRow, badRow] as unknown as Json,
  }).single()
  expect(partial.error).not.toBeNull()
  expect((await admin.from("website_agents").select("id").eq("workspace_id", workspace.id)
    .eq("name", "Must not exist")).data).toEqual([])

  // Editing the copy leaves the source unchanged.
  const firstCopyId = copyBrain.data![0]!.id
  expect((await admin.from("brain_items").update({ body: "Edited only in the copy." }).eq("id", firstCopyId)).error).toBeNull()
  const sourceStill = await admin.from("brain_items").select("body").in("id", [brainOne, brainTwo]).order("title")
  expect(sourceStill.data).toEqual([{ body: "Monday to Friday." }, { body: "Thirty days." }])

  // A viewer cannot create the copy, and another project cannot read the source.
  await expect(duplicateWebsiteAgent(admin, viewerCaller, workspace.id, {
    requestId: randomUUID(), name: "Nope", sourceAgentId: sourceAgent, sourceVersionId: sourceVersion,
    sourceRevision,
  })).rejects.toMatchObject({ code: "duplicate_forbidden" })
  await expect(duplicateWebsiteAgent(admin, outsiderCaller, other.id, {
    requestId: randomUUID(), name: "Nope", sourceAgentId: sourceAgent, sourceVersionId: sourceVersion,
    sourceRevision,
  })).rejects.toMatchObject({ code: "source_not_found" })

  // The idempotency identity is scoped to the actor: another member using the
  // same request id in the same workspace gets their own copy, not the owner's.
  const memberCopy = await duplicateWebsiteAgent(admin, memberCaller, workspace.id, {
    requestId, name: "Member copy", sourceAgentId: sourceAgent, sourceVersionId: sourceVersion,
    sourceRevision,
  })
  expect(memberCopy.created).toBe(true)
  expect(memberCopy.agent_id).not.toBe(copied.agent_id)
  expect(await readDraft(admin, workspace.id, copied.agent_id)).toMatchObject({
    revision: afterEdit.revision, snapshot: afterEdit.snapshot,
  })

  // A completed replay also survives publishing the copy: v1 is returned
  // unchanged and no new draft or content is written.
  const publishRequest = randomUUID()
  const publishCopy = await duplicateWebsiteAgent(admin, ownerCaller, workspace.id, {
    requestId: publishRequest, name: "Publish copy", sourceAgentId: sourceAgent,
    sourceVersionId: sourceVersion, sourceRevision,
  })
  const publishDraft = await readDraft(admin, workspace.id, publishCopy.agent_id)
  const published = await admin.rpc("change_website_agent_version", {
    p_workspace_id: workspace.id, p_agent_id: publishCopy.agent_id, p_version_id: publishCopy.version_id,
    p_live_version_id: null, p_draft_revision: publishDraft.revision,
    p_actor_id: owner.id, p_actor_name: "QA", p_action: "publish", p_make_live: true,
    p_override_qa: false, p_reason: null,
  }).single()
  expect(published.error).toBeNull()
  const publishReplay = await duplicateWebsiteAgent(admin, ownerCaller, workspace.id, {
    requestId: publishRequest, name: "Publish copy", sourceAgentId: sourceAgent,
    sourceVersionId: sourceVersion, sourceRevision,
  })
  expect(publishReplay).toMatchObject({
    agent_id: publishCopy.agent_id, version_id: publishCopy.version_id, created: false,
  })
  expect((await admin.from("website_agent_versions").select("state, snapshot")
    .eq("id", publishCopy.version_id).single()).data)
    .toMatchObject({ state: "published", snapshot: publishDraft.snapshot })
  expect((await admin.from("website_agent_versions").select("id")
    .eq("agent_id", publishCopy.agent_id).eq("state", "draft")).data).toEqual([])

  // The active project is enforced inside the transaction too.
  expect((await admin.from("members").insert({
    workspace_id: other.id, user_id: owner.id, role: "member",
  })).error).toBeNull()
  expect((await ownerCaller.client.rpc("set_active_project", { ws: other.id })).error).toBeNull()
  const wrongWorkspace = await admin.rpc("duplicate_website_agent", {
    p_workspace_id: workspace.id, p_actor_id: owner.id, p_request_id: randomUUID(),
    p_name: "Wrong workspace", p_source_agent_id: sourceAgent, p_source_version_id: sourceVersion,
    p_source_revision: sourceRevision, p_setup_locale: "en", p_persona: "Wrong",
    p_snapshot: { persona: "Wrong", skills: [], brain_item_ids: [] } as unknown as Json,
    p_brain_revisions: [] as unknown as Json,
  }).single()
  expect(wrongWorkspace.error?.code).toBe("P0008")
  expect((await admin.from("website_agents").select("id").eq("workspace_id", workspace.id)
    .eq("name", "Wrong workspace")).data).toEqual([])
  expect((await ownerCaller.client.rpc("set_active_project", { ws: workspace.id })).error).toBeNull()

  // A completed replay still returns the original after the source revision
  // advances; it must not fail on the now-stale source or rewrite the copy.
  expect((await admin.from("website_agent_versions").update({ revision: randomUUID() })
    .eq("id", sourceVersion)).error).toBeNull()
  const replayAfterSource = await duplicateWebsiteAgent(admin, ownerCaller, workspace.id, {
    requestId, name: "Consultant (copy)", sourceAgentId: sourceAgent, sourceVersionId: sourceVersion,
    sourceRevision,
  })
  expect(replayAfterSource).toMatchObject({
    agent_id: copied.agent_id, version_id: copied.version_id, created: false,
  })
  expect(await readDraft(admin, workspace.id, copied.agent_id)).toMatchObject({
    revision: afterEdit.revision, snapshot: afterEdit.snapshot,
  })

  // Import a WorkOptional Book 2 authoring bundle into the copy's draft.
  const demo = JSON.parse(readFileSync(new URL("../../../../../../scripts/demo/iki-book2/sync-agent.json", import.meta.url), "utf8"))
  const bundleText = JSON.stringify({ format: "rr-agent-bundle", version: 1, ...demo })
  expect(parseBundle(bundleText).ok).toBe(true)

  const preview = await previewAgentImport(ownerCaller, workspace.id, copied.agent_id, bundleText)
  // The replay-after-edit test above changed the copy's persona, so preview
  // against the draft's current revision, not the original v1 read.
  const copyDraftNow = await readDraft(admin, workspace.id, copied.agent_id)
  expect(preview.draft.versionId).toBe(copyDraftNow.id)
  expect(preview.draft.revision).toBe(copyDraftNow.revision)
  expect(preview.can_apply).toBe(true)
  expect(preview.can_write).toBe(true)
  expect(preview.bundle).toMatchObject({ format: "rr-agent-bundle", version: 1 })
  expect(preview.changes.skills.added.length).toBeGreaterThan(0)
  expect(preview.changes.brain.added).toHaveLength(demo.brain_items.length)

  const applied = await applyAgentImport(admin, ownerCaller, workspace.id, copied.agent_id, bundleText,
    preview.draft.revision, preview.preview_digest)
  expect(applied).toMatchObject({ applied: true, published: false })
  expect(applied.draft.revision).not.toBe(preview.draft.revision)
  const afterImport = await readDraft(admin, workspace.id, copied.agent_id)
  expect(afterImport.revision).toBe(applied.draft.revision)
  expect((afterImport.snapshot as { persona: string }).persona).toBe(demo.persona)
  const mergedSkills = (afterImport.snapshot as { skills: { name: string }[] }).skills.map((skill) => skill.name)
  for (const skill of demo.skills) expect(mergedSkills).toContain(skill.name)
  const importedIds = (afterImport.snapshot as { brain_item_ids: string[] }).brain_item_ids
  const copyIds = (copyDraft.snapshot as { brain_item_ids: string[] }).brain_item_ids
  const bundleIds = importedIds.filter((id) => !copyIds.includes(id))
  expect(bundleIds).toHaveLength(demo.brain_items.length)
  const importedRows = await admin.from("brain_items").select("id, title, body")
    .eq("workspace_id", workspace.id).eq("agent_id", copied.agent_id).in("id", bundleIds)
  expect(importedRows.data).toHaveLength(demo.brain_items.length)
  expect(importedRows.data?.map((row) => row.title).sort()).toEqual(demo.brain_items.map((item: { title: string }) => item.title).sort())
  expect((await admin.from("website_agents").select("live_version_id").eq("id", copied.agent_id).single()).data?.live_version_id).toBeNull()
  expect((await admin.from("website_agent_versions").select("state").eq("id", copied.version_id).single()).data?.state).toBe("draft")

  // A viewer cannot apply authoring content through the portal. The preview
  // itself stays readable and says the permission is read-only.
  const viewerPreview = await previewAgentImport(viewerCaller, workspace.id, copied.agent_id, bundleText)
  expect(viewerPreview.can_apply).toBe(true)
  expect(viewerPreview.can_write).toBe(false)
  await expect(applyAgentImport(admin, viewerCaller, workspace.id, copied.agent_id, bundleText,
    viewerPreview.draft.revision, viewerPreview.preview_digest)).rejects.toMatchObject({ code: "import_forbidden" })
  expect((await readDraft(admin, workspace.id, copied.agent_id)).revision).toBe(afterImport.revision)

  // A stale preview writes nothing: change the draft behind the preview.
  const stalePreview = await previewAgentImport(ownerCaller, workspace.id, copied.agent_id, bundleText)
  expect((await admin.rpc("save_website_agent_draft", {
    p_workspace_id: workspace.id, p_agent_id: copied.agent_id, p_live_version_id: null,
    p_draft_revision: stalePreview.draft.revision,
    p_snapshot: { ...(afterImport.snapshot as Record<string, Json>), persona: "Changed elsewhere" },
    p_source: "rr", p_brain_revisions: [] as unknown as Json,
  }).single()).error).toBeNull()
  const changed = await readDraft(admin, workspace.id, copied.agent_id)
  await expect(applyAgentImport(admin, ownerCaller, workspace.id, copied.agent_id, bundleText,
    stalePreview.draft.revision, stalePreview.preview_digest)).rejects.toMatchObject({ code: "draft_conflict" })
  expect(await readDraft(admin, workspace.id, copied.agent_id)).toMatchObject({ revision: changed.revision, snapshot: changed.snapshot })

  // Preview again, then submit the same confirmation twice. Exactly one write
  // lands; the other is a stale conflict and no second set of rows appears.
  const fresh = await previewAgentImport(ownerCaller, workspace.id, copied.agent_id, bundleText)
  expect(fresh.can_apply).toBe(true)
  const beforePair = await admin.from("brain_items").select("id").eq("agent_id", copied.agent_id)
  const outcomes = await Promise.allSettled([
    applyAgentImport(admin, ownerCaller, workspace.id, copied.agent_id, bundleText, fresh.draft.revision, fresh.preview_digest),
    applyAgentImport(admin, ownerCaller, workspace.id, copied.agent_id, bundleText, fresh.draft.revision, fresh.preview_digest),
  ])
  expect(outcomes.filter((row) => row.status === "fulfilled")).toHaveLength(1)
  const refused = outcomes.find((row) => row.status === "rejected")
  expect(refused?.status === "rejected" ? refused.reason : null).toMatchObject({ code: "draft_conflict" })
  expect((await admin.from("brain_items").select("id").eq("agent_id", copied.agent_id)).data)
    .toHaveLength((beforePair.data?.length ?? 0) + demo.brain_items.length)

  // Invalid input and a reference outside the draft are refused before writing.
  const beforeInvalid = await readDraft(admin, workspace.id, copied.agent_id)
  await expect(previewAgentImport(ownerCaller, workspace.id, copied.agent_id, "{oops")).rejects.toMatchObject({ code: "invalid_json" })
  await expect(previewAgentImport(ownerCaller, workspace.id, copied.agent_id,
    JSON.stringify({ format: "rr-agent-bundle", version: 1, widget: "x" }))).rejects.toMatchObject({ code: "invalid_bundle" })
  const outside = await previewAgentImport(ownerCaller, workspace.id, copied.agent_id,
    JSON.stringify({ format: "rr-agent-bundle", version: 1, brain_items: [{ id: brainOne, title: "Elsewhere", body: "No." }] }))
  expect(outside.can_apply).toBe(false)
  await expect(applyAgentImport(admin, ownerCaller, workspace.id, copied.agent_id,
    JSON.stringify({ format: "rr-agent-bundle", version: 1, brain_items: [{ id: brainOne, title: "Elsewhere", body: "No." }] }),
    outside.draft.revision, outside.preview_digest)).rejects.toMatchObject({ code: "bundle_conflict" })
  expect(await readDraft(admin, workspace.id, copied.agent_id)).toMatchObject({ revision: beforeInvalid.revision, snapshot: beforeInvalid.snapshot })

  // R1: an agent that already has a published version can still import into
  // its current draft. The live pointer and the published snapshot stay intact.
  const publishedBefore = (await admin.from("website_agent_versions")
    .select("snapshot").eq("id", sourceVersion).single()).data?.snapshot
  if (!publishedBefore) throw new Error("Could not read the published snapshot.")
  const liveDraft = await admin.rpc("save_website_agent_draft", {
    p_workspace_id: workspace.id, p_agent_id: sourceAgent, p_live_version_id: sourceVersion,
    p_draft_revision: null,
    p_snapshot: publishedBefore,
    p_source: "rr", p_brain_revisions: [] as unknown as Json,
  }).single()
  expect(liveDraft.error).toBeNull()
  expect(liveDraft.data?.state).toBe("draft")
  const livePreview = await previewAgentImport(ownerCaller, workspace.id, sourceAgent, bundleText)
  expect(livePreview.draft.versionId).toBe(liveDraft.data!.id)
  expect(livePreview.draft.liveVersionId).toBe(sourceVersion)
  expect(livePreview.can_apply).toBe(true)
  const liveApplied = await applyAgentImport(admin, ownerCaller, workspace.id, sourceAgent, bundleText,
    livePreview.draft.revision, livePreview.preview_digest)
  expect(liveApplied).toMatchObject({ applied: true, published: false })
  expect(liveApplied.draft.versionId).toBe(liveDraft.data!.id)
  expect((await admin.from("website_agents").select("live_version_id").eq("id", sourceAgent).single()).data?.live_version_id)
    .toBe(sourceVersion)
  expect((await admin.from("website_agent_versions").select("state, snapshot").eq("id", sourceVersion).single()).data)
    .toMatchObject({ state: "published", snapshot: publishedBefore })

  // R2/R3: a selection the operator made before an edit is refused by the same
  // transaction that would create the copy, and no agent exists afterwards.
  const staleSourceRevision = sourceRevision
  expect((await admin.from("website_agent_versions").update({ revision: randomUUID() }).eq("id", sourceVersion)).error).toBeNull()
  const staleRequest = randomUUID()
  const staleCreate = await admin.rpc("duplicate_website_agent", {
    p_workspace_id: workspace.id, p_actor_id: owner.id, p_request_id: staleRequest,
    p_name: "Stale copy", p_source_agent_id: sourceAgent, p_source_version_id: sourceVersion,
    p_source_revision: staleSourceRevision, p_setup_locale: "en", p_persona: "Stale",
    p_snapshot: { persona: "Stale", skills: [], brain_item_ids: [] } as unknown as Json,
    p_brain_revisions: [] as unknown as Json,
  }).single()
  expect(staleCreate.error?.code).toBe("P0007")
  expect((await admin.from("website_agents").select("id").eq("workspace_id", workspace.id)
    .eq("name", "Stale copy")).data).toEqual([])
  await expect(duplicateWebsiteAgent(admin, ownerCaller, workspace.id, {
    requestId: randomUUID(), name: "Stale service copy", sourceAgentId: sourceAgent,
    sourceVersionId: sourceVersion, sourceRevision: staleSourceRevision,
  })).rejects.toMatchObject({ code: "source_revision_stale" })

  // R3: the replay identity is the actual duplicate operation. The same
  // request id with a whitespace/case variant of the same normalized name and
  // the same selected revision is still the identical retry and returns the
  // original copy, even though the source row has since advanced.
  const stableName = await duplicateWebsiteAgent(admin, ownerCaller, workspace.id, {
    requestId, name: "  consultant (COPY)  ", sourceAgentId: sourceAgent, sourceVersionId: sourceVersion,
    sourceRevision,
  })
  expect(stableName).toMatchObject({ agent_id: copied.agent_id, version_id: copied.version_id, created: false })

  // A lost acknowledgement followed by a changed name or a changed source
  // revision is a new operation. It creates its own copy and never reports the
  // earlier copy as the success for the new selection.
  const currentRevision = (await admin.from("website_agent_versions")
    .select("revision").eq("id", sourceVersion).single()).data?.revision
  if (!currentRevision) throw new Error("Could not read the current source revision.")
  const beforeChangedSelection = await readDraft(admin, workspace.id, copied.agent_id)
  const changedName = await duplicateWebsiteAgent(admin, ownerCaller, workspace.id, {
    requestId, name: "Consultant (copy, renamed)", sourceAgentId: sourceAgent, sourceVersionId: sourceVersion,
    sourceRevision: currentRevision,
  })
  expect(changedName.created).toBe(true)
  expect(changedName.agent_id).not.toBe(copied.agent_id)
  expect((await admin.from("website_agents").select("name").eq("id", changedName.agent_id).single()).data)
    .toEqual({ name: "Consultant (copy, renamed)" })

  const changedRevision = await duplicateWebsiteAgent(admin, ownerCaller, workspace.id, {
    requestId, name: "Consultant (copy)", sourceAgentId: sourceAgent, sourceVersionId: sourceVersion,
    sourceRevision: currentRevision,
  })
  expect(changedRevision.created).toBe(true)
  expect(changedRevision.agent_id).not.toBe(copied.agent_id)
  expect(changedRevision.agent_id).not.toBe(changedName.agent_id)
  // The original copy and its current draft are untouched by either operation.
  expect(await readDraft(admin, workspace.id, copied.agent_id)).toMatchObject({
    revision: beforeChangedSelection.revision, snapshot: beforeChangedSelection.snapshot,
  })

  // The other project still sees none of it.
  expect((await admin.from("website_agents").select("id").eq("workspace_id", other.id)).data).toEqual([])
}, 120_000)