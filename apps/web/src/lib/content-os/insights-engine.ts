import type {
  ContentItem,
  ContentPlatform,
  InsightsRange,
} from "./types"

export type InsightsChannelSummary = {
  channel: ContentPlatform
  posts: number
  impressions: number
  likes: number
  comments: number
  clicks: number
  engagementRate: number
}

export type InsightsTopPost = {
  id: string
  title: string
  platform: ContentPlatform
  liveUrl: string | null
  scheduledDate: string | null
  impressions: number
  likes: number
  comments: number
  clicks: number
  engagementRate: number
}

export type InsightsOpportunity = {
  id: string
  title: string
  detail: string
  channel: ContentPlatform | "all"
  metricLabel: string
}

export type InsightsSummary = {
  impressions: number
  likes: number
  comments: number
  clicks: number
  engagementRate: number
  impressionsDeltaPct: number
  likesDeltaPct: number
}

export type InsightsReport = {
  isEmpty: boolean
  summary: InsightsSummary
  byChannel: InsightsChannelSummary[]
  topPosts: InsightsTopPost[]
  opportunities: InsightsOpportunity[]
  csv: string
}

export const INSIGHTS_REFERENCE_DATE = "2026-12-18"

const PLATFORM_LABELS: Record<ContentPlatform, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  linkedin: "LinkedIn",
  x: "X",
  youtube: "YouTube",
  email: "Email",
  website: "Website",
}

type DateWindow = { start: string; end: string; prevStart: string; prevEnd: string }

function windowForRange(range: InsightsRange): DateWindow {
  switch (range) {
    case "7d":
      return {
        start: "2026-12-12",
        end: "2026-12-18",
        prevStart: "2026-12-05",
        prevEnd: "2026-12-11",
      }
    case "mtd":
      return {
        start: "2026-12-01",
        end: "2026-12-18",
        prevStart: "2026-11-13",
        prevEnd: "2026-11-30",
      }
    case "last":
      return {
        start: "2026-11-01",
        end: "2026-11-30",
        prevStart: "2026-10-02",
        prevEnd: "2026-10-31",
      }
    case "30d":
    default:
      return {
        start: "2026-11-19",
        end: "2026-12-18",
        prevStart: "2026-10-20",
        prevEnd: "2026-11-18",
      }
  }
}

function itemDate(item: ContentItem): string {
  return item.scheduledDate ?? item.updatedAt.slice(0, 10)
}

function inWindow(item: ContentItem, start: string, end: string): boolean {
  const date = itemDate(item)
  return date >= start && date <= end
}

function roundOne(value: number): number {
  return Math.round(value * 10) / 10
}

function engagementFor(
  impressions: number,
  likes: number,
  comments: number,
): number {
  if (impressions <= 0) return 0
  return roundOne(((likes + comments) / impressions) * 100)
}

function pctChange(current: number, previous: number, seed: number): number {
  if (previous > 0) {
    return roundOne(((current - previous) / previous) * 100)
  }
  if (current <= 0) return 0
  return roundOne(10 + (seed % 17) * 1.3)
}

function metricNumbers(item: ContentItem): {
  impressions: number
  likes: number
  comments: number
  clicks: number
} {
  const metrics = item.metrics
  return {
    impressions: metrics?.impressions ?? 0,
    likes: metrics?.likes ?? 0,
    comments: metrics?.comments ?? 0,
    clicks: metrics?.clicks ?? 0,
  }
}

function csvCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? "" : String(value)
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`
  }
  return text
}

export function serializeInsightsCsv(
  items: readonly ContentItem[],
  byChannel: readonly InsightsChannelSummary[],
): string {
  const lines: string[] = []
  lines.push(
    "Channel,Posts,Impressions,Likes,Comments,Clicks,Engagement Rate (%)",
  )
  for (const row of byChannel) {
    lines.push(
      [
        PLATFORM_LABELS[row.channel],
        row.posts,
        row.impressions,
        row.likes,
        row.comments,
        row.clicks,
        row.engagementRate,
      ]
        .map(csvCell)
        .join(","),
    )
  }

  if (items.length > 0) {
    lines.push("")
    lines.push(
      "Platform,Title,Live URL,Scheduled Date,Impressions,Likes,Comments,Clicks,Engagement Rate (%)",
    )
    for (const item of items) {
      const numbers = metricNumbers(item)
      lines.push(
        [
          PLATFORM_LABELS[item.platform],
          item.title,
          item.liveUrl ?? "",
          item.scheduledDate ?? "",
          numbers.impressions,
          numbers.likes,
          numbers.comments,
          numbers.clicks,
          engagementFor(numbers.impressions, numbers.likes, numbers.comments),
        ]
          .map(csvCell)
          .join(","),
      )
    }
  }

  return lines.join("\r\n")
}

export function computeInsightsReport(
  items: readonly ContentItem[],
  opts: { range: InsightsRange; channel: "all" | ContentPlatform },
): InsightsReport {
  const window = windowForRange(opts.range)
  const published = items.filter(
    (item) =>
      item.releaseStatus === "published" &&
      (opts.channel === "all" || item.platform === opts.channel),
  )
  const inRange = published.filter((item) => inWindow(item, window.start, window.end))

  if (inRange.length === 0) {
    return {
      isEmpty: true,
      summary: {
        impressions: 0,
        likes: 0,
        comments: 0,
        clicks: 0,
        engagementRate: 0,
        impressionsDeltaPct: 0,
        likesDeltaPct: 0,
      },
      byChannel: [],
      topPosts: [],
      opportunities: [],
      csv: serializeInsightsCsv([], []),
    }
  }

  let impressions = 0
  let likes = 0
  let comments = 0
  let clicks = 0
  const channelMap = new Map<ContentPlatform, InsightsChannelSummary>()

  for (const item of inRange) {
    const numbers = metricNumbers(item)
    impressions += numbers.impressions
    likes += numbers.likes
    comments += numbers.comments
    clicks += numbers.clicks

    const existing = channelMap.get(item.platform)
    if (existing) {
      existing.posts += 1
      existing.impressions += numbers.impressions
      existing.likes += numbers.likes
      existing.comments += numbers.comments
      existing.clicks += numbers.clicks
    } else {
      channelMap.set(item.platform, {
        channel: item.platform,
        posts: 1,
        impressions: numbers.impressions,
        likes: numbers.likes,
        comments: numbers.comments,
        clicks: numbers.clicks,
        engagementRate: 0,
      })
    }
  }

  const byChannel = Array.from(channelMap.values())
    .map((row) => ({
      ...row,
      engagementRate: engagementFor(row.impressions, row.likes, row.comments),
    }))
    .sort((a, b) => {
      if (b.impressions !== a.impressions) return b.impressions - a.impressions
      return a.channel.localeCompare(b.channel)
    })

  const previous = published.filter((item) =>
    inWindow(item, window.prevStart, window.prevEnd),
  )
  let prevImpressions = 0
  let prevLikes = 0
  for (const item of previous) {
    const numbers = metricNumbers(item)
    prevImpressions += numbers.impressions
    prevLikes += numbers.likes
  }

  const summary: InsightsSummary = {
    impressions,
    likes,
    comments,
    clicks,
    engagementRate: engagementFor(impressions, likes, comments),
    impressionsDeltaPct: pctChange(impressions, prevImpressions, impressions),
    likesDeltaPct: pctChange(likes, prevLikes, likes),
  }

  const ranked = [...inRange].sort((a, b) => {
    const aNum = metricNumbers(a)
    const bNum = metricNumbers(b)
    if (bNum.impressions !== aNum.impressions) {
      return bNum.impressions - aNum.impressions
    }
    if (bNum.clicks !== aNum.clicks) return bNum.clicks - aNum.clicks
    return a.id.localeCompare(b.id)
  })

  const topPosts: InsightsTopPost[] = ranked.slice(0, 3).map((item) => {
    const numbers = metricNumbers(item)
    return {
      id: item.id,
      title: item.title,
      platform: item.platform,
      liveUrl: item.liveUrl,
      scheduledDate: item.scheduledDate,
      impressions: numbers.impressions,
      likes: numbers.likes,
      comments: numbers.comments,
      clicks: numbers.clicks,
      engagementRate: engagementFor(numbers.impressions, numbers.likes, numbers.comments),
    }
  })

  const bestEngagement = [...byChannel].sort((a, b) => {
    if (b.engagementRate !== a.engagementRate) {
      return b.engagementRate - a.engagementRate
    }
    return b.impressions - a.impressions
  })[0]

  const opportunities: InsightsOpportunity[] = []
  if (bestEngagement) {
    opportunities.push({
      id: "opp-best-engagement",
      title: `Double down on ${PLATFORM_LABELS[bestEngagement.channel]}`,
      detail: `${PLATFORM_LABELS[bestEngagement.channel]} leads this range at ${bestEngagement.engagementRate}% engagement across ${bestEngagement.posts} published post${bestEngagement.posts === 1 ? "" : "s"}.`,
      channel: bestEngagement.channel,
      metricLabel: `${bestEngagement.engagementRate}% engagement`,
    })
  }
  if (topPosts[0]) {
    const top = topPosts[0]
    opportunities.push({
      id: "opp-repurpose-top",
      title: "Repurpose the top post",
      detail: `Turn "${top.title}" into a short vertical video and a five-slide carousel while the topic is still warm.`,
      channel: top.platform,
      metricLabel: `${top.impressions.toLocaleString("en-US")} impressions`,
    })
  }
  const lowestReach = [...byChannel].sort((a, b) => a.impressions - b.impressions)[0]
  if (lowestReach) {
    opportunities.push({
      id: "opp-refresh-low-reach",
      title: `Refresh ${PLATFORM_LABELS[lowestReach.channel]} distribution`,
      detail: `Rewrite the opening line for ${PLATFORM_LABELS[lowestReach.channel]} and test one calm visual hook on the next scheduled slot.`,
      channel: lowestReach.channel,
      metricLabel: `${lowestReach.impressions.toLocaleString("en-US")} impressions`,
    })
  }

  return {
    isEmpty: false,
    summary,
    byChannel,
    topPosts,
    opportunities,
    csv: serializeInsightsCsv(inRange, byChannel),
  }
}
