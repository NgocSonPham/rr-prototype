export const SIGNAL_TOPICS = [
  "runs",
  "approvals",
  "brain",
  "channels",
  "schedules",
  "workflows",
  "connectors",
  "chat",
] as const

export type SignalTopic = (typeof SIGNAL_TOPICS)[number]
export type SignalTopicFilter = SignalTopic | "all"

export const SIGNAL_LEVELS = ["info", "warning", "action_required", "critical"] as const
export type SignalLevel = (typeof SIGNAL_LEVELS)[number]

export const NOTIFICATION_CHANNELS = ["in_app", "push", "telegram", "email", "slack"] as const
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number]

export type SignalSourceKind = "agent" | "workflow" | "connector" | "system"
export type SignalEntityKind = "run" | "approval" | "thread" | "schedule" | "connector" | "agent"

export type SystemSignalEvent = {
  eventId: string
  orgId: string
  projectId: string | null
  topic: SignalTopic
  type: string
  level: SignalLevel
  title: string
  body: string
  source: {
    kind: SignalSourceKind
    id: string
    connector?: string
  }
  entityRef: {
    kind: SignalEntityKind
    id: string
    href: string
  }
  dedupeKey: string
  createdAt: string
}

export type NotificationItem = SystemSignalEvent & {
  read: boolean
  deliveredVia: NotificationChannel[]
  /** Coalesced duplicate count (1 for the first signal). */
  count: number
}

export type NotificationRule = {
  id: string
  topic: SignalTopic
  label: string
  level: SignalLevel
  channels: Record<NotificationChannel, boolean>
}

export type QuietHoursConfig = {
  enabled: boolean
  startHour: number
  endHour: number
  timezone: string
  allowCriticalOverride: boolean
}

export const LEVEL_RANK: Record<SignalLevel, number> = {
  info: 0,
  warning: 1,
  action_required: 2,
  critical: 3,
}

export function createChannelMap(
  overrides: Partial<Record<NotificationChannel, boolean>> = {},
): Record<NotificationChannel, boolean> {
  return {
    in_app: overrides.in_app ?? true,
    push: overrides.push ?? false,
    telegram: overrides.telegram ?? false,
    email: overrides.email ?? false,
    slack: overrides.slack ?? false,
  }
}

export const DEFAULT_QUIET_HOURS: QuietHoursConfig = {
  enabled: false,
  startHour: 22,
  endHour: 7,
  timezone: "Asia/Ho_Chi_Minh",
  allowCriticalOverride: true,
}

export const DEFAULT_NOTIFICATION_RULES: readonly NotificationRule[] = [
  {
    id: "rule-runs",
    topic: "runs",
    label: "Run failures and loops",
    level: "critical",
    channels: createChannelMap({ in_app: true, push: true, telegram: true }),
  },
  {
    id: "rule-approvals",
    topic: "approvals",
    label: "Approvals waiting for GO",
    level: "action_required",
    channels: createChannelMap({ in_app: true, push: true, telegram: true, email: true }),
  },
  {
    id: "rule-brain",
    topic: "brain",
    label: "Brain digests",
    level: "info",
    channels: createChannelMap({ in_app: true }),
  },
  {
    id: "rule-channels",
    topic: "channels",
    label: "Channel escalations",
    level: "warning",
    channels: createChannelMap({ in_app: true, telegram: true }),
  },
  {
    id: "rule-schedules",
    topic: "schedules",
    label: "Schedule changes",
    level: "warning",
    channels: createChannelMap({ in_app: true, push: true }),
  },
  {
    id: "rule-workflows",
    topic: "workflows",
    label: "Workflow issues",
    level: "warning",
    channels: createChannelMap({ in_app: true, push: true }),
  },
  {
    id: "rule-connectors",
    topic: "connectors",
    label: "Connector health",
    level: "critical",
    channels: createChannelMap({ in_app: true, push: true, email: true }),
  },
  {
    id: "rule-chat",
    topic: "chat",
    label: "Chat activity",
    level: "info",
    channels: createChannelMap({ in_app: true }),
  },
] as const
