// Mock data for the prototype. Shapes here are the draft for the v1 contracts.

export type AgentId = "chief" | "ollie" | "inky" | "bea" | "zip" | "coco" | "closer" | "scout"

export type Agent = {
  id: AgentId
  name: string
  kind: string
  role: string
  tagline: string
  color: string
  runtime: "claude-agent-sdk" | "openai-agents" | "opencode"
  provider: string
  model: string
  effort: "low" | "medium" | "high"
  tools: string[]
  skills: string[]
  needsApproval: string[]
  budgetPerDay: number
}

export const AGENTS: Agent[] = [
  { id: "chief", name: "Chief of Staff", kind: "Orchestrator", role: "Takes your goal, runs the crew", tagline: "Interviews you, plans, assigns tasks", color: "var(--agent-chief)", runtime: "claude-agent-sdk", provider: "Anthropic", model: "claude-opus-5-5", effort: "high", tools: ["blackboard.write", "tasks.create", "crew.mention"], skills: ["campaign-interview", "launch-plan", "positioning", "persona-research", "attention-without-bait", "page-growth", "niche-finder"], needsApproval: ["plan.run", "budget.change"], budgetPerDay: 5 },
  { id: "ollie", name: "Ollie", kind: "the Owl", role: "Brand Keeper", tagline: "Guards your brand voice", color: "var(--agent-ollie)", runtime: "claude-agent-sdk", provider: "Anthropic", model: "claude-sonnet-5-5", effort: "medium", tools: ["blackboard.read", "brand.check"], skills: ["brand-voice-review", "brand-memory", "positioning", "attention-without-bait"], needsApproval: [], budgetPerDay: 1 },
  { id: "inky", name: "Inky", kind: "the Octopus", role: "Content & Web Creator", tagline: "Posts, visuals, landing pages", color: "var(--agent-inky)", runtime: "openai-agents", provider: "OpenAI", model: "gpt-5", effort: "medium", tools: ["media.generate", "web.build", "browser.check"], skills: ["human-voice", "post-facebook", "visual-design", "doodle-posts", "facebook-platform", "attention-without-bait", "page-growth", "positioning", "caption-instagram", "landing-page"], needsApproval: ["content.publish"], budgetPerDay: 3 },
  { id: "bea", name: "Bea", kind: "the Bee", role: "Scheduler & Approvals", tagline: "Nothing goes live without your GO", color: "var(--agent-bea)", runtime: "opencode", provider: "Ollama (local)", model: "qwen3:14b", effort: "low", tools: ["schedule.write", "approvals.create", "blackboard.read", "blackboard.write"], skills: ["best-time-to-post", "launch-day", "facebook-platform"], needsApproval: [], budgetPerDay: 0.5 },
  { id: "zip", name: "Zip", kind: "the Hummingbird", role: "Distributor", tagline: "Every channel, one GO", color: "var(--agent-zip)", runtime: "opencode", provider: "OpenCode Go", model: "deepseek-v4", effort: "low", tools: ["facebook.page.post", "instagram.publish"], skills: ["post-format-facebook", "post-format-instagram", "facebook-platform"], needsApproval: ["facebook.page.post", "instagram.publish"], budgetPerDay: 0.5 },
  { id: "coco", name: "Coco", kind: "the Parrot", role: "Conversationalist", tagline: "Answers comments and DMs", color: "var(--agent-coco)", runtime: "claude-agent-sdk", provider: "Anthropic", model: "claude-haiku-5-5", effort: "low", tools: ["facebook.comments", "instagram.comments", "leads.create"], skills: ["reply-comment"], needsApproval: ["reply.off_template"], budgetPerDay: 1 },
  { id: "closer", name: "Cleo", kind: "the Cat", role: "Closer", tagline: "Follows up leads on Messenger", color: "var(--agent-closer)", runtime: "claude-agent-sdk", provider: "Anthropic", model: "claude-haiku-5-5", effort: "low", tools: ["facebook.messenger", "leads.create"], skills: ["follow-up-lead"], needsApproval: ["messenger.send"], budgetPerDay: 1 },
  { id: "scout", name: "Scout", kind: "the Fox", role: "Analyst & Optimizer", tagline: "Researches, reads the numbers", color: "var(--agent-scout)", runtime: "claude-agent-sdk", provider: "Anthropic", model: "claude-sonnet-5-5", effort: "high", tools: ["web.search", "web.read", "metrics.read"], skills: ["persona-research", "trend-scan", "niche-finder", "facebook-group-vetting", "facebook-platform", "page-growth", "ab-test-readout"], needsApproval: [], budgetPerDay: 2 },
]
export const agent = (id: AgentId) => AGENTS.find((a) => a.id === id)!
export const initials = (id: AgentId) => (id === "chief" ? "CS" : agent(id).name.slice(0, 2).toUpperCase())

export const BOOK = {
  title: "The Ten Commandments of Investing",
  series: "#10Cs · Book 1",
  author: "San Eng",
  site: "workoptional.ai",
  launch: "2027-01-15",
  leadMagnet: "Free first chapter + East/West AIpha Daily",
}

export const EXAMPLES = [
  "Plan the launch of our new book and get 2,000 sign-ups before launch day",
  "Grow Facebook and Instagram followers for the book in Vietnam and Singapore",
  "Turn last week's newsletter into 5 posts for Facebook and Instagram",
]

// Interview: the Chief of Staff asks until required slots are filled.
export type Question = { id: string; q: string; why: string; options: string[]; multi?: boolean }
export const INTERVIEW: Question[] = [
  { id: "goal", q: "What counts as success for this launch?", why: "So every agent optimises for the same number.", options: ["2,000 email sign-ups before launch", "500 pre-orders in week 1", "Grow followers 30%"] },
  { id: "audience", q: "Who should we reach first?", why: "Scout builds personas from this.", options: ["Young professionals 25–34", "Founders and builders", "Investors and allocators 35–55", "Students"], multi: true },
  { id: "region", q: "Which regions?", why: "Sets language, posting times and examples.", options: ["Vietnam", "Singapore", "US", "Global English"], multi: true },
  { id: "channels", q: "Which channels are connected and ready?", why: "We only post where you have an account connected.", options: ["Facebook Page", "Instagram", "Website sign-up form"], multi: true },
  { id: "tone", q: "How should the voice sound?", why: "Ollie checks every post against it.", options: ["Calm and expert", "Bold and contrarian", "Friendly teacher"] },
]

export const PERSONAS = [
  { id: "p1", name: "Ambitious Anh", age: "25–34", where: "Ho Chi Minh City, Hanoi", job: "Tech and finance staff", pain: "Saves but doesn't know how to invest without gambling", hook: "10 rules that stop you from losing your first 100 million ₫", channel: "Instagram Reels, Facebook", time: "20:00–22:00", cta: "Get the free first chapter" },
  { id: "p2", name: "Builder Bao", age: "28–40", where: "Vietnam, Singapore", job: "Founders, product leads", pain: "Too busy to follow AI and markets in two regions", hook: "How East and West AI money really moves", channel: "Facebook Page, website", time: "07:00–09:00", cta: "Subscribe to the Daily" },
  { id: "p3", name: "Allocator Linh", age: "35–55", where: "Singapore, Vietnam", job: "Investors, family offices", pain: "Needs a framework, not tips", hook: "The commandments a Wall Street veteran wishes he had at 30", channel: "Facebook, email", time: "12:00–13:00", cta: "Pre-order the book" },
]

export const PLAN = {
  title: "Launch plan · The Ten Commandments of Investing",
  phases: [
    { name: "Warm-up", when: "Dec 15 – Jan 4", goal: "Build the list", items: ["Daily insight posts from the 10 rules", "Lead magnet: free first chapter", "Founder story video"] },
    { name: "Launch week", when: "Jan 5 – Jan 15", goal: "Turn the list into pre-orders", items: ["Countdown posts", "Live Q&A on Facebook", "Reader quotes"] },
    { name: "Sustain", when: "Jan 16 – Feb 15", goal: "Keep it selling", items: ["Rule of the week", "Comment replies", "Retarget sign-ups"] },
  ],
  steps: [
    { agent: "scout" as AgentId, what: "Research readers and competing books", out: "3 personas, message matrix" },
    { agent: "ollie" as AgentId, what: "Write the brand voice guide", out: "Voice rules, banned claims" },
    { agent: "inky" as AgentId, what: "Draft 2 weeks of posts and the landing page", out: "24 posts, 1 page" },
    { agent: "bea" as AgentId, what: "Schedule and collect approvals", out: "Calendar, approval queue" },
    { agent: "zip" as AgentId, what: "Publish to Facebook Page and Instagram", out: "Live posts" },
    { agent: "coco" as AgentId, what: "Answer comments, capture leads", out: "Replies, leads" },
  ],
  kpis: [
    { k: "Email sign-ups", v: "2,000", by: "Jan 15" },
    { k: "Pre-orders", v: "500", by: "Jan 22" },
    { k: "Cost per sign-up", v: "< $0.50", by: "" },
  ],
  budget: { ai: 40, ads: 0 },
}

// Crew lane script: agents talk to each other with @mentions. `ask` = needs the user's answer.
export type LaneItem = {
  t: number
  from: AgentId | "you"
  text: string
  to?: (AgentId | "you")[]
  kind?: "msg" | "artifact" | "ask" | "done"
  artifact?: { title: string; type: string }
  options?: string[]
  replyTo?: string
}

export const LANE: LaneItem[] = [
  { t: 1, from: "chief", to: ["scout", "ollie"], text: "Plan approved. @Scout start reader research. @Ollie draft the voice guide from the website and the last 20 Daily issues." },
  { t: 3, from: "scout", text: "Reading workoptional.ai and 6 competing investing books in Vietnam and Singapore." },
  { t: 5, from: "ollie", to: ["chief"], text: "Voice guide v1 is on the blackboard. Calm, expert, East/West framing. I've banned return promises like \"guaranteed\" or \"10x\".", kind: "artifact", artifact: { title: "Brand voice guide v1", type: "Doc" } },
  { t: 7, from: "scout", to: ["chief", "inky"], text: "3 personas ready. Biggest gap: young professionals want rules, not stock tips. Hook that tested best in comments elsewhere: \"the mistake that cost me…\".", kind: "artifact", artifact: { title: "Personas and message matrix", type: "Table" } },
  { t: 9, from: "chief", to: ["inky"], text: "@Inky draft week 1: 12 posts across Facebook and Instagram, 4 per persona. Use the matrix." },
  { t: 11, from: "inky", to: ["you"], kind: "ask", text: "Can I quote the \"Wall Street Journal, USA Today and Amazon bestseller\" line in ads, or only in organic posts?", options: ["Yes, everywhere", "Organic posts only", "Don't use it"] },
  { t: 14, from: "inky", to: ["ollie"], text: "12 drafts ready with visuals (mock images for now). @Ollie please review." },
  { t: 16, from: "ollie", to: ["inky"], text: "10 pass. 2 need changes: post 4 sounds like a return promise, post 9 is too long for Instagram." },
  { t: 18, from: "inky", to: ["ollie", "bea"], text: "Fixed both. @Bea all 12 are ready for scheduling." },
  { t: 20, from: "bea", to: ["you"], text: "12 posts are in your approval queue. I suggested times from Scout's personas: 07:30, 12:15 and 20:30 (Vietnam time).", kind: "done" },
  { t: 22, from: "inky", to: ["chief"], text: "Opened the landing page in the browser and filled the sign-up form as a test. The lead arrived. The mobile header overlaps the title, fixing it now." },
]

export type Channel = "facebook" | "instagram" | "linkedin"
export type PostStatus = "draft" | "pending" | "approved" | "scheduled" | "published" | "skipped"
export type Post = {
  id: string
  channel: Channel
  persona: string
  text: string
  visual: string
  hue: number
  when: string
  day: number
  status: PostStatus
  brandScore: number
  /** The rendered post image, when the crew made one. */
  imageUrl?: string
}

export const POSTS: Post[] = [
  { id: "post-1", channel: "facebook", persona: "Ambitious Anh", text: "Rule 1: Never invest money you'll need in the next 3 years.\n\nMost first-time investors lose money not because they pick bad stocks, but because they have to sell at the worst time. Chapter 1 explains the 3-year rule.\n\nGet the first chapter free: link in comments.", visual: "Rule 1 card", hue: 210, when: "Mon 20:30", day: 0, status: "pending", brandScore: 94 },
  { id: "post-2", channel: "instagram", persona: "Ambitious Anh", text: "The mistake that cost me my first ₫100 million 👇\nSwipe for the rule I wish I'd known.\n#investing #personalfinance #10Cs", visual: "Carousel · 5 slides", hue: 25, when: "Tue 20:30", day: 1, status: "pending", brandScore: 88 },
  { id: "post-3", channel: "facebook", persona: "Builder Bao", text: "East and West are funding AI very differently. This week: why Vietnam may be sitting on its \"Alibaba moment\".\n\nThe Daily covers 5 stories from each side, every weekday. Free.", visual: "East/West split", hue: 160, when: "Wed 07:30", day: 2, status: "pending", brandScore: 91 },
  { id: "post-4", channel: "instagram", persona: "Allocator Linh", text: "\"A framework beats a forecast.\"\nThe Ten Commandments of Investing. Pre-order opens Jan 5.", visual: "Quote card", hue: 45, when: "Wed 12:15", day: 2, status: "pending", brandScore: 96 },
  { id: "post-5", channel: "facebook", persona: "Allocator Linh", text: "Which investing rule do you break most often? Tell us in the comments. The book has ten of them, and most readers admit to at least three.", visual: "Survey chart", hue: 280, when: "Thu 12:15", day: 3, status: "pending", brandScore: 82 },
  { id: "post-6", channel: "instagram", persona: "Builder Bao", text: "Founders: your company is not your retirement plan. Rule 7, explained in 30 seconds.", visual: "Reel · 30s", hue: 340, when: "Fri 07:30", day: 4, status: "pending", brandScore: 90 },
]

export type Comment = {
  id: string
  channel: Channel
  who: string
  text: string
  on: string
  intent: "Interested" | "Question" | "Praise" | "Complaint" | "Spam"
  suggested: string
  status: "new" | "replied" | "escalated"
  ago: string
}

export const COMMENTS: Comment[] = [
  { id: "c1", channel: "facebook", who: "Minh Trần", text: "Do you have a Vietnamese edition? I want to buy it for my dad.", on: "Rule 1: Never invest money…", intent: "Interested", suggested: "The Vietnamese edition is being prepared. Leave your email at this link to hear first: [lead form]", status: "new", ago: "4m" },
  { id: "c2", channel: "instagram", who: "@linh.invests", text: "Is the first chapter really free? Where do I get it?", on: "The mistake that cost me…", intent: "Question", suggested: "Yes, it's free. Tap the link in our bio, leave your email and it arrives in a minute.", status: "new", ago: "12m" },
  { id: "c3", channel: "facebook", who: "David Lim", text: "Which stock should I buy now?", on: "East and West are funding AI…", intent: "Question", suggested: "We don't give individual stock tips. The book is about rules that work in any market. Escalated to a human for a personal reply.", status: "escalated", ago: "40m" },
  { id: "c4", channel: "instagram", who: "@growthbao", text: "Rule 7 hit hard. Founder here 🙋", on: "Founders: your company…", intent: "Praise", suggested: "Thanks Bao! Rule 7 is the one founders tell us they needed most. Chapter 1 is free in our bio.", status: "replied", ago: "1h" },
  { id: "c5", channel: "facebook", who: "Crypto Signals VIP", text: "DM me for 300% guaranteed returns", on: "Rule 1: Never invest money…", intent: "Spam", suggested: "Hide comment", status: "new", ago: "2h" },
]

export type Lead = { id: string; name: string; email: string; source: string; persona: string; when: string; score: number; stage: "new" | "engaged" | "offered" | "won" | "lost" }
export const LEADS: Lead[] = [
  { id: "l1", name: "Minh Trần", email: "minh.t…@gmail.com", source: "Facebook comment", persona: "Ambitious Anh", when: "Today 14:02", score: 82, stage: "engaged" },
  { id: "l2", name: "Linh Phạm", email: "linh.p…@outlook.com", source: "Instagram bio link", persona: "Allocator Linh", when: "Today 13:40", score: 74, stage: "new" },
  { id: "l3", name: "Bao Nguyen", email: "bao@…startup.vn", source: "Website · free chapter", persona: "Builder Bao", when: "Today 11:15", score: 91, stage: "offered" },
  { id: "l4", name: "Sarah Tan", email: "sarah.t…@gmail.com", source: "Website · Daily", persona: "Builder Bao", when: "Yesterday", score: 66, stage: "won" },
  { id: "l5", name: "Quang Lê", email: "quang…@yahoo.com", source: "Facebook post", persona: "Ambitious Anh", when: "Yesterday", score: 58, stage: "lost" },
]

export const METRICS = {
  kpis: [
    { k: "Sign-ups", v: "642", d: "+18% vs last week", goal: "of 2,000" },
    { k: "Reach", v: "48.2k", d: "FB 31k · IG 17k", goal: "" },
    { k: "Engagement rate", v: "4.6%", d: "IG 6.1% · FB 3.2%", goal: "" },
    { k: "Cost per sign-up", v: "$0.06", d: "AI cost $38.40", goal: "target < $0.50" },
  ],
  byPersona: [
    { p: "Ambitious Anh", signups: 318, rate: 5.8 },
    { p: "Builder Bao", signups: 201, rate: 4.1 },
    { p: "Allocator Linh", signups: 123, rate: 3.2 },
  ],
  ab: [
    { v: "A · \"The mistake that cost me…\"", reach: 9200, clicks: 412, signups: 96 },
    { v: "B · \"Rule 1 of 10\"", reach: 9050, clicks: 301, signups: 61 },
  ],
}

// Shared task list (Claude Code agent-teams style). State names follow A2A v1.0.
export type TaskState = "submitted" | "working" | "input-required" | "completed" | "blocked"
export type CrewTask = { id: string; agent: AgentId; title: string; start: number; end: number; deps: string[]; output?: string; askAt?: number }
export const TASKS: CrewTask[] = [
  { id: "T1", agent: "scout", title: "Reader research", start: 2, end: 7, deps: [], output: "Personas and message matrix" },
  { id: "T2", agent: "ollie", title: "Brand voice guide", start: 2, end: 5, deps: [], output: "Brand voice guide v1" },
  { id: "T3", agent: "inky", title: "Week 1 posts", start: 9, end: 14, deps: ["T1", "T2"], output: "12 drafts", askAt: 11 },
  { id: "T4", agent: "ollie", title: "Brand check week 1", start: 14, end: 17, deps: ["T3"], output: "10 pass, 2 fixed" },
  { id: "T5", agent: "bea", title: "Schedule and approvals", start: 18, end: 20, deps: ["T4"], output: "Approval queue" },
  { id: "T6", agent: "inky", title: "Landing page QA in browser", start: 20, end: 26, deps: ["T5"], output: "QA report" },
  { id: "T7", agent: "zip", title: "Publish approved posts", start: 26, end: 40, deps: ["T5"] },
  { id: "T8", agent: "coco", title: "Reply to comments", start: 20, end: 40, deps: [] },
]

export const BROWSER_STEPS = [
  { t: "Open workoptional.ai/books (375×812)", ok: true },
  { t: "Screenshot hero at phone width", ok: true },
  { t: "Found: header overlaps title by 14px", ok: false },
  { t: "Click \"Get the first chapter free\"", ok: true },
  { t: "Fill email test+qa@workoptional.ai", ok: true },
  { t: "Submit form → thank-you page", ok: true },
  { t: "Check leads table: 1 new lead (source = qa)", ok: true },
]

export const PROVIDERS = [
  // OpenCode Go first, DeepSeek V4.1 Flash first: the composer defaults to it (#119).
  { id: "opencode", name: "OpenCode Go", status: "connected", models: ["deepseek-v4.1-flash", "deepseek-v4", "qwen3-coder", "kimi-k2"] },
  { id: "anthropic", name: "Anthropic", status: "connected", models: ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"] },
  { id: "openai", name: "OpenAI", status: "connected", models: ["gpt-5", "gpt-5-mini"] },
  { id: "ollama", name: "Ollama (local)", status: "connected", models: ["qwen3:14b", "llama4:8b"] },
]
