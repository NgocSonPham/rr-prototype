import { describe, expect, it, vi } from "vitest"
import {
  RealtimeSignalBus,
  createSeedSignalEvents,
  getOrgSignalBus,
  isInQuietHours,
  resetOrgSignalBuses,
  resolveDeliveryChannels,
  type SignalBusSnapshot,
} from "./signal-bus"
import {
  createChannelMap,
  DEFAULT_QUIET_HOURS,
  type NotificationRule,
  type QuietHoursConfig,
  type SystemSignalEvent,
} from "./types"

function signal(overrides: Partial<SystemSignalEvent> = {}): SystemSignalEvent {
  return {
    eventId: "evt-1",
    orgId: "acme",
    projectId: "proj-1",
    topic: "approvals",
    type: "approval.go_pending",
    level: "action_required",
    title: "GO approval waiting",
    body: "A post needs your GO.",
    source: { kind: "workflow", id: "wf-1" },
    entityRef: { kind: "approval", id: "appr-1", href: "/approvals/appr-1" },
    dedupeKey: "approval.go_pending:appr-1",
    createdAt: "2026-12-17T10:00:00.000Z",
    ...overrides,
  }
}

const fullChannels = (): NotificationRule["channels"] =>
  createChannelMap({ in_app: true, push: true, telegram: true, email: true, slack: true })

describe("RealtimeSignalBus coalescing and reads", () => {
  it("coalesces duplicate unread signals with the same dedupeKey inside the window", () => {
    const bus = new RealtimeSignalBus("acme", {
      now: () => new Date("2026-12-17T10:00:00.000Z"),
      coalesceWindowMs: 60_000,
    })
    const first = bus.emit(signal())
    const second = bus.emit(
      signal({
        eventId: "evt-2",
        title: "GO approval waiting (reminder)",
        createdAt: "2026-12-17T10:00:40.000Z",
      }),
    )

    expect(bus.getItems()).toHaveLength(1)
    expect(first.count).toBe(1)
    expect(second.count).toBe(2)
    expect(second.eventId).toBe("evt-1")
    expect(second.createdAt).toBe("2026-12-17T10:00:40.000Z")
    expect(second.title).toBe("GO approval waiting (reminder)")
    expect(bus.getUnreadCount()).toBe(1)

    // Different dedupeKey never coalesces
    bus.emit(signal({ eventId: "evt-3", dedupeKey: "approval.go_pending:appr-2" }))
    expect(bus.getItems()).toHaveLength(2)
    expect(bus.getUnreadCount()).toBe(2)
  })

  it("creates a fresh item when the window elapsed or the previous item was read", () => {
    const bus = new RealtimeSignalBus("acme", { coalesceWindowMs: 60_000 })
    bus.emit(signal({ createdAt: "2026-12-17T10:00:00.000Z" }))
    bus.emit(signal({ eventId: "evt-2", createdAt: "2026-12-17T10:01:01.000Z" }))
    expect(bus.getItems()).toHaveLength(2)
    expect(bus.getItems().map((item) => item.count)).toEqual([1, 1])

    // A read item does not absorb new duplicates.
    bus.markRead("evt-1")
    bus.markRead("evt-2")
    bus.emit(signal({ eventId: "evt-3", createdAt: "2026-12-17T10:01:20.000Z" }))
    expect(bus.getItems()).toHaveLength(3)
    expect(bus.getUnreadCount()).toBe(1)
  })

  it("marks one or all items read and reports unread counts by topic", () => {
    const bus = new RealtimeSignalBus("acme")
    bus.emit(signal({ eventId: "a1", topic: "approvals" }))
    bus.emit(signal({ eventId: "a2", topic: "approvals", dedupeKey: "approval:2" }))
    bus.emit(
      signal({
        eventId: "r1",
        topic: "runs",
        type: "run.loop_detected",
        level: "critical",
        dedupeKey: "run:1",
      }),
    )
    expect(bus.getUnreadCount()).toBe(3)
    expect(bus.getUnreadByTopic("approvals")).toBe(2)
    expect(bus.getUnreadByTopic("runs")).toBe(1)
    expect(bus.getUnreadByTopic("brain")).toBe(0)

    expect(bus.markRead("a1")).toBe(true)
    expect(bus.markRead("a1")).toBe(false)
    expect(bus.markRead("missing")).toBe(false)
    expect(bus.getUnreadCount()).toBe(2)
    expect(bus.getUnreadByTopic("approvals")).toBe(1)
    expect(bus.getUnreadItemsByTopic("runs").map((item) => item.eventId)).toEqual(["r1"])

    bus.markAllRead()
    expect(bus.getUnreadCount()).toBe(0)
    expect(bus.getItems().every((item) => item.read)).toBe(true)
  })

  it("keeps snapshot identity stable until state changes and updates on status change", () => {
    const bus = new RealtimeSignalBus("acme", { initialStatus: "reconnecting" })
    const snap1 = bus.getSnapshot()
    expect(bus.getSnapshot()).toBe(snap1)
    expect(snap1.status).toBe("reconnecting")

    bus.connect()
    const snap2 = bus.getSnapshot()
    expect(snap2).not.toBe(snap1)
    expect(snap2.status).toBe("connected")
    bus.disconnect()
    expect(bus.getStatus()).toBe("offline")
  })
})

describe("RealtimeSignalBus subscriptions", () => {
  it("notifies topic listeners only for their topic and 'all' listeners for everything", () => {
    const bus = new RealtimeSignalBus("acme")
    const approvals = vi.fn()
    const runs = vi.fn()
    const all = vi.fn()
    const offApprovals = bus.subscribe("approvals", approvals)
    bus.subscribe("runs", runs)
    bus.subscribe("all", all)

    bus.emit(signal({ topic: "approvals" }))
    expect(approvals).toHaveBeenCalledTimes(1)
    expect(runs).not.toHaveBeenCalled()
    expect(all).toHaveBeenCalledTimes(1)

    bus.emit(signal({ eventId: "e2", topic: "runs", dedupeKey: "run:1" }))
    expect(approvals).toHaveBeenCalledTimes(1)
    expect(runs).toHaveBeenCalledTimes(1)
    expect(all).toHaveBeenCalledTimes(2)

    offApprovals()
    bus.emit(signal({ eventId: "e3", topic: "approvals", dedupeKey: "approval:2" }))
    expect(approvals).toHaveBeenCalledTimes(1)
    expect(all).toHaveBeenCalledTimes(3)
  })

  it("supports useSyncExternalStore-style listener() with getSnapshot()", () => {
    const bus = new RealtimeSignalBus("acme")
    let snapshot: SignalBusSnapshot = bus.getSnapshot()
    const listener = vi.fn(() => {
      snapshot = bus.getSnapshot()
    })
    const unsubscribe = bus.subscribe("all", listener)
    bus.emit(signal())
    expect(listener).toHaveBeenCalledTimes(1)
    expect(snapshot.unreadCount).toBe(1)
    unsubscribe()
    bus.emit(signal({ eventId: "e2", dedupeKey: "approval:2" }))
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it("updates rules and quiet hours and notifies subscribers", () => {
    const bus = new RealtimeSignalBus("acme")
    const listener = vi.fn()
    bus.subscribe("all", listener)

    expect(
      bus.updateRule("rule-approvals", {
        channels: createChannelMap({ in_app: true, slack: true }),
      }),
    ).toBe(true)
    expect(bus.updateRule("missing", { label: "Nope" })).toBe(false)
    expect(bus.getRules().find((rule) => rule.id === "rule-approvals")?.channels.slack).toBe(true)
    expect(listener).toHaveBeenCalled()

    const next = bus.updateQuietHours({ enabled: true, startHour: 25, endHour: -1 })
    expect(next.startHour).toBe(1)
    expect(next.endHour).toBe(23)
    expect(bus.getQuietHours().enabled).toBe(true)
  })
})

describe("resolveDeliveryChannels and quiet hours", () => {
  const rules: NotificationRule[] = [
    {
      id: "rule-approvals",
      topic: "approvals",
      label: "Approvals",
      level: "warning",
      channels: fullChannels(),
    },
    {
      id: "rule-runs",
      topic: "runs",
      label: "Runs",
      level: "critical",
      channels: fullChannels(),
    },
  ]

  it("matches rules by topic and minimum level and always includes in_app", () => {
    const now = new Date("2026-12-17T12:00:00.000Z")
    expect(
      resolveDeliveryChannels(
        { topic: "approvals", level: "info" },
        rules,
        DEFAULT_QUIET_HOURS,
        now,
      ),
    ).toEqual(["in_app"])

    expect(
      resolveDeliveryChannels(
        { topic: "approvals", level: "warning" },
        rules,
        DEFAULT_QUIET_HOURS,
        now,
      ),
    ).toEqual(["in_app", "push", "telegram", "email", "slack"])

    // Critical satisfies the critical runs rule; action_required does not.
    expect(
      resolveDeliveryChannels(
        { topic: "runs", level: "action_required" },
        rules,
        DEFAULT_QUIET_HOURS,
        now,
      ),
    ).toEqual(["in_app"])
    expect(
      resolveDeliveryChannels({ topic: "runs", level: "critical" }, rules, DEFAULT_QUIET_HOURS, now),
    ).toEqual(["in_app", "push", "telegram", "email", "slack"])
  })

  it("suppresses external channels during quiet hours unless critical override is allowed", () => {
    const quiet: QuietHoursConfig = {
      enabled: true,
      startHour: 22,
      endHour: 7,
      timezone: "UTC",
      allowCriticalOverride: true,
    }
    const night = new Date("2026-12-17T23:30:00.000Z")
    const morning = new Date("2026-12-17T06:59:00.000Z")
    const daytime = new Date("2026-12-17T07:00:00.000Z")

    expect(isInQuietHours(quiet, night)).toBe(true)
    expect(isInQuietHours(quiet, morning)).toBe(true)
    expect(isInQuietHours(quiet, daytime)).toBe(false)
    expect(isInQuietHours({ ...quiet, startHour: 8, endHour: 8 }, night)).toBe(false)

    // Non-critical during quiet hours: in_app only.
    expect(resolveDeliveryChannels({ topic: "approvals", level: "warning" }, rules, quiet, night)).toEqual([
      "in_app",
    ])
    // Critical with override allowed keeps external channels.
    expect(resolveDeliveryChannels({ topic: "runs", level: "critical" }, rules, quiet, night)).toEqual(
      ["in_app", "push", "telegram", "email", "slack"],
    )
    // Critical without override is suppressed too.
    expect(
      resolveDeliveryChannels(
        { topic: "runs", level: "critical" },
        rules,
        { ...quiet, allowCriticalOverride: false },
        night,
      ),
    ).toEqual(["in_app"])
    // Daytime delivers normally.
    expect(resolveDeliveryChannels({ topic: "approvals", level: "warning" }, rules, quiet, daytime)).toEqual(
      ["in_app", "push", "telegram", "email", "slack"],
    )
  })

  it("applies quiet hours when emitting through the bus", () => {
    const quiet: QuietHoursConfig = {
      enabled: true,
      startHour: 22,
      endHour: 7,
      timezone: "UTC",
      allowCriticalOverride: true,
    }
    const bus = new RealtimeSignalBus("acme", {
      now: () => new Date("2026-12-17T23:30:00.000Z"),
      quietHours: quiet,
      rules: [
        {
          id: "all",
          topic: "approvals",
          label: "All approvals",
          level: "info",
          channels: fullChannels(),
        },
      ],
    })
    const nonCritical = bus.emit(
      signal({ level: "action_required", createdAt: "2026-12-17T23:30:00.000Z" }),
    )
    expect(nonCritical.deliveredVia).toEqual(["in_app"])

    const critical = bus.emit(
      signal({
        eventId: "crit-1",
        level: "critical",
        dedupeKey: "approval:critical",
        createdAt: "2026-12-17T23:31:00.000Z",
      }),
    )
    expect(critical.deliveredVia).toEqual(["in_app", "push", "telegram", "email", "slack"])
  })
})

describe("seed signals and org singleton", () => {
  it("seeds four representative signals with clean copy (no cost strings, no emojis)", () => {
    const events = createSeedSignalEvents("acme", "proj-1", new Date("2026-12-17T10:00:00.000Z"))
    expect(events).toHaveLength(4)
    expect(events.map((event) => `${event.topic}:${event.type}:${event.level}`)).toEqual([
      "connectors:connector.token_expired:critical",
      "runs:run.loop_detected:critical",
      "approvals:approval.go_pending:action_required",
      "brain:brain.digest_ready:info",
    ])

    const serialized = JSON.stringify(events)
    expect(serialized).not.toContain("$")
    expect(serialized).not.toMatch(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u)
  })

  it("seeds the org bus and returns the same singleton per orgSlug", () => {
    resetOrgSignalBuses()
    const bus = getOrgSignalBus("acme")
    expect(getOrgSignalBus("acme")).toBe(bus)
    expect(bus.getItems()).toHaveLength(4)
    expect(bus.getUnreadCount()).toBe(4)
    expect(bus.getUnreadByTopic("connectors")).toBe(1)
    expect(bus.getUnreadByTopic("runs")).toBe(1)
    expect(bus.getUnreadByTopic("approvals")).toBe(1)
    expect(bus.getUnreadByTopic("brain")).toBe(1)
    expect(getOrgSignalBus("other")).not.toBe(bus)
    resetOrgSignalBuses()
  })

  it("returns an SSR-safe server snapshot and no-ops cross-tab wiring outside the browser", () => {
    const bus = new RealtimeSignalBus("acme", { seed: true })
    const serverSnapshot = bus.getServerSnapshot()
    expect(serverSnapshot.status).toBe("offline")
    expect(serverSnapshot.items).toEqual([])
    expect(serverSnapshot.unreadCount).toBe(0)
    expect(bus.getItems()).toHaveLength(4)
    expect(() => bus.dispose()).not.toThrow()
  })
})
