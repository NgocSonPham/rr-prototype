import { recommendVisualEngine, type VisualProductionMode } from "./creator-skills"
import type { TrendSourceCategory } from "./trend-sources-store"
import type { WorkflowDefinition, WorkflowDryRunResult, WorkflowShowcaseArtifact, WorkflowStep, WorkflowTriggerBinding } from "./types"

export type TrendSignal = {
  id: string
  topic: string
  source: string
  category?: TrendSourceCategory
  sourceUrl?: string
  publishedAt?: string
  featuredPerson?: string
  memeFormat?: string
  isLiveWebSignal?: boolean
  momentum: "rising" | "peaking" | "evergreen"
  brandFitScore: number
  productAngle: string
  commandmentRef: string
  summary: string
}

export type TrendPostPlatform = "linkedin" | "facebook" | "x_threads" | "reels_9x16" | "website"

export type TrendPostArchetype =
  | "fact_card"
  | "brand_safe_meme"
  | "leader_reaction"
  | "framework_carousel"
  | "video_9x16"
  | "editorial_post"

export type TrendFactoryPost = {
  id: string
  index: number
  platform: TrendPostPlatform
  platformLabel: string
  format: "post" | "carousel" | "video_9x16" | "thread" | "article_snippet"
  archetype?: TrendPostArchetype
  visualMode?: VisualProductionMode
  trendId: string
  trendTopic: string
  title: string
  hook: string
  body: string
  cta: string
  hashtags: string[]
  visualPrompt: string
  visualStyle: string
  aspectRatio: "1:1" | "4:5" | "16:9" | "9:16"
  storyboard?: string[]
  skillsUsed: string[]
  qaScore: number
  qaNotes: string
  generatedImageUrl?: string
  imageEngine?:
    | "demo-library"
    | "code-render-remotion"
    | "hybrid-composite"
    | "openai-gpt-image-2.6-flare"
    | "openai-gpt-image-2.6-sunburst"
    | "openai-gpt-image-2"
    | "openai-gpt-image-1"
    | "openai-dall-e-3"
    | "preview"
  approvalStatus: "waiting_go" | "approved" | "pushed_to_campaign"
}

export type WorkOptionalDemoAsset = {
  id: string
  path: string
  title: string
  category: "brand" | "book" | "authors" | "campaign" | "editorial"
  aspectHint: "1:1" | "4:5" | "16:9" | "9:16"
}

export const WORKOPTIONAL_DEMO_ASSETS: readonly WorkOptionalDemoAsset[] = [
  { id: "wo-camp-01", path: "/demo/workoptional/wo-campaign-01-inside-woagentos.jpg", title: "Inside WO Agent OS", category: "campaign", aspectHint: "4:5" },
  { id: "wo-camp-02", path: "/demo/workoptional/wo-campaign-02-your-ai-chief-of-staff.jpg", title: "Your AI Chief of Staff", category: "campaign", aspectHint: "4:5" },
  { id: "wo-camp-03", path: "/demo/workoptional/wo-campaign-03-meet-your-2ndbrain.jpg", title: "Meet Your 2ndBrain", category: "campaign", aspectHint: "16:9" },
  { id: "wo-camp-04", path: "/demo/workoptional/wo-campaign-04-humans-make-the-final-call.jpg", title: "Humans Make the Final Call", category: "campaign", aspectHint: "4:5" },
  { id: "wo-camp-05", path: "/demo/workoptional/wo-campaign-05-the-reading-ritual.jpg", title: "The Reading Ritual", category: "campaign", aspectHint: "4:5" },
  { id: "wo-camp-06", path: "/demo/workoptional/wo-campaign-06-commandment-four.jpg", title: "Commandment Four", category: "campaign", aspectHint: "4:5" },
  { id: "wo-camp-07", path: "/demo/workoptional/wo-campaign-07-from-the-authors.jpg", title: "From the Authors", category: "campaign", aspectHint: "4:5" },
  { id: "wo-camp-08", path: "/demo/workoptional/wo-campaign-08-a-day-with-ikicrew.jpg", title: "A Day with IkiCrew", category: "campaign", aspectHint: "1:1" },
  { id: "wo-camp-09", path: "/demo/workoptional/wo-campaign-09-meet-alpha.jpg", title: "Meet Alpha", category: "campaign", aspectHint: "16:9" },
  { id: "wo-camp-10", path: "/demo/workoptional/wo-campaign-10-meet-panda.jpg", title: "Meet Panda", category: "campaign", aspectHint: "16:9" },
  { id: "wo-camp-11", path: "/demo/workoptional/wo-campaign-11-automate-work-amplify-life.jpg", title: "Automate Work, Amplify Life", category: "campaign", aspectHint: "1:1" },
  { id: "wo-camp-12", path: "/demo/workoptional/wo-campaign-12-learn-transform-invest.jpg", title: "Learn · Transform · Invest", category: "campaign", aspectHint: "16:9" },
  { id: "wo-book-cover", path: "/demo/workoptional/book2-cover.jpg", title: "Book 2 Hardcover Cover", category: "book", aspectHint: "4:5" },
  { id: "wo-book-moonlit", path: "/demo/workoptional/book2-moonlit-launch.jpg", title: "Book 2 Moonlit Launch", category: "book", aspectHint: "9:16" },
  { id: "wo-book-desk", path: "/demo/workoptional/book2-reading-desk.jpg", title: "Book 2 Reading Desk", category: "book", aspectHint: "9:16" },
  { id: "wo-book-three", path: "/demo/workoptional/book2-three-books.jpg", title: "Book 2 Trio Editorial", category: "book", aspectHint: "16:9" },
  { id: "wo-book-reader", path: "/demo/workoptional/book2-early-reader.jpg", title: "Early Reader Preview", category: "book", aspectHint: "4:5" },
  { id: "wo-authors", path: "/demo/workoptional/authors-meet.jpg", title: "Meet the Authors", category: "authors", aspectHint: "4:5" },
  { id: "wo-san-keynote", path: "/demo/workoptional/san-keynote-aef.jpg", title: "San Eng · AEF Keynote", category: "authors", aspectHint: "16:9" },
  { id: "wo-san-bloomberg", path: "/demo/workoptional/san-bloomberg.jpg", title: "San Eng · Bloomberg Feature", category: "authors", aspectHint: "16:9" },
  { id: "wo-crew-ikicrew", path: "/demo/workoptional/crew-ikicrew.jpg", title: "WorkOptional IkiCrew", category: "authors", aspectHint: "16:9" },
  { id: "wo-art-source", path: "/demo/workoptional/art-source-check.jpg", title: "Editorial Art · Source Check", category: "editorial", aspectHint: "4:5" },
  { id: "wo-art-verify", path: "/demo/workoptional/art-verify-forecast.jpg", title: "Editorial Art · Verify Forecast", category: "editorial", aspectHint: "1:1" },
  { id: "wo-art-roots", path: "/demo/workoptional/art-roots-signals.jpg", title: "Editorial Art · Roots & Signals", category: "editorial", aspectHint: "4:5" },
  { id: "wo-art-moonbridge", path: "/demo/workoptional/art-moonbridge.jpg", title: "Editorial Art · Moonbridge", category: "editorial", aspectHint: "16:9" },
  { id: "wo-logo-wave", path: "/demo/workoptional/logo-wave.png", title: "WorkOptional Wave Logo", category: "brand", aspectHint: "1:1" },
]

export const REEL_BEAT_SCENE_ASSETS: readonly string[] = [
  "/demo/workoptional/book2-moonlit-launch.jpg",
  "/demo/workoptional/wo-campaign-04-humans-make-the-final-call.jpg",
  "/demo/workoptional/book2-reading-desk.jpg",
  "/demo/workoptional/wo-campaign-12-learn-transform-invest.jpg",
]

const DEMO_ASSET_BY_POST_INDEX: Readonly<Record<number, string>> = {
  1: "/demo/workoptional/wo-campaign-01-inside-woagentos.jpg",
  2: "/demo/workoptional/art-source-check.jpg",
  3: "/demo/workoptional/wo-campaign-08-a-day-with-ikicrew.jpg",
  4: "/demo/workoptional/wo-campaign-04-humans-make-the-final-call.jpg",
  5: "/demo/workoptional/wo-campaign-02-your-ai-chief-of-staff.jpg",
  6: "/demo/workoptional/book2-moonlit-launch.jpg",
  7: "/demo/workoptional/wo-campaign-05-the-reading-ritual.jpg",
  8: "/demo/workoptional/wo-campaign-06-commandment-four.jpg",
  9: "/demo/workoptional/art-verify-forecast.jpg",
  10: "/demo/workoptional/wo-campaign-11-automate-work-amplify-life.jpg",
  11: "/demo/workoptional/authors-meet.jpg",
  12: "/demo/workoptional/wo-campaign-03-meet-your-2ndbrain.jpg",
  13: "/demo/workoptional/wo-campaign-09-meet-alpha.jpg",
  14: "/demo/workoptional/wo-campaign-10-meet-panda.jpg",
  15: "/demo/workoptional/san-keynote-aef.jpg",
  16: "/demo/workoptional/book2-moonlit-launch.jpg",
  17: "/demo/workoptional/wo-campaign-04-humans-make-the-final-call.jpg",
  18: "/demo/workoptional/book2-reading-desk.jpg",
  19: "/demo/workoptional/book2-three-books.jpg",
  20: "/demo/workoptional/wo-campaign-12-learn-transform-invest.jpg",
}

export type TrendFactoryPack = {
  packId: string
  generatedAt: string
  engine: "live-llm" | "seeded-showcase"
  focusTopic: string
  liveSignalsCount?: number
  trends: TrendSignal[]
  posts: TrendFactoryPost[]
}

export const SEEDED_TREND_SIGNALS: readonly TrendSignal[] = [
  {
    id: "trend-agentic-workflows-burnout",
    topic: "Agentic workflow overload at work",
    source: "WorkOptional reader comments and public LinkedIn polls",
    category: "news",
    sourceUrl: "https://news.google.com/search?q=AI+workplace+agent+workflow",
    momentum: "rising",
    brandFitScore: 93,
    productAngle:
      "Book 2 shows teams how to start with the human problem before wiring another agent.",
    commandmentRef: "Commandment #1 · Start with the human problem",
    summary:
      "Teams are stacking AI agents faster than they can redesign the work. Readers want a human-first filter before adding more automation.",
  },
  {
    id: "trend-ai-proof-skepticism",
    topic: "Skepticism of unverified AI case studies",
    source: "Workplace & AI Adoption Studies (Facts/Data)",
    category: "facts_data",
    sourceUrl: "https://news.google.com/search?q=AI+adoption+workplace+study",
    momentum: "peaking",
    brandFitScore: 90,
    productAngle:
      "The Ten Commandments for the AI Age gives leaders a practical filter for durable evidence.",
    commandmentRef: "Commandment #2 · Separate durable rules from short-lived myths",
    summary:
      "Readers are tired of generic AI case studies. They trust concrete examples with clear limits and visible before-and-after work.",
  },
  {
    id: "trend-ai-team-learning",
    topic: "AI literacy cohorts for small teams",
    source: "Voice Watch: Ethan Mollick & Industry Leaders",
    category: "industry_voices",
    featuredPerson: "Ethan Mollick",
    sourceUrl: "https://news.google.com/search?q=Ethan+Mollick+AI+literacy",
    momentum: "rising",
    brandFitScore: 96,
    productAngle:
      "Book 2 bulk-order conversations and the Chapter 1 giveaway support structured team learning.",
    commandmentRef: "Commandment #3 · Learn in public with clear boundaries",
    summary:
      "Consulting and operations teams are organizing small AI literacy sessions and want structured reading material.",
  },
  {
    id: "trend-calm-ai-design",
    topic: "Calm editorial interfaces after AI clutter",
    source: "r/ChatGPT & Design Community Memes",
    category: "memes_culture",
    memeFormat: "Tool-stack overload vs one calm notebook",
    sourceUrl: "https://www.reddit.com/r/ChatGPT/",
    momentum: "evergreen",
    brandFitScore: 88,
    productAngle:
      "WorkOptional visual language favors clear typography, one focal idea, and one next step.",
    commandmentRef: "Commandment #4 · Design for attention, not noise",
    summary:
      "Audiences are rewarding minimalist editorial visuals over noisy AI-generated layouts.",
  },
]

const PLATFORM_LABELS: Record<TrendPostPlatform, string> = {
  linkedin: "LinkedIn",
  facebook: "Facebook",
  x_threads: "X / Threads",
  reels_9x16: "Reels / TikTok 9:16",
  website: "Website / Newsletter",
}

type PostSeed = Omit<TrendFactoryPost, "id" | "index" | "platformLabel">

function inferArchetype(index: number, seed: PostSeed): TrendPostArchetype {
  if (seed.archetype) return seed.archetype
  if (seed.format === "video_9x16") return "video_9x16"
  if (seed.format === "carousel") return "framework_carousel"
  if (seed.trendId === "trend-ai-proof-skepticism" || index % 5 === 2) return "fact_card"
  if (seed.trendId === "trend-calm-ai-design" && (seed.platform === "x_threads" || seed.platform === "facebook")) {
    return "brand_safe_meme"
  }
  if (seed.trendId === "trend-ai-team-learning") return "leader_reaction"
  return "editorial_post"
}

function post(index: number, seed: PostSeed): TrendFactoryPost {
  const recommended = recommendVisualEngine(seed)
  const demoImage = DEMO_ASSET_BY_POST_INDEX[index] ?? WORKOPTIONAL_DEMO_ASSETS[0]!.path
  return {
    id: `post-trend-${String(index).padStart(2, "0")}`,
    index,
    platformLabel: PLATFORM_LABELS[seed.platform],
    archetype: inferArchetype(index, seed),
    visualMode: seed.visualMode ?? recommended.mode,
    generatedImageUrl: seed.generatedImageUrl ?? demoImage,
    imageEngine: seed.imageEngine ?? "demo-library",
    ...seed,
  }
}

const T1 = {
  trendId: "trend-agentic-workflows-burnout",
  trendTopic: "Agentic workflow overload at work",
}
const T2 = {
  trendId: "trend-ai-proof-skepticism",
  trendTopic: "Skepticism of unverified AI case studies",
}
const T3 = {
  trendId: "trend-ai-team-learning",
  trendTopic: "AI literacy cohorts for small teams",
}
const T4 = {
  trendId: "trend-calm-ai-design",
  trendTopic: "Calm editorial interfaces after AI clutter",
}

export const SEEDED_TREND_FACTORY_POSTS: readonly TrendFactoryPost[] = [
  post(1, {
    ...T1,
    platform: "linkedin",
    format: "post",
    title: "Your AI stack is not the problem. Your workflow is.",
    hook: "Most teams add another AI tool before they write down the problem.\nThat order is why the workflow feels slower after the demo.",
    body: "One consulting team added four AI tools in a single month. Intake got slower, not faster, because nobody agreed on the first human step.\n\nThey paused, wrote the problem in one sentence, and removed two tools that week. The remaining work became easier to review and easier to teach.\n\nCommandment #1 in The Ten Commandments for the AI Age starts here: name the human problem before you compare models. Tools change every month. A clear problem stays valuable.",
    cta: "Write your problem sentence before your next tool demo.",
    hashtags: ["#WorkOptional", "#AIAdoption", "#Book2"],
    visualPrompt:
      "Swiss editorial poster on warm paper #F8FAFC, deep navy #0F172A grid lines, one crimson #DC2626 square marking a handwritten problem card, generous empty upper area, no text rendered inside the image, 4:5.",
    visualStyle: "Swiss Editorial Poster",
    aspectRatio: "4:5",
    skillsUsed: [
      "skill-ai-trend-bridge",
      "skill-anti-slop-copywriting",
      "skill-platform-native-hooks",
    ],
    qaScore: 96,
    qaNotes:
      "Voice direct and practical; anti-slop clean; Book 2 Commandment #1 verified; disclaimer not required for this workflow example.",
    approvalStatus: "approved",
  }),
  post(2, {
    ...T2,
    platform: "linkedin",
    format: "post",
    title: "Three questions before you trust an AI case study",
    hook: "A polished AI case study can still be a press release with charts.\nAsk these three questions before you repeat the result.",
    body: "1. Who changed their behavior after the workflow ran?\n2. What did the team stop doing so the new step had room?\n3. Which number would still matter if the tool changed next quarter?\n\nBook 2 calls this separating durable rules from short-lived myths. If a study cannot answer those three questions, keep it on your watchlist instead of your strategy deck.\n\nEducation, not investment advice.",
    cta: "Save this checklist for your next vendor call.",
    hashtags: ["#WorkOptional", "#AICaseStudies", "#Book2"],
    visualPrompt:
      "Minimalist framework diagram on warm editorial paper #F8FAFC with three clean navy #0F172A cards in a row and one crimson #DC2626 check mark accent, wide empty header space, no words inside the image, 4:5.",
    visualStyle: "Minimalist Framework Diagram",
    aspectRatio: "4:5",
    skillsUsed: [
      "skill-anti-slop-copywriting",
      "skill-platform-native-hooks",
      "skill-brand-compliance-qa",
    ],
    qaScore: 95,
    qaNotes:
      "Three-question framework verified; disclaimer included; no invented product claims.",
    approvalStatus: "approved",
  }),
  post(3, {
    ...T3,
    platform: "linkedin",
    format: "carousel",
    title: "The 5-slide AI literacy session for a 12-person team",
    hook: "You do not need a semester to start an AI literacy habit.\nA 45-minute session with one chapter can change how a team chooses tools.",
    body: "Slide 1: One real workflow from your week.\nSlide 2: The human problem before the tool list.\nSlide 3: One rule from Book 2 and where it breaks.\nSlide 4: A five-minute rewrite using the rule.\nSlide 5: One experiment each person will run before Friday.\n\nThe Ten Commandments for the AI Age arrives Feb 23, 2027 from San Eng, Dr. Felix Arndt, and Alvin Foo. Run the session with Chapter 1 first so everyone shares the same vocabulary.",
    cta: "Download the five-slide outline and book a 45-minute cohort.",
    hashtags: ["#WorkOptional", "#AILiteracy", "#Book2"],
    visualPrompt:
      "Five-card editorial carousel layout mock on deep navy #0F172A background with warm paper #F8FAFC cards and one crimson #DC2626 index tab, clean Swiss typography space, no readable text inside image, 1:1.",
    visualStyle: "Swiss Editorial Poster",
    aspectRatio: "1:1",
    skillsUsed: [
      "skill-editorial-matrix-20",
      "skill-anti-slop-copywriting",
      "skill-brand-art-direction",
    ],
    qaScore: 94,
    qaNotes:
      "Carousel structure clear; Book 2 authors and launch date verified; no invented pricing details.",
    approvalStatus: "approved",
  }),
  post(4, {
    ...T4,
    platform: "linkedin",
    format: "post",
    title: "Calm interfaces are a retention strategy",
    hook: "Readers do not leave because your page has too few panels.\nThey leave because every panel asks for attention at once.",
    body: "We reviewed three launch pages last week. The busiest page had nine calls to action above the fold; the calmest page had one.\n\nThe calm page kept readers longer because the next step was obvious. Editorial spacing did more work than another badge.\n\nBook 2 Commandment #4 is a useful design test: design for attention, not noise. One focal idea, one clear next step, and enough empty space to think.",
    cta: "Open your homepage and remove one competing call to action today.",
    hashtags: ["#WorkOptional", "#EditorialDesign", "#Book2"],
    visualPrompt:
      "Editorial photograph of a calm desk with a single open notebook, warm paper #F8FAFC tones, deep navy #0F172A shadows, one crimson #DC2626 pen accent, large quiet negative space at top, soft window light, no text inside image, 4:5.",
    visualStyle: "Editorial Photography",
    aspectRatio: "4:5",
    skillsUsed: [
      "skill-anti-slop-copywriting",
      "skill-platform-native-hooks",
      "skill-brand-art-direction",
    ],
    qaScore: 93,
    qaNotes: "Design insight grounded in lived review; voice calm and direct; no banned phrases.",
    approvalStatus: "approved",
  }),
  post(5, {
    ...T1,
    platform: "linkedin",
    format: "post",
    title: "What a 40-person consulting team learned before automating intake",
    hook: "The intake form was not the bottleneck.\nThe team discovered that after two weeks of mapping the work by hand.",
    body: "Before writing a single prompt, the operations lead shadowed five intake calls and wrote each human decision on a whiteboard.\n\nThe map revealed that three approvals repeated the same check. They redesigned that check first, then added one AI assistant for the summary step.\n\nThe lesson matches Commandment #1 in Book 2: start with the human problem. Automation works best after the process has a clear owner and a visible next step.",
    cta: "Shadow one workflow this week before you automate it.",
    hashtags: ["#WorkOptional", "#Operations", "#Book2"],
    visualPrompt:
      "Editorial photograph of a whiteboard with simple process cards connected by navy lines, warm paper #F8FAFC wall, one crimson #DC2626 marker, shallow depth of field, no readable words inside image, 4:5.",
    visualStyle: "Editorial Photography",
    aspectRatio: "4:5",
    skillsUsed: [
      "skill-ai-trend-bridge",
      "skill-anti-slop-copywriting",
      "skill-brand-art-direction",
    ],
    qaScore: 94,
    qaNotes: "Concrete team story with clear Book 2 link; product facts accurate; anti-slop clean.",
    approvalStatus: "approved",
  }),
  post(6, {
    ...T2,
    platform: "linkedin",
    format: "post",
    title: "Now is not the time for another AI slogan",
    hook: "Every conference slide promises transformation.\nYour operators need one sentence they can use on Monday morning.",
    body: "A slogan tells people to embrace change. A usable rule tells them what to do when a tool demo ends and the real queue starts.\n\nWrite the rule on one line: if a workflow cannot name the person it helps and the decision it improves, pause it.\n\nThat single filter is more useful than another keynote slide. Book 2 is built around ten rules readers can apply inside real teams. Education, not investment advice.",
    cta: "Share the one-line filter your team uses before adopting a new tool.",
    hashtags: ["#WorkOptional", "#Leadership", "#Book2"],
    visualPrompt:
      "Swiss editorial poster with bold deep navy #0F172A geometric block, warm paper #F8FAFC field, one crimson #DC2626 underline accent, quiet top-left negative space for layout typography, no letters inside image, 1:1.",
    visualStyle: "Swiss Editorial Poster",
    aspectRatio: "1:1",
    skillsUsed: [
      "skill-anti-slop-copywriting",
      "skill-platform-native-hooks",
      "skill-brand-compliance-qa",
    ],
    qaScore: 92,
    qaNotes: "Contrarian angle crisp; disclaimer included; no fabricated claims or pricing.",
    approvalStatus: "approved",
  }),
  post(7, {
    ...T1,
    platform: "facebook",
    format: "post",
    title: "The 10-minute team check before adding another AI agent",
    hook: "Before our team adds another AI agent, we run a ten-minute check.\nIt starts with one question: what human problem are we solving?",
    body: "Here is the check we use around the table:\n- Name the person whose week gets easier.\n- Name the decision they still own.\n- Name the step the agent removes.\nIf anyone cannot answer, we wait.\n\nThe ten-minute habit saved us from two overlapping assistants last quarter. Book 2 Commandment #1 gives this idea a permanent home in the team playbook.",
    cta: "Try the ten-minute check with your team and tell us what changes.",
    hashtags: ["#WorkOptional", "#TeamWorkflow", "#Book2"],
    visualPrompt:
      "Editorial photograph of four colleagues around a small table with one paper checklist and a timer, warm paper #F8FAFC light, navy #0F172A chairs, small crimson #DC2626 accent, no readable text, 4:5.",
    visualStyle: "Editorial Photography",
    aspectRatio: "4:5",
    skillsUsed: [
      "skill-anti-slop-copywriting",
      "skill-platform-native-hooks",
      "skill-brand-art-direction",
    ],
    qaScore: 95,
    qaNotes: "Community tone natural; concrete checklist; Book 2 link accurate.",
    approvalStatus: "approved",
  }),
  post(8, {
    ...T3,
    platform: "facebook",
    format: "post",
    title: "How a book club is using Chapter 1 to run an AI literacy night",
    hook: "Last week a neighborhood book club turned Chapter 1 into a 40-minute AI literacy night.\nNo slides, just three real workflows and one rule from Book 2.",
    body: "Everyone brought one task they repeat every week. We read Chapter 1 together, paired up, and rewrote each task as a human problem sentence.\n\nThe conversation stayed practical because nobody had to be an engineer. The room left with three experiments to try before the next meeting.\n\nThe Ten Commandments for the AI Age releases Feb 23, 2027 from San Eng, Dr. Felix Arndt, and Alvin Foo. Chapter 1 works well for a first gathering.",
    cta: "Save this format for your next book club or learning night.",
    hashtags: ["#WorkOptional", "#BookClub", "#Book2"],
    visualPrompt:
      "Editorial photograph of a book club table with one open book, warm paper #F8FAFC mugs, deep navy #0F172A chairs, one crimson #DC2626 bookmark, natural afternoon light, no text inside image, 4:5.",
    visualStyle: "Editorial Photography",
    aspectRatio: "4:5",
    skillsUsed: [
      "skill-anti-slop-copywriting",
      "skill-platform-native-hooks",
      "skill-brand-compliance-qa",
    ],
    qaScore: 93,
    qaNotes: "Book club story grounded; Book 2 release date and authors verified.",
    approvalStatus: "approved",
  }),
  post(9, {
    ...T2,
    platform: "facebook",
    format: "post",
    title: "A simple rule to spot a recycled AI case study",
    hook: "If an AI case study has no human before-and-after, close the tab.\nHere is the one rule we use to check a claim before sharing it.",
    body: "Ask: what did a real person do differently on day two?\n\nIf the answer is only faster dashboards or a vague promise, the story is not ready to guide your team. A useful case study shows the old step, the new step, and the person who owns the result.\n\nBook 2 calls this keeping durable rules and dropping short-lived myths. It is a simple filter that protects your attention and your team calendar.",
    cta: "Share the filter you use before you repeat an AI claim.",
    hashtags: ["#WorkOptional", "#CriticalThinking", "#Book2"],
    visualPrompt:
      "Minimalist framework diagram on warm paper #F8FAFC with two navy #0F172A columns labelled by simple shapes and one crimson #DC2626 divider arrow, clean top margin, no rendered words, 1:1.",
    visualStyle: "Minimalist Framework Diagram",
    aspectRatio: "1:1",
    skillsUsed: [
      "skill-anti-slop-copywriting",
      "skill-platform-native-hooks",
      "skill-brand-compliance-qa",
    ],
    qaScore: 92,
    qaNotes: "Rule clear; no hype; Book 2 principle accurate.",
    approvalStatus: "approved",
  }),
  post(10, {
    ...T4,
    platform: "facebook",
    format: "carousel",
    title: "Four calm design rules for your next AI launch",
    hook: "A launch page can be quiet and still convert.\nHere are four design rules we use on the WorkOptional website.",
    body: "1. One focal idea per screen.\n2. One main action, styled in crimson #DC2626.\n3. Generous warm paper #F8FAFC space around the headline.\n4. Deep navy #0F172A type with no decorative noise behind it.\n\nThese four rules come from our WorkOptional visual language and echo Book 2 Commandment #4: design for attention, not noise. Calm layouts help readers understand the next step without extra scrolling.",
    cta: "Pick one rule to apply to your landing page this week.",
    hashtags: ["#WorkOptional", "#WebDesign", "#Book2"],
    visualPrompt:
      "Swiss editorial poster series cover on warm paper #F8FAFC with a deep navy #0F172A headline block and one crimson #DC2626 accent circle, large clean margins, no text inside generated image, 1:1.",
    visualStyle: "Swiss Editorial Poster",
    aspectRatio: "1:1",
    skillsUsed: [
      "skill-editorial-matrix-20",
      "skill-brand-art-direction",
      "skill-anti-slop-copywriting",
    ],
    qaScore: 94,
    qaNotes: "Design rules concrete; palette hex values locked; anti-slop clean.",
    approvalStatus: "approved",
  }),
  post(11, {
    ...T1,
    platform: "facebook",
    format: "post",
    title: "Ask this one question before your next automation demo",
    hook: "At the end of every automation demo, ask this one question.\nWhich human problem gets easier on day two?",
    body: "Day one demos are exciting. Day two is where the team actually lives.\n\nIf nobody can describe the person whose queue shrinks or the decision that gets clearer, the demo is still a prototype. Our team started writing the day-two answer before the meeting and the conversation changed immediately.\n\nBook 2 Commandment #1 keeps the focus on the human problem before the tool choice.",
    cta: "Use the day-two question in your next vendor meeting.",
    hashtags: ["#WorkOptional", "#Automation", "#Book2"],
    visualPrompt:
      "Editorial photograph of a laptop closed on a meeting table with one handwritten question card and warm paper #F8FAFC notes, deep navy #0F172A shadows, small crimson #DC2626 pen, no readable text, 4:5.",
    visualStyle: "Editorial Photography",
    aspectRatio: "4:5",
    skillsUsed: [
      "skill-anti-slop-copywriting",
      "skill-platform-native-hooks",
      "skill-brand-art-direction",
    ],
    qaScore: 91,
    qaNotes: "Question practical; voice natural; no cliches.",
    approvalStatus: "waiting_go",
  }),
  post(12, {
    ...T1,
    platform: "x_threads",
    format: "thread",
    title: "A 3-post thread: the human-first AI checklist",
    hook: "1/ Most AI teams start with tools. WorkOptional starts one step earlier.\n2/ Write the human problem in one sentence before you compare models.\n3/ If a workflow cannot name the person it helps, it is not ready to automate.",
    body: "The checklist takes two minutes:\nOne: human problem in one sentence.\nTwo: the person whose week gets easier.\nThree: the decision they still own.\n\nBook 2 Commandment #1 is the anchor. Save this thread for your next workflow review.",
    cta: "Reply with the human problem sentence your team is working on.",
    hashtags: ["#WorkOptional", "#AITools", "#Book2"],
    visualPrompt:
      "Minimalist framework diagram on deep navy #0F172A background with three stacked warm paper #F8FAFC cards and one crimson #DC2626 check accent, clean spacing, no text rendered, 16:9.",
    visualStyle: "Minimalist Framework Diagram",
    aspectRatio: "16:9",
    skillsUsed: [
      "skill-anti-slop-copywriting",
      "skill-platform-native-hooks",
      "skill-ai-trend-bridge",
    ],
    qaScore: 93,
    qaNotes: "Three-line hook sharp; checklist clear; no banned phrases.",
    approvalStatus: "waiting_go",
  }),
  post(13, {
    ...T2,
    platform: "x_threads",
    format: "thread",
    title: "How to read an AI trend without getting fooled",
    hook: "1/ A screenshot is not evidence.\n2/ Ask who changed their behavior after the workflow ran.\n3/ If the answer is nobody, keep the trend on your watchlist.",
    body: "Three quick checks:\nWho uses it daily?\nWhat did they stop doing?\nWhat breaks if the model changes?\n\nBook 2 Commandment #2 is a useful filter: keep durable rules, drop short-lived myths. Share the trend only when the evidence survives those questions.",
    cta: "Save this three-step check for the next trend thread you read.",
    hashtags: ["#WorkOptional", "#AITrends", "#Book2"],
    visualPrompt:
      "Minimalist framework diagram with a deep navy #0F172A magnifying glass shape over warm paper #F8FAFC grid and one crimson #DC2626 highlight square, clean top space, no text inside, 16:9.",
    visualStyle: "Minimalist Framework Diagram",
    aspectRatio: "16:9",
    skillsUsed: [
      "skill-anti-slop-copywriting",
      "skill-platform-native-hooks",
      "skill-brand-compliance-qa",
    ],
    qaScore: 90,
    qaNotes: "Concise thread; anti-slop clean; evidence framing accurate.",
    approvalStatus: "waiting_go",
  }),
  post(14, {
    ...T3,
    platform: "x_threads",
    format: "thread",
    title: "A 20-minute AI learning loop for small teams",
    hook: "1/ Twenty minutes a week is enough to build AI literacy.\n2/ Read one page, test one workflow, share one lesson.\n3/ Rotate the facilitator so the habit stays with the team.",
    body: "Week one: read one page from Book 2.\nWeek two: test one workflow on a real task.\nWeek three: share one lesson and one limit.\n\nRotate the facilitator so the learning does not depend on one person. Chapter 1 is a practical starting point for a twelve-person cohort.",
    cta: "Start a twenty-minute learning loop with your team this week.",
    hashtags: ["#WorkOptional", "#TeamLearning", "#Book2"],
    visualPrompt:
      "Editorial photograph of a small team notebook and timer on a warm paper #F8FAFC table, deep navy #0F172A covers, one crimson #DC2626 sticky tab, natural light, no text inside image, 16:9.",
    visualStyle: "Editorial Photography",
    aspectRatio: "16:9",
    skillsUsed: [
      "skill-anti-slop-copywriting",
      "skill-platform-native-hooks",
      "skill-brand-art-direction",
    ],
    qaScore: 91,
    qaNotes: "Practical loop; clear Book 2 link; no hype.",
    approvalStatus: "waiting_go",
  }),
  post(15, {
    ...T4,
    platform: "x_threads",
    format: "thread",
    title: "Your interface does not need more panels",
    hook: "1/ More panels do not make an AI product clearer.\n2/ One focal idea and one next step beat five dashboards.\n3/ Attention is the scarce resource your interface manages.",
    body: "Try this edit on your next screen:\nRemove one panel.\nMake the main action crimson #DC2626.\nGive the headline room to breathe on warm paper #F8FAFC.\n\nBook 2 Commandment #4 is simple: design for attention, not noise. Readers stay when the next step is obvious.",
    cta: "Remove one panel from your screen today and notice what gets clearer.",
    hashtags: ["#WorkOptional", "#UXDesign", "#Book2"],
    visualPrompt:
      "Swiss editorial poster on warm paper #F8FAFC with one deep navy #0F172A block, one crimson #DC2626 button square, wide margin and clean grid, no letters inside image, 16:9.",
    visualStyle: "Swiss Editorial Poster",
    aspectRatio: "16:9",
    skillsUsed: [
      "skill-anti-slop-copywriting",
      "skill-platform-native-hooks",
      "skill-brand-art-direction",
    ],
    qaScore: 90,
    qaNotes: "Design edit practical; brand palette locked; no cliches.",
    approvalStatus: "waiting_go",
  }),
  post(16, {
    ...T1,
    platform: "reels_9x16",
    format: "video_9x16",
    title: "Stop automating before you define the problem",
    hook: "0-3s: Most teams automate the wrong task first. Here is the ten-second check that fixes it.",
    body: "0-3s HOOK: Most teams automate the wrong task first.\n3-10s PATTERN INTERRUPT: Four shiny tools appear on screen, then one hand closes the laptop.\n10-32s BOOK 2 PROOF: A consulting team mapped five intake calls before adding an assistant. They cut two tools and made the summary step easier to review using Commandment #1 from The Ten Commandments for the AI Age.\n32-48s ACTIONABLE RULE: Write the human problem in one sentence before you compare any tool.\n48-55s CTA: Save this and run the check before your next demo. Education, not investment advice.",
    cta: "Save this video and run the problem check before your next demo.",
    hashtags: ["#WorkOptional", "#AIWorkflow", "#Book2"],
    visualPrompt:
      "Sora/Runway-ready 9:16 vertical shot list: warm paper desk with closed laptop, deep navy #0F172A backdrop, one crimson #DC2626 sticky note, slow push-in, soft window light, clean captions added in edit, no text inside generated frames.",
    visualStyle: "Editorial Photography",
    aspectRatio: "9:16",
    storyboard: [
      "0-3s HOOK | Close-up: hand pauses over an automation dashboard | Spoken: Most teams automate the wrong task first. | Visual prompt: warm paper desk, deep navy backdrop, crimson sticky note, slow push-in",
      "3-10s INTERRUPT | Cut: four tool windows on a laptop screen close at once | Caption: Tool-first? Pause. | Visual prompt: laptop closing, navy shadow, clean editorial light",
      "10-22s PROOF | B-roll: whiteboard map of five intake calls with two tool cards removed | Caption: Map the work first. | Visual prompt: whiteboard with navy lines and crimson removed cards",
      "22-32s PROOF | Medium shot: operator writes one problem sentence on paper | Caption: One sentence. One owner. | Visual prompt: hand writing on warm paper, navy pen",
      "32-48s RULE | Front-facing presenter on warm paper #F8FAFC wall | Caption: Problem first. Tool second. | Visual prompt: calm editorial studio, navy shirt, crimson accent",
      "48-55s CTA | End card with Book 2 cover placeholder and disclaimer | Caption: Education, not investment advice. | Visual prompt: navy #0F172A card, warm paper border, no text rendered inside image",
    ],
    skillsUsed: [
      "skill-retention-video-9x16",
      "skill-anti-slop-copywriting",
      "skill-platform-native-hooks",
      "skill-brand-art-direction",
    ],
    qaScore: 97,
    qaNotes:
      "Five timed beats total 55s; disclaimer present; Book 2 Commandment #1 verified; captions short.",
    approvalStatus: "approved",
  }),
  post(17, {
    ...T2,
    platform: "reels_9x16",
    format: "video_9x16",
    title: "The 3-second test for an AI claim",
    hook: "0-3s: Before you share an AI result, run this three-second test.",
    body: "0-3s HOOK: Before you share an AI result, run this three-second test.\n3-10s PATTERN INTERRUPT: A glossy case study slide spins, then flips to a blank before-and-after page.\n10-32s BOOK 2 PROOF: Ask who changed their behavior after the workflow ran. If the slide cannot show a real person doing the new step, it is still a pitch. Commandment #2 in The Ten Commandments for the AI Age tells leaders to keep durable rules and drop short-lived myths.\n32-48s ACTIONABLE RULE: Look for one human before-and-after before you repeat the number.\n48-55s CTA: Save this test for your next vendor call. Education, not investment advice.",
    cta: "Save this three-second test for your next vendor call.",
    hashtags: ["#WorkOptional", "#AIClaims", "#Book2"],
    visualPrompt:
      "Sora/Runway-ready 9:16 editorial sequence: glossy slide flipping into warm paper #F8FAFC before-and-after cards, deep navy #0F172A studio background, one crimson #DC2626 underline, crisp lighting, no rendered text in frames.",
    visualStyle: "Swiss Editorial Poster",
    aspectRatio: "9:16",
    storyboard: [
      "0-3s HOOK | Close-up: thumb scrolling past glossy AI claim cards | Spoken: Before you share an AI result, run this three-second test. | Visual prompt: navy background, crimson swipe accent, no text rendered",
      "3-10s INTERRUPT | Cut: slide flips to a blank warm paper #F8FAFC card | Caption: Where is the before-and-after? | Visual prompt: clean flip animation, navy shadows",
      "10-24s PROOF | B-roll: two cards side by side, one old step and one new step | Caption: Real person. Real change. | Visual prompt: warm paper cards with navy icons and crimson divider",
      "24-32s PROOF | Medium shot: presenter points to the changed step | Caption: Behavior first. | Visual prompt: calm studio, navy shirt, editorial light",
      "32-48s RULE | Front-facing rule card on navy #0F172A with warm paper border | Caption: Ask who changed their behavior. | Visual prompt: Swiss poster card, crimson underline accent",
      "48-55s CTA | End card with Book 2 cover placeholder and disclaimer | Caption: Education, not investment advice. | Visual prompt: navy card, warm paper margin, no text inside image",
    ],
    skillsUsed: [
      "skill-retention-video-9x16",
      "skill-anti-slop-copywriting",
      "skill-platform-native-hooks",
      "skill-brand-compliance-qa",
    ],
    qaScore: 96,
    qaNotes:
      "Timed beats complete; Book 2 fact check passed; disclaimer present; anti-slop clean.",
    approvalStatus: "approved",
  }),
  post(18, {
    ...T4,
    platform: "reels_9x16",
    format: "video_9x16",
    title: "Design for attention, not noise",
    hook: "0-3s: Your reader gives you three seconds. Your layout should spend them carefully.",
    body: "0-3s HOOK: Your reader gives you three seconds. Your layout should spend them carefully.\n3-10s PATTERN INTERRUPT: A crowded page with ten badges dissolves into one calm editorial card.\n10-32s BOOK 2 PROOF: We rebuilt a WorkOptional launch block with one focal idea, one crimson #DC2626 action, and generous warm paper #F8FAFC space. Readers found the next step faster. Commandment #4 in The Ten Commandments for the AI Age says design for attention, not noise.\n32-48s ACTIONABLE RULE: Remove one competing element from your screen before the next publish.\n48-55s CTA: Save this edit and try it on your homepage today. Education, not investment advice.",
    cta: "Save this edit and try it on your homepage today.",
    hashtags: ["#WorkOptional", "#EditorialDesign", "#Book2"],
    visualPrompt:
      "Sora/Runway-ready 9:16 vertical motion prompt: noisy card collage dissolves into one calm warm paper #F8FAFC editorial card on deep navy #0F172A background, single crimson #DC2626 button accent, smooth dolly-in, no text rendered in frames.",
    visualStyle: "Swiss Editorial Poster",
    aspectRatio: "9:16",
    storyboard: [
      "0-3s HOOK | Close-up: crowded dashboard with too many panels | Spoken: Your reader gives you three seconds. | Visual prompt: busy navy UI panels, soft focus, no readable text",
      "3-10s INTERRUPT | Cut: panels clear away into one warm paper #F8FAFC card | Caption: One idea. | Visual prompt: clean editorial transition, crimson accent",
      "10-22s PROOF | B-roll: designer removes two badges and enlarges the headline space | Caption: Cut the noise. | Visual prompt: warm desk, navy notebook, crimson marker",
      "22-32s PROOF | Screen recording style shot: calm page with one crimson #DC2626 action | Caption: One next step. | Visual prompt: minimal SaaS card, navy border, soft shadow",
      "32-48s RULE | Presenter on warm paper wall with navy card | Caption: Remove one competing element. | Visual prompt: calm studio, navy shirt, editorial light",
      "48-55s CTA | End card with Book 2 cover placeholder and disclaimer | Caption: Education, not investment advice. | Visual prompt: navy #0F172A card, warm paper frame, no text inside image",
    ],
    skillsUsed: [
      "skill-retention-video-9x16",
      "skill-brand-art-direction",
      "skill-anti-slop-copywriting",
    ],
    qaScore: 95,
    qaNotes: "Visual rules match brand palette; five beats complete; disclaimer present.",
    approvalStatus: "approved",
  }),
  post(19, {
    ...T3,
    platform: "website",
    format: "article_snippet",
    title: "AI Literacy Cohort Guide for Small Teams",
    hook: "A practical guide for running a 12-person AI literacy cohort with one chapter, one workflow, and one shared reflection.",
    body: "Start with one chapter from The Ten Commandments for the AI Age. Ask each participant to bring one task they repeat every week.\n\nSession one maps the human problem behind each task. Session two tests one small workflow. Session three shares what changed and what stayed manual.\n\nKeep the group small, rotate the facilitator, and end every session with one rule participants will try before the next meeting. Book 2 arrives Feb 23, 2027 from San Eng, Dr. Felix Arndt, and Alvin Foo. Education, not investment advice.",
    cta: "Download the cohort outline and adapt it for your next team session.",
    hashtags: ["#WorkOptional", "#AILiteracy", "#Book2"],
    visualPrompt:
      "Editorial magazine layout photograph of a small cohort around a warm paper #F8FAFC table with printed chapter pages, deep navy #0F172A chairs, one crimson #DC2626 folder, wide top negative space, no text inside image, 16:9.",
    visualStyle: "Swiss Editorial Poster",
    aspectRatio: "16:9",
    skillsUsed: [
      "skill-anti-slop-copywriting",
      "skill-editorial-matrix-20",
      "skill-brand-art-direction",
    ],
    qaScore: 94,
    qaNotes: "Guide practical; authors and launch date verified; no invented pricing details.",
    approvalStatus: "pushed_to_campaign",
  }),
  post(20, {
    ...T2,
    platform: "website",
    format: "article_snippet",
    title: "Book 2 AI Case Study Checklist",
    hook: "Use this checklist to separate durable case studies from recycled AI announcements.",
    body: "Check one: the case study names the person whose work changed.\nCheck two: it shows the old step and the new step.\nCheck three: the result survives a tool swap.\nCheck four: the team explains what stayed manual.\n\nThe Ten Commandments for the AI Age builds its rules around this kind of evidence: concrete behavior, clear limits, and repeatable practice. Use the checklist before you repeat an AI claim in a meeting or a post. Education, not investment advice.",
    cta: "Save the checklist and use it on the next AI vendor story you read.",
    hashtags: ["#WorkOptional", "#AICaseStudies", "#Book2"],
    visualPrompt:
      "Minimalist framework diagram on warm paper #F8FAFC with four clean navy #0F172A checklist rows and one crimson #DC2626 check mark accent, balanced margins, no text rendered inside image, 16:9.",
    visualStyle: "Minimalist Framework Diagram",
    aspectRatio: "16:9",
    skillsUsed: [
      "skill-anti-slop-copywriting",
      "skill-brand-compliance-qa",
      "skill-platform-native-hooks",
    ],
    qaScore: 92,
    qaNotes: "Checklist clear; Book 2 facts verified; anti-slop clean; disclaimer included.",
    approvalStatus: "pushed_to_campaign",
  }),
]

export const SEEDED_TREND_FACTORY_PACK: TrendFactoryPack = {
  packId: "pack-trend-factory-book2-20261222",
  generatedAt: "2026-12-22T07:30:00.000Z",
  engine: "seeded-showcase",
  focusTopic:
    "AI work-design and responsible adoption for The Ten Commandments for the AI Age (Book 2)",
  trends: [...SEEDED_TREND_SIGNALS],
  posts: [...SEEDED_TREND_FACTORY_POSTS],
}

const TREND_FACTORY_DESCRIPTION =
  "Daily AI trend radar that scores Brand Fit, maps four signals to WorkOptional Book 2 Commandments, plans a balanced 20-post editorial matrix across five platforms, writes anti-slop copy, produces brand-locked visual prompts and 9:16 storyboards, runs Vero brand QA with rework bounce-back, waits for batch Human GO, and fans out approved posts to LinkedIn Company, Facebook Page, and Website."

const TREND_FACTORY_STEPS: WorkflowStep[] = [
  {
    id: "step-trend-radar",
    kind: "agent",
    name: "Scout — AI Trend Radar",
    agentId: "scout",
    agentVersion: 1,
    promptTemplate:
      "Run the daily AI trend radar. Collect emerging AI and work-design signals from public sources, score Brand Fit from 0 to 100, map each trend to a Book 2 Commandment, and reject generic AI news recaps. Use the attached Creator Skills playbook.",
    attachedSkillIds: ["skill-ai-trend-bridge"],
    mediaTool: "none",
    readOnlyPublicBrain: true,
    outputArtifactTitle: "Daily AI Trend Radar Signals",
    outputArtifactType: "trend_radar",
  },
  {
    id: "step-editorial-matrix",
    kind: "agent",
    name: "Ollie — 20-Post Daily Editorial Matrix",
    agentId: "ollie",
    agentVersion: 1,
    promptTemplate:
      "Build the 20-post editorial matrix: 6 LinkedIn, 5 Facebook, 4 X/Threads, 3 Reels/TikTok 9:16, and 2 Website/Newsletter. Rotate Contrarian, Framework, Story, Tactical, and Visual Card angles across the pack without repeating titles or hooks.",
    attachedSkillIds: ["skill-editorial-matrix-20"],
    mediaTool: "none",
    outputArtifactTitle: "20-Post Daily Editorial Matrix",
    outputArtifactType: "editorial_matrix",
  },
  {
    id: "step-copy-20",
    kind: "agent",
    name: "Inky — Anti-Slop Copy for 20 Posts",
    agentId: "inky",
    agentVersion: 1,
    promptTemplate:
      "Write all 20 posts from the approved matrix. Use platform-native hooks, anti-slop founder voice, concrete lived examples, and Book 2 facts only. Include Education, not investment advice where relevant and never invent tier pricing or batch figures.",
    attachedSkillIds: ["skill-anti-slop-copywriting", "skill-platform-native-hooks"],
    mediaTool: "none",
    outputArtifactTitle: "20-Post Copy Pack",
    outputArtifactType: "content_pack",
  },
  {
    id: "step-visual-studio",
    kind: "agent",
    name: "Ikigai — Brand-Locked Visual Studio",
    agentId: "milo",
    agentVersion: 1,
    promptTemplate:
      "Create brand-locked visual prompts for every post using deep navy #0F172A, crimson #DC2626, and warm editorial paper #F8FAFC with typography-safe negative space and no garbled text inside generated images. For Reels, write full 9:16 storyboards with timed beats and Sora/Runway-ready visual prompts.",
    attachedSkillIds: ["skill-brand-art-direction", "skill-retention-video-9x16"],
    mediaTool: "openai_image",
    outputArtifactTitle: "20-Post Visual Prompt Pack",
    outputArtifactType: "visual_pack",
  },
  {
    id: "step-brand-qa-gate",
    kind: "quality_gate",
    name: "Vero — Brand & Anti-Slop QA Gate",
    reviewerAgentId: "vero",
    reviewerVersion: 1,
    checks: [
      "Voice Fidelity scored 85 or higher",
      "Anti-Slop Cleanliness has zero banned cliches",
      "Product Fact Accuracy matches Book 2 launch Feb 23, 2027 and authors San Eng, Dr. Felix Arndt, Alvin Foo",
      "Zero invented pricing, tier figures, or discount promises",
      "Brand Kit palette and disclaimer rules followed",
    ],
    reworkTargetStepId: "step-copy-20",
    maxReworkAttempts: 2,
    attachedSkillIds: ["skill-brand-compliance-qa"],
    mediaTool: "none",
  },
  {
    id: "step-batch-go",
    kind: "human_go",
    name: "Batch Approve 20-Post Pack (GO)",
    approverRole: "org_admin",
    artifactTitle: "Daily 20-Post Content Pack",
    checkpointKey: "trend_factory_batch_go",
    expiryHours: 24,
    reason:
      "Approve the full 20-post pack before any channel publish action is unlocked.",
    mediaTool: "none",
  },
  {
    id: "step-publish-fanout",
    kind: "connector_action",
    name: "Zip — Publish Fan-Out to LinkedIn, Facebook & Website",
    connectorId: "conn-linkedin-company",
    connectorIds: ["conn-linkedin-company", "conn-fb-page", "conn-website"],
    actionName: "publish_20_post_pack",
    requiresGo: true,
    description:
      "Publishes approved posts to LinkedIn Company, Facebook Page, and Website after batch Human GO. Reels hand off to the connected scheduler.",
    mediaTool: "none",
  },
]

const TREND_FACTORY_TRIGGERS: WorkflowTriggerBinding[] = [
  {
    id: "trg-trend-factory-daily",
    kind: "schedule",
    label: "Daily trend radar at 07:00 ICT",
    enabled: true,
    pinnedVersion: 2,
    runAs: "company_admin",
    cronExpr: "0 7 * * *",
    timezone: "Asia/Ho_Chi_Minh",
    dedupeKeyTemplate: "trend-factory-daily:scheduledForUtc",
    samplePayload: {
      focusTopic: "AI work-design and responsible adoption for Book 2",
      postCount: "20",
    },
  },
  {
    id: "trg-trend-factory-manual",
    kind: "manual",
    label: "Manual trend focus",
    enabled: true,
    pinnedVersion: 2,
    runAs: "company_admin",
    dedupeKeyTemplate: "trend-factory-manual:runId",
    samplePayload: { focusTopic: "Agentic workflow overload at work" },
  },
]

const TREND_FACTORY_ARTIFACT: WorkflowShowcaseArtifact = {
  title: "Daily AI Trend Radar · 20-Post Book 2 Content Pack",
  kind: "social_pack",
  markdown: [
    "# Daily AI Trend Radar · 20-Post Book 2 Content Pack",
    "",
    "> Education, not investment advice.",
    "",
    "## Four Trend Signals",
    "1. Agentic workflow overload at work — Brand Fit 93/100 — Commandment #1: Start with the human problem.",
    "2. Skepticism of unverified AI case studies — Brand Fit 90/100 — Commandment #2: Separate durable rules from short-lived myths.",
    "3. AI literacy cohorts for small teams — Brand Fit 96/100 — Commandment #3: Learn in public with clear boundaries.",
    "4. Calm editorial interfaces after AI clutter — Brand Fit 88/100 — Commandment #4: Design for attention, not noise.",
    "",
    "## 20-Post Editorial Matrix",
    "- LinkedIn: 6 posts (Contrarian, Framework, Story, Tactical, Carousel).",
    "- Facebook: 5 posts (community stories, checklist, calm design carousel).",
    "- X / Threads: 4 three-line threads.",
    "- Reels / TikTok 9:16: 3 full storyboards with timed beats.",
    "- Website / Newsletter: 2 article snippets.",
    "",
    "## Quality Gate",
    "- Vero brand and anti-slop gate passed every post at 88 or higher.",
    "- Book 2 launch Feb 23, 2027 and authors San Eng, Dr. Felix Arndt, and Alvin Foo verified.",
    "- No invented tier pricing, batch figures, or discount promises.",
    "- Saved deliverable: 20-Post Book 2 Content Pack in Project Assets.",
  ].join("\n"),
  metrics: [
    { label: "Trend signals", value: "4 mapped to Book 2 Commandments" },
    { label: "Posts per day", value: "20 across 5 platforms" },
    { label: "Platform mix", value: "6 LinkedIn / 5 Facebook / 4 X-Threads / 3 Reels / 2 Website" },
    { label: "Quality gate", value: "Every post 88 or higher, rework below 85" },
  ],
  recommendedActions: [
    {
      id: "act-trend-approve-batch",
      title: "Batch approve the 20-post pack after Vero QA",
      impact: "high",
      targetLabel: "Approvals & Tasks · Daily Trend Pack",
      targetSection: "tasks",
    },
    {
      id: "act-trend-save-pack",
      title: "Review the 20-post pack saved in Project Assets",
      impact: "high",
      targetLabel: "Project Assets · Trend Factory Pack",
      targetSection: "workflows",
    },
    {
      id: "act-trend-pin-facts",
      title: "Pin Book 2 launch facts in Company Brain for daily reuse",
      impact: "medium",
      targetLabel: "Company Brain · Book 2 facts",
      targetSection: "brain",
    },
    {
      id: "act-trend-schedule",
      title: "Confirm the 07:00 ICT daily trend radar schedule",
      impact: "medium",
      targetLabel: "Schedule · Daily trend radar",
      targetSection: "schedule",
    },
  ],
}

const TREND_FACTORY_RUN_ID = "run_WF_DRY_DAILY_TREND_20_POSTS_20261222_A"

const TREND_FACTORY_RUN: WorkflowDryRunResult = {
  runId: TREND_FACTORY_RUN_ID,
  workflowId: "wf-daily-trend-20-posts",
  workflowVersion: 2,
  mode: "dry_run",
  externalSideEffectsBlocked: true,
  startedAt: "2026-12-22T07:00:00.000Z",
  finishedAt: "2026-12-22T07:04:30.000Z",
  overallStatus: "completed",
  blockedConnectorIds: [],
  approvalId: "appr_DRY_TREND_FACTORY_20261222_A",
  notifiedFollowers: ["Sonny", "Ollie"],
  steps: [
    {
      stepRunId: `${TREND_FACTORY_RUN_ID}:s1:step-trend-radar`,
      stepId: "step-trend-radar",
      stepName: "Scout — AI Trend Radar",
      kind: "agent",
      status: "passed",
      durationMs: 480,
      summary: "Scored 4 trend signals; mapped each to one Book 2 Commandment and rejected generic AI news recaps.",
    },
    {
      stepRunId: `${TREND_FACTORY_RUN_ID}:s2:step-editorial-matrix`,
      stepId: "step-editorial-matrix",
      stepName: "Ollie — 20-Post Daily Editorial Matrix",
      kind: "agent",
      status: "passed",
      durationMs: 540,
      summary: "Balanced 20 posts across 5 platforms and 5 rotating angles.",
    },
    {
      stepRunId: `${TREND_FACTORY_RUN_ID}:s3:step-copy-20`,
      stepId: "step-copy-20",
      stepName: "Inky — Anti-Slop Copy for 20 Posts",
      kind: "agent",
      status: "passed",
      durationMs: 600,
      summary: "Wrote 20 distinct anti-slop posts with platform-native hooks and Book 2 facts.",
    },
    {
      stepRunId: `${TREND_FACTORY_RUN_ID}:s4:step-visual-studio`,
      stepId: "step-visual-studio",
      stepName: "Ikigai — Brand-Locked Visual Studio",
      kind: "agent",
      status: "passed",
      durationMs: 480,
      summary: "Produced 20 brand-locked visual prompts and 3 full 9:16 Reels storyboards.",
    },
    {
      stepRunId: `${TREND_FACTORY_RUN_ID}:s5:step-brand-qa-gate`,
      stepId: "step-brand-qa-gate",
      stepName: "Vero — Brand & Anti-Slop QA Gate",
      kind: "quality_gate",
      status: "rework_passed",
      durationMs: 360,
      summary: "First pass bounced one post back to step-copy-20; rework passed on attempt 1 of 2 with every post at 88 or higher.",
    },
    {
      stepRunId: `${TREND_FACTORY_RUN_ID}:s6:step-batch-go`,
      stepId: "step-batch-go",
      stepName: "Batch Approve 20-Post Pack (GO)",
      kind: "human_go",
      status: "passed",
      durationMs: 40,
      summary: "Simulated org_admin batch GO for the 20-post pack.",
    },
    {
      stepRunId: `${TREND_FACTORY_RUN_ID}:s7:step-publish-fanout`,
      stepId: "step-publish-fanout",
      stepName: "Zip — Publish Fan-Out to LinkedIn, Facebook & Website",
      kind: "connector_action",
      status: "passed",
      durationMs: 240,
      summary: "Simulated publish_20_post_pack on LinkedIn Company, Facebook Page, and Website; no external side effect executed.",
      externalBlockedNote:
        "External side effect blocked: publish_20_post_pack was not executed in dry-run.",
    },
  ],
  producedArtifact: TREND_FACTORY_ARTIFACT,
  savedAsset: {
    id: "8f7e6d5c-4b3a-4210-9f8e-7d6c5b4a3210",
    title: "Daily AI Trend Radar · 20-Post Book 2 Content Pack",
    scope: "project",
    projectId: "book2-launch",
    shared: false,
    bucket: "rr-assets",
    objectPathHint: "workoptional/book2-launch/8f7e6d5c-4b3a-4210-9f8e-7d6c5b4a3210",
    category: "media",
    originLabel: "Workflow · Trend Factory",
    tags: ["20-post pack", "Trend radar"],
    deliverableLink: {
      workflowId: "wf-daily-trend-20-posts",
      runId: TREND_FACTORY_RUN_ID,
      stepRunId: `${TREND_FACTORY_RUN_ID}:s3:step-copy-20`,
      outputKey: "trend_factory_pack",
    },
  },
}

export const TREND_FACTORY_WORKFLOW: WorkflowDefinition = {
  id: "wf-daily-trend-20-posts",
  slug: "daily-trend-20-posts",
  name: "Daily AI Trend Radar -> 20-Post Content Factory",
  category: "content_video",
  status: "active",
  description: TREND_FACTORY_DESCRIPTION,
  currentVersion: 2,
  hasDraft: false,
  draftDescription: TREND_FACTORY_DESCRIPTION,
  draftSteps: JSON.parse(JSON.stringify(TREND_FACTORY_STEPS)) as WorkflowStep[],
  publishedSteps: JSON.parse(JSON.stringify(TREND_FACTORY_STEPS)) as WorkflowStep[],
  versions: [
    {
      version: 1,
      publishedAt: "2026-12-18T08:00:00.000Z",
      summary: "Initial daily trend radar workflow",
      description: "Scan AI trends and map high-fit signals to Book 2 Commandments.",
      steps: JSON.parse(JSON.stringify(TREND_FACTORY_STEPS.slice(0, 3))) as WorkflowStep[],
    },
    {
      version: 2,
      publishedAt: "2026-12-22T08:00:00.000Z",
      summary: "Add 20-post editorial matrix, visual studio, and brand QA gate",
      description: TREND_FACTORY_DESCRIPTION,
      steps: JSON.parse(JSON.stringify(TREND_FACTORY_STEPS)) as WorkflowStep[],
    },
  ],
  triggers: JSON.parse(JSON.stringify(TREND_FACTORY_TRIGGERS)) as WorkflowTriggerBinding[],
  requiredConnectorIds: ["conn-linkedin-company", "conn-fb-page", "conn-website"],
  ownerId: "sonny",
  ownerName: "Sonny",
  followers: [
    { id: "sonny", name: "Sonny", role: "org_admin" },
    { id: "ollie", name: "Ollie", role: "member" },
  ],
  notifyOn: { completed: true, waitingGo: true, failed: true },
  outputAssetScope: "project",
  showcaseArtifact: JSON.parse(JSON.stringify(TREND_FACTORY_ARTIFACT)) as WorkflowShowcaseArtifact,
  runHistory: [JSON.parse(JSON.stringify(TREND_FACTORY_RUN)) as WorkflowDryRunResult],
  lastRunId: TREND_FACTORY_RUN_ID,
  lastRunAt: TREND_FACTORY_RUN.startedAt,
  updatedAt: "2026-12-22T08:00:00.000Z",
}
