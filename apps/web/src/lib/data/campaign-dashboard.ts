// Numbers behind the campaign dashboard (components/views/campaign-dashboard.tsx).

export const DAY = 86_400_000
export const dayKey = (d: Date) => d.toISOString().slice(0, 10)

/** The first number in a target ("1,000 VIP sign-ups" -> 1000, "150k" -> 150000). */
export function targetNumber(text: string): number {
  const m = text.replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*(k|m)?/i)
  if (!m) return 0
  return Math.round(Number(m[1]) * (m[2]?.toLowerCase() === "k" ? 1000 : m[2]?.toLowerCase() === "m" ? 1_000_000 : 1))
}

/** Cumulative sign-ups per day from the campaign start to today. */
export function signupSeries(createdAt: string[], start: Date, today: Date): { day: string; total: number }[] {
  const perDay = new Map<string, number>()
  for (const at of createdAt) perDay.set(at.slice(0, 10), (perDay.get(at.slice(0, 10)) ?? 0) + 1)
  const out: { day: string; total: number }[] = []
  let total = [...perDay.entries()].filter(([d]) => d < dayKey(start)).reduce((s, [, n]) => s + n, 0)
  for (let t = start.getTime(); t <= today.getTime(); t += DAY) {
    const key = dayKey(new Date(t))
    total += perDay.get(key) ?? 0
    out.push({ day: key, total })
  }
  return out
}

