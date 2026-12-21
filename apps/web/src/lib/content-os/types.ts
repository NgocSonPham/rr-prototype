export type ContentPlatform =
  | "facebook"
  | "instagram"
  | "linkedin"
  | "x"
  | "youtube"
  | "email"
  | "website"

export type ContentOriginType = "workflow" | "idea" | "chat" | "campaign" | "manual"

export type ContentApprovalStatus = "draft" | "waiting_go" | "approved" | "changes_requested"

export type ContentReleaseStatus = "unscheduled" | "scheduled" | "published" | "failed"

export type ContentMetrics = {
  impressions: number
  likes: number
  comments: number
  clicks: number
  engagementRate: number
}

export type PostVersion = { feedback?:string; mediaUrls?: string[]; copy: string; platform: ContentPlatform; label: string; prompt?: string }

export type ContentItem = {
  batchId?: string
  threadId?: string
  turnId?: string
  topicId?: string
  workflowId?: string
  workflowName?: string
  versions?: PostVersion[]
  groupTitle?: string
  groupKind?: "campaign" | "chat"
  contentType?: string
  id: string
  orgSlug: string
  projectId: string | null
  projectName: string
  campaignId: string | null
  campaignName: string | null
  platform: ContentPlatform
  format: string
  title: string
  copy: string
  mediaUrl: string | null
  mediaUrls?: string[]
  originType: ContentOriginType
  originLabel: string
  originHref: string | null
  author: string
  approvalStatus: ContentApprovalStatus
  releaseStatus: ContentReleaseStatus
  scheduledDate: string | null
  scheduledTime: string | null
  liveUrl: string | null
  metrics: ContentMetrics | null
  reviewerNote?: string | null
  createdAt: string
  updatedAt: string
}

export type ContentScopeContext = {
  activeProjectId: string | null
  showAllCompany?: boolean
  canSeeAllProjects: boolean
  allowedProjectIds: readonly string[]
}

export type ContentFilterOptions = {
  campaign?: string
  contentType?: string
  source?: string
  tab?: "all" | "drafts" | "approval" | "scheduled" | "published"
  platform?: "all" | ContentPlatform
  origin?: "all" | ContentOriginType
  search?: string
  sort?: "updated" | "scheduled"
}

export type IdeaGroup = "unassigned" | "todo" | "in_progress" | "done"

export type IdeaNote = {
  id: string
  orgSlug: string
  projectId: string | null
  group: IdeaGroup
  tag: string
  title: string
  note: string
  mediaUrl: string | null
  source: string
  updatedAt: string
}

export type ContentTemplate = {
  id: string
  platform: ContentPlatform
  name: string
  summary: string
  starterCopy: string
  skillLabel: string
}

export type TrendFeedSource = {
  id: string
  name: string
  category: string
  active: boolean
  signalsToday: number
}

export type ApprovalKanbanColumn = "waiting_go" | "in_progress" | "approved" | "done"

export type OperationalTask = {
  id: string
  orgSlug: string
  projectId: string | null
  title: string
  subtitle: string
  assignee: string
  priority: "high" | "normal"
  status: ApprovalKanbanColumn
  dueLabel: string
}

export type ApprovalKanbanCard =
  | {
      id: string
      entityType: "content"
      column: ApprovalKanbanColumn
      content: ContentItem
      title: string
      subtitle: string
      projectId: string | null
      projectName: string
    }
  | {
      id: string
      entityType: "task"
      column: ApprovalKanbanColumn
      task: OperationalTask
      title: string
      subtitle: string
      projectId: string | null
      projectName: string
    }

export type InsightsRange = "7d" | "30d" | "mtd" | "last"
