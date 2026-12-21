import * as React from "react"
import type { Company } from "../../lib/entry-path"
import type { AgentId } from "../../lib/mock"
import {
  getCompanyBrainState,
  subscribeCompanyBrain,
  type BrainVisibility,
  type CompanyBrainDoc,
  type CompanyBrainItem,
  type CompanyBrainProposal,
  type CompanyBrainState,
} from "../../lib/company-brain"

export type BrainNodeKind =
  | "company_core"
  | "knowledge_doc"
  | "memory_rule"
  | "in_review"
  | "agent_brain"
  | "project_scope"

export type BrainGraphFilter = "all" | "public" | "internal" | "pending" | "agents" | "projects"

export type BrainGraphNode = {
  id: string
  kind: BrainNodeKind
  label: string
  sublabel: string
  summary: string
  visibility: BrainVisibility
  colorHex: string
  radius: number
  position: [number, number, number]
  pulse?: boolean
  revoked?: boolean
  doc?: CompanyBrainDoc
  item?: CompanyBrainItem
  proposal?: CompanyBrainProposal
  agentId?: AgentId
  agentRole?: string
  projectSlug?: string
  projectName?: string
  connectedSourceIds?: string[]
}

export type BrainGraphEdge = {
  id: string
  from: string
  to: string
  tone: "core" | "public" | "internal" | "project"
}

export type BrainGraphModel = {
  nodes: BrainGraphNode[]
  edges: BrainGraphEdge[]
}

const FEATURED_AGENTS: ReadonlyArray<{
  id: AgentId
  name: string
  role: string
  publicOnly: boolean
  summary: string
}> = [
  {
    id: "coco",
    name: "Coco",
    role: "Public Replies",
    publicOnly: true,
    summary:
      "Omnichannel customer specialist (Website, Email, Telegram). Strictly recalls Public and matching Channel sources only.",
  },
  {
    id: "inky",
    name: "Inky",
    role: "Content Creator",
    publicOnly: false,
    summary: "Crafts posts, landing pages, and scripts grounded in Brand Voice, product facts, and policies.",
  },
  {
    id: "closer",
    name: "Cleo",
    role: "Lead Closer",
    publicOnly: false,
    summary: "Scores warm inquiries handed off from Coco and drafts tailored follow-ups under GO approval.",
  },
  {
    id: "scout",
    name: "Scout",
    role: "Analyst",
    publicOnly: false,
    summary: "Cross-checks market insights against verified Company Brain facts and compiles daily digests.",
  },
  {
    id: "ollie",
    name: "Ollie",
    role: "Brand Keeper",
    publicOnly: false,
    summary: "Guards brand voice and compliance policies; proposes Company Brain updates for Admin review.",
  },
  {
    id: "chief",
    name: "Chief of Staff",
    role: "Orchestrator",
    publicOnly: false,
    summary: "Coordinates launch milestones and priorities across projects using shared Company Brain context.",
  },
]

export function useLiveCompanyBrain(orgSlug: string): CompanyBrainState {
  return React.useSyncExternalStore(
    React.useCallback((cb) => subscribeCompanyBrain(orgSlug, cb), [orgSlug]),
    () => getCompanyBrainState(orgSlug),
    () => getCompanyBrainState(orgSlug),
  )
}

function docColorHex(doc: CompanyBrainDoc): string {
  if (doc.connectorRevoked) return "#ef4444"
  if (doc.approvalStatus === "in_review" || doc.ingestionStatus === "processing" || doc.ingestionStatus === "pending") {
    return "#f59e0b"
  }
  return doc.visibility === "internal" ? "#6366f1" : "#3b82f6"
}

// Alternate hemispheres and spread each layer with a golden-angle spiral.
function neuralPoint(index: number, total: number, depth: number): [number, number, number] {
  const side = index % 2 ? -1 : 1
  const angle = Math.floor(index / 2) * 2.39996 + side * 0.55 + depth * 2
  const y = (2 * (index + 0.5)) / total - 1
  const radial = Math.sqrt(1 - y * y)
  return [
    side * (39 + 31 * depth * radial * Math.cos(angle)),
    y * depth * 56,
    radial * depth * 68 * Math.sin(angle),
  ]
}

export function buildCompanyBrainGraph(org: Company, state: CompanyBrainState): BrainGraphModel {
  const nodes: BrainGraphNode[] = []
  const edges: BrainGraphEdge[] = []

  // 1. Center Core
  nodes.push({
    id: "company_core",
    kind: "company_core",
    label: `${org.name} Brain`,
    sublabel: "Company Core",
    summary: `Shared organizational knowledge graph for ${org.name}. Governs verified sources, pinned rules, and audience visibility across agents.`,
    visibility: "internal",
    colorHex: "#e11d48",
    radius: 9.2,
    position: [0, 0, 0],
  })

  // 2. Inner layer: Knowledge Docs + Memory Rules + Pending Proposals
  const innerCount = state.docs.length + state.items.length + state.proposals.length
  let innerIdx = 0

  const publicSourceNodeIds: string[] = []
  const allLiveSourceNodeIds: string[] = []

  for (const doc of state.docs) {
    const nodeId = `doc:${doc.id}`
    const pos = neuralPoint(innerIdx, innerCount, 0.68)
    innerIdx += 1
    const isPublicOrChannel = doc.visibility === "public" || doc.visibility === "channel"
    nodes.push({
      id: nodeId,
      kind: "knowledge_doc",
      label: doc.title,
      sublabel: doc.connectorRevoked
        ? "Connector revoked"
        : `${doc.approvalStatus === "live" ? "Live" : "In review"} · ${doc.visibility}`,
      summary: doc.summary,
      visibility: doc.visibility,
      colorHex: docColorHex(doc),
      radius: 5.2,
      position: pos,
      pulse: doc.approvalStatus === "in_review" || Boolean(doc.connectorRevoked),
      revoked: Boolean(doc.connectorRevoked),
      doc,
    })
    edges.push({
      id: `e:core:${nodeId}`,
      from: "company_core",
      to: nodeId,
      tone: isPublicOrChannel ? "public" : "core",
    })
    if (!doc.connectorRevoked && doc.approvalStatus === "live") {
      allLiveSourceNodeIds.push(nodeId)
      if (isPublicOrChannel) publicSourceNodeIds.push(nodeId)
    }
  }

  for (const item of state.items) {
    const nodeId = `rule:${item.id}`
    const pos = neuralPoint(innerIdx, innerCount, 0.68)
    innerIdx += 1
    const isPublicOrChannel = item.visibility === "public" || item.visibility === "channel"
    nodes.push({
      id: nodeId,
      kind: "memory_rule",
      label: item.title,
      sublabel: item.pinned ? `Pinned · ${item.visibility}` : `${item.category} · ${item.visibility}`,
      summary: item.content,
      visibility: item.visibility,
      colorHex: item.enabled ? "#10b981" : "#64748b",
      radius: item.pinned ? 5.0 : 4.2,
      position: pos,
      item,
    })
    edges.push({
      id: `e:core:${nodeId}`,
      from: "company_core",
      to: nodeId,
      tone: isPublicOrChannel ? "public" : "internal",
    })
    if (item.enabled) {
      allLiveSourceNodeIds.push(nodeId)
      if (isPublicOrChannel) publicSourceNodeIds.push(nodeId)
    }
  }

  for (const proposal of state.proposals) {
    const nodeId = `proposal:${proposal.id}`
    const pos = neuralPoint(innerIdx, innerCount, 0.68)
    innerIdx += 1
    nodes.push({
      id: nodeId,
      kind: "in_review",
      label: `Proposal: ${proposal.title}`,
      sublabel: `Pending · by ${proposal.proposedBy}`,
      summary: proposal.reason,
      visibility: proposal.visibility,
      colorHex: "#f59e0b",
      radius: 4.7,
      position: pos,
      pulse: true,
      proposal,
    })
    edges.push({
      id: `e:core:${nodeId}`,
      from: "company_core",
      to: nodeId,
      tone: "core",
    })
  }

  // 3. Outer layer: Agent Brains (strictly visibility-scoped edges!)
  FEATURED_AGENTS.forEach((agent, idx) => {
    const nodeId = `agent:${agent.id}`
    const pos = neuralPoint(idx, FEATURED_AGENTS.length, 1)
    const connectedSourceIds = agent.publicOnly
      ? publicSourceNodeIds.slice(0, 5)
      : allLiveSourceNodeIds.slice(0, 4)

    nodes.push({
      id: nodeId,
      kind: "agent_brain",
      label: `${agent.name} · ${agent.role}`,
      sublabel: agent.publicOnly ? "Public & Channel only" : "Company Specialist",
      summary: agent.summary,
      visibility: agent.publicOnly ? "public" : "internal",
      colorHex: "#8b5cf6",
      radius: 6.0,
      position: pos,
      agentId: agent.id,
      agentRole: agent.role,
      connectedSourceIds,
    })

    for (const srcId of connectedSourceIds) {
      edges.push({
        id: `e:${srcId}:${nodeId}`,
        from: srcId,
        to: nodeId,
        tone: agent.publicOnly ? "public" : "internal",
      })
    }
  })

  // 4. Periphery: Isolated Projects
  const projectList =
    org.projects.length > 0
      ? org.projects.map((p) => ({ slug: p.slug, name: p.name }))
      : [{ slug: "book-2-ai-age", name: "Book 2 · The Ten Commandments for the AI Age" }]

  projectList.forEach((proj, idx) => {
    const nodeId = `project:${proj.slug}`
    const pos = neuralPoint(idx, projectList.length, 1.16)
    const inherited = allLiveSourceNodeIds.slice(0, 4)
    nodes.push({
      id: nodeId,
      kind: "project_scope",
      label: `Project · ${proj.name}`,
      sublabel: "Isolated project scope",
      summary: `Isolated project workspace for ${proj.name}. Reads Company Brain downward; project data never leaks upward unless promoted by an Admin.`,
      visibility: "internal",
      colorHex: "#06b6d4",
      radius: 6.6,
      position: pos,
      projectSlug: proj.slug,
      projectName: proj.name,
      connectedSourceIds: inherited,
    })

    edges.push({
      id: `e:agent:inky:${nodeId}`,
      from: "agent:inky",
      to: nodeId,
      tone: "project",
    })
    edges.push({
      id: `e:agent:coco:${nodeId}`,
      from: "agent:coco",
      to: nodeId,
      tone: "project",
    })
  })

  return { nodes, edges }
}

export function matchesBrainGraphFilter(
  node: BrainGraphNode,
  filter: BrainGraphFilter,
  query: string,
): boolean {
  if (filter === "public") {
    const isPublic = node.visibility === "public" || node.visibility === "channel"
    if (!isPublic && node.id !== "company_core" && node.agentId !== "coco") return false
  } else if (filter === "internal") {
    if (node.visibility !== "internal" && node.id !== "company_core") return false
  } else if (filter === "pending") {
    const isPending =
      node.kind === "in_review" ||
      (node.kind === "knowledge_doc" &&
        (node.doc?.approvalStatus === "in_review" ||
          node.doc?.ingestionStatus === "processing" ||
          Boolean(node.revoked)))
    if (!isPending && node.id !== "company_core") return false
  } else if (filter === "agents") {
    if (node.kind !== "agent_brain" && node.id !== "company_core") return false
  } else if (filter === "projects") {
    if (node.kind !== "project_scope" && node.id !== "company_core") return false
  }

  const q = query.trim().toLowerCase()
  if (q) {
    const hay = `${node.label} ${node.sublabel} ${node.summary}`.toLowerCase()
    return hay.includes(q)
  }
  return true
}
