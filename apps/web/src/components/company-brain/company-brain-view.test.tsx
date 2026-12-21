import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("../assistant/state", () => ({
  useAssistant: () => null,
}))

import type { Company } from "../../lib/entry-path"
import {
  analyzeBrainFileContent,
  applyCompanyBrainCompact,
  applyCompanyBrainImport,
  approveDocRevision,
  approveProposal,
  canApproveDocRevision,
  DEMO_BRAIN_SAMPLE_FILES,
  getCompanyBrainState,
  previewCompanyBrainCompact,
  previewCompanyBrainImport,
  recallCompanyBrain,
  resetCompanyBrainStore,
  setDocConnectorRevoked,
  undoCompanyBrainCompact,
} from "../../lib/company-brain"
import {
  countPendingApprovals,
  getOrgApprovalTickets,
  resetOrgApprovalTickets,
  updateOrgApprovalTickets,
} from "../approvals/approvals-data"
import { companyNavItems, DashboardNav } from "../shell/dashboard-nav"
import { buildCompanyBrainGraph } from "./company-brain-graph"
import {
  CompanyBrainCompactModal,
  CompanyBrainImportModal,
  CompanyBrainRecallModal,
} from "./company-brain-modals"
import { CompanyBrainView } from "./company-brain-view"

const ADMIN_ORG: Company = {
  id: "org-wo",
  slug: "workoptional",
  name: "WorkOptional",
  canCreate: true,
  projects: [
    { id: "proj-1", slug: "book-1", name: "Book 1: 10 Commandments", role: "owner", active: true },
    { id: "proj-2", slug: "book-2", name: "Book 2: AI Age", role: "owner", active: false },
  ],
}

const MEMBER_ORG: Company = {
  ...ADMIN_ORG,
  canCreate: false,
}

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u

afterEach(() => {
  resetCompanyBrainStore("workoptional")
  resetOrgApprovalTickets("workoptional")
})

describe("CompanyBrainView & Neural Constellation", () => {
  it("renders Company Brain header, Neural Map mode, and resizable split-pane with zero emojis or $ costs", () => {
    const html = renderToStaticMarkup(<CompanyBrainView org={ADMIN_ORG} />)
    expect(html).toContain('data-testid="company-brain"')
    expect(html).toContain("Company Brain")
    expect(html).toContain("Neural Map (3D)")
    expect(html).toContain("Structured List")
    expect(html).toContain("Add / Import")
    expect(html).toContain("Compact Brain")
    expect(html).toContain("Test Recall")
    expect(html).toContain('data-testid="split-pane-company-brain-3d"')
    expect(html).toContain('data-testid="company-brain-inspector"')
    expect(html).not.toMatch(EMOJI_RE)
    expect(html).not.toMatch(/\$\d/)
  })

  it("enforces Member view-only gating (hides Add / Import and Compact Brain, keeps Test Recall)", () => {
    const html = renderToStaticMarkup(<CompanyBrainView org={MEMBER_ORG} />)
    expect(html).toContain("View only")
    expect(html).not.toContain('data-testid="brain-add-import-btn"')
    expect(html).not.toContain('data-testid="brain-compact-btn"')
    expect(html).toContain('data-testid="brain-test-recall-btn"')
  })

  it("renders all 6 type-aware inspector views and keeps Agent & Project nodes strictly read-only", () => {
    // 1. Company Core
    const coreHtml = renderToStaticMarkup(
      <CompanyBrainView org={ADMIN_ORG} initialSelectedNodeId="company_core" />,
    )
    expect(coreHtml).toContain('data-testid="inspector-node-company-core"')
    expect(coreHtml).toContain("Company Core")
    expect(coreHtml).toContain("WorkOptional Brain")

    // 2. Knowledge Doc (external pending review + connector revoked enforcement)
    const state = getCompanyBrainState("workoptional")
    const externalDoc = state.docs.find((d) => d.approvalStatus === "in_review") ?? state.docs[0]!
    expect(canApproveDocRevision(externalDoc)).toBe(true)
    setDocConnectorRevoked("workoptional", externalDoc.id, true)
    const revokedDoc = getCompanyBrainState("workoptional").docs.find((d) => d.id === externalDoc.id)!
    expect(canApproveDocRevision(revokedDoc)).toBe(false)

    const docHtml = renderToStaticMarkup(
      <CompanyBrainView org={ADMIN_ORG} initialSelectedNodeId={`doc:${externalDoc.id}`} />,
    )
    expect(docHtml).toContain('data-testid="inspector-node-knowledge-doc"')
    expect(docHtml).toContain('data-testid="doc-revoked-alert"')
    expect(docHtml).toContain('data-testid="approve-doc-live-btn"')
    expect(docHtml).toContain("disabled")

    // Restore and approve works cleanly
    setDocConnectorRevoked("workoptional", externalDoc.id, false)
    expect(approveDocRevision("workoptional", externalDoc.id)).toBe(true)

    // 3. Memory Rule
    const rule = state.items[0]!
    const ruleHtml = renderToStaticMarkup(
      <CompanyBrainView org={ADMIN_ORG} initialSelectedNodeId={`rule:${rule.id}`} />,
    )
    expect(ruleHtml).toContain('data-testid="inspector-node-memory-rule"')
    expect(ruleHtml).toContain('data-testid="edit-via-preview-btn"')

    // 4. Proposal (In Review)
    const proposal = state.proposals[0]!
    const proposalHtml = renderToStaticMarkup(
      <CompanyBrainView org={ADMIN_ORG} initialSelectedNodeId={`proposal:${proposal.id}`} />,
    )
    expect(proposalHtml).toContain('data-testid="inspector-node-proposal"')
    expect(proposalHtml).toContain('data-testid="approve-proposal-btn"')

    // 5. Agent Brain (Coco — strictly read-only, zero write CTAs, public-only guard)
    const cocoHtml = renderToStaticMarkup(
      <CompanyBrainView org={ADMIN_ORG} initialSelectedNodeId="agent:coco" />,
    )
    expect(cocoHtml).toContain('data-testid="inspector-node-agent-brain"')
    expect(cocoHtml).toContain('data-testid="coco-security-notice"')
    expect(cocoHtml).toContain('data-testid="open-agent-brain-link"')
    const inspectorStart = cocoHtml.indexOf('data-testid="inspector-node-agent-brain"')
    const inspectorSlice = cocoHtml.slice(inspectorStart)
    expect(inspectorSlice).not.toContain('data-testid="approve-doc-live-btn"')
    expect(inspectorSlice).not.toContain('data-testid="edit-via-preview-btn"')

    // 6. Project Scope (strictly read-only, Project Isolation Guard, zero write CTAs)
    const projectHtml = renderToStaticMarkup(
      <CompanyBrainView org={ADMIN_ORG} initialSelectedNodeId="project:book-1" />,
    )
    expect(projectHtml).toContain('data-testid="inspector-node-project-scope"')
    expect(projectHtml).toContain('data-testid="project-isolation-guard"')
    expect(projectHtml).toContain('data-testid="open-project-link"')
  })

  it("keeps the core centered and distributes agents across both hemispheres consistently", () => {
    const state = getCompanyBrainState("workoptional")
    const { nodes } = buildCompanyBrainGraph(ADMIN_ORG, state)
    expect(nodes.find((n) => n.id === "company_core")?.position).toEqual([0, 0, 0])
    const agents = nodes.filter((n) => n.kind === "agent_brain")
    expect(agents.some((n) => n.position[0] < 0)).toBe(true)
    expect(agents.some((n) => n.position[0] > 0)).toBe(true)
    expect(nodes.every((n) => n.position.every(Number.isFinite))).toBe(true)
    expect(nodes.map((n) => n.position)).toEqual(
      buildCompanyBrainGraph(ADMIN_ORG, state).nodes.map((n) => n.position),
    )
  })

  it("enforces Coco visibility boundaries in the 3D neural graph (zero edges from internal nodes to Coco)", () => {
    const state = getCompanyBrainState("workoptional")
    const graph = buildCompanyBrainGraph(ADMIN_ORG, state)
    const nodeById = new Map(graph.nodes.map((n) => [n.id, n]))
    const cocoEdges = graph.edges.filter((e) => e.to === "agent:coco")
    expect(cocoEdges.length).toBeGreaterThan(0)
    for (const edge of cocoEdges) {
      const source = nodeById.get(edge.from)
      expect(source?.visibility).not.toBe("internal")
    }
  })

  it("supports Structured List mode across all 4 tabs and modals (Analyze & Preview, Compact + Undo, Test Recall)", () => {
    const state = getCompanyBrainState("workoptional")
    const listHtml = renderToStaticMarkup(
      <CompanyBrainView org={ADMIN_ORG} initialMode="list" initialListTab="docs" />,
    )
    expect(listHtml).toContain('data-testid="company-brain-structured-list"')
    expect(listHtml).toContain('data-testid="split-pane-company-brain-list"')
    expect(listHtml).toContain("Knowledge Sources")
    expect(listHtml).toContain("Memory &amp; Rules")
    expect(listHtml).toContain("Pending Review")
    expect(listHtml).toContain("Activity &amp; Compact")

    // Mandatory 2-step Analyze & Preview workflow
    const importModalHtml = renderToStaticMarkup(
      <CompanyBrainImportModal
        orgSlug="workoptional"
        state={state}
        initial={{ mode: "add" }}
        onClose={() => {}}
        onApplied={() => {}}
      />,
    )
    expect(importModalHtml).toContain('data-testid="company-brain-import-modal"')
    expect(importModalHtml).toContain('data-testid="brain-file-dropzone"')
    expect(importModalHtml).toContain("Upload Files")
    expect(importModalHtml).toContain("Analyze before saving")

    const analyzed = analyzeBrainFileContent({
      name: DEMO_BRAIN_SAMPLE_FILES[0]!.name,
      sizeBytes: DEMO_BRAIN_SAMPLE_FILES[0]!.content.length,
      text: DEMO_BRAIN_SAMPLE_FILES[0]!.content,
    })
    expect(analyzed.items).toHaveLength(3)
    expect(analyzed.items[0]!.category).toBe("product")
    expect(analyzed.items[1]!.visibility).toBe("internal")
    expect(analyzed.items[2]!.category).toBe("policy")
    expect(analyzed.items[2]!.pinned).toBe(true)

    const analyzedFaq = analyzeBrainFileContent({
      name: DEMO_BRAIN_SAMPLE_FILES[1]!.name,
      sizeBytes: DEMO_BRAIN_SAMPLE_FILES[1]!.content.length,
      text: DEMO_BRAIN_SAMPLE_FILES[1]!.content,
    })
    expect(analyzedFaq.items).toHaveLength(2)
    expect(analyzedFaq.items[0]!.category).toBe("faq")
    expect(analyzedFaq.items[0]!.visibility).toBe("channel")
    expect(analyzedFaq.items[0]!.channelTarget).toBe("website")

    const preview = previewCompanyBrainImport(state, [
      {
        title: "Return guarantee test",
        category: "brand",
        visibility: "public",
        content: "We guarantee 15% annual returns for early readers.",
      },
    ])
    expect(preview.items.length).toBe(1)
    expect(preview.items[0]!.incoming.visibility).toBe("public")
    applyCompanyBrainImport("workoptional", [
      { incoming: preview.items[0]!.incoming, resolution: "import" },
    ])
    expect(getCompanyBrainState("workoptional").items.some((i) => i.title === "Return guarantee test")).toBe(true)

    // Compact Brain dry-run + apply + Undo snapshot
    const updatedState = getCompanyBrainState("workoptional")
    const compactPreview = previewCompanyBrainCompact(updatedState)
    expect(compactPreview.protectedPinnedCount).toBeGreaterThan(0)
    const compactHtml = renderToStaticMarkup(
      <CompanyBrainCompactModal
        orgSlug="workoptional"
        state={updatedState}
        onClose={() => {}}
        onApplied={() => {}}
      />,
    )
    expect(compactHtml).toContain('data-testid="company-brain-compact-modal"')
    expect(compactHtml).toContain('data-testid="brain-compact-budget-card"')
    expect(compactHtml).toContain('data-testid="brain-last-compacted"')
    expect(compactHtml).toContain('data-testid="company-brain-run-compact-preview-btn"')
    expect(compactHtml).toContain("1M recommended tokens")
    expect(compactHtml).toContain("pinned rules are strictly protected")

    const compactRes = applyCompanyBrainCompact("workoptional")
    expect(compactRes.snapshotId).toBeTruthy()
    expect(undoCompanyBrainCompact("workoptional", compactRes.snapshotId)).toBe(true)

    // Test Recall with Coco Public strictly blocking internal items
    const recallHtml = renderToStaticMarkup(
      <CompanyBrainRecallModal state={updatedState} onClose={() => {}} />,
    )
    expect(recallHtml).toContain('data-testid="company-brain-recall-modal"')
    expect(recallHtml).toContain("matchMode: keyword")

    const cocoRecall = recallCompanyBrain(updatedState, "refund policy margin", {
      audience: "public",
      channel: "website",
      agentId: "coco",
    })
    expect(cocoRecall.matchMode).toBe("keyword")
    expect(cocoRecall.blockedInternalCount).toBeGreaterThan(0)
    expect(cocoRecall.hits.every((h) => h.visibility !== "internal")).toBe(true)
  })

  it("renders live sidebar badges for Approvals & Tasks, Company Brain proposals, and Connectors alerts", () => {
    const initialTickets = getOrgApprovalTickets(ADMIN_ORG)
    const initialPending = countPendingApprovals(initialTickets)
    expect(initialPending).toBeGreaterThan(0)

    const items = companyNavItems({
      org: ADMIN_ORG,
      hasAssets: false,
      inProject: false,
      activeSection: "brain",
      tasksBadge: initialPending,
      brainBadge: getCompanyBrainState("workoptional").proposals.length,
      connectorsBadge: 1,
      connectorsAlertDot: true,
    })

    const navHtml = renderToStaticMarkup(
      <DashboardNav label="Main navigation" org={ADMIN_ORG} companyItems={items} />,
    )
    expect(navHtml).toContain('data-testid="nav-company-tasks"')
    expect(navHtml).toContain(`>${initialPending}<`)
    expect(navHtml).toContain('data-testid="nav-company-brain"')
    expect(navHtml).toContain('data-testid="section-alert-settings"')

    // Resolving a ticket decrements pending count live
    updateOrgApprovalTickets(ADMIN_ORG, (prev) =>
      prev.map((t, idx) => (idx === 0 ? { ...t, status: "executed" } : t)),
    )
    expect(countPendingApprovals(getOrgApprovalTickets(ADMIN_ORG))).toBe(initialPending - 1)

    // Approving all brain proposals clears brain badge
    const proposals = [...getCompanyBrainState("workoptional").proposals]
    for (const p of proposals) {
      approveProposal("workoptional", p.id)
    }
    expect(getCompanyBrainState("workoptional").proposals.length).toBe(0)
  })
})
