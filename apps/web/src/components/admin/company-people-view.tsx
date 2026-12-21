"use client"

import * as React from "react"
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  ArrowUpRightIcon,
  CheckCircle2Icon,
  CheckIcon,
  FolderKanbanIcon,
  MailIcon,
  RotateCcwIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  UserPlusIcon,
  UsersIcon,
  UserXIcon,
  XIcon,
} from "lucide-react"
import type { Company } from "../../lib/entry-path"
import { clearPinScreenContext, publishPinScreenContext } from "../../lib/pin-widget"
import { cn } from "../../lib/utils"
import {
  ListFilterPopover,
  ListPaginationBar,
  ListSearchInput,
  ListSortPopover,
  type ListFilterGroup,
} from "../shell/list-controls"
import { ResizableSplitPane } from "../shell/resizable-split-pane"
import {
  countActiveOrgAdmins,
  filterAndSortPeople,
  inviteTeammate,
  PEOPLE_PAGE_SIZE,
  restoreMemberAccess,
  revokeMemberAccess,
  toggleMemberProjectAccess,
  updateMemberRole,
  useAdminDirectory,
  type AdminMemberRecord,
  type MemberRole,
  type MemberStatus,
  type PeopleSortKey,
} from "./admin-directory-store"

const PEOPLE_ROLE_OPTIONS: ReadonlyArray<{ value: MemberRole; label: string }> = [
  { value: "org_admin", label: "Org Admin" },
  { value: "member", label: "Member" },
]

const PEOPLE_STATUS_OPTIONS: ReadonlyArray<{ value: MemberStatus; label: string }> = [
  { value: "active", label: "Active" },
  { value: "pending", label: "Pending invite" },
  { value: "revoked", label: "Access revoked" },
]

const PEOPLE_TABS: ReadonlyArray<{ id: "all" | MemberStatus; label: string }> = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "pending", label: "Pending" },
  { id: "revoked", label: "Revoked" },
]

const PEOPLE_SORT_OPTIONS = [
  { value: "name_asc", label: "Name A–Z" },
  { value: "role", label: "Role" },
  { value: "status", label: "Status" },
] as const

function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return "?"
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase()
}

function statusBadge(status: MemberStatus): { label: string; dot: string; badge: string } {
  if (status === "active") {
    return {
      label: "Active",
      dot: "bg-emerald-500",
      badge: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
    }
  }
  if (status === "pending") {
    return {
      label: "Pending invite",
      dot: "bg-amber-500",
      badge: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
    }
  }
  return {
    label: "Access revoked",
    dot: "bg-destructive",
    badge: "bg-danger-soft text-destructive",
  }
}

function formatShortDate(iso: string): string {
  if (!iso) return "Not yet signed in"
  const ms = Date.parse(iso)
  if (Number.isNaN(ms)) return iso
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(ms))
}

export function CompanyPeopleView({
  org,
  onNavigateCompany,
}: {
  org: Company
  onNavigateCompany?: (href: string) => void
}) {
  const isAdmin = org.canCreate
  const state = useAdminDirectory(org)

  const [roleFilters, setRoleFilters] = React.useState<MemberRole[]>([])
  const [statusFilters, setStatusFilters] = React.useState<MemberStatus[]>([])
  const [sortBy, setSortBy] = React.useState<PeopleSortKey>("name_asc")
  const [query, setQuery] = React.useState("")
  const [visibleLimit, setVisibleLimit] = React.useState(PEOPLE_PAGE_SIZE)
  const [selectedId, setSelectedId] = React.useState<string | null>(state.members[0]?.id ?? null)
  const [mobilePane, setMobilePane] = React.useState<"list" | "detail">("list")
  const [notice, setNotice] = React.useState<{ tone: "info" | "error"; text: string } | null>(null)

  // Invite modal state
  const [inviteOpen, setInviteOpen] = React.useState(false)
  const [inviteName, setInviteName] = React.useState("")
  const [inviteEmail, setInviteEmail] = React.useState("")
  const [inviteTitle, setInviteTitle] = React.useState("")
  const [inviteRole, setInviteRole] = React.useState<MemberRole>("member")
  const [inviteProjects, setInviteProjects] = React.useState<string[]>(() =>
    org.projects[0] ? [org.projects[0].id] : [],
  )
  const [inviteError, setInviteError] = React.useState<string | null>(null)

  // Revoke confirmation modal state
  const [confirmRevokeMember, setConfirmRevokeMember] = React.useState<AdminMemberRecord | null>(null)

  const toggleRoleFilter = React.useCallback((role: MemberRole) => {
    setRoleFilters((prev) => (prev.includes(role) ? prev.filter((item) => item !== role) : [...prev, role]))
    setVisibleLimit(PEOPLE_PAGE_SIZE)
  }, [])

  const toggleStatusFilter = React.useCallback((status: MemberStatus) => {
    setStatusFilters((prev) =>
      prev.includes(status) ? prev.filter((item) => item !== status) : [...prev, status],
    )
    setVisibleLimit(PEOPLE_PAGE_SIZE)
  }, [])

  const resetPeopleFilters = React.useCallback(() => {
    setRoleFilters([])
    setStatusFilters([])
    setQuery("")
    setVisibleLimit(PEOPLE_PAGE_SIZE)
  }, [])

  const filteredMembers = React.useMemo(() => {
    const base = filterAndSortPeople(state.members, {
      role: "all",
      status: "all",
      query,
      sortBy,
    })
    return base.filter((member) => {
      if (roleFilters.length > 0 && !roleFilters.includes(member.role)) return false
      if (statusFilters.length > 0 && !statusFilters.includes(member.status)) return false
      return true
    })
  }, [state.members, roleFilters, statusFilters, query, sortBy])

  const visibleMembers = React.useMemo(
    () => filteredMembers.slice(0, visibleLimit),
    [filteredMembers, visibleLimit],
  )

  const selectedMember = React.useMemo(() => {
    if (selectedId) {
      const inFiltered = filteredMembers.find((m) => m.id === selectedId)
      if (inFiltered) return inFiltered
    }
    return filteredMembers[0] ?? state.members[0] ?? null
  }, [filteredMembers, selectedId, state.members])

  const counts = React.useMemo(() => {
    let active = 0
    let pending = 0
    let revoked = 0
    let orgAdmins = 0
    for (const m of state.members) {
      if (m.status === "active") active += 1
      else if (m.status === "pending") pending += 1
      else revoked += 1
      if (m.role === "org_admin") orgAdmins += 1
    }
    return {
      active,
      pending,
      revoked,
      admins: countActiveOrgAdmins(state.members),
      orgAdminRoles: orgAdmins,
      memberRoles: state.members.length - orgAdmins,
    }
  }, [state.members])

  const memberFilterGroups = React.useMemo<ListFilterGroup[]>(
    () => [
      {
        id: "role",
        label: "Role",
        value: "all",
        multi: true,
        selectedValues: roleFilters,
        onToggleValue: (value) => toggleRoleFilter(value as MemberRole),
        onClearGroup: () => {
          setRoleFilters([])
          setVisibleLimit(PEOPLE_PAGE_SIZE)
        },
        options: PEOPLE_ROLE_OPTIONS.map((role) => ({
          value: role.value,
          label: role.label,
          count: role.value === "org_admin" ? counts.orgAdminRoles : counts.memberRoles,
        })),
      },
      {
        id: "status",
        label: "Status",
        value: "all",
        multi: true,
        selectedValues: statusFilters,
        onToggleValue: (value) => toggleStatusFilter(value as MemberStatus),
        onClearGroup: () => {
          setStatusFilters([])
          setVisibleLimit(PEOPLE_PAGE_SIZE)
        },
        options: PEOPLE_STATUS_OPTIONS.map((status) => ({
          value: status.value,
          label: status.label,
          count: counts[status.value],
        })),
      },
    ],
    [roleFilters, statusFilters, counts, toggleRoleFilter, toggleStatusFilter],
  )

  const activePeopleFilterCount = roleFilters.length + statusFilters.length

  React.useEffect(() => {
    publishPinScreenContext({
      section: "People",
      tab: selectedMember ? `${selectedMember.role === "org_admin" ? "Org Admin" : "Member"} · ${statusBadge(selectedMember.status).label}` : "Directory",
      entityId: selectedMember?.id,
      entityTitle: selectedMember?.name,
      summary: selectedMember
        ? `${selectedMember.name} (${selectedMember.email}) — ${selectedMember.title}. ${selectedMember.revokedReason ?? `${selectedMember.role === "org_admin" ? "All projects" : `${selectedMember.assignedProjectIds.length} assigned projects`}.`}`
        : `${counts.active} active, ${counts.pending} pending, ${counts.revoked} revoked teammates.`,
      highlights: selectedMember
        ? [
            selectedMember.role === "org_admin" ? "Org Admin" : "Project Member",
            statusBadge(selectedMember.status).label,
          ]
        : [`${state.members.length} members`],
    })
    return () => clearPinScreenContext()
  }, [selectedMember, counts.active, counts.pending, counts.revoked, state.members.length])

  React.useEffect(() => {
    if (!inviteOpen && !confirmRevokeMember) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setInviteOpen(false)
        setConfirmRevokeMember(null)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [inviteOpen, confirmRevokeMember])

  const handleInviteSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!isAdmin) return
    const res = inviteTeammate(org, {
      name: inviteName,
      email: inviteEmail,
      title: inviteTitle,
      role: inviteRole,
      assignedProjectIds: inviteProjects,
    })
    if (!res.ok) {
      setInviteError(res.error)
      return
    }
    setInviteOpen(false)
    setInviteName("")
    setInviteEmail("")
    setInviteTitle("")
    setInviteRole("member")
    setInviteError(null)
    setSelectedId(res.member.id)
    setNotice({ tone: "info", text: `Invitation sent to ${res.member.name} (${res.member.email}).` })
  }

  const handleRoleChange = (member: AdminMemberRecord, nextRole: MemberRole) => {
    if (!isAdmin) return
    const res = updateMemberRole(org, member.id, nextRole)
    if (!res.ok) {
      setNotice({ tone: "error", text: res.error })
      return
    }
    setNotice({
      tone: "info",
      text: `${member.name} is now ${nextRole === "org_admin" ? "an Org Admin" : "a Project Member"}.`,
    })
  }

  const handleConfirmRevoke = () => {
    if (!isAdmin || !confirmRevokeMember) return
    const target = confirmRevokeMember
    const res = revokeMemberAccess(org, target.id)
    setConfirmRevokeMember(null)
    if (!res.ok) {
      setNotice({ tone: "error", text: res.error })
      return
    }
    setNotice({
      tone: "info",
      text: `Revoked access for ${target.name}. Pending GO approvals assigned to them are now flagged as Approver revoked.`,
    })
  }

  const handleRestore = (member: AdminMemberRecord) => {
    if (!isAdmin) return
    const res = restoreMemberAccess(org, member.id)
    if (!res.ok) {
      setNotice({ tone: "error", text: res.error })
      return
    }
    setNotice({ tone: "info", text: `Restored workspace access for ${member.name}.` })
  }

  const handleToggleProject = (member: AdminMemberRecord, projectId: string) => {
    if (!isAdmin || member.role === "org_admin" || member.status === "revoked") return
    toggleMemberProjectAccess(org, member.id, projectId)
  }

  const leftPane = (
    <div
      data-testid="people-list-pane"
      className={cn(
        "flex h-full min-h-0 flex-col bg-card",
        mobilePane === "detail" ? "hidden lg:flex" : "flex",
      )}
    >
      <div className="flex-1 overflow-y-auto overscroll-contain divide-y divide-border/75">
        {visibleMembers.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <p className="text-[13.5px] font-medium text-foreground">No teammates match this filter</p>
            <p className="mt-1 text-[12px] text-muted-foreground">
              Adjust your search, role, or status filters to view more members.
            </p>
          </div>
        ) : (
          visibleMembers.map((member) => {
            const isSelected = selectedMember?.id === member.id
            const sMeta = statusBadge(member.status)
            const projSummary =
              member.status === "revoked"
                ? "No active projects"
                : member.role === "org_admin"
                  ? `All projects (${org.projects.length})`
                  : `${member.assignedProjectIds.length} ${member.assignedProjectIds.length === 1 ? "project" : "projects"}`
            return (
              <button
                key={member.id}
                type="button"
                data-testid={`person-row-${member.id}`}
                onClick={() => {
                  setSelectedId(member.id)
                  setMobilePane("detail")
                }}
                className={cn(
                  "flex w-full cursor-pointer items-start gap-3 px-4 py-3.5 text-left transition-colors outline-none focus-visible:bg-muted/70",
                  isSelected
                    ? "bg-primary-soft/35 shadow-[inset_2px_0_0_0_var(--primary)]"
                    : "hover:bg-muted/45",
                )}
              >
                <span
                  className={cn(
                    "grid size-9 shrink-0 place-items-center rounded-full border text-[12px] font-semibold",
                    member.status === "revoked"
                      ? "border-destructive/30 bg-danger-soft/60 text-destructive"
                      : "border-border-strong/75 bg-muted/60 text-foreground",
                  )}
                  aria-hidden="true"
                >
                  {initialsFor(member.name)}
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="truncate text-[13.5px] font-semibold text-foreground">
                      {member.name}
                    </span>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium",
                        sMeta.badge,
                      )}
                    >
                      <span className={cn("size-1.5 rounded-full", sMeta.dot)} aria-hidden="true" />
                      {sMeta.label}
                    </span>
                  </div>

                  <p className="mt-0.5 truncate text-[12px] text-muted-foreground">{member.email}</p>

                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span className="rounded bg-muted px-1.5 py-0.5 font-medium text-foreground/85">
                      {member.role === "org_admin" ? "Org Admin" : "Member"}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{projSummary}</span>
                  </div>
                </div>
              </button>
            )
          })
        )}
      </div>

      <ListPaginationBar
        total={filteredMembers.length}
        shown={visibleMembers.length}
        pageSize={PEOPLE_PAGE_SIZE}
        itemLabel="teammates"
        testId="people-pagination"
        onLoadMore={() => setVisibleLimit((n) => n + PEOPLE_PAGE_SIZE)}
      />
    </div>
  )

  const rightPane = (
    <div
      data-testid="people-detail-pane"
      className={cn(
        "flex h-full min-h-0 flex-col bg-muted/20",
        mobilePane === "list" ? "hidden lg:flex" : "flex",
      )}
    >
      {selectedMember ? (
        <div className="flex-1 overflow-y-auto overscroll-contain p-5">
          <div className="mx-auto max-w-2xl space-y-5">
            <button
              type="button"
              onClick={() => setMobilePane("list")}
              className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-muted-foreground hover:text-foreground lg:hidden"
            >
              <ArrowLeftIcon className="size-3.5" aria-hidden="true" />
              Back to directory
            </button>

            {/* Profile Summary Card */}
            <section className="rounded-xl border border-border-strong/75 bg-card p-5 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3.5">
                  <span
                    className={cn(
                      "grid size-11 shrink-0 place-items-center rounded-full border text-[14px] font-semibold",
                      selectedMember.status === "revoked"
                        ? "border-destructive/30 bg-danger-soft/60 text-destructive"
                        : "border-border-strong/80 bg-muted/60 text-foreground",
                    )}
                    aria-hidden="true"
                  >
                    {initialsFor(selectedMember.name)}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-[16px] font-semibold tracking-tight text-foreground">
                        {selectedMember.name}
                      </h2>
                      <span
                        data-testid="selected-member-status"
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium",
                          statusBadge(selectedMember.status).badge,
                        )}
                      >
                        <span
                          className={cn("size-1.5 rounded-full", statusBadge(selectedMember.status).dot)}
                          aria-hidden="true"
                        />
                        {statusBadge(selectedMember.status).label}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[12.5px] text-muted-foreground">
                      {selectedMember.title} · {selectedMember.email}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 border-t border-border/75 pt-4 text-[12px] sm:grid-cols-2">
                <div>
                  <div className="text-[11px] font-medium text-muted-foreground">Invited</div>
                  <div className="mt-0.5 font-medium text-foreground">
                    {formatShortDate(selectedMember.invitedAt)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-muted-foreground">Last active</div>
                  <div className="mt-0.5 font-medium text-foreground">
                    {formatShortDate(selectedMember.lastActiveAt)}
                  </div>
                </div>
              </div>

              {selectedMember.status === "revoked" && (
                <div
                  data-testid="revoked-member-banner"
                  className="mt-4 flex flex-col gap-2.5 rounded-lg border border-destructive/30 bg-danger-soft/65 px-3.5 py-3 text-[12px] text-destructive"
                >
                  <div className="flex items-start gap-2">
                    <ShieldAlertIcon className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="font-semibold">Access revoked · Pending GO approvals flagged</p>
                      <p className="mt-0.5 text-destructive/90">
                        {selectedMember.revokedReason ||
                          "Pending GO approvals assigned to this teammate are flagged as Approver revoked for Org Admin override or reassignment."}
                      </p>
                    </div>
                  </div>
                  {onNavigateCompany && (
                    <div>
                      <button
                        type="button"
                        onClick={() => onNavigateCompany(`/${org.slug}?tasks=mine`)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-destructive/35 bg-card px-2.5 py-1 text-[11.5px] font-semibold text-destructive transition-colors hover:bg-danger-soft"
                      >
                        Review in Approvals &amp; Tasks
                        <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Role & Governance Authority */}
            <section className="rounded-xl border border-border-strong/75 bg-card p-5 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-[13.5px] font-semibold text-foreground">Workspace role</h3>
                  <p className="mt-0.5 text-[12px] text-muted-foreground">
                    Org Admins hold universal override authority over Approvals, Runs, Connectors, and Agents.
                  </p>
                </div>
              </div>

              <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {(
                  [
                    {
                      id: "org_admin",
                      label: "Org Admin",
                      desc: "Full access to all projects, Agents, Connectors, Company Brain, and GO override.",
                    },
                    {
                      id: "member",
                      label: "Project Member",
                      desc: "Scoped to assigned projects. Can view assigned assets and approve project GO gates.",
                    },
                  ] as const
                ).map((opt) => {
                  const active = selectedMember.role === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`member-role-btn-${opt.id}`}
                      disabled={!isAdmin || selectedMember.status === "revoked"}
                      onClick={() => handleRoleChange(selectedMember, opt.id)}
                      className={cn(
                        "flex flex-col items-start gap-1 rounded-xl border p-3.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary/35",
                        active
                          ? "border-foreground bg-muted/45"
                          : "border-border-strong/75 bg-card hover:bg-muted/25",
                        (!isAdmin || selectedMember.status === "revoked") && "cursor-not-allowed opacity-60",
                      )}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-[13px] font-semibold text-foreground">{opt.label}</span>
                        {active && <CheckIcon className="size-3.5 text-foreground" strokeWidth={2.2} aria-hidden="true" />}
                      </div>
                      <p className="text-[11.5px] leading-relaxed text-muted-foreground">{opt.desc}</p>
                    </button>
                  )
                })}
              </div>
            </section>

            {/* Assigned Projects */}
            <section className="rounded-xl border border-border-strong/75 bg-card p-5 shadow-xs">
              <div className="flex items-center gap-2">
                <FolderKanbanIcon className="size-4 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                <h3 className="text-[13.5px] font-semibold text-foreground">Assigned projects</h3>
              </div>
              <p className="mt-0.5 text-[12px] text-muted-foreground">
                Controls which projects this member can view in Company Assets, Approvals, and workspace navigation.
              </p>

              {selectedMember.role === "org_admin" ? (
                <div className="mt-3.5 flex items-center gap-2 rounded-lg border border-border bg-muted/35 px-3.5 py-2.5 text-[12px] text-foreground/85">
                  <ShieldCheckIcon className="size-4 shrink-0 text-emerald-600" strokeWidth={1.75} aria-hidden="true" />
                  <span>
                    Org Admins automatically have access to all {org.projects.length} company{" "}
                    {org.projects.length === 1 ? "project" : "projects"}.
                  </span>
                </div>
              ) : org.projects.length === 0 ? (
                <p className="mt-3 text-[12px] text-muted-foreground">No projects created in this workspace yet.</p>
              ) : (
                <ul className="mt-3.5 divide-y divide-border/75 rounded-lg border border-border-strong/70">
                  {org.projects.map((proj) => {
                    const checked = selectedMember.assignedProjectIds.includes(proj.id)
                    return (
                      <li key={proj.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                        <label
                          htmlFor={`member-proj-${selectedMember.id}-${proj.id}`}
                          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5"
                        >
                          <input
                            id={`member-proj-${selectedMember.id}-${proj.id}`}
                            type="checkbox"
                            data-testid={`member-project-checkbox-${proj.id}`}
                            checked={checked}
                            disabled={!isAdmin || selectedMember.status === "revoked"}
                            onChange={() => handleToggleProject(selectedMember, proj.id)}
                            className="size-4 rounded border-border-strong accent-foreground"
                          />
                          <div className="min-w-0">
                            <div className="truncate text-[13px] font-medium text-foreground">{proj.name}</div>
                            <div className="font-mono text-[11px] text-muted-foreground">
                              /{org.slug}/{proj.slug}
                            </div>
                          </div>
                        </label>
                        <span className="shrink-0 text-[11px] font-medium text-muted-foreground">
                          {checked ? "Assigned" : "No access"}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>

            {/* Access Lifecycle Controls */}
            {isAdmin && (
              <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-strong/75 bg-card px-5 py-4 shadow-xs">
                <div className="min-w-0">
                  <h3 className="text-[13px] font-semibold text-foreground">Access control</h3>
                  <p className="mt-0.5 text-[12px] text-muted-foreground">
                    {selectedMember.status === "revoked"
                      ? "Restore access to re-enable project visibility and GO approvals."
                      : "Revoking access immediately removes workspace entry and flags pending GO approvals."}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {selectedMember.status === "pending" && (
                    <button
                      type="button"
                      data-testid="resend-invite-btn"
                      onClick={() =>
                        setNotice({
                          tone: "info",
                          text: `Resent workspace invitation to ${selectedMember.email}.`,
                        })
                      }
                      className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] font-medium text-foreground transition-colors hover:bg-muted"
                    >
                      <MailIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                      Resend invite
                    </button>
                  )}

                  {selectedMember.status === "revoked" ? (
                    <button
                      type="button"
                      data-testid="restore-access-btn"
                      onClick={() => handleRestore(selectedMember)}
                      className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg bg-foreground px-3.5 text-[12.5px] font-semibold text-background transition-opacity hover:opacity-90"
                    >
                      <RotateCcwIcon className="size-3.5" strokeWidth={1.85} aria-hidden="true" />
                      Restore access
                    </button>
                  ) : (
                    <button
                      type="button"
                      data-testid="revoke-access-btn"
                      onClick={() => setConfirmRevokeMember(selectedMember)}
                      className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg border border-destructive/40 bg-danger-soft/45 px-3 text-[12.5px] font-semibold text-destructive transition-colors hover:bg-danger-soft"
                    >
                      <UserXIcon className="size-3.5" strokeWidth={1.85} aria-hidden="true" />
                      Revoke access
                    </button>
                  )}
                </div>
              </section>
            )}
          </div>
        </div>
      ) : (
        <div className="grid flex-1 place-items-center p-8 text-center text-[13px] text-muted-foreground">
          Select a teammate to inspect roles and project access.
        </div>
      )}
    </div>
  )

  return (
    <section
      data-testid="company-people"
      className="flex h-full min-h-0 flex-col overflow-hidden bg-muted/30"
    >
      {/* Fixed Top Header: full-width flush white 2-row Buffer header */}
      <header className="w-full shrink-0 border-b border-border bg-card px-4 sm:px-6 pt-3 pb-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="grid size-7 shrink-0 place-items-center rounded-lg border border-border/80 bg-muted/45 text-foreground/75">
              <UsersIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
            </span>
            <h1 className="text-[18px] font-semibold tracking-tight text-foreground">People</h1>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11.5px] font-medium text-muted-foreground tabular-nums">
              {counts.active} active · {counts.pending} pending · {counts.revoked} revoked
            </span>
          </div>

          <div className="flex items-center gap-2">
            {isAdmin ? (
              <button
                type="button"
                data-testid="invite-teammate-btn"
                aria-label="Invite teammate"
                onClick={() => {
                  setInviteError(null)
                  setInviteOpen(true)
                }}
                className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3.5 text-[12.5px] font-semibold text-primary-foreground shadow-2xs transition-colors hover:bg-primary-hover"
              >
                <UserPlusIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
                Invite
              </button>
            ) : (
              <span className="rounded-md border border-border bg-muted/40 px-2.5 py-1 text-[11.5px] font-medium text-muted-foreground">
                View only · Member
              </span>
            )}
          </div>
        </div>

        {/* Row 2: underline status tabs + compact Search | Filter | Sort controls */}
        <div className="mt-2 flex flex-col gap-2 lg:flex-row lg:items-end lg:justify-between">
          <div role="tablist" aria-label="People status" className="flex shrink-0 items-center gap-4">
            {PEOPLE_TABS.map((tab) => {
              const active =
                tab.id === "all"
                  ? statusFilters.length === 0
                  : statusFilters.length === 1 && statusFilters[0] === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  data-testid={`people-tab-${tab.id}`}
                  aria-selected={active}
                  onClick={() => {
                    setStatusFilters(tab.id === "all" ? [] : [tab.id as MemberStatus])
                    setVisibleLimit(PEOPLE_PAGE_SIZE)
                  }}
                  className={cn(
                    "h-10 cursor-pointer border-b-2 bg-transparent px-0.5 text-[13px] font-semibold transition-colors outline-none focus-visible:border-primary",
                    active
                      ? "border-primary text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 pb-2 lg:justify-end">
            <ListSearchInput
              ariaLabel="Search teammates"
              testId="people-search-input"
              value={query}
              onChange={(v) => {
                setQuery(v)
                setVisibleLimit(PEOPLE_PAGE_SIZE)
              }}
              placeholder="Search by name, email, or title…"
              className="min-w-[200px] flex-1 sm:w-56 sm:flex-none"
            />
            <div data-testid="people-role-filter" className="inline-flex shrink-0">
              <div data-testid="people-status-filter" className="inline-flex shrink-0">
                <ListFilterPopover
                  groups={memberFilterGroups}
                  onChange={() => {}}
                  onReset={resetPeopleFilters}
                  onClearAll={resetPeopleFilters}
                  activeCount={activePeopleFilterCount}
                  align="right"
                  testId="people-filter-popover"
                />
              </div>
            </div>
            <div data-testid="people-sort-select" className="inline-flex shrink-0">
              <ListSortPopover
                value={sortBy}
                options={PEOPLE_SORT_OPTIONS}
                onChange={(v) => setSortBy(v as PeopleSortKey)}
                align="right"
                testId="people-sort-popover"
              />
            </div>
          </div>
        </div>

        {notice && (
          <div
            role={notice.tone === "error" ? "alert" : "status"}
            data-testid="people-notice"
            className={cn(
              "mt-2 flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-[12px]",
              notice.tone === "error"
                ? "border-destructive/30 bg-danger-soft/65 text-destructive"
                : "border-border-strong/75 bg-muted/40 text-foreground",
            )}
          >
            <span className="flex items-center gap-1.5">
              {notice.tone === "error" ? (
                <AlertTriangleIcon className="size-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
              ) : (
                <CheckCircle2Icon className="size-3.5 shrink-0 text-emerald-600" strokeWidth={1.85} aria-hidden="true" />
              )}
              {notice.text}
            </span>
            <button
              type="button"
              aria-label="Dismiss notice"
              onClick={() => setNotice(null)}
              className="cursor-pointer rounded p-0.5 text-muted-foreground hover:text-foreground"
            >
              <XIcon className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </header>

      {/* Split Workspace */}
      <div className="min-h-0 flex-1 overflow-hidden">
        <ResizableSplitPane
          storageKey="company-people"
          defaultLeftPercent={40}
          minLeftPx={300}
          minRightPx={360}
          disableLeftInnerScroll
          disableRightInnerScroll
          left={leftPane}
          right={rightPane}
        />
      </div>

      {/* Invite Teammate Modal */}
      {inviteOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Invite teammate"
          data-testid="invite-teammate-modal"
          className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-md rounded-2xl border border-border-strong bg-card p-5 shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold text-foreground">Invite teammate</h2>
              <button
                type="button"
                aria-label="Close invite modal"
                onClick={() => setInviteOpen(false)}
                className="grid size-7 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <XIcon className="size-4" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-1 text-[12px] text-muted-foreground">
              Org Admins hold universal override authority over Approvals, Runs, Connectors, and Agents.
            </p>

            <form onSubmit={handleInviteSubmit} className="mt-4 space-y-3.5">
              {inviteError && (
                <p role="alert" className="rounded-lg border border-destructive/30 bg-danger-soft/60 px-3 py-2 text-[12px] text-destructive">
                  {inviteError}
                </p>
              )}

              <div className="flex flex-col gap-1">
                <label htmlFor="invite-name" className="text-[12px] font-semibold text-foreground">
                  Full name
                </label>
                <input
                  id="invite-name"
                  data-testid="invite-name-input"
                  type="text"
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="e.g. Maya Lin"
                  className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/60 px-3 text-[13px] text-foreground outline-none focus:border-primary/60"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="invite-email" className="text-[12px] font-semibold text-foreground">
                  Work email
                </label>
                <input
                  id="invite-email"
                  data-testid="invite-email-input"
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder={`name@${org.slug}.ai`}
                  className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/60 px-3 text-[13px] text-foreground outline-none focus:border-primary/60"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="invite-title" className="text-[12px] font-semibold text-foreground">
                  Title (optional)
                </label>
                <input
                  id="invite-title"
                  type="text"
                  value={inviteTitle}
                  onChange={(e) => setInviteTitle(e.target.value)}
                  placeholder="e.g. Campaign Strategist"
                  className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/60 px-3 text-[13px] text-foreground outline-none focus:border-primary/60"
                />
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-[12px] font-semibold text-foreground">Role</span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { value: "member", label: "Project Member" },
                      { value: "org_admin", label: "Org Admin" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      data-testid={`invite-role-${opt.value}`}
                      onClick={() => setInviteRole(opt.value)}
                      className={cn(
                        "h-8.5 cursor-pointer rounded-lg border text-[12.5px] font-medium transition-colors",
                        inviteRole === opt.value
                          ? "border-foreground bg-muted/50 text-foreground"
                          : "border-border-strong/75 bg-card text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {inviteRole === "member" && org.projects.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-semibold text-foreground">Assigned projects</span>
                  <div className="max-h-32 space-y-1.5 overflow-y-auto rounded-lg border border-border-strong/70 p-2.5">
                    {org.projects.map((p) => {
                      const checked = inviteProjects.includes(p.id)
                      return (
                        <label key={p.id} className="flex cursor-pointer items-center gap-2 text-[12.5px] text-foreground">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setInviteProjects((prev) =>
                                prev.includes(p.id) ? prev.filter((id) => id !== p.id) : [...prev, p.id],
                              )
                            }
                            className="size-3.5 accent-foreground"
                          />
                          <span className="truncate">{p.name}</span>
                        </label>
                      )
                    })}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setInviteOpen(false)}
                  className="h-8.5 cursor-pointer rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] font-medium text-foreground hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid="invite-submit-btn"
                  className="h-8.5 cursor-pointer rounded-lg bg-primary px-4 text-[12.5px] font-semibold text-primary-foreground hover:bg-primary-hover"
                >
                  Send invite
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Revoke Access Safety Confirmation Modal */}
      {confirmRevokeMember && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm revoke access"
          data-testid="revoke-confirm-modal"
          className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-md rounded-2xl border border-border-strong bg-card p-5 shadow-xl">
            <div className="flex items-start gap-2.5">
              <ShieldAlertIcon className="mt-0.5 size-5 shrink-0 text-destructive" strokeWidth={1.85} aria-hidden="true" />
              <div>
                <h2 className="text-[15px] font-semibold text-foreground">
                  Revoke access for {confirmRevokeMember.name}?
                </h2>
                <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
                  Pending GO approvals assigned to this person will immediately flag as{" "}
                  <strong className="font-semibold text-foreground">Approver revoked</strong> so an Org Admin can approve on behalf or reassign.
                </p>
              </div>
            </div>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmRevokeMember(null)}
                className="h-8.5 cursor-pointer rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] font-medium text-foreground hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="confirm-revoke-btn"
                onClick={handleConfirmRevoke}
                className="h-8.5 cursor-pointer rounded-lg bg-destructive px-3.5 text-[12.5px] font-semibold text-white hover:opacity-90"
              >
                Revoke access
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
