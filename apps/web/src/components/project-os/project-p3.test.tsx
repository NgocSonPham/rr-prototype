import { readFileSync } from "node:fs"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { Company, EntryProject } from "../../lib/entry-path"

vi.mock("@/lib/release", () => ({ IS_RELEASE: false, ACCOUNT_HREF: "#account" }))
vi.mock("@/lib/data/client", () => ({ IS_MOCK: false, getClient: () => null }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }))
vi.mock("@/lib/utils", () => import("../../lib/utils"))

import {
  createProjectCampaign,
  deriveConversationIntel,
  deriveLeadSmartIntel,
  getProjectCampaignsState,
  resetProjectCampaignsStore,
  toggleCampaignWorkflow,
  updateProjectCampaignStatus,
} from "../../lib/project-os"
import { getWorkflowsState, resetWorkflowsStore } from "../../lib/workflows/index"
import {
  ConversationIntelStrip,
  OmnichannelFilterBar,
} from "./conversation-intel-strip"
import {
  LeadConsentBadge,
  LeadIcpBadge,
  LeadSmartDossierCard,
} from "./lead-smart-intel-card"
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

afterEach(() => {
  resetProjectCampaignsStore(ORG.slug, PROJECT.id)
  resetWorkflowsStore(ORG.slug)
})

describe("Slice P3: Project Campaigns x Workflows, Omnichannel Conversations & Smart Leads CRM", () => {
  it("ProjectCampaignsView renders seeded Book 2 campaigns with zero dollar spend, creates campaigns, and toggles attached workflows", () => {
    const boardHtml = renderToStaticMarkup(<ProjectCampaignsView org={ORG} project={PROJECT} />)
    expect(boardHtml).toContain('data-testid="project-campaigns"')
    expect(boardHtml).toContain('data-testid="campaigns-kanban"')
    expect(boardHtml).toContain("Book 2 Pre-Order Launch")
    expect(boardHtml).toContain("14/20")
    expect(boardHtml).not.toContain("$")
    expect(boardHtml).not.toMatch(EMOJI_RE)

    const html = renderToStaticMarkup(
      <ProjectCampaignsView org={ORG} project={PROJECT} initialView="list" />,
    )
    expect(html).toContain('data-testid="project-campaigns"')
    expect(html).toContain("Book 2 Pre-Order Launch")
    expect(html).toContain("14/20 deliverables ready")
    expect(html).toContain("Campaign Overview")
    expect(html).toContain("Goals &amp; Progress")
    expect(html).not.toContain("campaign-wf-toggle-")
    expect(html).toContain(`/${ORG.slug}?section=workflows&amp;workflow=wf-high-retention-video`)
    expect(html).not.toContain("workflow=wf-daily-trend-20-posts")
    expect(html).not.toContain("$")
    expect(html).not.toMatch(EMOJI_RE)

    const workflows = getWorkflowsState(ORG.slug).workflows
    const created = createProjectCampaign(ORG.slug, PROJECT.id, {
      name: "Chapter 1 Reader Wave",
      goal: "Capture 500 Book 2 launch list signups",
      timeframe: "Jan 2027",
      status: "active",
      channels: ["website", "email"],
      attachedWorkflowIds: [workflows[0]!.id],
    })
    expect(getProjectCampaignsState(ORG.slug, PROJECT.id).campaigns.some((c) => c.id === created.id)).toBe(true)

    const toggled = toggleCampaignWorkflow(ORG.slug, PROJECT.id, created.id, "wf-lead-convert-sales")
    expect(toggled?.attachedWorkflowIds).toContain("wf-lead-convert-sales")

    const paused = updateProjectCampaignStatus(ORG.slug, PROJECT.id, created.id, "paused")
    expect(paused?.status).toBe("paused")
  })

  it("deriveConversationIntel and omnichannel components classify Coco, Cleo, and Human Takeover cleanly", () => {
    const bulkIntel = deriveConversationIntel({
      id: "conv-bulk-1",
      source: "Facebook Page",
      visitorName: "Minh Nguyen",
      text: "Hi San Eng team, we want a corporate bulk order of 150 copies of Book 2 for our Singapore office.",
      autoReply: true,
    })
    expect(bulkIntel.channel).toBe("facebook")
    expect(bulkIntel.handler).toBe("cleo_handoff")
    expect(bulkIntel.intentTag).toBe("Bulk Order Inquiry")
    expect(bulkIntel.cleoScore).toBeGreaterThanOrEqual(80)

    const filterBarHtml = renderToStaticMarkup(
      <OmnichannelFilterBar
        channel="all"
        onChannelChange={() => {}}
        handler="all"
        onHandlerChange={() => {}}
      />,
    )
    expect(filterBarHtml).toContain("All Channels")
    expect(filterBarHtml).toContain("Website")
    expect(filterBarHtml).toContain("Facebook Page")
    expect(filterBarHtml).toContain("Email")
    expect(filterBarHtml).toContain("Telegram")
    expect(filterBarHtml).toContain("Coco (Auto-FAQ)")
    expect(filterBarHtml).toContain("Cleo (Warm Lead)")
    expect(filterBarHtml).toContain("Human Takeover")
    expect(filterBarHtml).not.toMatch(EMOJI_RE)

    const stripHtml = renderToStaticMarkup(
      <ConversationIntelStrip
        intel={bulkIntel}
        effectiveHandler="cleo_handoff"
        orgSlug={ORG.slug}
        onToggleTakeover={() => {}}
      />,
    )
    expect(stripHtml).toContain(`Handed off to Cleo · Score ${bulkIntel.cleoScore}`)
    expect(stripHtml).toContain("Bulk Order Inquiry")
    expect(stripHtml).toContain("Public sources cited:")
    expect(stripHtml).toContain("Take over")
    expect(stripHtml).toContain(`/${ORG.slug}?section=workflows&amp;workflow=wf-lead-convert-sales`)
    expect(stripHtml).not.toMatch(EMOJI_RE)

    const humanHtml = renderToStaticMarkup(
      <ConversationIntelStrip
        intel={bulkIntel}
        effectiveHandler="human_takeover"
        orgSlug={ORG.slug}
        onToggleTakeover={() => {}}
      />,
    )
    expect(humanHtml).toContain("Human Takeover")
    expect(humanHtml).toContain("Hand back to Coco")

    const convSource = readFileSync(
      new URL("../views/conversations/conversations-view.tsx", import.meta.url),
      "utf8",
    )
    expect(convSource).toContain("!IS_RELEASE && (")
    expect(convSource).toContain("OmnichannelFilterBar")
    expect(convSource).toContain("ConversationIntelStrip")
  })

  it("deriveLeadSmartIntel and Smart Leads CRM components render Cleo ICP score, Consent audit, and Sales Workflow link", () => {
    const leadIntel = deriveLeadSmartIntel({
      email: "director@acmecorp.sg",
      name: "Claire Tan",
      source: "Speaking event · Singapore",
      note: "Requested bulk order quote for 80 Book 2 copies for leadership retreat",
      createdAt: "2026-12-16T09:00:00.000Z",
    })
    expect(leadIntel.icpScore).toBeGreaterThanOrEqual(80)
    expect(leadIntel.consentAt).toBe("2026-12-16T09:00:00.000Z")

    const badgeHtml = renderToStaticMarkup(
      <>
        <LeadIcpBadge intel={leadIntel} />
        <LeadConsentBadge consentAt={leadIntel.consentAt} />
        <LeadConsentBadge consentAt={null} />
      </>,
    )
    expect(badgeHtml).toContain(`ICP ${leadIntel.icpScore}`)
    expect(badgeHtml).toContain("Consent logged")
    expect(badgeHtml).toContain("No consent")

    const dossierHtml = renderToStaticMarkup(
      <LeadSmartDossierCard
        intel={leadIntel}
        consentAt={leadIntel.consentAt}
        orgSlug={ORG.slug}
      />,
    )
    expect(dossierHtml).toContain('data-testid="lead-smart-dossier-card"')
    expect(dossierHtml).toContain("Cleo &amp; Scout Lead Dossier")
    expect(dossierHtml).toContain("Run Lead Convert / Sales Workflow")
    expect(dossierHtml).toContain(`/${ORG.slug}?section=workflows&amp;workflow=wf-lead-convert-sales`)
    expect(dossierHtml).not.toMatch(EMOJI_RE)
    expect(dossierHtml).not.toContain("$")

    const leadsSource = readFileSync(
      new URL("../views/leads/leads-view.tsx", import.meta.url),
      "utf8",
    )
    expect(leadsSource).toContain("!IS_RELEASE")
    expect(leadsSource).toContain("LeadIcpBadge")
    expect(leadsSource).toContain("LeadConsentBadge")

    const profileSource = readFileSync(
      new URL("../views/leads/lead-profile.tsx", import.meta.url),
      "utf8",
    )
    expect(profileSource).toContain("!IS_RELEASE && smartIntel")
    expect(profileSource).toContain("LeadSmartDossierCard")
  })

  it("includes P2 visual QA fixes: Project Brain breadcrumb label and company-only op:tasks guard", () => {
    const appShellSource = readFileSync(
      new URL("../shell/app-shell.tsx", import.meta.url),
      "utf8",
    )
    expect(appShellSource).toContain('view === "knowledge" && !IS_RELEASE')
    expect(appShellSource).toContain('"Project Brain"')

    const approvalsSource = readFileSync(
      new URL("../approvals/approvals-hub.tsx", import.meta.url),
      "utf8",
    )
    expect(approvalsSource).toContain("if (!request || lockedProjectFilter")
  })
})
