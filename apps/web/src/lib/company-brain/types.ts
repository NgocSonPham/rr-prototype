export const COMPANY_BRAIN_CATEGORIES = ["fact", "product", "policy", "faq", "brand"] as const
export type CompanyBrainCategory = (typeof COMPANY_BRAIN_CATEGORIES)[number]

export const BRAIN_VISIBILITIES = ["internal", "public", "channel"] as const
export type BrainVisibility = (typeof BRAIN_VISIBILITIES)[number]

export const BRAIN_CHANNEL_TARGETS = ["website", "email", "telegram"] as const
export type BrainChannelTarget = (typeof BRAIN_CHANNEL_TARGETS)[number]

export type CompanyBrainItem = {
  id: string
  title: string
  content: string
  category: CompanyBrainCategory
  visibility: BrainVisibility
  channelTarget?: BrainChannelTarget
  pinned: boolean
  enabled: boolean
  source: string
  hits: number
  updatedAt: string
}

export type CompanyBrainDocKind = "reference" | "listing" | "brand_guide" | "faq_sheet"

export const DOC_SOURCE_KINDS = ["upload", "text", "url", "connector"] as const
export type CompanyBrainDocSourceKind = (typeof DOC_SOURCE_KINDS)[number]

export const DOC_INGESTION_STATUSES = ["pending", "processing", "indexed", "partial", "failed"] as const
export type CompanyBrainDocIngestionStatus = (typeof DOC_INGESTION_STATUSES)[number]

export const DOC_APPROVAL_STATUSES = ["draft", "in_review", "live", "archived"] as const
export type CompanyBrainDocApprovalStatus = (typeof DOC_APPROVAL_STATUSES)[number]

export type CompanyBrainDoc = {
  id: string
  title: string
  kind: CompanyBrainDocKind
  visibility: BrainVisibility
  channelTarget?: BrainChannelTarget
  summary: string
  /** Raw source text when available (uploaded/URL/connector/manual). */
  content?: string
  sizeLabel: string
  updatedAt: string
  sourceKind: CompanyBrainDocSourceKind
  connectionId?: string
  externalId?: string
  /** Short SHA-256 display string of the current source content. */
  contentHash: string
  revision: number
  connectorRevoked?: boolean
  ingestionStatus: CompanyBrainDocIngestionStatus
  approvalStatus: CompanyBrainDocApprovalStatus
}

export type CompanyBrainProposal = {
  id: string
  action: "add" | "update"
  targetItemId?: string
  proposedBy: string
  title: string
  content: string
  category: CompanyBrainCategory
  visibility: BrainVisibility
  reason: string
  conflictNote?: string
  createdAt: string
}

export type CompanyBrainSnapshot = {
  id: string
  createdAt: string
  label: string
  items: CompanyBrainItem[]
  docs: CompanyBrainDoc[]
}

export type CompanyBrainActivityAction = "approved" | "imported" | "compacted" | "updated" | "reverted"

export type CompanyBrainActivity = {
  id: string
  at: string
  action: CompanyBrainActivityAction
  detail: string
  snapshotId?: string
}

export type CompanyBrainState = {
  items: CompanyBrainItem[]
  docs: CompanyBrainDoc[]
  proposals: CompanyBrainProposal[]
  activity: CompanyBrainActivity[]
  snapshots: CompanyBrainSnapshot[]
  lastIndexedAt: string
  connectedAgentCount: number
}

/* -------------------------------------------------------------------------- */
/* Mutations / import / compact / recall types                                */
/* -------------------------------------------------------------------------- */

export type CompanyBrainItemInput = {
  title: string
  content: string
  category: CompanyBrainCategory
  visibility: BrainVisibility
  channelTarget?: BrainChannelTarget
  pinned?: boolean
  enabled?: boolean
  source?: string
  hits?: number
  updatedAt?: string
}

export type CompanyBrainItemPatch = Partial<
  Pick<
    CompanyBrainItem,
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

export type ProposalApprovalResult = {
  proposalId: string
  action: "add" | "update"
  item: CompanyBrainItem
}

export type IncomingBrainItem = {
  title: string
  content: string
  category: CompanyBrainCategory
  visibility: BrainVisibility
  channelTarget?: BrainChannelTarget
  source?: string
  pinned?: boolean
  enabled?: boolean
  hits?: number
}

export type BrainImportClassification = "new" | "duplicate" | "conflict"

export type CompanyBrainImportPreviewItem = {
  index: number
  incoming: IncomingBrainItem
  classification: BrainImportClassification
  matchedItemId?: string
  matchedTitle?: string
  score: number
  reason: string
}

export type CompanyBrainImportPreview = {
  items: CompanyBrainImportPreviewItem[]
  summary: {
    total: number
    newCount: number
    duplicateCount: number
    conflictCount: number
  }
}

export type BrainImportResolution = "import" | "replace" | "skip"

export type CompanyBrainImportResolutionEntry = {
  incoming: IncomingBrainItem
  resolution: BrainImportResolution
  targetItemId?: string
}

export type CompanyBrainImportApplyResult = {
  state: CompanyBrainState
  addedCount: number
  replacedCount: number
  skippedCount: number
  addedIds: string[]
  replacedIds: string[]
}

export type CompanyBrainDuplicateGroup = {
  key: string
  title: string
  keepId: string
  mergeIds: string[]
  mergedHits: number
}

export type CompanyBrainCompactPreview = {
  duplicateGroups: CompanyBrainDuplicateGroup[]
  staleItems: CompanyBrainItem[]
  protectedPinnedItems: CompanyBrainItem[]
  protectedPinnedCount: number
  mergeableCount: number
  staleCount: number
  totalItems: number
  estimatedRemainingCount: number
}

export type CompanyBrainCompactOptions = {
  label?: string
  now?: Date | number | string
}

export type CompanyBrainCompactResult = {
  snapshotId: string
  snapshot: CompanyBrainSnapshot
  archivedItemIds: string[]
  mergedItemIds: string[]
  state: CompanyBrainState
}

export type RecallAudience = "internal" | "public"

export type CompanyBrainRecallOptions = {
  audience: RecallAudience
  channel?: BrainChannelTarget
  agentId?: string
  /** Include unapproved/unindexed knowledge sources as non-live previews (never revoked ones). */
  includePreview?: boolean
  limit?: number
}

export type CompanyBrainRecallSourceType = "knowledge" | "memory"

export type CompanyBrainRecallHit = {
  sourceType: "knowledge" | "memory"
  sourceId: string
  title: string
  snippet: string
  visibility: BrainVisibility
  channelTarget?: BrainChannelTarget
  category?: CompanyBrainCategory
  docKind?: CompanyBrainDocKind
  revision: number
  isLive: boolean
  pinned?: boolean
  score: number
}

export type CompanyBrainRecallResult = {
  hits: CompanyBrainRecallHit[]
  blockedInternalCount: number
  matchMode: "keyword"
}

export type CompanyBrainRecalledItem = CompanyBrainItem & { score: number }
export type CompanyBrainRecalledDoc = CompanyBrainDoc & { score: number }

export type SyncExternalSourceOptions = {
  ingestionStatus?: CompanyBrainDocIngestionStatus
  connectionId?: string
  externalId?: string
  now?: Date | number | string
}
