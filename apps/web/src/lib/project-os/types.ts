import type {
  BrainChannelTarget,
  BrainVisibility,
  CompanyBrainCategory,
  CompanyBrainCompactPreview,
  CompanyBrainDoc,
  CompanyBrainImportPreview,
  CompanyBrainImportResolutionEntry,
  CompanyBrainItem,
  CompanyBrainRecallHit,
  IncomingBrainItem,
} from "../company-brain"

/* -------------------------------------------------------------------------- */
/* Project Brain (isolated + explicit promote)                                */
/* -------------------------------------------------------------------------- */

export type ProjectBrainItem = CompanyBrainItem & {
  projectId: string
  promotedToCompanyId?: string
  promotedAt?: string
}

export type ProjectBrainDoc = CompanyBrainDoc & {
  projectId: string
}

export type ProjectBrainActivityAction =
  | "imported"
  | "compacted"
  | "updated"
  | "reverted"
  | "promoted"

export type ProjectBrainActivity = {
  id: string
  at: string
  action: ProjectBrainActivityAction
  detail: string
  snapshotId?: string
  companyItemId?: string
}

export type ProjectBrainSnapshot = {
  id: string
  createdAt: string
  label: string
  projectId: string
  items: ProjectBrainItem[]
  docs: ProjectBrainDoc[]
}

export type ProjectBrainState = {
  items: ProjectBrainItem[]
  docs: ProjectBrainDoc[]
  activity: ProjectBrainActivity[]
  snapshots: ProjectBrainSnapshot[]
  lastIndexedAt: string
}

export type ProjectBrainImportPreview = CompanyBrainImportPreview
export type ProjectBrainImportResolutionEntry = CompanyBrainImportResolutionEntry
export type ProjectBrainIncomingItem = IncomingBrainItem

export type ProjectBrainImportApplyResult = {
  state: ProjectBrainState
  addedCount: number
  replacedCount: number
  skippedCount: number
  addedIds: string[]
  replacedIds: string[]
}

export type ProjectBrainCompactPreview = Omit<
  CompanyBrainCompactPreview,
  "staleItems" | "protectedPinnedItems"
> & {
  staleItems: ProjectBrainItem[]
  protectedPinnedItems: ProjectBrainItem[]
}

export type ProjectBrainCompactResult = {
  snapshotId: string
  snapshot: ProjectBrainSnapshot
  archivedItemIds: string[]
  mergedItemIds: string[]
  state: ProjectBrainState
}

export type ProjectCombinedRecallHit = CompanyBrainRecallHit & {
  originScope: "project_only" | "company_inherited"
}

export type ProjectCombinedRecallResult = {
  hits: ProjectCombinedRecallHit[]
  projectHitCount: number
  inheritedCompanyHitCount: number
  blockedInternalCount: number
  matchMode: "keyword"
}

export type PromoteClassification = "new" | "duplicate" | "conflict"

export type PromotePreviewResult = {
  projectItem: ProjectBrainItem
  classification: PromoteClassification
  matchedCompanyItemId?: string
  matchedCompanyTitle?: string
  reason: string
  warningNote: string
}

export type PromoteToCompanyResolution = "import" | "replace" | "skip"

export type PromoteToCompanyResult = {
  ok: boolean
  resolution: PromoteToCompanyResolution
  projectItem: ProjectBrainItem
  companyItemId?: string
  addedCount: number
  replacedCount: number
  skippedCount: number
  reason?: string
}

export type ProjectBrainItemPatch = Partial<
  Pick<
    ProjectBrainItem,
    | "title"
    | "content"
    | "category"
    | "visibility"
    | "channelTarget"
    | "pinned"
    | "enabled"
    | "source"
    | "hits"
  >
>

/* -------------------------------------------------------------------------- */
/* Project Campaigns × Workflows (zero currency/spend data)                   */
/* -------------------------------------------------------------------------- */

export type ProjectCampaignStatus = "active" | "draft" | "paused" | "completed" | "archived"
export type ProjectCampaignHealth = "on_track" | "needs_attention" | "at_risk"
export type ProjectCampaignChannel = "website" | "facebook" | "linkedin" | "email" | "telegram"

export type ProjectCampaign = {
  sourceTurn?: string
  id: string
  projectId: string
  name: string
  goal: string
  timeframe: string
  status: ProjectCampaignStatus
  health: ProjectCampaignHealth
  deliverablesReady: number
  deliverablesTotal: number
  waitingGoCount: number
  attachedWorkflowIds: string[]
  channels: ProjectCampaignChannel[]
  ownerName: string
  updatedAt: string
}

export type ProjectCampaignsState = {
  campaigns: ProjectCampaign[]
}

export type CreateProjectCampaignInput = {
  sourceTurn?: string
  name: string
  goal: string
  timeframe: string
  status?: ProjectCampaignStatus
  health?: ProjectCampaignHealth
  deliverablesReady?: number
  deliverablesTotal?: number
  waitingGoCount?: number
  attachedWorkflowIds?: string[]
  channels?: ProjectCampaignChannel[]
  ownerName?: string
}

/* -------------------------------------------------------------------------- */
/* Omnichannel Conversations & Smart Leads Intel                             */
/* -------------------------------------------------------------------------- */

export type ConversationChannelKind = "linkedin" | "website" | "facebook" | "email" | "telegram"
export type ConversationHandlerMode = "coco_auto" | "cleo_handoff" | "human_takeover"

export type ConversationIntel = {
  channel: ConversationChannelKind
  channelLabel: string
  handler: ConversationHandlerMode
  cleoScore: number
  intentTag: string
  summary: string
  citedPublicSources: string[]
  blockedInternalCount: number
}

export type LeadSourceChannel = ConversationChannelKind | "speaking_event" | "csv_import"

export type LeadSmartIntel = {
  icpScore: number
  intentSignal: string
  sourceChannel: LeadSourceChannel
  consentAt: string | null
  consentSource: string
  credibilityNote: string
  recommendedWorkflowId: string
  recommendedTone: string
}

export type BrandFieldStatus = "inherited" | "overridden" | "unset"

export type BrandFieldInheritance = {
  key: string
  status: BrandFieldStatus
  effectiveValue: string | undefined
  companyValue: string | undefined
  projectValue: string | undefined
}

export type { BrainChannelTarget, BrainVisibility, CompanyBrainCategory }

/* -------------------------------------------------------------------------- */
/* Slice P4: Full-Page Campaign Detail                                        */
/* -------------------------------------------------------------------------- */

export type CampaignGoalCategory = "acquisition" | "output" | "conversion" | "engagement"
export type CampaignGoalPace = "ahead" | "on_track" | "behind"

export type CampaignGoal = {
  id: string
  title: string
  category: CampaignGoalCategory
  unit: string
  current: number
  target: number
  sourceLabel: string
  trendDelta?: string
  paceStatus: CampaignGoalPace
}

export type CampaignGoalPresetId = "book_launch" | "lead_gen" | "website_conversion"

export type CampaignPhaseStatus = "done" | "active" | "upcoming"

export type CampaignPhase = {
  id: string
  name: string
  startDay: number
  endDay: number
  status: CampaignPhaseStatus
}

export type CampaignGanttStatus = "done" | "running" | "waiting_go" | "late" | "not_started"
export type CampaignGanttChannel = ProjectCampaignChannel | "video" | "strategy"

export type CampaignGanttAgentId =
  | "inky"
  | "milo"
  | "cleo"
  | "scout"
  | "ollie"
  | "coco"
  | "vero"
  | "pixel"

export type CampaignGanttTask = {
  code: string
  title: string
  agentId: CampaignGanttAgentId
  phaseId: string
  channel: CampaignGanttChannel
  plannedStartDay: number
  plannedEndDay: number
  actualStartDay: number | null
  actualEndDay: number | null
  status: CampaignGanttStatus
  daysLate: number
  standing?: boolean
  deps: string[]
  deliverableId?: string
  workflowId?: string
}

export type CampaignDeliverableKind = "post" | "image" | "video" | "carousel" | "email" | "doc"
export type CampaignDeliverableStatus =
  | "draft"
  | "waiting_go"
  | "scheduled"
  | "published"
  | "changes_requested"

export type ChannelPublicationStatus = "draft" | "waiting_go" | "scheduled" | "published" | "failed"

export type ChannelPublicationMetrics = {
  views?: number
  engagements?: number
  clicks?: number
  leads?: number
}

export type ChannelPublication = {
  channel: ProjectCampaignChannel
  accountHandle: string
  status: ChannelPublicationStatus
  publishedUrl?: string
  publishedAt?: string
  scheduledFor?: string
  metrics?: ChannelPublicationMetrics
}

export type CampaignDeliverableArtifact =
  | {
      kind: "post"
      platform: string
      accountName: string
      body: string
      hashtags?: string[]
      mediaNote?: string
      previewUrl?: string
    }
  | {
      kind: "email"
      from: string
      to: string
      subject: string
      previewText?: string
      body: string
      signature?: string
    }
  | {
      kind: "script"
      filename: string
      markdown: string
    }
  | {
      kind: "image"
      filename: string
      dimensions: string
      alt: string
      caption?: string
      previewUrl?: string
      accentColor?: string
    }
  | {
      kind: "video"
      filename: string
      duration: string
      aspectRatio: string
      caption: string
      previewUrl?: string
      storyboard?: string[]
      scriptMarkdown?: string
    }

export type CampaignSavedAssetRef = {
  threadId?: string
  assetId: string
  name: string
  scope: "project" | "chat"
  origin: string
  category: string
  mime: string
}

export type CampaignDeliverableApprovalMeta = {
  approvalId: string
  requestedAt: string
  approverName: string
  revisionNote?: string
  decidedAt?: string
  decidedBy?: string
}

export type CampaignDeliverable = {
  id: string
  code: string
  title: string
  kind: CampaignDeliverableKind
  status: CampaignDeliverableStatus
  agentId: CampaignGanttAgentId
  workflowId: string
  workflowName: string
  runId: string
  phaseId: string
  createdAt: string
  updatedAt: string
  publications: ChannelPublication[]
  artifact: CampaignDeliverableArtifact
  savedAsset: CampaignSavedAssetRef
  approvalMeta?: CampaignDeliverableApprovalMeta
}

export type CampaignWorkflowRunStatus = "succeeded" | "waiting_go" | "running" | "failed"

export type CampaignWorkflowRun = {
  id: string
  workflowId: string
  workflowName: string
  startedAt: string
  durationSec: number
  status: CampaignWorkflowRunStatus
  triggeredBy: string
  deliverableIds: string[]
  summary: string
}

export type CampaignScoutRecommendationStatus = "open" | "applied" | "dismissed"

export type CampaignScoutRecommendation = {
  id: string
  title: string
  rationale: string
  impactLabel: string
  targetWorkflowId?: string
  status: CampaignScoutRecommendationStatus
}

export type CampaignTeamRole = "owner" | "approver" | "follower"
export type CampaignNotifyEvent = "waiting_go" | "phase_change" | "health_drop" | "published"

export type CampaignTeamMember = {
  id: string
  name: string
  email: string
  role: CampaignTeamRole
  status: "active" | "revoked"
  notifyOn: CampaignNotifyEvent[]
}

export type CampaignBriefOverride = {
  angle: string
  targetAudience: string
  primaryOffer: string
  keyMessages: string[]
}

export type CampaignFunnelMetrics = {
  publishedOutputs: number
  totalReach: number
  engagements: number
  consentedLeads: number
  warmHandoffs: number
  preOrderConversions: number
}

export type CampaignDetailRecord = {
  campaignId: string
  startDateIso: string
  totalDays: number
  currentDay: number
  phases: CampaignPhase[]
  ganttTasks: CampaignGanttTask[]
  goals: CampaignGoal[]
  deliverables: CampaignDeliverable[]
  runs: CampaignWorkflowRun[]
  funnel: CampaignFunnelMetrics
  scoutRecommendations: CampaignScoutRecommendation[]
  team: CampaignTeamMember[]
  briefOverride: CampaignBriefOverride
  updatedAt: string
}

export type CampaignDetailState = {
  byCampaignId: Record<string, CampaignDetailRecord>
}

export type CampaignHealthChannelBreakdown = {
  channel: ProjectCampaignChannel
  published: number
  scheduled: number
  waitingGo: number
  views: number
  engagements: number
  leads: number
}

export type CampaignHealthEvaluation = {
  health: ProjectCampaignHealth
  score: number
  reasons: string[]
  waitingGoCount: number
  publishedCount: number
  scheduledCount: number
  draftCount: number
  lateTasksCount: number
  channelBreakdown: CampaignHealthChannelBreakdown[]
}

export type CampaignGanttSummary = {
  done: number
  total: number
  late: CampaignGanttTask[]
  waitingGo: CampaignGanttTask[]
  activePhaseName: string
}

export type CampaignCrewContribution = {
  agentId: CampaignGanttAgentId
  deliverableCount: number
  publishedCount: number
  waitingGoCount: number
  taskCount: number
}

export type CampaignGoalInput = Omit<CampaignGoal, "id"> & { id?: string }

export type CampaignMemberInput = {
  id?: string
  name: string
  email: string
  role: CampaignTeamRole
  status?: "active" | "revoked"
  notifyOn?: CampaignNotifyEvent[]
}

export type TriggerCampaignWorkflowRunInput = {
  workflowId: string
  workflowName: string
  agentId?: CampaignGanttAgentId
  channels?: ProjectCampaignChannel[]
  actorName: string
}

export type TriggerCampaignWorkflowRunResult = {
  run: CampaignWorkflowRun
  deliverable: CampaignDeliverable
}
