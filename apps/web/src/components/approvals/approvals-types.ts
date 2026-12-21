import type { AgentId } from "../../lib/mock"

export type TicketKind = "go_approval" | "brain_digest" | "project_task"

export type TicketStatus =
  | "pending"
  | "approved_executing"
  | "executed"
  | "changes_requested"
  | "rejected"
  | "expired"
  | "completed"

export type AssigneeStatus = "active" | "revoked" | "removed"

export type TicketAssignee = {
  id: string
  name: string
  role: string
  status: AssigneeStatus
}

export type TicketRequester =
  | { kind: "agent"; id: AgentId; name: string; versionLabel?: string }
  | { kind: "user"; id: string; name: string }

export type TicketAuditEntry = {
  id: string
  at: string
  actor: string
  action: string
  note?: string
}

export type DigestLessonItem = {
  id: string
  agentId: AgentId
  agentName: string
  title: string
  proposedRule: string
  evidence: string
  status: "pending" | "approved" | "dismissed"
}

export type PostArtifact = {
  kind: "post"
  platform: "Facebook" | "LinkedIn" | "Instagram"
  accountName: string
  body: string
  ctaUrl?: string
  scheduledSlot?: string
  visualSummary?: string
  imageUrl?: string
}

export type EmailArtifact = {
  kind: "email"
  from: string
  to: string
  subject: string
  body: string
  signature?: string
}

export type ScriptArtifact = {
  kind: "script"
  filename: string
  markdown: string
}

export type ImageArtifact = {
  kind: "image"
  filename: string
  dimensions: string
  imageUrl?: string
  alt: string
  caption?: string
}

export type VideoArtifact = {
  kind: "video"
  filename: string
  aspectRatio: string
  duration: string
  caption: string
  videoUrl?: string
  posterUrl?: string
  storyboardFrames: Array<{
    time: string
    visual: string
    voiceover: string
  }>
  scriptMarkdown?: string
}

export type ApprovalArtifact =
  | PostArtifact
  | EmailArtifact
  | ScriptArtifact
  | ImageArtifact
  | VideoArtifact

export type GoMetadata = {
  tool: string
  targetChannel: string
  runId: string
  checkpointRef: string
  revision: number
  contentHash: string
  idempotencyKey: string
}

export type ApprovalTicket = {
  id: string
  title: string
  kind: TicketKind
  status: TicketStatus
  projectId: string | null
  projectName: string
  projectHref?: string
  requestedBy: TicketRequester
  assignee: TicketAssignee
  createdAt: string
  expiresAt?: string
  dueAt?: string
  reason: string
  linkedRunId?: string
  go?: GoMetadata
  digestLessons?: DigestLessonItem[]
  artifact?: ApprovalArtifact
  auditTrail: TicketAuditEntry[]
  isLiveInboxItem?: boolean
}

export type LiveInboxTaskRow = {
  id: string
  title: string | null
  workspace_id: string
  kind: string | null
}

export type ApprovalsTab = "all" | "go_approval" | "brain_digest" | "project_task" | "resolved"
