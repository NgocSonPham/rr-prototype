"use client"

// Project settings data: the active project's general settings, members,
// invites, usage and the danger zone. Every write is a server function that
// checks the caller's role (supabase/migrations/*_release_project_settings.sql).

import * as React from "react"
import { getClient, IS_MOCK } from "./client"
import { mapProject, projectsChanged, type Project } from "./projects"
import { projectLogoError } from "../project-logo"
import { isMemberRole, type AssignableRole, type Invite, type Member, type MemberRole } from "../project-settings"

type Client = NonNullable<ReturnType<typeof getClient>>
type Result = { ok: true } | { ok: false; error: string }

/** An RPC that is not in the generated types yet (this migration's functions). */
function rpc(client: Client, name: string, args?: Record<string, unknown>) {
  return client.rpc(name as never, args as never) as unknown as Promise<{ data: unknown; error: { message: string } | null }>
}

const fail = (error: { message: string } | null, fallback: string): Result =>
  error ? { ok: false, error: error.message || fallback } : { ok: true }

export type ProjectSettingsData = {
  project: Project | null
  members: Member[]
  invites: Invite[]
  myRole: MemberRole | null
}

const MOCK_DATA: ProjectSettingsData = {
  project: { id: "mock", name: "WorkOptional", slug: "workoptional", active: true, website: "https://workoptional.ai", language: "en", references: [], channels: [], hasDriveDocs: false, detectedSocials: [] },
  members: [{ userId: "me", email: "demo@workoptional.ai", name: "Sonny Pham", role: "owner", joinedAt: "2026-12-08T00:00:00Z", isYou: true }],
  invites: [],
  myRole: "owner",
}

function mapMember(row: Record<string, unknown>): Member | null {
  if (typeof row.user_id !== "string" || !isMemberRole(row.role)) return null
  return {
    userId: row.user_id,
    email: typeof row.email === "string" ? row.email : "",
    ...(typeof row.name === "string" && row.name ? { name: row.name } : {}),
    role: row.role,
    joinedAt: typeof row.joined_at === "string" ? row.joined_at : "",
    isYou: row.is_you === true,
  }
}

function mapInvite(row: Record<string, unknown>): Invite | null {
  if (typeof row.id !== "string" || typeof row.email !== "string") return null
  const role = row.role === "owner" || row.role === "member" || row.role === "viewer" ? row.role : null
  if (!role) return null
  return { id: row.id, email: row.email, role, createdAt: String(row.created_at ?? ""), expiresAt: String(row.expires_at ?? "") }
}

export async function loadProjectSettings(): Promise<ProjectSettingsData> {
  const client = getClient()
  if (IS_MOCK || !client) return MOCK_DATA
  const [projects, members, invites] = await Promise.all([
    rpc(client, "list_projects"),
    rpc(client, "list_project_members"),
    rpc(client, "list_project_invites"),
  ])
  if (projects.error) throw new Error("The project could not be loaded.")
  if (members.error) throw new Error("The members could not be loaded.")
  const rows = (Array.isArray(projects.data) ? projects.data : []) as Parameters<typeof mapProject>[0][]
  const project = rows.map(mapProject).find((p) => p.active) ?? null
  const list = (Array.isArray(members.data) ? members.data : []).map((r) => mapMember(r as Record<string, unknown>)).filter((m): m is Member => !!m)
  const open = invites.error ? [] : (Array.isArray(invites.data) ? invites.data : []).map((r) => mapInvite(r as Record<string, unknown>)).filter((i): i is Invite => !!i)
  return { project, members: list, invites: open, myRole: list.find((m) => m.isYou)?.role ?? null }
}

/** The settings of the active project; `reload` after a write. */
export function useProjectSettings(): { data: ProjectSettingsData | null; error: string | null; reload: () => void; setData: React.Dispatch<React.SetStateAction<ProjectSettingsData | null>> } {
  const [data, setData] = React.useState<ProjectSettingsData | null>(IS_MOCK ? MOCK_DATA : null)
  const [error, setError] = React.useState<string | null>(null)
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    let live = true
    loadProjectSettings().then(
      (next) => {
        if (!live) return
        setData(next)
        setError(null)
      },
      (caught: unknown) => {
        if (live) setError(caught instanceof Error ? caught.message : "Project settings could not be loaded.")
      },
    )
    return () => {
      live = false
    }
  }, [tick])
  return { data, error, reload: React.useCallback(() => setTick((t) => t + 1), []), setData }
}

export async function saveGeneral(input: { name: string; website: string; timeZone: string; language: string }): Promise<Result> {
  const client = getClient()
  if (IS_MOCK || !client) return { ok: true }
  const { error } = await rpc(client, "update_project_settings", {
    p_name: input.name.trim(),
    p_website: input.website.trim() || null,
    p_time_zone: input.timeZone || null,
    p_language: input.language,
  })
  return fail(error, "The settings could not be saved.")
}

/** Uploads a logo to project-logos/<project id>/ and saves its public URL on the project (owner or admin). */
export async function uploadProjectLogo(projectId: string, file: File): Promise<Result> {
  const problem = projectLogoError(file)
  if (problem) return { ok: false, error: problem }
  const client = getClient()
  if (IS_MOCK || !client) return { ok: true }
  const path = `${projectId}/logo-${Date.now()}.${file.type.split("/")[1]}`
  const bucket = client.storage.from("project-logos")
  const up = await bucket.upload(path, file, { contentType: file.type, upsert: false })
  if (up.error) return { ok: false, error: "The logo couldn't be uploaded. Try again." }
  const { error } = await rpc(client, "set_project_logo", { p_url: bucket.getPublicUrl(path).data.publicUrl })
  if (error) {
    await bucket.remove([path])
    return fail(error, "The logo could not be saved.")
  }
  await removeOldLogos(projectId, path)
  projectsChanged()
  return { ok: true }
}

/** Removes the project's logo: the project shows its initials again. */
export async function removeProjectLogo(projectId: string): Promise<Result> {
  const client = getClient()
  if (IS_MOCK || !client) return { ok: true }
  const { error } = await rpc(client, "set_project_logo", { p_url: null })
  if (error) return fail(error, "The logo could not be removed.")
  await removeOldLogos(projectId)
  projectsChanged()
  return { ok: true }
}

async function removeOldLogos(projectId: string, keep?: string) {
  const client = getClient()
  if (!client) return
  const bucket = client.storage.from("project-logos")
  const { data } = await bucket.list(projectId)
  const old = (data ?? []).map((o) => `${projectId}/${o.name}`).filter((p) => p !== keep)
  if (old.length) await bucket.remove(old)
}

export async function setMemberRole(userId: string, role: AssignableRole): Promise<Result> {
  const client = getClient()
  if (IS_MOCK || !client) return { ok: true }
  const { error } = await rpc(client, "set_project_member_role", { p_user: userId, p_role: role })
  return fail(error, "The role could not be changed.")
}

/** Remove a member, or leave the project when `userId` is yours. */
export async function removeMember(userId: string): Promise<Result> {
  const client = getClient()
  if (IS_MOCK || !client) return { ok: true }
  const { error } = await rpc(client, "remove_project_member", { p_user: userId })
  return fail(error, "The member could not be removed.")
}

export async function createInvite(email: string, role: AssignableRole): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  const client = getClient()
  if (IS_MOCK || !client) return { ok: false, error: "Invites need the signed-in app." }
  const { data, error } = await rpc(client, "create_project_invite", { p_email: email.trim().toLowerCase(), p_role: role })
  if (error) return { ok: false, error: error.message || "The invite could not be created." }
  const row = (Array.isArray(data) ? data[0] : data) as { token?: unknown } | undefined
  return typeof row?.token === "string" ? { ok: true, token: row.token } : { ok: false, error: "The invite could not be created." }
}

export async function revokeInvite(id: string): Promise<Result> {
  const client = getClient()
  if (IS_MOCK || !client) return { ok: true }
  const { error } = await rpc(client, "revoke_project_invite", { p_invite: id })
  return fail(error, "The invite could not be cancelled.")
}

export async function acceptInvite(token: string): Promise<{ ok: true; projectName: string } | { ok: false; error: string }> {
  const client = getClient()
  if (IS_MOCK || !client) return { ok: false, error: "Invites need the signed-in app." }
  const { data, error } = await rpc(client, "accept_project_invite", { p_token: token })
  if (error) return { ok: false, error: error.message || "The invitation could not be accepted." }
  const row = (Array.isArray(data) ? data[0] : data) as { workspace_name?: unknown } | undefined
  return { ok: true, projectName: typeof row?.workspace_name === "string" ? row.workspace_name : "the project" }
}

export async function deleteProject(confirm: string): Promise<Result> {
  const client = getClient()
  if (IS_MOCK || !client) return { ok: false, error: "Deleting needs the signed-in app." }
  const { error } = await rpc(client, "delete_project", { p_confirm: confirm })
  return fail(error, "The project could not be deleted.")
}

export async function finishReleaseOnboarding(): Promise<Result> {
  const client = getClient()
  if (IS_MOCK || !client) return { ok: true }
  const { error } = await rpc(client, "finish_release_onboarding")
  return fail(error, "Setup could not be finished.")
}

/** Merge keys into the active project's meta (server-owned keys are refused by the server). */
export async function patchProjectMeta(patch: Record<string, unknown>): Promise<Result> {
  const client = getClient()
  if (IS_MOCK || !client) return { ok: true }
  const { error } = await rpc(client, "update_project_meta", { patch })
  return fail(error, "The project could not be saved.")
}

/** `cap`: null is Unlimited. `replies`: model replies counted today; with `used` 0 it means cost is not tracked (no token prices set). */
export type AssistantUsage = { agentId: string; name: string; sites: { id: string; name: string; cap: number | null; used: number; replies: number }[] }

/** Each assistant of the active project with its sites' daily limit and today's spend. */
export async function loadUsage(workspaceId: string): Promise<AssistantUsage[]> {
  const client = getClient()
  if (IS_MOCK || !client) return [{ agentId: "mock", name: "iki", sites: [{ id: "w", name: "workoptional.ai", cap: 5, used: 0.42, replies: 12 }] }]
  const today = new Date().toISOString().slice(0, 10)
  const [agents, widgets, usage] = await Promise.all([
    client.from("website_agents").select("id, name").eq("workspace_id", workspaceId).order("created_at"),
    client.from("chat_widgets").select("id, name, agent_id, daily_cost_cap_usd").eq("workspace_id", workspaceId).order("created_at"),
    client.from("widget_usage_daily").select("widget_id, cost_usd, messages").eq("workspace_id", workspaceId).eq("day", today),
  ])
  if (agents.error || widgets.error || usage.error) throw new Error("Usage could not be loaded.")
  const spent = new Map((usage.data ?? []).map((u) => [u.widget_id, { used: Number(u.cost_usd) || 0, replies: u.messages ?? 0 }]))
  return (agents.data ?? []).map((a) => ({
    agentId: a.id,
    name: a.name,
    sites: (widgets.data ?? []).filter((w) => w.agent_id === a.id).map((w) => ({ id: w.id, name: w.name, cap: w.daily_cost_cap_usd === null ? null : Number(w.daily_cost_cap_usd) || 0, used: 0, replies: 0, ...spent.get(w.id) })),
  }))
}

/** How many website assistants the active project has (release onboarding step 3). */
export async function countAssistants(workspaceId: string): Promise<number> {
  const client = getClient()
  if (IS_MOCK || !client) return 0
  const { count, error } = await client.from("website_agents").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId)
  if (error) throw new Error("The assistants could not be loaded.")
  return count ?? 0
}
