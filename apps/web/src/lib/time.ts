// Every time the app shows is Vietnam time (Asia/Ho_Chi_Minh), whatever the
// browser's or the server's zone: the owner, the audience and the schedule are
// all in Vietnam, and the same post must never read "Mon 20:30" on one screen
// and "Tue 03:30" on another.

export const APP_TZ = "Asia/Ho_Chi_Minh"

export type TimeParts = { wd: string; day: string; mon: string; month: string; year: string; hm: string }

/** Weekday, day, month and "HH:mm" of an instant in Vietnam time; null when it is not a date. */
export function vnParts(input: string | number | Date): TimeParts | null {
  const d = input instanceof Date ? input : new Date(input)
  if (Number.isNaN(d.getTime())) return null
  const p = new Intl.DateTimeFormat("en-GB", {
    timeZone: APP_TZ,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d)
  const v = (t: Intl.DateTimeFormatPartTypes) => p.find((x) => x.type === t)?.value ?? ""
  const month = new Intl.DateTimeFormat("en-GB", { timeZone: APP_TZ, month: "long" }).format(d)
  return { wd: v("weekday"), day: v("day"), mon: v("month"), month, year: v("year"), hm: `${v("hour")}:${v("minute")}` }
}

/** "Tue 20:30": a slot in the week. */
export function formatSlot(input: string | number | Date | null | undefined): string {
  const p = input == null ? null : vnParts(input)
  return p ? `${p.wd} ${p.hm}` : ""
}

/** "Tue 15 Dec 20:30". */
export function formatDateTime(input: string | number | Date | null | undefined): string {
  const p = input == null ? null : vnParts(input)
  return p ? `${p.wd} ${p.day} ${p.mon} ${p.hm}` : ""
}

/** "15 Dec 20:30" (no weekday). */
export function formatDayTime(input: string | number | Date | null | undefined): string {
  const p = input == null ? null : vnParts(input)
  return p ? `${p.day} ${p.mon} ${p.hm}` : ""
}

/** "20:30". */
export function formatClock(input: string | number | Date | null | undefined): string {
  const p = input == null ? null : vnParts(input)
  return p ? p.hm : ""
}

/** "15 Dec 2026". */
export function formatDate(input: string | number | Date | null | undefined): string {
  const p = input == null ? null : vnParts(input)
  return p ? `${p.day} ${p.mon} ${p.year}` : ""
}

/** The hour of day (0-23) in Vietnam time. */
export function vnHour(input: string | number | Date = new Date()): number {
  const p = vnParts(input)
  return p ? Number(p.hm.slice(0, 2)) : 0
}

/** "2026-12-15": the calendar day in Vietnam time, to tell "today" from "yesterday". */
export function vnDayKey(input: string | number | Date): string {
  const d = input instanceof Date ? input : new Date(input)
  if (Number.isNaN(d.getTime())) return ""
  return new Intl.DateTimeFormat("en-CA", { timeZone: APP_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d)
}

/** "Dec 14" in Vietnam time. */
export function formatMonthDay(input: string | number | Date): string {
  const d = input instanceof Date ? input : new Date(input)
  if (Number.isNaN(d.getTime())) return ""
  return d.toLocaleDateString("en-US", { timeZone: APP_TZ, month: "short", day: "numeric" })
}
