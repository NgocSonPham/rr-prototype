// Run with NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and
// SUPABASE_SERVICE_ROLE_KEY against the disposable local stack. Proves the
// create and bind transactions: one agent + v1 draft, retry-safe, scoped to the
// workspace, role-checked, and a widget that starts disabled and is never
// stolen from another agent.
import { randomUUID } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import type { Database } from "@rr/db"
import { expect, it } from "vitest"
import { templateById, templateSnapshot } from "../templates"

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const service = process.env.SUPABASE_SERVICE_ROLE_KEY

function local(target: string) {
  return ["localhost", "127.0.0.1"].includes(new URL(target).hostname)
}

it.skipIf(!url || !service)("creates one agent and v1 draft per request and binds a widget disabled", async () => {
  // Several transactional RPCs and a fresh stack: allow more than the default.
  if (!url || !service || !local(url)) throw new Error("A disposable local stack is required.")
  const auth = { persistSession: false, autoRefreshToken: false }
  const admin = createClient<Database>(url, service, { auth })

  const owners = await admin.auth.admin.createUser({ email: `${randomUUID()}@example.com`, password: randomUUID(), email_confirm: true })
  const viewers = await admin.auth.admin.createUser({ email: `${randomUUID()}@example.com`, password: randomUUID(), email_confirm: true })
  if (!owners.data.user || !viewers.data.user) throw new Error("Could not create the local QA users.")
  const ownerId = owners.data.user.id
  const viewerId = viewers.data.user.id

  const workspace = { id: randomUUID(), name: "Create QA", slug: `create-qa-${randomUUID()}` }
  const other = { id: randomUUID(), name: "Other QA", slug: `other-qa-${randomUUID()}` }
  expect((await admin.from("workspaces").insert([
    { ...workspace, created_at: "2026-01-01T00:00:00Z" },
    { ...other, created_at: "2026-01-02T00:00:00Z" },
  ])).error).toBeNull()
  expect((await admin.from("members").insert([
    { workspace_id: workspace.id, user_id: ownerId, role: "owner" },
    { workspace_id: workspace.id, user_id: viewerId, role: "viewer" },
  ])).error).toBeNull()

  const template = templateById("sales")
  if (!template) throw new Error("Missing the sales template.")
  const requestId = randomUUID()
  const createArgs = {
    p_workspace_id: workspace.id,
    p_actor_id: ownerId,
    p_request_id: requestId,
    p_name: "  Sales QA  ",
    p_template: template.id,
    p_setup_locale: "vi",
    p_persona: template.persona,
    p_snapshot: templateSnapshot(template),
  }

  const created = await admin.rpc("create_website_agent", createArgs).single()
  expect(created.error).toBeNull()
  expect(created.data?.created).toBe(true)
  const agentId = created.data?.agent_id
  const versionId = created.data?.version_id
  if (!agentId || !versionId) throw new Error("Create returned no agent or draft.")

  // A retry of the same request returns the first result, never a duplicate.
  const retried = await admin.rpc("create_website_agent", createArgs).single()
  expect(retried.data).toMatchObject({ agent_id: agentId, version_id: versionId, created: false })
  expect((await admin.from("website_agents").select("id, name, setup_locale").eq("workspace_id", workspace.id)).data)
    .toEqual([{ id: agentId, name: "Sales QA", setup_locale: "vi" }])
  expect((await admin.from("website_agent_versions").select("id, number, state").eq("agent_id", agentId)).data)
    .toEqual([{ id: versionId, number: 1, state: "draft" }])
  expect((await admin.from("website_agents").select("live_version_id").eq("id", agentId).single()).data?.live_version_id).toBeNull()

  // A viewer cannot create.
  const denied = await admin.rpc("create_website_agent", { ...createArgs, p_actor_id: viewerId, p_request_id: randomUUID() }).single()
  expect(denied.error?.code).toBe("42501")

  // The binding prerequisite is enforced where the binding is written, even
  // though the screen had checked publication first.
  const beforePublish = await admin.rpc("bind_website_agent_widget", {
    p_workspace_id: workspace.id,
    p_agent_id: agentId,
    p_actor_id: ownerId,
    p_widget_id: null,
    p_new_name: "workoptional.ai",
    p_origins: ["https://workoptional.ai"],
    p_patterns: ["workoptional.ai"],
    p_request_id: randomUUID(),
  }).single()
  expect(beforePublish.error?.code).toBe("P0005")

  // Publish v1, then bind deliberately. It starts disabled.
  expect((await admin.from("website_agent_versions").update({ state: "published" }).eq("id", versionId)).error).toBeNull()
  expect((await admin.from("website_agents").update({ live_version_id: versionId }).eq("id", agentId)).error).toBeNull()

  const bindRequestId = randomUUID()
  const bindArgs = {
    p_workspace_id: workspace.id,
    p_agent_id: agentId,
    p_actor_id: ownerId,
    p_widget_id: null,
    p_new_name: "workoptional.ai",
    p_origins: ["https://workoptional.ai", "https://www.workoptional.ai"],
    p_patterns: ["workoptional.ai", "www.workoptional.ai"],
    p_request_id: bindRequestId,
  }
  const bound = await admin.rpc("bind_website_agent_widget", bindArgs).single()
  expect(bound.error).toBeNull()
  expect(bound.data).toMatchObject({
    agent_id: agentId,
    name: "workoptional.ai",
    enabled: false,
    allowed_origins: ["https://workoptional.ai", "https://www.workoptional.ai"],
    allowed_patterns: ["workoptional.ai", "www.workoptional.ai"],
  })

  const boundWidgetId = bound.data?.id
  if (!boundWidgetId) throw new Error("Binding returned no widget.")

  // A lost acknowledgement or ordinary repeat submit converges on the same
  // widget instead of inserting a second one.
  const replayedBind = await admin.rpc("bind_website_agent_widget", bindArgs).single()
  expect(replayedBind.error).toBeNull()
  expect(replayedBind.data?.id).toBe(boundWidgetId)
  expect((await admin.from("chat_widgets").select("id").eq("workspace_id", workspace.id).eq("agent_id", agentId)).data)
    .toEqual([{ id: boundWidgetId }])

  // A repeat against an already-bound site keeps its enabled state and its
  // existing origins instead of disabling or rewriting it again.
  const enabledOrigins = { enabled: true, allowed_origins: ["https://live.workoptional.ai"], allowed_patterns: ["live.workoptional.ai"] }
  expect((await admin.from("chat_widgets").update(enabledOrigins).eq("id", boundWidgetId)).error).toBeNull()
  const repeatedExisting = await admin.rpc("bind_website_agent_widget", {
    ...bindArgs,
    p_widget_id: boundWidgetId,
    p_new_name: "",
    p_origins: ["https://other.example"],
    p_patterns: ["other.example"],
    p_request_id: randomUUID(),
  }).single()
  expect(repeatedExisting.error).toBeNull()
  expect(repeatedExisting.data).toMatchObject({ id: boundWidgetId, ...enabledOrigins })

  // R5: a second independent initial binding for the same agent is refused,
  // and the first site is untouched. The portal only shows one site for this
  // flow, so a second success would be invisible to the operator.
  const competing = await admin.rpc("bind_website_agent_widget", {
    ...bindArgs, p_new_name: "second.example", p_request_id: randomUUID(),
    p_origins: ["https://second.example"], p_patterns: ["second.example"],
  }).single()
  expect(competing.error?.code).toBe("P0006")
  expect((await admin.from("chat_widgets").select("id").eq("workspace_id", workspace.id).eq("agent_id", agentId)).data)
    .toEqual([{ id: boundWidgetId }])

  // The same applies to a competing unbound widget: it stays unbound.
  const unbound = await admin.from("chat_widgets").insert({
    workspace_id: workspace.id, name: "unbound.example", enabled: false,
    allowed_origins: ["https://unbound.example"], allowed_patterns: ["unbound.example"],
  }).select("id").single()
  const unboundId = unbound.data?.id
  if (!unboundId) throw new Error("Could not create the unbound widget.")
  const competingWidget = await admin.rpc("bind_website_agent_widget", {
    ...bindArgs, p_widget_id: unboundId, p_request_id: randomUUID(),
    p_origins: ["https://unbound.example"], p_patterns: ["unbound.example"],
  }).single()
  expect(competingWidget.error?.code).toBe("P0006")
  expect((await admin.from("chat_widgets").select("agent_id").eq("id", unboundId).single()).data?.agent_id).toBeNull()

  // Two simultaneous new-site submissions converge: exactly one inserts and
  // the other sees the committed site and is refused with the same recovery.
  const raceAgent = await admin.rpc("create_website_agent", {
    ...createArgs, p_request_id: randomUUID(), p_name: "Race QA",
  }).single()
  const raceAgentId = raceAgent.data?.agent_id
  const raceVersion = raceAgent.data?.version_id
  if (!raceAgentId || !raceVersion) throw new Error("Could not create the race agent.")
  expect((await admin.from("website_agent_versions").update({ state: "published" }).eq("id", raceVersion)).error).toBeNull()
  expect((await admin.from("website_agents").update({ live_version_id: raceVersion }).eq("id", raceAgentId)).error).toBeNull()
  const raceArgs = (requestId: string) => ({
    p_workspace_id: workspace.id, p_agent_id: raceAgentId, p_actor_id: ownerId,
    p_widget_id: null, p_new_name: "race.example",
    p_origins: ["https://race.example"], p_patterns: ["race.example"], p_request_id: requestId,
  })
  const raceRequestA = randomUUID()
  const raceRequestB = randomUUID()
  const [raceA, raceB] = await Promise.all([
    admin.rpc("bind_website_agent_widget", raceArgs(raceRequestA)).single(),
    admin.rpc("bind_website_agent_widget", raceArgs(raceRequestB)).single(),
  ])
  const outcomes = [raceA, raceB].map((result) => result.error?.code ?? (result.data?.id ? "bound" : "missing")).sort()
  expect(outcomes).toEqual(["P0006", "bound"])
  expect((await admin.from("chat_widgets").select("id").eq("workspace_id", workspace.id).eq("agent_id", raceAgentId)).data)
    .toHaveLength(1)

  // The same request id converges on one widget even when both calls overlap,
  // including a replay of the call that won the race.
  const winningRequest = raceA.data?.id ? raceRequestA : raceRequestB
  const raceWidget = raceA.data?.id ?? raceB.data?.id
  const [replayA, replayB] = await Promise.all([
    admin.rpc("bind_website_agent_widget", raceArgs(winningRequest)).single(),
    admin.rpc("bind_website_agent_widget", raceArgs(winningRequest)).single(),
  ])
  expect(replayA.error).toBeNull()
  expect(replayB.error).toBeNull()
  expect(replayA.data?.id).toBe(raceWidget)
  expect(replayB.data?.id).toBe(raceWidget)
  expect((await admin.from("chat_widgets").select("id").eq("workspace_id", workspace.id).eq("agent_id", raceAgentId)).data)
    .toHaveLength(1)

  // Existing legacy associations are left as they are: a replay of the widget
  // that this flow bound returns it untouched even if the agent has another
  // older site.
  expect((await admin.from("chat_widgets").insert({
    workspace_id: workspace.id, agent_id: raceAgentId, name: "legacy.example", enabled: true,
    allowed_origins: ["https://legacy.example"], allowed_patterns: ["legacy.example"],
  })).error).toBeNull()
  const legacyReplay = await admin.rpc("bind_website_agent_widget", raceArgs(winningRequest)).single()
  expect(legacyReplay.error).toBeNull()
  expect(legacyReplay.data?.id).toBe(raceWidget)
  expect((await admin.from("chat_widgets").select("id").eq("workspace_id", workspace.id).eq("agent_id", raceAgentId)).data)
    .toHaveLength(2)

  // Publishing v1 must not change the identity a replayed create returns.
  const afterPublishReplay = await admin.rpc("create_website_agent", createArgs).single()
  expect(afterPublishReplay.data).toMatchObject({ agent_id: agentId, version_id: versionId, created: false })

  // A second agent in the same workspace cannot steal that widget.
  const second = await admin.rpc("create_website_agent", {
    ...createArgs, p_request_id: randomUUID(), p_name: "Support QA", p_template: "support", p_setup_locale: "en",
  }).single()
  const secondAgent = second.data?.agent_id
  const secondVersion = second.data?.version_id
  if (!secondAgent || !secondVersion || !bound.data?.id) throw new Error("Could not set up the second agent.")
  expect((await admin.from("website_agent_versions").update({ state: "published" }).eq("id", secondVersion)).error).toBeNull()
  expect((await admin.from("website_agents").update({ live_version_id: secondVersion }).eq("id", secondAgent)).error).toBeNull()
  const steal = await admin.rpc("bind_website_agent_widget", {
    p_workspace_id: workspace.id,
    p_agent_id: secondAgent,
    p_actor_id: ownerId,
    p_widget_id: bound.data.id,
    p_new_name: "",
    p_origins: ["https://other.example"],
    p_patterns: ["other.example"],
    p_request_id: randomUUID(),
  }).single()
  expect(steal.error?.code).toBe("P0004")

  // An independent workspace sees none of this.
  expect((await admin.from("website_agents").select("id").eq("workspace_id", other.id)).data).toEqual([])
  expect((await admin.from("chat_widgets").select("id").eq("workspace_id", other.id)).data).toEqual([])
}, 60_000)