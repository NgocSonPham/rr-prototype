"use client"

// Writes for the Agents editor (#18). The editor changes two memberships —
// which tools an agent has (`agent_tools`) and which skills it has
// (`agent_skills`) — plus the model and approval settings on its `agents` row.
// The catalogues stay in lib/agent-config.ts; this module only persists names
// and copies the catalogue's description/risk/server onto each tool row.
//
// The worker reads `agents`, `agent_tools` and `agent_skills` at the start of
// every turn, so a save is picked up by the next turn without a restart.
//
// The write plan is made of pure functions so it can be unit-tested without a
// database. One schema detail matters: `agent_tools` has no per-tool
// allow/ask/off column, so a tool switched to Off is saved as not granted
// (the row is removed). See the PR's "Decisions I made".

import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@rr/db"
import { toolDef } from "../agent-config"
import { getClient } from "./client"

/** The parts of the Agents editor that are saved. */
export type AgentConfig = {
  provider: string
  model: string
  runtime: "claude-agent-sdk" | "openai-agents" | "opencode"
  effort: "low" | "medium" | "high"
  budgetPerDay: number
  tools: string[]
  skills: string[]
  /** Tools that ask for approval each run (the editor's "Ask"). */
  needsApproval: string[]
  /** Tools switched Off in the editor. They are not granted to the agent. */
  off: string[]
}

export type AgentToolInsert = {
  agent_id: string
  name: string
  description: string | null
  risk: "read" | "write" | "publish" | null
  server: string
}

export type AgentSkillInsert = { agent_id: string; skill_id: string }

/**
 * The rows to grant: the agent's tools minus the ones switched Off, filled in
 * from the catalogue so the worker sees the same risk the UI shows. A tool that
 * is not in the catalogue keeps its name and gets the catalogue's fallback
 * ("Custom tool", read-only).
 */
export function grantedToolRows(agentId: string, tools: string[], off: string[] = []): AgentToolInsert[] {
  return tools
    .filter((name) => !off.includes(name))
    .map((name) => {
      const def = toolDef(name)
      return {
        agent_id: agentId,
        name,
        description: def.desc,
        risk: def.risk ?? null,
        server: def.server.id,
      }
    })
}

/** The skill rows for an agent, in the order the editor lists them. */
export function skillRows(agentId: string, skills: string[]): AgentSkillInsert[] {
  return skills.map((skill_id) => ({ agent_id: agentId, skill_id }))
}

/** The `agents` columns the editor saves. */
export type AgentPatch = {
  provider: string
  model: string
  runtime: string
  effort: string
  budget_per_day: number
  needs_approval: string[]
  updated_at: string
}

export function agentPatch(config: AgentConfig, now: Date = new Date()): AgentPatch {
  return {
    provider: config.provider,
    model: config.model,
    runtime: config.runtime,
    effort: config.effort,
    budget_per_day: config.budgetPerDay,
    // Non-tool rules ("plan.run", "budget.change", …) are already in this list;
    // the editor prunes tool names when a tool is removed or switched Off.
    needs_approval: [...config.needsApproval],
    updated_at: now.toISOString(),
  }
}

export type SaveResult = {
  ok: boolean
  /** False when there is no database (mock data), so the view only updates locally. */
  persisted: boolean
  error?: string
}

type Supabase = SupabaseClient<Database>

let workspacePromise: Promise<string | null> | null = null

/** The id of the seeded demo workspace, looked up once per page load. */
async function demoWorkspaceId(client: Supabase): Promise<string | null> {
  if (workspacePromise) return workspacePromise
  workspacePromise = (async () => {
    const { data, error } = await client
      .from("workspaces")
      .select("id")
      .order("created_at").limit(1)
      .maybeSingle()
    if (error) throw new Error(error.message)
    return data?.id ?? null
  })()
  workspacePromise.catch(() => {
    workspacePromise = null
  })
  return workspacePromise
}

/** PostgREST `in` list: quote every value so dots and hyphens need no escaping. */
function inList(values: string[]): string {
  return `(${values.map((v) => `"${v.replace(/"/g, '\\"')}"`).join(",")})`
}

/**
 * Save one agent's editor state. In mock mode there is nothing to persist and
 * the view still keeps the change, so the demo works without Supabase.
 */
export async function saveAgentConfig(agentId: string, config: AgentConfig): Promise<SaveResult> {
  const client = getClient()
  if (!client) return { ok: true, persisted: false }

  const fail = (error: string): SaveResult => ({ ok: false, persisted: false, error })

  let workspaceId: string | null
  try {
    workspaceId = await demoWorkspaceId(client)
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error))
  }
  if (!workspaceId) return fail("No active project found.")

  const tools = grantedToolRows(agentId, config.tools, config.off).map((row) => ({ ...row, workspace_id: workspaceId }))
  const skills = skillRows(agentId, config.skills).map((row) => ({ ...row, workspace_id: workspaceId }))

  // Add or update the granted rows first, then drop the ones no longer granted.
  // Doing it in this order means a failed insert leaves the old config intact.
  if (tools.length > 0) {
    const { error } = await client
      .from("agent_tools")
      .upsert(tools, { onConflict: "workspace_id,agent_id,name" })
    if (error) return fail(error.message)
  }
  {
    let del = client.from("agent_tools").delete().eq("workspace_id", workspaceId).eq("agent_id", agentId)
    if (tools.length > 0) del = del.not("name", "in", inList(tools.map((t) => t.name)))
    const { error } = await del
    if (error) return fail(error.message)
  }

  if (skills.length > 0) {
    const { error } = await client
      .from("agent_skills")
      .upsert(skills, { onConflict: "workspace_id,agent_id,skill_id" })
    if (error) return fail(error.message)
  }
  {
    let del = client.from("agent_skills").delete().eq("workspace_id", workspaceId).eq("agent_id", agentId)
    if (skills.length > 0) del = del.not("skill_id", "in", inList(skills.map((s) => s.skill_id)))
    const { error } = await del
    if (error) return fail(error.message)
  }

  const { error: agentError } = await client
    .from("agents")
    .update(agentPatch(config))
    .eq("workspace_id", workspaceId)
    .eq("id", agentId)
  if (agentError) return fail(agentError.message)

  return { ok: true, persisted: true }
}
