export const WORKFLOW_CATEGORIES = [
  "strategy_audit",
  "content_video",
  "channel_ops",
  "lead_sales",
] as const
export type WorkflowCategory = (typeof WORKFLOW_CATEGORIES)[number]

export const WORKFLOW_STATUSES = ["active", "draft", "paused"] as const
export type WorkflowStatus = (typeof WORKFLOW_STATUSES)[number]

export const WORKFLOW_TRIGGER_KINDS = ["manual", "schedule", "connector_event"] as const
export type WorkflowTriggerKind = (typeof WORKFLOW_TRIGGER_KINDS)[number]

export type WorkflowTriggerBinding = {
  id: string
  kind: WorkflowTriggerKind
  label: string
  enabled: boolean
  pinnedVersion: number
  runAs: "company_admin" | "project_owner"
  cronExpr?: string
  timezone?: string
  connectorId?: string
  eventType?: string
  dedupeKeyTemplate: string
  samplePayload: Record<string, string>
}

export type WorkflowStepCanvasFields = {
  attachedSkillIds?: string[]
  mediaTool?: "openai_image" | "openai_video_storyboard" | "none"
  position?: { x: number; y: number }
}

export type AgentWorkflowStep = WorkflowStepCanvasFields & {
  id: string
  kind: "agent"
  name: string
  agentId: string
  agentVersion: number
  promptTemplate: string
  requiredConnectorIds?: string[]
  readOnlyPublicBrain?: boolean
  retryCount?: number
  outputArtifactTitle?: string
  outputArtifactType?: string
}

export type QualityGateWorkflowStep = WorkflowStepCanvasFields & {
  id: string
  kind: "quality_gate"
  name: string
  reviewerAgentId: string
  reviewerVersion: number
  checks: string[]
  reworkTargetStepId?: string
  maxReworkAttempts: number
}

export type ConditionBranchRouteType = "continue" | "handoff" | "escalate" | "auto_reply"

export type ConditionWorkflowBranch = {
  id: string
  label: string
  condition: string
  targetSummary: string
  routeType: ConditionBranchRouteType
}

export type ConditionWorkflowStep = WorkflowStepCanvasFields & {
  id: string
  kind: "condition"
  name: string
  expressionLabel: string
  branches: ConditionWorkflowBranch[]
}

export type HumanGoWorkflowStep = WorkflowStepCanvasFields & {
  id: string
  kind: "human_go"
  name: string
  approverRole: "org_admin" | "project_owner"
  artifactTitle: string
  checkpointKey: string
  expiryHours: number
  reason: string
}

export type ConnectorActionWorkflowStep = WorkflowStepCanvasFields & {
  id: string
  kind: "connector_action"
  name: string
  connectorId: string
  connectorIds?: string[]
  actionName: string
  requiresGo: boolean
  description: string
}

export type WorkflowStep =
  | AgentWorkflowStep
  | QualityGateWorkflowStep
  | ConditionWorkflowStep
  | HumanGoWorkflowStep
  | ConnectorActionWorkflowStep

export type WorkflowStepKind = WorkflowStep["kind"]

export type WorkflowVersionSnapshot = {
  version: number
  publishedAt: string
  summary: string
  description: string
  steps: WorkflowStep[]
}

export type WorkflowShowcaseArtifactKind =
  | "strategy"
  | "audit"
  | "video_storyboard"
  | "social_pack"
  | "triage_dossier"
  | "sales_proposal"

export type WorkflowRecommendedAction = {
  id: string
  title: string
  impact: "high" | "medium"
  targetLabel: string
  targetSection: "brain" | "agents" | "connectors" | "tasks" | "schedule" | "workflows"
}

export type WorkflowShowcaseArtifact = {
  title: string
  kind: WorkflowShowcaseArtifactKind
  markdown: string
  metrics: Array<{ label: string; value: string }>
  recommendedActions?: WorkflowRecommendedAction[]
}

export type WorkflowFollower = {
  id: string
  name: string
  role: "org_admin" | "member"
}

export type WorkflowNotifyOn = {
  completed: boolean
  waitingGo: boolean
  failed: boolean
}

export type WorkflowOutputAssetScope = "company" | "project"

export type WorkflowSavedAssetDeliverableLink = {
  workflowId: string
  runId: string
  stepRunId: string
  outputKey: string
}

export type WorkflowSavedAsset = {
  id: string
  title: string
  scope: WorkflowOutputAssetScope
  projectId: string | null
  shared: boolean
  bucket: "rr-assets"
  objectPathHint: string
  category: "document" | "media" | "report"
  originLabel: string
  tags: string[]
  deliverableLink: WorkflowSavedAssetDeliverableLink
}

export type WorkflowDefinition = {
  id: string
  slug: string
  name: string
  category: WorkflowCategory
  status: WorkflowStatus
  description: string
  currentVersion: number
  hasDraft: boolean
  draftDescription?: string
  draftSteps?: WorkflowStep[]
  publishedSteps: WorkflowStep[]
  versions: WorkflowVersionSnapshot[]
  triggers: WorkflowTriggerBinding[]
  requiredConnectorIds: string[]
  ownerId: string
  ownerName: string
  followers: WorkflowFollower[]
  notifyOn: WorkflowNotifyOn
  outputAssetScope: WorkflowOutputAssetScope
  showcaseArtifact?: WorkflowShowcaseArtifact
  runHistory: WorkflowDryRunResult[]
  lastRunId?: string
  lastRunAt?: string
  updatedAt: string
}

export type WorkflowsState = {
  workflows: WorkflowDefinition[]
}

export type WorkflowDraftPatch = {
  description?: string
  steps?: WorkflowStep[]
  name?: string
  category?: WorkflowCategory
  triggers?: WorkflowTriggerBinding[]
  requiredConnectorIds?: string[]
  showcaseArtifact?: WorkflowShowcaseArtifact
}

export type PublishWorkflowResult =
  | { ok: true; version: number }
  | { ok: false; error: string }

export type WorkflowValidationResult = {
  ok: boolean
  errors: string[]
}

export type WorkflowConnectorHealth = {
  healthy: boolean
  impactedConnectorIds: string[]
}

export type WorkflowDryRunStepStatus =
  | "passed"
  | "rework_passed"
  | "waiting_go"
  | "blocked"
  | "simulated_skipped"

export type WorkflowDryRunStepResult = {
  stepRunId: string
  stepId: string
  stepName: string
  kind: WorkflowStepKind
  status: WorkflowDryRunStepStatus
  durationMs: number
  summary: string
  externalBlockedNote?: string
}

export type WorkflowDryRunOverallStatus = "completed" | "waiting_go" | "blocked_connector"

export type WorkflowDryRunResult = {
  runId: string
  workflowId: string
  workflowVersion: number
  mode: "dry_run"
  externalSideEffectsBlocked: true
  startedAt: string
  finishedAt: string
  overallStatus: WorkflowDryRunOverallStatus
  blockedConnectorIds: string[]
  approvalId?: string
  steps: WorkflowDryRunStepResult[]
  producedArtifact?: WorkflowShowcaseArtifact
  notifiedFollowers: string[]
  savedAsset?: WorkflowSavedAsset
}

export type WorkflowDryRunOptions = {
  expiredConnectorIds?: string[]
  useDraft?: boolean
  simulateQualityRework?: boolean
  /** Required for project-scoped outputs; never silently falls back to company scope. */
  projectId?: string | null
}

export type CreateWorkflowInput = {
  name: string
  slug?: string
  category: WorkflowCategory
  status?: WorkflowStatus
  description?: string
  steps?: WorkflowStep[]
  triggers?: WorkflowTriggerBinding[]
  requiredConnectorIds?: string[]
  showcaseArtifact?: WorkflowShowcaseArtifact
  ownerId?: string
  ownerName?: string
  followers?: WorkflowFollower[]
  notifyOn?: Partial<WorkflowNotifyOn>
  outputAssetScope?: WorkflowOutputAssetScope
}
