import type { ContentItem } from "../content-os/types"
import { TREND_THREAD, TREND_ID } from "../content-os/editorial"
import { guides } from "../pin-widget/screen-actions"
import type { Profile, Thread } from "@/components/assistant/state"
import type { MemoryState, Turn } from "@/components/assistant/conversation"

const BOOK2_PROJECT_ID = "workoptional-book-2"
export const THREAD_BOOK2_ID = "11111111-1111-4111-8111-111111111101"
export const THREAD_ORG_ID = "11111111-1111-4111-8111-111111111102"

export function sourceThread(post:ContentItem) {
  if(post.threadId)return post.threadId
  if (post.campaignId) return post.campaignId === TREND_ID ? TREND_THREAD : null
  return post.groupTitle === "Q1 2027 Organic Growth & Speaking Plan" ? THREAD_ORG_ID : THREAD_BOOK2_ID
}

export const LAUNCH_PLAN_MD = `# Book 2 Launch Plan — The Ten Commandments for the AI Age

*A two-week organic launch sprint to reach 100 confirmed launch-update signups ahead of the 23 February 2027 ebook release, with net proceeds donated to charity.*

## Executive Summary

WorkOptional.ai is launching **The Ten Commandments for the AI Age — Ten Myths to Drop, Ten Rules to Keep** by San Eng, Dr. Felix Arndt, and Alvin Foo. Rather than chasing paid hype or inflated vanity metrics, this sprint uses verified excerpts, author commentary, and disciplined human-in-the-loop approvals to earn **100 opt-in launch update signups in 14 days** at **workoptional.ai/book**.

Every public claim, post, and reply stays strictly grounded in the approved manuscript and Brand Kit: practical, plainspoken education — never financial or investment advice.

## Sprint Targets & Checkpoints

| Checkpoint | Target Metric | Review Trigger | Owner |
| --- | --- | --- | --- |
| Day 3 Pulse | 15+ confirmed opt-in signups | If signups are 10 or below, revise the opening hook and myth framing | Chief of Staff + Inky |
| Day 7 Mid-Sprint | 50 confirmed opt-in signups | Shift top-performing myth quote into carousel + short-form video script | Scout + Inky |
| Day 14 Sprint Close | 100 confirmed opt-in signups | Lock final launch-week newsletter sequence and speaking CTA | Chief of Staff + Bea |

## Channel Mix & Content Rhythm

- **LinkedIn (Primary Founder Authority)**: 6 long-form myth-vs-rule essays from San Eng and co-authors, paired with verified studio photography and direct Chapter 1 giveaway CTA.
- **Facebook (Community & Readers)**: 5 conversational story posts highlighting real-world time-freedom lessons and charity-proceeds mission.
- **Website Assistant (Coco — Public Scope Only)**: Answers visitor questions strictly from approved Public and Website-Channel sources (release date, authors, charity mission, Chapter 1 signup). Never recalls internal schedules or unverified pricing.
- **Email Newsletter**: Two clean dispatches — Sprint Kickoff (Commandment 1 excerpt) and Day-10 Reader Preview.

## Approval & Governance Protocol

1. **Human GO Gate**: Every scheduled post, video caption, and landing page update enters **Approvals & Tasks** before publication.
2. **Measurement Discipline**: Track confirmed opt-in signups separately from landing page clicks and verified book reservations so the team never confuses traffic with commitment.
3. **Zero Unverified Claims**: All quotes are pulled verbatim from the Book 2 manuscript inside Project Brain.`

const LAUNCH_PAGE_HTML = `Here is the clean, responsive launch landing page preview for **workoptional.ai/book** — open the artifact card to inspect the live rendered page.

\`\`\`html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>The Ten Commandments for the AI Age — WorkOptional.ai</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Inter, -apple-system, BlinkMacSystemFont, sans-serif; color: #0f172a; background: #fafaf9; line-height: 1.6; }
    .wrap { max-width: 920px; margin: 0 auto; padding: 48px 24px 72px; }
    .badge { display: inline-flex; align-items: center; gap: 8px; padding: 6px 14px; border-radius: 999px; background: #fff1f2; color: #be123c; font-size: 12px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; }
    .hero { display: grid; grid-template-columns: 1.2fr 0.8fr; gap: 36px; align-items: center; margin-top: 24px; }
    h1 { font-size: 40px; line-height: 1.12; letter-spacing: -0.03em; margin: 16px 0; color: #0f172a; }
    .lead { font-size: 17px; color: #475569; margin-bottom: 24px; }
    .cta { display: inline-flex; align-items: center; gap: 10px; background: #e11d48; color: #fff; padding: 13px 22px; border-radius: 10px; font-weight: 600; font-size: 15px; text-decoration: none; }
    .meta { margin-top: 14px; font-size: 13px; color: #64748b; }
    .cover { width: 100%; border-radius: 16px; box-shadow: 0 20px 45px rgba(15,23,42,0.14); border: 1px solid #e2e8f0; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-top: 44px; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 20px; }
    .card h3 { font-size: 15px; font-weight: 700; margin-bottom: 6px; color: #0f172a; }
    .card p { font-size: 13.5px; color: #475569; }
    @media (max-width: 720px) { .hero, .grid { grid-template-columns: 1fr; } h1 { font-size: 30px; } }
  </style>
</head>
<body>
  <div class="wrap">
    <span class="badge">Ebook Release · 23 February 2027 · Net Proceeds to Charity</span>
    <div class="hero">
      <div>
        <h1>The Ten Commandments for the AI Age</h1>
        <p class="lead">Ten Myths to Drop, Ten Rules to Keep — by San Eng, Dr. Felix Arndt, and Alvin Foo. Practical frameworks for professionals building durable freedom in an AI-first economy.</p>
        <a class="cta" href="#reserve">Reserve Chapter 1 Preview &amp; Launch Updates</a>
        <p class="meta">Education, not investment advice · 14-day organic launch sprint target: 100 confirmed opt-in readers.</p>
      </div>
      <img class="cover" src="/demo/workoptional/book2-cover.jpg" alt="The Ten Commandments for the AI Age cover" />
    </div>
    <div class="grid">
      <div class="card"><h3>Drop the Hype</h3><p>Replace noisy AI myths with clear decision rules you can test on real work every week.</p></div>
      <div class="card"><h3>Keep Human Judgment</h3><p>Delegate drafting and synthesis to agents while humans hold approval, ethics, and final calls.</p></div>
      <div class="card"><h3>Purpose-Led Launch</h3><p>100% of net ebook proceeds support charitable education initiatives across Asia-Pacific.</p></div>
    </div>
  </div>
</body>
</html>
\`\`\``

export const DEMO_PAGE = LAUNCH_PAGE_HTML.slice(LAUNCH_PAGE_HTML.indexOf("<!doctype"), LAUNCH_PAGE_HTML.indexOf("</html>")+7)

type DemoNote = { id: string; body: string; saved: string }

const profile: Profile = {
  name: "Ikigai",
  avatar: 0,
  bio: "Chief of Staff & Workspace Assistant for WorkOptional.ai",
  revision: 1,
}

const threads: Thread[] = [
  { id: TREND_THREAD, title: "Book 2 Launch · Daily 20-Trend Engine", starred: true, project_id: null, label: "Org" },
  {
    id: THREAD_BOOK2_ID,
    title: "Book 2 launch · 100 signups",
    starred: true,
    project_id: BOOK2_PROJECT_ID,
    label: "TTCf",
  },
  {
    id: THREAD_ORG_ID,
    title: "Q1 2027 Organic Growth & Speaking Plan",
    starred: false,
    project_id: null,
    label: "Org",
  },
]

const postThreadsKey = "wo.post-threads.v1"

export function startPostThread(projectId: string, postBrief: Thread["postBrief"]) {
  const thread: Thread = {
    id: crypto.randomUUID(), title: "New post · " + (postBrief?.campaignName || "WorkOptional.ai"),
    label: "TTCf", project_id: projectId, starred: false, postBrief,
  }
  restorePostThreads()
  threads.unshift(thread)
  savePostThreads()
  return thread.id
}

function savePostThreads() {
  try {
    const saved = threads.filter(t => t.postBrief).map(thread => ({thread, turns: turnsByThread[thread.id] || []}))
    localStorage.setItem(postThreadsKey, JSON.stringify(saved))
  } catch { /* The active conversation is still available in memory. */ }
}

function restorePostThreads() {
  if (typeof window === "undefined") return
  try {
    const saved: {thread: Thread; turns: Turn[]}[] = JSON.parse(localStorage.getItem(postThreadsKey) || "[]")
    for (const {thread, turns} of saved.reverse()) {
      if (!thread.postBrief || threads.some(t => t.id === thread.id)) continue
      threads.unshift(thread)
      turnsByThread[thread.id] = turns
    }
  } catch { /* Ignore invalid demo snapshots. */ }
}

const turnsByThread: Record<string, Turn[]> = {
  [TREND_THREAD]: [{
    id: "turn-trend-brief", sent: "2026-12-21T07:00:00Z", bookmarked: false,
    prompt: "I need a launch campaign for The Ten Commandments for the AI Age. Every morning, research 20 trending AI & transformation topics, pick the best angles, draft posts for LinkedIn & Facebook, and send me the shortlist to approve.",
    answer: `I’ve pulled the WorkOptional.ai Brand Kit. We’ll keep the voice calm and practical, cite our sources, and give readers something they can try that day.

I’ve asked **Scout** (Market Research) to look at what leaders are discussing about AI right now, and **Ollie** (Brand Strategy) to match those conversations to the book. Let’s pick the strongest hooks before we commit to a campaign.`,
  }, {
    id: "turn-trend-research", sent: "2026-12-21T07:02:00Z", bookmarked: false,
    prompt: "What angles are resonating most with founders and executives right now? I want to avoid generic AI hype.",
    answer: `I’d open with a question every founder knows: “Which decisions would you still want a human to make?”

**Scout (Market Research)** found three signals across LinkedIn, Substack and executive podcasts in our sample research:

- Practical human-in-the-loop rules earn **3.4× as many saves** as AI hype posts.
- Mid-career leaders want to **reclaim 5+ hours a week** while keeping their judgment in the decisions that matter.
- A **Chapter 1 checklist** brings in **2.2× as many opt-ins** as a plain book announcement.

**Ollie (Brand & Positioning)** recommends one myth and one rule from *The Ten Commandments for the AI Age* per post. For example, challenge “AI can make the final call” with “Automate the first draft. Keep a person responsible for the decision.”

Keep the tone calm and educational, never give investment advice, and invite readers to get the checklist at **workoptional.ai/book**.`,
  }, {
    id: "turn-trend-engine", sent: "2026-12-21T07:05:00Z", bookmarked: false,
    prompt: "Love those angles. Keep it focused on founders, executives, and mid-career professionals — target 100 confirmed opt-ins in 14 days, and let’s check results on Day 3 before scaling.",
    answer: `Agreed. We’ll aim for **100 confirmed opt-ins in 14 days** and review signups on **Day 3** before expanding the campaign. I’ve attached the **Book 2 Launch Plan** and a **live landing page preview** in Files.

Once you approve the strategy, Scout will review 20 topics every morning at 07:00. I’ll bring you five drafts for sign-off before anything goes live.`,
  }],
  [THREAD_BOOK2_ID]: [
    {
      id: "turn-book2-1",
      prompt: "Draft the full 14-day organic launch plan for The Ten Commandments for the AI Age targeting 100 confirmed opt-in signups.",
      answer: LAUNCH_PLAN_MD,
      sent: "2026-12-17T09:15:00Z",
      bookmarked: true,
      meta: { usage: { totalTokens: 1840 } },
    },
    {
      id: "turn-book2-2",
      prompt: "Create a clean HTML launch page mockup for workoptional.ai/book using our Book 2 cover and charity-proceeds message.",
      answer: LAUNCH_PAGE_HTML,
      sent: "2026-12-17T09:22:00Z",
      bookmarked: false,
      meta: { usage: { totalTokens: 1420 } },
    },
    {
      id: "turn-book2-posts",
      prompt: "Which posts go with the launch page?",
      answer: "I’ve grouped the Book 2 posts around one invitation to read Chapter 1. Open a post to review the copy and artwork, or find the written drafts in Files.",
      sent: "2026-12-17T09:25:00Z",
      bookmarked: false,
    },
  ],
  [THREAD_ORG_ID]: [
    {
      id: "turn-org-1",
      prompt: "Summarize our Q1 2027 organic marketing priorities across WorkOptional.ai and Book 2.",
      answer: [
        "Here is your **WorkOptional.ai Q1 2027 Organic Growth Snapshot**:",
        "",
        "1. **Book 2 Launch Sprint (Priority P0)**: Focus LinkedIn + Facebook authority posts on the 14-day sprint toward **100 confirmed opt-in signups** ahead of the **23 February 2027** ebook release.",
        "2. **Brand & Knowledge Governance**: Keep **Coco (Public Replies)** strictly scoped to approved Public and Website-Channel knowledge while San Eng's tentative Q1 speaking calendar stays Project-only.",
        "3. **Omnichannel Cadence**: 14 scheduled Book 2 posts are lined up in **Content Library** and **Schedule**, with every external publication gated behind human **GO** approval.",
      ].join("\n"),
      sent: "2026-12-16T10:30:00Z",
      bookmarked: false,
      meta: { usage: { totalTokens: 690 } },
    },
    {
      id: "turn-org-posts",
      prompt: "Can I review the Q1 posts alongside the plan?",
      answer: "Here are the Q1 posts for our reader and speaking audiences. Open any card to edit it with me. I’ve also added a copy of each post to Files.",
      sent: "2026-12-17T09:25:00Z",
      bookmarked: false,
    },
  ],
}

const memoryByThread: Record<string, MemoryState> = {
  [THREAD_BOOK2_ID]: {
    revision: 2,
    memory: [
      "Book 2 title: The Ten Commandments for the AI Age — Ten Myths to Drop, Ten Rules to Keep.",
      "Release date: 23 February 2027. Net ebook proceeds go to charity.",
      "Primary sprint target: 100 confirmed opt-in signups in 14 days at workoptional.ai/book.",
      "Always include the disclaimer: education, not investment advice.",
    ],
    summary: "Planning the 14-day organic Book 2 launch sprint, landing page preview, and LinkedIn/Facebook editorial cadence.",
    through_id: "turn-book2-2",
  },
  [THREAD_ORG_ID]: {
    revision: 1,
    memory: [
      "WorkOptional.ai focuses on practical AI workflows and time-freedom education.",
      "Keep external channels on Public/Channel sources only.",
    ],
    summary: "Company-level Q1 2027 organic growth, speaking, and governance overview.",
    through_id: "turn-org-1",
  },
}

const notes: DemoNote[] = [
  {
    id: "note-1",
    body: "Day-3 sprint rule: if confirmed signups are 10 or below, test a sharper Commandment 1 myth hook on LinkedIn.",
    saved: "2026-12-17T08:00:00Z",
  },
]

export function currentScreen(prompt: string) {
  return prompt.match(/\[Active screen context\]\nSection: ([^\n]+)/)?.[1]
}

export function buildSmartDemoReply(prompt: string): string {
  const screen = currentScreen(prompt)
  const guide = screen && guides[screen]
  if (guide) {
    const question = prompt.split("[Active screen context]")[0]!.trim()
    const reply = Object.hasOwn(guide.actions, question) ? guide.actions[question] : undefined
    if (reply) return `**${screen} · WorkOptional.ai**\n\n${reply}`
    prompt = question
  }
  const clean = prompt.replace(/^\[Current screen:[^\]]+\]\s*/i, "").trim()
  const lower = clean.toLowerCase()
  if (lower.includes("campaign") || lower.includes("sprint") || lower.includes("book")) {
    return [
      "Here is the live snapshot for **The Ten Commandments for the AI Age** (demo workspace):",
      "",
      "- **Launch Sprint**: 14-day organic sprint across LinkedIn & Facebook targeting **100 confirmed opt-in signups** at `workoptional.ai/book`.",
      "- **Release Date**: **23 February 2027** — net ebook proceeds go to charity.",
      "- **Next Action**: Open **Approvals & Tasks** to review waiting GO items, or open **Schedule** to inspect the 14 scheduled Book 2 posts.",
    ].join("\n")
  }
  if (lower.includes("brain") || lower.includes("coco") || lower.includes("knowledge")) {
    return [
      "**WorkOptional.ai Brain Governance Status**:",
      "",
      "- **Company Core**: 2 verified sources, 6 active rules, and 2 pending proposals ready for review.",
      "- **Public Isolation (`Coco`)**: Strictly restricted to `Public` and `Channel · website` sources (zero internal or project-only leakage).",
      "- **Project Brain**: Isolated to *The Ten Commandments for the AI Age* with 1M-token capacity monitoring.",
    ].join("\n")
  }
  return [
    `Noted for **WorkOptional.ai**: *"${clean}"*`,
    "",
    "- Checked **Project Brain** and **Content Library** for Book 2 alignment (*education, not investment advice*).",
    "- You can jump to **Content Library**, **Campaigns**, **Schedule**, or **Brain (3D Neural Map)** in the sidebar to inspect live items.",
  ].join("\n")
}

export async function demoAssistantRequest<T>(
  scope: { org: string; project: string | null },
  action: Record<string, unknown>,
): Promise<T> {
  const op = String(action.op ?? "")

  if (op === "list") {
    restorePostThreads()
    const q = typeof action.q === "string" ? action.q.trim().toLowerCase() : ""
    const limit = typeof action.limit === "number" ? action.limit : 10
    const threadId = typeof action.thread === "string" ? action.thread : undefined
    const matched = threads.filter((t) => (!q ? true : t.title.toLowerCase().includes(q)))
    const selected = threadId ? (threads.find((t) => t.id === threadId) ?? null) : null
    return {
      profile,
      threads: matched.slice(0, limit),
      selected,
      total: matched.length,
    } as T
  }

  if (op === "open") {
    const threadId = String(action.thread ?? THREAD_BOOK2_ID)
    return (turnsByThread[threadId] ?? []) as T
  }

  if (op === "profile") {
    if (typeof action.name === "string" && action.name.trim()) profile.name = action.name.trim()
    if (typeof action.avatar === "number") profile.avatar = action.avatar
    if (typeof action.bio === "string") profile.bio = action.bio
    profile.revision += 1
    return profile as T
  }

  if (op === "send") {
    const id = typeof action.id === "string" ? action.id : crypto.randomUUID()
    const prompt = typeof action.prompt === "string" ? action.prompt : "New conversation"
    const cleanTitle = prompt.replace(/^\[Current screen:[^\]]+\]\s*/i, "").trim().slice(0, 56) || "New thread"
    const existing = threads.find((t) => t.id === id)
    if (!existing) {
      threads.unshift({
        id,
        title: cleanTitle,
        starred: false,
        project_id: scope.project,
        label: scope.project ? "TTCf" : "Org",
      })
    }
    const answer = buildSmartDemoReply(prompt)
    const turn: Turn = {
      id: `turn-${Date.now()}`,
      prompt,
      answer,
      sent: new Date().toISOString(),
      bookmarked: false,
      meta: { usage: { totalTokens: 420 } },
    }
    turnsByThread[id] = [...(turnsByThread[id] ?? []), turn]
    if (!memoryByThread[id]) {
      memoryByThread[id] = { revision: 1, memory: [], summary: cleanTitle, through_id: turn.id }
    }
    return { id, thread: id, answer, turn } as T
  }

  if (op === "edit") {
    const threadId = String(action.thread ?? "")
    const found = threads.find((t) => t.id === threadId)
    if (found) {
      if (typeof action.title === "string" && action.title.trim()) found.title = action.title.trim()
      if (typeof action.starred === "boolean") found.starred = action.starred
      if (action.remove === true) {
        const idx = threads.findIndex((t) => t.id === threadId)
        if (idx >= 0) threads.splice(idx, 1)
      }
      if (found.postBrief) savePostThreads()
    }
    return { ok: true } as T
  }

  if (op === "notes") {
    return notes as T
  }

  if (op === "note") {
    const body = typeof action.body === "string" ? action.body : "Pinned note from conversation."
    const note: DemoNote = { id: `note-${Date.now()}`, body, saved: new Date().toISOString() }
    notes.unshift(note)
    return note as T
  }

  if (op === "brief") {
    return {
      at: "2026-12-19T00:00:00Z",
      count: 4,
      last: "Book 2 launch sprint: 14 scheduled posts queued, 4 items waiting GO review.",
      source: "Book 2 Launch Sprint",
      label: "Open Approvals & Tasks",
      href: "/workoptional-ai?tasks=mine",
    } as T
  }

  if (op === "tasks") {
    return [] as T
  }

  if (op === "conversation") {
    const threadId = String(action.thread ?? THREAD_BOOK2_ID)
    const kind = String(action.kind ?? "page")

    if (kind === "page") {
      return {
        turns: turnsByThread[threadId] ?? [],
        more: false,
        context: memoryByThread[threadId] ?? { revision: 1, memory: [], summary: "", through_id: null },
      } as T
    }

    if (kind === "inspect") {
      return {
        agents: [
          { id: "chief", name: "Chief of Staff", role: "Lead" },
          { id: "ollie", name: "Ollie", role: "Brand Keeper" },
          { id: "scout", name: "Scout", role: "Analyst" },
          { id: "inky", name: "Inky", role: "Content Creator" },
          { id: "bea", name: "Bea", role: "Scheduler" },
          { id: "coco", name: "Coco", role: "Public Replies" },
          { id: "cleo", name: "Cleo", role: "Lead Closer" },
        ],
        model: "Smart Router",
        used: 3840,
        budget: 128000,
        unit: "tokens",
        included: ["Brand Kit", "Project Brief", "Active Brain Rules", "Recent Turns"],
      } as T
    }

    if (kind === "send") {
      const prompt = typeof action.prompt === "string" ? action.prompt : ""
      if(!threads.some(t=>t.id===threadId)) threads.unshift({id:threadId,title:prompt.slice(0,56),starred:false,project_id:scope.project,label:scope.project?"TTCf":"Org"})
      const postIds=Array.isArray(action.postIds)?action.postIds:undefined
      const answer = postIds ? "Inky prepared "+postIds.length+" drafts with Ollie. I’ve saved them in Content Library for your review." : buildSmartDemoReply(prompt)
      const turn: Turn = {
        postIds,
        activity: postIds ? action.activity as Turn["activity"] : undefined,
        id: typeof action.id === "string" ? action.id : `turn-${Date.now()}`,
        prompt,
        answer,
        sent: new Date().toISOString(),
        bookmarked: false,
        meta: {
          mentions: Array.isArray(action.mentions) ? (action.mentions as string[]) : undefined,
          usage: { totalTokens: 480 },
        },
      }
      turnsByThread[threadId] = [...(turnsByThread[threadId] ?? []), turn]
      const current = threads.find(t => t.id === threadId)
      if (current?.postBrief) {
        if (turnsByThread[threadId].length === 1) {
          current.title = prompt.slice(0, 54)
          current.postBrief = {...current.postBrief, text: "", media: null}
        }
        savePostThreads()
      }
      return { answer, turn } as T
    }

    if (kind === "bookmark" || kind === "react" || kind === "remove") {
      const turnId = String(action.turn ?? action.id ?? "")
      const list = turnsByThread[threadId] ?? []
      const item = list.find((t) => t.id === turnId)
      if (item) {
        if (kind === "bookmark") item.bookmarked = !item.bookmarked
        if (kind === "react") item.reaction = typeof action.reaction === "string" ? action.reaction : undefined
      }
      if (kind === "remove") {
        turnsByThread[threadId] = list.filter((t) => t.id !== turnId)
      }
      return { ok: true } as T
    }

    if (kind === "memory") {
      const nextMem = Array.isArray(action.memory) ? (action.memory as string[]) : []
      const current = memoryByThread[threadId] ?? { revision: 1, memory: [], summary: "", through_id: null }
      memoryByThread[threadId] = { ...current, revision: current.revision + 1, memory: nextMem }
      return memoryByThread[threadId] as T
    }

    return { ok: true } as T
  }

  return { ok: true } as T
}
