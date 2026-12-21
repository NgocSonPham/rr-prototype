import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it } from "vitest"
import { getOrgSignalBus, resetOrgSignalBuses } from "../../lib/realtime-bus"
import { resetConnectorStore } from "../../lib/connectors"
import { filterNotifications, NotificationBell } from "./notification-bell"
import { NotificationRulesTab } from "./notification-rules-tab"

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u
const TEST_ORG = "workoptional-notif-ui"

afterEach(() => {
  resetOrgSignalBuses()
  resetConnectorStore(TEST_ORG)
})

describe("NotificationBell — Unread Badge, Filtering & Mark Read", () => {
  it("renders unread badge, popover feed, filter tabs, and updates cleanly after markAllRead", () => {
    const bus = getOrgSignalBus(TEST_ORG)
    expect(bus.getUnreadCount()).toBe(4)

    const openHtml = renderToStaticMarkup(
      <NotificationBell orgSlug={TEST_ORG} initialOpen onOpenSettings={() => {}} />,
    )
    expect(openHtml).toContain('data-testid="notification-bell"')
    expect(openHtml).toContain('data-testid="notification-unread-badge"')
    expect(openHtml).toContain('data-testid="notification-popover"')
    expect(openHtml).toContain("Live")
    expect(openHtml).toContain("Mark all read")
    expect(openHtml).toContain("Facebook Page token expired")
    expect(openHtml).toContain("Inky loop detected")
    expect(openHtml).toContain("GO approval waiting")
    expect(openHtml).not.toMatch(EMOJI_RE)
    expect(openHtml).not.toMatch(/\$\d/)

    expect(filterNotifications(bus.getItems(), "unread")).toHaveLength(4)
    expect(filterNotifications(bus.getItems(), "action")).toHaveLength(1)
    expect(filterNotifications(bus.getItems(), "alerts")).toHaveLength(2)

    bus.markAllRead()
    expect(bus.getUnreadCount()).toBe(0)
    const readHtml = renderToStaticMarkup(<NotificationBell orgSlug={TEST_ORG} initialOpen />)
    expect(readHtml).not.toContain('data-testid="notification-unread-badge"')
    expect(readHtml).not.toContain("Mark all read")
  })
})

describe("NotificationRulesTab — Routing Matrix & Quiet Hours", () => {
  it("renders Topic x Level x Connector matrix and updates rules & quiet hours cleanly", () => {
    const bus = getOrgSignalBus(TEST_ORG)
    const html = renderToStaticMarkup(<NotificationRulesTab orgSlug={TEST_ORG} />)
    expect(html).toContain('data-testid="notification-rules-tab"')
    expect(html).toContain("Notification Rules")
    expect(html).toContain("Run failures and loops")
    expect(html).toContain("Approvals waiting for GO")
    expect(html).toContain("Connector health")
    expect(html).toContain('data-testid="quiet-hours-card"')
    expect(html).toContain('data-testid="quiet-hours-toggle"')
    expect(html).toContain("Allow Critical alerts during quiet hours")
    expect(html).toContain("Connected alert channels")
    expect(html).not.toMatch(EMOJI_RE)
    expect(html).not.toMatch(/\$\d/)

    bus.updateRule("rule-brain", {
      channels: { in_app: true, push: false, telegram: true, email: true, slack: false },
    })
    bus.updateQuietHours({ enabled: true, startHour: 23, endHour: 6 })
    expect(bus.getQuietHours().enabled).toBe(true)
    expect(bus.getQuietHours().startHour).toBe(23)
    expect(bus.getRules().find((r) => r.id === "rule-brain")?.channels.telegram).toBe(true)
  })
})
