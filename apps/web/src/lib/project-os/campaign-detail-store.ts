import { rehearsalCampaign } from "./rehearsal"
import * as React from "react"
import type { TrendFactoryPost } from "../workflows/trend-factory-seed"
import {
  getProjectCampaignsState,
  updateProjectCampaignSummary,
} from "./project-campaigns-store"
import type {
  CampaignBriefOverride,
  CampaignCrewContribution,
  CampaignDeliverable,
  CampaignDeliverableArtifact,
  CampaignDetailRecord,
  CampaignDetailState,
  CampaignGanttAgentId,
  CampaignGanttTask,
  CampaignPhase,
  CampaignGanttSummary,
  CampaignGoal,
  CampaignGoalInput,
  CampaignGoalPresetId,
  CampaignHealthEvaluation,
  CampaignHealthChannelBreakdown,
  CampaignMemberInput,
  CampaignNotifyEvent,
  CampaignSavedAssetRef,
  CampaignScoutRecommendation,
  CampaignTeamMember,
  CampaignWorkflowRun,
  ChannelPublication,
  ChannelPublicationMetrics,
  ProjectCampaign,
  ProjectCampaignChannel,
  ProjectCampaignHealth,
  TriggerCampaignWorkflowRunInput,
  TriggerCampaignWorkflowRunResult,
} from "./types"

export const CAMPAIGN_DETAIL_STORAGE_PREFIX = "rr.campaignDetail.v1."

const CHANNELS: readonly ProjectCampaignChannel[] = [
  "website",
  "facebook",
  "linkedin",
  "email",
  "telegram",
]

const DEFAULT_NOTIFY_ON: CampaignNotifyEvent[] = [
  "waiting_go",
  "phase_change",
  "health_drop",
  "published",
]

const SERVER_EMPTY_STATE: CampaignDetailState = Object.freeze({
  byCampaignId: Object.freeze({}) as Record<string, CampaignDetailRecord>,
})

const memoryStorage = new Map<string, string>()
const cache = new Map<string, CampaignDetailState>()
const listeners = new Map<string, Set<() => void>>()
const knownKeys = new Set<string>()
let runSequence = 0

function storageKey(orgSlug: string, projectId: string): string {
  return `${CAMPAIGN_DETAIL_STORAGE_PREFIX}${orgSlug}.${projectId}`
}

function readStorage(key: string): string | null {
  if (typeof window !== "undefined") {
    try {
      const value = window.localStorage.getItem(key)
      if (value !== null) return value
    } catch {
      // Ignore privacy/quota errors and fall back to memory.
    }
  }
  return memoryStorage.get(key) ?? null
}

function writeStorage(key: string, value: string): void {
  memoryStorage.set(key, value)
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(key, value)
    } catch {
      // Ignore quota/privacy errors; memory keeps the store functional.
    }
  }
}

function removeStorage(key: string): void {
  memoryStorage.delete(key)
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(key)
    } catch {
      // Ignore.
    }
  }
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function toIso(value: Date | number | string = new Date()): string {
  if (value instanceof Date) return value.toISOString()
  if (typeof value === "number") return new Date(value).toISOString()
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : new Date().toISOString()
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "item"
  )
}

function slugUpper(value: string): string {
  return (
    value
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") || "CAMP"
  )
}

function uniqueId(prefix: string, taken: Iterable<string>): string {
  const set = taken instanceof Set ? taken : new Set(taken)
  if (!set.has(prefix)) return prefix
  let counter = 2
  while (set.has(`${prefix}-${counter}`)) counter += 1
  return `${prefix}-${counter}`
}

/* -------------------------------------------------------------------------- */
/* Seed helpers (WorkOptional.ai Book 2, operational metrics only)            */
/* -------------------------------------------------------------------------- */

function postArtifact(
  platform: string,
  body: string,
  hashtags: string[],
  mediaNote?: string,
  previewUrl?: string,
): CampaignDeliverableArtifact {
  return {
    kind: "post",
    platform,
    accountName: "WorkOptional",
    body,
    hashtags,
    ...(mediaNote ? { mediaNote } : {}),
    ...(previewUrl ? { previewUrl } : {}),
  }
}

function emailArtifact(
  to: string,
  subject: string,
  previewText: string,
  body: string,
  signature: string,
): CampaignDeliverableArtifact {
  return {
    kind: "email",
    from: "San Eng <san@workoptional.ai>",
    to,
    subject,
    previewText,
    body,
    signature,
  }
}

function scriptArtifact(filename: string, markdown: string): CampaignDeliverableArtifact {
  return { kind: "script", filename, markdown }
}

function imageArtifact(
  filename: string,
  dimensions: string,
  alt: string,
  caption: string,
  accentColor: string,
  previewUrl?: string,
): CampaignDeliverableArtifact {
  return {
    kind: "image",
    filename,
    dimensions,
    alt,
    caption,
    accentColor,
    ...(previewUrl ? { previewUrl } : {}),
  }
}

function videoArtifact(
  filename: string,
  duration: string,
  aspectRatio: string,
  caption: string,
  storyboard: string[],
  scriptMarkdown: string,
  previewUrl?: string,
): CampaignDeliverableArtifact {
  return {
    kind: "video",
    filename,
    duration,
    aspectRatio,
    caption,
    storyboard,
    scriptMarkdown,
    ...(previewUrl ? { previewUrl } : {}),
  }
}

function savedAsset(
  assetId: string,
  name: string,
  origin: string,
  category: string,
  mime: string,
): CampaignSavedAssetRef {
  return { assetId, name, scope: "project", origin, category, mime }
}

function publication(
  channel: ProjectCampaignChannel,
  accountHandle: string,
  status: ChannelPublication["status"],
  extra: Partial<ChannelPublication> = {},
): ChannelPublication {
  return { channel, accountHandle, status, ...extra }
}

function publishedPublication(
  channel: ProjectCampaignChannel,
  accountHandle: string,
  publishedUrl: string,
  publishedAt: string,
  metrics: ChannelPublicationMetrics,
): ChannelPublication {
  return publication(channel, accountHandle, "published", { publishedUrl, publishedAt, metrics })
}

function seedPreorderLaunch(): CampaignDetailRecord {
  const deliverables: CampaignDeliverable[] = [
    {
      id: "deliv-out-101",
      code: "OUT-101",
      title: "Chapter 1 Announcement Pack",
      kind: "post",
      status: "published",
      agentId: "inky",
      workflowId: "wf-book2-weekly-campaign",
      workflowName: "Book 2 Weekly Social Campaign",
      runId: "run_WF_WEEKLY_20270110_A",
      phaseId: "phase-warmup",
      createdAt: "2027-01-08T08:00:00.000Z",
      updatedAt: "2027-01-10T12:05:00.000Z",
      publications: [
        publishedPublication(
          "linkedin",
          "@saneng",
          "https://www.linkedin.com/posts/saneng-chapter-1-announcement",
          "2027-01-10T09:00:00.000Z",
          { views: 8420, engagements: 612, clicks: 318, leads: 42 },
        ),
        publishedPublication(
          "facebook",
          "WorkOptional Page",
          "https://www.facebook.com/workoptional/posts/chapter-1-announcement",
          "2027-01-10T10:30:00.000Z",
          { views: 11250, engagements: 734, clicks: 289, leads: 51 },
        ),
        publishedPublication(
          "website",
          "workoptional.ai",
          "https://workoptional.ai/book2/chapter-1-announcement",
          "2027-01-10T12:00:00.000Z",
          { views: 4360, engagements: 188, clicks: 240, leads: 37 },
        ),
      ],
      artifact: postArtifact(
        "LinkedIn, Facebook, Website",
        "Chapter 1 is here. Start with the human problem, then choose the AI tool. Read the first chapter of The Ten Commandments for the AI Age before the Feb 23, 2027 release. Education, not investment advice.",
        ["#WorkOptional", "#Book2", "#AI"],
        "Three-channel announcement with the same chapter excerpt.",
        "/demo/workoptional/book2-cover.jpg",
      ),
      savedAsset: savedAsset(
        "asset-out-101",
        "OUT-101 Chapter 1 Announcement Pack.md",
        "Workflow · Weekly Social Campaign",
        "document",
        "text/markdown",
      ),
      approvalMeta: {
        approvalId: "APR-2044",
        requestedAt: "2027-01-09T08:00:00.000Z",
        approverName: "Sonny",
        revisionNote: "Approved for LinkedIn, Facebook, and Website.",
        decidedAt: "2027-01-09T10:30:00.000Z",
        decidedBy: "Sonny",
      },
    },
    {
      id: "deliv-out-102",
      code: "OUT-102",
      title: "Rule 1: Human Problem 9:16 Video",
      kind: "video",
      status: "published",
      agentId: "inky",
      workflowId: "wf-high-retention-video",
      workflowName: "High-Retention Video Production",
      runId: "run_WF_VIDEO_20270114_A",
      phaseId: "phase-preorder-push",
      createdAt: "2027-01-14T02:00:00.000Z",
      updatedAt: "2027-01-19T09:45:00.000Z",
      publications: [
        publishedPublication(
          "facebook",
          "WorkOptional Page",
          "https://www.facebook.com/workoptional/reels/rule-1-human-problem",
          "2027-01-19T08:00:00.000Z",
          { views: 18400, engagements: 1120, clicks: 410, leads: 64 },
        ),
        publishedPublication(
          "linkedin",
          "@saneng",
          "https://www.linkedin.com/posts/saneng-rule-1-human-problem",
          "2027-01-19T09:30:00.000Z",
          { views: 9200, engagements: 540, clicks: 260, leads: 38 },
        ),
      ],
      artifact: videoArtifact(
        "rule-1-human-problem.mp4",
        "0:42",
        "9:16",
        "Most AI advice starts with the tool. That is why it fails. Start with the human problem instead.",
        [
          "0-3s: cracked glass over an AI screen; text: Tool first?",
          "3-9s: sticky note written with: the human problem",
          "9-16s: three workflow cards tested against one problem sentence",
          "16-24s: operator using the chosen workflow; captions highlight one action",
          "24-33s: tool logos fade while the problem statement stays lit",
          "33-42s: Book 2 cover and Education, not investment advice",
        ],
        "# Rule 1: Start with the human problem\n\nTools change every month. A clear human problem stays valuable.\n\nEducation, not investment advice.",
        "/demo/workoptional/book2-moonlit-launch.jpg",
      ),
      savedAsset: savedAsset(
        "asset-out-102",
        "OUT-102 Rule 1 Human Problem Video.mp4",
        "Workflow · Video Production",
        "media",
        "video/mp4",
      ),
      approvalMeta: {
        approvalId: "APR-2046",
        requestedAt: "2027-01-17T09:00:00.000Z",
        approverName: "Sonny",
        revisionNote: "Ollie brand gate passed; approved render and captions.",
        decidedAt: "2027-01-18T09:15:00.000Z",
        decidedBy: "Sonny",
      },
    },
    {
      id: "deliv-out-103",
      code: "OUT-103",
      title: "Five Myths to Drop Carousel",
      kind: "carousel",
      status: "published",
      agentId: "inky",
      workflowId: "wf-book2-weekly-campaign",
      workflowName: "Book 2 Weekly Social Campaign",
      runId: "run_WF_WEEKLY_20270118_A",
      phaseId: "phase-preorder-push",
      createdAt: "2027-01-17T08:00:00.000Z",
      updatedAt: "2027-01-22T11:10:00.000Z",
      publications: [
        publishedPublication(
          "linkedin",
          "@saneng",
          "https://www.linkedin.com/posts/saneng-five-myths-carousel",
          "2027-01-22T09:00:00.000Z",
          { views: 7600, engagements: 430, clicks: 210, leads: 28 },
        ),
        publishedPublication(
          "facebook",
          "WorkOptional Page",
          "https://www.facebook.com/workoptional/photos/five-myths-carousel",
          "2027-01-22T10:15:00.000Z",
          { views: 9800, engagements: 620, clicks: 230, leads: 36 },
        ),
      ],
      artifact: imageArtifact(
        "five-myths-carousel.png",
        "1080x1350",
        "Carousel cover listing five AI myths to drop with one practical rule for each.",
        "Five AI myths to drop before your next launch.",
        "#0F172A",
        "/demo/workoptional/wo-campaign-06-commandment-four.jpg",
      ),
      savedAsset: savedAsset(
        "asset-out-103",
        "OUT-103 Five Myths Carousel.png",
        "Workflow · Weekly Social Campaign",
        "media",
        "image/png",
      ),
      approvalMeta: {
        approvalId: "APR-2048",
        requestedAt: "2027-01-20T08:00:00.000Z",
        approverName: "Sonny",
        decidedAt: "2027-01-20T14:20:00.000Z",
        decidedBy: "Elena Tran",
      },
    },
    {
      id: "deliv-out-104",
      code: "OUT-104",
      title: "Chapter 1 Reader Email",
      kind: "email",
      status: "published",
      agentId: "coco",
      workflowId: "wf-mail-watcher-triage",
      workflowName: "Mail Watcher & Executive Triage",
      runId: "run_WF_MAIL_20270112_A",
      phaseId: "phase-warmup",
      createdAt: "2027-01-11T08:00:00.000Z",
      updatedAt: "2027-01-12T10:05:00.000Z",
      publications: [
        publishedPublication(
          "email",
          "hello@workoptional.ai",
          "https://workoptional.ai/email/chapter-1-reader",
          "2027-01-12T09:00:00.000Z",
          { views: 5200, engagements: 310, clicks: 190, leads: 44 },
        ),
        publishedPublication(
          "website",
          "workoptional.ai",
          "https://workoptional.ai/book2/chapter-1-reader-email",
          "2027-01-12T10:00:00.000Z",
          { views: 2100, engagements: 96, clicks: 84, leads: 18 },
        ),
      ],
      artifact: emailArtifact(
        "Book 2 Launch List <book2@workoptional.ai>",
        "Your Chapter 1 preview of The Ten Commandments for the AI Age",
        "Read the first chapter and join the Feb 23, 2027 launch list.",
        "Hello reader,\n\nThank you for joining the Book 2 launch list. Chapter 1 introduces the human-first rule behind every practical AI workflow in the book.\n\nRead the preview on the website and watch for launch updates. Education, not investment advice.",
        "San Eng and the WorkOptional team",
      ),
      savedAsset: savedAsset(
        "asset-out-104",
        "OUT-104 Chapter 1 Reader Email.eml",
        "Workflow · Mail Triage",
        "document",
        "message/rfc822",
      ),
      approvalMeta: {
        approvalId: "APR-2045",
        requestedAt: "2027-01-11T09:00:00.000Z",
        approverName: "Sonny",
        decidedAt: "2027-01-11T15:10:00.000Z",
        decidedBy: "Sonny",
      },
    },
    {
      id: "deliv-out-105",
      code: "OUT-105",
      title: "Book 2 Pre-Order Landing Copy",
      kind: "doc",
      status: "published",
      agentId: "inky",
      workflowId: "wf-website-fanpage-analyst",
      workflowName: "Website & Fanpage Growth Analyst",
      runId: "run_WF_WEBSITE_20270115_A",
      phaseId: "phase-warmup",
      createdAt: "2027-01-13T08:00:00.000Z",
      updatedAt: "2027-01-15T07:35:00.000Z",
      publications: [
        publishedPublication(
          "website",
          "workoptional.ai",
          "https://workoptional.ai/book2/pre-order",
          "2027-01-15T07:30:00.000Z",
          { views: 3400, engagements: 121, clicks: 265, leads: 29 },
        ),
      ],
      artifact: scriptArtifact(
        "book2-preorder-landing.md",
        "# The Ten Commandments for the AI Age\n\nTen myths to drop. Ten rules to keep. Pre-order Book 2 from WorkOptional.ai ahead of Feb 23, 2027.\n\n## What you get\n- Chapter 1 giveaway preview\n- Practical rules for AI adoption\n- Education, not investment advice",
      ),
      savedAsset: savedAsset(
        "asset-out-105",
        "OUT-105 Pre-Order Landing Copy.md",
        "Workflow · Website Audit",
        "document",
        "text/markdown",
      ),
      approvalMeta: {
        approvalId: "APR-2047",
        requestedAt: "2027-01-14T08:00:00.000Z",
        approverName: "Sonny",
        decidedAt: "2027-01-14T16:00:00.000Z",
        decidedBy: "Sonny",
      },
    },
    {
      id: "deliv-out-106",
      code: "OUT-106",
      title: "9:16 Video Script + Storyboard (Rule 2)",
      kind: "video",
      status: "waiting_go",
      agentId: "inky",
      workflowId: "wf-high-retention-video",
      workflowName: "High-Retention Video Production",
      runId: "run_WF_VIDEO_20270201_A",
      phaseId: "phase-preorder-push",
      createdAt: "2027-02-01T02:00:00.000Z",
      updatedAt: "2027-02-01T02:18:00.000Z",
      publications: [
        publication("linkedin", "@saneng", "waiting_go"),
        publication("facebook", "WorkOptional Page", "waiting_go"),
      ],
      artifact: videoArtifact(
        "rule-2-ai-tool-trap.mp4",
        "0:40",
        "9:16",
        "AI tools change every month. The second rule keeps your team focused on what stays valuable.",
        [
          "0-3s: fast scroll through tool logos",
          "3-10s: calendar flipping months while logos fade",
          "10-22s: checklist of durable rules highlighted",
          "22-32s: operator sharing one practical workflow",
          "32-40s: Book 2 cover and Education, not investment advice",
        ],
        "# Rule 2: Focus on what stays valuable\n\nTools change every month. Rules that solve real problems last.\n\nEducation, not investment advice.",
        "/demo/workoptional/wo-campaign-04-humans-make-the-final-call.jpg",
      ),
      savedAsset: savedAsset(
        "asset-out-106",
        "OUT-106 Rule 2 Script Storyboard.pdf",
        "Workflow · Video Production",
        "media",
        "application/pdf",
      ),
      approvalMeta: {
        approvalId: "APR-2051",
        requestedAt: "2027-02-01T02:20:00.000Z",
        approverName: "Sonny",
        revisionNote: "Ollie quality gate passed; waiting Human GO before render.",
      },
    },
    {
      id: "deliv-out-107",
      code: "OUT-107",
      title: "San Eng Asia Keynote Multi-Channel Post",
      kind: "post",
      status: "waiting_go",
      agentId: "inky",
      workflowId: "wf-book2-weekly-campaign",
      workflowName: "Book 2 Weekly Social Campaign",
      runId: "run_WF_WEEKLY_20270203_A",
      phaseId: "phase-preorder-push",
      createdAt: "2027-02-03T02:00:00.000Z",
      updatedAt: "2027-02-03T02:15:00.000Z",
      publications: [
        publication("linkedin", "@saneng", "waiting_go"),
        publication("facebook", "WorkOptional Page", "waiting_go"),
        publication("website", "workoptional.ai", "waiting_go"),
      ],
      artifact: postArtifact(
        "LinkedIn, Facebook, Website",
        "San Eng is booking selected Asia keynote and podcast conversations for The Ten Commandments for the AI Age. Hosting a team learning session or podcast? Share your preferred format and dates. Education, not investment advice.",
        ["#WorkOptional", "#Keynote", "#Book2"],
        "Unified keynote announcement for three public channels.",
        "/demo/workoptional/san-keynote-aef.jpg",
      ),
      savedAsset: savedAsset(
        "asset-out-107",
        "OUT-107 Asia Keynote Announcement.md",
        "Workflow · Weekly Social Campaign",
        "document",
        "text/markdown",
      ),
      approvalMeta: {
        approvalId: "APR-2052",
        requestedAt: "2027-02-03T02:20:00.000Z",
        approverName: "Sonny",
        revisionNote: "Awaiting Human GO before scheduling three channels.",
      },
    },
    {
      id: "deliv-out-108",
      code: "OUT-108",
      title: "VIP Reader Follow-up Email",
      kind: "email",
      status: "waiting_go",
      agentId: "coco",
      workflowId: "wf-mail-watcher-triage",
      workflowName: "Mail Watcher & Executive Triage",
      runId: "run_WF_MAIL_20270204_A",
      phaseId: "phase-preorder-push",
      createdAt: "2027-02-04T02:00:00.000Z",
      updatedAt: "2027-02-04T02:12:00.000Z",
      publications: [publication("email", "hello@workoptional.ai", "waiting_go")],
      artifact: emailArtifact(
        "VIP Readers <vip@workoptional.ai>",
        "Your Book 2 launch checklist and Chapter 1 preview",
        "Thank you for being an early reader of WorkOptional.",
        "Hello,\n\nAs an early WorkOptional reader you get first access to the Chapter 1 giveaway and the Book 2 launch checklist. Reply with any questions and we will share public answers.\n\nEducation, not investment advice.",
        "San Eng and the WorkOptional team",
      ),
      savedAsset: savedAsset(
        "asset-out-108",
        "OUT-108 VIP Reader Follow-up.eml",
        "Workflow · Mail Triage",
        "document",
        "message/rfc822",
      ),
      approvalMeta: {
        approvalId: "APR-2053",
        requestedAt: "2027-02-04T02:15:00.000Z",
        approverName: "Sonny",
        revisionNote: "Grounded reply checked against public FAQ; waiting Human GO.",
      },
    },
    {
      id: "deliv-out-109",
      code: "OUT-109",
      title: "3 Rules Leaders Break in the AI Age Carousel",
      kind: "carousel",
      status: "scheduled",
      agentId: "inky",
      workflowId: "wf-book2-weekly-campaign",
      workflowName: "Book 2 Weekly Social Campaign",
      runId: "run_WF_WEEKLY_20270208_A",
      phaseId: "phase-preorder-push",
      createdAt: "2027-02-08T02:00:00.000Z",
      updatedAt: "2027-02-09T09:20:00.000Z",
      publications: [
        publication("linkedin", "@saneng", "scheduled", {
          scheduledFor: "2027-02-18T09:00:00.000Z",
        }),
        publication("facebook", "WorkOptional Page", "scheduled", {
          scheduledFor: "2027-02-18T11:00:00.000Z",
        }),
      ],
      artifact: imageArtifact(
        "3-rules-leaders-break-carousel.png",
        "1080x1350",
        "Carousel cover showing three AI-age rules leaders often skip.",
        "Three rules leaders break in the AI age and how to keep them.",
        "#1E293B",
        "/demo/workoptional/wo-campaign-11-automate-work-amplify-life.jpg",
      ),
      savedAsset: savedAsset(
        "asset-out-109",
        "OUT-109 3 Rules Carousel.png",
        "Workflow · Weekly Social Campaign",
        "media",
        "image/png",
      ),
      approvalMeta: {
        approvalId: "APR-2055",
        requestedAt: "2027-02-08T03:00:00.000Z",
        approverName: "Sonny",
        decidedAt: "2027-02-09T09:15:00.000Z",
        decidedBy: "Sonny",
      },
    },
    {
      id: "deliv-out-110",
      code: "OUT-110",
      title: "Book 2 Bulk-Order Offer Post",
      kind: "post",
      status: "scheduled",
      agentId: "cleo",
      workflowId: "wf-lead-convert-sales",
      workflowName: "Lead Convert & Bulk-Order Sales Pipeline",
      runId: "run_WF_SALES_20270210_A",
      phaseId: "phase-launch-day",
      createdAt: "2027-02-10T02:00:00.000Z",
      updatedAt: "2027-02-11T08:40:00.000Z",
      publications: [
        publication("linkedin", "@saneng", "scheduled", {
          scheduledFor: "2027-02-22T09:00:00.000Z",
        }),
        publication("email", "hello@workoptional.ai", "scheduled", {
          scheduledFor: "2027-02-22T10:00:00.000Z",
        }),
      ],
      artifact: postArtifact(
        "LinkedIn, Email",
        "Planning a team learning session around AI? The Ten Commandments for the AI Age is available for bulk-order conversations ahead of the Feb 23, 2027 release. Share your preferred format and quantity range so the team can prepare a scoped proposal. Education, not investment advice.",
        ["#WorkOptional", "#BulkOrders", "#Book2"],
        "Approved offer wording with no invented batch figures.",
        "/demo/workoptional/book2-three-books.jpg",
      ),
      savedAsset: savedAsset(
        "asset-out-110",
        "OUT-110 Book 2 Bulk-Order Offer.md",
        "Workflow · Sales Pipeline",
        "document",
        "text/markdown",
      ),
      approvalMeta: {
        approvalId: "APR-2056",
        requestedAt: "2027-02-10T03:00:00.000Z",
        approverName: "Sonny",
        decidedAt: "2027-02-11T08:35:00.000Z",
        decidedBy: "Sonny",
      },
    },
  ]

  return {
    campaignId: "camp-preorder-launch",
    startDateIso: "2027-01-05",
    totalDays: 56,
    currentDay: 22,
    phases: [
      { id: "phase-warmup", name: "Warm-up & Chapter 1", startDay: 0, endDay: 14, status: "done" },
      {
        id: "phase-preorder-push",
        name: "Pre-Order Push & Video Wave",
        startDay: 14,
        endDay: 35,
        status: "active",
      },
      {
        id: "phase-launch-day",
        name: "Launch Day · Feb 23",
        startDay: 35,
        endDay: 42,
        status: "upcoming",
      },
      {
        id: "phase-post-launch",
        name: "Post-Launch & Bulk Orders",
        startDay: 42,
        endDay: 56,
        status: "upcoming",
      },
    ],
    ganttTasks: [
      {
        code: "BK2-01",
        title: "Publish Chapter 1 announcement pack",
        agentId: "inky",
        phaseId: "phase-warmup",
        channel: "linkedin",
        plannedStartDay: 0,
        plannedEndDay: 5,
        actualStartDay: 0,
        actualEndDay: 5,
        status: "done",
        daysLate: 0,
        deps: [],
        deliverableId: "deliv-out-101",
        workflowId: "wf-book2-weekly-campaign",
      },
      {
        code: "BK2-02",
        title: "Update Book 2 pre-order landing copy",
        agentId: "inky",
        phaseId: "phase-warmup",
        channel: "website",
        plannedStartDay: 2,
        plannedEndDay: 7,
        actualStartDay: 2,
        actualEndDay: 7,
        status: "done",
        daysLate: 0,
        deps: ["BK2-01"],
        deliverableId: "deliv-out-105",
        workflowId: "wf-website-fanpage-analyst",
      },
      {
        code: "BK2-03",
        title: "Render Rule 1 9:16 video",
        agentId: "inky",
        phaseId: "phase-preorder-push",
        channel: "video",
        plannedStartDay: 10,
        plannedEndDay: 14,
        actualStartDay: 10,
        actualEndDay: 14,
        status: "done",
        daysLate: 0,
        deps: ["BK2-01"],
        deliverableId: "deliv-out-102",
        workflowId: "wf-high-retention-video",
      },
      {
        code: "BK2-04",
        title: "Send Chapter 1 reader email",
        agentId: "coco",
        phaseId: "phase-warmup",
        channel: "email",
        plannedStartDay: 4,
        plannedEndDay: 8,
        actualStartDay: 6,
        actualEndDay: 10,
        status: "late",
        daysLate: 2,
        deps: ["BK2-01"],
        deliverableId: "deliv-out-104",
        workflowId: "wf-mail-watcher-triage",
      },
      {
        code: "BK2-05",
        title: "Publish Five Myths carousel",
        agentId: "inky",
        phaseId: "phase-preorder-push",
        channel: "linkedin",
        plannedStartDay: 14,
        plannedEndDay: 18,
        actualStartDay: 14,
        actualEndDay: 18,
        status: "done",
        daysLate: 0,
        deps: ["BK2-02", "BK2-03"],
        deliverableId: "deliv-out-103",
        workflowId: "wf-book2-weekly-campaign",
      },
      {
        code: "BK2-06",
        title: "Lock Rule 2 video script and storyboard",
        agentId: "inky",
        phaseId: "phase-preorder-push",
        channel: "video",
        plannedStartDay: 16,
        plannedEndDay: 21,
        actualStartDay: 16,
        actualEndDay: null,
        status: "waiting_go",
        daysLate: 0,
        deps: ["BK2-03"],
        deliverableId: "deliv-out-106",
        workflowId: "wf-high-retention-video",
      },
      {
        code: "BK2-07",
        title: "Publish Asia keynote multi-channel post",
        agentId: "inky",
        phaseId: "phase-preorder-push",
        channel: "facebook",
        plannedStartDay: 18,
        plannedEndDay: 22,
        actualStartDay: 18,
        actualEndDay: null,
        status: "waiting_go",
        daysLate: 0,
        deps: ["BK2-01"],
        deliverableId: "deliv-out-107",
        workflowId: "wf-book2-weekly-campaign",
      },
      {
        code: "BK2-08",
        title: "Schedule 3 Rules carousel",
        agentId: "inky",
        phaseId: "phase-preorder-push",
        channel: "linkedin",
        plannedStartDay: 24,
        plannedEndDay: 28,
        actualStartDay: null,
        actualEndDay: null,
        status: "not_started",
        daysLate: 0,
        deps: ["BK2-07"],
        deliverableId: "deliv-out-109",
        workflowId: "wf-book2-weekly-campaign",
      },
      {
        code: "BK2-09",
        title: "Prepare bulk-order offer post",
        agentId: "cleo",
        phaseId: "phase-preorder-push",
        channel: "email",
        plannedStartDay: 25,
        plannedEndDay: 30,
        actualStartDay: null,
        actualEndDay: null,
        status: "not_started",
        daysLate: 0,
        deps: ["BK2-07"],
        deliverableId: "deliv-out-110",
        workflowId: "wf-lead-convert-sales",
      },
      {
        code: "BK2-10",
        title: "Daily Workflow Performance & Optimization Review",
        agentId: "scout",
        phaseId: "phase-preorder-push",
        channel: "strategy",
        plannedStartDay: 14,
        plannedEndDay: 35,
        actualStartDay: 14,
        actualEndDay: null,
        status: "running",
        daysLate: 0,
        standing: true,
        deps: [],
        workflowId: "wf-daily-ops-optimizer",
      },
    ],
    goals: [
      {
        id: "goal-consented-leads",
        title: "Consented Pre-Order Leads",
        category: "acquisition",
        unit: "leads",
        current: 420,
        target: 1000,
        sourceLabel: "Project Leads",
        trendDelta: "+34 this week",
        paceStatus: "on_track",
      },
      {
        id: "goal-preorder-copies",
        title: "Pre-Order Copies Reserved",
        category: "conversion",
        unit: "copies",
        current: 215,
        target: 500,
        sourceLabel: "Cleo CRM",
        trendDelta: "+18 this week",
        paceStatus: "ahead",
      },
      {
        id: "goal-published-deliverables",
        title: "Published Launch Deliverables",
        category: "output",
        unit: "outputs",
        current: 14,
        target: 20,
        sourceLabel: "Outputs Hub",
        trendDelta: "+3 this week",
        paceStatus: "on_track",
      },
      {
        id: "goal-bulk-handoffs",
        title: "Warm Bulk-Order Handoffs",
        category: "conversion",
        unit: "handoffs",
        current: 6,
        target: 15,
        sourceLabel: "Cleo CRM",
        trendDelta: "+2 this week",
        paceStatus: "behind",
      },
    ],
    deliverables,
    runs: [
      {
        id: "run_WF_WEEKLY_20270110_A",
        workflowId: "wf-book2-weekly-campaign",
        workflowName: "Book 2 Weekly Social Campaign",
        startedAt: "2027-01-08T07:00:00.000Z",
        durationSec: 142,
        status: "succeeded",
        triggeredBy: "Sonny",
        deliverableIds: ["deliv-out-101"],
        summary: "Created three-channel Chapter 1 announcement pack.",
      },
      {
        id: "run_WF_VIDEO_20270114_A",
        workflowId: "wf-high-retention-video",
        workflowName: "High-Retention Video Production",
        startedAt: "2027-01-14T02:00:00.000Z",
        durationSec: 318,
        status: "succeeded",
        triggeredBy: "Sonny",
        deliverableIds: ["deliv-out-102"],
        summary: "Rendered 42-second Rule 1 short video with captions.",
      },
      {
        id: "run_WF_VIDEO_20270201_A",
        workflowId: "wf-high-retention-video",
        workflowName: "High-Retention Video Production",
        startedAt: "2027-02-01T02:00:00.000Z",
        durationSec: 204,
        status: "waiting_go",
        triggeredBy: "Scout",
        deliverableIds: ["deliv-out-106"],
        summary: "Rule 2 script and storyboard passed Ollie gate and is waiting for Human GO.",
      },
      {
        id: "run_WF_SALES_20270210_A",
        workflowId: "wf-lead-convert-sales",
        workflowName: "Lead Convert & Bulk-Order Sales Pipeline",
        startedAt: "2027-02-10T02:00:00.000Z",
        durationSec: 188,
        status: "waiting_go",
        triggeredBy: "Cleo",
        deliverableIds: ["deliv-out-110"],
        summary: "Prepared Book 2 bulk-order offer post for LinkedIn and email.",
      },
    ],
    funnel: {
      publishedOutputs: 5,
      totalReach: 78600,
      engagements: 5120,
      consentedLeads: 420,
      warmHandoffs: 6,
      preOrderConversions: 215,
    },
    scoutRecommendations: [
      {
        id: "rec-preorder-approve-go",
        title: "Approve the two waiting GO deliverables before Friday",
        rationale:
          "OUT-106 and OUT-107 hold the pre-order video wave; approving today keeps the launch countdown on pace.",
        impactLabel: "High · protects launch cadence",
        targetWorkflowId: "wf-high-retention-video",
        status: "open",
      },
      {
        id: "rec-preorder-carousel-slot",
        title: "Move one carousel slot to Tuesday morning",
        rationale:
          "Friday afternoon carousel engagement has trailed LinkedIn morning posts by 22 percent.",
        impactLabel: "Medium · engagement lift",
        targetWorkflowId: "wf-book2-weekly-campaign",
        status: "open",
      },
      {
        id: "rec-preorder-facebook-health",
        title: "Reconnect Facebook Page before scheduled publish",
        rationale:
          "Facebook token expiry could block OUT-109 and OUT-110 scheduled publications.",
        impactLabel: "High · prevents publish failure",
        targetWorkflowId: "wf-fanpage-comment-guard",
        status: "open",
      },
    ],
    team: [
      {
        id: "tm-sonny",
        name: "Sonny",
        email: "sonny@workoptional.ai",
        role: "owner",
        status: "active",
        notifyOn: [...DEFAULT_NOTIFY_ON],
      },
      {
        id: "tm-elena",
        name: "Elena Tran",
        email: "elena@workoptional.ai",
        role: "approver",
        status: "active",
        notifyOn: ["waiting_go", "health_drop"],
      },
      {
        id: "tm-marcus",
        name: "Marcus Lee",
        email: "marcus@workoptional.ai",
        role: "approver",
        status: "revoked",
        notifyOn: ["waiting_go"],
      },
      {
        id: "tm-saneng",
        name: "San Eng",
        email: "san@workoptional.ai",
        role: "follower",
        status: "active",
        notifyOn: ["phase_change", "published"],
      },
    ],
    briefOverride: {
      angle:
        "Lead with the ten myths to drop and one practical rule readers can apply today.",
      targetAudience:
        "AI-ready founders, operators, consultants, and book clubs preparing for Feb 23, 2027.",
      primaryOffer:
        "Pre-order The Ten Commandments for the AI Age and join the Chapter 1 giveaway list.",
      keyMessages: [
        "Education, not investment advice.",
        "Start with the human problem, then choose the AI tool.",
        "Practical rules for the AI age from San Eng, Dr. Felix Arndt, and Alvin Foo.",
      ],
    },
    updatedAt: "2027-02-11T09:00:00.000Z",
  }
}

function seedAsiaKeynote(): CampaignDetailRecord {
  return {
    campaignId: "camp-asia-keynote-bulk",
    startDateIso: "2027-02-01",
    totalDays: 48,
    currentDay: 16,
    phases: [
      { id: "phase-asia-research", name: "Research & Keynote Targets", startDay: 0, endDay: 14, status: "done" },
      { id: "phase-asia-outreach", name: "Outreach & Media Push", startDay: 14, endDay: 32, status: "active" },
      { id: "phase-asia-confirm", name: "Confirm & Bulk Follow-Up", startDay: 32, endDay: 48, status: "upcoming" },
    ],
    ganttTasks: [
      {
        code: "AKB-01",
        title: "Map Asia keynote and bulk-order targets",
        agentId: "scout",
        phaseId: "phase-asia-research",
        channel: "strategy",
        plannedStartDay: 0,
        plannedEndDay: 6,
        actualStartDay: 0,
        actualEndDay: 6,
        status: "done",
        daysLate: 0,
        deps: [],
        deliverableId: "deliv-out-201",
        workflowId: "wf-market-strategy-leads",
      },
      {
        code: "AKB-02",
        title: "Prepare keynote inquiry reply pack",
        agentId: "coco",
        phaseId: "phase-asia-research",
        channel: "email",
        plannedStartDay: 4,
        plannedEndDay: 10,
        actualStartDay: 4,
        actualEndDay: 10,
        status: "done",
        daysLate: 0,
        deps: ["AKB-01"],
        deliverableId: "deliv-out-202",
        workflowId: "wf-mail-watcher-triage",
      },
      {
        code: "AKB-03",
        title: "Draft San Eng Asia keynote post",
        agentId: "inky",
        phaseId: "phase-asia-outreach",
        channel: "linkedin",
        plannedStartDay: 12,
        plannedEndDay: 18,
        actualStartDay: 12,
        actualEndDay: null,
        status: "waiting_go",
        daysLate: 0,
        deps: ["AKB-01"],
        deliverableId: "deliv-out-203",
        workflowId: "wf-book2-weekly-campaign",
      },
      {
        code: "AKB-04",
        title: "Draft bulk-order scoping email",
        agentId: "cleo",
        phaseId: "phase-asia-outreach",
        channel: "email",
        plannedStartDay: 14,
        plannedEndDay: 20,
        actualStartDay: 14,
        actualEndDay: null,
        status: "waiting_go",
        daysLate: 0,
        deps: ["AKB-02"],
        deliverableId: "deliv-out-204",
        workflowId: "wf-lead-convert-sales",
      },
      {
        code: "AKB-05",
        title: "Schedule Asia partner bulk-order post",
        agentId: "inky",
        phaseId: "phase-asia-outreach",
        channel: "facebook",
        plannedStartDay: 20,
        plannedEndDay: 26,
        actualStartDay: null,
        actualEndDay: null,
        status: "not_started",
        daysLate: 0,
        deps: ["AKB-03"],
        deliverableId: "deliv-out-205",
        workflowId: "wf-book2-weekly-campaign",
      },
      {
        code: "AKB-06",
        title: "Schedule keynote landing page update",
        agentId: "inky",
        phaseId: "phase-asia-confirm",
        channel: "website",
        plannedStartDay: 30,
        plannedEndDay: 36,
        actualStartDay: null,
        actualEndDay: null,
        status: "not_started",
        daysLate: 0,
        deps: ["AKB-04"],
        deliverableId: "deliv-out-206",
        workflowId: "wf-website-fanpage-analyst",
      },
    ],
    goals: [
      {
        id: "goal-asia-keynote-leads",
        title: "Qualified Keynote & Press Leads",
        category: "acquisition",
        unit: "leads",
        current: 18,
        target: 60,
        sourceLabel: "Project Leads",
        trendDelta: "+5 this week",
        paceStatus: "on_track",
      },
      {
        id: "goal-asia-speaking-slots",
        title: "Confirmed Asia Speaking Slots",
        category: "engagement",
        unit: "slots",
        current: 4,
        target: 10,
        sourceLabel: "Speaker Pipeline",
        trendDelta: "+1 this week",
        paceStatus: "behind",
      },
      {
        id: "goal-asia-bulk-handoffs",
        title: "Bulk-Order Partner Handoffs",
        category: "conversion",
        unit: "handoffs",
        current: 3,
        target: 12,
        sourceLabel: "Cleo CRM",
        trendDelta: "+1 this week",
        paceStatus: "behind",
      },
    ],
    deliverables: [
      {
        id: "deliv-out-201",
        code: "OUT-201",
        title: "Asia Keynote Speaker Announcement",
        kind: "post",
        status: "published",
        agentId: "inky",
        workflowId: "wf-market-strategy-leads",
        workflowName: "Market Research → GTM Strategy & ICP Lead Discovery",
        runId: "run_WF_STRATEGY_20270205_A",
        phaseId: "phase-asia-research",
        createdAt: "2027-02-03T08:00:00.000Z",
        updatedAt: "2027-02-06T09:30:00.000Z",
        publications: [
          publishedPublication(
            "linkedin",
            "@saneng",
            "https://www.linkedin.com/posts/saneng-asia-keynote-announcement",
            "2027-02-06T08:00:00.000Z",
            { views: 7400, engagements: 410, clicks: 180, leads: 26 },
          ),
          publishedPublication(
            "website",
            "workoptional.ai",
            "https://workoptional.ai/book2/asia-keynote",
            "2027-02-06T09:00:00.000Z",
            { views: 3100, engagements: 132, clicks: 96, leads: 14 },
          ),
        ],
        artifact: postArtifact(
          "LinkedIn, Website",
          "San Eng is exploring selected Asia keynote and podcast conversations for The Ten Commandments for the AI Age. If your team is planning an AI literacy session, share your preferred format and timing. Education, not investment advice.",
          ["#WorkOptional", "#Keynote", "#Book2"],
          "Project-approved announcement post.",
          "/demo/workoptional/san-keynote-aef.jpg",
        ),
        savedAsset: savedAsset(
          "asset-out-201",
          "OUT-201 Asia Keynote Announcement.md",
          "Workflow · Strategy",
          "document",
          "text/markdown",
        ),
        approvalMeta: {
          approvalId: "APR-2061",
          requestedAt: "2027-02-05T08:00:00.000Z",
          approverName: "Sonny",
          decidedAt: "2027-02-05T17:00:00.000Z",
          decidedBy: "Sonny",
        },
      },
      {
        id: "deliv-out-202",
        code: "OUT-202",
        title: "Keynote Inquiry Reply Pack",
        kind: "email",
        status: "published",
        agentId: "coco",
        workflowId: "wf-mail-watcher-triage",
        workflowName: "Mail Watcher & Executive Triage",
        runId: "run_WF_MAIL_20270207_A",
        phaseId: "phase-asia-research",
        createdAt: "2027-02-06T01:00:00.000Z",
        updatedAt: "2027-02-07T04:10:00.000Z",
        publications: [
          publishedPublication(
            "email",
            "hello@workoptional.ai",
            "https://workoptional.ai/email/keynote-inquiry-reply-pack",
            "2027-02-07T03:00:00.000Z",
            { views: 2900, engagements: 188, clicks: 102, leads: 21 },
          ),
        ],
        artifact: emailArtifact(
          "Press and Event Producers <events@workoptional.ai>",
          "Thank you for the invitation to discuss The Ten Commandments for the AI Age",
          "San Eng is happy to explore keynote and podcast conversations.",
          "Hello,\n\nThank you for inviting San Eng. We are scheduling selected Asia keynote and podcast recordings this season. Please share your preferred dates, audience size, and format so the team can confirm availability.\n\nEducation, not investment advice.",
          "WorkOptional Events Team",
        ),
        savedAsset: savedAsset(
          "asset-out-202",
          "OUT-202 Keynote Reply Pack.eml",
          "Workflow · Mail Triage",
          "document",
          "message/rfc822",
        ),
        approvalMeta: {
          approvalId: "APR-2062",
          requestedAt: "2027-02-06T02:00:00.000Z",
          approverName: "Sonny",
          decidedAt: "2027-02-06T12:30:00.000Z",
          decidedBy: "Sonny",
        },
      },
      {
        id: "deliv-out-203",
        code: "OUT-203",
        title: "San Eng Asia Keynote Multi-Channel Post",
        kind: "post",
        status: "waiting_go",
        agentId: "inky",
        workflowId: "wf-book2-weekly-campaign",
        workflowName: "Book 2 Weekly Social Campaign",
        runId: "run_WF_WEEKLY_20270214_A",
        phaseId: "phase-asia-outreach",
        createdAt: "2027-02-14T02:00:00.000Z",
        updatedAt: "2027-02-14T02:15:00.000Z",
        publications: [publication("linkedin", "@saneng", "waiting_go")],
        artifact: postArtifact(
          "LinkedIn",
          "Booking keynote and podcast conversations for The Ten Commandments for the AI Age across Asia. Share your preferred dates and audience context for review. Education, not investment advice.",
          ["#WorkOptional", "#Keynote", "#Book2"],
          "LinkedIn keynote announcement awaiting Human GO.",
          "/demo/workoptional/san-bloomberg.jpg",
        ),
        savedAsset: savedAsset(
          "asset-out-203",
          "OUT-203 Asia Keynote Post.md",
          "Workflow · Weekly Social Campaign",
          "document",
          "text/markdown",
        ),
        approvalMeta: {
          approvalId: "APR-2063",
          requestedAt: "2027-02-14T02:20:00.000Z",
          approverName: "Sonny",
          revisionNote: "Awaiting Human GO before LinkedIn publish.",
        },
      },
      {
        id: "deliv-out-204",
        code: "OUT-204",
        title: "Bulk-Order Scoping Email for Asia Partners",
        kind: "email",
        status: "waiting_go",
        agentId: "cleo",
        workflowId: "wf-lead-convert-sales",
        workflowName: "Lead Convert & Bulk-Order Sales Pipeline",
        runId: "run_WF_SALES_20270214_A",
        phaseId: "phase-asia-outreach",
        createdAt: "2027-02-14T03:00:00.000Z",
        updatedAt: "2027-02-14T03:12:00.000Z",
        publications: [publication("email", "hello@workoptional.ai", "waiting_go")],
        artifact: emailArtifact(
          "Asia Partner Leads <partners@workoptional.ai>",
          "Scoping a bulk-order conversation for The Ten Commandments for the AI Age",
          "Share team size and delivery timing for a scoped proposal.",
          "Hello,\n\nThank you for your interest in bulk copies for your team. Share your preferred quantity range and delivery timeline so we can prepare a scoped proposal after internal review. No batch figures are quoted in this email.\n\nEducation, not investment advice.",
          "Cleo and the WorkOptional team",
        ),
        savedAsset: savedAsset(
          "asset-out-204",
          "OUT-204 Asia Bulk-Order Email.eml",
          "Workflow · Sales Pipeline",
          "document",
          "message/rfc822",
        ),
        approvalMeta: {
          approvalId: "APR-2064",
          requestedAt: "2027-02-14T03:15:00.000Z",
          approverName: "Sonny",
          revisionNote: "Compliance checks passed; awaiting Human GO.",
        },
      },
      {
        id: "deliv-out-205",
        code: "OUT-205",
        title: "Asia Partner Bulk-Order Announcement",
        kind: "post",
        status: "scheduled",
        agentId: "inky",
        workflowId: "wf-book2-weekly-campaign",
        workflowName: "Book 2 Weekly Social Campaign",
        runId: "run_WF_WEEKLY_20270216_A",
        phaseId: "phase-asia-outreach",
        createdAt: "2027-02-16T02:00:00.000Z",
        updatedAt: "2027-02-16T09:00:00.000Z",
        publications: [
          publication("facebook", "WorkOptional Page", "scheduled", {
            scheduledFor: "2027-02-25T10:00:00.000Z",
          }),
        ],
        artifact: postArtifact(
          "Facebook",
          "Planning a Book 2 learning session for your organization in Asia? Share your preferred format and quantity range to start a scoped bulk-order conversation. Education, not investment advice.",
          ["#WorkOptional", "#Book2", "#Asia"],
          "Scheduled Facebook partner announcement.",
          "/demo/workoptional/authors-meet.jpg",
        ),
        savedAsset: savedAsset(
          "asset-out-205",
          "OUT-205 Asia Bulk-Order Announcement.md",
          "Workflow · Weekly Social Campaign",
          "document",
          "text/markdown",
        ),
        approvalMeta: {
          approvalId: "APR-2065",
          requestedAt: "2027-02-16T03:00:00.000Z",
          approverName: "Sonny",
          decidedAt: "2027-02-16T08:30:00.000Z",
          decidedBy: "Sonny",
        },
      },
      {
        id: "deliv-out-206",
        code: "OUT-206",
        title: "Keynote Landing Page Update",
        kind: "doc",
        status: "scheduled",
        agentId: "inky",
        workflowId: "wf-website-fanpage-analyst",
        workflowName: "Website & Fanpage Growth Analyst",
        runId: "run_WF_WEBSITE_20270216_A",
        phaseId: "phase-asia-confirm",
        createdAt: "2027-02-16T04:00:00.000Z",
        updatedAt: "2027-02-16T09:20:00.000Z",
        publications: [
          publication("website", "workoptional.ai", "scheduled", {
            scheduledFor: "2027-02-27T08:00:00.000Z",
          }),
        ],
        artifact: scriptArtifact(
          "asia-keynote-landing.md",
          "# San Eng Asia Keynote & Podcast Conversations\n\nBook 2 arrives Feb 23, 2027. Invite San Eng for a keynote or podcast conversation on practical rules for the AI age.\n\nEducation, not investment advice.",
        ),
        savedAsset: savedAsset(
          "asset-out-206",
          "OUT-206 Keynote Landing Update.md",
          "Workflow · Website Audit",
          "document",
          "text/markdown",
        ),
        approvalMeta: {
          approvalId: "APR-2066",
          requestedAt: "2027-02-16T05:00:00.000Z",
          approverName: "Sonny",
          decidedAt: "2027-02-16T09:00:00.000Z",
          decidedBy: "Sonny",
        },
      },
    ],
    runs: [
      {
        id: "run_WF_STRATEGY_20270205_A",
        workflowId: "wf-market-strategy-leads",
        workflowName: "Market Research → GTM Strategy & ICP Lead Discovery",
        startedAt: "2027-02-04T02:00:00.000Z",
        durationSec: 264,
        status: "succeeded",
        triggeredBy: "Sonny",
        deliverableIds: ["deliv-out-201"],
        summary: "Produced Asia keynote and bulk-order target list with Cleo dossier.",
      },
      {
        id: "run_WF_MAIL_20270207_A",
        workflowId: "wf-mail-watcher-triage",
        workflowName: "Mail Watcher & Executive Triage",
        startedAt: "2027-02-06T01:00:00.000Z",
        durationSec: 96,
        status: "succeeded",
        triggeredBy: "Coco",
        deliverableIds: ["deliv-out-202"],
        summary: "Drafted grounded reply pack for keynote and press inquiries.",
      },
    ],
    funnel: {
      publishedOutputs: 2,
      totalReach: 21400,
      engagements: 1180,
      consentedLeads: 18,
      warmHandoffs: 3,
      preOrderConversions: 0,
    },
    scoutRecommendations: [
      {
        id: "rec-asia-press-outreach",
        title: "Send the keynote reply pack to the top five press contacts",
        rationale:
          "Press and podcast inquiries are trending up; a focused follow-up can fill the Asia speaking calendar.",
        impactLabel: "High · fills speaking slots",
        targetWorkflowId: "wf-mail-watcher-triage",
        status: "open",
      },
      {
        id: "rec-asia-bulk-email-go",
        title: "Approve the bulk-order scoping email before partner calls",
        rationale:
          "OUT-204 is waiting for Human GO and blocks the Asia partner follow-up sequence.",
        impactLabel: "Medium · unblocks partner follow-up",
        targetWorkflowId: "wf-lead-convert-sales",
        status: "open",
      },
    ],
    team: [
      {
        id: "tm-asia-sonny",
        name: "Sonny",
        email: "sonny@workoptional.ai",
        role: "owner",
        status: "active",
        notifyOn: [...DEFAULT_NOTIFY_ON],
      },
      {
        id: "tm-asia-elena",
        name: "Elena Tran",
        email: "elena@workoptional.ai",
        role: "approver",
        status: "active",
        notifyOn: ["waiting_go", "health_drop"],
      },
      {
        id: "tm-asia-saneng",
        name: "San Eng",
        email: "san@workoptional.ai",
        role: "follower",
        status: "active",
        notifyOn: ["phase_change", "published"],
      },
    ],
    briefOverride: {
      angle: "Pair Asia keynote availability with a clear bulk-order conversation path.",
      targetAudience: "Event producers, podcast hosts, and team learning leaders across Asia.",
      primaryOffer: "Invite San Eng for a Book 2 keynote or podcast conversation.",
      keyMessages: [
        "Education, not investment advice.",
        "Ten rules that stay useful as AI tools change.",
        "No batch figures until a scoped proposal is approved.",
      ],
    },
    updatedAt: "2027-02-16T09:30:00.000Z",
  }
}

function seedWebsiteSprint(): CampaignDetailRecord {
  return {
    campaignId: "camp-website-fanpage-sprint",
    startDateIso: "2027-01-12",
    totalDays: 35,
    currentDay: 12,
    phases: [
      { id: "phase-sprint-audit", name: "Audit & Quick Wins", startDay: 0, endDay: 10, status: "done" },
      { id: "phase-sprint-fixes", name: "Conversion Fix Sprint", startDay: 10, endDay: 24, status: "active" },
      { id: "phase-sprint-review", name: "Review & Optimize", startDay: 24, endDay: 35, status: "upcoming" },
    ],
    ganttTasks: [
      {
        code: "WFS-01",
        title: "Audit website and Facebook Page growth signals",
        agentId: "scout",
        phaseId: "phase-sprint-audit",
        channel: "strategy",
        plannedStartDay: 0,
        plannedEndDay: 4,
        actualStartDay: 0,
        actualEndDay: 4,
        status: "done",
        daysLate: 0,
        deps: [],
        deliverableId: "deliv-out-301",
        workflowId: "wf-website-fanpage-analyst",
      },
      {
        code: "WFS-02",
        title: "Build Fanpage FAQ auto-reply library",
        agentId: "coco",
        phaseId: "phase-sprint-audit",
        channel: "facebook",
        plannedStartDay: 2,
        plannedEndDay: 6,
        actualStartDay: 2,
        actualEndDay: 6,
        status: "done",
        daysLate: 0,
        deps: ["WFS-01"],
        deliverableId: "deliv-out-302",
        workflowId: "wf-fanpage-comment-guard",
      },
      {
        code: "WFS-03",
        title: "Refresh public Website FAQ answers",
        agentId: "inky",
        phaseId: "phase-sprint-audit",
        channel: "website",
        plannedStartDay: 3,
        plannedEndDay: 8,
        actualStartDay: 3,
        actualEndDay: 8,
        status: "done",
        daysLate: 0,
        deps: ["WFS-01"],
        deliverableId: "deliv-out-303",
        workflowId: "wf-website-fanpage-analyst",
      },
      {
        code: "WFS-04",
        title: "Schedule Comments-to-Leads FAQ carousel",
        agentId: "inky",
        phaseId: "phase-sprint-fixes",
        channel: "facebook",
        plannedStartDay: 10,
        plannedEndDay: 14,
        actualStartDay: null,
        actualEndDay: null,
        status: "not_started",
        daysLate: 0,
        deps: ["WFS-02"],
        deliverableId: "deliv-out-304",
        workflowId: "wf-fanpage-comment-guard",
      },
      {
        code: "WFS-05",
        title: "Schedule Chapter 1 giveaway landing refresh",
        agentId: "inky",
        phaseId: "phase-sprint-fixes",
        channel: "website",
        plannedStartDay: 12,
        plannedEndDay: 16,
        actualStartDay: null,
        actualEndDay: null,
        status: "not_started",
        daysLate: 0,
        deps: ["WFS-03"],
        deliverableId: "deliv-out-305",
        workflowId: "wf-website-fanpage-analyst",
      },
    ],
    goals: [
      {
        id: "goal-sprint-faq-sessions",
        title: "Website FAQ Sessions",
        category: "engagement",
        unit: "views",
        current: 12800,
        target: 20000,
        sourceLabel: "Website Analytics",
        trendDelta: "+1860 this week",
        paceStatus: "on_track",
      },
      {
        id: "goal-sprint-launch-signups",
        title: "Launch List Signups",
        category: "acquisition",
        unit: "leads",
        current: 310,
        target: 600,
        sourceLabel: "Project Leads",
        trendDelta: "+48 this week",
        paceStatus: "on_track",
      },
      {
        id: "goal-sprint-auto-replies",
        title: "FAQ Auto-Replies Resolved",
        category: "conversion",
        unit: "replies",
        current: 86,
        target: 120,
        sourceLabel: "Coco Inbox",
        trendDelta: "+22 this week",
        paceStatus: "ahead",
      },
    ],
    deliverables: [
      {
        id: "deliv-out-301",
        code: "OUT-301",
        title: "Website SEO & AI Answer Fixes",
        kind: "doc",
        status: "published",
        agentId: "scout",
        workflowId: "wf-website-fanpage-analyst",
        workflowName: "Website & Fanpage Growth Analyst",
        runId: "run_WF_WEBSITE_20270116_A",
        phaseId: "phase-sprint-audit",
        createdAt: "2027-01-14T02:00:00.000Z",
        updatedAt: "2027-01-16T08:30:00.000Z",
        publications: [
          publishedPublication(
            "website",
            "workoptional.ai",
            "https://workoptional.ai/book2/faq-answer-fixes",
            "2027-01-16T08:00:00.000Z",
            { views: 11200, engagements: 520, clicks: 340, leads: 90 },
          ),
        ],
        artifact: scriptArtifact(
          "website-seo-ai-answer-fixes.md",
          "# Website SEO & AI Answer Fixes\n\nRewrite the top five FAQ answers with question-first summaries.\nAdd concise rule summaries for AI answer engines.\nLink every educational post to a matching FAQ.\n\nEducation, not investment advice.",
        ),
        savedAsset: savedAsset(
          "asset-out-301",
          "OUT-301 Website SEO Fixes.md",
          "Workflow · Website Audit",
          "document",
          "text/markdown",
        ),
        approvalMeta: {
          approvalId: "APR-2071",
          requestedAt: "2027-01-15T03:00:00.000Z",
          approverName: "Sonny",
          decidedAt: "2027-01-15T15:00:00.000Z",
          decidedBy: "Sonny",
        },
      },
      {
        id: "deliv-out-302",
        code: "OUT-302",
        title: "Fanpage FAQ Auto-Reply Library",
        kind: "post",
        status: "published",
        agentId: "coco",
        workflowId: "wf-fanpage-comment-guard",
        workflowName: "Fanpage Comment & DM Guard",
        runId: "run_WF_GUARD_20270117_A",
        phaseId: "phase-sprint-audit",
        createdAt: "2027-01-16T02:00:00.000Z",
        updatedAt: "2027-01-17T10:15:00.000Z",
        publications: [
          publishedPublication(
            "facebook",
            "WorkOptional Page",
            "https://www.facebook.com/workoptional/posts/faq-auto-reply-library",
            "2027-01-17T09:30:00.000Z",
            { views: 9600, engagements: 780, clicks: 220, leads: 84 },
          ),
        ],
        artifact: postArtifact(
          "Facebook Page",
          "Answers to the questions readers ask most: How do I get started with WorkOptional? When does Book 2 release? How do I request the Chapter 1 giveaway? Reply here and Coco will share the public FAQ answer. Education, not investment advice.",
          ["#WorkOptional", "#FAQ", "#Book2"],
          "Approved public FAQ reply library for Page comments.",
          "/demo/workoptional/wo-campaign-01-inside-woagentos.jpg",
        ),
        savedAsset: savedAsset(
          "asset-out-302",
          "OUT-302 Fanpage FAQ Library.md",
          "Workflow · Channel Guard",
          "document",
          "text/markdown",
        ),
        approvalMeta: {
          approvalId: "APR-2072",
          requestedAt: "2027-01-16T03:00:00.000Z",
          approverName: "Sonny",
          decidedAt: "2027-01-16T11:00:00.000Z",
          decidedBy: "Sonny",
        },
      },
      {
        id: "deliv-out-303",
        code: "OUT-303",
        title: "Website FAQ Page Refresh",
        kind: "doc",
        status: "published",
        agentId: "inky",
        workflowId: "wf-website-fanpage-analyst",
        workflowName: "Website & Fanpage Growth Analyst",
        runId: "run_WF_WEBSITE_20270119_A",
        phaseId: "phase-sprint-audit",
        createdAt: "2027-01-18T02:00:00.000Z",
        updatedAt: "2027-01-19T09:10:00.000Z",
        publications: [
          publishedPublication(
            "website",
            "workoptional.ai",
            "https://workoptional.ai/book2/faq",
            "2027-01-19T08:30:00.000Z",
            { views: 6800, engagements: 240, clicks: 195, leads: 63 },
          ),
        ],
        artifact: scriptArtifact(
          "website-faq-refresh.md",
          "# WorkOptional Book 2 FAQ\n\nIs Book 2 useful for small teams? Yes, the rules apply to operators, consultants, and learning groups.\nHow do I get Chapter 1? Join the giveaway list on the website.\nEducation, not investment advice.",
        ),
        savedAsset: savedAsset(
          "asset-out-303",
          "OUT-303 Website FAQ Refresh.md",
          "Workflow · Website Audit",
          "document",
          "text/markdown",
        ),
        approvalMeta: {
          approvalId: "APR-2073",
          requestedAt: "2027-01-18T03:00:00.000Z",
          approverName: "Sonny",
          decidedAt: "2027-01-18T16:00:00.000Z",
          decidedBy: "Sonny",
        },
      },
      {
        id: "deliv-out-304",
        code: "OUT-304",
        title: "Comments-to-Leads FAQ Carousel",
        kind: "carousel",
        status: "scheduled",
        agentId: "inky",
        workflowId: "wf-fanpage-comment-guard",
        workflowName: "Fanpage Comment & DM Guard",
        runId: "run_WF_GUARD_20270124_A",
        phaseId: "phase-sprint-fixes",
        createdAt: "2027-01-24T02:00:00.000Z",
        updatedAt: "2027-01-24T09:00:00.000Z",
        publications: [
          publication("facebook", "WorkOptional Page", "scheduled", {
            scheduledFor: "2027-01-30T09:00:00.000Z",
          }),
        ],
        artifact: imageArtifact(
          "comments-to-leads-faq-carousel.png",
          "1080x1350",
          "Five-slide carousel showing how reader comments become public FAQ answers.",
          "From comments to clarity: the questions readers ask most.",
          "#0B3B60",
          "/demo/workoptional/crew-ikicrew.jpg",
        ),
        savedAsset: savedAsset(
          "asset-out-304",
          "OUT-304 Comments-to-Leads Carousel.png",
          "Workflow · Channel Guard",
          "media",
          "image/png",
        ),
        approvalMeta: {
          approvalId: "APR-2074",
          requestedAt: "2027-01-24T03:00:00.000Z",
          approverName: "Sonny",
          decidedAt: "2027-01-24T08:40:00.000Z",
          decidedBy: "Sonny",
        },
      },
      {
        id: "deliv-out-305",
        code: "OUT-305",
        title: "Chapter 1 Giveaway Landing Refresh",
        kind: "post",
        status: "scheduled",
        agentId: "inky",
        workflowId: "wf-website-fanpage-analyst",
        workflowName: "Website & Fanpage Growth Analyst",
        runId: "run_WF_WEBSITE_20270126_A",
        phaseId: "phase-sprint-fixes",
        createdAt: "2027-01-26T02:00:00.000Z",
        updatedAt: "2027-01-26T09:00:00.000Z",
        publications: [
          publication("website", "workoptional.ai", "scheduled", {
            scheduledFor: "2027-02-01T08:00:00.000Z",
          }),
        ],
        artifact: postArtifact(
          "Website",
          "Get Chapter 1 of The Ten Commandments for the AI Age free when you join the Book 2 launch list. Start with the human problem, then choose your AI tool. Education, not investment advice.",
          ["#WorkOptional", "#Chapter1", "#Book2"],
          "Giveaway landing page copy block scheduled for website refresh.",
          "/demo/workoptional/book2-early-reader.jpg",
        ),
        savedAsset: savedAsset(
          "asset-out-305",
          "OUT-305 Giveaway Landing Refresh.md",
          "Workflow · Website Audit",
          "document",
          "text/markdown",
        ),
        approvalMeta: {
          approvalId: "APR-2075",
          requestedAt: "2027-01-26T03:00:00.000Z",
          approverName: "Sonny",
          decidedAt: "2027-01-26T08:30:00.000Z",
          decidedBy: "Sonny",
        },
      },
    ],
    runs: [
      {
        id: "run_WF_WEBSITE_20270116_A",
        workflowId: "wf-website-fanpage-analyst",
        workflowName: "Website & Fanpage Growth Analyst",
        startedAt: "2027-01-14T02:00:00.000Z",
        durationSec: 186,
        status: "succeeded",
        triggeredBy: "Sonny",
        deliverableIds: ["deliv-out-301"],
        summary: "Completed website and Fanpage audit with brand consistency score.",
      },
      {
        id: "run_WF_GUARD_20270117_A",
        workflowId: "wf-fanpage-comment-guard",
        workflowName: "Fanpage Comment & DM Guard",
        startedAt: "2027-01-16T02:00:00.000Z",
        durationSec: 88,
        status: "succeeded",
        triggeredBy: "Coco",
        deliverableIds: ["deliv-out-302"],
        summary: "Published approved public FAQ auto-reply library.",
      },
    ],
    funnel: {
      publishedOutputs: 3,
      totalReach: 27600,
      engagements: 1540,
      consentedLeads: 310,
      warmHandoffs: 4,
      preOrderConversions: 48,
    },
    scoutRecommendations: [
      {
        id: "rec-sprint-faq-carousel",
        title: "Publish the FAQ carousel on Thursday morning",
        rationale:
          "Weekday morning carousel posts earned higher saves and comment questions over the last two weeks.",
        impactLabel: "Medium · engagement lift",
        targetWorkflowId: "wf-fanpage-comment-guard",
        status: "open",
      },
      {
        id: "rec-sprint-chapter-landing",
        title: "Keep the Chapter 1 giveaway block above the fold",
        rationale:
          "Landing signups are pacing ahead; keeping the giveaway offer visible should protect conversion.",
        impactLabel: "High · protects signup pace",
        targetWorkflowId: "wf-website-fanpage-analyst",
        status: "open",
      },
    ],
    team: [
      {
        id: "tm-sprint-sonny",
        name: "Sonny",
        email: "sonny@workoptional.ai",
        role: "owner",
        status: "active",
        notifyOn: [...DEFAULT_NOTIFY_ON],
      },
      {
        id: "tm-sprint-elena",
        name: "Elena Tran",
        email: "elena@workoptional.ai",
        role: "approver",
        status: "active",
        notifyOn: ["waiting_go", "health_drop"],
      },
      {
        id: "tm-sprint-san",
        name: "San Eng",
        email: "san@workoptional.ai",
        role: "follower",
        status: "active",
        notifyOn: ["phase_change", "published"],
      },
    ],
    briefOverride: {
      angle: "Turn website and Fanpage reader questions into clear public answers and launch-list signups.",
      targetAudience: "Website visitors, Facebook Page commenters, and returning Book 2 readers.",
      primaryOffer: "Join the Book 2 launch list and claim the Chapter 1 giveaway preview.",
      keyMessages: [
        "Education, not investment advice.",
        "Public Website Brain answers only; no internal project notes.",
        "Every FAQ answer ends with one clear next step.",
      ],
    },
    updatedAt: "2027-01-26T09:30:00.000Z",
  }
}

function seedDailyAiTrendPosts(): CampaignDetailRecord {
  const deliverables: CampaignDeliverable[] = [
    {
      id: "deliv-trd-01",
      code: "TRD-01",
      title: "Your AI stack is not the problem. Your workflow is.",
      kind: "post",
      status: "published",
      agentId: "inky",
      workflowId: "wf-daily-trend-20-posts",
      workflowName: "Daily AI Trend Radar -> 20-Post Content Factory",
      runId: "run_WF_TREND_20270125_A",
      phaseId: "trd-phase-daily",
      createdAt: "2027-01-25T07:30:00.000Z",
      updatedAt: "2027-01-25T09:05:00.000Z",
      publications: [
        publishedPublication(
          "linkedin",
          "@saneng",
          "https://www.linkedin.com/posts/saneng-trd-01-workflow-problem",
          "2027-01-25T08:30:00.000Z",
          { views: 6420, engagements: 482, clicks: 214, leads: 29 },
        ),
        publishedPublication(
          "facebook",
          "WorkOptional Page",
          "https://www.facebook.com/workoptional/posts/trd-01-workflow-problem",
          "2027-01-25T09:00:00.000Z",
          { views: 5180, engagements: 344, clicks: 132, leads: 18 },
        ),
      ],
      artifact: postArtifact(
        "LinkedIn, Facebook",
        "Most teams add another AI tool before they write down the problem. Commandment #1 in The Ten Commandments for the AI Age starts with the human problem first. Education, not investment advice.",
        ["#WorkOptional", "#Book2", "#AIWorkflow"],
        "WorkOptional Studio visual: Inside WO Agent OS.",
        "/demo/workoptional/wo-campaign-01-inside-woagentos.jpg",
      ),
      savedAsset: savedAsset(
        "asset-trd-01",
        "TRD-01 AI Workflow Problem Post.md",
        "Workflow · Daily AI Trend Factory",
        "document",
        "text/markdown",
      ),
      approvalMeta: {
        approvalId: "APR-TRD-01",
        requestedAt: "2027-01-25T07:45:00.000Z",
        approverName: "Sonny",
        decidedAt: "2027-01-25T08:10:00.000Z",
        decidedBy: "Sonny",
      },
    },
    {
      id: "deliv-trd-02",
      code: "TRD-02",
      title: "Three questions before you trust an AI case study",
      kind: "post",
      status: "published",
      agentId: "inky",
      workflowId: "wf-daily-trend-20-posts",
      workflowName: "Daily AI Trend Radar -> 20-Post Content Factory",
      runId: "run_WF_TREND_20270125_A",
      phaseId: "trd-phase-daily",
      createdAt: "2027-01-25T07:35:00.000Z",
      updatedAt: "2027-01-25T11:30:00.000Z",
      publications: [
        publishedPublication(
          "linkedin",
          "@saneng",
          "https://www.linkedin.com/posts/saneng-trd-02-ai-case-studies",
          "2027-01-25T11:00:00.000Z",
          { views: 4890, engagements: 356, clicks: 175, leads: 21 },
        ),
        publishedPublication(
          "website",
          "workoptional.ai",
          "https://workoptional.ai/book2/trd-02-ai-case-studies",
          "2027-01-25T11:30:00.000Z",
          { views: 2140, engagements: 112, clicks: 94, leads: 16 },
        ),
      ],
      artifact: postArtifact(
        "LinkedIn, Website",
        "A polished AI case study can still be a press release with charts. Ask who changed behavior, what stopped, and what survives a model switch. Education, not investment advice.",
        ["#WorkOptional", "#AICaseStudies", "#Book2"],
        "WorkOptional editorial art: Source Check.",
        "/demo/workoptional/art-source-check.jpg",
      ),
      savedAsset: savedAsset(
        "asset-trd-02",
        "TRD-02 AI Case Study Checklist.md",
        "Workflow · Daily AI Trend Factory",
        "document",
        "text/markdown",
      ),
      approvalMeta: {
        approvalId: "APR-TRD-02",
        requestedAt: "2027-01-25T07:50:00.000Z",
        approverName: "Sonny",
        decidedAt: "2027-01-25T08:15:00.000Z",
        decidedBy: "Sonny",
      },
    },
    {
      id: "deliv-trd-03",
      code: "TRD-03",
      title: "Why small AI literacy cohorts beat one-off workshops",
      kind: "carousel",
      status: "scheduled",
      agentId: "milo",
      workflowId: "wf-daily-trend-20-posts",
      workflowName: "Daily AI Trend Radar -> 20-Post Content Factory",
      runId: "run_WF_TREND_20270126_A",
      phaseId: "trd-phase-daily",
      createdAt: "2027-01-26T07:20:00.000Z",
      updatedAt: "2027-01-26T08:40:00.000Z",
      publications: [
        publication("linkedin", "@saneng", "scheduled", {
          scheduledFor: "2027-01-27T09:00:00.000Z",
        }),
        publication("facebook", "WorkOptional Page", "scheduled", {
          scheduledFor: "2027-01-27T12:00:00.000Z",
        }),
      ],
      artifact: postArtifact(
        "LinkedIn, Facebook",
        "Small reading cohorts retain far more than 2-hour slide decks. Share Chapter 1 of Book 2 with five peers and review one real workflow per week. Education, not investment advice.",
        ["#WorkOptional", "#AILiteracy", "#Book2"],
        "WorkOptional Studio visual: A Day with IkiCrew.",
        "/demo/workoptional/wo-campaign-08-a-day-with-ikicrew.jpg",
      ),
      savedAsset: savedAsset(
        "asset-trd-03",
        "TRD-03 AI Literacy Cohorts Carousel.md",
        "Workflow · Daily AI Trend Factory",
        "document",
        "text/markdown",
      ),
      approvalMeta: {
        approvalId: "APR-TRD-03",
        requestedAt: "2027-01-26T07:40:00.000Z",
        approverName: "Sonny",
        decidedAt: "2027-01-26T08:30:00.000Z",
        decidedBy: "Sonny",
      },
    },
    {
      id: "deliv-trd-04",
      code: "TRD-04",
      title: "9:16 Reel: Calm editorial design after AI clutter",
      kind: "video",
      status: "waiting_go",
      agentId: "inky",
      workflowId: "wf-daily-trend-20-posts",
      workflowName: "Daily AI Trend Radar -> 20-Post Content Factory",
      runId: "run_WF_TREND_20270126_A",
      phaseId: "trd-phase-daily",
      createdAt: "2027-01-26T07:45:00.000Z",
      updatedAt: "2027-01-26T08:50:00.000Z",
      publications: [
        publication("facebook", "WorkOptional Page", "waiting_go"),
        publication("linkedin", "@saneng", "waiting_go"),
      ],
      artifact: videoArtifact(
        "trd-04-calm-editorial-9x16.mp4",
        "0:52",
        "9:16",
        "Audiences skip noisy AI feeds. Commandment #4: Design for attention, not noise.",
        [
          "0-3s Hook: Close-up of calm paper notebook on navy desk.",
          "3-10s Interrupt: Cut from cluttered dashboards to one clear rule card.",
          "10-32s Proof: Book 2 Feb 23, 2027 launch principles by San Eng, Dr. Felix Arndt, and Alvin Foo.",
          "32-48s Rule: Remove two widgets before adding a new prompt.",
          "48-52s CTA: Read Chapter 1 free at workoptional.ai. Education, not investment advice.",
        ],
        "## 9:16 Script\n\nHook: Your audience does not want louder AI visuals. They want one calm rule they can trust today.",
        "/demo/workoptional/book2-reading-desk.jpg",
      ),
      savedAsset: savedAsset(
        "asset-trd-04",
        "TRD-04 Calm Editorial 9x16 Script.md",
        "Workflow · Daily AI Trend Factory",
        "media",
        "video/mp4",
      ),
      approvalMeta: {
        approvalId: "APR-TRD-04",
        requestedAt: "2027-01-26T08:50:00.000Z",
        approverName: "Sonny",
      },
    },
    {
      id: "deliv-trd-05",
      code: "TRD-05",
      title: "Newsletter Digest: 4 AI Trends Mapped to Book 2",
      kind: "email",
      status: "waiting_go",
      agentId: "coco",
      workflowId: "wf-daily-trend-20-posts",
      workflowName: "Daily AI Trend Radar -> 20-Post Content Factory",
      runId: "run_WF_TREND_20270126_A",
      phaseId: "trd-phase-daily",
      createdAt: "2027-01-26T08:00:00.000Z",
      updatedAt: "2027-01-26T09:00:00.000Z",
      publications: [
        publication("email", "WorkOptional Launch List", "waiting_go"),
        publication("website", "workoptional.ai", "waiting_go"),
      ],
      artifact: emailArtifact(
        "WorkOptional Launch Subscribers",
        "4 AI shifts worth your attention before Feb 23",
        "A calm weekly briefing from San Eng, Dr. Felix Arndt, and Alvin Foo.",
        "This week we scanned four recurring questions from readers: workflow overload, case-study skepticism, small AI literacy cohorts, and calm editorial interfaces.\n\nEach maps directly to a rule in The Ten Commandments for the AI Age (launching Feb 23, 2027). Education, not investment advice.",
        "San Eng · WorkOptional.ai",
      ),
      savedAsset: savedAsset(
        "asset-trd-05",
        "TRD-05 Daily Trend Digest Email.md",
        "Workflow · Daily AI Trend Factory",
        "document",
        "text/markdown",
      ),
      approvalMeta: {
        approvalId: "APR-TRD-05",
        requestedAt: "2027-01-26T09:00:00.000Z",
        approverName: "Sonny",
      },
    },
  ]

  return {
    campaignId: "camp-daily-ai-trend-posts",
    startDateIso: "2027-01-05T00:00:00.000Z",
    totalDays: 56,
    currentDay: 22,
    phases: [
      { id: "trd-phase-setup", name: "Trend Radar Setup", startDay: 1, endDay: 7, status: "done" },
      { id: "trd-phase-daily", name: "Daily 5-Post Engine", startDay: 8, endDay: 42, status: "active" },
      { id: "trd-phase-launch", name: "Launch Week Amplification", startDay: 43, endDay: 56, status: "upcoming" },
    ],
    ganttTasks: [
      {
        code: "TRD-T1",
        title: "Calibrate Scout AI Trend-to-Product Bridge",
        agentId: "scout",
        phaseId: "trd-phase-setup",
        channel: "strategy",
        plannedStartDay: 1,
        plannedEndDay: 5,
        actualStartDay: 1,
        actualEndDay: 4,
        status: "done",
        daysLate: 0,
        deps: [],
        workflowId: "wf-daily-trend-20-posts",
      },
      {
        code: "TRD-T2",
        title: "Daily 08:00 AI Trend Radar -> 20-Post Factory",
        agentId: "inky",
        phaseId: "trd-phase-daily",
        channel: "linkedin",
        plannedStartDay: 8,
        plannedEndDay: 56,
        actualStartDay: 8,
        actualEndDay: null,
        status: "running",
        daysLate: 0,
        standing: true,
        deps: ["TRD-T1"],
        deliverableId: "deliv-trd-01",
        workflowId: "wf-daily-trend-20-posts",
      },
      {
        code: "TRD-T3",
        title: "Publish Daily LinkedIn + Facebook Trend Pack",
        agentId: "inky",
        phaseId: "trd-phase-daily",
        channel: "facebook",
        plannedStartDay: 15,
        plannedEndDay: 22,
        actualStartDay: 15,
        actualEndDay: 21,
        status: "done",
        daysLate: 0,
        deps: ["TRD-T2"],
        deliverableId: "deliv-trd-02",
        workflowId: "wf-daily-trend-20-posts",
      },
      {
        code: "TRD-T4",
        title: "Generate OpenAI Editorial Visuals & 9:16 Reel",
        agentId: "milo",
        phaseId: "trd-phase-daily",
        channel: "video",
        plannedStartDay: 20,
        plannedEndDay: 25,
        actualStartDay: 20,
        actualEndDay: null,
        status: "waiting_go",
        daysLate: 0,
        deps: ["TRD-T2"],
        deliverableId: "deliv-trd-04",
        workflowId: "wf-daily-trend-20-posts",
      },
      {
        code: "TRD-T5",
        title: "Send Weekly Trend Digest to Launch List",
        agentId: "coco",
        phaseId: "trd-phase-daily",
        channel: "email",
        plannedStartDay: 21,
        plannedEndDay: 24,
        actualStartDay: 21,
        actualEndDay: null,
        status: "waiting_go",
        daysLate: 0,
        deps: ["TRD-T3"],
        deliverableId: "deliv-trd-05",
        workflowId: "wf-daily-trend-20-posts",
      },
      {
        code: "TRD-T6",
        title: "Launch Week High-Frequency Book 2 Recap",
        agentId: "ollie",
        phaseId: "trd-phase-launch",
        channel: "website",
        plannedStartDay: 43,
        plannedEndDay: 52,
        actualStartDay: null,
        actualEndDay: null,
        status: "not_started",
        daysLate: 0,
        deps: ["TRD-T4", "TRD-T5"],
        workflowId: "wf-daily-ops-optimizer",
      },
    ],
    goals: [
      {
        id: "goal-daily-trend-posts",
        title: "Daily Published Trend Posts",
        category: "output",
        unit: "posts/day",
        current: 3,
        target: 5,
        sourceLabel: "Trend Content Factory",
        trendDelta: "+1 vs yesterday",
        paceStatus: "on_track",
      },
      {
        id: "goal-weekly-multi-posts",
        title: "Weekly Multi-Platform Posts",
        category: "output",
        unit: "posts/week",
        current: 22,
        target: 35,
        sourceLabel: "Outputs Hub",
        trendDelta: "+6 this week",
        paceStatus: "on_track",
      },
      {
        id: "goal-anti-slop-qa",
        title: "Brand & Anti-Slop QA Pass Rate",
        category: "engagement",
        unit: "%",
        current: 96,
        target: 90,
        sourceLabel: "Vero Quality Gate",
        trendDelta: "+3% vs baseline",
        paceStatus: "ahead",
      },
      {
        id: "goal-trend-consented-leads",
        title: "Trend-Driven Consented Leads",
        category: "acquisition",
        unit: "leads",
        current: 84,
        target: 200,
        sourceLabel: "Project Leads",
        trendDelta: "+19 this week",
        paceStatus: "on_track",
      },
    ],
    deliverables,
    runs: [
      {
        id: "run_WF_TREND_20270125_A",
        workflowId: "wf-daily-trend-20-posts",
        workflowName: "Daily AI Trend Radar -> 20-Post Content Factory",
        startedAt: "2027-01-25T07:00:00.000Z",
        durationSec: 64,
        status: "succeeded",
        triggeredBy: "Daily 08:00 ICT Schedule",
        deliverableIds: ["deliv-trd-01", "deliv-trd-02"],
        summary: "Synthesized 4 AI trends into 20 posts; selected top 5 for daily campaign publishing.",
      },
      {
        id: "run_WF_TREND_20270126_A",
        workflowId: "wf-daily-trend-20-posts",
        workflowName: "Daily AI Trend Radar -> 20-Post Content Factory",
        startedAt: "2027-01-26T07:00:00.000Z",
        durationSec: 71,
        status: "waiting_go",
        triggeredBy: "Sonny",
        deliverableIds: ["deliv-trd-03", "deliv-trd-04", "deliv-trd-05"],
        summary: "Generated 20 fresh multi-platform posts with Vero QA average 95/100; 2 awaiting GO.",
      },
    ],
    funnel: {
      publishedOutputs: 2,
      totalReach: 18630,
      engagements: 1294,
      consentedLeads: 84,
      warmHandoffs: 14,
      preOrderConversions: 9,
    },
    scoutRecommendations: [
      {
        id: "rec-trd-1",
        title: "Promote 2 LinkedIn contrarian posts into 9:16 Reels",
        rationale:
          "TRD-01 earned 7.5% engagement on LinkedIn; converting the hook into a 45-second vertical video expands top-of-funnel reach.",
        impactLabel: "+18% weekly reach",
        targetWorkflowId: "wf-daily-trend-20-posts",
        status: "open",
      },
      {
        id: "rec-trd-2",
        title: "Lock 09:00 and 14:00 ICT slots to hit 5 posts/day",
        rationale:
          "Approving TRD-04 and TRD-05 before noon keeps today's cadence at 5/5 daily published trend posts.",
        impactLabel: "5/5 daily goal",
        targetWorkflowId: "wf-daily-ops-optimizer",
        status: "open",
      },
    ],
    team: [
      {
        id: "tm-trd-sonny",
        name: "Sonny",
        email: "sonny@workoptional.ai",
        role: "owner",
        status: "active",
        notifyOn: [...DEFAULT_NOTIFY_ON],
      },
      {
        id: "tm-trd-linh",
        name: "Linh Pham",
        email: "linh@workoptional.ai",
        role: "approver",
        status: "active",
        notifyOn: ["waiting_go", "published"],
      },
      {
        id: "tm-trd-san",
        name: "San Eng",
        email: "san@workoptional.ai",
        role: "follower",
        status: "active",
        notifyOn: ["phase_change", "published"],
      },
    ],
    briefOverride: {
      angle: "Turn daily AI news noise into calm, practical Book 2 rules — 5 published posts every day.",
      targetAudience: "Operators, founders, and team leads evaluating AI workflows in 2027.",
      primaryOffer: "Free Chapter 1 preview and Feb 23, 2027 pre-order for The Ten Commandments for the AI Age.",
      keyMessages: [
        "Start with the human problem before adding another AI tool.",
        "Education, not investment advice.",
        "Zero robotic AI cliches; every post includes a concrete operator example.",
      ],
    },
    updatedAt: "2027-01-26T09:00:00.000Z",
  }
}

export function createDefaultCampaignDetailState(): CampaignDetailState {
  return {
    byCampaignId: {
      "camp-preorder-launch": seedPreorderLaunch(),
      "camp-asia-keynote-bulk": seedAsiaKeynote(),
      "camp-website-fanpage-sprint": seedWebsiteSprint(),
      "camp-daily-ai-trend-posts": seedDailyAiTrendPosts(),
    },
  }
}

/* -------------------------------------------------------------------------- */
/* Store core                                                                 */
/* -------------------------------------------------------------------------- */

function normalizeStoredState(raw: unknown): CampaignDetailState | null {
  if (!raw || typeof raw !== "object") return null
  const rec = raw as Record<string, unknown>
  if (!rec.byCampaignId || typeof rec.byCampaignId !== "object") return null
  return clone({ byCampaignId: rec.byCampaignId as Record<string, CampaignDetailRecord> })
}

export function getCampaignDetailState(orgSlug: string, projectId: string): CampaignDetailState {
  const key = storageKey(orgSlug, projectId)
  knownKeys.add(key)
  const cached = cache.get(key)
  if (cached) return cached

  const raw = readStorage(key)
  let loaded: CampaignDetailState | null = null
  if (raw) {
    try {
      loaded = normalizeStoredState(JSON.parse(raw) as unknown)
    } catch {
      loaded = null
    }
  }
  const state = loaded ?? createDefaultCampaignDetailState()
  if (loaded && orgSlug === "workoptional-ai") {
    for (const detail of Object.values(state.byCampaignId)) {
      for (const member of detail.team ?? []) {
        if (/^(Scout|Ollie|Inky|Coco|Cleo|Bea|Zip)$/i.test(member.name)) {
          member.name = "San Eng"
          member.email = "san@workoptional.ai"
        }
      }
    }
  }
  const demo = rehearsalCampaign(orgSlug, projectId)
  if (demo && !state.byCampaignId[demo.campaign.id] &&
      getProjectCampaignsState(orgSlug, projectId).campaigns.some(c =>
        c.id === demo.campaign.id && c.sourceTurn === demo.campaign.sourceTurn)) {
    const detail = defaultDetailForCampaign(demo.campaign)
    applyChatPlan(detail, demo.campaign, demo.source)
    detail.goals[0].sourceLabel = "Rehearsal · sample data"
    for (const post of detail.deliverables) {
      if (post.artifact.kind === "post") {
        post.artifact.previewUrl = post.publications[0].channel === "linkedin"
          ? "/demo/book2/human-review.jpg" : "/demo/book2/moonlit-launch.jpg"
      }
    }
    state.byCampaignId[demo.campaign.id] = detail
  }
  cache.set(key, state)
  return state
}

/** Stable empty snapshot for SSR / hydration. */
export function getServerCampaignDetailState(): CampaignDetailState {
  return SERVER_EMPTY_STATE
}

export function subscribeCampaignDetail(
  orgSlug: string,
  projectId: string,
  listener: () => void,
): () => void {
  const key = storageKey(orgSlug, projectId)
  knownKeys.add(key)
  let set = listeners.get(key)
  if (!set) {
    set = new Set()
    listeners.set(key, set)
  }
  set.add(listener)
  return () => {
    const current = listeners.get(key)
    if (!current) return
    current.delete(listener)
    if (current.size === 0) listeners.delete(key)
  }
}

function commitDetailState(
  orgSlug: string,
  projectId: string,
  next: CampaignDetailState,
): void {
  const key = storageKey(orgSlug, projectId)
  knownKeys.add(key)
  cache.set(key, next)
  writeStorage(key, JSON.stringify(next))
  const set = listeners.get(key)
  if (!set) return
  for (const listener of [...set]) {
    try {
      listener()
    } catch {
      // One broken subscriber must not block others.
    }
  }
}

/** useSyncExternalStore-compatible hook (SSR-safe). */
export function useCampaignDetailStore(orgSlug: string, projectId: string): CampaignDetailState {
  return React.useSyncExternalStore(
    (listener) => subscribeCampaignDetail(orgSlug, projectId, listener),
    () => getCampaignDetailState(orgSlug, projectId),
    () => getServerCampaignDetailState(),
  )
}

export function resetCampaignDetailStore(orgSlug?: string, projectId?: string): void {
  const keys =
    orgSlug && projectId
      ? [storageKey(orgSlug, projectId)]
      : orgSlug
        ? [...knownKeys].filter((key) =>
            key.startsWith(`${CAMPAIGN_DETAIL_STORAGE_PREFIX}${orgSlug}.`),
          )
        : [...knownKeys]
  for (const key of keys) {
    cache.delete(key)
    removeStorage(key)
    knownKeys.delete(key)
    const set = listeners.get(key)
    if (set) {
      for (const listener of [...set]) {
        try {
          listener()
        } catch {
          // Ignore subscriber errors during reset.
        }
      }
    }
  }
}

function defaultDetailForCampaign(campaign: ProjectCampaign): CampaignDetailRecord {
  const phasePlanId = `${campaign.id}-phase-plan`
  const phaseBuildId = `${campaign.id}-phase-build`
  const phaseLaunchId = `${campaign.id}-phase-launch`
  const firstChannel =
    campaign.channels.find((channel): channel is ProjectCampaignChannel =>
      CHANNELS.includes(channel),
    ) ?? "website"
  const startDateIso = /^\d{4}-\d{2}-\d{2}/.test(campaign.updatedAt ?? "")
    ? campaign.updatedAt.slice(0, 10)
    : toIso().slice(0, 10)
  return {
    campaignId: campaign.id,
    startDateIso,
    totalDays: 30,
    currentDay: 1,
    phases: [
      { id: phasePlanId, name: "Plan & Brief", startDay: 0, endDay: 7, status: "active" },
      { id: phaseBuildId, name: "Production & GO", startDay: 7, endDay: 21, status: "upcoming" },
      { id: phaseLaunchId, name: "Publish & Review", startDay: 21, endDay: 30, status: "upcoming" },
    ],
    ganttTasks: [
      {
        code: "NEW-01",
        title: `${campaign.name} planning brief`,
        agentId: "scout",
        phaseId: phasePlanId,
        channel: "strategy",
        plannedStartDay: 0,
        plannedEndDay: 3,
        actualStartDay: null,
        actualEndDay: null,
        status: "not_started",
        daysLate: 0,
        deps: [],
        ...(campaign.attachedWorkflowIds[0] ? { workflowId: campaign.attachedWorkflowIds[0] } : {}),
      },
      ...(campaign.attachedWorkflowIds[0]
        ? [
            {
              code: "NEW-02",
              title: `${campaign.name} first workflow deliverable`,
              agentId: "inky" as CampaignGanttAgentId,
              phaseId: phaseBuildId,
              channel: firstChannel,
              plannedStartDay: 7,
              plannedEndDay: 14,
              actualStartDay: null,
              actualEndDay: null,
              status: "not_started" as const,
              daysLate: 0,
              deps: ["NEW-01"],
              workflowId: campaign.attachedWorkflowIds[0],
            },
          ]
        : []),
    ],
    goals: getCampaignGoalPresets("book_launch").map((preset, index) => ({
      ...preset,
      id: `${campaign.id}-goal-${index + 1}`,
    })),
    deliverables: [],
    runs: [],
    funnel: {
      publishedOutputs: 0,
      totalReach: 0,
      engagements: 0,
      consentedLeads: 0,
      warmHandoffs: 0,
      preOrderConversions: 0,
    },
    scoutRecommendations: [],
    team: [
      {
        id: `${campaign.id}-owner`,
        name: campaign.ownerName || "Owner",
        email: `${slugify(campaign.ownerName || "owner")}@workoptional.ai`,
        role: "owner",
        status: "active",
        notifyOn: [...DEFAULT_NOTIFY_ON],
      },
    ],
    briefOverride: {
      angle: campaign.goal || `Deliver ${campaign.name} with clear operational milestones.`,
      targetAudience: "Book 2 readers, partners, and internal reviewers.",
      primaryOffer: `Support ${campaign.name} with approved workflow deliverables.`,
      keyMessages: ["Education, not investment advice."],
    },
    updatedAt: campaign.updatedAt || toIso(),
  }
}

type ChatSource = {
  threadId: string
  plan: import("../chat-campaign").ChatCampaign
  workflowName: string
  account: string
  email: string
  revision: string
}

function applyChatPlan(detail: CampaignDetailRecord, campaign: ProjectCampaign, source: ChatSource) {
  const { plan, workflowName, account, email, revision } = source
  const [brief, build, launch] = detail.phases
  const workflowId = campaign.attachedWorkflowIds[0] ?? ""
  detail.totalDays = plan.days
  brief.endDay = 1
  build.startDay = 1
  build.endDay = launch.startDay = 2
  launch.endDay = plan.days
  detail.team[0].email = email
  detail.briefOverride = {
    angle: plan.strategy, targetAudience: plan.audience, primaryOffer: plan.cta,
    keyMessages: [plan.goal],
  }
  detail.goals = [{
    id: campaign.id + "-goal", title: plan.goal, category: "acquisition", unit: plan.unit,
    current: 0, target: plan.target, sourceLabel: "Chat brief", paceStatus: "on_track",
  }]
  detail.deliverables = plan.posts.map(({channel,body}, index) => {
    const platform = channel === "linkedin" ? "LinkedIn" : "Facebook"
    const code = "OUT-" + (101 + index)
    return {
      id: campaign.id + "-" + code, code, title: platform + " · " + plan.name,
      kind: "post", status: "draft", agentId: "inky", workflowId, workflowName,
      runId: "", phaseId: build.id, createdAt: campaign.updatedAt, updatedAt: campaign.updatedAt,
      publications: [publication(channel, account, "draft")],
      artifact: { kind: "post", platform, accountName: account, body },
      savedAsset: { assetId: revision, name: "campaign-brief.md", origin: "Chat", category: "document",
        mime: "text/markdown", scope: "chat", threadId: source.threadId },
    }
  })
  const task = (code: string, title: string, agentId: CampaignGanttAgentId, phase: CampaignPhase,
    deps: string[]): CampaignGanttTask => ({
    code, title, agentId, phaseId: phase.id, channel: "strategy", workflowId,
    plannedStartDay: phase.startDay, plannedEndDay: phase.endDay, actualStartDay: null,
    actualEndDay: null, status: "not_started", daysLate: 0, deps,
  })
  detail.ganttTasks = [
    task("PLAN", plan.goal, "scout", brief, []),
    ...detail.deliverables.map(d => ({
      ...task(d.code, d.title, "inky", build, ["PLAN"]),
      channel: d.publications[0].channel, deliverableId: d.id,
    })),
    task("REVIEW", "Check brand voice and request approval", "ollie", build, detail.deliverables.map(d => d.code)),
    task("TRACK", "Review results against " + plan.target + " " + plan.unit, "scout", launch, ["REVIEW"]),
  ]
}

export function ensureCampaignDetail(
  orgSlug: string,
  projectId: string,
  campaign: ProjectCampaign,
  source?: ChatSource,
): CampaignDetailRecord {
  const state = getCampaignDetailState(orgSlug, projectId)
  const existing = state.byCampaignId[campaign.id]
  if (existing) return existing
  const detail = defaultDetailForCampaign(campaign)
  if (source) applyChatPlan(detail, campaign, source)
  commitDetailState(orgSlug, projectId, {
    byCampaignId: { ...state.byCampaignId, [campaign.id]: detail },
  })
  return detail
}

export function getCampaignDetail(
  orgSlug: string,
  projectId: string,
  campaignId: string,
): CampaignDetailRecord | null {
  const state = getCampaignDetailState(orgSlug, projectId)
  const existing = state.byCampaignId[campaignId]
  if (existing) return existing
  const campaign = getProjectCampaignsState(orgSlug, projectId).campaigns.find(
    (item) => item.id === campaignId,
  )
  if (!campaign) return null
  return ensureCampaignDetail(orgSlug, projectId, campaign)
}

function saveDetail(
  orgSlug: string,
  projectId: string,
  detail: CampaignDetailRecord,
): CampaignDetailRecord {
  const state = getCampaignDetailState(orgSlug, projectId)
  commitDetailState(orgSlug, projectId, {
    byCampaignId: { ...state.byCampaignId, [detail.campaignId]: detail },
  })
  syncParentCampaign(orgSlug, projectId, detail)
  return detail
}

function syncParentCampaign(
  orgSlug: string,
  projectId: string,
  detail: CampaignDetailRecord,
): void {
  const evaluation = evaluateCampaignHealth(detail)
  const deliverablesReady = detail.deliverables.filter(
    (item) => item.status === "published" || item.status === "scheduled",
  ).length
  updateProjectCampaignSummary(orgSlug, projectId, detail.campaignId, {
    deliverablesReady,
    deliverablesTotal: detail.deliverables.length,
    waitingGoCount: evaluation.waitingGoCount,
    health: evaluation.health,
  })
}

/* -------------------------------------------------------------------------- */
/* Evaluators & presets                                                       */
/* -------------------------------------------------------------------------- */

export function getCampaignGoalPresets(presetId: CampaignGoalPresetId): Omit<CampaignGoal, "id">[] {
  switch (presetId) {
    case "book_launch":
      return [
        {
          title: "Consented Pre-Order Leads",
          category: "acquisition",
          unit: "leads",
          current: 0,
          target: 1000,
          sourceLabel: "Project Leads",
          paceStatus: "on_track",
        },
        {
          title: "Pre-Order Copies Reserved",
          category: "conversion",
          unit: "copies",
          current: 0,
          target: 500,
          sourceLabel: "Cleo CRM",
          paceStatus: "on_track",
        },
        {
          title: "Published Launch Deliverables",
          category: "output",
          unit: "outputs",
          current: 0,
          target: 20,
          sourceLabel: "Outputs Hub",
          paceStatus: "on_track",
        },
        {
          title: "Warm Bulk-Order Handoffs",
          category: "conversion",
          unit: "handoffs",
          current: 0,
          target: 15,
          sourceLabel: "Cleo CRM",
          paceStatus: "on_track",
        },
      ]
    case "lead_gen":
      return [
        {
          title: "Consented Leads",
          category: "acquisition",
          unit: "leads",
          current: 0,
          target: 200,
          sourceLabel: "Project Leads",
          paceStatus: "on_track",
        },
        {
          title: "Qualified Handoffs",
          category: "conversion",
          unit: "handoffs",
          current: 0,
          target: 40,
          sourceLabel: "Cleo CRM",
          paceStatus: "on_track",
        },
        {
          title: "Follow-Up Emails Sent",
          category: "output",
          unit: "emails",
          current: 0,
          target: 120,
          sourceLabel: "Mail Triage",
          paceStatus: "on_track",
        },
        {
          title: "Published Social Posts",
          category: "output",
          unit: "outputs",
          current: 0,
          target: 12,
          sourceLabel: "Outputs Hub",
          paceStatus: "on_track",
        },
      ]
    case "website_conversion":
      return [
        {
          title: "Website FAQ Views",
          category: "engagement",
          unit: "views",
          current: 0,
          target: 5000,
          sourceLabel: "Website Analytics",
          paceStatus: "on_track",
        },
        {
          title: "Launch List Signups",
          category: "acquisition",
          unit: "leads",
          current: 0,
          target: 300,
          sourceLabel: "Project Leads",
          paceStatus: "on_track",
        },
        {
          title: "Chapter 1 Giveaway Claims",
          category: "conversion",
          unit: "claims",
          current: 0,
          target: 150,
          sourceLabel: "Website Analytics",
          paceStatus: "on_track",
        },
        {
          title: "Content Freshness Updates",
          category: "output",
          unit: "outputs",
          current: 0,
          target: 8,
          sourceLabel: "Outputs Hub",
          paceStatus: "on_track",
        },
      ]
    default:
      return []
  }
}

export function evaluateCampaignHealth(
  detail: CampaignDetailRecord,
  connectorAlertCount = 0,
): CampaignHealthEvaluation {
  const waitingGoCount = detail.deliverables.filter((item) => item.status === "waiting_go").length
  const publishedCount = detail.deliverables.filter((item) => item.status === "published").length
  const scheduledCount = detail.deliverables.filter((item) => item.status === "scheduled").length
  const draftCount = detail.deliverables.filter(
    (item) => item.status === "draft" || item.status === "changes_requested",
  ).length
  const lateTasksCount = detail.ganttTasks.filter(
    (task) => task.status === "late" || (task.status !== "done" && task.daysLate > 0),
  ).length

  const channelBreakdown: CampaignHealthChannelBreakdown[] = CHANNELS.map((channel) => {
    let published = 0
    let scheduled = 0
    let waitingGo = 0
    let views = 0
    let engagements = 0
    let leads = 0
    for (const deliverable of detail.deliverables) {
      for (const pub of deliverable.publications) {
        if (pub.channel !== channel) continue
        if (pub.status === "published") published += 1
        else if (pub.status === "scheduled") scheduled += 1
        else if (pub.status === "waiting_go") waitingGo += 1
        views += pub.metrics?.views ?? 0
        engagements += pub.metrics?.engagements ?? 0
        leads += pub.metrics?.leads ?? 0
      }
    }
    return { channel, published, scheduled, waitingGo, views, engagements, leads }
  })

  let score = 100
  const reasons: string[] = []
  if (lateTasksCount > 0) {
    score -= Math.min(24, lateTasksCount * 12)
    reasons.push(
      lateTasksCount === 1
        ? "1 Gantt task is late."
        : `${lateTasksCount} Gantt tasks are late.`,
    )
  }
  if (waitingGoCount > 0) {
    score -= Math.min(18, waitingGoCount * 3)
    reasons.push(
      waitingGoCount === 1
        ? "1 deliverable is waiting for Human GO."
        : `${waitingGoCount} deliverables are waiting for Human GO.`,
    )
  }
  if (connectorAlertCount > 0) {
    score -= Math.min(20, connectorAlertCount * 10)
    reasons.push(
      connectorAlertCount === 1
        ? "1 connector alert may block scheduled publications."
        : `${connectorAlertCount} connector alerts may block scheduled publications.`,
    )
  }
  if (draftCount > 0) {
    score -= Math.min(12, draftCount * 4)
    reasons.push(
      draftCount === 1
        ? "1 deliverable needs revision before scheduling."
        : `${draftCount} deliverables need revision before scheduling.`,
    )
  }
  score = Math.max(0, Math.min(100, Math.round(score)))

  let health: ProjectCampaignHealth = "on_track"
  if (
    score < 55 ||
    lateTasksCount >= 3 ||
    connectorAlertCount >= 2 ||
    waitingGoCount >= 5
  ) {
    health = "at_risk"
  } else if (
    score < 85 ||
    lateTasksCount > 0 ||
    connectorAlertCount > 0 ||
    waitingGoCount >= 2 ||
    draftCount >= 2
  ) {
    health = "needs_attention"
  }
  if (reasons.length === 0) reasons.push("All deliverables and Gantt tasks are on track.")

  return {
    health,
    score,
    reasons,
    waitingGoCount,
    publishedCount,
    scheduledCount,
    draftCount,
    lateTasksCount,
    channelBreakdown,
  }
}

export function getCampaignGanttSummary(detail: CampaignDetailRecord): CampaignGanttSummary {
  const done = detail.ganttTasks.filter((task) => task.status === "done").length
  const late = detail.ganttTasks.filter(
    (task) => task.status === "late" || (task.status !== "done" && task.daysLate > 0),
  )
  const waitingGo = detail.ganttTasks.filter((task) => task.status === "waiting_go")
  const activePhaseName =
    detail.phases.find((phase) => phase.status === "active")?.name ??
    detail.phases.find((phase) => phase.status === "upcoming")?.name ??
    ""
  return {
    done,
    total: detail.ganttTasks.length,
    late,
    waitingGo,
    activePhaseName,
  }
}

export function getCampaignCrewContributions(
  detail: CampaignDetailRecord,
): CampaignCrewContribution[] {
  const map = new Map<CampaignGanttAgentId, CampaignCrewContribution>()
  const entry = (agentId: CampaignGanttAgentId): CampaignCrewContribution => {
    let current = map.get(agentId)
    if (!current) {
      current = {
        agentId,
        deliverableCount: 0,
        publishedCount: 0,
        waitingGoCount: 0,
        taskCount: 0,
      }
      map.set(agentId, current)
    }
    return current
  }
  for (const deliverable of detail.deliverables) {
    const current = entry(deliverable.agentId)
    current.deliverableCount += 1
    if (deliverable.status === "published") current.publishedCount += 1
    if (deliverable.status === "waiting_go") current.waitingGoCount += 1
  }
  for (const task of detail.ganttTasks) {
    entry(task.agentId).taskCount += 1
  }
  return [...map.values()].sort(
    (a, b) =>
      b.deliverableCount - a.deliverableCount ||
      b.taskCount - a.taskCount ||
      a.agentId.localeCompare(b.agentId),
  )
}

/* -------------------------------------------------------------------------- */
/* Deliverable mutations                                                      */
/* -------------------------------------------------------------------------- */

function channelHandle(channel: ProjectCampaignChannel): string {
  switch (channel) {
    case "website":
      return "workoptional.ai"
    case "facebook":
      return "WorkOptional Page"
    case "linkedin":
      return "@saneng"
    case "email":
      return "hello@workoptional.ai"
    case "telegram":
      return "@WorkOptionalBot"
  }
}

function channelPublishedUrl(channel: ProjectCampaignChannel, code: string): string {
  const slug = code.toLowerCase().replace(/[^a-z0-9]+/g, "-")
  switch (channel) {
    case "website":
      return `https://workoptional.ai/book2/${slug}`
    case "facebook":
      return `https://www.facebook.com/workoptional/posts/${slug}`
    case "linkedin":
      return `https://www.linkedin.com/posts/saneng-${slug}`
    case "email":
      return `https://workoptional.ai/email/${slug}`
    case "telegram":
      return `https://t.me/workoptional/${slug}`
  }
}

function nextOutputCode(deliverables: readonly CampaignDeliverable[]): string {
  let max = 100
  for (const deliverable of deliverables) {
    const match = /^OUT-(\d+)$/i.exec(deliverable.code)
    if (match) max = Math.max(max, Number(match[1]))
  }
  return `OUT-${String(max + 1).padStart(3, "0")}`
}

export function approveCampaignDeliverable(
  orgSlug: string,
  projectId: string,
  campaignId: string,
  deliverableId: string,
  actorName: string,
  scheduledFor?: string,
): CampaignDeliverable | null {
  const detail = getCampaignDetail(orgSlug, projectId, campaignId)
  if (!detail) return null
  const target = detail.deliverables.find((item) => item.id === deliverableId)
  if (!target) return null
  if (target.status === "published") return target
  const nowIso = toIso()
  const actor = actorName.trim() || "Approver"
  const publications = target.publications.map((pub) => {
    if (pub.status === "published") return pub
    if (pub.status === "waiting_go" || pub.status === "draft") {
      const scheduled = scheduledFor ?? pub.scheduledFor
      return {
        ...pub,
        status: "scheduled" as const,
        ...(scheduled ? { scheduledFor: scheduled } : {}),
      }
    }
    if (pub.status === "scheduled" && scheduledFor) return { ...pub, scheduledFor }
    return pub
  })
  const approvalMeta: CampaignDeliverable["approvalMeta"] = target.approvalMeta
    ? { ...target.approvalMeta, decidedAt: nowIso, decidedBy: actor }
    : {
        approvalId: `APR-${target.code}`,
        requestedAt: target.createdAt,
        approverName: actor,
        decidedAt: nowIso,
        decidedBy: actor,
      }
  const updated: CampaignDeliverable = {
    ...target,
    status: "scheduled",
    publications,
    approvalMeta,
    updatedAt: nowIso,
  }
  saveDetail(orgSlug, projectId, {
    ...detail,
    deliverables: detail.deliverables.map((item) =>
      item.id === deliverableId ? updated : item,
    ),
    updatedAt: nowIso,
  })
  return updated
}

export function requestChangesCampaignDeliverable(
  orgSlug: string,
  projectId: string,
  campaignId: string,
  deliverableId: string,
  feedback: string,
  actorName: string,
): CampaignDeliverable | null {
  const detail = getCampaignDetail(orgSlug, projectId, campaignId)
  if (!detail) return null
  const target = detail.deliverables.find((item) => item.id === deliverableId)
  if (!target) return null
  const nowIso = toIso()
  const actor = actorName.trim() || "Approver"
  const note = feedback.trim() || "Changes requested before scheduling."
  const publications = target.publications.map((pub) => {
    if (pub.status === "published") return pub
    const next = { ...pub, status: "draft" as const }
    delete next.scheduledFor
    return next
  })
  const approvalMeta: CampaignDeliverable["approvalMeta"] = target.approvalMeta
    ? {
        ...target.approvalMeta,
        revisionNote: note,
        decidedAt: nowIso,
        decidedBy: actor,
      }
    : {
        approvalId: `APR-${target.code}`,
        requestedAt: target.createdAt,
        approverName: actor,
        revisionNote: note,
        decidedAt: nowIso,
        decidedBy: actor,
      }
  const updated: CampaignDeliverable = {
    ...target,
    status: "changes_requested",
    publications,
    approvalMeta,
    updatedAt: nowIso,
  }
  saveDetail(orgSlug, projectId, {
    ...detail,
    deliverables: detail.deliverables.map((item) =>
      item.id === deliverableId ? updated : item,
    ),
    updatedAt: nowIso,
  })
  return updated
}

export function publishCampaignDeliverableNow(
  orgSlug: string,
  projectId: string,
  campaignId: string,
  deliverableId: string,
  actorName: string,
): CampaignDeliverable | null {
  const detail = getCampaignDetail(orgSlug, projectId, campaignId)
  if (!detail) return null
  const target = detail.deliverables.find((item) => item.id === deliverableId)
  if (!target) return null
  const nowIso = toIso()
  const actor = actorName.trim() || "Publisher"
  const publications = target.publications.map((pub) => {
    if (pub.status === "published" && pub.publishedUrl) return pub
    return {
      ...pub,
      status: "published" as const,
      publishedUrl: pub.publishedUrl ?? channelPublishedUrl(pub.channel, target.code),
      publishedAt: pub.publishedAt ?? nowIso,
      metrics: pub.metrics ?? { views: 0, engagements: 0, clicks: 0, leads: 0 },
    }
  })
  let approvalMeta = target.approvalMeta
  if (approvalMeta) {
    approvalMeta = {
      ...approvalMeta,
      decidedAt: approvalMeta.decidedAt ?? nowIso,
      decidedBy: approvalMeta.decidedBy ?? actor,
    }
  } else if (target.status === "waiting_go") {
    approvalMeta = {
      approvalId: `APR-${target.code}`,
      requestedAt: target.createdAt,
      approverName: actor,
      decidedAt: nowIso,
      decidedBy: actor,
    }
  }
  const updated: CampaignDeliverable = {
    ...target,
    status: "published",
    publications,
    ...(approvalMeta ? { approvalMeta } : {}),
    updatedAt: nowIso,
  }
  saveDetail(orgSlug, projectId, {
    ...detail,
    deliverables: detail.deliverables.map((item) =>
      item.id === deliverableId ? updated : item,
    ),
    updatedAt: nowIso,
  })
  return updated
}

export function rescheduleCampaignDeliverable(
  orgSlug: string,
  projectId: string,
  campaignId: string,
  deliverableId: string,
  scheduledFor: string,
): CampaignDeliverable | null {
  const detail = getCampaignDetail(orgSlug, projectId, campaignId)
  if (!detail) return null
  const target = detail.deliverables.find((item) => item.id === deliverableId)
  if (!target) return null
  if (target.status === "published") return target
  const nowIso = toIso()
  const publications = target.publications.map((pub) =>
    pub.status === "published" ? pub : { ...pub, status: "scheduled" as const, scheduledFor },
  )
  const updated: CampaignDeliverable = {
    ...target,
    status: "scheduled",
    publications,
    updatedAt: nowIso,
  }
  saveDetail(orgSlug, projectId, {
    ...detail,
    deliverables: detail.deliverables.map((item) =>
      item.id === deliverableId ? updated : item,
    ),
    updatedAt: nowIso,
  })
  return updated
}

export function triggerCampaignWorkflowRun(
  orgSlug: string,
  projectId: string,
  campaignId: string,
  input: TriggerCampaignWorkflowRunInput,
): TriggerCampaignWorkflowRunResult | null {
  const detail = getCampaignDetail(orgSlug, projectId, campaignId)
  if (!detail) return null
  const nowIso = toIso()
  const actor = input.actorName.trim() || "Owner"
  const requestedChannels = (input.channels ?? []).filter((channel): channel is ProjectCampaignChannel =>
    CHANNELS.includes(channel),
  )
  const channels = requestedChannels.length > 0 ? requestedChannels : (["linkedin"] as ProjectCampaignChannel[])
  const code = nextOutputCode(detail.deliverables)
  const takenDeliverableIds = new Set(detail.deliverables.map((item) => item.id))
  const deliverableId = uniqueId(`deliv-${campaignId}-${code.toLowerCase()}`, takenDeliverableIds)
  const activePhase = detail.phases.find((phase) => phase.status === "active") ?? detail.phases[0]
  const agentId: CampaignGanttAgentId = input.agentId ?? "inky"
  const channelLabels = channels
    .map((channel) => channel.charAt(0).toUpperCase() + channel.slice(1))
    .join(", ")
  const deliverable: CampaignDeliverable = {
    id: deliverableId,
    code,
    title: `${input.workflowName} Draft Output`,
    kind: "post",
    status: "draft",
    agentId,
    workflowId: input.workflowId,
    workflowName: input.workflowName,
    runId: "",
    phaseId: activePhase?.id ?? `${campaignId}-phase-1`,
    createdAt: nowIso,
    updatedAt: nowIso,
    publications: channels.map((channel) => publication(channel, channelHandle(channel), "draft")),
    artifact: postArtifact(
      channelLabels || "LinkedIn",
      `Draft output from ${input.workflowName}. Review before approval.`,
      ["#WorkOptional", "#Book2"],
      `Generated by ${input.workflowName}.`,
    ),
    savedAsset: savedAsset(
      `asset-${deliverableId}`,
      `${code} ${input.workflowName} Draft.md`,
      `Workflow · ${input.workflowName}`,
      "document",
      "text/markdown",
    ),
  }
  runSequence += 1
  const runId = `run_CAMP_${slugUpper(campaignId)}_${Date.now().toString(36)}_${runSequence}`
  deliverable.runId = runId
  const run: CampaignWorkflowRun = {
    id: runId,
    workflowId: input.workflowId,
    workflowName: input.workflowName,
    startedAt: nowIso,
    durationSec: 42,
    status: "succeeded",
    triggeredBy: actor,
    deliverableIds: [deliverableId],
    summary: `Completed dry-run of "${input.workflowName}" and created ${code} draft.`,
  }
  saveDetail(orgSlug, projectId, {
    ...detail,
    deliverables: [...detail.deliverables, deliverable],
    runs: [...detail.runs, run],
    updatedAt: nowIso,
  })
  return { run, deliverable }
}

/* -------------------------------------------------------------------------- */
/* Goal mutations                                                             */
/* -------------------------------------------------------------------------- */

export function addCampaignGoal(
  orgSlug: string,
  projectId: string,
  campaignId: string,
  input: CampaignGoalInput,
): CampaignGoal | null {
  const detail = getCampaignDetail(orgSlug, projectId, campaignId)
  if (!detail) return null
  const taken = new Set(detail.goals.map((goal) => goal.id))
  const title = input.title.trim()
  if (!title) return null
  const goal: CampaignGoal = {
    id: input.id?.trim() || uniqueId(`goal-${slugify(title)}`, taken),
    title,
    category: input.category,
    unit: input.unit,
    current: input.current,
    target: input.target,
    sourceLabel: input.sourceLabel,
    ...(input.trendDelta !== undefined ? { trendDelta: input.trendDelta } : {}),
    paceStatus: input.paceStatus,
  }
  saveDetail(orgSlug, projectId, {
    ...detail,
    goals: [...detail.goals, goal],
    updatedAt: toIso(),
  })
  return goal
}

export function updateCampaignGoal(
  orgSlug: string,
  projectId: string,
  campaignId: string,
  goalId: string,
  patch: Partial<Omit<CampaignGoal, "id">>,
): CampaignGoal | null {
  const detail = getCampaignDetail(orgSlug, projectId, campaignId)
  if (!detail) return null
  const existing = detail.goals.find((goal) => goal.id === goalId)
  if (!existing) return null
  const updated: CampaignGoal = {
    ...existing,
    ...patch,
    id: existing.id,
    ...(patch.title !== undefined ? { title: patch.title.trim() || existing.title } : {}),
  }
  saveDetail(orgSlug, projectId, {
    ...detail,
    goals: detail.goals.map((goal) => (goal.id === goalId ? updated : goal)),
    updatedAt: toIso(),
  })
  return updated
}

export function deleteCampaignGoal(
  orgSlug: string,
  projectId: string,
  campaignId: string,
  goalId: string,
): boolean {
  const detail = getCampaignDetail(orgSlug, projectId, campaignId)
  if (!detail) return false
  if (!detail.goals.some((goal) => goal.id === goalId)) return false
  saveDetail(orgSlug, projectId, {
    ...detail,
    goals: detail.goals.filter((goal) => goal.id !== goalId),
    updatedAt: toIso(),
  })
  return true
}

const workOptionalGoals: Record<CampaignGoalPresetId, Omit<CampaignGoal, "id">[]> = {
  book_launch: [
    { title: "Confirmed launch opt-ins", category: "acquisition", current: 42, target: 100, unit: "readers", sourceLabel: "Book page · 14-day sprint", paceStatus: "on_track" },
    { title: "Chapter 1 downloads", category: "engagement", current: 87, target: 150, unit: "downloads", sourceLabel: "Reader checklist", paceStatus: "ahead" },
    { title: "Myth and rule posts", category: "output", current: 5, target: 10, unit: "posts", sourceLabel: "LinkedIn and Facebook", paceStatus: "on_track" },
  ],
  lead_gen: [
    { title: "Asia keynote requests", category: "acquisition", current: 8, target: 12, unit: "requests", sourceLabel: "San Eng · Speaker inquiries", paceStatus: "ahead" },
    { title: "Partner introductions", category: "engagement", current: 6, target: 10, unit: "calls", sourceLabel: "Cleo · Follow-ups", paceStatus: "on_track" },
    { title: "Bulk orders confirmed", category: "conversion", current: 230, target: 500, unit: "copies", sourceLabel: "Corporate reading groups", paceStatus: "on_track" },
  ],
  website_conversion: [
    { title: "Organic book page visits", category: "acquisition", current: 1640, target: 2500, unit: "visits", sourceLabel: "workoptional.ai/book", paceStatus: "ahead" },
    { title: "Reader referrals", category: "conversion", current: 31, target: 60, unit: "signups", sourceLabel: "Shared chapter links", paceStatus: "on_track" },
    { title: "Newsletter replies", category: "engagement", current: 18, target: 40, unit: "replies", sourceLabel: "Book 2 reader letters", paceStatus: "on_track" },
  ],
}

export function applyCampaignGoalPreset(
  orgSlug: string,
  projectId: string,
  campaignId: string,
  presetId: CampaignGoalPresetId,
): CampaignGoal[] | null {
  const detail = getCampaignDetail(orgSlug, projectId, campaignId)
  if (!detail) return null
  const presets = orgSlug === "workoptional-ai" ? workOptionalGoals[presetId] : getCampaignGoalPresets(presetId)
  const taken = new Set(detail.goals.map((goal) => goal.id))
  let goals = [...detail.goals]
  for (const preset of presets) {
    const existingIndex = goals.findIndex(
      (goal) => goal.title.toLowerCase() === preset.title.toLowerCase(),
    )
    if (existingIndex >= 0) {
      goals = goals.map((goal, index) =>
        index === existingIndex
          ? {
              ...goal,
              category: preset.category,
              unit: preset.unit,
              target: preset.target,
              sourceLabel: preset.sourceLabel,
              paceStatus: preset.paceStatus,
            }
          : goal,
      )
    } else {
      const id = uniqueId(`goal-${slugify(preset.title)}`, taken)
      taken.add(id)
      goals.push({ ...preset, id })
    }
  }
  if (orgSlug === "workoptional-ai") {
    const featured = new Set(presets.map(g=>g.title))
    goals.sort((a,b)=>Number(featured.has(b.title))-Number(featured.has(a.title)))
  }
  saveDetail(orgSlug, projectId, { ...detail, goals, updatedAt: toIso() })
  return goals
}

/* -------------------------------------------------------------------------- */
/* Team, brief & Scout recommendation mutations                               */
/* -------------------------------------------------------------------------- */

export function addCampaignMember(
  orgSlug: string,
  projectId: string,
  campaignId: string,
  input: CampaignMemberInput,
): CampaignTeamMember | null {
  const detail = getCampaignDetail(orgSlug, projectId, campaignId)
  if (!detail) return null
  const name = input.name.trim()
  const email = input.email.trim()
  if (!name || !email) return null
  const taken = new Set(detail.team.map((member) => member.id))
  const id = input.id?.trim() || uniqueId(`tm-${slugify(email || name)}`, taken)
  const member: CampaignTeamMember = {
    id,
    name,
    email,
    role: input.role,
    status: input.status ?? "active",
    notifyOn: [...(input.notifyOn ?? ["waiting_go"])],
  }
  saveDetail(orgSlug, projectId, {
    ...detail,
    team: [...detail.team, member],
    updatedAt: toIso(),
  })
  return member
}

export function updateCampaignMember(
  orgSlug: string,
  projectId: string,
  campaignId: string,
  memberId: string,
  patch: Partial<Omit<CampaignTeamMember, "id">>,
): CampaignTeamMember | null {
  const detail = getCampaignDetail(orgSlug, projectId, campaignId)
  if (!detail) return null
  const existing = detail.team.find((member) => member.id === memberId)
  if (!existing) return null
  const updated: CampaignTeamMember = {
    ...existing,
    ...patch,
    id: existing.id,
    ...(patch.name !== undefined ? { name: patch.name.trim() || existing.name } : {}),
    ...(patch.email !== undefined ? { email: patch.email.trim() || existing.email } : {}),
    ...(patch.notifyOn !== undefined ? { notifyOn: [...patch.notifyOn] } : {}),
  }
  saveDetail(orgSlug, projectId, {
    ...detail,
    team: detail.team.map((member) => (member.id === memberId ? updated : member)),
    updatedAt: toIso(),
  })
  return updated
}

export function removeCampaignMember(
  orgSlug: string,
  projectId: string,
  campaignId: string,
  memberId: string,
): boolean {
  const detail = getCampaignDetail(orgSlug, projectId, campaignId)
  if (!detail) return false
  if (!detail.team.some((member) => member.id === memberId)) return false
  saveDetail(orgSlug, projectId, {
    ...detail,
    team: detail.team.filter((member) => member.id !== memberId),
    updatedAt: toIso(),
  })
  return true
}

export function updateCampaignBrief(
  orgSlug: string,
  projectId: string,
  campaignId: string,
  patch: Partial<CampaignBriefOverride>,
): CampaignBriefOverride | null {
  const detail = getCampaignDetail(orgSlug, projectId, campaignId)
  if (!detail) return null
  const brief: CampaignBriefOverride = {
    ...detail.briefOverride,
    ...patch,
    ...(patch.keyMessages !== undefined ? { keyMessages: [...patch.keyMessages] } : {}),
  }
  saveDetail(orgSlug, projectId, { ...detail, briefOverride: brief, updatedAt: toIso() })
  return brief
}

export function decideScoutRecommendation(
  orgSlug: string,
  projectId: string,
  campaignId: string,
  recId: string,
  decision: "applied" | "dismissed",
): CampaignScoutRecommendation | null {
  const detail = getCampaignDetail(orgSlug, projectId, campaignId)
  if (!detail) return null
  const existing = detail.scoutRecommendations.find((rec) => rec.id === recId)
  if (!existing) return null
  const updated: CampaignScoutRecommendation = { ...existing, status: decision }
  saveDetail(orgSlug, projectId, {
    ...detail,
    scoutRecommendations: detail.scoutRecommendations.map((rec) =>
      rec.id === recId ? updated : rec,
    ),
    updatedAt: toIso(),
  })
  return updated
}

function mapTrendPlatformToCampaignChannel(
  platform: TrendFactoryPost["platform"],
): ProjectCampaignChannel {
  switch (platform) {
    case "linkedin":
      return "linkedin"
    case "facebook":
    case "reels_9x16":
      return "facebook"
    case "website":
      return "website"
    default:
      return "linkedin"
  }
}

export function pushTrendPostToCampaign(
  orgSlug: string,
  projectId: string,
  campaignId: string,
  post: TrendFactoryPost,
  actorName = "Sonny",
): CampaignDeliverable | null {
  const detail = getCampaignDetail(orgSlug, projectId, campaignId)
  if (!detail) return null
  const nowIso = toIso()
  const code = `TRD-${String(detail.deliverables.length + 1).padStart(2, "0")}`
  const takenIds = new Set(detail.deliverables.map((d) => d.id))
  const id = uniqueId(`deliv-trend-${post.id}`, takenIds)
  const channel = mapTrendPlatformToCampaignChannel(post.platform)
  const activePhase = detail.phases.find((p) => p.status === "active") ?? detail.phases[0]

  const kind: CampaignDeliverable["kind"] =
    post.format === "video_9x16"
      ? "video"
      : post.format === "carousel"
        ? "carousel"
        : post.format === "article_snippet"
          ? "doc"
          : post.generatedImageUrl
            ? "image"
            : "post"

  const fullCopy = `${post.hook}\n\n${post.body}\n\nCTA: ${post.cta}`

  const artifact: CampaignDeliverableArtifact =
    post.format === "video_9x16"
      ? videoArtifact(
          `${code.toLowerCase()}-reel-9x16.mp4`,
          "0:52",
          "9:16",
          post.hook,
          post.storyboard ?? [post.visualPrompt],
          `# ${post.title}\n\n${fullCopy}`,
          post.generatedImageUrl,
        )
      : post.generatedImageUrl
        ? {
            kind: "image",
            filename: `${code.toLowerCase()}-${slugify(post.title).slice(0, 32)}.png`,
            dimensions: post.aspectRatio,
            alt: post.title,
            caption: fullCopy,
            previewUrl: post.generatedImageUrl,
            accentColor: "#0F172A",
          }
        : postArtifact(post.platformLabel, fullCopy, post.hashtags, post.visualStyle)

  const deliverable: CampaignDeliverable = {
    id,
    code,
    title: post.title,
    kind,
    status: "waiting_go",
    agentId: "inky",
    workflowId: "wf-daily-trend-20-posts",
    workflowName: "Daily AI Trend Radar -> 20-Post Content Factory",
    runId: `run_TREND_PUSH_${Date.now().toString(36)}`,
    phaseId: activePhase?.id ?? "trd-phase-daily",
    createdAt: nowIso,
    updatedAt: nowIso,
    publications: [publication(channel, channelHandle(channel), "waiting_go")],
    artifact,
    savedAsset: savedAsset(
      `asset-${id}`,
      `${code} ${post.title}.md`,
      "Workflow · Daily AI Trend Factory",
      post.generatedImageUrl ? "media" : "document",
      post.generatedImageUrl ? "image/png" : "text/markdown",
    ),
    approvalMeta: {
      approvalId: `APR-${code}`,
      requestedAt: nowIso,
      approverName: actorName,
      revisionNote: `Vero QA ${post.qaScore}/100 · ${post.qaNotes}`,
    },
  }

  saveDetail(orgSlug, projectId, {
    ...detail,
    deliverables: [deliverable, ...detail.deliverables],
    updatedAt: nowIso,
  })
  return deliverable
}
