import { readFileSync } from "node:fs"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { Company, EntryProject } from "../../lib/entry-path"

vi.mock("@/lib/release", () => ({
  IS_RELEASE: false,
  ACCOUNT_HREF: "#account",
  parseSettingsTab: () => "usage",
  settingsHash: (t: string) => `#project-settings:${t}`,
  settingsTabs: () => ["general", "members", "usage", "ai-tools", "danger"],
  showsProjectWebsite: () => true,
}))
vi.mock("@/lib/data/client", () => ({ IS_MOCK: false, getClient: () => null }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }))
vi.mock("@/lib/utils", () => import("../../lib/utils"))
vi.mock("@/lib/project-logo", () => import("../../lib/project-logo"))
vi.mock("@/components/ui/button", () => import("../ui/button"))
vi.mock("@/components/ui/dropdown-menu", () => import("../ui/dropdown-menu"))
vi.mock("@/lib/store", () => ({ useStore: () => ({ setView: () => {} }) }))
vi.mock("@/lib/data/project-settings", () => ({
  createInvite: async () => ({ ok: true }),
  deleteProject: async () => ({ ok: true }),
  loadUsage: async () => [],
  removeMember: async () => ({ ok: true }),
  removeProjectLogo: async () => ({ ok: true }),
  revokeInvite: async () => ({ ok: true }),
  saveGeneral: async () => ({ ok: true }),
  setMemberRole: async () => ({ ok: true }),
  uploadProjectLogo: async () => ({ ok: true }),
  useProjectSettings: () => ({ data: null, error: null, reload: () => {} }),
}))
vi.mock("@/lib/data/website-agents", () => ({
  rememberWebsiteAgent: async () => {},
  waitForWebsiteAgent: async () => {},
}))
vi.mock("@/lib/project-settings", () => ({
  ASSIGNABLE_ROLES: ["owner", "admin", "member"],
  PROJECT_LANGUAGES: [{ id: "en", label: "English" }],
  ROLE_HELP: {},
  ROLE_LABEL: {},
  canDeleteProject: () => true,
  canEditGeneral: () => true,
  canManageMembers: () => true,
  confirmMatches: () => true,
  expiresIn: () => "",
  generalDirty: () => false,
  generalErrors: () => ({}),
  inviteLink: () => "",
  leaveLock: () => null,
  memberLock: () => null,
  timeZoneOptions: () => [],
  validateInviteEmail: () => null,
}))
vi.mock("@/components/ui/dialog", () => import("../ui/dialog"))
vi.mock("../views/project-ai-tools", () => ({ AiToolsTab: () => null }))

import {
  addCampaignMember,
  approveCampaignDeliverable,
  decideScoutRecommendation,
  evaluateCampaignHealth,
  getCampaignDetail,
  publishCampaignDeliverableNow,
  resetCampaignDetailStore,
  resetProjectCampaignsStore,
  triggerCampaignWorkflowRun,
} from "../../lib/project-os"
import { resetWorkflowsStore } from "../../lib/workflows/index"
import { OperationalQuotasCard } from "../views/project-settings"
import { CampaignDetailView } from "./campaign-detail-view"
import { ProjectCampaignsView } from "./project-campaigns-view"

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u

const PROJECT: EntryProject = {
  id: "proj-book-2",
  slug: "book-2-ai-age",
  name: "Book 2: The Ten Commandments for the AI Age",
  role: "owner",
  active: true,
}

const ORG: Company = {
  id: "org-wo",
  slug: "workoptional",
  name: "WorkOptional",
  canCreate: true,
  projects: [PROJECT],
}

const CAMP_ID = "camp-preorder-launch"

afterEach(() => {
  resetCampaignDetailStore(ORG.slug, PROJECT.id)
  resetProjectCampaignsStore(ORG.slug, PROJECT.id)
  resetWorkflowsStore(ORG.slug)
})

describe("Slice P4: Full-Page CampaignDetailView & ProjectSettings Non-Dollar Quotas", () => {
  it("renders default Kanban Board with Quick Preview Modal and opens CampaignDetailView from Board or List", () => {
    const boardHtml = renderToStaticMarkup(<ProjectCampaignsView org={ORG} project={PROJECT} />)
    expect(boardHtml).toContain('data-testid="campaigns-kanban"')
    expect(boardHtml).toContain('data-testid="campaigns-view-board"')
    expect(boardHtml).toContain('data-testid="campaigns-view-list"')
    expect(boardHtml).toContain('data-testid="kanban-column-draft"')
    expect(boardHtml).toContain('data-testid="kanban-column-active"')
    expect(boardHtml).toContain('data-testid="kanban-column-paused"')
    expect(boardHtml).toContain('data-testid="kanban-column-completed"')
    expect(boardHtml).toContain('data-testid="kanban-column-archived"')
    expect(boardHtml).toContain("Planning")
    expect(boardHtml).toContain(`data-testid="open-campaign-card-${CAMP_ID}"`)
    expect(boardHtml).toContain('title="Double-click for quick preview"')

    const previewHtml = renderToStaticMarkup(
      <ProjectCampaignsView org={ORG} project={PROJECT} initialPreviewCampaignId={CAMP_ID} />,
    )
    expect(previewHtml).toContain('data-testid="campaign-quick-preview-modal"')
    expect(previewHtml).toContain('data-testid="campaign-quick-preview-processes"')
    expect(previewHtml).toContain('data-testid="campaign-quick-preview-open-detail"')
    expect(previewHtml).toContain("Open Campaign Detail")
    expect(previewHtml).not.toMatch(EMOJI_RE)
    expect(previewHtml).not.toContain("$")

    const listHtml = renderToStaticMarkup(
      <ProjectCampaignsView org={ORG} project={PROJECT} initialView="list" />,
    )
    expect(listHtml).toContain("Open Campaign")
    expect(listHtml).toContain(`data-testid="open-campaign-card-${CAMP_ID}"`)
    expect(listHtml).toContain('data-testid="open-campaign-inspector-btn"')

    const openedHtml = renderToStaticMarkup(
      <ProjectCampaignsView org={ORG} project={PROJECT} initialOpenCampaignId={CAMP_ID} />,
    )
    expect(openedHtml).toContain('data-testid="campaign-detail-view"')
    expect(openedHtml).toContain('data-testid="campaign-back-btn"')
    expect(openedHtml).toContain("Campaigns")
    expect(openedHtml).not.toMatch(EMOJI_RE)
    expect(openedHtml).not.toContain("$")
  })

  it("Tab 1 Overview renders Output Summary jump chips, SMART Goals, Phases, and AI Crew", () => {
    const html = renderToStaticMarkup(
      <CampaignDetailView
        org={ORG}
        project={PROJECT}
        campaignId={CAMP_ID}
        initialTab="overview"
        onBack={() => {}}
      />,
    )
    expect(html).toContain('data-testid="campaign-overview-tab"')
    expect(html).not.toContain("campaign-health-pill")
    expect(html).not.toContain('data-testid="campaign-output-summary-strip"')
    expect(html).toContain("Campaign Brief")
    expect(html).toContain("Campaign Team")
    expect(html).toContain('data-testid="campaign-goals-grid"')
    expect(html).toContain("Goal templates")
    expect(html).toContain("Add Goal")
    expect(html).not.toMatch(EMOJI_RE)
    expect(html).not.toContain("$")
  })

  it("Tab 2 Plan & Gantt renders By Channel / By Phase toggle, Today line, Late callout, and task bars", () => {
    const html = renderToStaticMarkup(
      <CampaignDetailView
        org={ORG}
        project={PROJECT}
        campaignId={CAMP_ID}
        initialTab="gantt"
        onBack={() => {}}
      />,
    )
    expect(html).toContain('data-testid="campaign-gantt-panel"')
    expect(html).toContain("By Channel")
    expect(html).toContain("By Phase")
    expect(html).toContain('data-testid="campaign-gantt-today-line"')
    expect(html).toContain('data-testid="campaign-gantt-late-banner"')
    expect(html).toContain('data-testid="campaign-gantt-canvas"')
    expect(html).not.toMatch(EMOJI_RE)
    expect(html).not.toContain("$")
  })

  it("Tab 3 Outputs & Approvals renders multi-channel live links, approves Waiting GO -> Scheduled, and Publish Now produces clickable live URLs", () => {
    const initialHtml = renderToStaticMarkup(
      <CampaignDetailView
        org={ORG}
        project={PROJECT}
        campaignId={CAMP_ID}
        initialTab="outputs"
        initialDeliverableId="deliv-out-101"
        onBack={() => {}}
      />,
    )
    expect(initialHtml).toContain('data-testid="campaign-deliverables-panel"')
    expect(initialHtml).toContain('data-testid="channel-distribution-card"')
    expect(initialHtml).toContain("Open live post")
    expect(initialHtml).toContain("https://www.linkedin.com/posts/saneng-chapter-1-announcement")
    expect(initialHtml).toContain("Saved in Project Assets")
    expect(initialHtml).toContain("Copy All Live Links")

    const beforeDetail = getCampaignDetail(ORG.slug, PROJECT.id, CAMP_ID)!
    const waitingItem = beforeDetail.deliverables.find((d) => d.status === "waiting_go")!
    expect(waitingItem).toBeDefined()
    const beforeHealth = evaluateCampaignHealth(beforeDetail)

    const approved = approveCampaignDeliverable(
      ORG.slug,
      PROJECT.id,
      CAMP_ID,
      waitingItem.id,
      "Sonny",
    )!
    expect(approved.status).toBe("scheduled")

    const afterApproveHealth = evaluateCampaignHealth(
      getCampaignDetail(ORG.slug, PROJECT.id, CAMP_ID)!,
    )
    expect(afterApproveHealth.waitingGoCount).toBe(beforeHealth.waitingGoCount - 1)

    const published = publishCampaignDeliverableNow(
      ORG.slug,
      PROJECT.id,
      CAMP_ID,
      waitingItem.id,
      "Sonny",
    )!
    expect(published.status).toBe("published")
    expect(published.publications.every((p) => Boolean(p.publishedUrl))).toBe(true)

    const publishedHtml = renderToStaticMarkup(
      <CampaignDetailView
        org={ORG}
        project={PROJECT}
        campaignId={CAMP_ID}
        initialTab="outputs"
        initialDeliverableId={waitingItem.id}
        onBack={() => {}}
      />,
    )
    expect(publishedHtml).toContain(published.publications[0]!.publishedUrl!)
    expect(publishedHtml).not.toMatch(EMOJI_RE)
    expect(publishedHtml).not.toContain("$")
  })

  it("Tab 4 Workflows & Analytics triggers a workflow run creating a new deliverable and applies/dismisses Scout recommendations", () => {
    const beforeDetail = getCampaignDetail(ORG.slug, PROJECT.id, CAMP_ID)!
    const runRes = triggerCampaignWorkflowRun(ORG.slug, PROJECT.id, CAMP_ID, {
      workflowId: "wf-book2-weekly-campaign",
      workflowName: "Book 2 Weekly Social Campaign",
      channels: ["linkedin", "facebook"],
      actorName: "Sonny",
    })!
    expect(runRes.deliverable.id).toBeTruthy()
    expect(getCampaignDetail(ORG.slug, PROJECT.id, CAMP_ID)!.deliverables.length).toBe(
      beforeDetail.deliverables.length + 1,
    )

    const rec = beforeDetail.scoutRecommendations[0]!
    const applied = decideScoutRecommendation(ORG.slug, PROJECT.id, CAMP_ID, rec.id, "applied")!
    expect(applied.status).toBe("applied")

    const html = renderToStaticMarkup(
      <CampaignDetailView
        org={ORG}
        project={PROJECT}
        campaignId={CAMP_ID}
        initialTab="workflows"
        onBack={() => {}}
      />,
    )
    expect(html).toContain('data-testid="campaign-workflows-analytics-panel"')
    expect(html).toContain('data-testid="campaign-funnel-grid"')
    expect(html).toContain('data-testid="scout-recommendations-section"')
    expect(html).toContain("applied")
    expect(html).not.toMatch(EMOJI_RE)
    expect(html).not.toContain("$")
  })

  it("Overview shows the brief and revoked approver warning, adds a member, and ProjectSettings OperationalQuotasCard has zero dollar strings", () => {
    addCampaignMember(ORG.slug, PROJECT.id, CAMP_ID, {
      name: "Lan Tran",
      email: "lan@workoptional.ai",
      role: "approver",
      notifyOn: ["waiting_go", "published"],
    })

    const teamHtml = renderToStaticMarkup(
      <CampaignDetailView
        org={ORG}
        project={PROJECT}
        campaignId={CAMP_ID}
        initialTab="overview"
        onBack={() => {}}
      />,
    )
    expect(teamHtml).toContain('data-testid="campaign-team-settings-panel"')
    expect(teamHtml).toContain("Access revoked — Org Admin override active")
    expect(teamHtml).toContain("Lan Tran")
    expect(teamHtml).toContain("Campaign Brief")
    expect(teamHtml).toContain("Assigned AI Crew")
    expect(teamHtml).toContain("Human Approvers")
    expect(teamHtml).not.toContain("Team &amp; Settings")
    expect(teamHtml).not.toContain("campaign-tab-team")
    expect(teamHtml).not.toContain("Campaign Brief Override")
    expect(teamHtml).not.toMatch(EMOJI_RE)
    expect(teamHtml).not.toContain("$")

    const quotasHtml = renderToStaticMarkup(
      <OperationalQuotasCard orgSlug={ORG.slug} projectName={PROJECT.name} />,
    )
    expect(quotasHtml).toContain('data-testid="project-operational-quotas"')
    expect(quotasHtml).toContain("Operational Quotas &amp; Limits")
    expect(quotasHtml).toContain("Bound Coco Website Profiles")
    expect(quotasHtml).toContain("Administration → Connectors")
    expect(quotasHtml).not.toContain("$")
    expect(quotasHtml).not.toMatch(/spending limit|USD/i)
    expect(quotasHtml).not.toMatch(EMOJI_RE)

    const settingsSource = readFileSync(
      new URL("../views/project-settings.tsx", import.meta.url),
      "utf8",
    )
    expect(settingsSource).toContain("if (!IS_RELEASE)")
    expect(settingsSource).toContain("<OperationalQuotasCard")
  })
})
