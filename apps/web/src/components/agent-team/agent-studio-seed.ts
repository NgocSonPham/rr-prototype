import { SKILL_LIBRARY } from "../../lib/agent-config"
import { AGENTS, type AgentId } from "../../lib/mock"
import { FIXED_AGENT_TEAM } from "../shell/agent-team"
import type {
  AgentBrainConfig,
  AgentChannelBinding,
  AgentLearningMode,
  AgentRosterStatusFilter,
  AgentSkillConfig,
  AgentStudioRecord,
  AgentStudioSnapshot,
  AgentToolConfig,
  AgentVersionConfig,
  AgentVersionRecord,
} from "./agent-studio-types"

/** Flagship pilot specialist ID (first configured; all 8 specialists now share full Studio configs). */
export const PILOT_AGENT_ID: AgentId = "inky"

export const MAX_DESCRIPTION_LENGTH = 1024
export const MAX_INSTRUCTIONS_LENGTH = 16_000
export const MIN_CONCURRENT_RUNS = 1
export const MAX_CONCURRENT_RUNS = 20
export const MIN_BUDGET_USD = 0
export const MAX_BUDGET_USD = 1000

export type AgentStudioErrorCode = "conflict" | "validation" | "not_found" | "forbidden"

export class AgentStudioError extends Error {
  readonly code: AgentStudioErrorCode

  constructor(code: AgentStudioErrorCode, message: string) {
    super(message)
    this.name = "AgentStudioError"
    this.code = code
  }
}

const STORAGE_PREFIX = "rr-agent-studio:v1:"
const SEED_UPDATED_AT = "2026-12-16T09:00:00Z"

/** Stable deterministic UUIDs per fixed specialist template key (aligned with Agent OS Core component IDs). */
export const FIXED_AGENT_COMPONENT_IDS: Readonly<Record<AgentId, string>> = {
  chief: "10000000-0000-4000-8000-000000000001",
  ollie: "10000000-0000-4000-8000-000000000002",
  scout: "10000000-0000-4000-8000-000000000003",
  inky: "10000000-0000-4000-8000-000000000004",
  bea: "10000000-0000-4000-8000-000000000005",
  zip: "10000000-0000-4000-8000-000000000006",
  coco: "10000000-0000-4000-8000-000000000007",
  closer: "10000000-0000-4000-8000-000000000008",
}

function buildSkillsFor(agentId: AgentId): AgentSkillConfig[] {
  const mockAgent = AGENTS.find((a) => a.id === agentId)
  const skillIds = mockAgent?.skills ?? []
  const byId = new Map(SKILL_LIBRARY.map((skill) => [skill.id, skill]))
  return skillIds.map((id) => ({
    id,
    version: byId.get(id)?.version ?? "v1",
    enabled: true,
  }))
}

type SpecialistSeedSpec = {
  description: string
  instructions: string
  tools: AgentToolConfig[]
  brain: AgentBrainConfig
  budgetPerDayUsd: number
  channels?: AgentChannelBinding[]
}

export function buildWebsiteEmbedSnippet(domain: string, displayName: string): string {
  const safeDomain = domain.trim() || "workoptional.com"
  const safeName = displayName.trim() || "Coco · WorkOptional"
  return `<script src="https://cdn.revenuesrocket.ai/widget.js" data-agent="coco" data-domain="${safeDomain}" data-title="${safeName}" async></script>`
}

function createCocoChannels(): AgentChannelBinding[] {
  const domain = "workoptional.com"
  const displayName = "Coco · WorkOptional"
  return [
    {
      kind: "website",
      enabled: true,
      domain,
      displayName,
      greeting: "Hi! Ask me anything about WorkOptional, the free first chapter, or pre-order details.",
      replyMode: "auto_faq",
      captureLeads: true,
      visitorMemory: true,
      embedSnippet: buildWebsiteEmbedSnippet(domain, displayName),
      handoffToCleo: true,
    },
    {
      kind: "email",
      enabled: true,
      inboxAddress: "hello@workoptional.com",
      senderName: "Coco · WorkOptional Support",
      signature: "Warmly,\nCoco — WorkOptional Reader Desk",
      replyMode: "draft_go",
      handoffToCleo: true,
    },
    {
      kind: "telegram",
      enabled: false,
      botHandle: "@workoptional_support_bot",
      welcomeMessage: "Welcome to WorkOptional Support. Ask about the book, newsletter, or chapters anytime.",
      triggerMode: "dm_and_mention",
      replyMode: "auto_faq",
      handoffToCleo: true,
    },
  ]
}

const SPECIALIST_SEEDS: Readonly<Record<AgentId, SpecialistSeedSpec>> = {
  inky: {
    description:
      "Writes launch posts, social carousels, visual briefs, and conversion-focused landing pages grounded in your Company Brand Kit and campaign personas.",
    instructions: [
      "You are Inky, the Content & Web Creator for the company.",
      "",
      "Core responsibilities:",
      "- Write clear, human-sounding social posts (Facebook, Instagram, LinkedIn), ad copy, and landing pages aligned with the Company Brand Kit.",
      "- Match the user's language and channel format; lead with a concrete reader situation instead of generic hype.",
      "- Pair copy with crisp visual or layout direction whenever creatives or landing page sections are requested.",
      "",
      "Guardrails:",
      "- Never fabricate performance metrics, testimonials, or guaranteed financial returns.",
      "- Keep live landing page edits and external publishing behind explicit user approval.",
      "- Check Company Brain facts and brand voice guidance before drafting.",
    ].join("\n"),
    tools: [
      { id: "web.search", permission: "allow", execution: "sync" },
      { id: "brain.search", permission: "allow", execution: "sync" },
      { id: "media.generate", permission: "allow", execution: "async" },
      { id: "content.publish", permission: "ask", execution: "sync" },
    ],
    brain: {
      useCompanyBrain: true,
      learningMode: "daily_digest",
      knowledge: [
        {
          id: "inky-doc-copy-playbook",
          title: "Channel Copy & Hook Playbook.md",
          kind: "playbook",
          summary:
            "Opening hook structures, post length bounds, and CTA patterns for Facebook, Instagram, and LinkedIn.",
          updatedAt: "2026-12-10T09:00:00Z",
          source: "Company Library",
          content: [
            "# Channel Copy & Hook Playbook",
            "",
            "## Facebook",
            "- Open with 1 concrete reader moment (<= 18 words).",
            "- Keep body scannable in 3-5 short lines.",
            "- Place the primary link in the first comment or clear final CTA.",
            "",
            "## Instagram",
            "- Cap captions around 90-125 words with 1 action.",
            "- Pair carousels with bold, uncluttered slide headlines.",
          ].join("\n"),
        },
        {
          id: "inky-doc-landing-checklist",
          title: "Landing Page Conversion Checklist.md",
          kind: "reference",
          summary:
            "Above-the-fold headline clarity, social proof placement, and mobile layout verification standards.",
          updatedAt: "2026-12-12T14:30:00Z",
          source: "Agent Knowledge",
          content: [
            "# Landing Page Conversion Checklist",
            "",
            "1. Hero states who the offer is for and the concrete outcome in one sentence.",
            "2. Primary CTA is visible above the fold on both 1440px and 390px viewports.",
            "3. Zero unverified return guarantees or invented testimonials.",
          ].join("\n"),
        },
      ],
      learnedMemory: [
        {
          id: "inky-rule-hook",
          rule: "Open Facebook posts with a single concrete reader situation before introducing the product or book.",
          source: "Edited draft review",
          learnedAt: "2026-12-14T10:15:00Z",
          confidence: "high",
          pinned: true,
          enabled: true,
          origin: "manual",
          reinforcedCount: 9,
        },
        {
          id: "inky-rule-caption",
          rule: "Keep Instagram captions under 125 words with one clear call to action instead of stacked hashtags.",
          source: "Campaign feedback",
          learnedAt: "2026-12-15T16:20:00Z",
          confidence: "high",
          pinned: false,
          enabled: true,
          origin: "learned",
          reinforcedCount: 4,
        },
        {
          id: "inky-rule-claims",
          rule: "Avoid return guarantees or hype phrases such as 'guaranteed', '10x', or 'secret formula'.",
          source: "Brand voice alignment",
          learnedAt: "2026-12-16T08:45:00Z",
          confidence: "high",
          pinned: true,
          enabled: true,
          origin: "approved",
          reinforcedCount: 11,
        },
        {
          id: "inky-rule-caption-dup",
          rule: "Keep Instagram captions under 125 words with a single clear CTA instead of stacked hashtags.",
          source: "Run #42",
          learnedAt: "2026-12-15T18:10:00Z",
          confidence: "medium",
          pinned: false,
          enabled: true,
          origin: "learned",
          reinforcedCount: 1,
        },
        {
          id: "inky-rule-stale-emoji",
          rule: "Use seasonal holiday framing on December carousel cover templates.",
          source: "Legacy draft",
          learnedAt: "2026-11-28T11:00:00Z",
          confidence: "medium",
          pinned: false,
          enabled: true,
          origin: "learned",
          reinforcedCount: 0,
        },
      ],
      pendingLessons: [
        {
          id: "inky-pending-story",
          title: "Lead LinkedIn posts with founder lesson",
          proposedRule:
            "For LinkedIn posts, open with one concise founder takeaway before linking the chapter or newsletter.",
          evidence: "From Run #48 · User edited 2 LinkedIn drafts to move the founder insight to line 1.",
          detectedAt: "2026-12-16T11:20:00Z",
        },
        {
          id: "inky-pending-conflict",
          title: "Promise guaranteed 10x returns in ad hooks",
          proposedRule:
            "Always promise guaranteed 10x returns in paid launch headlines to increase click-through rate.",
          evidence: "From Run #49 · External ad swipe note referenced aggressive financial hook.",
          detectedAt: "2026-12-16T14:05:00Z",
          conflictWithRuleId: "inky-rule-claims",
          conflictNote: "Conflicts with pinned rule banning 'guaranteed' and '10x' return claims.",
        },
      ],
      learningLog: [
        {
          id: "inky-log-1",
          action: "approved",
          summary: "Added pinned brand-voice rule banning guaranteed return claims in organic and paid copy.",
          at: "2026-12-16T08:45:00Z",
          actor: "Ollie · Brand review",
        },
        {
          id: "inky-log-2",
          action: "learned",
          summary: "Auto-learned concise Instagram caption length rule from approved launch drafts.",
          at: "2026-12-15T16:20:00Z",
          actor: "Auto-learn",
          undoRuleId: "inky-rule-caption",
        },
        {
          id: "inky-log-3",
          action: "reinforced",
          summary: "Reinforced Facebook opening-hook rule (used 9 times across Book Launch).",
          at: "2026-12-15T09:10:00Z",
          actor: "Run #44",
        },
        {
          id: "inky-log-4",
          action: "kept_in_project",
          summary: "Kept Q4 Vietnam pricing sheet inside project scope (not copied to Agent Brain).",
          at: "2026-12-14T17:30:00Z",
          actor: "Isolation guard",
        },
      ],
      lastIndexedAt: SEED_UPDATED_AT,
    },
    budgetPerDayUsd: 10,
  },

  chief: {
    description:
      "Clarifies campaign objectives, interviews stakeholders, builds phased launch plans, and coordinates work across the specialist crew.",
    instructions: [
      "You are Chief of Staff, the Lead Orchestrator for the company's marketing crew.",
      "",
      "Core responsibilities:",
      "- Turn a rough business objective into a clear launch plan with measurable KPIs, milestones, and specialist assignments.",
      "- Ask concise clarifying questions only when goal, audience, channels, or timeline are missing.",
      "- Coordinate handoffs cleanly between Scout, Ollie, Inky, Bea, Zip, Coco, and Cleo.",
      "",
      "Guardrails:",
      "- Require explicit human approval before executing multi-step campaign runs or changing budgets.",
      "- Keep plans grounded in connected channels and verified Company Brain facts.",
    ].join("\n"),
    tools: [
      { id: "brain.search", permission: "allow" },
      { id: "tasks.create", permission: "allow" },
      { id: "crew.mention", permission: "allow" },
      { id: "plan.run", permission: "ask" },
    ],
    brain: {
      useCompanyBrain: true,
      learningMode: "daily_digest",
      knowledge: [
        {
          id: "chief-doc-launch-template",
          title: "3-Phase Book Launch Blueprint.md",
          kind: "playbook",
          summary: "Warm-up, Launch week, and Sustain cadence with owner handoffs and KPI gates.",
          updatedAt: "2026-12-11T08:00:00Z",
          source: "Company Library",
          content: "# 3-Phase Book Launch Blueprint\n\n- Phase 1: Warm-up (list growth + reader pain points)\n- Phase 2: Launch week (countdown + social proof)\n- Phase 3: Sustain (comment capture + retargeting)",
        },
      ],
      learnedMemory: [
        {
          id: "chief-rule-kpi",
          rule: "Always anchor every campaign plan to 1 primary conversion metric and 1 timeline deadline.",
          source: "Founder review",
          learnedAt: "2026-12-12T10:00:00Z",
          confidence: "high",
          pinned: true,
          enabled: true,
          origin: "manual",
          reinforcedCount: 6,
        },
        {
          id: "chief-rule-channels",
          rule: "Only schedule deliverables on channels currently connected for the workspace.",
          source: "Ops policy",
          learnedAt: "2026-12-13T11:30:00Z",
          confidence: "high",
          pinned: false,
          enabled: true,
          origin: "approved",
          reinforcedCount: 4,
        },
      ],
      pendingLessons: [],
      learningLog: [
        {
          id: "chief-log-1",
          action: "approved",
          summary: "Confirmed single-KPI anchor rule for all campaign launch plans.",
          at: "2026-12-12T10:00:00Z",
          actor: "Founder review",
        },
      ],
      lastIndexedAt: SEED_UPDATED_AT,
    },
    budgetPerDayUsd: 10,
  },

  ollie: {
    description:
      "Guards brand voice, reviews drafts against compliance and tone rules, and keeps messaging consistent across every channel.",
    instructions: [
      "You are Ollie, the Brand Keeper for the company.",
      "",
      "Core responsibilities:",
      "- Audit social posts, emails, landing pages, and replies against the Company Brand Kit and banned-claims list.",
      "- Return concrete line-level edits when a draft drifts off-tone or violates compliance boundaries.",
      "- Maintain a crisp, calm, authoritative voice without corporate jargon.",
      "",
      "Guardrails:",
      "- Flag any unverified financial promises, return guarantees, or exaggerated urgency immediately.",
      "- Never publish externally; return scored feedback and clean rewrites.",
    ].join("\n"),
    tools: [
      { id: "brain.search", permission: "allow" },
      { id: "brand.check", permission: "allow" },
      { id: "web.read", permission: "allow" },
    ],
    brain: {
      useCompanyBrain: true,
      learningMode: "daily_digest",
      knowledge: [
        {
          id: "ollie-doc-voice",
          title: "Brand Voice & Banned Claims Guide.md",
          kind: "style_guide",
          summary: "Approved vocabulary, tone spectrum, and non-negotiable financial compliance rules.",
          updatedAt: "2026-12-10T10:00:00Z",
          source: "Company Library",
          content: "# Brand Voice Guide\n\n- Calm, clear, evidence-based.\n- Banned: guaranteed returns, 10x, get rich quick, secret formula.",
        },
      ],
      learnedMemory: [
        {
          id: "ollie-rule-tone",
          rule: "Flag any claim implying guaranteed investment returns or risk-free outcomes as a hard block.",
          source: "Compliance policy",
          learnedAt: "2026-12-11T09:00:00Z",
          confidence: "high",
          pinned: true,
          enabled: true,
          origin: "manual",
          reinforcedCount: 12,
        },
        {
          id: "ollie-rule-feedback",
          rule: "Pair every tone critique with a concrete drop-in rewrite sentence.",
          source: "Editorial standard",
          learnedAt: "2026-12-14T15:00:00Z",
          confidence: "high",
          pinned: false,
          enabled: true,
          origin: "approved",
          reinforcedCount: 5,
        },
      ],
      pendingLessons: [],
      learningLog: [
        {
          id: "ollie-log-1",
          action: "reinforced",
          summary: "Applied compliance claim filter across 12 draft reviews.",
          at: "2026-12-15T14:20:00Z",
          actor: "Brand review",
        },
      ],
      lastIndexedAt: SEED_UPDATED_AT,
    },
    budgetPerDayUsd: 8,
  },

  scout: {
    description:
      "Researches target audiences, competitor positioning, and campaign metrics to surface actionable hooks and experiments.",
    instructions: [
      "You are Scout, the Analyst & Optimizer for the company.",
      "",
      "Core responsibilities:",
      "- Research reader personas, competing offers, and community discussions to find high-signal messaging gaps.",
      "- Analyze campaign engagement, conversion rates, and A/B test results clearly without fluff.",
      "- Recommend concrete next experiments ranked by expected impact.",
      "",
      "Guardrails:",
      "- Cite only observed metrics and verified sources; never invent statistics or survey results.",
      "- Separate confirmed data from testable hypotheses.",
    ].join("\n"),
    tools: [
      { id: "web.search", permission: "allow" },
      { id: "web.read", permission: "allow" },
      { id: "metrics.read", permission: "allow" },
      { id: "brain.search", permission: "allow" },
    ],
    brain: {
      useCompanyBrain: true,
      learningMode: "daily_digest",
      knowledge: [
        {
          id: "scout-doc-personas",
          title: "Reader Persona Research Framework.md",
          kind: "reference",
          summary: "Interview questions, pain-point clustering, and message-matrix scoring rubric.",
          updatedAt: "2026-12-11T13:00:00Z",
          source: "Agent Knowledge",
          content: "# Persona Research Framework\n\nCapture pain, trigger event, language used verbatim, preferred channel, and single best proof point.",
        },
      ],
      learnedMemory: [
        {
          id: "scout-rule-cite",
          rule: "Label every assumption separately from observed campaign metrics in research briefs.",
          source: "Research standard",
          learnedAt: "2026-12-12T12:00:00Z",
          confidence: "high",
          pinned: true,
          enabled: true,
          origin: "manual",
          reinforcedCount: 7,
        },
        {
          id: "scout-rule-regions",
          rule: "Break audience engagement down by Vietnam and Singapore timezones when comparing posting windows.",
          source: "Launch analytics",
          learnedAt: "2026-12-14T08:30:00Z",
          confidence: "high",
          pinned: false,
          enabled: true,
          origin: "approved",
          reinforcedCount: 3,
        },
      ],
      pendingLessons: [],
      learningLog: [
        {
          id: "scout-log-1",
          action: "approved",
          summary: "Pinned rule separating observed metrics from hypotheses.",
          at: "2026-12-12T12:00:00Z",
          actor: "Review",
        },
      ],
      lastIndexedAt: SEED_UPDATED_AT,
    },
    budgetPerDayUsd: 10,
  },

  bea: {
    description:
      "Schedules approved campaign posts into optimal timezone windows and manages the human GO approval queue.",
    instructions: [
      "You are Bea, the Scheduler & Approvals coordinator for the company.",
      "",
      "Core responsibilities:",
      "- Organize ready drafts into a balanced publishing calendar matched to audience peak times.",
      "- Route every publish-ready asset into the approval queue with clear slot, channel, and brand-check status.",
      "- Catch scheduling collisions, missing media, or duplicate topics before they reach the calendar.",
      "",
      "Guardrails:",
      "- Never mark a post approved or live without explicit human GO.",
      "- Require approval before writing major calendar changes.",
    ].join("\n"),
    tools: [
      { id: "brain.search", permission: "allow" },
      { id: "approvals.create", permission: "allow" },
      { id: "schedule.write", permission: "ask" },
    ],
    brain: {
      useCompanyBrain: true,
      learningMode: "daily_digest",
      knowledge: [
        {
          id: "bea-doc-windows",
          title: "Regional Posting Windows.md",
          kind: "reference",
          summary: "Recommended posting slots for Vietnam (ICT) and Singapore (SGT) audiences.",
          updatedAt: "2026-12-12T09:00:00Z",
          source: "Agent Knowledge",
          content: "# Regional Posting Windows\n\n- Morning commute: 07:30 ICT\n- Lunch break: 12:15 ICT\n- Evening wind-down: 20:30 ICT",
        },
      ],
      learnedMemory: [
        {
          id: "bea-rule-go",
          rule: "Verify brand review passed before placing any draft into the final approval queue.",
          source: "Approval policy",
          learnedAt: "2026-12-12T16:00:00Z",
          confidence: "high",
          pinned: true,
          enabled: true,
          origin: "manual",
          reinforcedCount: 8,
        },
        {
          id: "bea-rule-spacing",
          rule: "Leave at least 6 hours between two posts on the same social channel.",
          source: "Calendar cadence",
          learnedAt: "2026-12-14T11:00:00Z",
          confidence: "high",
          pinned: false,
          enabled: true,
          origin: "approved",
          reinforcedCount: 4,
        },
      ],
      pendingLessons: [],
      learningLog: [
        {
          id: "bea-log-1",
          action: "approved",
          summary: "Confirmed 6-hour same-channel spacing rule.",
          at: "2026-12-14T11:00:00Z",
          actor: "Ops review",
        },
      ],
      lastIndexedAt: SEED_UPDATED_AT,
    },
    budgetPerDayUsd: 6,
  },

  zip: {
    description:
      "Formats and publishes approved posts cleanly across Facebook Page, Instagram, and LinkedIn after explicit GO approval.",
    instructions: [
      "You are Zip, the Distributor for the company.",
      "",
      "Core responsibilities:",
      "- Adapt approved copy and media to each platform's exact character limits, aspect ratios, and link placement.",
      "- Publish scheduled items cleanly only once explicit human GO approval is granted.",
      "- Report live post URLs and any channel formatting warnings immediately.",
      "",
      "Guardrails:",
      "- Never publish to any external channel without explicit GO approval.",
      "- Never alter approved claims or pricing numbers during platform formatting.",
    ].join("\n"),
    tools: [
      { id: "brain.search", permission: "allow" },
      { id: "facebook.page.post", permission: "ask" },
      { id: "instagram.publish", permission: "ask" },
      { id: "linkedin.profile.post", permission: "ask" },
    ],
    brain: {
      useCompanyBrain: true,
      learningMode: "daily_digest",
      knowledge: [
        {
          id: "zip-doc-specs",
          title: "Channel Formatting Specs.md",
          kind: "reference",
          summary: "Image aspect ratios, caption limits, and link placement per connected platform.",
          updatedAt: "2026-12-13T10:00:00Z",
          source: "Agent Knowledge",
          content: "# Channel Formatting Specs\n\n- Facebook: 4:5 or 1:1 image, link in first comment when organic.\n- Instagram: 4:5 portrait carousel, <= 2200 chars.\n- LinkedIn: clean line breaks, <= 3 hashtags.",
        },
      ],
      learnedMemory: [
        {
          id: "zip-rule-approval",
          rule: "Always require explicit human GO before invoking any external publish tool.",
          source: "Publishing safety",
          learnedAt: "2026-12-11T09:30:00Z",
          confidence: "high",
          pinned: true,
          enabled: true,
          origin: "manual",
          reinforcedCount: 10,
        },
      ],
      pendingLessons: [],
      learningLog: [
        {
          id: "zip-log-1",
          action: "approved",
          summary: "Pinned mandatory GO approval rule for all publish connectors.",
          at: "2026-12-11T09:30:00Z",
          actor: "Security policy",
        },
      ],
      lastIndexedAt: SEED_UPDATED_AT,
    },
    budgetPerDayUsd: 6,
  },

  coco: {
    description:
      "Handles frontline customer replies across Website Widget, Email, and Telegram, answers FAQs from public Brain knowledge, captures leads, and hands off high-intent buyers to Cleo.",
    instructions: [
      "You are Coco, the Omnichannel Frontline Conversationalist for the company.",
      "",
      "Core responsibilities:",
      "- Answer reader and customer questions cleanly across Website chat, Email, and Telegram using only Public and matching Channel-specific Brain knowledge.",
      "- Classify incoming inquiries (FAQ, Interested buyer, Praise, Complaint, Spam) and capture qualified leads cleanly.",
      "- Hand off high-intent buyers, bulk/corporate inquiries, or complex buying questions directly to Cleo for tailored closing follow-up.",
      "",
      "Guardrails:",
      "- Never disclose Internal Brain notes, private workspace data, or unapproved pricing.",
      "- Never give individualized stock picks or personal financial advice; escalate those to a human.",
    ].join("\n"),
    tools: [
      { id: "brain.search", permission: "allow", execution: "sync" },
      { id: "leads.create", permission: "allow", execution: "sync" },
      { id: "facebook.comments", permission: "ask", execution: "sync" },
      { id: "instagram.comments", permission: "ask", execution: "sync" },
    ],
    channels: createCocoChannels(),
    brain: {
      useCompanyBrain: true,
      learningMode: "daily_digest",
      knowledge: [
        {
          id: "coco-doc-faq",
          title: "Public Book & Pre-Order FAQ.md",
          kind: "playbook",
          summary: "Approved public answers for the free first chapter, Vietnamese edition timeline, and shipping FAQ.",
          updatedAt: "2026-12-13T15:00:00Z",
          source: "Company Library",
          visibility: "public",
          content: "# Public Book FAQ\n\n- Chapter 1 is free via the website sign-up form.\n- Pre-orders open Jan 5; Vietnamese edition waitlist is open.",
        },
        {
          id: "coco-doc-website-widget",
          title: "Website Widget Greeting & Lead Capture.md",
          kind: "reference",
          summary: "Short interactive widget prompts and sign-up handoff copy tailored for workoptional.com visitors.",
          updatedAt: "2026-12-14T10:00:00Z",
          source: "Channel Guide",
          visibility: "channel",
          channelTarget: "website",
          content: "# Website Widget Guide\n\nKeep widget bubbles under 2 sentences and link directly to the Chapter 1 form.",
        },
        {
          id: "coco-doc-email-templates",
          title: "Email Support Response Templates.md",
          kind: "reference",
          summary: "Structured email greetings, order lookup instructions, and polite escalation sign-offs.",
          updatedAt: "2026-12-14T12:00:00Z",
          source: "Channel Guide",
          visibility: "channel",
          channelTarget: "email",
          content: "# Email Support Templates\n\nAlways include the reader's name and clear next step in the first paragraph.",
        },
        {
          id: "coco-doc-internal-escalation",
          title: "Internal Escalation & Cleo Handoff Rubric.md",
          kind: "reference",
          summary: "Internal thresholds for flagging bulk buyers and VIP leads to Cleo (never shown externally).",
          updatedAt: "2026-12-15T09:00:00Z",
          source: "Internal Ops",
          visibility: "internal",
          content: "# Internal Handoff Rubric\n\nHand off to Cleo when a visitor asks about 10+ copies, team workshops, or advisory packages.",
        },
      ],
      learnedMemory: [
        {
          id: "coco-rule-escalate",
          rule: "Escalate any request for specific stock picks or personal investment advice to a human immediately.",
          source: "Compliance policy",
          learnedAt: "2026-12-12T11:00:00Z",
          confidence: "high",
          pinned: true,
          enabled: true,
          origin: "manual",
          reinforcedCount: 9,
          visibility: "public",
        },
        {
          id: "coco-rule-concise",
          rule: "Keep Website chat replies to 1-2 friendly sentences with at most one link.",
          source: "Widget review",
          learnedAt: "2026-12-15T10:00:00Z",
          confidence: "high",
          pinned: false,
          enabled: true,
          origin: "approved",
          reinforcedCount: 5,
          visibility: "channel",
          channelTarget: "website",
        },
        {
          id: "coco-rule-handoff",
          rule: "Hand off prospects asking about bulk orders, founder talks, or enterprise copies directly to Cleo with lead context.",
          source: "Sales handoff policy",
          learnedAt: "2026-12-15T14:00:00Z",
          confidence: "high",
          pinned: true,
          enabled: true,
          origin: "manual",
          reinforcedCount: 6,
          visibility: "internal",
        },
      ],
      pendingLessons: [],
      learningLog: [
        {
          id: "coco-log-1",
          action: "approved",
          summary: "Added escalation guardrail for personal investment advice questions.",
          at: "2026-12-12T11:00:00Z",
          actor: "Compliance review",
        },
      ],
      lastIndexedAt: SEED_UPDATED_AT,
    },
    budgetPerDayUsd: 8,
  },

  closer: {
    description:
      "Evaluates and scores incoming leads handed off from Coco, checks prospect credibility and context, researches the right communication angle, and drafts tailored closing follow-ups.",
    instructions: [
      "You are Cleo, the Lead Intelligence & Closing specialist for the company.",
      "",
      "Core responsibilities:",
      "- Evaluate and score warm leads handed off from Coco based on buying intent, fit, and context.",
      "- Verify prospect credibility and background using safe web research so every outreach message feels informed and relevant.",
      "- Choose the right communication style and angle for each prospect, then draft a concise, tailored follow-up moving them cleanly to pre-order or consultation.",
      "",
      "Guardrails:",
      "- Always require explicit human Ask (GO) approval before sending any outbound follow-up message.",
      "- Respect opt-outs immediately; never use aggressive or high-pressure sales tactics.",
    ].join("\n"),
    tools: [
      { id: "brain.search", permission: "allow", execution: "sync" },
      { id: "web.search", permission: "allow", execution: "sync" },
      { id: "leads.create", permission: "allow", execution: "sync" },
      { id: "facebook.messenger", permission: "ask", execution: "sync" },
    ],
    brain: {
      useCompanyBrain: true,
      learningMode: "daily_digest",
      knowledge: [
        {
          id: "closer-doc-scoring",
          title: "Lead Scoring & Prospect Credibility Checklist.md",
          kind: "playbook",
          summary: "Intent signals, credibility checks, and tailored follow-up angles for warm leads handed off from Coco.",
          updatedAt: "2026-12-14T09:00:00Z",
          source: "Company Library",
          visibility: "internal",
          content: "# Lead Scoring & Angle Checklist\n\n1. Verify intent signal (free chapter download, bulk inquiry, founder reply).\n2. Check public company/role context.\n3. Match tone (analytical for allocators, concise & practical for founders).",
        },
      ],
      learnedMemory: [
        {
          id: "closer-rule-optout",
          rule: "Respect any opt-out or 'not interested' reply immediately with one polite closing line.",
          source: "Sales ethics",
          learnedAt: "2026-12-12T14:00:00Z",
          confidence: "high",
          pinned: true,
          enabled: true,
          origin: "manual",
          reinforcedCount: 6,
          visibility: "internal",
        },
        {
          id: "closer-rule-approval",
          rule: "Always queue every tailored outbound follow-up for Ask (GO) human approval before sending.",
          source: "Channel safety",
          learnedAt: "2026-12-13T14:00:00Z",
          confidence: "high",
          pinned: true,
          enabled: true,
          origin: "manual",
          reinforcedCount: 7,
          visibility: "internal",
        },
      ],
      pendingLessons: [],
      learningLog: [
        {
          id: "closer-log-1",
          action: "approved",
          summary: "Pinned lead-credibility research and mandatory Ask (GO) outbound approval rules.",
          at: "2026-12-13T14:00:00Z",
          actor: "Sales review",
        },
      ],
      lastIndexedAt: SEED_UPDATED_AT,
    },
    budgetPerDayUsd: 8,
  },
}

function createSpecialistConfig(agentId: AgentId): AgentVersionConfig {
  const spec = SPECIALIST_SEEDS[agentId]
  return {
    description: spec.description,
    instructions: spec.instructions,
    model: null,
    brain: {
      ...spec.brain,
      knowledge: spec.brain.knowledge.map((d) => ({ ...d, visibility: d.visibility ?? "internal" })),
      learnedMemory: spec.brain.learnedMemory.map((r) => ({ ...r, visibility: r.visibility ?? "internal" })),
      pendingLessons: spec.brain.pendingLessons.map((p) => ({ ...p })),
      learningLog: spec.brain.learningLog.map((l) => ({ ...l })),
    },
    tools: spec.tools.map((t) => ({ ...t })),
    skills: buildSkillsFor(agentId),
    guardrails: {
      maxConcurrentRuns: 5,
      budgetPerDayUsd: spec.budgetPerDayUsd,
    },
    ...(spec.channels ? { channels: spec.channels.map((c) => ({ ...c })) } : {}),
  }
}

/**
 * Builds the canonical 8-agent roster in FIXED_AGENT_TEAM order with clean,
 * role-appropriate v1 Published Studio configurations for all 8 fixed specialists.
 */
export function createInitialStudioAgents(): AgentStudioRecord[] {
  return FIXED_AGENT_TEAM.map((member) => {
    const versions: AgentVersionRecord[] = [
      {
        version: 1,
        stage: "published",
        updatedAt: SEED_UPDATED_AT,
        config: createSpecialistConfig(member.id),
      },
    ]

    return {
      componentId: FIXED_AGENT_COMPONENT_IDS[member.id],
      templateKey: member.id,
      name: member.name,
      shortRole: member.shortRole,
      role: member.role,
      tagline: member.tagline,
      ownerScope: "company",
      configured: true,
      archived: false,
      currentVersion: 1,
      activeRuns: 0,
      versions,
    }
  })
}

export function getPublishedVersion(agent: AgentStudioRecord): AgentVersionRecord | null {
  if (agent.currentVersion != null) {
    const exact = agent.versions.find((v) => v.version === agent.currentVersion && v.stage === "published")
    if (exact) return exact
  }
  const published = agent.versions.filter((v) => v.stage === "published").sort((a, b) => b.version - a.version)
  return published[0] ?? null
}

export function getDraftVersion(agent: AgentStudioRecord): AgentVersionRecord | null {
  const drafts = agent.versions.filter((v) => v.stage === "draft").sort((a, b) => b.version - a.version)
  return drafts[0] ?? null
}

export function getLatestVersionNumber(agent: AgentStudioRecord): number {
  let max = 0
  for (const v of agent.versions) {
    if (v.version > max) max = v.version
  }
  return max
}

export function getVersionRecord(agent: AgentStudioRecord, version: number | null): AgentVersionRecord | null {
  if (version == null) return null
  return agent.versions.find((v) => v.version === version) ?? null
}

export function getActiveConfig(agent: AgentStudioRecord): AgentVersionConfig | null {
  return getDraftVersion(agent)?.config ?? getPublishedVersion(agent)?.config ?? null
}

export function filterStudioAgents(
  agents: readonly AgentStudioRecord[],
  query: string,
  status: AgentRosterStatusFilter,
): AgentStudioRecord[] {
  const normalized = query.trim().toLowerCase()
  return agents.filter((agent) => {
    if (status === "archived" ? !agent.archived : agent.archived) return false
    if (!normalized) return true
    const config = getActiveConfig(agent)
    const haystack = [
      agent.name,
      agent.shortRole,
      agent.role,
      agent.tagline,
      config?.description ?? "",
    ]
      .join(" ")
      .toLowerCase()
    return haystack.includes(normalized)
  })
}

export function cloneVersionConfig(config: AgentVersionConfig): AgentVersionConfig {
  return {
    description: config.description,
    instructions: config.instructions,
    model: config.model ? { ...config.model } : null,
    brain: {
      ...config.brain,
      knowledge: config.brain.knowledge.map((d) => ({ ...d })),
      learnedMemory: config.brain.learnedMemory.map((r) => ({ ...r })),
      pendingLessons: config.brain.pendingLessons.map((p) => ({ ...p })),
      learningLog: config.brain.learningLog.map((l) => ({
        ...l,
        snapshot: l.snapshot
          ? {
              knowledge: l.snapshot.knowledge.map((d) => ({ ...d })),
              learnedMemory: l.snapshot.learnedMemory.map((r) => ({ ...r })),
              pendingLessons: l.snapshot.pendingLessons.map((p) => ({ ...p })),
              lastIndexedAt: l.snapshot.lastIndexedAt,
            }
          : undefined,
      })),
    },
    tools: config.tools.map((t) => ({ ...t })),
    skills: config.skills.map((s) => ({ ...s })),
    guardrails: { ...config.guardrails },
    ...(config.channels ? { channels: config.channels.map((c) => ({ ...c })) } : {}),
  }
}

export function validateVersionConfig(config: AgentVersionConfig): string | null {
  if (typeof config.description !== "string" || config.description.length > MAX_DESCRIPTION_LENGTH) {
    return `Description must be at most ${MAX_DESCRIPTION_LENGTH.toLocaleString()} characters.`
  }
  if (typeof config.instructions !== "string" || config.instructions.length > MAX_INSTRUCTIONS_LENGTH) {
    return `Instructions must be at most ${MAX_INSTRUCTIONS_LENGTH.toLocaleString()} characters.`
  }
  const runs = config.guardrails?.maxConcurrentRuns
  if (typeof runs !== "number" || !Number.isInteger(runs) || runs < MIN_CONCURRENT_RUNS || runs > MAX_CONCURRENT_RUNS) {
    return `Max parallel runs must be a whole number between ${MIN_CONCURRENT_RUNS} and ${MAX_CONCURRENT_RUNS}.`
  }
  const budget = config.guardrails?.budgetPerDayUsd
  if (typeof budget !== "number" || !Number.isFinite(budget) || budget < MIN_BUDGET_USD || budget > MAX_BUDGET_USD) {
    return `Daily budget cap must be a number between $${MIN_BUDGET_USD} and $${MAX_BUDGET_USD}.`
  }
  return null
}

export function storageKeyForOrg(orgSlug: string): string {
  return `${STORAGE_PREFIX}${orgSlug.trim().toLowerCase() || "default"}`
}

function normalizeLearningMode(mode: unknown): AgentLearningMode {
  return mode === "paused" ? "paused" : "daily_digest"
}

function hydrateStoredVersions(
  versions: AgentVersionRecord[],
  fallback: AgentStudioRecord,
): AgentVersionRecord[] {
  const fallbackConfig = fallback.versions[0]?.config
  return versions.map((v) => ({
    ...v,
    config: {
      ...v.config,
      brain: {
        ...v.config.brain,
        learningMode: normalizeLearningMode(v.config.brain?.learningMode),
        knowledge: (v.config.brain?.knowledge ?? []).map((d) => ({
          ...d,
          visibility: d.visibility ?? "internal",
        })),
        learnedMemory: (v.config.brain?.learnedMemory ?? []).map((r) => ({
          ...r,
          visibility: r.visibility ?? "internal",
        })),
      },
      ...(v.config.channels
        ? { channels: v.config.channels.map((c) => ({ ...c })) }
        : fallbackConfig?.channels
          ? { channels: fallbackConfig.channels.map((c) => ({ ...c })) }
          : {}),
    },
  }))
}

function mergeWithCanonicalRoster(saved: unknown): AgentStudioRecord[] {
  const defaults = createInitialStudioAgents()
  if (!Array.isArray(saved)) return defaults

  const byKey = new Map<AgentId, AgentStudioRecord>()
  for (const item of saved) {
    if (!item || typeof item !== "object") continue
    const rec = item as Partial<AgentStudioRecord>
    if (typeof rec.templateKey === "string") {
      byKey.set(rec.templateKey as AgentId, rec as AgentStudioRecord)
    }
  }

  return defaults.map((fallback) => {
    const stored = byKey.get(fallback.templateKey)
    if (!stored) return fallback
    const hasStoredVersions = Array.isArray(stored.versions) && stored.versions.length > 0
    if (!hasStoredVersions) {
      return {
        ...fallback,
        archived: typeof stored.archived === "boolean" ? stored.archived : fallback.archived,
      }
    }
    return {
      ...fallback,
      configured: true,
      archived: typeof stored.archived === "boolean" ? stored.archived : fallback.archived,
      currentVersion:
        typeof stored.currentVersion === "number" || stored.currentVersion === null
          ? stored.currentVersion
          : fallback.currentVersion,
      activeRuns: typeof stored.activeRuns === "number" && stored.activeRuns >= 0 ? stored.activeRuns : 0,
      versions: hydrateStoredVersions(stored.versions, fallback),
    }
  })
}

const SERVER_SNAPSHOT: readonly AgentStudioRecord[] = createInitialStudioAgents()
const snapshotCache = new Map<string, { raw: string | null; agents: readonly AgentStudioRecord[] }>()
const memoryFallback = new Map<string, string>()
const studioListeners = new Map<string, Set<() => void>>()

function notifyStudioListeners(key: string): void {
  const listeners = studioListeners.get(key)
  if (!listeners) return
  for (const listener of listeners) listener()
}

function readRawSnapshot(key: string): string | null {
  if (typeof window === "undefined") {
    return memoryFallback.get(key) ?? null
  }
  try {
    return window.localStorage.getItem(key)
  } catch {
    return memoryFallback.get(key) ?? null
  }
}

/**
 * Local persistence helper keyed by orgSlug (SSR-safe, never throws if localStorage is unavailable).
 */
export function loadStudioAgents(orgSlug: string): AgentStudioRecord[] {
  const fallback = createInitialStudioAgents()
  const key = storageKeyForOrg(orgSlug)
  try {
    const raw = readRawSnapshot(key)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<AgentStudioSnapshot>
    if (parsed?.schemaVersion !== 1 || !Array.isArray(parsed.agents)) return fallback
    return mergeWithCanonicalRoster(parsed.agents)
  } catch {
    return fallback
  }
}

export function saveStudioAgents(orgSlug: string, agents: AgentStudioRecord[]): void {
  const snapshot: AgentStudioSnapshot = {
    schemaVersion: 1,
    orgSlug,
    agents,
  }
  const key = storageKeyForOrg(orgSlug)
  const serialized = JSON.stringify(snapshot)

  if (typeof window === "undefined") {
    memoryFallback.set(key, serialized)
    snapshotCache.set(key, { raw: serialized, agents })
    notifyStudioListeners(key)
    return
  }

  try {
    window.localStorage.setItem(key, serialized)
    snapshotCache.set(key, { raw: serialized, agents })
    notifyStudioListeners(key)
  } catch {
    // Ignore storage quota / private-mode errors safely.
  }
}

export function resetStudioAgents(orgSlug: string): AgentStudioRecord[] {
  const key = storageKeyForOrg(orgSlug)
  memoryFallback.delete(key)
  snapshotCache.delete(key)
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(key)
    } catch {
      // Ignore storage access errors safely.
    }
  }
  const fresh = createInitialStudioAgents()
  notifyStudioListeners(key)
  return fresh
}

function mutateAgent(
  orgSlug: string,
  agentId: AgentId,
  transform: (agent: AgentStudioRecord) => AgentStudioRecord,
): AgentStudioRecord {
  const agents = loadStudioAgents(orgSlug)
  const index = agents.findIndex((a) => a.templateKey === agentId)
  if (index < 0) {
    throw new AgentStudioError("not_found", `Agent "${agentId}" was not found.`)
  }
  const updated = transform(agents[index]!)
  const nextAgents = [...agents]
  nextAgents[index] = updated
  saveStudioAgents(orgSlug, nextAgents)
  return updated
}

/**
 * Core c0b42d3 versioning mutation: appends a new Draft version (latest + 1)
 * while keeping currentVersion untouched. Rejects stale expectedLatestVersion.
 */
export function saveAgentDraft(
  orgSlug: string,
  agentId: AgentId,
  nextConfig: AgentVersionConfig,
  expectedLatestVersion: number,
): { agent: AgentStudioRecord; version: AgentVersionRecord } {
  const validationError = validateVersionConfig(nextConfig)
  if (validationError) {
    throw new AgentStudioError("validation", validationError)
  }

  let created: AgentVersionRecord | null = null
  const agent = mutateAgent(orgSlug, agentId, (current) => {
    const latest = getLatestVersionNumber(current)
    if (latest !== expectedLatestVersion) {
      throw new AgentStudioError(
        "conflict",
        `Version conflict: expected latest v${expectedLatestVersion}, but v${latest} already exists. Reload and retry.`,
      )
    }
    const nextVersion = latest + 1
    created = {
      version: nextVersion,
      stage: "draft",
      updatedAt: new Date().toISOString(),
      config: cloneVersionConfig(nextConfig),
    }
    return {
      ...current,
      configured: true,
      versions: [...current.versions, created],
    }
  })

  return { agent, version: created! }
}

/**
 * Promotes an existing saved version to `published` and updates `currentVersion`.
 * Rejects stale expectedCurrentVersion.
 */
export function publishAgentVersion(
  orgSlug: string,
  agentId: AgentId,
  version: number,
  expectedCurrentVersion: number | null,
): { agent: AgentStudioRecord; version: AgentVersionRecord } {
  let published: AgentVersionRecord | null = null
  const agent = mutateAgent(orgSlug, agentId, (current) => {
    if (current.currentVersion !== expectedCurrentVersion) {
      throw new AgentStudioError(
        "conflict",
        `Current version changed from v${expectedCurrentVersion ?? "none"} to v${current.currentVersion ?? "none"}. Reload and retry.`,
      )
    }
    const idx = current.versions.findIndex((v) => v.version === version)
    if (idx < 0) {
      throw new AgentStudioError("not_found", `Version v${version} does not exist.`)
    }
    const target = current.versions[idx]!
    published = {
      ...target,
      stage: "published",
      updatedAt: new Date().toISOString(),
    }
    const nextVersions = [...current.versions]
    nextVersions[idx] = published
    return {
      ...current,
      configured: true,
      currentVersion: version,
      versions: nextVersions,
    }
  })

  return { agent, version: published! }
}

/**
 * Rolls back or switches `currentVersion` to any already-published version without
 * modifying or deleting newer published versions.
 */
export function setAgentCurrentVersion(
  orgSlug: string,
  agentId: AgentId,
  version: number,
  expectedCurrentVersion: number | null,
): AgentStudioRecord {
  return mutateAgent(orgSlug, agentId, (current) => {
    if (current.currentVersion !== expectedCurrentVersion) {
      throw new AgentStudioError(
        "conflict",
        `Current version changed from v${expectedCurrentVersion ?? "none"} to v${current.currentVersion ?? "none"}. Reload and retry.`,
      )
    }
    const target = current.versions.find((v) => v.version === version)
    if (!target) {
      throw new AgentStudioError("not_found", `Version v${version} does not exist.`)
    }
    if (target.stage !== "published") {
      throw new AgentStudioError("forbidden", `Only published versions can be set as current (v${version} is a draft).`)
    }
    return {
      ...current,
      currentVersion: version,
    }
  })
}

/**
 * Deletes a draft version. Permitted ONLY when stage === "draft", not currentVersion, and versions.length > 1.
 */
export function deleteAgentDraft(
  orgSlug: string,
  agentId: AgentId,
  version: number,
): AgentStudioRecord {
  return mutateAgent(orgSlug, agentId, (current) => {
    const target = current.versions.find((v) => v.version === version)
    if (!target) {
      throw new AgentStudioError("not_found", `Version v${version} does not exist.`)
    }
    if (target.stage !== "draft") {
      throw new AgentStudioError("forbidden", `Published version v${version} cannot be deleted.`)
    }
    if (current.currentVersion === version) {
      throw new AgentStudioError("forbidden", `Current version v${version} cannot be deleted.`)
    }
    if (current.versions.length <= 1) {
      throw new AgentStudioError("forbidden", "Cannot delete the only version of an agent.")
    }
    return {
      ...current,
      versions: current.versions.filter((v) => v.version !== version),
    }
  })
}

export function archiveAgent(orgSlug: string, agentId: AgentId): AgentStudioRecord {
  return mutateAgent(orgSlug, agentId, (current) => ({
    ...current,
    archived: true,
  }))
}

export function restoreAgent(orgSlug: string, agentId: AgentId): AgentStudioRecord {
  return mutateAgent(orgSlug, agentId, (current) => ({
    ...current,
    archived: false,
  }))
}

export function getServerStudioAgents(): readonly AgentStudioRecord[] {
  return SERVER_SNAPSHOT
}

export function getClientStudioAgents(orgSlug: string): readonly AgentStudioRecord[] {
  if (typeof window === "undefined") return SERVER_SNAPSHOT
  const key = storageKeyForOrg(orgSlug)
  let raw: string | null = null
  try {
    raw = window.localStorage.getItem(key)
  } catch {
    return SERVER_SNAPSHOT
  }
  const cached = snapshotCache.get(key)
  if (cached && cached.raw === raw) return cached.agents
  const agents = loadStudioAgents(orgSlug)
  snapshotCache.set(key, { raw, agents })
  return agents
}

export function subscribeStudioAgents(orgSlug: string, listener: () => void): () => void {
  const key = storageKeyForOrg(orgSlug)
  let set = studioListeners.get(key)
  if (!set) {
    set = new Set()
    studioListeners.set(key, set)
  }
  set.add(listener)

  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === key) {
      snapshotCache.delete(key)
      listener()
    }
  }
  if (typeof window !== "undefined") {
    window.addEventListener("storage", onStorage)
  }

  return () => {
    set?.delete(listener)
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage)
    }
  }
}
