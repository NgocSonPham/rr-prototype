import * as React from "react"
import type { Company } from "../../lib/entry-path"
import type {
  ApprovalTicket,
  ApprovalsTab,
  LiveInboxTaskRow,
  TicketAssignee,
} from "./approvals-types"

export type ApprovalsSortKey = "urgent" | "newest" | "oldest"

export const APPROVALS_PAGE_SIZE = 6

export const TEAM_ASSIGNEE_DIRECTORY: readonly TicketAssignee[] = [
  { id: "usr-sonny", name: "Sonny", role: "Org Admin", status: "active" },
  { id: "usr-linh", name: "Linh Pham", role: "Marketing Lead", status: "active" },
  { id: "usr-an", name: "An Nguyen", role: "Content Editor", status: "active" },
]

export function createInitialApprovalTickets(org: Company): ApprovalTicket[] {
  const firstProject = org.projects[0]
  const bookProjectId = firstProject?.id ?? null
  const bookProjectName = firstProject?.name ?? `${org.name} Book Launch`
  const bookProjectHref = firstProject ? `/${org.slug}/${firstProject.slug}` : undefined

  return [
    {
      id: "APR-2041",
      title: "Facebook Launch Post — Rule 1: The 3-Year Investing Rule",
      kind: "go_approval",
      status: "pending",
      projectId: bookProjectId,
      projectName: bookProjectName,
      projectHref: bookProjectHref,
      requestedBy: { kind: "agent", id: "inky", name: "Inky", versionLabel: "v2" },
      assignee: { id: "usr-linh", name: "Linh Pham", role: "Marketing Lead", status: "active" },
      createdAt: "2026-12-17T11:20:00Z",
      expiresAt: "2026-12-18T11:20:00Z",
      reason:
        "Tool content.publish requires explicit human GO approval before publishing to the Facebook Page.",
      linkedRunId: "run_02JINKY_WF",
      go: {
        tool: "content.publish",
        targetChannel: "Facebook Page · WorkOptional",
        runId: "run_02JINKY_WF",
        checkpointRef: "chk_fb_rule1_rev2",
        revision: 2,
        contentHash: "sha256:9f4e2a8c7b11",
        idempotencyKey: "go_workoptional_apr2041_r2",
      },
      artifact: {
        kind: "post",
        platform: "Facebook",
        accountName: "WorkOptional · Official Page",
        scheduledSlot: "Thu Dec 18 · 20:30 ICT",
        ctaUrl: "https://workoptional.com/chapter-1",
        visualSummary: "Clean typographic quote card: 'Rule 1: Never invest money you need in the next 3 years.'",
        body: [
          "Most first-time investors do not lose money because they pick bad companies.",
          "",
          "They lose money because life forces them to sell during a temporary drop.",
          "",
          "Rule 1 from The Ten Commandments of Investing is simple: keep any money you will need within the next 3 years out of volatile assets so you never become a forced seller.",
          "",
          "Read Chapter 1 free (link in first comment).",
        ].join("\n"),
      },
      auditTrail: [
        {
          id: "aud-2041-1",
          at: "2026-12-17T11:18:00Z",
          actor: "Ollie v1",
          action: "Brand voice check passed",
          note: "Zero guaranteed-return claims detected; calm editorial tone confirmed.",
        },
        {
          id: "aud-2041-2",
          at: "2026-12-17T11:20:00Z",
          actor: "Inky v2",
          action: "Submitted for GO approval",
          note: "Assigned to Linh Pham (Marketing Lead).",
        },
      ],
    },
    {
      id: "APR-2042",
      title: "Facebook Launch Video Script & Render (9:16 Explainer)",
      kind: "go_approval",
      status: "pending",
      projectId: bookProjectId,
      projectName: bookProjectName,
      projectHref: bookProjectHref,
      requestedBy: { kind: "agent", id: "inky", name: "Inky", versionLabel: "v2" },
      assignee: { id: "usr-minh", name: "Minh Tran", role: "Former Campaign Manager", status: "revoked" },
      createdAt: "2026-12-17T09:45:00Z",
      expiresAt: "2026-12-18T09:45:00Z",
      reason:
        "Video publish gate requires explicit human GO. Original approver Minh Tran no longer has workspace access.",
      linkedRunId: "run_01JINKY_LOOP",
      go: {
        tool: "video.render -> content.publish",
        targetChannel: "Facebook Reels & Instagram Reels",
        runId: "run_01JINKY_LOOP",
        checkpointRef: "chk_reel_10cs_rev1",
        revision: 1,
        contentHash: "sha256:4c8a91d0e3f2",
        idempotencyKey: "go_workoptional_apr2042_r1",
      },
      artifact: {
        kind: "video",
        filename: "workoptional-rule1-reel-9x16.mp4",
        aspectRatio: "9:16",
        duration: "0:42",
        caption: "The mistake that forces smart savers to sell at the bottom — explained in 42 seconds.",
        storyboardFrames: [
          {
            time: "0:00 – 0:08",
            visual: "Title card on light warm grid: 'The mistake that costs first-time investors.'",
            voiceover: "Most people think investing mistakes come from picking the wrong stock.",
          },
          {
            time: "0:08 – 0:21",
            visual: "Minimal timeline diagram comparing 1-year cash vs 5-year horizon.",
            voiceover: "In reality, the costliest mistake is investing cash you will need within three years.",
          },
          {
            time: "0:21 – 0:34",
            visual: "Chapter 1 page excerpt highlighting Rule 1 in crisp serif.",
            voiceover: "Rule 1 of The Ten Commandments of Investing protects your timeline first.",
          },
          {
            time: "0:34 – 0:42",
            visual: "Clean end slate: workoptional.com/chapter-1",
            voiceover: "Grab the first chapter free using the link below.",
          },
        ],
        scriptMarkdown: [
          "# 9:16 Launch Reel Script — Rule 1",
          "",
          "## Hook (0:00–0:08)",
          "- **Visual**: Clean typographic hook on light paper backdrop.",
          "- **Line**: Most people think investing mistakes come from picking the wrong stock.",
          "",
          "## Core Insight (0:08–0:34)",
          "- Show the 3-year cash buffer rule visually.",
          "- Never promise specific returns or guaranteed yields.",
          "",
          "## CTA (0:34–0:42)",
          "- Direct viewers cleanly to `workoptional.com/chapter-1`.",
        ].join("\n"),
      },
      auditTrail: [
        {
          id: "aud-2042-1",
          at: "2026-12-17T09:45:00Z",
          actor: "Inky v2",
          action: "Submitted video render for GO approval",
          note: "Assigned to Minh Tran.",
        },
        {
          id: "aud-2042-2",
          at: "2026-12-17T10:12:00Z",
          actor: "System · Access guard",
          action: "Assignee access revoked",
          note: "Minh Tran was removed from workspace permissions. Escalated to Org Admin.",
        },
      ],
    },
    {
      id: "APR-2043",
      title: "Warm Bulk-Order Follow-Up Email — Bao Nguyen (25 copies)",
      kind: "go_approval",
      status: "pending",
      projectId: null,
      projectName: "Company",
      requestedBy: { kind: "agent", id: "closer", name: "Cleo", versionLabel: "v1" },
      assignee: { id: "usr-sonny", name: "Sonny", role: "Org Admin", status: "active" },
      createdAt: "2026-12-17T12:25:00Z",
      expiresAt: "2026-12-18T12:25:00Z",
      reason:
        "Outbound sales follow-up drafted by Cleo after Coco handed off a verified 25-copy corporate inquiry.",
      linkedRunId: "run_07JCLEO_EMAIL",
      go: {
        tool: "email.send",
        targetChannel: "Email · hello@workoptional.com",
        runId: "run_07JCLEO_EMAIL",
        checkpointRef: "chk_cleo_bao_rev1",
        revision: 1,
        contentHash: "sha256:7d12f0b4a901",
        idempotencyKey: "go_workoptional_apr2043_r1",
      },
      artifact: {
        kind: "email",
        from: "Cleo via WorkOptional <hello@workoptional.com>",
        to: "Bao Nguyen <bao@startup.vn>",
        subject: "Re: 25 pre-order copies of The Ten Commandments of Investing",
        body: [
          "Hi Bao,",
          "",
          "Thanks for reaching out on workoptional.com about ordering 25 copies for your product and leadership team in Ho Chi Minh City.",
          "",
          "We can reserve a team bundle ahead of the January 5 pre-order window and include Chapter 1 PDFs right away so your managers can preview the framework this week.",
          "",
          "Would you prefer English hardcover editions, or should we hold a mix once the Vietnamese print schedule is finalized?",
        ].join("\n"),
        signature: "Best regards,\nWorkOptional Reader & Team Desk",
      },
      auditTrail: [
        {
          id: "aud-2043-1",
          at: "2026-12-17T12:19:00Z",
          actor: "Coco v1",
          action: "Handed off high-intent buyer to Cleo",
          note: "Captured 25-copy team inquiry from Website Widget.",
        },
        {
          id: "aud-2043-2",
          at: "2026-12-17T12:25:00Z",
          actor: "Cleo v1",
          action: "Drafted tailored follow-up for GO approval",
          note: "Verified founder profile and matched concise, practical tone.",
        },
      ],
    },
    {
      id: "APR-2044",
      title: "Daily Learning Digest — 2 Flagged Lessons (Inky & Coco)",
      kind: "brain_digest",
      status: "pending",
      projectId: null,
      projectName: "Company",
      requestedBy: { kind: "agent", id: "scout", name: "Scout", versionLabel: "v2" },
      assignee: { id: "usr-sonny", name: "Sonny", role: "Org Admin", status: "active" },
      createdAt: "2026-12-17T08:05:00Z",
      dueAt: "2026-12-18T08:00:00Z",
      reason:
        "Daily learning digest flagged 2 candidate lessons from recent runs. Nothing is saved to Agent Brain without human approval.",
      linkedRunId: "run_05JSCOUT_DIGEST",
      digestLessons: [
        {
          id: "dig-1",
          agentId: "inky",
          agentName: "Inky",
          title: "Open LinkedIn posts with one founder lesson",
          proposedRule:
            "For LinkedIn posts, open with one concise founder takeaway before linking the chapter or newsletter.",
          evidence: "From Run #48 · User edited 2 LinkedIn drafts to move the founder insight to line 1.",
          status: "pending",
        },
        {
          id: "dig-2",
          agentId: "coco",
          agentName: "Coco",
          title: "Include Vietnamese edition waitlist note on VN queries",
          proposedRule:
            "When a website visitor writes in Vietnamese, mention the Vietnamese edition waitlist right after the free chapter link.",
          evidence: "From Run #52 · 4 Vietnamese visitors asked about edition language on the Website Widget.",
          status: "pending",
        },
      ],
      auditTrail: [
        {
          id: "aud-2044-1",
          at: "2026-12-17T08:05:00Z",
          actor: "Daily Learning Digest",
          action: "Compiled 2 candidate lessons",
          note: "Zero automatic writes performed; awaiting human approval.",
        },
      ],
    },
    {
      id: "APR-2045",
      title: "LinkedIn Carousel Script — 5 Myths About Starting Late",
      kind: "go_approval",
      status: "pending",
      projectId: bookProjectId,
      projectName: bookProjectName,
      projectHref: bookProjectHref,
      requestedBy: { kind: "agent", id: "inky", name: "Inky", versionLabel: "v2" },
      assignee: { id: "usr-an", name: "An Nguyen", role: "Content Editor", status: "active" },
      createdAt: "2026-12-17T10:30:00Z",
      expiresAt: "2026-12-19T10:30:00Z",
      reason:
        "LinkedIn document carousel copy ready for editorial GO approval prior to Zip formatting.",
      linkedRunId: "run_09JZIP_FB",
      go: {
        tool: "content.publish",
        targetChannel: "LinkedIn · WorkOptional",
        runId: "run_09JZIP_FB",
        checkpointRef: "chk_li_myths_rev1",
        revision: 1,
        contentHash: "sha256:1b9d4c22e8a4",
        idempotencyKey: "go_workoptional_apr2045_r1",
      },
      artifact: {
        kind: "script",
        filename: "linkedin-5-myths-carousel.md",
        markdown: [
          "# Slide 1 — Cover",
          "**Starting at 35 is not late. Selling in panic is.**",
          "",
          "## Slide 2 — The Compounding Horizon",
          "- Consistency beats timing the exact market bottom.",
          "- Keep emergency cash in a separate 3-year bucket.",
          "",
          "## Slide 3 — Closing CTA",
          "- Download Chapter 1 free at `workoptional.com/chapter-1`.",
        ].join("\n"),
      },
      auditTrail: [
        {
          id: "aud-2045-1",
          at: "2026-12-17T10:30:00Z",
          actor: "Inky v2",
          action: "Submitted carousel script for GO approval",
          note: "Assigned to An Nguyen (Content Editor).",
        },
      ],
    },
    {
      id: "APR-2046",
      title: "Quote Card Graphic — Chapter 1 Typographic Cover",
      kind: "go_approval",
      status: "pending",
      projectId: bookProjectId,
      projectName: bookProjectName,
      projectHref: bookProjectHref,
      requestedBy: { kind: "agent", id: "inky", name: "Inky", versionLabel: "v2" },
      assignee: { id: "usr-linh", name: "Linh Pham", role: "Marketing Lead", status: "active" },
      createdAt: "2026-12-17T07:50:00Z",
      expiresAt: "2026-12-19T07:50:00Z",
      reason: "Brand visual card generated asynchronously requires final visual GO before scheduling.",
      linkedRunId: "run_02JINKY_WF",
      go: {
        tool: "media.publish",
        targetChannel: "Instagram Feed · WorkOptional",
        runId: "run_02JINKY_WF",
        checkpointRef: "chk_ig_quote_rev1",
        revision: 1,
        contentHash: "sha256:6e2f80a1c4d5",
        idempotencyKey: "go_workoptional_apr2046_r1",
      },
      artifact: {
        kind: "image",
        filename: "chapter1-rule1-quote-card.png",
        dimensions: "1200 × 1500 px",
        alt: "Minimal typographic quote card for Rule 1 of The Ten Commandments of Investing",
        caption: "Clean editorial cream card with monochrome serif typography and restrained crimson accent line.",
      },
      auditTrail: [
        {
          id: "aud-2046-1",
          at: "2026-12-17T07:50:00Z",
          actor: "Inky v2",
          action: "Uploaded rendered quote card for GO approval",
        },
      ],
    },
    {
      id: "APR-2047",
      title: "Week 1 Facebook & Instagram Calendar Slots (6 Posts)",
      kind: "go_approval",
      status: "pending",
      projectId: bookProjectId,
      projectName: bookProjectName,
      projectHref: bookProjectHref,
      requestedBy: { kind: "agent", id: "bea", name: "Bea", versionLabel: "v1" },
      assignee: { id: "usr-sonny", name: "Sonny", role: "Org Admin", status: "active" },
      createdAt: "2026-12-17T12:52:10Z",
      expiresAt: "2026-12-18T06:00:00Z",
      reason: "Bea verified 6h spacing across Vietnam & Singapore peak windows; awaiting GO to lock calendar slots.",
      linkedRunId: "run_03JBEA_GO",
      go: {
        tool: "schedule.write",
        targetChannel: "Facebook Page + Instagram Feed",
        runId: "run_03JBEA_GO",
        checkpointRef: "chk_bea_week1_rev1",
        revision: 1,
        contentHash: "sha256:3a7c18f9e0b2",
        idempotencyKey: "go_workoptional_apr2047_r1",
      },
      artifact: {
        kind: "script",
        filename: "week-1-publishing-slots.md",
        markdown: [
          "# Week 1 Publishing Windows (ICT)",
          "- **Thu Dec 18 · 20:30** — Facebook Launch Post (Rule 1)",
          "- **Fri Dec 19 · 09:30** — LinkedIn Founder Note",
          "- **Sat Dec 20 · 12:15** — Instagram Quote Card",
          "- **Mon Dec 22 · 20:30** — 9:16 Explainer Reel",
        ].join("\n"),
      },
      auditTrail: [
        {
          id: "aud-2047-1",
          at: "2026-12-17T12:52:10Z",
          actor: "Bea v1",
          action: "Paused at schedule.write GO gate",
          note: "Zero slot overlaps detected across 6 drafts.",
        },
      ],
    },
    {
      id: "APR-2048",
      title: "Verify Pre-order Landing Page FAQ & Vietnamese Waitlist Link",
      kind: "project_task",
      status: "pending",
      projectId: null,
      projectName: "Company",
      requestedBy: { kind: "agent", id: "chief", name: "Chief of Staff", versionLabel: "v1" },
      assignee: { id: "usr-sonny", name: "Sonny", role: "Org Admin", status: "active" },
      createdAt: "2026-12-17T06:40:00Z",
      dueAt: "2026-12-19T12:00:00Z",
      reason: "Confirm final Vietnamese waitlist URL before Coco shares it on the public Website Widget.",
      linkedRunId: "run_10JCHIEF_PLAN",
      auditTrail: [
        {
          id: "aud-2048-1",
          at: "2026-12-17T06:40:00Z",
          actor: "Chief of Staff v1",
          action: "Created launch readiness task",
        },
      ],
    },
  ]
}

export function mapLiveInboxTaskToTicket(task: LiveInboxTaskRow, org: Company): ApprovalTicket | null {
  const project = org.projects.find((p) => p.id === task.workspace_id)
  if (!project) return null
  return {
    id: `TASK-${task.id.slice(0, 8)}`,
    title: task.title?.trim() || "Untitled task",
    kind: "project_task",
    status: "pending",
    projectId: project.id,
    projectName: project.name,
    projectHref: `/${org.slug}/${project.slug}?item=${task.id}#inbox`,
    requestedBy: { kind: "user", id: "project-inbox", name: project.name },
    assignee: { id: "usr-current", name: "Assigned to you", role: "Project Member", status: "active" },
    createdAt: "2026-12-17T10:00:00Z",
    reason: task.kind
      ? `Open ${task.kind} item in ${project.name} inbox assigned to you.`
      : `Open task in ${project.name} inbox assigned to you.`,
    auditTrail: [
      {
        id: `aud-live-${task.id}`,
        at: "2026-12-17T10:00:00Z",
        actor: project.name,
        action: "Synced from project inbox",
      },
    ],
    isLiveInboxItem: true,
  }
}

export type TicketAuthority = {
  canApprove: boolean
  canReassign: boolean
  isAdminOverride: boolean
  revokedAssignee: boolean
  blockedReason?: string
}

export function evaluateTicketAuthority(
  ticket: ApprovalTicket,
  isAdmin: boolean,
): TicketAuthority {
  const revokedAssignee = ticket.assignee.status === "revoked" || ticket.assignee.status === "removed"
  const isActionable = ticket.status === "pending"

  if (isAdmin) {
    return {
      canApprove: isActionable,
      canReassign: isActionable,
      isAdminOverride: revokedAssignee || ticket.assignee.id !== "usr-sonny",
      revokedAssignee,
    }
  }

  if (revokedAssignee) {
    return {
      canApprove: false,
      canReassign: false,
      isAdminOverride: false,
      revokedAssignee: true,
      blockedReason:
        "Approval blocked — approver access was revoked. Contact an Org Admin to resolve or reassign.",
    }
  }

  return {
    canApprove: isActionable,
    canReassign: false,
    isAdminOverride: false,
    revokedAssignee: false,
  }
}

export function isResolvedStatus(status: ApprovalTicket["status"]): boolean {
  return (
    status === "executed" ||
    status === "changes_requested" ||
    status === "rejected" ||
    status === "expired" ||
    status === "completed"
  )
}

export function countPendingApprovals(tickets: readonly ApprovalTicket[]): number {
  let count = 0
  for (const ticket of tickets) {
    if (!isResolvedStatus(ticket.status)) {
      count += 1
    }
  }
  return count
}

type ApprovalsStoreEntry = {
  tickets: ApprovalTicket[]
  resolvedLiveIds: Set<string>
}

const orgApprovalsStore = new Map<string, ApprovalsStoreEntry>()
const orgApprovalsListeners = new Map<string, Set<() => void>>()

function ensureApprovalsEntry(org: Company): ApprovalsStoreEntry {
  const existing = orgApprovalsStore.get(org.slug)
  if (existing) return existing
  const created: ApprovalsStoreEntry = {
    tickets: createInitialApprovalTickets(org),
    resolvedLiveIds: new Set<string>(),
  }
  orgApprovalsStore.set(org.slug, created)
  return created
}

function emitApprovalsChange(orgSlug: string): void {
  const listeners = orgApprovalsListeners.get(orgSlug)
  if (!listeners) return
  for (const listener of listeners) {
    listener()
  }
}

export function getOrgApprovalTickets(org: Company): ApprovalTicket[] {
  return ensureApprovalsEntry(org).tickets
}

export function updateOrgApprovalTickets(
  org: Company,
  updater: (prev: ApprovalTicket[]) => ApprovalTicket[],
): void {
  const entry = ensureApprovalsEntry(org)
  const next = updater(entry.tickets)
  if (next === entry.tickets) return
  orgApprovalsStore.set(org.slug, {
    ...entry,
    tickets: next,
  })
  emitApprovalsChange(org.slug)
}

export function setOrgLiveTaskResolved(org: Company, ticketId: string, resolved: boolean): void {
  const entry = ensureApprovalsEntry(org)
  const has = entry.resolvedLiveIds.has(ticketId)
  if (has === resolved) return
  const nextSet = new Set(entry.resolvedLiveIds)
  if (resolved) nextSet.add(ticketId)
  else nextSet.delete(ticketId)
  orgApprovalsStore.set(org.slug, {
    ...entry,
    resolvedLiveIds: nextSet,
  })
  emitApprovalsChange(org.slug)
}

export function getOrgResolvedLiveTaskCount(orgSlug: string): number {
  return orgApprovalsStore.get(orgSlug)?.resolvedLiveIds.size ?? 0
}

export function subscribeOrgApprovalTickets(orgSlug: string, listener: () => void): () => void {
  let set = orgApprovalsListeners.get(orgSlug)
  if (!set) {
    set = new Set()
    orgApprovalsListeners.set(orgSlug, set)
  }
  set.add(listener)
  return () => {
    const active = orgApprovalsListeners.get(orgSlug)
    if (!active) return
    active.delete(listener)
    if (active.size === 0) orgApprovalsListeners.delete(orgSlug)
  }
}

export function resetOrgApprovalTickets(orgSlug?: string): void {
  if (orgSlug) {
    orgApprovalsStore.delete(orgSlug)
    emitApprovalsChange(orgSlug)
    return
  }
  const slugs = Array.from(orgApprovalsStore.keys())
  orgApprovalsStore.clear()
  for (const slug of slugs) {
    emitApprovalsChange(slug)
  }
}

export function useApprovalsStore(org: Company): ApprovalTicket[] {
  const subscribe = React.useCallback(
    (listener: () => void) => subscribeOrgApprovalTickets(org.slug, listener),
    [org.slug],
  )
  const getSnapshot = React.useCallback(() => getOrgApprovalTickets(org), [org])
  return React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

export function filterApprovalTickets(
  tickets: readonly ApprovalTicket[],
  opts: {
    tab: ApprovalsTab
    projectFilter: string
    query: string
  },
): ApprovalTicket[] {
  const q = opts.query.trim().toLowerCase()
  return tickets.filter((ticket) => {
    const resolved = isResolvedStatus(ticket.status)
    if (opts.tab === "resolved") {
      if (!resolved) return false
    } else {
      if (resolved) return false
      if (opts.tab !== "all" && ticket.kind !== opts.tab) return false
    }

    if (opts.projectFilter !== "all") {
      if (opts.projectFilter === "company") {
        if (ticket.projectId !== null) return false
      } else if (ticket.projectId !== opts.projectFilter) {
        return false
      }
    }

    if (q) {
      const hay = `${ticket.id} ${ticket.title} ${ticket.projectName} ${ticket.assignee.name} ${ticket.requestedBy.name}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
}

export function sortApprovalTickets(
  tickets: readonly ApprovalTicket[],
  sortBy: ApprovalsSortKey,
): ApprovalTicket[] {
  const copy = [...tickets]
  copy.sort((a, b) => {
    if (sortBy === "newest") {
      return Date.parse(b.createdAt) - Date.parse(a.createdAt)
    }
    if (sortBy === "oldest") {
      return Date.parse(a.createdAt) - Date.parse(b.createdAt)
    }
    // "urgent": Revoked approvers first, then soonest deadline (expiresAt / dueAt), then newest
    const aRevoked = a.assignee.status !== "active" ? 0 : 1
    const bRevoked = b.assignee.status !== "active" ? 0 : 1
    if (aRevoked !== bRevoked) return aRevoked - bRevoked

    const aDeadline = Date.parse(a.expiresAt ?? a.dueAt ?? "2099-01-01T00:00:00Z")
    const bDeadline = Date.parse(b.expiresAt ?? b.dueAt ?? "2099-01-01T00:00:00Z")
    if (aDeadline !== bDeadline) return aDeadline - bDeadline

    return Date.parse(b.createdAt) - Date.parse(a.createdAt)
  })
  return copy
}
