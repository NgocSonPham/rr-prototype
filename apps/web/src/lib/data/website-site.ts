import { readGreetingRules } from "../widget-greeting-rules"
import type { Row } from "@rr/db"
import type { Db } from "@/lib/connect/server"

const SITE_COLUMNS = "id, workspace_id, agent_id, name, greeting, accent, enabled, allowed_patterns, allowed_origins, daily_cost_cap_usd, avatar_url, launcher_icon, launcher_label, suggested_questions, reactions_enabled, greeting_seconds, chat_links, panel_style"

export type SiteRow = Pick<Row<"chat_widgets">,
  "id" | "workspace_id" | "agent_id" | "name" | "greeting" | "accent" | "enabled" | "allowed_patterns" |
  "allowed_origins" | "daily_cost_cap_usd" | "avatar_url" | "launcher_icon" | "launcher_label" | "suggested_questions" | "reactions_enabled" | "greeting_seconds" | "chat_links" | "panel_style"
> & Partial<Pick<Row<"chat_widgets">, "greeting_rules">>

export type SelectedAgent = Pick<Row<"website_agents">, "id" | "name" | "persona" | "setup_locale">

// The single-agent portal has a stable default, even before website setup.
// When an agent id is given (the one just created, or the workspace's saved
// selection), read that exact agent scoped to the workspace; fall back to the
// first agent when it is no longer there.
export async function readSelectedWebsiteAgent(client: Db, workspaceId: string, agentId?: string | null): Promise<SelectedAgent | null> {
  if (agentId) {
    const { data, error } = await client.from("website_agents").select("id, name, persona, setup_locale")
      .eq("workspace_id", workspaceId).eq("id", agentId).maybeSingle()
    if (error) throw new Error("The website agent could not be loaded.")
    if (data) return data
  }
  const { data, error } = await client.from("website_agents").select("id, name, persona, setup_locale")
    .eq("workspace_id", workspaceId).order("created_at").order("id").limit(1).maybeSingle()
  if (error) throw new Error("The website agent could not be loaded.")
  return data
}

// The site the operator just bound, per workspace and agent, for this signed-in
// session. Binding returns the exact site id; using it here means the screen
// shows the site that was chosen instead of reloading the earliest one. It is
// an in-memory navigation hint, not persisted or shared browser state.
const selectedSites = new Map<string, string>()
const siteKey = (workspaceId: string, agentId: string) => `${workspaceId}:${agentId}`

export function rememberWebsiteSite(workspaceId: string, agentId: string, siteId: string): void {
  selectedSites.set(siteKey(workspaceId, agentId), siteId)
}

export async function readSelectedWebsiteSite(client: Db, workspaceId: string, agentId: string): Promise<SiteRow | null> {
  const selected = selectedSites.get(siteKey(workspaceId, agentId))
  if (selected) {
    const { data, error } = await client.from("chat_widgets").select(SITE_COLUMNS)
      .eq("workspace_id", workspaceId).eq("agent_id", agentId).eq("id", selected).maybeSingle()
    if (error) throw new Error("The website could not be loaded.")
    if (data) return { ...data, greeting_rules: await readGreetingRules(client, data) }
    selectedSites.delete(siteKey(workspaceId, agentId))
  }
  const { data, error } = await client.from("chat_widgets").select(SITE_COLUMNS)
    .eq("workspace_id", workspaceId).eq("agent_id", agentId)
    .order("created_at").order("id").limit(1).maybeSingle()
  if (error) throw new Error("The website could not be loaded.")
  return data && { ...data, greeting_rules: await readGreetingRules(client, data) }
}

/** One exact site, scoped to both its workspace and its agent. */
export async function readWebsiteSiteById(client: Db, workspaceId: string, agentId: string, siteId: string): Promise<SiteRow | null> {
  const { data, error } = await client.from("chat_widgets").select(SITE_COLUMNS)
    .eq("workspace_id", workspaceId).eq("agent_id", agentId).eq("id", siteId).maybeSingle()
  if (error) throw new Error("The website could not be loaded.")
  return data && { ...data, greeting_rules: await readGreetingRules(client, data) }
}

/** Every agent in the workspace, oldest first, for the directory selector. */
export async function readWorkspaceAgents(client: Db, workspaceId: string): Promise<{ id: string; name: string }[]> {
  const { data, error } = await client.from("website_agents").select("id, name")
    .eq("workspace_id", workspaceId).order("created_at").order("id")
  if (error) throw new Error("The website agents could not be loaded.")
  return data ?? []
}