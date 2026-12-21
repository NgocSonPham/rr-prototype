import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import {
  addDaysIso,
  buildMonthGrid,
  combineLocalDateTime,
  computePickerPopoverPosition,
  DatePicker,
  DateTimePicker,
  formatDateDisplay,
  formatMonthTitle,
  generateTimeOptions,
  normalizeTimeValue,
  parseIsoDate,
  splitLocalDateTime,
  TimePicker,
  todayIso,
  tomorrowIso,
} from "./date-time-picker"

const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u
const COST_RE = /\$\s*\d/
const NATIVE_PICKER_RE = /type="(date|time|datetime-local)"/i

function assertClean(html: string) {
  expect(EMOJI_RE.test(html)).toBe(false)
  expect(COST_RE.test(html)).toBe(false)
  expect(NATIVE_PICKER_RE.test(html)).toBe(false)
}

describe("date and time pure helpers", () => {
  it("strictly parses YYYY-MM-DD including leap years", () => {
    expect(parseIsoDate("2026-12-21")).toEqual({
      year: 2026,
      month: 11,
      day: 21,
      iso: "2026-12-21",
    })
    expect(parseIsoDate("2024-02-29")).not.toBeNull()
    expect(parseIsoDate("2025-02-29")).toBeNull()
    expect(parseIsoDate("2026-13-01")).toBeNull()
    expect(parseIsoDate("2026-04-31")).toBeNull()
    expect(parseIsoDate("not-a-date")).toBeNull()
    expect(formatDateDisplay("2026-12-21")).toBe("Dec 21, 2026")
    expect(formatDateDisplay("")).toBe("")
    expect(formatMonthTitle(2026, 11)).toBe("December 2026")
  })

  it("builds Monday-first 42-cell month grids across leap and non-leap years", () => {
    const dec2026 = buildMonthGrid(2026, 11)
    expect(dec2026).toHaveLength(42)
    expect(dec2026[0]?.dateKey).toBe("2026-11-30")
    expect(dec2026[0]?.inCurrentMonth).toBe(false)
    expect(dec2026[1]?.dateKey).toBe("2026-12-01")
    expect(dec2026[1]?.weekday).toBe(1)
    expect(dec2026.some((cell) => cell.dateKey === "2026-12-21" && cell.inCurrentMonth)).toBe(true)

    const feb2024 = buildMonthGrid(2024, 1)
    expect(feb2024.some((cell) => cell.dateKey === "2024-02-29")).toBe(true)
    const feb2025 = buildMonthGrid(2025, 1)
    expect(feb2025.some((cell) => cell.dateKey === "2025-02-29")).toBe(false)
  })

  it("computes Today, Tomorrow and day arithmetic helpers", () => {
    const now = new Date(2026, 11, 21, 10, 15, 0)
    expect(todayIso(now)).toBe("2026-12-21")
    expect(tomorrowIso(now)).toBe("2026-12-22")
    expect(addDaysIso("2024-02-28", 1)).toBe("2024-02-29")
    expect(addDaysIso("2024-02-29", 1)).toBe("2024-03-01")
    expect(addDaysIso("2026-12-31", 1)).toBe("2027-01-01")
  })

  it("normalizes HH:mm values, generates stepped options, and splits/combines local datetimes", () => {
    expect(normalizeTimeValue("9:45")).toBe("09:45")
    expect(normalizeTimeValue("20:30")).toBe("20:30")
    expect(normalizeTimeValue("24:00")).toBeNull()
    expect(normalizeTimeValue("09:60")).toBeNull()

    const halfHour = generateTimeOptions(30)
    expect(halfHour).toHaveLength(48)
    expect(halfHour[0]).toBe("00:00")
    expect(halfHour[halfHour.length - 1]).toBe("23:30")
    expect(halfHour).toContain("09:30")

    const quarterHour = generateTimeOptions(15)
    expect(quarterHour).toHaveLength(96)
    expect(quarterHour).toContain("09:15")
    expect(quarterHour).toContain("09:45")

    expect(splitLocalDateTime("2027-02-05T09:00")).toEqual({ date: "2027-02-05", time: "09:00" })
    expect(combineLocalDateTime("2027-02-05", "09:00")).toBe("2027-02-05T09:00")
    expect(combineLocalDateTime("", "09:00")).toBe("")
  })
})

describe("picker viewport geometry", () => {
  const viewport = { width: 1200, height: 900 }

  it("anchors below when there is room and flips above near the bottom edge", () => {
    const below = computePickerPopoverPosition(
      { top: 100, bottom: 132, left: 40, right: 140 },
      296,
      viewport,
    )
    expect(below.placement).toBe("bottom")
    expect(below.top).toBe(132 + 6)
    expect(below.bottom).toBeUndefined()
    expect(below.left).toBe(40)

    const flipped = computePickerPopoverPosition(
      { top: 700, bottom: 732, left: 40, right: 140 },
      296,
      { width: 1200, height: 760 },
    )
    expect(flipped.placement).toBe("top")
    expect(flipped.bottom).toBe(760 - 700 + 6)
    expect(flipped.top).toBeUndefined()
  })

  it("clamps horizontal left inside the viewport with a 12px gutter", () => {
    const clampedLeft = computePickerPopoverPosition(
      { top: 100, bottom: 132, left: 2, right: 102 },
      296,
      viewport,
    )
    expect(clampedLeft.left).toBe(12)

    const clampedRight = computePickerPopoverPosition(
      { top: 100, bottom: 132, left: 1100, right: 1200 },
      296,
      viewport,
    )
    expect(clampedRight.left).toBe(1200 - 296 - 12)

    const narrow = computePickerPopoverPosition(
      { top: 40, bottom: 72, left: 200, right: 260 },
      296,
      { width: 300, height: 600 },
    )
    expect(narrow.left).toBe(12)
  })
})

describe("DatePicker SSR rendering", () => {
  it("renders formatted date, clear affordance, and zero native date inputs", () => {
    const html = renderToStaticMarkup(
      <DatePicker
        value="2026-12-21"
        onChange={() => {}}
        ariaLabel="Launch date"
        allowClear
        testId="demo-date"
      />,
    )
    expect(html).toContain('data-testid="demo-date"')
    expect(html).toContain('data-testid="demo-date-trigger"')
    expect(html).toContain('aria-label="Launch date"')
    expect(html).toContain("Dec 21, 2026")
    expect(html).toContain('data-testid="demo-date-clear"')
    expect(html).toContain('aria-label="Clear date"')
    assertClean(html)
  })

  it("renders placeholder when empty and omits clear when allowClear is false", () => {
    const html = renderToStaticMarkup(
      <DatePicker value="" onChange={() => {}} placeholder="Select date" testId="empty-date" />,
    )
    expect(html).toContain("Select date")
    expect(html).not.toContain('data-testid="empty-date-clear"')
    assertClean(html)
  })

  it("renders the month grid, selected day, and Today/Tomorrow/Clear quick picks when open", () => {
    const html = renderToStaticMarkup(
      <DatePicker
        value="2026-12-21"
        onChange={() => {}}
        allowClear
        testId="open-date"
        defaultOpen
      />,
    )
    expect(html).toContain('data-testid="open-date-panel"')
    expect(html).toContain("December 2026")
    for (const weekday of ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]) {
      expect(html).toContain(`>${weekday}<`)
    }
    expect(html).toMatch(/aria-pressed="true"[^>]*data-testid="open-date-day-2026-12-21"/)
    expect(html).toContain("bg-primary")
    expect(html).toContain("text-primary-foreground")
    expect(html).toContain('data-testid="open-date-day-2026-11-30"')
    expect(html).toContain("text-muted-foreground/45")
    expect(html).toContain('data-testid="open-date-today"')
    expect(html).toContain('data-testid="open-date-tomorrow"')
    expect(html).toContain('data-testid="open-date-clear-footer"')
    expect(html).toContain("Today")
    expect(html).toContain("Tomorrow")
    expect(html).toContain("Clear")
    assertClean(html)
  })
})

describe("TimePicker SSR rendering", () => {
  it("renders formatted HH:mm and zero native time inputs", () => {
    const html = renderToStaticMarkup(
      <TimePicker
        value="09:30"
        onChange={() => {}}
        ariaLabel="Schedule time"
        testId="demo-time"
      />,
    )
    expect(html).toContain('data-testid="demo-time"')
    expect(html).toContain('data-testid="demo-time-trigger"')
    expect(html).toContain('aria-label="Schedule time"')
    expect(html).toContain("09:30")
    assertClean(html)
  })

  it("renders quick pills, direct entry, and scrolled 30-minute options when open", () => {
    const html = renderToStaticMarkup(
      <TimePicker
        value="09:30"
        onChange={() => {}}
        testId="open-time"
        defaultOpen
      />,
    )
    expect(html).toContain('data-testid="open-time-panel"')
    expect(html).toContain("max-h-[260px]")
    expect(html).toContain('data-testid="open-time-entry"')
    expect(html).toContain('type="text"')
    for (const quick of ["08:00", "09:30", "11:00", "14:00", "18:00", "20:30"]) {
      expect(html).toContain(quick)
    }
    expect(html).toContain('data-testid="open-time-opt-0000"')
    expect(html).toContain('data-testid="open-time-opt-2330"')
    expect(html).toMatch(/aria-selected="true"[^>]*data-testid="open-time-opt-0930"/)
    expect((html.match(/role="option"/g) ?? []).length).toBe(48)
    assertClean(html)
  })

  it("supports 15-minute steps", () => {
    const html = renderToStaticMarkup(
      <TimePicker
        value="09:45"
        onChange={() => {}}
        stepMinutes={15}
        testId="quarter-time"
        defaultOpen
      />,
    )
    expect(html).toContain('data-testid="quarter-time-opt-0915"')
    expect(html).toContain('data-testid="quarter-time-opt-0945"')
    assertClean(html)
  })
})

describe("DateTimePicker SSR rendering", () => {
  it("renders combined local ISO mode as aligned DatePicker + TimePicker with zero native pickers", () => {
    const html = renderToStaticMarkup(
      <DateTimePicker
        value="2026-12-21T09:30"
        onChange={() => {}}
        ariaLabel="Schedule"
        testId="demo-datetime"
      />,
    )
    expect(html).toContain('data-testid="demo-datetime"')
    expect(html).toContain("flex items-center gap-2")
    expect(html).toContain('data-testid="demo-datetime-date"')
    expect(html).toContain('data-testid="demo-datetime-time"')
    expect(html).toContain("Dec 21, 2026")
    expect(html).toContain("09:30")
    assertClean(html)
  })

  it("renders paired date/time mode cleanly", () => {
    const html = renderToStaticMarkup(
      <DateTimePicker
        date="2026-12-21"
        time="14:00"
        onDateChange={() => {}}
        onTimeChange={() => {}}
        testId="paired-datetime"
      />,
    )
    expect(html).toContain('data-testid="paired-datetime-date"')
    expect(html).toContain('data-testid="paired-datetime-time"')
    expect(html).toContain("Dec 21, 2026")
    expect(html).toContain("14:00")
    assertClean(html)
  })
})
