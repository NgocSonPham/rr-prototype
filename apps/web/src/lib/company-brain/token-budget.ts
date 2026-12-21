export const BRAIN_RECOMMENDED_TOKEN_LIMIT = 1_000_000

export type BrainCapacityTier = "healthy" | "recommended" | "high"

export type BrainTokenBudget = {
  usedTokens: number
  limitTokens: number
  usedPercent: number
  tier: BrainCapacityTier
  tierLabel: string
  lastCompactedAt: string | null
  lastCompactedLabel: string
  projectedTokens: number
  projectedPercent: number
  savedTokens: number
  reductionPercent: number
}

export function formatTokenCount(tokens: number): string {
  const safe = Math.max(0, Math.round(tokens))
  if (safe >= 1_000_000) {
    const m = safe / 1_000_000
    return `${m % 1 === 0 ? m.toFixed(0) : m.toFixed(2).replace(/0$/, "")}M`
  }
  if (safe >= 1_000) {
    return `${Math.round(safe / 1_000)}k`
  }
  return String(safe)
}

export function formatLastCompactTime(iso: string | null): string {
  if (!iso) return "Never compacted yet"
  const ms = Date.parse(iso)
  if (Number.isNaN(ms)) return iso
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(new Date(ms))
}

function estimateTextTokens(text: string): number {
  const chars = text.trim().length
  return Math.max(1, Math.ceil(chars / 4))
}

export function estimateBrainTokenBudget({
  items,
  docs,
  snapshots,
  activity,
  duplicateCount,
  staleCount,
  limitTokens = BRAIN_RECOMMENDED_TOKEN_LIMIT,
}: {
  items: ReadonlyArray<{
    title: string
    content: string
    pinned?: boolean
    enabled?: boolean
  }>
  docs: ReadonlyArray<{
    title: string
    summary?: string
    content?: string
    status?: string
  }>
  snapshots?: ReadonlyArray<{ createdAt: string }>
  activity?: ReadonlyArray<{ action: string; at: string }>
  duplicateCount: number
  staleCount: number
  limitTokens?: number
}): BrainTokenBudget {
  const activeItems = items.filter((item) => item.enabled !== false)
  const activeDocs = docs.filter((doc) => doc.status !== "archived")

  // Combine raw text tokens with deterministic indexed-chunk & retrieval-context footprint
  let itemTokens = 0
  let pinnedTokens = 0
  for (const item of activeItems) {
    const raw = estimateTextTokens(`${item.title} ${item.content}`)
    const indexed = 28_000 + raw * 180
    itemTokens += indexed
    if (item.pinned) pinnedTokens += indexed
  }

  let docTokens = 0
  for (const doc of activeDocs) {
    const raw = estimateTextTokens(`${doc.title} ${doc.summary ?? ""} ${doc.content ?? ""}`)
    docTokens += 72_000 + raw * 210
  }

  // Factor in recent compaction cleanly: if Brain was already compacted after last change, reflect lighter footprint
  const compactActivity = (activity ?? []).find((entry) => entry.action === "compacted")
  const latestSnapshot = snapshots?.[0]
  const lastCompactedAt = compactActivity?.at ?? latestSnapshot?.createdAt ?? null
  const isFreshlyCompacted = Boolean(activity?.[0]?.action === "compacted")

  const rawUsed = itemTokens + docTokens
  const usedTokens = Math.min(
    Math.round(limitTokens * 0.96),
    isFreshlyCompacted ? Math.round(rawUsed * 0.72) : rawUsed,
  )

  const usedPercent = Math.min(
    99,
    usedTokens === 0 ? 0 : Math.max(1, Math.round((usedTokens / limitTokens) * 100)),
  )

  const tier: BrainCapacityTier =
    usedPercent >= 80 ? "high" : usedPercent >= 55 ? "recommended" : "healthy"
  const tierLabel =
    tier === "high"
      ? "Near limit · Compact now"
      : tier === "recommended"
        ? "Compact recommended"
        : "Healthy"

  // Projected savings from merging duplicates, archiving stale entries, and deduplicating non-pinned chunks
  const compactablePool = Math.max(0, usedTokens - Math.min(pinnedTokens, Math.round(usedTokens * 0.45)))
  const dupSavings = duplicateCount * 36_000
  const staleSavings = staleCount * 32_000
  const chunkCompression = isFreshlyCompacted
    ? Math.round(compactablePool * 0.06)
    : Math.round(compactablePool * 0.24)
  const rawSavings = dupSavings + staleSavings + chunkCompression
  const maxSavings = Math.round(compactablePool * 0.65)
  const savedTokens = Math.min(maxSavings, rawSavings)
  const projectedTokens = Math.max(0, usedTokens - savedTokens)
  const projectedPercent = Math.min(
    99,
    projectedTokens === 0 ? 0 : Math.max(1, Math.round((projectedTokens / limitTokens) * 100)),
  )
  const reductionPercent =
    usedTokens > 0 ? Math.max(0, Math.round((savedTokens / usedTokens) * 100)) : 0

  return {
    usedTokens,
    limitTokens,
    usedPercent,
    tier,
    tierLabel,
    lastCompactedAt,
    lastCompactedLabel: formatLastCompactTime(lastCompactedAt),
    projectedTokens,
    projectedPercent,
    savedTokens,
    reductionPercent,
  }
}
