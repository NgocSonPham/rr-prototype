import type { AgentId } from "../../lib/mock"

export type AgentStudioModelRef = {
  kind: "model"
  id: string
  version: number
} | null

export type AgentToolPermission = "allow" | "ask" | "deny"

export type AgentToolExecution = "sync" | "async"

export type AgentToolConfig = {
  id: string
  permission: AgentToolPermission
  execution?: AgentToolExecution
}

export type AgentSkillConfig = {
  id: string
  version: string
  enabled: boolean
}

export type AgentChannelKind = "website" | "email" | "telegram"

export type AgentKnowledgeVisibility = "internal" | "public" | "channel"

export type WebsiteChannelConfig = {
  kind: "website"
  enabled: boolean
  domain: string
  displayName: string
  greeting: string
  replyMode: "auto_faq" | "ask_go"
  captureLeads: boolean
  visitorMemory: boolean
  embedSnippet: string
  handoffToCleo: boolean
}

export type EmailChannelConfig = {
  kind: "email"
  enabled: boolean
  inboxAddress: string
  senderName: string
  signature: string
  replyMode: "draft_go" | "auto_faq"
  handoffToCleo: boolean
}

export type TelegramChannelConfig = {
  kind: "telegram"
  enabled: boolean
  botHandle: string
  welcomeMessage: string
  triggerMode: "dm_and_mention" | "dm_only"
  replyMode: "auto_faq" | "ask_go"
  handoffToCleo: boolean
}

export type AgentChannelBinding = WebsiteChannelConfig | EmailChannelConfig | TelegramChannelConfig

export type AgentKnowledgeDoc = {
  id: string
  title: string
  kind: "playbook" | "style_guide" | "reference" | "example"
  summary: string
  updatedAt: string
  source?: string
  content?: string
  visibility?: AgentKnowledgeVisibility
  channelTarget?: AgentChannelKind
}

export type AgentLearnedRule = {
  id: string
  rule: string
  source: string
  learnedAt: string
  confidence?: "high" | "medium"
  /** Pinned rules always apply on every run and are protected from stale compaction. */
  pinned?: boolean
  /** Defaults to true when omitted. */
  enabled?: boolean
  origin?: "manual" | "learned" | "approved"
  reinforcedCount?: number
  visibility?: AgentKnowledgeVisibility
  channelTarget?: AgentChannelKind
}

export type AgentPendingLesson = {
  id: string
  title: string
  proposedRule: string
  evidence: string
  detectedAt: string
  conflictWithRuleId?: string
  conflictNote?: string
}

export type AgentBrainSnapshot = {
  knowledge: AgentKnowledgeDoc[]
  learnedMemory: AgentLearnedRule[]
  pendingLessons: AgentPendingLesson[]
  lastIndexedAt: string
}

export type AgentLearningLogAction =
  | "learned"
  | "updated"
  | "approved"
  | "rejected"
  | "reinforced"
  | "kept_in_project"
  | "compacted"

export type AgentLearningLogEntry = {
  id: string
  action: AgentLearningLogAction
  summary: string
  at: string
  actor: string
  /** Optional rule ID created by an automated entry so 1-click Undo removes it cleanly. */
  undoRuleId?: string
  /** Optional reversible snapshot saved before Compact brain so Undo compact restores prior state. */
  snapshot?: AgentBrainSnapshot
}

export type AgentLearningMode = "daily_digest" | "paused"

export type AgentBrainConfig = {
  useCompanyBrain: boolean
  learningMode: AgentLearningMode
  knowledge: AgentKnowledgeDoc[]
  learnedMemory: AgentLearnedRule[]
  pendingLessons: AgentPendingLesson[]
  learningLog: AgentLearningLogEntry[]
  lastIndexedAt: string
}

export type AgentGuardrailsConfig = {
  maxConcurrentRuns: number
  budgetPerDayUsd: number
}

/**
 * Canonical Agent Studio version configuration (Core c0b42d3 + RR extensions).
 * Core: description (<= 1024 chars), instructions (<= 16000 chars), model (null = Workspace Default).
 * Extensions: brain, tools, skills, guardrails, optional omnichannel bindings (Coco).
 */
export type AgentVersionConfig = {
  description: string
  instructions: string
  model: AgentStudioModelRef
  brain: AgentBrainConfig
  tools: AgentToolConfig[]
  skills: AgentSkillConfig[]
  guardrails: AgentGuardrailsConfig
  channels?: AgentChannelBinding[]
}

export type AgentVersionStage = "draft" | "published"

export type AgentVersionRecord = {
  version: number
  stage: AgentVersionStage
  updatedAt: string
  config: AgentVersionConfig
}

export type AgentStudioRecord = {
  componentId: string
  templateKey: AgentId
  name: string
  shortRole: string
  role: string
  tagline: string
  ownerScope: "company"
  configured: boolean
  archived: boolean
  currentVersion: number | null
  activeRuns: number
  versions: AgentVersionRecord[]
}

export type AgentDetailTab = "overview" | "channels" | "brain" | "tools" | "skills" | "workflows"

export type AgentRosterStatusFilter = "active" | "archived"

export type AgentStudioSnapshot = {
  schemaVersion: 1
  orgSlug: string
  agents: AgentStudioRecord[]
}
