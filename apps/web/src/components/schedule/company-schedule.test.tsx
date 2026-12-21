import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it } from "vitest"
import type { Company } from "../../lib/entry-path"
import { CompanyScheduleView } from "./company-schedule-view"
import { ALL_SCHEDULE_PLATFORMS, PLATFORM_META, PlatformIcon } from "./platform-badge"
import { ScheduleFilterPopover } from "./schedule-content-parts"
import {
  addRecurringSchedule,
  approveScheduledContent,
  buildMonthCalendarGrid,
  buildUpcomingAgenda,
  createInitialScheduledContent,
  filterAndSortSchedules,
  filterScheduledContent,
  loadCompanyScheduledContent,
  loadCompanySchedules,
  matchesCronDay,
  resetCompanySchedules,
  toggleScheduleEnabled,
  triggerScheduleRunNow,
  validateCronExpr,
} from "./schedule-data"

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u

const adminOrg: Company = {
  id: "org-wo",
  slug: "workoptional-sched-test",
  name: "WorkOptional",
  canCreate: true,
  projects: [{ id: "proj-book", slug: "book-launch", name: "WorkOptional Book Launch", role: "owner", active: true }],
}

const memberOrg: Company = {
  ...adminOrg,
  canCreate: false,
}

afterEach(() => {
  resetCompanySchedules(adminOrg.slug)
})

describe("Schedule data helpers, 14 Book 2 omnichannel posts, calendar expansion & mutations", () => {
  it("validates 5-field cron expressions strictly", () => {
    expect(validateCronExpr("0 8 * * *")).toBe(true)
    expect(validateCronExpr("30 7 * * 1-5")).toBe(true)
    expect(validateCronExpr("0 */6 * * *")).toBe(true)
    expect(validateCronExpr("0 8 * *")).toBe(false)
    expect(validateCronExpr("0 8 * * * *")).toBe(false)
    expect(validateCronExpr("invalid cron expression here now")).toBe(false)
  })

  it("seeds 14 Book 2 V5.1 omnichannel scheduled posts across all 7 platforms with verified images, zero emojis, zero dollar signs", () => {
    const content = createInitialScheduledContent(adminOrg)
    expect(content).toHaveLength(14)

    const coveredPlatforms = new Set(content.map((c) => c.platform))
    for (const pid of ALL_SCHEDULE_PLATFORMS) {
      expect(coveredPlatforms.has(pid)).toBe(true)
    }

    for (const post of content) {
      expect(post.imageUrl).toMatch(/^\/demo\/workoptional\/.+\.(jpg|png)$/)
      expect(post.bookQuote && post.bookQuote.length > 10).toBe(true)
      expect(post.accountHandle).toBe(PLATFORM_META[post.platform].handle)
      const combined = `${post.title} ${post.headline} ${post.bookQuote ?? ""} ${post.bodyCopy} ${post.targetOutcome ?? ""}`
      expect(combined).not.toMatch(EMOJI_RE)
      expect(combined).not.toMatch(/\$\d/)
    }

    expect(content.find((c) => c.id === "CNT-301")?.title).toContain("Facebook Launch Post")
    expect(content.find((c) => c.id === "CNT-302")?.title).toContain("LinkedIn Founder Note")
    expect(content.find((c) => c.id === "CNT-303")?.title).toContain("Newsletter Dispatch")
  })

  it("filters scheduled content by platform and search query", () => {
    const content = createInitialScheduledContent(adminOrg)
    expect(filterScheduledContent(content, { platform: "instagram" })).toHaveLength(3)
    expect(filterScheduledContent(content, { platform: "linkedin" })).toHaveLength(3)
    expect(filterScheduledContent(content, { platform: "youtube" })).toHaveLength(2)
    expect(filterScheduledContent(content, { platform: "facebook" })).toHaveLength(2)
    expect(filterScheduledContent(content, { platform: "x" })).toHaveLength(2)
    expect(filterScheduledContent(content, { platform: "email" })).toHaveLength(1)
    expect(filterScheduledContent(content, { platform: "website" })).toHaveLength(1)

    const queryHits = filterScheduledContent(content, { query: "Forever Brain" })
    expect(queryHits.map((p) => p.id)).toEqual(["CNT-307"])
  })

  it("approves Waiting GO scheduled posts live in the store", () => {
    const before = loadCompanyScheduledContent(adminOrg).find((p) => p.id === "CNT-301")!
    expect(before.goStatus).toBe("pending_go")

    const next = approveScheduledContent(adminOrg, "CNT-301")
    const after = next.find((p) => p.id === "CNT-301")!
    expect(after.goStatus).toBe("approved_scheduled")
    expect(loadCompanyScheduledContent(adminOrg).find((p) => p.id === "CNT-301")?.goStatus).toBe(
      "approved_scheduled",
    )
  })

  it("filters and sorts 8 recurring schedules by target type, status, search, and sort key", () => {
    const all = loadCompanySchedules(adminOrg)
    expect(all).toHaveLength(8)

    const systems = filterAndSortSchedules(all, {
      targetType: "system",
      status: "all",
      query: "",
      sortBy: "name_asc",
    })
    expect(systems.map((s) => s.id)).toEqual(["SCH-101", "SCH-107"])

    const paused = filterAndSortSchedules(all, {
      targetType: "all",
      status: "paused",
      query: "",
      sortBy: "next_run",
    })
    expect(paused.map((s) => s.id)).toEqual(["SCH-105"])

    const byName = filterAndSortSchedules(all, {
      targetType: "all",
      status: "all",
      query: "",
      sortBy: "name_asc",
    })
    expect(byName[0]?.name).toBe("Daily Learning Digest")
    expect(byName[1]?.name).toBe("Friday Weekly Launch Recap")
  })

  it("expands cron schedules & prioritizes publishing posts above recurring jobs on the Month Calendar grid", () => {
    const refDate = new Date(Date.UTC(2026, 11, 17)) // Thu Dec 17, 2026
    expect(matchesCronDay("0 8 * * *", refDate)).toBe(true)
    expect(matchesCronDay("0 9 * * 1-5", refDate)).toBe(true)
    expect(matchesCronDay("0 17 * * 5", refDate)).toBe(false) // Thu != Fri
    expect(matchesCronDay("0 14 * * 2,4", refDate)).toBe(true) // Thu == 4

    const schedules = loadCompanySchedules(adminOrg)
    const content = createInitialScheduledContent(adminOrg)
    const cells = buildMonthCalendarGrid(2026, 11, schedules, content, refDate)
    expect(cells.length % 7).toBe(0)

    const todayCell = cells.find((c) => c.dateKey === "2026-12-17")!
    expect(todayCell.isToday).toBe(true)
    expect(todayCell.events.some((e) => e.sourceId === "SCH-101")).toBe(true)
    expect(todayCell.events.some((e) => e.sourceId === "CNT-301")).toBe(true)
    // Publishing posts must appear BEFORE recurring jobs in the cell list
    expect(todayCell.events[0]?.kind).toBe("content")
    expect(todayCell.events[1]?.kind).toBe("content")
    expect(todayCell.events[2]?.kind).toBe("content")
    // Paused SCH-105 must not appear on the calendar
    expect(cells.some((c) => c.events.some((e) => e.sourceId === "SCH-105"))).toBe(false)
  })

  it("toggles recurring schedules and updates Upcoming Timeline live", () => {
    const initial = loadCompanySchedules(adminOrg)
    const content = createInitialScheduledContent(adminOrg)
    const before = buildUpcomingAgenda(initial, content)
    const beforeIds = before.flatMap((g) => g.items.map((i) => i.id))
    expect(beforeIds).toContain("SCH-101")
    expect(beforeIds).not.toContain("SCH-105")

    const afterPause = toggleScheduleEnabled(adminOrg, "SCH-101")
    const after = buildUpcomingAgenda(afterPause, content)
    const afterIds = after.flatMap((g) => g.items.map((i) => i.id))
    expect(afterIds).not.toContain("SCH-101")
  })

  it("triggers Run now with unique request ID without shifting nextRunAt", () => {
    const before = loadCompanySchedules(adminOrg).find((s) => s.id === "SCH-102")!
    const { schedules, requestId } = triggerScheduleRunNow(adminOrg, "SCH-102")
    const after = schedules.find((s) => s.id === "SCH-102")!
    expect(requestId).toMatch(/^req_/)
    expect(after.nextRunAt).toBe(before.nextRunAt)
    expect(after.nextRunDisplay).toBe(before.nextRunDisplay)
    expect(after.lastManualTriggerId).toBe(requestId)
  })

  it("adds a new recurring schedule cleanly", () => {
    const created = addRecurringSchedule(adminOrg, {
      name: "Friday Launch Metrics Digest",
      targetType: "agent",
      targetAgentId: "scout",
      targetName: "Scout v2",
      scope: "Company",
      cronExpr: "0 17 * * 5",
      timezone: "Asia/Ho_Chi_Minh",
      misfirePolicy: "coalesce_once",
    })
    expect(created.name).toBe("Friday Launch Metrics Digest")
    expect(loadCompanySchedules(adminOrg)[0].id).toBe(created.id)
  })
})

describe("CompanyScheduleView Buffer-clean Schedule, filters, drawer & in-place modals", () => {
  const refDate = new Date(Date.UTC(2026, 11, 17))

  it("renders the 2-row Buffer header with calendar default, no Connected Channels wall, Add slots and view modal wiring", () => {
    const html = renderToStaticMarkup(<CompanyScheduleView org={adminOrg} referenceDate={refDate} />)
    expect(html).toContain('data-testid="company-schedule"')
    expect(html).toContain('data-testid="schedule-fixed-header"')
    expect(html).toContain("Schedule")
    expect(html).not.toContain("CONNECTED CHANNELS")
    expect(html).not.toContain("Connected channels")
    expect(html).not.toContain('data-testid="schedule-connected-channels"')
    expect(html).not.toContain("Omnichannel publishing calendar")
    expect(html).not.toContain("<select")

    expect(html).toContain('data-testid="schedule-view-list"')
    expect(html).toContain('data-testid="schedule-view-calendar"')
    expect(html).toContain('aria-pressed="true"')
    expect(html).toContain('data-testid="schedule-no-date-btn"')
    expect(html).toContain("Unscheduled (5)")
    expect(html).toContain('data-testid="schedule-new-post-btn"')
    expect(html).toContain('data-testid="schedule-tab-all"')
    expect(html).toContain('data-testid="schedule-tab-scheduled"')
    expect(html).toContain('data-testid="schedule-tab-published"')
    expect(html).toContain('data-testid="schedule-search-input"')
    expect(html).toContain('data-testid="schedule-filter-popover-trigger"')
    expect(html).toContain('data-testid="schedule-recurring-link"')
    expect(html).toContain("Recurring Jobs")
    expect(html).toContain("?section=workflows&amp;tab=recurring")
    expect(html).toContain("Ho Chi Minh (ICT)")
    expect(html).not.toContain("schedule-active-filter-chips-chip-")
    expect(html).not.toContain("Clear all")

    expect(html).toContain('data-testid="schedule-calendar-view"')
    expect(html).toContain('data-testid="schedule-calendar-grid"')
    expect(html).toContain("December 2026")
    expect(html).toContain("Mon")
    expect(html).toContain("Sun")
    expect(html).toContain('data-testid="calendar-day-2026-12-17"')
    expect(html).toContain('data-testid="calendar-add-2026-12-17"')
    expect(html).toContain('data-testid="calendar-add-2026-12-21"')
    expect(html).toContain('data-testid="calendar-event-cnt-book2-04"')
    expect(html).toContain('data-testid="calendar-event-cnt-book2-05"')
    expect(html).toContain('data-testid="calendar-event-cnt-academy-09"')
    expect(html).toContain("The reading ritual behind five calm launches")
    expect(html).not.toMatch(EMOJI_RE)
    expect(html).not.toContain("$")
  })

  it("renders multi-select Filter popover checkboxes with all 7 channel SVG icons, statuses and inline clear reset", () => {
    const html = renderToStaticMarkup(
      <ScheduleFilterPopover
        testId="schedule-filter-popover"
        defaultOpen
        activeCount={1}
        activeSummaryTestId="schedule-active-filter-chips"
        onReset={() => {}}
        onChange={() => {}}
        groups={[
          {
            id: "channel",
            label: "Channels",
            values: ["linkedin"],
            options: ALL_SCHEDULE_PLATFORMS.map((platform) => ({
              value: platform,
              label: PLATFORM_META[platform].label,
              count: 1,
              icon: <PlatformIcon platform={platform} size={14} />,
            })),
          },
          {
            id: "status",
            label: "Approval Status",
            values: [],
            options: [{ value: "approved", label: "Approved", count: 2 }],
          },
        ]}
      />,
    )
    expect(html).toContain('data-testid="schedule-filter-popover-trigger"')
    expect(html).toContain('data-testid="schedule-filter-popover-badge"')
    expect(html).toContain('data-testid="schedule-filter-popover-clear-inline"')
    expect(html).toContain('data-testid="schedule-active-filter-chips"')
    expect(html).toContain("Channels: LinkedIn")
    expect(html).toContain('data-testid="schedule-filter-popover-panel"')
    expect(html).toContain('role="checkbox"')
    for (const platform of ALL_SCHEDULE_PLATFORMS) {
      expect(html).toContain(`data-testid="schedule-filter-popover-opt-channel-${platform}"`)
      expect(html).toContain(`data-testid="platform-icon-${platform}"`)
    }
    expect(html).toContain('data-testid="schedule-filter-popover-opt-status-approved"')
    expect(html).not.toContain("schedule-active-filter-chips-chip-")
    expect(html).not.toContain("<select")
    expect(html).not.toMatch(EMOJI_RE)
    expect(html).not.toContain("$")
  })

  it("opens the Unscheduled drawer and ContentItemDetailModal in-place with zero navigation jump", () => {
    const drawerHtml = renderToStaticMarkup(
      <CompanyScheduleView org={adminOrg} referenceDate={refDate} initialNoDateOpen />,
    )
    expect(drawerHtml).toContain('data-testid="schedule-no-date-drawer"')
    expect(drawerHtml).toContain("Unscheduled (5)")
    expect((drawerHtml.match(/data-testid="no-date-row-/g) ?? []).length).toBe(5)
    expect(drawerHtml).toContain('data-testid="no-date-row-cnt-book2-03"')
    expect(drawerHtml).toContain('data-testid="no-date-row-cnt-book2-10"')
    expect(drawerHtml).toContain('data-testid="no-date-date-cnt-book2-03"')
    expect(drawerHtml).toContain('data-testid="no-date-assign-cnt-book2-03"')
    expect(drawerHtml).not.toMatch(EMOJI_RE)
    expect(drawerHtml).not.toContain("$")

    const detailHtml = renderToStaticMarkup(
      <CompanyScheduleView org={adminOrg} referenceDate={refDate} initialDetailItemId="cnt-book2-04" />,
    )
    expect(detailHtml).toContain('data-testid="content-item-detail-modal"')
    expect(detailHtml).toContain('data-testid="detail-preview"')
    expect(detailHtml).toContain("The reading ritual behind five calm launches")
    expect(detailHtml).toContain("object-contain")
    expect(detailHtml).toContain('data-testid="detail-edit-btn"')
    expect(detailHtml).toContain('data-testid="detail-schedule-btn"')
    expect(detailHtml).toContain('data-testid="detail-publish-btn"')
    expect(detailHtml).not.toMatch(EMOJI_RE)
    expect(detailHtml).not.toContain("$")
  })

  it("keeps the interactive Month Calendar grid on empty months and shows a minimal empty Queue state", () => {
    const emptyMonthHtml = renderToStaticMarkup(
      <CompanyScheduleView org={adminOrg} referenceDate={new Date(Date.UTC(2027, 0, 15))} />,
    )
    expect(emptyMonthHtml).toContain('data-testid="schedule-empty-banner"')
    expect(emptyMonthHtml).toContain("No posts scheduled yet. Hover any day to add one.")
    expect(emptyMonthHtml).toContain('data-testid="schedule-empty-new-post"')
    expect(emptyMonthHtml).toContain('data-testid="schedule-calendar-grid"')
    expect(emptyMonthHtml).toContain('data-testid="calendar-add-2027-01-15"')
    expect(emptyMonthHtml).not.toMatch(EMOJI_RE)
    expect(emptyMonthHtml).not.toContain("$")

    const emptyQueueHtml = renderToStaticMarkup(
      <CompanyScheduleView org={adminOrg} referenceDate={refDate} initialTab="timeline" initialEmpty />,
    )
    expect(emptyQueueHtml).toContain('data-testid="schedule-list-view"')
    expect(emptyQueueHtml).toContain('data-testid="schedule-queue-empty"')
    expect(emptyQueueHtml).toContain("No posts in queue")
    expect(emptyQueueHtml).toContain("Schedule a post to see it here.")
    expect(emptyQueueHtml).toContain("New Post")
    expect(emptyQueueHtml).not.toMatch(EMOJI_RE)
    expect(emptyQueueHtml).not.toContain("$")
  })

  it("enforces RBAC project scope filtering on scheduled items", () => {
    const adminHtml = renderToStaticMarkup(
      <CompanyScheduleView org={adminOrg} referenceDate={refDate} />,
    )
    expect(adminHtml).toContain('data-testid="calendar-event-cnt-book2-04"')
    expect(adminHtml).toContain('data-testid="calendar-event-cnt-academy-09"')

    const memberHtml = renderToStaticMarkup(
      <CompanyScheduleView org={memberOrg} referenceDate={refDate} />,
    )
    expect(memberHtml).toContain('data-testid="calendar-event-cnt-book2-04"')
    expect(memberHtml).not.toContain('data-testid="calendar-event-cnt-academy-09"')
    expect(memberHtml).toContain("Unscheduled (3)")
    expect(memberHtml).not.toMatch(EMOJI_RE)
    expect(memberHtml).not.toContain("$")
  })

  it("shows inline clear control and project name summary when pre-scoped by initialProjectId", () => {
    const html = renderToStaticMarkup(
      <CompanyScheduleView
        org={adminOrg}
        projects={adminOrg.projects}
        initialProjectId={adminOrg.projects[0].id}
        referenceDate={refDate}
      />,
    )
    expect(html).toContain('data-testid="schedule-filter-popover"')
    expect(html).toContain('data-testid="schedule-filter-popover-clear-inline"')
    expect(html).toContain('data-testid="schedule-active-filter-chips"')
    expect(html).toContain(adminOrg.projects[0].name)
    expect(html).not.toContain("schedule-active-filter-chips-chip-")
  })
})
