import type { Company } from "../../lib/entry-path"
import type { AgentId } from "../../lib/mock"
import { PLATFORM_META, type SchedulePlatform } from "./platform-badge"

export type { SchedulePlatform } from "./platform-badge"

export type ScheduleTargetType = "agent" | "workflow" | "system"
export type ScheduleEntryTypeFilter = "all" | "content" | "recurring"
export type MisfirePolicy = "skip" | "coalesce_once"
export type AgendaBucket = "today" | "tomorrow" | "week"
export type ScheduleStatusFilter = "all" | "active" | "paused"
export type ScheduleSortKey = "next_run" | "name_asc" | "recently_run"

export const SCHEDULE_PAGE_SIZE = 6

export type RecurringSchedule = {
  id: string
  name: string
  targetType: ScheduleTargetType
  targetAgentId?: AgentId
  targetName: string
  scope: string
  cronExpr: string
  cadenceLabel: string
  timezone: string
  misfirePolicy: MisfirePolicy
  enabled: boolean
  nextRunAt: string
  nextRunDisplay: string
  agendaBucket: AgendaBucket
  agendaTimeLabel: string
  lastRunId?: string
  lastRunStatus?: "completed" | "waiting_go" | "running"
  lastManualTriggerId?: string
}

export type ScheduledContentItem = {
  id: string
  title: string
  channel: string
  platform: SchedulePlatform
  accountHandle: string
  format: string
  campaignName: string
  headline: string
  bookQuote?: string
  bodyCopy: string
  hashtags?: string[]
  ctaLabel?: string
  ctaUrl?: string
  imageUrl?: string
  workflowName?: string
  targetOutcome?: string
  timezone?: string
  projectName: string
  projectHref?: string
  agentId: AgentId
  agentName: string
  agendaBucket: AgendaBucket
  agendaTimeLabel: string
  dayOffsetFromToday: number
  goStatus: "approved_scheduled" | "pending_go"
}

export type AgendaEntry =
  | {
      kind: "recurring"
      id: string
      title: string
      subtitle: string
      timeLabel: string
      timezone: string
      agentId?: AgentId
      badge: string
      lastRunId?: string
    }
  | {
      kind: "content"
      id: string
      title: string
      subtitle: string
      timeLabel: string
      channel: string
      platform: SchedulePlatform
      accountHandle: string
      format: string
      imageUrl?: string
      dayOffsetFromToday: number
      goStatus: "approved_scheduled" | "pending_go"
      agentId: AgentId
      badge: string
      projectHref?: string
    }

export type AgendaGroup = {
  bucket: AgendaBucket
  label: string
  items: AgendaEntry[]
}

export type CalendarEvent = {
  id: string
  sourceId: string
  kind: "recurring" | "content"
  dateKey: string
  timeLabel: string
  title: string
  targetName: string
  targetType: ScheduleTargetType | "content"
  scope: string
  cadenceLabel: string
  timezone?: string
  agentId?: AgentId
  agentName?: string
  scheduleId?: string
  statusLabel: string
  platform?: SchedulePlatform
  channel?: string
  accountHandle?: string
  format?: string
  campaignName?: string
  headline?: string
  bookQuote?: string
  bodyCopy?: string
  hashtags?: string[]
  ctaLabel?: string
  ctaUrl?: string
  imageUrl?: string
  workflowName?: string
  targetOutcome?: string
  goStatus?: "approved_scheduled" | "pending_go"
  projectHref?: string
}

export type CalendarCell = {
  dateKey: string
  dayNumber: number
  inCurrentMonth: boolean
  isToday: boolean
  events: CalendarEvent[]
}

export const CADENCE_PRESETS = [
  { id: "daily_08", label: "Daily at 08:00", cronExpr: "0 8 * * *" },
  { id: "weekdays_09", label: "Weekdays at 09:00", cronExpr: "0 9 * * 1-5" },
  { id: "weekly_mon_0730", label: "Weekly Mon at 07:30", cronExpr: "30 7 * * 1" },
  { id: "every_6h", label: "Every 6 hours", cronExpr: "0 */6 * * *" },
  { id: "custom", label: "Custom 5-field cron", cronExpr: "" },
] as const

export const TIMEZONE_OPTIONS = [
  "Asia/Ho_Chi_Minh",
  "Asia/Singapore",
  "UTC",
  "America/New_York",
  "Europe/London",
] as const

export function validateCronExpr(expr: string): boolean {
  const fields = expr.trim().split(/\s+/)
  if (fields.length !== 5) return false
  return fields.every((field) => /^[\d*,/-]+$/.test(field))
}

export function describeCron(expr: string): string {
  const trimmed = expr.trim()
  const preset = CADENCE_PRESETS.find((p) => p.cronExpr && p.cronExpr === trimmed)
  if (preset) return preset.label
  return `Custom cron (${trimmed})`
}

export function createInitialSchedules(org: Company): RecurringSchedule[] {
  const primaryProject = org.projects[0]?.name ?? `${org.name} Book Launch`
  return [
    {
      id: "SCH-101",
      name: "Daily Learning Digest",
      targetType: "system",
      targetAgentId: "scout",
      targetName: "Daily Learning Digest · System",
      scope: "Company",
      cronExpr: "0 8 * * *",
      cadenceLabel: "Daily at 08:00",
      timezone: "Asia/Ho_Chi_Minh",
      misfirePolicy: "coalesce_once",
      enabled: true,
      nextRunAt: "2026-12-18T01:00:00Z",
      nextRunDisplay: "Tomorrow · 08:00 ICT",
      agendaBucket: "tomorrow",
      agendaTimeLabel: "08:00 ICT",
      lastRunId: "run_05JSCOUT_DIGEST",
      lastRunStatus: "completed",
    },
    {
      id: "SCH-102",
      name: "Morning Competitor & Trend Brief",
      targetType: "agent",
      targetAgentId: "scout",
      targetName: "Scout v2",
      scope: "Company",
      cronExpr: "0 9 * * 1-5",
      cadenceLabel: "Weekdays at 09:00",
      timezone: "Asia/Ho_Chi_Minh",
      misfirePolicy: "skip",
      enabled: true,
      nextRunAt: "2026-12-18T02:00:00Z",
      nextRunDisplay: "Tomorrow · 09:00 ICT",
      agendaBucket: "tomorrow",
      agendaTimeLabel: "09:00 ICT",
      lastRunId: "run_11JSCOUT_BRIEF",
      lastRunStatus: "completed",
    },
    {
      id: "SCH-103",
      name: "Website & Email Lead Handoff Check",
      targetType: "agent",
      targetAgentId: "coco",
      targetName: "Coco v1 -> Cleo v1",
      scope: "Company",
      cronExpr: "0 */6 * * *",
      cadenceLabel: "Every 6 hours",
      timezone: "Asia/Ho_Chi_Minh",
      misfirePolicy: "skip",
      enabled: true,
      nextRunAt: "2026-12-17T11:00:00Z",
      nextRunDisplay: "Today · 18:00 ICT",
      agendaBucket: "today",
      agendaTimeLabel: "18:00 ICT",
      lastRunId: "run_06JCOCO_WEB",
      lastRunStatus: "completed",
    },
    {
      id: "SCH-104",
      name: "Weekly Launch Content Calendar Prep",
      targetType: "workflow",
      targetAgentId: "bea",
      targetName: "Launch Content Workflow · v1",
      scope: primaryProject,
      cronExpr: "30 7 * * 1",
      cadenceLabel: "Weekly Mon at 07:30",
      timezone: "Asia/Ho_Chi_Minh",
      misfirePolicy: "coalesce_once",
      enabled: true,
      nextRunAt: "2026-12-21T00:30:00Z",
      nextRunDisplay: "Mon Dec 21 · 07:30 ICT",
      agendaBucket: "week",
      agendaTimeLabel: "07:30 ICT",
      lastRunId: "run_02JINKY_WF",
      lastRunStatus: "waiting_go",
    },
    {
      id: "SCH-105",
      name: "Monthly Brand Voice Audit",
      targetType: "agent",
      targetAgentId: "ollie",
      targetName: "Ollie v1",
      scope: "Company",
      cronExpr: "0 10 1 * *",
      cadenceLabel: "Monthly 1st at 10:00",
      timezone: "Asia/Ho_Chi_Minh",
      misfirePolicy: "skip",
      enabled: false,
      nextRunAt: "2027-01-01T03:00:00Z",
      nextRunDisplay: "Paused",
      agendaBucket: "week",
      agendaTimeLabel: "10:00 ICT",
    },
    {
      id: "SCH-106",
      name: "Friday Weekly Launch Recap",
      targetType: "agent",
      targetAgentId: "chief",
      targetName: "Chief of Staff v1",
      scope: primaryProject,
      cronExpr: "0 17 * * 5",
      cadenceLabel: "Weekly Fri at 17:00",
      timezone: "Asia/Ho_Chi_Minh",
      misfirePolicy: "coalesce_once",
      enabled: true,
      nextRunAt: "2026-12-18T10:00:00Z",
      nextRunDisplay: "Fri Dec 18 · 17:00 ICT",
      agendaBucket: "tomorrow",
      agendaTimeLabel: "17:00 ICT",
      lastRunId: "run_10JCHIEF_PLAN",
      lastRunStatus: "completed",
    },
    {
      id: "SCH-107",
      name: "Midweek Brain Compaction & Re-index",
      targetType: "system",
      targetAgentId: "inky",
      targetName: "Brain Compaction · System",
      scope: "Company",
      cronExpr: "0 3 * * 3",
      cadenceLabel: "Weekly Wed at 03:00",
      timezone: "Asia/Ho_Chi_Minh",
      misfirePolicy: "skip",
      enabled: true,
      nextRunAt: "2026-12-23T20:00:00Z",
      nextRunDisplay: "Wed Dec 23 · 03:00 ICT",
      agendaBucket: "week",
      agendaTimeLabel: "03:00 ICT",
      lastRunId: "run_04JCOMPACT",
      lastRunStatus: "completed",
    },
    {
      id: "SCH-108",
      name: "Warm Buyer Follow-Up Queue Sweep",
      targetType: "workflow",
      targetAgentId: "closer",
      targetName: "Lead Follow-Up Workflow · v1",
      scope: "Company",
      cronExpr: "0 14 * * 2,4",
      cadenceLabel: "Tue & Thu at 14:00",
      timezone: "Asia/Ho_Chi_Minh",
      misfirePolicy: "coalesce_once",
      enabled: true,
      nextRunAt: "2026-12-17T07:00:00Z",
      nextRunDisplay: "Today · 14:00 ICT",
      agendaBucket: "today",
      agendaTimeLabel: "14:00 ICT",
      lastRunId: "run_07JCLEO_EMAIL",
      lastRunStatus: "waiting_go",
    },
  ]
}

export function createInitialScheduledContent(org: Company): ScheduledContentItem[] {
  const firstProject = org.projects[0]
  const projectName = firstProject?.name ?? `${org.name} Book Launch`
  const projectHref = firstProject ? `/${org.slug}/${firstProject.slug}` : undefined
  const baseUrl = "https://workoptional.ai/ten-commandments"

  return [
    {
      id: "CNT-301",
      title: "Facebook Launch Post — Commandment I: Automate Work, Amplify Life",
      channel: PLATFORM_META.facebook.label,
      platform: "facebook",
      accountHandle: PLATFORM_META.facebook.handle,
      format: "Single Image Post",
      campaignName: "Book 2 Pre-Order Launch",
      headline: "Commandment I: Automate Work, Amplify Life",
      bookQuote: "A new fire has been lit, and it does not wait for anyone to warm their hands.",
      bodyCopy:
        '"A new fire has been lit, and it does not wait for anyone to warm their hands." — Drop the myth that waiting is safe. Learn by doing, a little every day, and start swimming one stroke at a time.\n\nFrom The Ten Commandments for the AI Age by San Eng, Dr. Felix Arndt, and Alvin Foo (ebook launching Feb 23, 2027). Education, not investment advice.',
      hashtags: ["#WorkOptional", "#TenCommandmentsAI", "#AutomateWorkAmplifyLife"],
      ctaLabel: "Reserve early-reader access",
      ctaUrl: `${baseUrl}?utm_source=facebook&utm_campaign=book2_c1`,
      imageUrl: "/demo/workoptional/book2-moonlit-launch.jpg",
      workflowName: "Book 2 Weekly Social Campaign",
      targetOutcome: "Target: 140 early-reader signups",
      timezone: "Asia/Ho_Chi_Minh",
      projectName,
      projectHref,
      agentId: "inky",
      agentName: "Inky v2",
      agendaBucket: "today",
      agendaTimeLabel: "20:30 ICT",
      dayOffsetFromToday: 0,
      goStatus: "pending_go",
    },
    {
      id: "CNT-304",
      title: "Instagram Carousel — Commandment IV: Never Outsource Your Judgment",
      channel: PLATFORM_META.instagram.label,
      platform: "instagram",
      accountHandle: PLATFORM_META.instagram.handle,
      format: "Carousel · 1080x1350",
      campaignName: "Book 2 Pre-Order Launch",
      headline: "Commandment IV: Never Outsource Your Judgment",
      bookQuote: "Keep your hand on the tiller, even when the engine is doing all the work.",
      bodyCopy:
        '"Keep your hand on the tiller, even when the engine is doing all the work." Myth: The machine knows better than I do. Rule: Three decisions always carry your name.\n\nSwipe through the 5-card checklist before your team delegates any external commitment.',
      hashtags: ["#WorkOptional", "#CommandmentIV", "#HumanJudgment"],
      ctaLabel: "Save the 3-decision checklist",
      ctaUrl: `${baseUrl}?utm_source=instagram&utm_campaign=book2_c4`,
      imageUrl: "/demo/workoptional/wo-campaign-06-commandment-four.jpg",
      workflowName: "Book 2 Weekly Social Campaign",
      targetOutcome: "Target: 180 carousel saves",
      timezone: "Asia/Ho_Chi_Minh",
      projectName,
      projectHref,
      agentId: "inky",
      agentName: "Inky v2",
      agendaBucket: "today",
      agendaTimeLabel: "11:00 ICT",
      dayOffsetFromToday: 0,
      goStatus: "approved_scheduled",
    },
    {
      id: "CNT-305",
      title: "X Thread — East & West AI: Half the Revolution Is Invisible",
      channel: PLATFORM_META.x.label,
      platform: "x",
      accountHandle: PLATFORM_META.x.handle,
      format: "5-Post Thread",
      campaignName: "Daily AI Trend Briefings",
      headline: "East & West AI: Half the Revolution Is Invisible",
      bookQuote:
        "Outside China, half the AI revolution is invisible. Inside China, much of the Western half arrives late and partial.",
      bodyCopy:
        '"Outside China, half the AI revolution is invisible. Inside China, much of the Western half arrives late and partial." Why Commandment II (Diversify Your Intelligence) matters in 2027.\n\n1/ Relying on one lab or one hemisphere creates a structural blind spot for every operator.',
      hashtags: ["#AI2027", "#WorkOptional", "#CommandmentII"],
      ctaLabel: "Read the full thread notes",
      ctaUrl: `${baseUrl}?utm_source=x&utm_campaign=book2_c2`,
      imageUrl: "/demo/workoptional/san-bloomberg.jpg",
      workflowName: "Daily Trend 20-Post Creator Pack",
      targetOutcome: "Target: 95 thread bookmarks",
      timezone: "Asia/Ho_Chi_Minh",
      projectName,
      projectHref,
      agentId: "scout",
      agentName: "Scout v2",
      agendaBucket: "today",
      agendaTimeLabel: "17:30 ICT",
      dayOffsetFromToday: 0,
      goStatus: "pending_go",
    },
    {
      id: "CNT-302",
      title: "LinkedIn Founder Note — Commandment III: Trust Holds the Moat",
      channel: PLATFORM_META.linkedin.label,
      platform: "linkedin",
      accountHandle: PLATFORM_META.linkedin.handle,
      format: "Founder Post",
      campaignName: "Book 2 Pre-Order Launch",
      headline: "Commandment III: Trust Holds the Moat",
      bookQuote:
        "Better software is not the moat. Trust holds the moat—built one kept promise at a time.",
      bodyCopy:
        '"Better software is not the moat. Trust holds the moat—built one kept promise at a time." As AI makes code cheaper, kept promises become your most durable advantage.\n\nRead how leaders protect customer trust in Chapter 3 of The Ten Commandments for the AI Age.',
      hashtags: ["#WorkOptional", "#TrustMoat", "#AILeadership"],
      ctaLabel: "Join the early-reader list",
      ctaUrl: `${baseUrl}?utm_source=linkedin&utm_campaign=book2_c3`,
      imageUrl: "/demo/workoptional/book2-cover.jpg",
      workflowName: "Book 2 Weekly Social Campaign",
      targetOutcome: "Target: 120 opt-in chapter signups",
      timezone: "Asia/Ho_Chi_Minh",
      projectName,
      projectHref,
      agentId: "inky",
      agentName: "Inky v2",
      agendaBucket: "tomorrow",
      agendaTimeLabel: "09:30 ICT",
      dayOffsetFromToday: 1,
      goStatus: "approved_scheduled",
    },
    {
      id: "CNT-306",
      title: "YouTube Short — Commandment VI: Don't Fly Solo",
      channel: PLATFORM_META.youtube.label,
      platform: "youtube",
      accountHandle: PLATFORM_META.youtube.handle,
      format: "9:16 Short · 55s",
      campaignName: "Book 2 Pre-Order Launch",
      headline: "Commandment VI: Don't Fly Solo",
      bookQuote:
        "Myth: One good assistant is enough. Rule: Build a team of agents, each with one job, led by a chief of staff you trust.",
      bodyCopy:
        '"Myth: One good assistant is enough. Rule: Build a team of agents, each with one job, led by a chief of staff you trust."\n\nSee how a focused crew outperforms one overloaded generalist prompt in under 60 seconds.',
      hashtags: ["#WorkOptional", "#AIAgents", "#Shorts"],
      ctaLabel: "Watch the crew walkthrough",
      ctaUrl: `${baseUrl}?utm_source=youtube&utm_campaign=book2_c6`,
      imageUrl: "/demo/workoptional/wo-campaign-02-your-ai-chief-of-staff.jpg",
      workflowName: "High-Retention Video Production",
      targetOutcome: "Target: 65% 30-second retention",
      timezone: "Asia/Ho_Chi_Minh",
      projectName,
      projectHref,
      agentId: "inky",
      agentName: "Inky v2",
      agendaBucket: "tomorrow",
      agendaTimeLabel: "19:00 ICT",
      dayOffsetFromToday: 1,
      goStatus: "pending_go",
    },
    {
      id: "CNT-307",
      title: "Instagram Visual — Commandment VII: Build Your Forever Brain",
      channel: PLATFORM_META.instagram.label,
      platform: "instagram",
      accountHandle: PLATFORM_META.instagram.handle,
      format: "Carousel · 1080x1350",
      campaignName: "Book 2 Pre-Order Launch",
      headline: "Commandment VII: Build Your Forever Brain",
      bookQuote:
        "Myth: The AI remembers for me. Rule: Keep your own memory—persistent, organised, and portable.",
      bodyCopy:
        '"Myth: The AI remembers for me. Rule: Keep your own memory—persistent, organised, and portable." Start a one-line daily log of what you handed over and what you changed.',
      hashtags: ["#WorkOptional", "#ForeverBrain", "#SecondBrain"],
      ctaLabel: "Download the daily log template",
      ctaUrl: `${baseUrl}?utm_source=instagram&utm_campaign=book2_c7`,
      imageUrl: "/demo/workoptional/wo-campaign-03-meet-your-2ndbrain.jpg",
      workflowName: "Book 2 Weekly Social Campaign",
      targetOutcome: "Target: 150 template requests",
      timezone: "Asia/Ho_Chi_Minh",
      projectName,
      projectHref,
      agentId: "inky",
      agentName: "Inky v2",
      agendaBucket: "week",
      agendaTimeLabel: "10:00 ICT",
      dayOffsetFromToday: 2,
      goStatus: "approved_scheduled",
    },
    {
      id: "CNT-308",
      title: "Facebook Debate — Commandment V: No Keys, No Kingdom",
      channel: PLATFORM_META.facebook.label,
      platform: "facebook",
      accountHandle: PLATFORM_META.facebook.handle,
      format: "Single Image Post",
      campaignName: "Book 2 Pre-Order Launch",
      headline: "Commandment V: No Keys, No Kingdom",
      bookQuote: "Your data is your keys. Keep them.",
      bodyCopy:
        '"Your data is your keys. Keep them." Write your never-leaves-the-building list: three to five kinds of data no outside AI should ever see.\n\nWhat sits at #1 on your team boundary list?',
      hashtags: ["#WorkOptional", "#DataOwnership", "#CommandmentV"],
      ctaLabel: "Share your boundary rule",
      ctaUrl: `${baseUrl}?utm_source=facebook&utm_campaign=book2_c5`,
      imageUrl: "/demo/workoptional/wo-campaign-04-humans-make-the-final-call.jpg",
      workflowName: "Book 2 Weekly Social Campaign",
      targetOutcome: "Target: 60 community discussion replies",
      timezone: "Asia/Ho_Chi_Minh",
      projectName,
      projectHref,
      agentId: "bea",
      agentName: "Bea v1",
      agendaBucket: "week",
      agendaTimeLabel: "16:00 ICT",
      dayOffsetFromToday: 2,
      goStatus: "pending_go",
    },
    {
      id: "CNT-303",
      title: "Newsletter Dispatch — Chapter 1 Free Preview: A New Fire",
      channel: PLATFORM_META.email.label,
      platform: "email",
      accountHandle: PLATFORM_META.email.handle,
      format: "Newsletter Edition",
      campaignName: "Book 2 Pre-Order Launch",
      headline: "Chapter 1 Free Preview: A New Fire",
      bookQuote: "This is not the next app. It is the next age.",
      bodyCopy:
        '"This is not the next app. It is the next age." Read the Preface and Chapter 1 of The Ten Commandments for the AI Age ahead of the February 23, 2027 ebook release.\n\nPrepared for opt-in WorkOptional Weekly readers. Educational content only — no buy, sell, or timing calls.',
      hashtags: ["#WorkOptionalWeekly", "#Book2Preview"],
      ctaLabel: "Read Chapter 1 Preview",
      ctaUrl: `${baseUrl}/chapter-1?utm_source=newsletter`,
      imageUrl: "/demo/workoptional/book2-reading-desk.jpg",
      workflowName: "Mail Watcher & Newsletter Dispatch",
      targetOutcome: "Target: 42% open rate · 220 chapter downloads",
      timezone: "Asia/Ho_Chi_Minh",
      projectName,
      projectHref,
      agentId: "zip",
      agentName: "Zip v1",
      agendaBucket: "week",
      agendaTimeLabel: "19:00 ICT",
      dayOffsetFromToday: 3,
      goStatus: "approved_scheduled",
    },
    {
      id: "CNT-309",
      title: "LinkedIn Essay — Commandment VIII: Leap, Don't Climb",
      channel: PLATFORM_META.linkedin.label,
      platform: "linkedin",
      accountHandle: PLATFORM_META.linkedin.handle,
      format: "Founder Essay",
      campaignName: "Asia Keynote & Bulk Orders",
      headline: "Commandment VIII: Leap, Don't Climb",
      bookQuote:
        "Myth: Latecomers have to climb the same ladder. Rule: Skip the old rungs, but land on foundations you control.",
      bodyCopy:
        '"Myth: Latecomers have to climb the same ladder. Rule: Skip the old rungs, but land on foundations you control."\n\nNotes from San Eng ahead of the Asia Economic Forum keynote and team bulk-order workshops.',
      hashtags: ["#WorkOptional", "#LeapDontClimb", "#AsiaEconomicForum"],
      ctaLabel: "Request team bulk-order brief",
      ctaUrl: `${baseUrl}/bulk-orders?utm_source=linkedin`,
      imageUrl: "/demo/workoptional/san-keynote-aef.jpg",
      workflowName: "Asia Keynote Executive Series",
      targetOutcome: "Target: 35 corporate workshop inquiries",
      timezone: "Asia/Ho_Chi_Minh",
      projectName,
      projectHref,
      agentId: "chief",
      agentName: "Chief of Staff v1",
      agendaBucket: "week",
      agendaTimeLabel: "09:00 ICT",
      dayOffsetFromToday: 4,
      goStatus: "approved_scheduled",
    },
    {
      id: "CNT-310",
      title: "YouTube Short — A Day with Your AI Crew (Commandment IX: 100x You)",
      channel: PLATFORM_META.youtube.label,
      platform: "youtube",
      accountHandle: PLATFORM_META.youtube.handle,
      format: "9:16 Reel / Short",
      campaignName: "Book 2 Pre-Order Launch",
      headline: "A Day with Your AI Crew (Commandment IX: 100x You)",
      bookQuote: "One small task. One week.",
      bodyCopy:
        '"One small task. One week." See how an AI teammate drafts at 3 AM while you review every name and commitment before sharing.\n\nCommandment IX shows how calm delegation compounds over one focused week.',
      hashtags: ["#WorkOptional", "#100xYou", "#AICrew"],
      ctaLabel: "Try the 7-day crew sprint",
      ctaUrl: `${baseUrl}?utm_source=youtube&utm_campaign=book2_c9`,
      imageUrl: "/demo/workoptional/wo-campaign-08-a-day-with-ikicrew.jpg",
      workflowName: "High-Retention Video Production",
      targetOutcome: "Target: 110 sprint guide clicks",
      timezone: "Asia/Ho_Chi_Minh",
      projectName,
      projectHref,
      agentId: "inky",
      agentName: "Inky v2",
      agendaBucket: "week",
      agendaTimeLabel: "18:30 ICT",
      dayOffsetFromToday: 5,
      goStatus: "pending_go",
    },
    {
      id: "CNT-311",
      title: "Website Feature — Meet the Authors: East Meets West",
      channel: PLATFORM_META.website.label,
      platform: "website",
      accountHandle: PLATFORM_META.website.handle,
      format: "Editorial Article",
      campaignName: "Website & Fanpage Sprint",
      headline: "Meet the Authors: East Meets West",
      bookQuote: "You don't need a prophet. You need a guide who has walked both shores.",
      bodyCopy:
        '"You don\'t need a prophet. You need a guide who has walked both shores." San Eng, Dr. Felix Arndt, and Alvin Foo on writing Ten Myths to Drop, Ten Rules to Keep.\n\nAn inside look at how three decades of operators across Asia, Europe, and North America shaped Book 2.',
      hashtags: ["#WorkOptional", "#EastMeetsWest", "#Book2"],
      ctaLabel: "Read the author roundtable",
      ctaUrl: `${baseUrl}/authors`,
      imageUrl: "/demo/workoptional/authors-meet.jpg",
      workflowName: "Website Editorial & Launch Hub",
      targetOutcome: "Target: 320 article reads · 4m avg time",
      timezone: "Asia/Ho_Chi_Minh",
      projectName,
      projectHref,
      agentId: "ollie",
      agentName: "Ollie v1",
      agendaBucket: "week",
      agendaTimeLabel: "10:30 ICT",
      dayOffsetFromToday: 6,
      goStatus: "approved_scheduled",
    },
    {
      id: "CNT-312",
      title: "X Quote Card — Commandment X: Reap Your Abundance",
      channel: PLATFORM_META.x.label,
      platform: "x",
      accountHandle: PLATFORM_META.x.handle,
      format: "Quote Card + Thread",
      campaignName: "Book 2 Pre-Order Launch",
      headline: "Commandment X: Reap Your Abundance",
      bookQuote: "Abundance is a harvest. It has to be earned and governed. Count what you keep.",
      bodyCopy:
        '"Abundance is a harvest. It has to be earned and governed. Count what you keep." Ten commandments. One story. The hero is you.\n\nEducation, not investment advice — built for disciplined builders preparing for the AI Age.',
      hashtags: ["#WorkOptional", "#CommandmentX", "#TenCommandmentsAI"],
      ctaLabel: "Bookmark all 10 rules",
      ctaUrl: `${baseUrl}?utm_source=x&utm_campaign=book2_c10`,
      imageUrl: "/demo/workoptional/wo-campaign-11-automate-work-amplify-life.jpg",
      workflowName: "Daily Trend 20-Post Creator Pack",
      targetOutcome: "Target: 130 thread shares",
      timezone: "Asia/Ho_Chi_Minh",
      projectName,
      projectHref,
      agentId: "inky",
      agentName: "Inky v2",
      agendaBucket: "week",
      agendaTimeLabel: "12:00 ICT",
      dayOffsetFromToday: 8,
      goStatus: "approved_scheduled",
    },
    {
      id: "CNT-313",
      title: "LinkedIn Recap — Why 41% of Open AI Downloads Came from China",
      channel: PLATFORM_META.linkedin.label,
      platform: "linkedin",
      accountHandle: PLATFORM_META.linkedin.handle,
      format: "Published Case Study",
      campaignName: "Daily AI Trend Briefings",
      headline: "Why 41% of Open AI Downloads Came from China",
      bookQuote: "The West reads the East a week late, in translation.",
      bodyCopy:
        '"The West reads the East a week late, in translation." How diversifying across models keeps teams resilient when pricing, latency, or policy shifts overnight.',
      hashtags: ["#WorkOptional", "#OpenWeights", "#CommandmentII"],
      ctaLabel: "Read the benchmark brief",
      ctaUrl: `${baseUrl}/briefs/east-west-ai`,
      imageUrl: "/demo/workoptional/wo-campaign-01-inside-woagentos.jpg",
      workflowName: "Daily Trend 20-Post Creator Pack",
      targetOutcome: "Published · 4,820 impressions · 94 saves",
      timezone: "Asia/Ho_Chi_Minh",
      projectName,
      projectHref,
      agentId: "scout",
      agentName: "Scout v2",
      agendaBucket: "week",
      agendaTimeLabel: "14:00 ICT",
      dayOffsetFromToday: -1,
      goStatus: "approved_scheduled",
    },
    {
      id: "CNT-314",
      title: "Instagram Teaser — Ten Myths to Drop, Ten Rules to Keep",
      channel: PLATFORM_META.instagram.label,
      platform: "instagram",
      accountHandle: PLATFORM_META.instagram.handle,
      format: "Published Photo Post",
      campaignName: "Book 2 Pre-Order Launch",
      headline: "Ten Myths to Drop, Ten Rules to Keep",
      bookQuote: "The machines learned to think. Now you need new commandments.",
      bodyCopy:
        '"The machines learned to think. Now you need new commandments." Early-reader signups are open for the February 23, 2027 ebook launch of The Ten Commandments for the AI Age.',
      hashtags: ["#WorkOptional", "#TenMythsTenRules", "#BookLaunch2027"],
      ctaLabel: "Reserve early-reader copy",
      ctaUrl: `${baseUrl}?utm_source=instagram&utm_campaign=teaser`,
      imageUrl: "/demo/workoptional/wo-campaign-05-the-reading-ritual.jpg",
      workflowName: "Book 2 Weekly Social Campaign",
      targetOutcome: "Published · 164 early-reader clicks",
      timezone: "Asia/Ho_Chi_Minh",
      projectName,
      projectHref,
      agentId: "inky",
      agentName: "Inky v2",
      agendaBucket: "week",
      agendaTimeLabel: "18:00 ICT",
      dayOffsetFromToday: -2,
      goStatus: "approved_scheduled",
    },
  ]
}

export function filterAndSortSchedules(
  schedules: readonly RecurringSchedule[],
  opts: {
    targetType: "all" | ScheduleTargetType
    status: ScheduleStatusFilter
    query: string
    sortBy: ScheduleSortKey
  },
): RecurringSchedule[] {
  const q = opts.query.trim().toLowerCase()
  const filtered = schedules.filter((item) => {
    if (opts.targetType !== "all" && item.targetType !== opts.targetType) return false
    if (opts.status === "active" && !item.enabled) return false
    if (opts.status === "paused" && item.enabled) return false
    if (q) {
      const hay = `${item.id} ${item.name} ${item.targetName} ${item.scope} ${item.cronExpr}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })

  const sorted = [...filtered]
  sorted.sort((a, b) => {
    if (opts.sortBy === "name_asc") {
      return a.name.localeCompare(b.name)
    }
    if (opts.sortBy === "recently_run") {
      const aHas = a.lastRunId ? 0 : 1
      const bHas = b.lastRunId ? 0 : 1
      if (aHas !== bHas) return aHas - bHas
      return (b.lastRunId ?? "").localeCompare(a.lastRunId ?? "")
    }
    // "next_run": enabled soonest first, paused last
    if (a.enabled !== b.enabled) return a.enabled ? -1 : 1
    return Date.parse(a.nextRunAt) - Date.parse(b.nextRunAt)
  })
  return sorted
}

export function filterScheduledContent(
  items: readonly ScheduledContentItem[],
  opts: {
    platform?: "all" | SchedulePlatform
    query?: string
  },
): ScheduledContentItem[] {
  const q = (opts.query ?? "").trim().toLowerCase()
  return items.filter((item) => {
    if (opts.platform && opts.platform !== "all" && item.platform !== opts.platform) return false
    if (q) {
      const hay = [
        item.id,
        item.title,
        item.channel,
        item.accountHandle,
        item.campaignName,
        item.headline,
        item.bookQuote ?? "",
        item.bodyCopy,
        item.agentName,
        item.projectName,
      ]
        .join(" ")
        .toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
}

export function buildUpcomingAgenda(
  schedules: readonly RecurringSchedule[],
  contentItems: readonly ScheduledContentItem[],
): AgendaGroup[] {
  const bucketLabels: Record<AgendaBucket, string> = {
    today: "Today",
    tomorrow: "Tomorrow",
    week: "Later this week",
  }

  const buckets: Record<AgendaBucket, AgendaEntry[]> = {
    today: [],
    tomorrow: [],
    week: [],
  }

  // Put scheduled publishing posts first in each bucket so omnichannel posts stand out
  for (const post of contentItems) {
    if (post.dayOffsetFromToday < 0) continue
    buckets[post.agendaBucket].push({
      kind: "content",
      id: post.id,
      title: post.title,
      subtitle: `${post.accountHandle} · ${post.format} · ${post.agentName}`,
      timeLabel: post.agendaTimeLabel,
      channel: post.channel,
      platform: post.platform,
      accountHandle: post.accountHandle,
      format: post.format,
      imageUrl: post.imageUrl,
      dayOffsetFromToday: post.dayOffsetFromToday,
      goStatus: post.goStatus,
      agentId: post.agentId,
      badge: post.goStatus === "pending_go" ? "Waiting GO" : "GO approved",
      projectHref: post.projectHref,
    })
  }

  for (const job of schedules) {
    if (!job.enabled) continue
    buckets[job.agendaBucket].push({
      kind: "recurring",
      id: job.id,
      title: job.name,
      subtitle: `${job.targetName} · ${job.scope}`,
      timeLabel: job.agendaTimeLabel,
      timezone: job.timezone,
      agentId: job.targetAgentId,
      badge: job.targetType === "workflow" ? "Workflow" : job.targetType === "system" ? "System" : "Recurring job",
      lastRunId: job.lastRunId,
    })
  }

  return (["today", "tomorrow", "week"] as const)
    .filter((b) => buckets[b].length > 0)
    .map((bucket) => ({
      bucket,
      label: bucketLabels[bucket],
      items: buckets[bucket],
    }))
}

export function agendaEntryToCalendarEvent(
  entry: AgendaEntry,
  schedules: readonly RecurringSchedule[],
  contentItems: readonly ScheduledContentItem[],
  todayUtc: Date,
): CalendarEvent | null {
  if (entry.kind === "content") {
    const post = contentItems.find((c) => c.id === entry.id)
    if (!post) return null
    const d = new Date(todayUtc.getTime() + post.dayOffsetFromToday * 86_400_000)
    const dateKey = formatDateKey(d)
    return {
      id: `${post.id}:${dateKey}`,
      sourceId: post.id,
      kind: "content",
      dateKey,
      timeLabel: post.agendaTimeLabel.replace(/\s*ICT$/, ""),
      title: post.title,
      targetName: `${post.channel} · ${post.agentName}`,
      targetType: "content",
      scope: post.projectName,
      cadenceLabel: "One-time scheduled publish",
      timezone: post.timezone ?? "Asia/Ho_Chi_Minh",
      agentId: post.agentId,
      agentName: post.agentName,
      statusLabel: post.goStatus === "pending_go" ? "Waiting GO" : "GO approved",
      platform: post.platform,
      channel: post.channel,
      accountHandle: post.accountHandle,
      format: post.format,
      campaignName: post.campaignName,
      headline: post.headline,
      bookQuote: post.bookQuote,
      bodyCopy: post.bodyCopy,
      hashtags: post.hashtags,
      ctaLabel: post.ctaLabel,
      ctaUrl: post.ctaUrl,
      imageUrl: post.imageUrl,
      workflowName: post.workflowName,
      targetOutcome: post.targetOutcome,
      goStatus: post.goStatus,
      projectHref: post.projectHref,
    }
  }
  const job = schedules.find((s) => s.id === entry.id)
  if (!job) return null
  const dateKey = formatDateKey(todayUtc)
  return {
    id: `${job.id}:${dateKey}`,
    sourceId: job.id,
    kind: "recurring",
    dateKey,
    timeLabel: job.agendaTimeLabel.replace(/\s*ICT$/, ""),
    title: job.name,
    targetName: job.targetName,
    targetType: job.targetType,
    scope: job.scope,
    cadenceLabel: `${job.cadenceLabel} (${job.cronExpr})`,
    timezone: job.timezone,
    agentId: job.targetAgentId,
    scheduleId: job.id,
    statusLabel: job.enabled ? "Active" : "Paused",
  }
}

/* ── Month Calendar Helpers ── */

export function formatDateKey(date: Date): string {
  const y = date.getUTCFullYear()
  const m = String(date.getUTCMonth() + 1).padStart(2, "0")
  const d = String(date.getUTCDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

function matchCronField(field: string, value: number, allowSevenAsZero = false): boolean {
  if (field === "*") return true
  const parts = field.split(",")
  for (const part of parts) {
    if (part.startsWith("*/")) {
      const step = Number(part.slice(2))
      if (Number.isInteger(step) && step > 0 && value % step === 0) return true
      continue
    }
    if (part.includes("-")) {
      const [startStr, endStr] = part.split("-")
      const start = Number(startStr)
      const end = Number(endStr)
      if (Number.isInteger(start) && Number.isInteger(end) && value >= start && value <= end) {
        return true
      }
      continue
    }
    const exact = Number(part)
    if (Number.isInteger(exact)) {
      if (exact === value) return true
      if (allowSevenAsZero && exact === 7 && value === 0) return true
    }
  }
  return false
}

export function matchesCronDay(cronExpr: string, utcDate: Date): boolean {
  const fields = cronExpr.trim().split(/\s+/)
  if (fields.length !== 5) return false
  const [, , domField, monthField, dowField] = fields
  const dom = utcDate.getUTCDate()
  const month = utcDate.getUTCMonth() + 1
  const dow = utcDate.getUTCDay() // 0 = Sun ... 6 = Sat

  if (!matchCronField(monthField, month)) return false
  const domAny = domField === "*"
  const dowAny = dowField === "*"
  if (domAny && dowAny) return true
  if (domAny) return matchCronField(dowField, dow, true)
  if (dowAny) return matchCronField(domField, dom)
  return matchCronField(domField, dom) || matchCronField(dowField, dow, true)
}

function cronTimeLabel(cronExpr: string, fallback: string): string {
  const fields = cronExpr.trim().split(/\s+/)
  if (fields.length !== 5) return fallback
  const [min, hour] = fields
  if (/^\d+$/.test(min) && /^\d+$/.test(hour)) {
    return `${hour.padStart(2, "0")}:${min.padStart(2, "0")}`
  }
  return fallback.replace(/\s*ICT$/, "")
}

export function buildMonthCalendarGrid(
  year: number,
  monthIndex: number,
  schedules: readonly RecurringSchedule[],
  contentItems: readonly ScheduledContentItem[],
  todayDate: Date = new Date(),
): CalendarCell[] {
  const todayUtc = new Date(Date.UTC(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate()))
  const todayKey = formatDateKey(todayUtc)

  const contentByDate = new Map<string, ScheduledContentItem[]>()
  for (const item of contentItems) {
    const d = new Date(todayUtc.getTime() + item.dayOffsetFromToday * 86_400_000)
    const key = formatDateKey(d)
    const list = contentByDate.get(key) ?? []
    list.push(item)
    contentByDate.set(key, list)
  }

  const firstOfMonth = new Date(Date.UTC(year, monthIndex, 1))
  const lastOfMonth = new Date(Date.UTC(year, monthIndex + 1, 0))
  // Mon=0 .. Sun=6
  const startOffset = (firstOfMonth.getUTCDay() + 6) % 7
  const totalDaysInMonth = lastOfMonth.getUTCDate()
  const totalCells = Math.ceil((startOffset + totalDaysInMonth) / 7) * 7

  const enabledSchedules = schedules.filter((s) => s.enabled)
  const cells: CalendarCell[] = []

  for (let i = 0; i < totalCells; i += 1) {
    const cellDate = new Date(Date.UTC(year, monthIndex, 1 - startOffset + i))
    const dateKey = formatDateKey(cellDate)
    const inCurrentMonth = cellDate.getUTCMonth() === monthIndex
    const events: CalendarEvent[] = []

    const dayContent = contentByDate.get(dateKey) ?? []
    for (const post of dayContent) {
      events.push({
        id: `${post.id}:${dateKey}`,
        sourceId: post.id,
        kind: "content",
        dateKey,
        timeLabel: post.agendaTimeLabel.replace(/\s*ICT$/, ""),
        title: post.title,
        targetName: `${post.channel} · ${post.agentName}`,
        targetType: "content",
        scope: post.projectName,
        cadenceLabel: "One-time scheduled publish",
        timezone: post.timezone ?? "Asia/Ho_Chi_Minh",
        agentId: post.agentId,
        agentName: post.agentName,
        statusLabel: post.goStatus === "pending_go" ? "Waiting GO" : "GO approved",
        platform: post.platform,
        channel: post.channel,
        accountHandle: post.accountHandle,
        format: post.format,
        campaignName: post.campaignName,
        headline: post.headline,
        bookQuote: post.bookQuote,
        bodyCopy: post.bodyCopy,
        hashtags: post.hashtags,
        ctaLabel: post.ctaLabel,
        ctaUrl: post.ctaUrl,
        imageUrl: post.imageUrl,
        workflowName: post.workflowName,
        targetOutcome: post.targetOutcome,
        goStatus: post.goStatus,
        projectHref: post.projectHref,
      })
    }

    for (const job of enabledSchedules) {
      if (!matchesCronDay(job.cronExpr, cellDate)) continue
      events.push({
        id: `${job.id}:${dateKey}`,
        sourceId: job.id,
        kind: "recurring",
        dateKey,
        timeLabel: cronTimeLabel(job.cronExpr, job.agendaTimeLabel),
        title: job.name,
        targetName: job.targetName,
        targetType: job.targetType,
        scope: job.scope,
        cadenceLabel: `${job.cadenceLabel} (${job.cronExpr})`,
        timezone: job.timezone,
        agentId: job.targetAgentId,
        scheduleId: job.id,
        statusLabel: "Active",
      })
    }

    // Prioritize scheduled publishing posts above background recurring system jobs inside day cells
    events.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "content" ? -1 : 1
      return a.timeLabel.localeCompare(b.timeLabel)
    })

    cells.push({
      dateKey,
      dayNumber: cellDate.getUTCDate(),
      inCurrentMonth,
      isToday: dateKey === todayKey,
      events,
    })
  }

  return cells
}

/* ── SSR-safe localStorage store (useSyncExternalStore) ── */

const STORAGE_PREFIX = "rr-company-schedule:v2:"
const CONTENT_STORAGE_PREFIX = "rr-company-scheduled-content:v3:"
const cacheByOrg = new Map<string, RecurringSchedule[]>()
const serverSeedByOrg = new Map<string, RecurringSchedule[]>()
const listenersByOrg = new Map<string, Set<() => void>>()

const contentCacheByOrg = new Map<string, ScheduledContentItem[]>()
const contentServerSeedByOrg = new Map<string, ScheduledContentItem[]>()
const contentListenersByOrg = new Map<string, Set<() => void>>()

function storageKey(orgSlug: string): string {
  return `${STORAGE_PREFIX}${orgSlug}`
}

function contentStorageKey(orgSlug: string): string {
  return `${CONTENT_STORAGE_PREFIX}${orgSlug}`
}

function readFromStorage(orgSlug: string): RecurringSchedule[] | null {
  if (typeof window === "undefined") return null
  try {
    const raw = window.localStorage.getItem(storageKey(orgSlug))
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return null
    return parsed as RecurringSchedule[]
  } catch {
    return null
  }
}

function writeToStorage(orgSlug: string, next: RecurringSchedule[]): void {
  cacheByOrg.set(orgSlug, next)
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(storageKey(orgSlug), JSON.stringify(next))
    } catch {
      /* ignore quota / privacy errors */
    }
  }
  const subs = listenersByOrg.get(orgSlug)
  if (subs) {
    for (const cb of subs) cb()
  }
}

function readContentApprovalOverrides(orgSlug: string): Record<string, "approved_scheduled" | "pending_go"> | null {
  if (typeof window === "undefined") return null
  try {
    const raw = window.localStorage.getItem(contentStorageKey(orgSlug))
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== "object") return null
    return parsed as Record<string, "approved_scheduled" | "pending_go">
  } catch {
    return null
  }
}

function writeContentApprovalOverrides(
  orgSlug: string,
  nextItems: ScheduledContentItem[],
): void {
  contentCacheByOrg.set(orgSlug, nextItems)
  if (typeof window !== "undefined") {
    try {
      const overrides: Record<string, "approved_scheduled" | "pending_go"> = {}
      for (const item of nextItems) {
        overrides[item.id] = item.goStatus
      }
      window.localStorage.setItem(contentStorageKey(orgSlug), JSON.stringify(overrides))
    } catch {
      /* ignore quota / privacy errors */
    }
  }
  const subs = contentListenersByOrg.get(orgSlug)
  if (subs) {
    for (const cb of subs) cb()
  }
}

export function getServerScheduledContent(org: Company): ScheduledContentItem[] {
  const existing = contentServerSeedByOrg.get(org.slug)
  if (existing) return existing
  const seeded = createInitialScheduledContent(org)
  contentServerSeedByOrg.set(org.slug, seeded)
  return seeded
}

export function loadCompanyScheduledContent(org: Company): ScheduledContentItem[] {
  const cached = contentCacheByOrg.get(org.slug)
  if (cached) return cached
  const seeded = createInitialScheduledContent(org)
  const overrides = readContentApprovalOverrides(org.slug)
  const resolved = overrides
    ? seeded.map((item) => (overrides[item.id] ? { ...item, goStatus: overrides[item.id] } : item))
    : seeded
  contentCacheByOrg.set(org.slug, resolved)
  return resolved
}

export function subscribeCompanyScheduledContent(orgSlug: string, listener: () => void): () => void {
  let subs = contentListenersByOrg.get(orgSlug)
  if (!subs) {
    subs = new Set()
    contentListenersByOrg.set(orgSlug, subs)
  }
  subs.add(listener)
  return () => {
    subs?.delete(listener)
  }
}

export function approveScheduledContent(org: Company, contentId: string): ScheduledContentItem[] {
  const current = loadCompanyScheduledContent(org)
  const next = current.map((item) =>
    item.id === contentId ? { ...item, goStatus: "approved_scheduled" as const } : item,
  )
  writeContentApprovalOverrides(org.slug, next)
  return next
}

export function getServerSchedules(org: Company): RecurringSchedule[] {
  const existing = serverSeedByOrg.get(org.slug)
  if (existing) return existing
  const seeded = createInitialSchedules(org)
  serverSeedByOrg.set(org.slug, seeded)
  return seeded
}

export function loadCompanySchedules(org: Company): RecurringSchedule[] {
  const cached = cacheByOrg.get(org.slug)
  if (cached) return cached
  const stored = readFromStorage(org.slug)
  const resolved = stored ?? createInitialSchedules(org)
  cacheByOrg.set(org.slug, resolved)
  return resolved
}

export function subscribeCompanySchedules(orgSlug: string, listener: () => void): () => void {
  let subs = listenersByOrg.get(orgSlug)
  if (!subs) {
    subs = new Set()
    listenersByOrg.set(orgSlug, subs)
  }
  subs.add(listener)
  return () => {
    subs?.delete(listener)
  }
}

export function toggleScheduleEnabled(org: Company, scheduleId: string): RecurringSchedule[] {
  const current = loadCompanySchedules(org)
  const next = current.map((item) =>
    item.id === scheduleId ? { ...item, enabled: !item.enabled } : item,
  )
  writeToStorage(org.slug, next)
  return next
}

export function triggerScheduleRunNow(
  org: Company,
  scheduleId: string,
): { schedules: RecurringSchedule[]; requestId: string } {
  const current = loadCompanySchedules(org)
  const requestId = `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
  // Run now triggers an immediate one-off run without shifting the scheduled nextRunAt slot.
  const next = current.map((item) =>
    item.id === scheduleId
      ? {
          ...item,
          lastManualTriggerId: requestId,
          lastRunId: `run_${requestId.slice(4, 12).toUpperCase()}`,
          lastRunStatus: "running" as const,
        }
      : item,
  )
  writeToStorage(org.slug, next)
  return { schedules: next, requestId }
}

export type NewScheduleInput = {
  name: string
  targetType: ScheduleTargetType
  targetAgentId?: AgentId
  targetName: string
  scope: string
  cronExpr: string
  timezone: string
  misfirePolicy: MisfirePolicy
}

export function addRecurringSchedule(org: Company, input: NewScheduleInput): RecurringSchedule {
  const current = loadCompanySchedules(org)
  const trimmedCron = input.cronExpr.trim()
  if (!validateCronExpr(trimmedCron)) {
    throw new Error("Cron expression must have exactly 5 valid fields.")
  }
  const created: RecurringSchedule = {
    id: `SCH-${106 + current.length}`,
    name: input.name.trim(),
    targetType: input.targetType,
    targetAgentId: input.targetAgentId,
    targetName: input.targetName,
    scope: input.scope,
    cronExpr: trimmedCron,
    cadenceLabel: describeCron(trimmedCron),
    timezone: input.timezone,
    misfirePolicy: input.misfirePolicy,
    enabled: true,
    nextRunAt: "2026-12-18T02:00:00Z",
    nextRunDisplay: `Tomorrow · ${input.timezone.split("/").pop()?.replace(/_/g, " ") ?? input.timezone}`,
    agendaBucket: "tomorrow",
    agendaTimeLabel: trimmedCron,
  }
  writeToStorage(org.slug, [created, ...current])
  return created
}

export function resetCompanySchedules(orgSlug: string): void {
  cacheByOrg.delete(orgSlug)
  serverSeedByOrg.delete(orgSlug)
  contentCacheByOrg.delete(orgSlug)
  contentServerSeedByOrg.delete(orgSlug)
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(storageKey(orgSlug))
      window.localStorage.removeItem(contentStorageKey(orgSlug))
    } catch {
      /* ignore */
    }
  }
  const subs = listenersByOrg.get(orgSlug)
  if (subs) {
    for (const cb of subs) cb()
  }
  const cSubs = contentListenersByOrg.get(orgSlug)
  if (cSubs) {
    for (const cb of cSubs) cb()
  }
}
