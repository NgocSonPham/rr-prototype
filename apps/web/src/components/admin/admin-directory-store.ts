"use client"

import * as React from "react"
import type { Company } from "../../lib/entry-path"
import type { AgentId } from "../../lib/mock"
import { FIXED_AGENT_TEAM } from "../shell/agent-team"

export type MemberRole = "org_admin" | "member"
export type MemberStatus = "active" | "pending" | "revoked"
export type PeopleSortKey = "name_asc" | "role" | "status"

export type AdminMemberRecord = {
  id: string
  name: string
  email: string
  title: string
  role: MemberRole
  status: MemberStatus
  assignedProjectIds: string[]
  lastActiveAt: string
  invitedAt: string
  revokedReason?: string
  pendingApprovalsAffected?: number
}

export type ProjectAgentGrant = {
  agentId: AgentId
  publishedVersion: number
  canRun: boolean
}

export type ProjectGovernanceStatus = "active" | "archived"
export type ProjectsSortKey = "name_asc" | "grants_desc" | "members_desc"

export type ProjectGovernanceRecord = {
  projectId: string
  status: ProjectGovernanceStatus
  description: string
  agentGrants: ProjectAgentGrant[]
  updatedAt: string
}

export type AdminDirectoryState = {
  members: AdminMemberRecord[]
  projects: Record<string, ProjectGovernanceRecord>
}

export const PEOPLE_PAGE_SIZE = 8
export const PROJECTS_PAGE_SIZE = 8

const STORAGE_PREFIX = "rr.admin.directory.v1."
const DEFAULT_GRANTED_AGENTS = new Set<AgentId>(FIXED_AGENT_TEAM.map((a) => a.id))

function buildDefaultGrants(projectIndex: number): ProjectAgentGrant[] {
  return FIXED_AGENT_TEAM.map((agent) => ({
    agentId: agent.id,
    publishedVersion: 1,
    canRun: projectIndex === 0 ? DEFAULT_GRANTED_AGENTS.has(agent.id) : agent.id !== "closer" && agent.id !== "zip",
  }))
}

export function createSeedAdminDirectory(org: Company): AdminDirectoryState {
  const allProjectIds = org.projects.map((p) => p.id)
  const primaryProjectIds = allProjectIds.length > 0 ? [allProjectIds[0]!] : []

  const members: AdminMemberRecord[] = [
    {
      id: "mem-sonny",
      name: "Sonny",
      email: `sonny@${org.slug}.ai`,
      title: "Founder & Operator",
      role: "org_admin",
      status: "active",
      assignedProjectIds: allProjectIds,
      lastActiveAt: "2026-12-17T14:20:00Z",
      invitedAt: "2026-10-01T09:00:00Z",
    },
    {
      id: "mem-san-eng",
      name: "San Eng",
      email: `san.eng@${org.slug}.ai`,
      title: "Author & Executive Reviewer",
      role: "org_admin",
      status: "active",
      assignedProjectIds: allProjectIds,
      lastActiveAt: "2026-12-17T12:05:00Z",
      invitedAt: "2026-10-02T09:00:00Z",
    },
    {
      id: "mem-linh-pham",
      name: "Linh Pham",
      email: `linh.pham@${org.slug}.ai`,
      title: "Content & Launch Lead",
      role: "member",
      status: "active",
      assignedProjectIds: primaryProjectIds,
      lastActiveAt: "2026-12-17T13:45:00Z",
      invitedAt: "2026-10-15T10:30:00Z",
    },
    {
      id: "mem-minh-tran",
      name: "Minh Tran",
      email: `minh.tran@${org.slug}.ai`,
      title: "Former Campaign Manager",
      role: "member",
      status: "revoked",
      assignedProjectIds: [],
      lastActiveAt: "2026-12-10T16:10:00Z",
      invitedAt: "2026-10-18T11:00:00Z",
      revokedReason:
        "Access revoked on Dec 12 — pending GO ticket APR-2042 is flagged as Approver revoked for Org Admin override or reassignment.",
      pendingApprovalsAffected: 1,
    },
    {
      id: "mem-alex-chen",
      name: "Alex Chen",
      email: `alex.chen@${org.slug}.ai`,
      title: "Growth & Community Specialist",
      role: "member",
      status: "pending",
      assignedProjectIds: primaryProjectIds,
      lastActiveAt: "",
      invitedAt: "2026-12-16T08:15:00Z",
    },
  ]

  const projects: Record<string, ProjectGovernanceRecord> = {}
  org.projects.forEach((p, idx) => {
    projects[p.id] = {
      projectId: p.id,
      status: "active",
      description:
        idx === 0
          ? "Flagship book launch workspace covering campaign assets, social cadence, website assistant replies, and GO approval gates."
          : `Isolated project workspace for ${p.name} with scoped assets, member visibility, and published agent run grants.`,
      agentGrants: buildDefaultGrants(idx),
      updatedAt: "2026-12-17T11:00:00Z",
    }
  })

  return { members, projects }
}

const memoryCache = new Map<string, AdminDirectoryState>()
const serverCache = new Map<string, AdminDirectoryState>()
const listeners = new Map<string, Set<() => void>>()

function notify(orgSlug: string): void {
  const set = listeners.get(orgSlug)
  if (!set) return
  for (const fn of set) fn()
}

function hydrateMissingProjects(state: AdminDirectoryState, org: Company): AdminDirectoryState {
  let changed = false
  const nextProjects = { ...state.projects }
  org.projects.forEach((p, idx) => {
    if (!nextProjects[p.id]) {
      changed = true
      nextProjects[p.id] = {
        projectId: p.id,
        status: "active",
        description: `Isolated project workspace for ${p.name} with scoped assets, member visibility, and published agent run grants.`,
        agentGrants: buildDefaultGrants(idx),
        updatedAt: "2026-12-17T11:00:00Z",
      }
    }
  })
  return changed ? { ...state, projects: nextProjects } : state
}

function readPersisted(org: Company): AdminDirectoryState {
  const existing = memoryCache.get(org.slug)
  if (existing) {
    const hydrated = hydrateMissingProjects(existing, org)
    if (hydrated !== existing) memoryCache.set(org.slug, hydrated)
    return hydrated
  }

  let initial: AdminDirectoryState | null = null
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${org.slug}`)
      if (raw) {
        const parsed = JSON.parse(raw) as AdminDirectoryState
        if (parsed && Array.isArray(parsed.members) && parsed.projects && typeof parsed.projects === "object") {
          initial = hydrateMissingProjects(parsed, org)
        }
      }
    } catch {
      /* ignore corrupt storage */
    }
  }

  const resolved = initial ?? createSeedAdminDirectory(org)
  memoryCache.set(org.slug, resolved)
  return resolved
}

function writePersisted(orgSlug: string, next: AdminDirectoryState): void {
  memoryCache.set(orgSlug, next)
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(`${STORAGE_PREFIX}${orgSlug}`, JSON.stringify(next))
    } catch {
      /* ignore storage quota */
    }
  }
  notify(orgSlug)
}

function getServerSnapshot(org: Company): AdminDirectoryState {
  const key = `${org.slug}:${org.projects.map((p) => p.id).join(",")}`
  const cached = serverCache.get(key)
  if (cached) return cached
  const seed = createSeedAdminDirectory(org)
  serverCache.set(key, seed)
  return seed
}

export function subscribeAdminDirectory(orgSlug: string, listener: () => void): () => void {
  let set = listeners.get(orgSlug)
  if (!set) {
    set = new Set()
    listeners.set(orgSlug, set)
  }
  set.add(listener)
  return () => {
    set?.delete(listener)
  }
}

export function useAdminDirectory(org: Company): AdminDirectoryState {
  return React.useSyncExternalStore(
    React.useCallback((cb) => subscribeAdminDirectory(org.slug, cb), [org.slug]),
    () => readPersisted(org),
    () => getServerSnapshot(org),
  )
}

export function resetAdminDirectoryStoreForTests(orgSlug?: string): void {
  if (orgSlug) {
    memoryCache.delete(orgSlug)
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(`${STORAGE_PREFIX}${orgSlug}`)
      } catch {
        /* ignore */
      }
    }
    notify(orgSlug)
    return
  }
  memoryCache.clear()
  serverCache.clear()
}

export function countActiveOrgAdmins(members: readonly AdminMemberRecord[]): number {
  return members.filter((m) => m.role === "org_admin" && m.status === "active").length
}

export function inviteTeammate(
  org: Company,
  input: {
    name: string
    email: string
    title?: string
    role: MemberRole
    assignedProjectIds: string[]
  },
): { ok: true; member: AdminMemberRecord } | { ok: false; error: string } {
  const name = input.name.trim()
  const email = input.email.trim().toLowerCase()
  if (!name) return { ok: false, error: "Enter the teammate's full name." }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Enter a valid work email address." }
  }

  const current = readPersisted(org)
  if (current.members.some((m) => m.email.toLowerCase() === email)) {
    return { ok: false, error: "A teammate with this email is already in the workspace." }
  }

  const nowIso = new Date().toISOString()
  const member: AdminMemberRecord = {
    id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    email,
    title: input.title?.trim() || (input.role === "org_admin" ? "Org Admin" : "Project Member"),
    role: input.role,
    status: "pending",
    assignedProjectIds:
      input.role === "org_admin" ? org.projects.map((p) => p.id) : Array.from(new Set(input.assignedProjectIds)),
    lastActiveAt: "",
    invitedAt: nowIso,
  }

  writePersisted(org.slug, {
    ...current,
    members: [member, ...current.members],
  })
  return { ok: true, member }
}

export function updateMemberRole(
  org: Company,
  memberId: string,
  nextRole: MemberRole,
): { ok: true; member: AdminMemberRecord } | { ok: false; error: string } {
  const current = readPersisted(org)
  const target = current.members.find((m) => m.id === memberId)
  if (!target) return { ok: false, error: "Member not found." }
  if (target.role === nextRole) return { ok: true, member: target }

  if (
    target.role === "org_admin" &&
    nextRole === "member" &&
    target.status === "active" &&
    countActiveOrgAdmins(current.members) <= 1
  ) {
    return {
      ok: false,
      error: "Cannot demote the last active Org Admin. Assign another Org Admin first.",
    }
  }

  const updated: AdminMemberRecord = {
    ...target,
    role: nextRole,
    assignedProjectIds:
      nextRole === "org_admin" ? org.projects.map((p) => p.id) : target.assignedProjectIds,
  }

  writePersisted(org.slug, {
    ...current,
    members: current.members.map((m) => (m.id === memberId ? updated : m)),
  })
  return { ok: true, member: updated }
}

export function toggleMemberProjectAccess(
  org: Company,
  memberId: string,
  projectId: string,
): AdminMemberRecord | null {
  const current = readPersisted(org)
  const target = current.members.find((m) => m.id === memberId)
  if (!target) return null

  const has = target.assignedProjectIds.includes(projectId)
  const nextIds = has
    ? target.assignedProjectIds.filter((id) => id !== projectId)
    : [...target.assignedProjectIds, projectId]

  const updated: AdminMemberRecord = {
    ...target,
    assignedProjectIds: nextIds,
  }

  writePersisted(org.slug, {
    ...current,
    members: current.members.map((m) => (m.id === memberId ? updated : m)),
  })
  return updated
}

export function revokeMemberAccess(
  org: Company,
  memberId: string,
  reason?: string,
): { ok: true; member: AdminMemberRecord } | { ok: false; error: string } {
  const current = readPersisted(org)
  const target = current.members.find((m) => m.id === memberId)
  if (!target) return { ok: false, error: "Member not found." }

  if (
    target.role === "org_admin" &&
    target.status === "active" &&
    countActiveOrgAdmins(current.members) <= 1
  ) {
    return {
      ok: false,
      error: "Cannot revoke the last active Org Admin. Promote another Org Admin first.",
    }
  }

  const updated: AdminMemberRecord = {
    ...target,
    status: "revoked",
    assignedProjectIds: [],
    revokedReason:
      reason?.trim() ||
      "Access revoked by Org Admin. Any pending GO approvals assigned to this teammate are flagged as Approver revoked.",
  }

  writePersisted(org.slug, {
    ...current,
    members: current.members.map((m) => (m.id === memberId ? updated : m)),
  })
  return { ok: true, member: updated }
}

export function restoreMemberAccess(
  org: Company,
  memberId: string,
): { ok: true; member: AdminMemberRecord } | { ok: false; error: string } {
  const current = readPersisted(org)
  const target = current.members.find((m) => m.id === memberId)
  if (!target) return { ok: false, error: "Member not found." }

  const updated: AdminMemberRecord = {
    ...target,
    status: "active",
    revokedReason: undefined,
    assignedProjectIds:
      target.role === "org_admin"
        ? org.projects.map((p) => p.id)
        : target.assignedProjectIds.length > 0
          ? target.assignedProjectIds
          : org.projects[0]
            ? [org.projects[0].id]
            : [],
    lastActiveAt: new Date().toISOString(),
  }

  writePersisted(org.slug, {
    ...current,
    members: current.members.map((m) => (m.id === memberId ? updated : m)),
  })
  return { ok: true, member: updated }
}

export function toggleProjectAgentGrant(
  org: Company,
  projectId: string,
  agentId: AgentId,
): ProjectGovernanceRecord | null {
  const current = readPersisted(org)
  const record = current.projects[projectId]
  if (!record) return null

  const nextGrants = record.agentGrants.map((g) =>
    g.agentId === agentId ? { ...g, canRun: !g.canRun } : g,
  )
  const updated: ProjectGovernanceRecord = {
    ...record,
    agentGrants: nextGrants,
    updatedAt: new Date().toISOString(),
  }

  writePersisted(org.slug, {
    ...current,
    projects: {
      ...current.projects,
      [projectId]: updated,
    },
  })
  return updated
}

export function setProjectArchived(
  org: Company,
  projectId: string,
  archived: boolean,
): ProjectGovernanceRecord | null {
  const current = readPersisted(org)
  const record = current.projects[projectId]
  if (!record) return null

  const updated: ProjectGovernanceRecord = {
    ...record,
    status: archived ? "archived" : "active",
    updatedAt: new Date().toISOString(),
  }

  writePersisted(org.slug, {
    ...current,
    projects: {
      ...current.projects,
      [projectId]: updated,
    },
  })
  return updated
}

export function filterAndSortPeople(
  members: readonly AdminMemberRecord[],
  opts: {
    role: "all" | MemberRole
    status: "all" | MemberStatus
    query: string
    sortBy: PeopleSortKey
  },
): AdminMemberRecord[] {
  const q = opts.query.trim().toLowerCase()
  const filtered = members.filter((m) => {
    if (opts.role !== "all" && m.role !== opts.role) return false
    if (opts.status !== "all" && m.status !== opts.status) return false
    if (q) {
      const hay = `${m.name} ${m.email} ${m.title} ${m.role} ${m.status}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })

  const statusRank: Record<MemberStatus, number> = { active: 0, pending: 1, revoked: 2 }
  return [...filtered].sort((a, b) => {
    if (opts.sortBy === "role") {
      if (a.role !== b.role) return a.role === "org_admin" ? -1 : 1
      return a.name.localeCompare(b.name)
    }
    if (opts.sortBy === "status") {
      if (a.status !== b.status) return statusRank[a.status] - statusRank[b.status]
      return a.name.localeCompare(b.name)
    }
    return a.name.localeCompare(b.name)
  })
}

export type EnrichedProjectItem = {
  id: string
  slug: string
  name: string
  governance: ProjectGovernanceRecord
  memberCount: number
  grantedAgentsCount: number
}

export function buildEnrichedProjects(
  org: Company,
  state: AdminDirectoryState,
): EnrichedProjectItem[] {
  return org.projects.map((p, idx) => {
    const governance: ProjectGovernanceRecord = state.projects[p.id] ?? {
      projectId: p.id,
      status: "active",
      description: `Isolated project workspace for ${p.name}.`,
      agentGrants: buildDefaultGrants(idx),
      updatedAt: "2026-12-17T11:00:00Z",
    }
    const memberCount = state.members.filter(
      (m) =>
        m.status !== "revoked" &&
        (m.role === "org_admin" || m.assignedProjectIds.includes(p.id)),
    ).length
    const grantedAgentsCount = governance.agentGrants.filter((g) => g.canRun).length
    return {
      id: p.id,
      slug: p.slug,
      name: p.name,
      governance,
      memberCount,
      grantedAgentsCount,
    }
  })
}

export function filterAndSortProjects(
  items: readonly EnrichedProjectItem[],
  opts: {
    status: "all" | ProjectGovernanceStatus
    query: string
    sortBy: ProjectsSortKey
  },
): EnrichedProjectItem[] {
  const q = opts.query.trim().toLowerCase()
  const filtered = items.filter((item) => {
    if (opts.status !== "all" && item.governance.status !== opts.status) return false
    if (q) {
      const hay = `${item.name} ${item.slug} ${item.governance.description}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })

  return [...filtered].sort((a, b) => {
    if (opts.sortBy === "grants_desc") {
      if (b.grantedAgentsCount !== a.grantedAgentsCount) {
        return b.grantedAgentsCount - a.grantedAgentsCount
      }
      return a.name.localeCompare(b.name)
    }
    if (opts.sortBy === "members_desc") {
      if (b.memberCount !== a.memberCount) return b.memberCount - a.memberCount
      return a.name.localeCompare(b.name)
    }
    return a.name.localeCompare(b.name)
  })
}
