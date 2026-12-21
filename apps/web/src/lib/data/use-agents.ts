"use client"

import * as React from "react"
import { getClient, IS_MOCK } from "./client"
import { mapAgent } from "./mappers"
import { AGENTS } from "../mock"
import type { Agent } from "../mock"

const AGENT_ORDER = ["chief", "ollie", "inky", "bea", "zip", "coco", "scout"]

function orderOf(id: string): number {
  const i = AGENT_ORDER.indexOf(id)
  return i === -1 ? AGENT_ORDER.length : i
}

function groupStrings<T extends Record<string, unknown>>(
  rows: T[],
  keyCol: keyof T & string,
  valCol: keyof T & string,
): Map<string, string[]> {
  const map = new Map<string, string[]>()
  for (const r of rows) {
    const k = r[keyCol]
    const v = r[valCol]
    if (typeof k === "string" && typeof v === "string") {
      const list = map.get(k) ?? []
      // A tool or skill shows once even if a row was copied twice.
      if (!list.includes(v)) list.push(v)
      map.set(k, list)
    }
  }
  return map
}

type WorkspaceRow = { workspace_id: string }

/**
 * The rows of one workspace. Row-level security returns every workspace the
 * user belongs to when no project is active, so a crew copied into a second
 * project would show every agent, tool and skill twice. Keep the active
 * project's rows (or the first workspace's when none is marked active).
 */
export function rowsOfWorkspace<T extends WorkspaceRow>(rows: T[], workspaceId: string | null): T[] {
  const ids = [...new Set(rows.map((row) => row.workspace_id))]
  if (ids.length <= 1) return rows
  const pick = workspaceId && ids.includes(workspaceId) ? workspaceId : ids[0]
  return rows.filter((row) => row.workspace_id === pick)
}

/** The active project's id when the user has several, else null. */
async function activeWorkspaceId(client: NonNullable<ReturnType<typeof getClient>>): Promise<string | null> {
  const { data } = await client.rpc("list_projects" as never)
  const rows = (Array.isArray(data) ? data : []) as { id?: unknown; active?: unknown }[]
  const active = rows.find((row) => row.active === true)
  return typeof active?.id === "string" ? active.id : null
}

/** The crew, in the prototype's order. Reads `agents` (+ tools/skills) when live. */
export function useAgents(): Agent[] {
  const client = getClient()
  // Live starts empty (never the prototype models) until the rows load.
  const [agents, setAgents] = React.useState<Agent[]>(IS_MOCK ? AGENTS : [])

  React.useEffect(() => {
    if (!client) return
    let active = true
    void (async () => {
      const [{ data: allRows }, { data: allTools }, { data: allSkills }] = await Promise.all([
        client.from("agents").select("*"),
        client.from("agent_tools").select("workspace_id, agent_id, name"),
        client.from("agent_skills").select("workspace_id, agent_id, skill_id"),
      ])
      if (!active) return
      const several = new Set((allRows ?? []).map((row) => row.workspace_id)).size > 1
      const workspaceId = several ? await activeWorkspaceId(client) : null
      if (!active) return
      const rows = rowsOfWorkspace(allRows ?? [], workspaceId)
      const ws = rows[0]?.workspace_id ?? null
      const tools = (allTools ?? []).filter((row) => row.workspace_id === ws)
      const skills = (allSkills ?? []).filter((row) => row.workspace_id === ws)
      const toolsById = groupStrings(tools, "agent_id", "name")
      const skillsById = groupStrings(skills, "agent_id", "skill_id")
      const mapped = rows.map((row) =>
        mapAgent(row, toolsById.get(row.id) ?? [], skillsById.get(row.id) ?? []),
      )
      mapped.sort((a, b) => orderOf(a.id) - orderOf(b.id))
      setAgents(mapped)
    })()
    return () => {
      active = false
    }
  }, [client])

  return IS_MOCK ? AGENTS : agents
}
