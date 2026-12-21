// When the owner shares a Facebook-group share kit by hand. A share kit goes on
// the Google calendar only after the owner approves it at a time they pick
// (`inbox_items.payload.share_schedule`); group i is at start + i * spacing.
// Times are Vietnam time (Asia/Ho_Chi_Minh, UTC+7 all year, no daylight saving).
// Pure helpers, unit tested; the worker reads the same payload shape.

export const SHARE_TIME_ZONE = "Asia/Ho_Chi_Minh"
export const SHARE_DEFAULT_HOUR = 20
export const SHARE_DEFAULT_SPACING_MIN = 30
export const SHARE_MIN_SPACING = 0
export const SHARE_MAX_SPACING = 24 * 60

const VN_OFFSET_MS = 7 * 3600_000
const DAY_MS = 86_400_000

/** What `payload.share_schedule` holds once the owner approved the kit. */
export type ShareSchedule = {
  /** ISO time of the first group. */
  start: string
  /** Minutes between two groups. */
  spacingMin: number
  /** ISO time the owner approved. */
  approvedAt: string
}

/** A date and a time as the pickers show them, in Vietnam time. */
export type VnLocal = { date: string; time: string }

const pad = (n: number) => String(n).padStart(2, "0")

/** An ISO time → its Vietnam date ("2026-12-10") and time ("20:00"). */
export function toVnLocal(iso: string | Date): VnLocal {
  const local = new Date((iso instanceof Date ? iso.getTime() : Date.parse(iso)) + VN_OFFSET_MS)
  return {
    date: `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}`,
    time: `${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`,
  }
}

/** A Vietnam date and time from the pickers → ISO, or null when either is not valid. */
export function fromVnLocal({ date, time }: VnLocal): string | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim())
  const t = /^(\d{1,2}):(\d{2})$/.exec(time.trim())
  if (!d || !t) return null
  const [y, mo, da, h, mi] = [Number(d[1]), Number(d[2]), Number(d[3]), Number(t[1]), Number(t[2])]
  if (mo < 1 || mo > 12 || da < 1 || da > 31 || h > 23 || mi > 59) return null
  const utc = Date.UTC(y, mo - 1, da, h, mi)
  // Date.UTC rolls 31 Feb over to March: refuse it instead.
  if (new Date(utc).getUTCDate() !== da) return null
  return new Date(utc - VN_OFFSET_MS).toISOString()
}

/** The default first time: today 20:00 Vietnam time, or tomorrow 20:00 when that has passed. */
export function defaultShareStart(now: Date = new Date()): string {
  const local = new Date(now.getTime() + VN_OFFSET_MS)
  let slot = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), SHARE_DEFAULT_HOUR) - VN_OFFSET_MS
  if (slot <= now.getTime()) slot += DAY_MS
  return new Date(slot).toISOString()
}

/** A whole number of minutes within the allowed range, or null. */
export function parseSpacing(value: string | number): number | null {
  const n = typeof value === "number" ? value : Number(String(value).trim())
  if (!Number.isFinite(n) || !Number.isInteger(n) || String(value).trim() === "") return null
  return n >= SHARE_MIN_SPACING && n <= SHARE_MAX_SPACING ? n : null
}

/** When group i is shared: start + i * spacing. */
export function shareTimes(startIso: string, spacingMin: number, count: number): string[] {
  const start = Date.parse(startIso)
  return Array.from({ length: Math.max(0, count) }, (_, i) => new Date(start + i * spacingMin * 60_000).toISOString())
}

/** The preview list: each group with its time. */
export function sharePreview<T extends { name: string }>(groups: readonly T[], startIso: string, spacingMin: number): { name: string; at: string; label: string }[] {
  const times = shareTimes(startIso, spacingMin, groups.length)
  return groups.map((g, i) => ({ name: g.name, at: times[i]!, label: formatVnTime(times[i]!) }))
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** "Thu 10 Dec · 20:00" in Vietnam time. */
export function formatVnTime(iso: string): string {
  const local = new Date(Date.parse(iso) + VN_OFFSET_MS)
  return `${DAYS[local.getUTCDay()]} ${local.getUTCDate()} ${MONTHS[local.getUTCMonth()]} · ${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`
}

/** "20:00" in Vietnam time. */
export function formatVnClock(iso: string): string {
  return toVnLocal(iso).time
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v)
}

/** The stored schedule (`payload.share_schedule`), or undefined when the kit is not approved. */
export function readShareSchedule(payload: unknown): ShareSchedule | undefined {
  if (!isRecord(payload) || !isRecord(payload.share_schedule)) return undefined
  if (typeof payload.share_rejected_at === "string") return undefined
  const s = payload.share_schedule
  const start = typeof s.start === "string" && !Number.isNaN(Date.parse(s.start)) ? new Date(s.start).toISOString() : null
  const spacing = parseSpacing(typeof s.spacing_min === "number" ? s.spacing_min : NaN)
  if (!start || spacing === null) return undefined
  return { start, spacingMin: spacing, approvedAt: typeof s.approved_at === "string" ? s.approved_at : start }
}

/** True when the owner rejected the kit (`payload.share_rejected_at`). */
export function isShareRejected(payload: unknown): boolean {
  return isRecord(payload) && typeof payload.share_rejected_at === "string"
}

/** The payload after an approval: the schedule set, any earlier rejection dropped. */
export function withShareSchedule(payload: unknown, start: string, spacingMin: number, now: Date = new Date()): Record<string, unknown> {
  const base = isRecord(payload) ? { ...payload } : {}
  delete base.share_rejected_at
  return { ...base, share_schedule: { start, spacing_min: spacingMin, approved_at: now.toISOString() } }
}

/** The payload after a rejection: no schedule, the time it was rejected. */
export function withShareRejected(payload: unknown, now: Date = new Date()): Record<string, unknown> {
  const base = isRecord(payload) ? { ...payload } : {}
  delete base.share_schedule
  return { ...base, share_rejected_at: now.toISOString() }
}

/** True when the time is already behind us. */
export function hasPassed(iso: string, now: number = Date.now()): boolean {
  return Date.parse(iso) < now
}
