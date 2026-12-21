import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

vi.mock("../assistant/state", () => ({
  useAssistant: () => null,
}))

import type { Company } from "../../lib/entry-path"
import {
  APPROVALS_PAGE_SIZE,
  createInitialApprovalTickets,
  evaluateTicketAuthority,
  filterApprovalTickets,
  mapLiveInboxTaskToTicket,
  sortApprovalTickets,
} from "./approvals-data"
import { ApprovalsHub } from "./approvals-hub"
import { ArtifactPreviewCard } from "./artifact-preview"
import type { ApprovalArtifact } from "./approvals-types"

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u

const adminOrg: Company = {
  id: "org-wo",
  slug: "workoptional",
  name: "WorkOptional",
  canCreate: true,
  projects: [{ id: "proj-book", slug: "book-launch", name: "WorkOptional Book Launch", role: "owner", active: true }],
}

const memberOrg: Company = {
  ...adminOrg,
  canCreate: false,
}

describe("Approvals data, sorting & revoked-approver authority", () => {
  it("seeds 8 rich tickets including a revoked-approver GO ticket and daily brain digest", () => {
    const tickets = createInitialApprovalTickets(adminOrg)
    expect(tickets).toHaveLength(8)

    const revokedTicket = tickets.find((t) => t.id === "APR-2042")!
    expect(revokedTicket.assignee.status).toBe("revoked")
    expect(revokedTicket.artifact?.kind).toBe("video")

    const adminAuth = evaluateTicketAuthority(revokedTicket, true)
    expect(adminAuth.canApprove).toBe(true)
    expect(adminAuth.canReassign).toBe(true)
    expect(adminAuth.revokedAssignee).toBe(true)
    expect(adminAuth.isAdminOverride).toBe(true)

    const memberAuth = evaluateTicketAuthority(revokedTicket, false)
    expect(memberAuth.canApprove).toBe(false)
    expect(memberAuth.canReassign).toBe(false)
    expect(memberAuth.revokedAssignee).toBe(true)
    expect(memberAuth.blockedReason).toContain("Approval blocked")
  })

  it("sorts tickets accurately by urgent (revoked + expiring soon), newest, and oldest", () => {
    const tickets = createInitialApprovalTickets(adminOrg)
    const urgent = sortApprovalTickets(tickets, "urgent")
    expect(urgent[0]?.id).toBe("APR-2042") // revoked approver pinned first
    expect(urgent[1]?.id).toBe("APR-2047") // earliest expiry 06:00Z

    const newest = sortApprovalTickets(tickets, "newest")
    expect(newest[0]?.id).toBe("APR-2047")

    const oldest = sortApprovalTickets(tickets, "oldest")
    expect(oldest[0]?.id).toBe("APR-2048")
  })

  it("maps live inbox_items rows cleanly and ignores unknown workspaces", () => {
    const mapped = mapLiveInboxTaskToTicket(
      { id: "12345678-abcd", title: "Review launch landing page", workspace_id: "proj-book", kind: "review" },
      adminOrg,
    )
    expect(mapped).not.toBeNull()
    expect(mapped?.id).toBe("TASK-12345678")
    expect(mapped?.projectHref).toBe("/workoptional/book-launch?item=12345678-abcd#inbox")

    const ignored = mapLiveInboxTaskToTicket(
      { id: "99999999-xxxx", title: "Other org", workspace_id: "proj-unknown", kind: "task" },
      adminOrg,
    )
    expect(ignored).toBeNull()
  })

  it("filters tickets by tab, project, and query", () => {
    const tickets = createInitialApprovalTickets(adminOrg)
    expect(filterApprovalTickets(tickets, { tab: "go_approval", projectFilter: "all", query: "" })).toHaveLength(6)
    expect(filterApprovalTickets(tickets, { tab: "brain_digest", projectFilter: "all", query: "" })).toHaveLength(1)
    expect(filterApprovalTickets(tickets, { tab: "project_task", projectFilter: "all", query: "" })).toHaveLength(1)
    expect(filterApprovalTickets(tickets, { tab: "all", projectFilter: "company", query: "" })).toHaveLength(3)
    expect(filterApprovalTickets(tickets, { tab: "all", projectFilter: "all", query: "minh" })).toHaveLength(1)
    expect(filterApprovalTickets(tickets, { tab: "resolved", projectFilter: "all", query: "" })).toHaveLength(0)
  })
})

describe("ApprovalsHub Kanban board, list view & role enforcement", () => {
  it("defaults to the 4-column Kanban board with a 2-row Buffer header, toggle, unified multi-select filters and zero emojis/$ costs", () => {
    const html = renderToStaticMarkup(<ApprovalsHub org={adminOrg} />)
    expect(html).toContain('data-testid="company-tasks"')
    expect(html).toContain('data-testid="approvals-fixed-header"')
    expect(html).toContain("Approvals &amp; Tasks")
    expect(html).not.toContain("Review pending GO gates")
    expect(html).toContain('data-testid="approvals-view-board"')
    expect(html).toContain('data-testid="approvals-view-list"')
    expect(html).toContain('aria-pressed="true"')
    expect(html).toContain("Board")
    expect(html).toContain("List")
    expect(html).toContain('data-testid="approvals-new-task-btn"')
    expect(html).toContain('data-testid="approvals-tab-all"')
    expect(html).toContain('data-testid="approvals-tab-go_approval"')
    expect(html).toContain('data-testid="approvals-tab-project_task"')
    expect(html).toContain('data-testid="approvals-search-input"')
    expect(html).toContain('data-testid="approvals-filter-popover-trigger"')
    expect(html).toContain('data-testid="approvals-sort-popover-trigger"')
    expect(html).not.toContain('data-testid="approvals-active-filter-chips"')
    expect(html).not.toContain("<select")
    expect(html).toContain('data-testid="approvals-kanban"')
    expect(html).toContain('data-testid="kanban-column-waiting_go"')
    expect(html).toContain('data-testid="kanban-column-in_progress"')
    expect(html).toContain('data-testid="kanban-column-approved"')
    expect(html).toContain('data-testid="kanban-column-done"')
    expect(html).toContain("Waiting GO")
    expect(html).toContain("In Progress")
    expect(html).toContain("Approved")
    expect(html).toContain("Done")
    expect(html).toContain('data-testid="approval-card-cnt-book2-03"')
    expect(html).toContain('data-testid="approval-card-task-01"')
    expect(html).toContain('data-testid="kanban-view-cnt-book2-03"')
    expect(html).toContain(">Review</button>")
    expect(html).toContain("View task")
    expect(html).not.toContain('data-testid="kanban-action-')
    expect(html).not.toMatch(EMOJI_RE)
    expect(html).not.toContain("$")
  })

  it("shows inline clear reset and project summary when pre-scoped, without an external chips row", () => {
    const html = renderToStaticMarkup(
      <ApprovalsHub
        org={adminOrg}
        projects={adminOrg.projects}
        initialProjectId={adminOrg.projects[0].id}
      />,
    )
    expect(html).toContain('data-testid="approvals-filter-popover-clear-inline"')
    expect(html).toContain('data-testid="approvals-active-filter-chips"')
    expect(html).toContain(adminOrg.projects[0].name)
    expect(html).not.toContain("approvals-active-filter-chips-chip-")
    expect(html).not.toContain("Clear all")
    expect(html).not.toContain("$")
  })

  it("opens ContentItemDetailModal in-place over the board when a content preview is active", () => {
    const html = renderToStaticMarkup(
      <ApprovalsHub org={adminOrg} initialDetailItemId="cnt-book2-03" />,
    )
    expect(html).toContain('data-testid="approvals-kanban"')
    expect(html).toContain('title="Double-click to open details"')
    expect(html).toContain('data-testid="content-item-detail-modal"')
    expect(html).toContain('data-testid="detail-preview"')
    expect(html).toContain("Humans make the final call")
    expect(html).toContain('data-testid="detail-approve-btn"')
    expect(html).not.toMatch(EMOJI_RE)
    expect(html).not.toContain("$")
  })

  it("opens TaskDetailModal in-place over the board for operational task cards", () => {
    const html = renderToStaticMarkup(
      <ApprovalsHub org={adminOrg} initialDetailTaskId="task-01" />,
    )
    expect(html).toContain('data-testid="approvals-kanban"')
    expect(html).toContain('data-testid="task-detail-modal"')
    expect(html).toContain("Approve Book 2 launch video script")
    expect(html).toContain('data-testid="task-detail-due-picker"')
    expect(html).toContain('data-testid="task-detail-quick-action-btn"')
    expect(html).toContain('data-testid="task-detail-save-btn"')
    expect(html).toContain('data-testid="task-detail-delete-btn"')
    expect(html).not.toMatch(EMOJI_RE)
    expect(html).not.toContain("$")
  })

  it("renders the minimal empty state when no cards are visible", () => {
    const emptyOrg: Company = { ...adminOrg, canCreate: false, projects: [] }
    const html = renderToStaticMarkup(<ApprovalsHub org={emptyOrg} projects={[]} />)
    expect(html).toContain('data-testid="approvals-empty"')
    expect(html).toContain("All caught up")
    expect(html).toContain("Nothing waiting for review right now.")
    expect(html).toContain("New Task")
    expect(html).toContain("New Post")
    expect(html).not.toMatch(EMOJI_RE)
    expect(html).not.toContain("$")
  })

  it("preserves List view inspection, pagination, revoked-approver override and role enforcement", () => {
    const html = renderToStaticMarkup(
      <ApprovalsHub org={adminOrg} initialView="list" initialSelectedTicketId="APR-2042" />,
    )
    expect(html).toContain('data-testid="approvals-list-scroll"')
    expect(html).toContain('data-testid="approvals-pagination"')
    expect(html).toContain(`1–${APPROVALS_PAGE_SIZE}`)
    expect(html).toContain("Load more")
    expect(html).toContain('data-testid="approval-action-footer"')
    expect(html).toContain('data-testid="revoked-approver-alert"')
    expect(html).toContain("Original approver (Minh Tran) access revoked — Org Admin can approve directly or reassign.")
    expect(html).toContain("Approve on behalf (Admin)")
    expect(html).toContain('data-testid="reassign-ticket-select"')
    expect(html).toContain("sha256:4c8a91d0e3f2")
    expect(html).toContain("go_workoptional_apr2042_r1")
    expect(html).toContain("Expand artifact")
    expect(html).not.toMatch(EMOJI_RE)
    expect(html).not.toContain("$")

    const memberHtml = renderToStaticMarkup(
      <ApprovalsHub org={memberOrg} initialView="list" initialSelectedTicketId="APR-2042" />,
    )
    expect(memberHtml).toContain("Approval blocked — approver access was revoked. Contact an Org Admin to resolve or reassign.")
    expect(memberHtml).not.toContain('data-testid="reassign-ticket-select"')
    expect(memberHtml).toContain('data-testid="approve-go-btn" disabled=""')
  })

  it("renders Daily Brain Digest with individual lesson controls in List view", () => {
    const html = renderToStaticMarkup(
      <ApprovalsHub org={adminOrg} initialView="list" initialSelectedTicketId="APR-2044" />,
    )
    expect(html).toContain('data-testid="digest-lessons-panel"')
    expect(html).toContain("Approve all")
    expect(html).toContain('data-testid="digest-lesson-dig-1"')
    expect(html).toContain('data-testid="digest-lesson-dig-2"')
  })
})

describe("ArtifactPreviewCard supports all 5 concrete artifact types + expand modal", () => {
  const cases: Array<{ kind: ApprovalArtifact["kind"]; artifact: ApprovalArtifact; expectedText: string }> = [
    {
      kind: "post",
      artifact: {
        kind: "post",
        platform: "Facebook",
        accountName: "WorkOptional",
        body: "Rule 1 protects your timeline.",
        ctaUrl: "https://workoptional.com/chapter-1",
      },
      expectedText: "Rule 1 protects your timeline.",
    },
    {
      kind: "email",
      artifact: {
        kind: "email",
        from: "hello@workoptional.com",
        to: "bao@startup.vn",
        subject: "25 pre-order copies",
        body: "Thanks for reaching out.",
      },
      expectedText: "25 pre-order copies",
    },
    {
      kind: "script",
      artifact: {
        kind: "script",
        filename: "launch-script.md",
        markdown: "# Hook\n- Keep it crisp with **clarity**.",
      },
      expectedText: "launch-script.md",
    },
    {
      kind: "image",
      artifact: {
        kind: "image",
        filename: "quote-card.png",
        dimensions: "1200x1500",
        alt: "Quote card",
        caption: "Minimal typography card",
      },
      expectedText: "1200x1500",
    },
    {
      kind: "video",
      artifact: {
        kind: "video",
        filename: "reel-9x16.mp4",
        aspectRatio: "9:16",
        duration: "0:42",
        caption: "42s explainer reel",
        storyboardFrames: [{ time: "0:00-0:08", visual: "Title card", voiceover: "Opening line" }],
        scriptMarkdown: "# Reel Script",
      },
      expectedText: "Storyboard",
    },
  ]

  it.each(cases)("renders $kind artifact inline and inside expanded modal", ({ kind, artifact, expectedText }) => {
    const inline = renderToStaticMarkup(<ArtifactPreviewCard artifact={artifact} />)
    expect(inline).toContain(`data-testid="artifact-body-${kind}"`)
    expect(inline).toContain(expectedText)
    expect(inline).not.toContain('data-testid="artifact-expand-modal"')

    const expanded = renderToStaticMarkup(<ArtifactPreviewCard artifact={artifact} initialExpanded />)
    expect(expanded).toContain('data-testid="artifact-expand-modal"')
    expect(expanded).toContain("Close artifact modal")
  })
})
