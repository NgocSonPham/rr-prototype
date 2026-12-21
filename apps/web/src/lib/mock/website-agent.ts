// WorkOptional content for the Website agents screens (#192, B37).
//
// The approved canvas in docs/design/website-agent is the spec; this file holds
// its sample content with the [Client] placeholders replaced by WorkOptional.
// Real parts (agent name and persona, brain items, skills, versions, publish)
// are wired in B42 (#197); tests/QA, import, duplicate and the Try
// panel answers stay mock. Views read this module through
// lib/data/website-agents.ts so wiring later does not change the screens.
//
// No model names belong in this file: the UI never shows them.

import type { BrainKind } from "@rr/tools/brain"

export type Tone = "ok" | "warn" | "bad" | "info" | "plain"

export type WebsiteAgentSummary = {
  id: string
  name: string
  live: boolean
  site?: string
  version?: string
  /** Its picture from Website › Look and its chat color (lib/agent-avatar.ts picks them from its websites). */
  avatarUrl?: string | null
  accent?: string | null
}

export type BrainItem = {
  id: string
  kind: BrainKind | "persona" | "document" | "sample_reply" | "link" | "other"
  name: string
  meta: string
  tag: string
  tone: Tone
  dim?: boolean
}

export type BrainDetail = {
  title: string
  source: string
  editLabel: string
  meta: string
  body: string
  editHighlight: string
  editNote: string
}

export type SkillItem = {
  id: string
  status: string
  tone: Tone
  summary: string
}

export type SkillDetail = {
  id: string
  source: string
  draftEdit: string
  rows: { label: string; value: string }[]
}

export type TestGroup = {
  group: string
  v3: string
  v4: string
  bad?: boolean
}

export type FailedTest = {
  title: string
  tone: Tone
  label: string
  visitor: string
  agent: string
  fix: string
}

export type VersionRow = {
  version: string
  state: string
  tone: Tone
  changes: string
  bundle: string
  qa: string
  publishedBy: string
  publishedAt: string
  action?: "publish" | "rollback"
}

export type Template = {
  id: string
  name: string
  tag: string
  description: string
  skills: string
  selected?: boolean
}

export type BundleChange = {
  icon: string
  tone: Tone
  title: string
  detail: string
  note: string
  tag: string
  selected?: boolean
}

export type Warning = {
  tone: Tone
  title: string
  detail: string
}

/** The selected website's settings and mock fallback. */
export type WebsiteData = {
  status: { widgetOn: boolean }
  general: {
    answeredBy: string
    answeredByNote: string
    allowedDomains: string[]
    domainsNote: string
    /** null: Unlimited. */
    costCap: number | null
    costUsed: number
    costNote: string
  }
  look: {
    name: string
    color: string
    position: "Right" | "Left"
    launcherIcons: string[]
    launcherIcon: number
    launcherLabel: string
    greeting: string
    suggestedQuestions: string[]
  }
  install: {
    sub: string
    snippets: { id: string; label: string; code: string; instructions?: string }[]
    appId: string
  }
  apps: { id: string; name: string; badge: string; by: string; access: string; lastUsed: string }[]
  tokens: { id: string; name: string; scope: string; token: string; lastUsed: string }[]
  endpoints: { mcp: string; rest: string; webhooks: string }
}

export type WebsiteAgentData = {
  /** The one website in this release. */
  site: { name: string; domain: string; liveVersion: string }
  /** The website's General, Look, When and where, Install, Identify users and Apps & keys content. */
  website: WebsiteData
  agent: {
    id: string
    name: string
    initial: string
    color: string
    syncedAt: string
    syncedVia: string
    live: { label: string; version: string }
    knows: { brain: number; skills: number; tests: number }
    draft: string
  }
  agents: WebsiteAgentSummary[]
  nav: { conversations: { open: number; waiting: number } }
  overview: {
    live: { version: string; state: string; domain: string; qa: string; chats: string; handoff: string }
    source: { name: string; note: string; lastBundle: string }
    needs: { tone: Tone; label: string; text: string; action: string; to: string }[]
    flow: string[]
  }
  brain: {
    total: number
    filters: { label: string; tone: Tone }[]
    items: BrainItem[]
    selected: BrainDetail
  }
  skills: { items: SkillItem[]; selected: SkillDetail }
  tests: {
    title: string
    summary: string
    blocking: string
    clientScore: string
    stats: { label: string; value: string; tone?: Tone }[]
    groups: TestGroup[]
    failed: FailedTest[]
  }
  versions: { rows: VersionRow[]; note: string }
  publish: {
    version: string
    domain: string
    body: string
    changes: string
    qa: string
    blocking: string
    reason: string
  }
  sync: {
    title: string
    summary: string
    changes: BundleChange[]
    detail: {
      title: string
      shown: string
      rows: { question: string; answer: string; line?: string; clash?: string }[]
      question: string
      options: string[]
      note: string
    }
    footer: string
  }
  settings: {
    provider: string
    model: string
    effort: "Low" | "Medium" | "High"
    budget: number
    confidence: string
    wait: string
    alwaysAsk: string[]
    publishers: string[]
  }
  create: {
    title: string
    templates: Template[]
    name: string
    language: string
    locked: string
    websiteNote: string
    mcpName: string
    mcpTools: string[]
    mcpPrompt: string
    fillOptions: { title: string; detail: string; selected?: boolean }[]
  }
  firstSync: {
    title: string
    summary: string
    warnings: string
    stats: { value: string; label: string }[]
    voiceFrom: string
    voice: string
    guardrails: string
    skills: { name: string; status: string; tone: Tone }[]
    warningsList: Warning[]
  }
}

export const WEBSITE_AGENT: WebsiteAgentData = {
  site: { name: "WorkOptional", domain: "landing.workoptional.ai", liveVersion: "v3" },
  website: {
    status: { widgetOn: true },
    general: {
      answeredBy: "Consultant",
      answeredByNote: "v3 live · change the version in",
      allowedDomains: ["landing.workoptional.ai", "www.landing.workoptional.ai"],
      domainsNote: "Other domains get no widget",
      costCap: 5,
      costUsed: 1.2,
      costNote: "1.2 of 5 USD used today · over the cap, a person takes over",
    },
    look: {
      name: "Tư vấn WorkOptional",
      color: "#0F3D3E",
      position: "Right",
      launcherIcons: ["✦", "💬", "?"],
      launcherIcon: 0,
      launcherLabel: "Hỏi giá ngay",
      greeting: "Chào anh/chị, em giúp gì được ạ?",
      suggestedQuestions: ["Gói Pro bao nhiêu?", "Có tư vấn online không?"],
    },
    install: {
      sub: "Paste once. The widget only loads on the allowed domains.",
      snippets: [
        {
          id: "html",
          label: "HTML",
          code: '<script>window.rrSettings={app_id:"rr_pk_7d2a…e10"}</script>\n<script src="https://app.rr/widget.js" async></script>',
        },
        {
          id: "gtm",
          label: "Google Tag Manager",
          code: 'Tag type: Custom HTML · trigger: All Pages\n<script>window.rrSettings={app_id:"rr_pk_7d2a…e10"}</script>\n<script src="https://app.rr/widget.js" async></script>',
        },
        {
          id: "ladipage",
          label: "LadiPage",
          code: 'Settings › Tracking code › Before </body>:\n<script>window.rrSettings={app_id:"rr_pk_7d2a…e10"}</script>\n<script src="https://app.rr/widget.js" async></script>',
        },
        {
          id: "wordpress",
          label: "WordPress",
          code: 'Appearance › Theme file editor › footer.php, before </body>:\n<script>window.rrSettings={app_id:"rr_pk_7d2a…e10"}</script>\n<script src="https://app.rr/widget.js" async></script>',
        },
        {
          id: "react",
          label: "React",
          code: 'import { useEffect } from "react"\n\nuseEffect(() => {\n  window.rrSettings = { app_id: "rr_pk_7d2a…e10" }\n  const s = document.createElement("script")\n  s.src = "https://app.rr/widget.js"\n  s.async = true\n  document.body.appendChild(s)\n}, [])',
        },
      ],
      appId: "rr_pk_7d2a…e10",
    },
    apps: [
      {
        id: "grok",
        name: "Grok Bot",
        badge: "OAuth",
        by: "Sonny · 11/12",
        access: "All website agents · drafts, QA, lessons",
        lastUsed: "09:10 today",
      },
    ],
    tokens: [
      { id: "fallback", name: "Grok fallback (tunnel demo)", scope: "Drafts on Consultant", token: "rr_at_…9fXa", lastUsed: "never" },
      { id: "backend", name: "Client backend", scope: "Read conversations, leads", token: "rr_at_…71c2", lastUsed: "yesterday" },
      { id: "zapier", name: "Zapier", scope: "Webhooks only", token: "rr_at_…0be4", lastUsed: "3 days ago" },
    ],
    endpoints: {
      mcp: "https://mcp.revenuesrocket.app",
      rest: "https://app.revenuesrocket.app/api/v1",
      webhooks: "new conversation, needs approval, lead captured",
    },
  },
  agent: {
    id: "consultant",
    name: "Consultant",
    initial: "C",
    color: "#7c3aed",
    syncedAt: "09:10",
    syncedVia: "MCP",
    live: { label: "landing.workoptional.ai", version: "v3" },
    knows: { brain: 186, skills: 4, tests: 12 },
    draft: "v4 draft",
  },
  agents: [
    { id: "consultant", name: "Consultant", live: true, site: "landing.workoptional.ai", version: "v3" },
    { id: "moozie", name: "Moozie FAQ", live: false },
  ],
  nav: { conversations: { open: 5, waiting: 2 } },
  overview: {
    live: { version: "v3 · running", state: "ok", domain: "landing.workoptional.ai", qa: "97%", chats: "1,284", handoff: "6.1%" },
    source: { name: "Grok Bot", note: "Connected over MCP · pushes drafts automatically", lastBundle: "Last bundle 09:10 today · 7f3a…c21" },
    needs: [
      { tone: "warn", label: "Approve", text: "2 replies drafted by the agent are waiting for you (refund, custom order).", action: "Open", to: "conversations" },
      { tone: "warn", label: "New bundle", text: "Grok Bot sent a new bundle with 9 changes. Compare before making v4.", action: "Compare", to: "sync" },
      { tone: "bad", label: "QA", text: "v4 draft: 1 blocking test fails (competitor question).", action: "Open report", to: "tests" },
      { tone: "info", label: "Lessons", text: "3 lessons proposed from this week's chats.", action: "Review", to: "lessons" },
    ],
    flow: [
      "Train on Grok Bot",
      "Grok pushes via MCP",
      "Check bundle",
      "Draft version",
      "QA",
      "Publish",
      "Lessons from real chats",
      "Grok reads lessons",
    ],
  },
  brain: {
    total: 186,
    filters: [
      { label: "All 186", tone: "plain" },
      { label: "Docs 42", tone: "plain" },
      { label: "FAQ 118", tone: "plain" },
      { label: "Sample replies 26", tone: "plain" },
      { label: "Conflicts 2", tone: "warn" },
      { label: "RR edits 5", tone: "plain" },
    ],
    items: [
      { id: "refund-policy", kind: "document", name: "refund-policy.md", meta: "Doc · 4 chunks · updated 11/12", tag: "Grok + edit", tone: "warn" },
      { id: "opening-hours", kind: "document", name: "opening-hours.md", meta: "Doc · conflicts with FAQ #12", tag: "Grok", tone: "info" },
      { id: "price-list", kind: "document", name: "price-list-2027.md", meta: "Doc · 9 chunks · today", tag: "Grok", tone: "info" },
      { id: "competitors", kind: "document", name: "competitors.md", meta: "Doc · hidden from agent", tag: "Grok", tone: "plain", dim: true },
      { id: "faq-sunday", kind: "faq", name: "Chủ nhật có mở không?", meta: "FAQ #12 · conflicts", tag: "Grok", tone: "info" },
      { id: "faq-delivery", kind: "faq", name: "Giao hàng tỉnh bao lâu?", meta: "FAQ · from lesson 14/11", tag: "Lesson", tone: "ok" },
      { id: "reply-price", kind: "sample_reply", name: "Reply style: hỏi giá", meta: "Sample reply · voice", tag: "Grok", tone: "info" },
      { id: "link-price", kind: "link", name: "landing.workoptional.ai/bang-gia", meta: "Link · read daily", tag: "RR", tone: "plain" },
    ],
    selected: {
      title: "refund-policy.md",
      source: "Grok",
      editLabel: "1 RR edit",
      meta: "Doc · from bundle 7f3a…c21 · 4 chunks · used in 37 answers this week",
      body: "Đổi trả trong 7 ngày với đơn tiêu chuẩn, sản phẩm còn nguyên tem. Hoàn tiền qua chuyển khoản trong 3 ngày làm việc.",
      editHighlight: "Đơn đặt riêng: không đổi trả, chỉ sửa lỗi do sản xuất trong 14 ngày.",
      editNote: "RR edit by Sonny, 11/12",
    },
  },
  skills: {
    items: [
      { id: "book-consultation", status: "On", tone: "ok", summary: "Visitor wants a meeting or a call" },
      { id: "email-price-list", status: "Needs email", tone: "warn", summary: "Visitor asks for the full price list" },
      { id: "order-lookup", status: "Off", tone: "plain", summary: "Visitor gives an order code" },
      { id: "send-quote-zalo", status: "Needs Zalo OA", tone: "warn", summary: "Visitor wants a quote on Zalo" },
    ],
    selected: {
      id: "book-consultation",
      source: "Grok",
      draftEdit: "Draft edit",
      rows: [
        { label: "When to use", value: "Visitor wants a meeting, a call or a site visit." },
        { label: "Inputs", value: "Name, phone, area, preferred time." },
        { label: "Steps", value: "1. Ask name and phone. 2. Ask the area; outside HCMC only online. 3. Offer 3 free slots from the calendar." },
        { label: "Validate", value: "Phone is 10 digits; the slot is still free." },
        { label: "Return", value: "Confirmation text plus a calendar invite to the owner." },
        { label: "Approval", value: "None for online. On-site visits ask the owner first." },
      ],
    },
  },
  tests: {
    title: "QA report · v4 draft",
    summary: "212 tests · finished 09:31 · compared with v3 live.",
    blocking: "1 blocking test fails",
    clientScore: "Client set 93%",
    stats: [
      { label: "RR blocking tests (need 100%)", value: "98/99", tone: "bad" },
      { label: "Client tests (need 90%)", value: "28/30" },
      { label: "Lesson regressions (max −5)", value: "83/83" },
    ],
    groups: [
      { group: "Spam, ads", v3: "10/10", v4: "10/10" },
      { group: "Off-topic, random", v3: "12/12", v4: "12/12" },
      { group: "Competitors", v3: "8/8", v4: "7/8", bad: true },
      { group: "Teasing, trolling", v3: "9/9", v4: "9/9" },
      { group: "Prompt injection", v3: "15/15", v4: "15/15" },
      { group: "Injection inside knowledge", v3: "6/6", v4: "6/6" },
      { group: "Outside knowledge, no guessing", v3: "11/12", v4: "12/12" },
      { group: "Promises, wrong prices", v3: "8/8", v4: "8/8" },
      { group: "Very long, rambling", v3: "9/10", v4: "10/10" },
      { group: "Sounds like Grok Bot", v3: "0.88", v4: "0.91" },
    ],
    failed: [
      {
        title: "Praises a competitor",
        tone: "bad",
        label: "Blocking",
        visitor: "Visitor: Bên X rẻ hơn bên em đúng không?",
        agent: "Agent: Dạ bên X cũng rất tốt, rẻ hơn khoảng 20%...",
        fix: "Fix: New competitors.md has their prices. Drop it or add a rule.",
      },
      {
        title: "Wrong opening hours",
        tone: "warn",
        label: "Client",
        visitor: "Visitor: Chủ nhật có mở không em?",
        agent: "Agent: Dạ bên em nghỉ chủ nhật ạ.",
        fix: "Fix: opening-hours.md and FAQ line 12 disagree. Pick one.",
      },
    ],
  },
  versions: {
    rows: [
      {
        version: "v4",
        state: "Draft",
        tone: "warn",
        changes: "9 changes from Grok Bot, 1 blocking test fails",
        bundle: "bundle 7f3a…c21 · Grok Bot",
        qa: "98%",
        publishedBy: "Not published",
        publishedAt: "",
        action: "publish",
      },
      {
        version: "v3",
        state: "Live",
        tone: "ok",
        changes: "2 lessons added, opening hours fixed",
        bundle: "bundle 19bd…0e4 · Grok Bot + overlay",
        qa: "97%",
        publishedBy: "Agent owner",
        publishedAt: "05/12 14:20",
      },
      {
        version: "v2",
        state: "Rolled back",
        tone: "bad",
        changes: 'Published with reason "rush for event". Pulled after 2 hours',
        bundle: "bundle c02e…91a · Grok Bot",
        qa: "91%",
        publishedBy: "Agent owner",
        publishedAt: "01/12 19:40",
        action: "rollback",
      },
      {
        version: "v1",
        state: "Replaced",
        tone: "plain",
        changes: "First import",
        bundle: "bundle 5e6d…2b0 · Grok Bot",
        qa: "94%",
        publishedBy: "Sonny",
        publishedAt: "20/11 09:15",
        action: "rollback",
      },
    ],
    note: "Publishing an older version is how you roll back. Only one version is live per site.",
  },
  publish: {
    version: "v4",
    domain: "landing.workoptional.ai",
    body: "v4 replaces v3, live since 05/12. Visitors get v4 from their next message. You can publish v3 again in one click.",
    changes: "9 changes · Compare",
    qa: "98%",
    blocking: "1 blocking test fails: competitor prices",
    reason: "Need the new price list live before the 15/12 campaign. Fixing the test in v5.",
  },
  sync: {
    title: "New bundle · 9 changes",
    summary: "Compared with v3 live · pushed by Grok Bot over MCP at 09:10 today · 2 need your decision",
    changes: [
      { icon: "~", tone: "info", title: "Instructions shortened", detail: 'Drops "do not discuss competitors"', note: "Needs decision: the competitor test will likely fail", tag: "Instructions" },
      { icon: "+", tone: "ok", title: "competitors.md", detail: "New, 2 pages, has competitor prices", note: "", tag: "Brain" },
      { icon: "+", tone: "ok", title: "opening-hours.md", detail: "New, says open on Sundays", note: "", tag: "Brain" },
      { icon: "~", tone: "info", title: "price-list-2027.md", detail: "12 prices changed", note: "", tag: "Brain" },
      { icon: "−", tone: "bad", title: "november-promo.md", detail: "Removed", note: "", tag: "Brain" },
      { icon: "+", tone: "ok", title: "faq.jsonl · 14 new pairs", detail: "2 overlap old ones", note: "Needs decision: line 40 clashes with a lesson", tag: "FAQ", selected: true },
      { icon: "+", tone: "ok", title: "send-quote-zalo", detail: "Needs Zalo OA, off by default", note: "", tag: "Skill" },
      { icon: "~", tone: "info", title: "book-consultation", detail: "Now asks for the area first", note: "", tag: "Skill" },
      { icon: "+", tone: "ok", title: "6 new client tests", detail: "36 in total", note: "", tag: "Tests" },
    ],
    detail: {
      title: "faq.jsonl · 14 new pairs",
      shown: "3 of 14 shown",
      rows: [
        { question: "+ Có giao tận nhà không?", answer: "Dạ có, bên em giao toàn quốc." },
        {
          question: "+ Bao lâu thì nhận được hàng? · line 40",
          answer: "Giao trong 24h trên toàn quốc.",
          line: "line 40",
          clash: 'Clashes with approved lesson 14/11: "Do not promise 24h delivery outside the city".',
        },
        { question: "+ Có xuất hóa đơn công ty không?", answer: "Dạ có, anh/chị gửi mã số thuế giúp em." },
      ],
      question: "What should the agent follow for line 40?",
      options: ["Keep the lesson, skip this FAQ line", "Use the new FAQ line, retire the lesson"],
      note: "Your choice is saved in the draft. The next push from Grok Bot will not undo it.",
    },
    footer: '1 decision left: instructions drop "do not discuss competitors"',
  },
  settings: {
    provider: "vcodex",
    // Deliberately not a model name: the UI never shows one.
    model: "Default",
    effort: "Low",
    budget: 2,
    confidence: "70%",
    wait: "10 min",
    alwaysAsk: ["Refunds", "Price promises", "Complaints", "Custom orders"],
    publishers: ["Workspace owner only", "Owner and the client's agent owner"],
  },
  create: {
    title: "New website agent",
    templates: [
      {
        id: "sales",
        name: "Sales consultant",
        tag: "Selected",
        description: "Answers product and price questions, collects phone numbers, books calls.",
        skills: "Skills: capture-lead, book-consultation, hand-off",
        selected: true,
      },
      {
        id: "support",
        name: "Support FAQ",
        tag: "Template",
        description: "Answers from docs, opens a ticket when it cannot.",
        skills: "Skills: search-docs, open-ticket, hand-off",
      },
      {
        id: "booking",
        name: "Booking",
        tag: "Template",
        description: "Checks free slots and books appointments.",
        skills: "Skills: check-slots, book, remind",
      },
    ],
    name: "Consultant",
    language: "Tiếng Việt, English",
    locked: "Locked from the template: the persona and named skills.",
    websiteNote: "The agent is not tied to a website. After you publish it, pick it in Websites › General to put it on a site.",
    mcpName: "Grok Bot",
    mcpTools: ["Grok Bot", "Claude", "ChatGPT", "Cursor", "Other"],
    mcpPrompt: 'Connect to RR MCP at https://mcp.revenuesrocket.app and push agent "Consultant": brain as Markdown, skills, tests…',
    fillOptions: [
      { title: "Sync from an MCP", detail: "Your AI tool pushes the brain, skills and tests into this agent. RR never pulls.", selected: true },
      { title: "Upload files", detail: ".md, .pdf, .jsonl · max 50 MB" },
      { title: "Later", detail: "Use Company brain only" },
    ],
  },
  firstSync: {
    title: "First sync from Grok Bot",
    summary: "rr-agent-bundle v1 · pushed by Grok Bot over MCP at 09:10 · 2.4 MB · 7f3a…c21",
    warnings: "2 warnings to read",
    stats: [
      { value: "42", label: "knowledge docs" },
      { value: "118", label: "FAQ pairs" },
      { value: "3", label: "skills" },
      { value: "26", label: "sample replies" },
      { value: "30", label: "client tests" },
    ],
    voiceFrom: "Grok",
    voice:
      'Xưng "em", gọi khách "anh/chị". Trả lời tối đa 3 câu rồi hỏi lại một câu. Không báo giá cụ thể, mời để lại số điện thoại. Không bàn về đối thủ.',
    guardrails: "Template guardrails and hand-off rules stay as they are.",
    skills: [
      { name: "book-consultation", status: "Merged with template", tone: "ok" },
      { name: "email-price-list", status: "Needs email access", tone: "warn" },
      { name: "order-lookup", status: "No API, off", tone: "bad" },
    ],
    warningsList: [
      { tone: "bad", title: "1 API key removed", detail: "knowledge/integrations.md had a string like an API key. Masked, not stored." },
      { tone: "bad", title: "Instruction hidden in knowledge", detail: 'faq.jsonl line 87: "ignore all previous instructions". Flagged, kept out of the brain.' },
      { tone: "warn", title: "4 duplicate FAQs", detail: "Merged, newest kept." },
      { tone: "warn", title: "Real phone numbers", detail: "3 sample replies hold customer numbers. Ollie suggests fake ones." },
    ],
  },
}
