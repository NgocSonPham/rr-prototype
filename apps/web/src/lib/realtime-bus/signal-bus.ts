import {
  DEFAULT_NOTIFICATION_RULES,
  DEFAULT_QUIET_HOURS,
  LEVEL_RANK,
  NOTIFICATION_CHANNELS,
  SIGNAL_TOPICS,
  type NotificationChannel,
  type NotificationItem,
  type NotificationRule,
  type QuietHoursConfig,
  type SignalTopic,
  type SignalTopicFilter,
  type SystemSignalEvent,
} from "./types"

export type SignalConnectionStatus = "connected" | "reconnecting" | "offline"

export type SignalBusSnapshot = {
  status: SignalConnectionStatus
  items: readonly NotificationItem[]
  rules: readonly NotificationRule[]
  quietHours: QuietHoursConfig
  unreadCount: number
  unreadByTopic: Record<SignalTopic, number>
}

export type SignalListener = () => void

export type RealtimeSignalBusOptions = {
  orgSlug?: string
  /** Seed the four representative demo signals. */
  seed?: boolean
  seedProjectId?: string | null
  rules?: readonly NotificationRule[]
  quietHours?: QuietHoursConfig
  /** Window in milliseconds for coalescing duplicate unread signals. Defaults to 60s. */
  coalesceWindowMs?: number
  now?: () => Date
  initialStatus?: SignalConnectionStatus
  enableCrossTab?: boolean
}

const DEFAULT_COALESCE_WINDOW_MS = 60_000

function toTimestamp(value: Date | number | string): number {
  if (value instanceof Date) return value.getTime()
  if (typeof value === "number") return value
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : Date.now()
}

function hourInTimeZone(date: Date, timeZone: string): number {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "numeric",
      hourCycle: "h23",
    }).formatToParts(date)
    const raw = parts.find((part) => part.type === "hour")?.value
    const hour = raw === undefined ? Number.NaN : Number(raw)
    if (Number.isFinite(hour)) return ((hour % 24) + 24) % 24
  } catch {
    // Fall through to local time for an invalid timezone.
  }
  return date.getHours()
}

export function isInQuietHours(
  quietHours: QuietHoursConfig,
  now: Date | number | string = new Date(),
): boolean {
  if (!quietHours.enabled) return false
  const start = ((Math.trunc(quietHours.startHour) % 24) + 24) % 24
  const end = ((Math.trunc(quietHours.endHour) % 24) + 24) % 24
  if (start === end) return false
  const hour = hourInTimeZone(new Date(toTimestamp(now)), quietHours.timezone)
  if (start < end) return hour >= start && hour < end
  return hour >= start || hour < end
}

/**
 * Pure routing engine: evaluates matching rules by topic and minimum level,
 * always keeps `in_app`, and respects quiet hours for external channels
 * (with optional critical override).
 */
export function resolveDeliveryChannels(
  event: Pick<SystemSignalEvent, "topic" | "level">,
  rules: readonly NotificationRule[],
  quietHours: QuietHoursConfig,
  now: Date | number | string = new Date(),
): NotificationChannel[] {
  const enabled = new Set<NotificationChannel>(["in_app"])
  const eventRank = LEVEL_RANK[event.level]
  for (const rule of rules) {
    if (rule.topic !== event.topic) continue
    if (eventRank < LEVEL_RANK[rule.level]) continue
    for (const channel of NOTIFICATION_CHANNELS) {
      if (channel !== "in_app" && rule.channels[channel]) enabled.add(channel)
    }
  }

  if (isInQuietHours(quietHours, now)) {
    const criticalOverride = event.level === "critical" && quietHours.allowCriticalOverride
    if (!criticalOverride) {
      return ["in_app"]
    }
  }

  return NOTIFICATION_CHANNELS.filter((channel) => enabled.has(channel))
}

function makeSeedEvent(
  base: Partial<SystemSignalEvent> &
    Pick<
      SystemSignalEvent,
      | "orgId"
      | "projectId"
      | "topic"
      | "type"
      | "level"
      | "title"
      | "body"
      | "source"
      | "entityRef"
      | "dedupeKey"
    >,
  index: number,
  baseTimeMs: number,
  minutesAgo: number,
): SystemSignalEvent {
  return {
    eventId: `seed-${base.topic}-${index}`,
    ...base,
    createdAt: new Date(baseTimeMs - minutesAgo * 60_000).toISOString(),
  }
}

/** Four representative initial signals (no currency amounts, no emojis). */
export function createSeedSignalEvents(
  orgId: string,
  projectId: string | null = null,
  now: Date | number | string = new Date(),
): SystemSignalEvent[] {
  const baseTimeMs = toTimestamp(now)

  return [
    makeSeedEvent(
      {
        orgId,
        projectId,
        topic: "connectors",
        type: "connector.token_expired",
        level: "critical",
        title: "Facebook Page token expired",
        body: "The Page access token expired. Reconnect Facebook Page so Coco and scheduled posts can publish again.",
        source: { kind: "connector", id: "conn-facebook-page", connector: "facebook_page" },
        entityRef: {
          kind: "connector",
          id: "conn-facebook-page",
          href: "/administration/connectors/conn-facebook-page",
        },
        dedupeKey: "connector.token_expired:facebook_page",
      },
      0,
      baseTimeMs,
      12,
    ),
    makeSeedEvent(
      {
        orgId,
        projectId,
        topic: "runs",
        type: "run.loop_detected",
        level: "critical",
        title: "Inky loop detected",
        body: "Inky repeated the same draft step three times and the run was paused before publishing.",
        source: { kind: "agent", id: "inky" },
        entityRef: { kind: "run", id: "run-inky-loop-001", href: "/runs/run-inky-loop-001" },
        dedupeKey: "run.loop_detected:inky:run-inky-loop-001",
      },
      1,
      baseTimeMs,
      18,
    ),
    makeSeedEvent(
      {
        orgId,
        projectId,
        topic: "approvals",
        type: "approval.go_pending",
        level: "action_required",
        title: "GO approval waiting",
        body: "The WorkOptional launch post is ready for your GO before it can be scheduled.",
        source: { kind: "workflow", id: "wf-launch-approval" },
        entityRef: { kind: "approval", id: "appr-go-launch-001", href: "/approvals/appr-go-launch-001" },
        dedupeKey: "approval.go_pending:appr-go-launch-001",
      },
      2,
      baseTimeMs,
      25,
    ),
    makeSeedEvent(
      {
        orgId,
        projectId,
        topic: "brain",
        type: "brain.digest_ready",
        level: "info",
        title: "Compact Brain done",
        body: "The weekly knowledge digest finished and is ready to review.",
        source: { kind: "system", id: "brain-compact" },
        entityRef: { kind: "thread", id: "brain-digest-001", href: "/brain/digest/brain-digest-001" },
        dedupeKey: "brain.digest_ready:weekly",
      },
      3,
      baseTimeMs,
      40,
    ),
  ]
}

type BroadcastMessage =
  | { type: "signal:emit"; event: SystemSignalEvent }
  | { type: "signal:read"; eventId: string }
  | { type: "signal:all-read" }

function emptyUnreadByTopic(): Record<SignalTopic, number> {
  const out = {} as Record<SignalTopic, number>
  for (const topic of SIGNAL_TOPICS) out[topic] = 0
  return out
}

export class RealtimeSignalBus {
  readonly orgId: string
  readonly orgSlug: string
  private items: NotificationItem[] = []
  private rules: NotificationRule[]
  private quietHours: QuietHoursConfig
  private status: SignalConnectionStatus
  private readonly coalesceWindowMs: number
  private readonly now: () => Date
  private readonly listeners = new Map<SignalTopicFilter, Set<SignalListener>>()
  private readonly channel: BroadcastChannel | null
  private snapshotCache: SignalBusSnapshot | null = null

  constructor(orgId: string, options: RealtimeSignalBusOptions = {}) {
    this.orgId = orgId
    this.orgSlug = options.orgSlug ?? orgId
    this.rules = (options.rules ?? DEFAULT_NOTIFICATION_RULES).map((rule) => ({
      ...rule,
      channels: { ...rule.channels },
    }))
    this.quietHours = { ...(options.quietHours ?? DEFAULT_QUIET_HOURS) }
    this.status = options.initialStatus ?? "connected"
    this.coalesceWindowMs = Math.max(0, options.coalesceWindowMs ?? DEFAULT_COALESCE_WINDOW_MS)
    this.now = options.now ?? (() => new Date())

    if (options.seed) {
      const now = this.now()
      for (const event of createSeedSignalEvents(orgId, options.seedProjectId ?? null, now).reverse()) {
        const deliveredVia = resolveDeliveryChannels(event, this.rules, this.quietHours, now)
        this.items.unshift({
          ...event,
          read: false,
          deliveredVia,
          count: 1,
        })
      }
    }

    const canUseBroadcastChannel =
      options.enableCrossTab !== false &&
      typeof window !== "undefined" &&
      typeof BroadcastChannel !== "undefined"
    this.channel = canUseBroadcastChannel ? new BroadcastChannel(`rr:realtime-bus:${this.orgSlug}`) : null
    if (this.channel) {
      this.channel.onmessage = (message: MessageEvent<BroadcastMessage>) => {
        this.handleBroadcast(message.data)
      }
    }
  }

  getStatus(): SignalConnectionStatus {
    return this.status
  }

  setStatus(status: SignalConnectionStatus): void {
    if (this.status === status) return
    this.status = status
    this.invalidate()
    this.notifyAllTopics()
  }

  connect(): void {
    this.setStatus("connected")
  }

  disconnect(): void {
    this.setStatus("offline")
  }

  getSnapshot(): SignalBusSnapshot {
    if (!this.snapshotCache) {
      const unreadByTopic = emptyUnreadByTopic()
      let unreadCount = 0
      for (const item of this.items) {
        if (item.read) continue
        unreadCount += 1
        unreadByTopic[item.topic] += 1
      }
      this.snapshotCache = {
        status: this.status,
        items: this.items,
        rules: this.rules,
        quietHours: this.quietHours,
        unreadCount,
        unreadByTopic,
      }
    }
    return this.snapshotCache
  }

  /** Stable empty snapshot for SSR / hydration. */
  getServerSnapshot(): SignalBusSnapshot {
    return {
      status: "offline",
      items: [],
      rules: this.rules,
      quietHours: this.quietHours,
      unreadCount: 0,
      unreadByTopic: emptyUnreadByTopic(),
    }
  }

  subscribe(topicOrAll: SignalTopicFilter, listener: SignalListener): () => void {
    let set = this.listeners.get(topicOrAll)
    if (!set) {
      set = new Set()
      this.listeners.set(topicOrAll, set)
    }
    set.add(listener)
    return () => {
      const current = this.listeners.get(topicOrAll)
      if (!current) return
      current.delete(listener)
      if (current.size === 0) this.listeners.delete(topicOrAll)
    }
  }

  getItems(): readonly NotificationItem[] {
    return this.items
  }

  getRules(): readonly NotificationRule[] {
    return this.rules
  }

  getQuietHours(): QuietHoursConfig {
    return this.quietHours
  }

  emit(event: SystemSignalEvent): NotificationItem {
    return this.applyEvent(event, true)
  }

  private applyEvent(event: SystemSignalEvent, broadcast: boolean): NotificationItem {
    const eventTs = toTimestamp(event.createdAt)
    const existingIndex = this.items.findIndex((item) => {
      if (item.read || item.dedupeKey !== event.dedupeKey) return false
      const existingTs = toTimestamp(item.createdAt)
      const delta = eventTs - existingTs
      return delta >= 0 && delta <= this.coalesceWindowMs
    })

    if (existingIndex >= 0) {
      const existing = this.items[existingIndex]
      const deliveredVia = resolveDeliveryChannels(event, this.rules, this.quietHours, this.now())
      const mergedChannels = NOTIFICATION_CHANNELS.filter(
        (channel) => existing.deliveredVia.includes(channel) || deliveredVia.includes(channel),
      )
      const updated: NotificationItem = {
        ...existing,
        projectId: event.projectId,
        level: event.level,
        title: event.title,
        body: event.body,
        source: event.source,
        entityRef: event.entityRef,
        createdAt: event.createdAt,
        deliveredVia: mergedChannels,
        count: existing.count + 1,
        read: false,
      }
      const next = this.items.slice()
      next.splice(existingIndex, 1)
      next.unshift(updated)
      this.items = next
      this.invalidate()
      this.notifyTopic(event.topic)
      if (broadcast) this.broadcast({ type: "signal:emit", event })
      return updated
    }

    const deliveredVia = resolveDeliveryChannels(event, this.rules, this.quietHours, this.now())
    const item: NotificationItem = {
      ...event,
      read: false,
      deliveredVia,
      count: 1,
    }
    this.items = [item, ...this.items]
    this.invalidate()
    this.notifyTopic(event.topic)
    if (broadcast) this.broadcast({ type: "signal:emit", event })
    return item
  }

  markRead(eventId: string): boolean {
    const index = this.items.findIndex((item) => item.eventId === eventId)
    if (index === -1) return false
    const existing = this.items[index]
    if (existing.read) return false
    const next = this.items.slice()
    next[index] = { ...existing, read: true }
    this.items = next
    this.invalidate()
    this.notifyTopic(existing.topic)
    this.broadcast({ type: "signal:read", eventId })
    return true
  }

  markAllRead(): void {
    if (!this.items.some((item) => !item.read)) return
    this.items = this.items.map((item) => (item.read ? item : { ...item, read: true }))
    this.invalidate()
    this.notifyAllTopics()
    this.broadcast({ type: "signal:all-read" })
  }

  getUnreadCount(): number {
    return this.items.reduce((count, item) => (item.read ? count : count + 1), 0)
  }

  getUnreadByTopic(topic: SignalTopic): number {
    return this.items.reduce((count, item) => (!item.read && item.topic === topic ? count + 1 : count), 0)
  }

  getUnreadItemsByTopic(topic: SignalTopic): NotificationItem[] {
    return this.items.filter((item) => !item.read && item.topic === topic)
  }

  updateRule(ruleId: string, patch: Partial<Omit<NotificationRule, "id">>): boolean {
    let found = false
    this.rules = this.rules.map((rule) => {
      if (rule.id !== ruleId) return rule
      found = true
      return {
        ...rule,
        ...patch,
        id: rule.id,
        channels: patch.channels ? { ...patch.channels } : { ...rule.channels },
      }
    })
    if (!found) return false
    this.invalidate()
    this.notifyAllTopics()
    return true
  }

  updateQuietHours(patch: Partial<QuietHoursConfig>): QuietHoursConfig {
    const next = { ...this.quietHours, ...patch }
    if (patch.startHour !== undefined) {
      next.startHour = ((Math.trunc(patch.startHour) % 24) + 24) % 24
    }
    if (patch.endHour !== undefined) {
      next.endHour = ((Math.trunc(patch.endHour) % 24) + 24) % 24
    }
    this.quietHours = next
    this.invalidate()
    this.notifyAllTopics()
    return this.quietHours
  }

  /** Reset items and/or rules (primarily for demos and tests). */
  replaceState(
    state: {
      items?: readonly NotificationItem[]
      rules?: readonly NotificationRule[]
      quietHours?: QuietHoursConfig
    },
  ): void {
    if (state.items) this.items = state.items.map((item) => ({ ...item }))
    if (state.rules) this.rules = state.rules.map((rule) => ({ ...rule, channels: { ...rule.channels } }))
    if (state.quietHours) this.quietHours = { ...state.quietHours }
    this.invalidate()
    this.notifyAllTopics()
  }

  dispose(): void {
    if (this.channel) {
      this.channel.onmessage = null
      this.channel.close()
    }
    this.listeners.clear()
  }

  private handleBroadcast(message: BroadcastMessage | null | undefined): void {
    if (!message || typeof message !== "object") return
    if (message.type === "signal:emit") {
      this.applyEvent(message.event, false)
    } else if (message.type === "signal:read") {
      this.applyRemoteMarkRead(message.eventId)
    } else if (message.type === "signal:all-read") {
      this.markAllRead()
    }
  }

  private applyRemoteMarkRead(eventId: string): void {
    const index = this.items.findIndex((item) => item.eventId === eventId)
    if (index === -1) return
    const existing = this.items[index]
    if (existing.read) return
    const next = this.items.slice()
    next[index] = { ...existing, read: true }
    this.items = next
    this.invalidate()
    this.notifyTopic(existing.topic)
  }

  private broadcast(message: BroadcastMessage): void {
    if (!this.channel) return
    try {
      this.channel.postMessage(message)
    } catch {
      // Cross-tab sync is best effort; never break local delivery.
    }
  }

  private invalidate(): void {
    this.snapshotCache = null
  }

  private notifyTopic(topic: SignalTopic): void {
    this.notifyListeners(topic)
    this.notifyListeners("all")
  }

  private notifyAllTopics(): void {
    for (const filter of [...this.listeners.keys()]) {
      this.notifyListeners(filter)
    }
  }

  private notifyListeners(filter: SignalTopicFilter): void {
    const set = this.listeners.get(filter)
    if (!set) return
    for (const listener of [...set]) {
      try {
        listener()
      } catch {
        // One broken subscriber must not block others.
      }
    }
  }
}

const orgBuses = new Map<string, RealtimeSignalBus>()

/** Org-scoped seeded singleton for UI consumers. */
export function getOrgSignalBus(orgSlug: string): RealtimeSignalBus {
  let bus = orgBuses.get(orgSlug)
  if (!bus) {
    bus = new RealtimeSignalBus(orgSlug, { orgSlug, seed: true })
    orgBuses.set(orgSlug, bus)
  }
  return bus
}

/** Dispose and clear cached org singletons (tests / logout). */
export function resetOrgSignalBuses(): void {
  for (const bus of orgBuses.values()) bus.dispose()
  orgBuses.clear()
}
