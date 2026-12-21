import { readFileSync } from "node:fs"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { Company, EntryProject } from "../../lib/entry-path"

vi.mock("../assistant/state", () => ({
  useAssistant: () => null,
}))
vi.mock("@/lib/release", () => ({ IS_RELEASE: false, ACCOUNT_HREF: "#account" }))
vi.mock("@/lib/data/client", () => ({ IS_MOCK: false, getClient: () => null }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }))
vi.mock("@/lib/utils", () => import("../../lib/utils"))

import { getCompanyBrainState, resetCompanyBrainStore } from "../../lib/company-brain"
import { MOCK_PROFILE } from "../../lib/data/brand-kit"
import {
  applyProjectBrainImport,
  applyPromoteToCompany,
  getProjectBrainState,
  previewProjectBrainImport,
  previewPromoteToCompany,
  recallProjectAndCompanyBrain,
  resetProjectBrainStore,
} from "../../lib/project-os"
import { getOrgApprovalTickets, resetOrgApprovalTickets } from "../approvals/approvals-data"
import { ProjectApprovalsView } from "../approvals/project-approvals-view"
import {
  ProjectBrainImportModal,
  ProjectBrainPromoteModal,
  ProjectBrainRecallModal,
} from "./project-brain-modals"
import { ProjectBrainView } from "./project-brain-view"
import { ProjectBrandInheritanceBar } from "./project-brand-inheritance-bar"

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u

const PROJECT: EntryProject = {
  id: "proj-book-2",
  slug: "book-2-ai-age",
  name: "Book 2: The Ten Commandments for the AI Age",
  role: "owner",
  active: true,
}

const ADMIN_ORG: Company = {
  id: "org-wo",
  slug: "workoptional",
  name: "WorkOptional",
  canCreate: true,
  projects: [PROJECT],
}

afterEach(() => {
  resetProjectBrainStore(ADMIN_ORG.slug, PROJECT.id)
  resetCompanyBrainStore(ADMIN_ORG.slug)
  resetOrgApprovalTickets(ADMIN_ORG.slug)
})

describe("Slice P2: Project Brain, Brand Kit Inheritance & Project Approvals Parity", () => {
  it("ProjectBrainView renders isolated Project-only items and read-only Inherited Company Brain tab", () => {
    const projectHtml = renderToStaticMarkup(
      <ProjectBrainView org={ADMIN_ORG} project={PROJECT} initialTab="project" />,
    )
    expect(projectHtml).toContain('data-testid="project-brain"')
    expect(projectHtml).toContain(`Isolated · ${PROJECT.name}`)
    expect(projectHtml).toContain("San Eng Q1 2027 Speaking Schedule")
    expect(projectHtml).toContain("Promote to Company Brain")
    expect(projectHtml).not.toMatch(EMOJI_RE)
    expect(projectHtml).not.toContain("$")

    const inheritedHtml = renderToStaticMarkup(
      <ProjectBrainView org={ADMIN_ORG} project={PROJECT} initialTab="inherited" />,
    )
    expect(inheritedHtml).toContain('data-testid="project-brain-inherited-pane"')
    expect(inheritedHtml).toContain("Read-only inheritance")
    expect(inheritedHtml).toContain("Manage in Company Brain")
    expect(inheritedHtml).not.toContain('data-testid="project-brain-promote-btn"')
    expect(inheritedHtml).not.toMatch(EMOJI_RE)
  })

  it("enforces mandatory 2-step Analyze & Preview import flow before saving to Project Brain", () => {
    const projectState = getProjectBrainState(ADMIN_ORG.slug, PROJECT.id)
    const draftHtml = renderToStaticMarkup(
      <ProjectBrainImportModal
        orgSlug={ADMIN_ORG.slug}
        projectId={PROJECT.id}
        projectName={PROJECT.name}
        projectState={projectState}
        onClose={() => {}}
        onImported={() => {}}
      />,
    )
    expect(draftHtml).toContain("Analyze &amp; Preview Conflicts")
    expect(draftHtml).not.toContain("Confirm &amp; Save to Project Brain")

    const incoming = {
      title: "Bookshop Signing Table Setup Checklist",
      content: "Confirm signage stand dimensions, QR tent cards, and extra archival pens before doors open.",
      category: "fact" as const,
      visibility: "internal" as const,
      source: "Event ops",
    }
    const preview = previewProjectBrainImport(projectState, [incoming])
    expect(preview.summary.newCount).toBe(1)

    const previewHtml = renderToStaticMarkup(
      <ProjectBrainImportModal
        orgSlug={ADMIN_ORG.slug}
        projectId={PROJECT.id}
        projectName={PROJECT.name}
        projectState={projectState}
        initialDraft={incoming}
        initialStep="preview"
        onClose={() => {}}
        onImported={() => {}}
      />,
    )
    expect(previewHtml).toContain('data-testid="project-brain-import-preview"')
    expect(previewHtml).toContain("Confirm &amp; Save to Project Brain")
    expect(previewHtml).toContain("Bookshop Signing Table Setup Checklist")

    const applied = applyProjectBrainImport(ADMIN_ORG.slug, PROJECT.id, [
      { incoming, resolution: "import" },
    ])
    expect(applied.addedCount).toBe(1)
    expect(getProjectBrainState(ADMIN_ORG.slug, PROJECT.id).items.some((i) => i.title === incoming.title)).toBe(true)
  })

  it("Promote to Company Brain previews conflict, confirms promotion, stamps Promoted to Company, and writes to Company Brain", () => {
    const projectState = getProjectBrainState(ADMIN_ORG.slug, PROJECT.id)
    const companyBefore = getCompanyBrainState(ADMIN_ORG.slug)
    const targetItem = projectState.items.find((i) => i.id === "pb-preorder-countdown-hooks")!
    expect(targetItem).toBeDefined()

    const preview = previewPromoteToCompany(targetItem, companyBefore)
    expect(preview.classification).toBe("new")

    const modalHtml = renderToStaticMarkup(
      <ProjectBrainPromoteModal
        orgSlug={ADMIN_ORG.slug}
        projectId={PROJECT.id}
        projectName={PROJECT.name}
        item={targetItem}
        companyState={companyBefore}
        onClose={() => {}}
        onPromoted={() => {}}
      />,
    )
    expect(modalHtml).toContain('data-testid="project-brain-promote-modal"')
    expect(modalHtml).toContain("Promoting copies this item into shared Company Brain accessible across authorized projects.")
    expect(modalHtml).toContain("Confirm Promote")

    const promoted = applyPromoteToCompany(ADMIN_ORG.slug, PROJECT.id, targetItem.id, "import")
    expect(promoted?.ok).toBe(true)
    expect(promoted?.companyItemId).toBeTruthy()

    const companyAfter = getCompanyBrainState(ADMIN_ORG.slug)
    expect(companyAfter.items.some((i) => i.id === promoted?.companyItemId)).toBe(true)

    const updatedHtml = renderToStaticMarkup(
      <ProjectBrainView
        org={ADMIN_ORG}
        project={PROJECT}
        initialTab="project"
        initialSelectedId={targetItem.id}
      />,
    )
    expect(updatedHtml).toContain("Promoted to Company")
  })

  it("Test Recall surfaces both Project-only and Inherited Company hits and blocks internal items in Public mode", () => {
    const projectState = getProjectBrainState(ADMIN_ORG.slug, PROJECT.id)
    const companyState = getCompanyBrainState(ADMIN_ORG.slug)

    const internalResult = recallProjectAndCompanyBrain(
      projectState,
      companyState,
      "speaking schedule WorkOptional Feb 23 2027",
      { audience: "internal" },
    )
    expect(internalResult.projectHitCount).toBeGreaterThan(0)
    expect(internalResult.inheritedCompanyHitCount).toBeGreaterThan(0)

    const publicHtml = renderToStaticMarkup(
      <ProjectBrainRecallModal
        projectName={PROJECT.name}
        projectState={projectState}
        companyState={companyState}
        initialQuery="speaking schedule giveaway WorkOptional"
        initialAudience="public"
        onClose={() => {}}
      />,
    )
    expect(publicHtml).toContain('data-testid="project-recall-summary"')
    expect(publicHtml).toContain('data-testid="project-recall-blocked-banner"')
    expect(publicHtml).toContain("internal")
    expect(publicHtml).toContain("Public (Coco)")
    expect(publicHtml).not.toMatch(EMOJI_RE)
  })

  it("ProjectApprovalsView renders project-scoped ApprovalsHub Kanban board without project selector", () => {
    const tickets = getOrgApprovalTickets(ADMIN_ORG)
    const revokedTicket = tickets.find(
      (t) => t.projectId === PROJECT.id && t.assignee.status === "revoked",
    )

    const html = renderToStaticMarkup(
      <ProjectApprovalsView
        org={ADMIN_ORG}
        project={PROJECT}
        initialSelectedTicketId={revokedTicket?.id}
      />,
    )
    expect(html).toContain('data-testid="project-approvals"')
    expect(html).toContain(`Scope: ${PROJECT.name}`)
    expect(html).toContain("Approvals &amp; Tasks")
    expect(html).toContain('data-testid="approvals-view-board"')
    expect(html).not.toContain('data-testid="approvals-project-filter"')
    expect(html).not.toMatch(EMOJI_RE)
  })

  it("BrandKitView inheritance bar distinguishes Inherited from Company vs Project override cleanly", () => {
    const customizedProfile = {
      ...MOCK_PROFILE,
      audience: "Asia-Pacific founders and executives preparing for the AI era (Book 2 override).",
      visualStyle: {
        ...MOCK_PROFILE.visualStyle,
        notes: "High-contrast crimson and slate editorial cards for Book 2 launch.",
      },
    }

    const html = renderToStaticMarkup(
      <ProjectBrandInheritanceBar profile={customizedProfile} org={ADMIN_ORG} />,
    )
    expect(html).toContain('data-testid="project-brand-inheritance-bar"')
    expect(html).toContain("Inherited from Company")
    expect(html).toContain("Project override")
    expect(html).toContain("Project Brand Kit overrides Company defaults for this project only.")
    expect(html).toContain(`/${ADMIN_ORG.slug}?section=brand`)
    expect(html).not.toMatch(EMOJI_RE)

    const brandKitSource = readFileSync(
      new URL("../views/brand-kit.tsx", import.meta.url),
      "utf8",
    )
    expect(brandKitSource).toContain("!IS_RELEASE && <ProjectBrandInheritanceBar")

    const appShellSource = readFileSync(
      new URL("../shell/app-shell.tsx", import.meta.url),
      "utf8",
    )
    expect(appShellSource).toContain("{IS_RELEASE && (")
  })
})
