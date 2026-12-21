import type { ProjectCampaign, CampaignDeliverable } from "../project-os/types"
import { createDefaultCampaignDetailState } from "../project-os/campaign-detail-store"
import { createDefaultProjectCampaignsState } from "../project-os/project-campaigns-store"
import { groupFor, typeOfPost, ENGINE, TREND_ID } from "./editorial"
import type {
  ContentItem,
  ContentMetrics,
  ContentPlatform,
  ContentTemplate,
  IdeaNote,
  OperationalTask,
  TrendFeedSource,
} from "./types"

export type DemoBrandAsset = {
  id: string
  name: string
  url: string
  folder: string
}

const DEMO_PREFIX = "/demo/workoptional/"

function asset(id: string, name: string, file: string, folder: string): DemoBrandAsset {
  return { id, name, url: `${DEMO_PREFIX}${file}`, folder }
}

export const DEMO_BRAND_ASSETS: DemoBrandAsset[] = [
  asset("asset-campaign-01", "Inside WOAgentOS", "wo-campaign-01-inside-woagentos.jpg", "Campaigns"),
  asset("asset-campaign-02", "Your AI Chief of Staff", "wo-campaign-02-your-ai-chief-of-staff.jpg", "Campaigns"),
  asset("asset-campaign-03", "Meet Your 2ndBrain", "wo-campaign-03-meet-your-2ndbrain.jpg", "Campaigns"),
  asset("asset-campaign-04", "Humans Make the Final Call", "wo-campaign-04-humans-make-the-final-call.jpg", "Campaigns"),
  asset("asset-campaign-05", "The Reading Ritual", "wo-campaign-05-the-reading-ritual.jpg", "Campaigns"),
  asset("asset-campaign-06", "Commandment Four", "wo-campaign-06-commandment-four.jpg", "Campaigns"),
  asset("asset-campaign-07", "From the Authors", "wo-campaign-07-from-the-authors.jpg", "Campaigns"),
  asset("asset-campaign-08", "A Day with IkiCrew", "wo-campaign-08-a-day-with-ikicrew.jpg", "Campaigns"),
  asset("asset-campaign-09", "Meet Alpha", "wo-campaign-09-meet-alpha.jpg", "Campaigns"),
  asset("asset-campaign-10", "Meet Panda", "wo-campaign-10-meet-panda.jpg", "Campaigns"),
  asset("asset-campaign-11", "Automate Work, Amplify Life", "wo-campaign-11-automate-work-amplify-life.jpg", "Campaigns"),
  asset("asset-campaign-12", "Learn, Transform, Invest", "wo-campaign-12-learn-transform-invest.jpg", "Campaigns"),
  asset("asset-book2-cover", "Book 2 Cover", "book2-cover.jpg", "Book 2"),
  asset("asset-book2-moonlit-launch", "Moonlit Launch", "book2-moonlit-launch.jpg", "Book 2"),
  asset("asset-book2-early-reader", "Early Reader Edition", "book2-early-reader.jpg", "Book 2"),
  asset("asset-book2-reading-desk", "Reading Desk", "book2-reading-desk.jpg", "Book 2"),
  asset("asset-book2-three-books", "Three Books", "book2-three-books.jpg", "Book 2"),
  asset("asset-authors-meet", "Meet the Authors", "authors-meet.jpg", "Book 2"),
  asset("asset-san-keynote-aef", "San Keynote at AEF", "san-keynote-aef.jpg", "Keynotes"),
  asset("asset-san-bloomberg", "San on Bloomberg", "san-bloomberg.jpg", "Keynotes"),
  asset("asset-art-moonbridge", "Moonbridge", "art-moonbridge.jpg", "Brand Art"),
  asset("asset-art-roots-signals", "Roots and Signals", "art-roots-signals.jpg", "Brand Art"),
  asset("asset-art-source-check", "Source Check", "art-source-check.jpg", "Brand Art"),
  asset("asset-art-verify-forecast", "Verify Forecast", "art-verify-forecast.jpg", "Brand Art"),
  asset("asset-crew-ikicrew", "IkiCrew", "crew-ikicrew.jpg", "Brand Art"),
]

export const BOOK2_PROJECT_ID = "proj-book2"
export const ACADEMY_PROJECT_ID = "proj-academy"
export const DEFAULT_BOOK2_PROJECT_NAME = "The Ten Commandments for the AI Age"
export const DEFAULT_ACADEMY_PROJECT_NAME = "WorkOptional Academy"

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

function campaignIdFor(name: string | null): string | null {
  return name ? `camp-${slugify(name)}` : null
}

function publishedMetrics(
  impressions: number,
  likes: number,
  comments: number,
  clicks: number,
): ContentMetrics {
  const engagementRate =
    impressions > 0 ? Math.round(((likes + comments) / impressions) * 1000) / 10 : 0
  return { impressions, likes, comments, clicks, engagementRate }
}

function media(file: string): string {
  return `${DEMO_PREFIX}${file}`
}

export const trends: [ContentPlatform, string, string, string, string][] = [
      ["linkedin", "Post", "Human judgment in an automated workday", "Yesterday I let AI sketch a client brief. I kept the final call on what to promise. Where do you draw that line? Explore the ten rules with San Eng, Dr. Felix Arndt and Alvin Foo at workoptional.ai/book.", "authors-meet.jpg"],
      ["facebook", "Post", "The myth of the all-knowing assistant", "Myth: AI always knows best. Rule: check one original source before sharing a claim. Try it today and tell us what you find. Discover Book 2 at workoptional.ai/book.", "art-source-check.jpg"],
      ["linkedin", "Carousel", "From meeting overload to a shorter week", "Slide 1 · Which meeting could become a note?\nSlide 2 · Ask AI to extract decisions.\nSlide 3 · Have the owner verify them.\nSlide 4 · Give the hour back to your team. More at workoptional.ai/book.", "book2-reading-desk.jpg"],
      ["facebook", "Video Script", "A 30-second fact check for AI forecasts", "0–5s · Show a confident prediction.\n5–20s · Ask where the number came from. Open the report and check the date.\n20–30s · Show the cover of The Ten Commandments for the AI Age and invite viewers to workoptional.ai/book.", "art-verify-forecast.jpg"],
      ["email", "Newsletter", "A reading ritual for the AI age", "Dear reader,\n\nWhat if you used your first ten minutes tomorrow to test one assumption? Bring one AI answer and check the evidence. Join us on 23 February 2027 for The Ten Commandments for the AI Age. Net proceeds go to charity.\n\nJoin the launch list at workoptional.ai/book.", "book2-cover.jpg"],
      ["linkedin","Post","The founder’s delegation test","Before handing a task to AI, write down what a bad decision would cost. Delegate a first draft, keep the customer promise human.","san-keynote-aef.jpg"],
      ["instagram","Carousel","Quiet hours for creative teams","Give your team one hour without alerts. Let AI collect the updates, then ask each teammate what they were able to finish.","book2-moonlit-launch.jpg"],
      ["facebook","Post","Can an assistant challenge your assumptions?","Try asking for the strongest objection to your launch plan. Now ask a colleague which objection deserves a test.","wo-campaign-02-your-ai-chief-of-staff.jpg"],
      ["linkedin","Post","What founders should measure beyond speed","We stopped counting words per minute. Instead, we track how often an AI draft needs a factual correction before reaching a reader.","san-bloomberg.jpg"],
      ["email","Newsletter","A reading group with a purpose","Bring a chapter to your next leadership circle. Compare one decision you would automate with one you would always keep human. Net proceeds go to charity.","wo-campaign-06-commandment-four.jpg"],
]

type SocialStory = [ContentPlatform, string, string, string, string, string[]]
const readyStories:Record<string,SocialStory> = {
  "camp-preorder-launch":["linkedin","book2-reading-desk.jpg","The first chapter challenge","Can a single page change your Monday?",
    "Read Chapter 1 of The Ten Commandments for the AI Age with your team. Leave the laptops closed for ten minutes.",
    ["Name one recurring distraction.","Hand off the first draft.","Choose who reviews it."]],
  "camp-asia-keynote-bulk":["facebook","book2-moonlit-launch.jpg","A book for every seat","What if everyone arrived at your keynote with a question?",
    "Send one chapter to each attendee before San Eng takes the stage. Ask them to bring a real decision.",
    ["Which task could AI handle?","Where could it get stuck?","Who takes responsibility?"]],
  "camp-website-fanpage-sprint":["instagram","wo-campaign-11-automate-work-amplify-life.jpg","One small rule to try tonight","Your laptop is closed. Is your workday over?",
    "Try a three-line handoff tonight so tomorrow starts with a clear decision.",
    ["Here’s what changed.","Here’s what needs a human.","Here’s what can wait."]],
  "camp-daily-ai-trend-posts":["linkedin","art-roots-signals.jpg","Five signals worth keeping today","Every morning Scout scans twenty AI headlines so you only read the ones that affect real work.",
    "Here is today’s practical filter from The Ten Commandments for the AI Age.",
    ["Skip hype without a named workflow.","Test one rule with a colleague before adopting it.","Keep the final customer promise human."]],
}
const socialStories: Record<string, SocialStory[]> = {
  "camp-preorder-launch": [
    ["instagram","book2-moonlit-launch.jpg","The hour you get back","What would you do with an hour nobody could book?",
      "Try one rule from The Ten Commandments for the AI Age before your next team meeting.",
      ["Let AI turn updates into a one-page brief.","Ask a teammate to flag the missing context.","Give the meeting slot back to everyone."]],
  ],
  "camp-asia-keynote-bulk": [
    ["linkedin","san-bloomberg.jpg","One question for the boardroom","The hardest question after an AI keynote is the one nobody puts on a slide.",
      "Who owns the decision when the model gets it wrong? Bring one customer promise to San Eng’s next leadership session.",
      ["Find the evidence behind the promise.","Name the person who can challenge it.","Agree who makes the final call."]],
    ["facebook","book2-cover.jpg","A reading circle for 250 colleagues","What if 250 copies led to 250 small experiments?",
      "For teams planning a Book 2 reading circle, here’s a 20-minute format to try after San’s keynote.",
      ["Pick one rule from Chapter 1.","Pair up and test it on a real brief.","Bring back the sentence you changed."]],
    ["instagram","book2-reading-desk.jpg","After the applause","A keynote lasts an hour. What sticks on Monday?",
      "Leave a copy of The Ten Commandments for the AI Age on the meeting table. Take ten minutes with your team.",
      ["Read a page together.","Name one task you can hand off.","Write down the judgment you’ll keep."]],
  ],
  "camp-website-fanpage-sprint": [
    ["facebook","book2-moonlit-launch.jpg","A quieter first hour","When did your inbox start writing your morning agenda?",
      "Tomorrow, try the first hour differently. Give your assistant the sorting and keep the choices.",
      ["Group messages by decision.","Check the original request.","Call the one person who needs you."]],
    ["linkedin","wo-campaign-04-humans-make-the-final-call.jpg","Before you press Send","An AI draft can sound helpful while making a promise you can’t keep.",
      "Before sending a customer reply, try this three-question check from our Book 2 reading group.",
      ["Did we verify the date?","Can our team deliver the offer?","Who will follow up personally?"]],
    ["instagram","book2-reading-desk.jpg","A ten-minute reading ritual","Ten quiet minutes. One page. A better question.",
      "Read Chapter 1 with a colleague and an AI assistant. Compare what each of you noticed.",
      ["Mark the rule that surprised you.","Ask AI for a counterexample.","Test it on a decision from this week."]],
    ["facebook","book2-cover.jpg","The first chapter is for sharing","Which decision would you never automate?",
      "We’re collecting answers for the launch of The Ten Commandments for the AI Age. Add yours in the comments.",
      ["Name the decision.","Tell us who it affects.","Share the question you’d ask first."]],
  ],
  "camp-daily-ai-trend-posts": [
    ["instagram","wo-campaign-08-a-day-with-ikicrew.jpg","One AI trend, one practical rule","Twenty headlines landed overnight. Only one changes how a small team runs Monday.",
      "Turn daily AI noise into a five-minute habit with The Ten Commandments for the AI Age.",
      ["Pick one workflow that drains your morning.","Let AI prepare the rough brief.","Keep the judgment call with your team."]],
    ["facebook","art-source-check.jpg","Before sharing an AI forecast","A confident chart still needs a real date and an original source.",
      "Before forwarding today’s viral AI claim, try this 30-second check from Book 2.",
      ["Find the original report.","Check when the data was collected.","Ask what changed since publication."]],
  ],
}

function socialCopy([channel,,,hook,body,points]: SocialStory) {
  return [
    hook, body, points.map((point,i)=> (channel==="linkedin" ? (i+1)+". " : "• ")+point).join("\n"),
    "Join San Eng, Dr. Felix Arndt and Alvin Foo at workoptional.ai/book. Net proceeds go to charity.",
    "#WorkOptional #AIForLeaders #FutureOfWork",
  ].join("\n\n")
}

export function createSeedContentItems(
  orgSlug: string,
  defaultProjectId?: string,
  defaultProjectName?: string,
  includeTrend = false,
): ContentItem[] {
  const bookId = defaultProjectId ?? BOOK2_PROJECT_ID
  const bookName = defaultProjectName ?? DEFAULT_BOOK2_PROJECT_NAME

  const items: ContentItem[] = [
    {
      id: "cnt-book2-01",
      orgSlug,
      projectId: bookId,
      projectName: bookName,
      campaignId: campaignIdFor("Book 2 V5.1 Launch"),
      campaignName: "Book 2 V5.1 Launch",
      platform: "facebook",
      format: "Post",
      title: "Commandment Four: Design for attention, not noise",
      copy: "Most teams add another panel when readers leave. Commandment Four in The Ten Commandments for the AI Age says the opposite: one focal idea, one clear next step, and enough calm space to think. READ MORE in Book 2, arriving Feb 23, 2027.",
      mediaUrl: media("wo-campaign-06-commandment-four.jpg"),
      originType: "workflow",
      originLabel: "Trend Factory · Post 04",
      originHref: "/workoptional/workflows/trend-factory",
      author: "Ikigai",
      approvalStatus: "approved",
      releaseStatus: "published",
      scheduledDate: "2026-12-15",
      scheduledTime: "09:30",
      liveUrl: "https://facebook.com/workoptional/posts/commandment-four",
      metrics: publishedMetrics(18400, 942, 86, 612),
      reviewerNote: null,
      createdAt: "2026-12-12T08:15:00Z",
      updatedAt: "2026-12-15T10:05:00Z",
    },
    {
      id: "cnt-book2-02",
      orgSlug,
      projectId: bookId,
      projectName: bookName,
      campaignId: campaignIdFor("Book 2 V5.1 Launch"),
      campaignName: "Book 2 V5.1 Launch",
      platform: "linkedin",
      format: "Post",
      title: "Automate work, amplify life: the operator version",
      copy: "Automation only earns its place when it gives a person back an hour they care about. Share one task you will hand off this week and one decision you will keep human. Built with the WorkOptional operating rules.",
      mediaUrl: media("wo-campaign-11-automate-work-amplify-life.jpg"),
      originType: "campaign",
      originLabel: "Campaign Studio · Book 2 V5.1",
      originHref: "/workoptional/workflows/campaign-studio",
      author: "Inky",
      approvalStatus: "approved",
      releaseStatus: "published",
      scheduledDate: "2026-12-09",
      scheduledTime: "08:00",
      liveUrl: "https://linkedin.com/posts/workoptional-automate-work-amplify-life",
      metrics: publishedMetrics(12680, 731, 124, 489),
      reviewerNote: null,
      createdAt: "2026-12-06T10:00:00Z",
      updatedAt: "2026-12-09T09:12:00Z",
    },
    {
      id: "cnt-book2-03",
      orgSlug,
      projectId: bookId,
      projectName: bookName,
      campaignId: campaignIdFor("Book 2 V5.1 Launch"),
      campaignName: "Book 2 V5.1 Launch",
      platform: "instagram",
      format: "Carousel",
      title: "Humans make the final call",
      copy: "Would you trust AI to promise a client a Friday delivery?\n\nHere’s the rule we keep on our desk.\n\n• Let AI draft the reply.\n• Check capacity with the team.\n• Have a human sign the promise.\n\nRead Chapter 1 of The Ten Commandments for the AI Age at workoptional.ai/book. Net proceeds go to charity.\n\n#WorkOptional #AIForLeaders #FutureOfWork",
      mediaUrl: media("wo-campaign-04-humans-make-the-final-call.jpg"),
      originType: "workflow",
      originLabel: "Trend Factory · Carousel",
      originHref: "/workoptional/workflows/trend-factory",
      author: "Ikigai",
      approvalStatus: "waiting_go",
      releaseStatus: "unscheduled",
      scheduledDate: null,
      scheduledTime: null,
      liveUrl: null,
      metrics: null,
      reviewerNote: null,
      createdAt: "2026-12-16T13:40:00Z",
      updatedAt: "2026-12-16T13:40:00Z",
    },
    {
      id: "cnt-book2-04",
      orgSlug,
      projectId: bookId,
      projectName: bookName,
      campaignId: campaignIdFor("Book 2 V5.1 Launch"),
      campaignName: "Book 2 V5.1 Launch",
      platform: "x",
      format: "Thread",
      title: "The reading ritual behind five calm launches",
      copy: "1. Read the chapter aloud.\n2. Name the one human problem it solves.\n3. Rewrite one workflow before Friday.\n4. Keep the rule that still works next quarter.",
      mediaUrl: media("wo-campaign-05-the-reading-ritual.jpg"),
      originType: "idea",
      originLabel: "Idea Vault · Reading Ritual",
      originHref: "/workoptional/content/ideas",
      author: "Ollie",
      approvalStatus: "approved",
      releaseStatus: "scheduled",
      scheduledDate: "2026-12-21",
      scheduledTime: "08:00",
      liveUrl: null,
      metrics: null,
      reviewerNote: null,
      createdAt: "2026-12-14T09:20:00Z",
      updatedAt: "2026-12-17T11:10:00Z",
    },
    {
      id: "cnt-book2-05",
      orgSlug,
      projectId: bookId,
      projectName: bookName,
      campaignId: campaignIdFor("Book 2 V5.1 Launch"),
      campaignName: "Book 2 V5.1 Launch",
      platform: "youtube",
      format: "Short",
      title: "Meet your 2ndBrain in 42 seconds",
      copy: "A calm walkthrough of how one team captures a decision, links the source, and finds it again six weeks later. Narrated by Scout.",
      mediaUrl: media("wo-campaign-03-meet-your-2ndbrain.jpg"),
      originType: "chat",
      originLabel: "Studio Chat · Video Brief",
      originHref: "/workoptional/assistant",
      author: "Ikigai",
      approvalStatus: "approved",
      releaseStatus: "scheduled",
      scheduledDate: "2026-12-22",
      scheduledTime: "18:00",
      liveUrl: null,
      metrics: null,
      reviewerNote: null,
      createdAt: "2026-12-15T16:05:00Z",
      updatedAt: "2026-12-17T14:30:00Z",
    },
    {
      id: "cnt-book2-06",
      orgSlug,
      projectId: bookId,
      projectName: bookName,
      campaignId: campaignIdFor("Book 2 V5.1 Launch"),
      campaignName: "Book 2 V5.1 Launch",
      platform: "email",
      format: "Newsletter",
      title: "Your AI chief of staff: the Monday brief",
      copy: "This week: one workflow that saved a consulting team four hours, one Commandment from Book 2, and one question to ask before your next tool demo. Read the full brief online.",
      mediaUrl: media("wo-campaign-02-your-ai-chief-of-staff.jpg"),
      originType: "campaign",
      originLabel: "Campaign Studio · Newsletter",
      originHref: "/workoptional/workflows/campaign-studio",
      author: "Cleo",
      approvalStatus: "approved",
      releaseStatus: "published",
      scheduledDate: "2026-12-03",
      scheduledTime: "07:30",
      liveUrl: "https://workoptional.ai/newsletter/monday-brief-038",
      metrics: publishedMetrics(9420, 418, 54, 1206),
      reviewerNote: null,
      createdAt: "2026-12-01T09:00:00Z",
      updatedAt: "2026-12-03T08:00:00Z",
    },
    {
      id: "cnt-company-07",
      orgSlug,
      projectId: null,
      projectName: "Company",
      campaignId: campaignIdFor("Studio Field Notes"),
      campaignName: "Studio Field Notes",
      platform: "website",
      format: "Article",
      title: "One human decision worth protecting",
      copy: "What would you keep on your desk if an AI could clear your inbox?\n\nFor San Eng, Dr. Felix Arndt and Alvin Foo, the answer starts with accountability. Let an assistant draft a response. Read the source, challenge the assumption and make the promise yourself.\n\nTry the Chapter 1 checklist from The Ten Commandments for the AI Age at workoptional.ai/book. Net proceeds go to charity.",
      mediaUrl: media("authors-meet.jpg"),
      originType: "manual",
      originLabel: "Manual Composer · Website Desk",
      originHref: null,
      author: "Sonny",
      approvalStatus: "waiting_go",
      releaseStatus: "unscheduled",
      scheduledDate: null,
      scheduledTime: null,
      liveUrl: null,
      metrics: null,
      reviewerNote: null,
      createdAt: "2026-12-16T17:25:00Z",
      updatedAt: "2026-12-16T17:25:00Z",
    },
    {
      id: "cnt-academy-08",
      orgSlug,
      projectId: ACADEMY_PROJECT_ID,
      projectName: DEFAULT_ACADEMY_PROJECT_NAME,
      campaignId: campaignIdFor("Academy Enrollment Sprint"),
      campaignName: "Academy Enrollment Sprint",
      platform: "facebook",
      format: "Post",
      title: "Learn, transform, invest: January cohort notes",
      copy: "The January cohort meets four times, reads one chapter each week, and runs one small experiment between sessions. Bring a real workflow from your own team.",
      mediaUrl: media("wo-campaign-12-learn-transform-invest.jpg"),
      originType: "workflow",
      originLabel: "Trend Factory · Academy Sprint",
      originHref: "/workoptional/workflows/trend-factory",
      author: "Ollie",
      approvalStatus: "draft",
      releaseStatus: "unscheduled",
      scheduledDate: null,
      scheduledTime: null,
      liveUrl: null,
      metrics: null,
      reviewerNote: null,
      createdAt: "2026-12-17T09:15:00Z",
      updatedAt: "2026-12-17T09:15:00Z",
    },
    {
      id: "cnt-academy-09",
      orgSlug,
      projectId: ACADEMY_PROJECT_ID,
      projectName: DEFAULT_ACADEMY_PROJECT_NAME,
      campaignId: campaignIdFor("Academy Enrollment Sprint"),
      campaignName: "Academy Enrollment Sprint",
      platform: "linkedin",
      format: "Post",
      title: "A day with IkiCrew: study group photo essay",
      copy: "Six operators, one whiteboard, four questions. Here is what the cohort mapped before lunch and what they shipped the same week.",
      mediaUrl: media("wo-campaign-08-a-day-with-ikicrew.jpg"),
      originType: "campaign",
      originLabel: "Campaign Studio · Academy Sprint",
      originHref: "/workoptional/workflows/campaign-studio",
      author: "Inky",
      approvalStatus: "approved",
      releaseStatus: "scheduled",
      scheduledDate: "2026-12-23",
      scheduledTime: "09:15",
      liveUrl: null,
      metrics: null,
      reviewerNote: null,
      createdAt: "2026-12-16T11:10:00Z",
      updatedAt: "2026-12-17T10:30:00Z",
    },
    {
      id: "cnt-book2-10",
      orgSlug,
      projectId: bookId,
      projectName: bookName,
      campaignId: campaignIdFor("Book 2 V5.1 Launch"),
      campaignName: "Book 2 V5.1 Launch",
      platform: "instagram",
      format: "Reel",
      title: "Moonlit launch studio diary",
      copy: "Behind the cover shoot: one lamp, one desk, three authors, and a quiet rule taped to the monitor. Full story in the launch issue.",
      mediaUrl: media("book2-moonlit-launch.jpg"),
      originType: "manual",
      originLabel: "Manual Composer · Studio Diary",
      originHref: null,
      author: "Sonny",
      approvalStatus: "draft",
      releaseStatus: "unscheduled",
      scheduledDate: null,
      scheduledTime: null,
      liveUrl: null,
      metrics: null,
      reviewerNote: null,
      createdAt: "2026-12-17T15:45:00Z",
      updatedAt: "2026-12-17T15:45:00Z",
    },
    {
      id: "cnt-book2-11",
      orgSlug,
      projectId: bookId,
      projectName: bookName,
      campaignId: campaignIdFor("Book 2 V5.1 Launch"),
      campaignName: "Book 2 V5.1 Launch",
      platform: "x",
      format: "Post",
      title: "Keynote clip: calm software wins attention",
      copy: "A short clip from the AEF keynote: three slides, one story, and the design question every operator should ask before adding another panel.",
      mediaUrl: media("san-keynote-aef.jpg"),
      originType: "chat",
      originLabel: "Studio Chat · Keynote Clips",
      originHref: "/workoptional/assistant",
      author: "Ikigai",
      approvalStatus: "waiting_go",
      releaseStatus: "unscheduled",
      scheduledDate: null,
      scheduledTime: null,
      liveUrl: null,
      metrics: null,
      reviewerNote: null,
      createdAt: "2026-12-16T19:20:00Z",
      updatedAt: "2026-12-16T19:20:00Z",
    },
    {
      id: "cnt-book2-12",
      orgSlug,
      projectId: bookId,
      projectName: bookName,
      campaignId: campaignIdFor("Book 2 V5.1 Launch"),
      campaignName: "Book 2 V5.1 Launch",
      platform: "youtube",
      format: "Short",
      title: "Bloomberg conversation: rules that outlast models",
      copy: "San explains why durable operating rules matter more than the model of the month, and how Book 2 turns that idea into ten practical commandments.",
      mediaUrl: media("san-bloomberg.jpg"),
      originType: "idea",
      originLabel: "Idea Vault · Interview Cut",
      originHref: "/workoptional/content/ideas",
      author: "Ikigai",
      approvalStatus: "approved",
      releaseStatus: "published",
      scheduledDate: "2026-11-21",
      scheduledTime: "16:00",
      liveUrl: "https://youtube.com/watch?v=workoptional-bloomberg-rules",
      metrics: publishedMetrics(15850, 612, 41, 398),
      reviewerNote: null,
      createdAt: "2026-11-18T12:00:00Z",
      updatedAt: "2026-11-21T17:00:00Z",
    },
  ]

  if (orgSlug === "workoptional-ai") {
    const details = createDefaultCampaignDetailState().byCampaignId
    for (const campaign of createDefaultProjectCampaignsState(bookId).campaigns) {
      const stories=socialStories[campaign.id] ?? []
      const ready=readyStories[campaign.id]
      for (const [i,story] of (ready?[...stories,ready]:stories).entries()) {
        const [platform,file,title] = story
        const instant = "2026-12-21T08:0"+(5-i)+":00Z"
        items.push({
          id: story===ready ? "ready-"+campaign.id : "social-"+campaign.id+"-"+i, orgSlug, projectId:bookId, projectName:bookName,
          campaignId:campaign.id, campaignName:campaign.name,
          platform, format:"Post", title, copy:socialCopy(story), mediaUrl:media(file),
          author:"Inky", originType:"campaign", originLabel:campaign.name,
          originHref:"/"+orgSlug+"?section=campaigns#campaigns/"+campaign.id,
          approvalStatus:story===ready?"approved":"waiting_go",releaseStatus:"unscheduled",scheduledDate:null,scheduledTime:null,
          metrics:null,liveUrl:null,createdAt:instant,updatedAt:instant,
        })
      }
      for (const output of details[campaign.id]?.deliverables ?? []) {
        items.push(campaignPost(orgSlug, campaign, output, bookName))
      }
    }
    items.push(
      {
        id: "archive-book1-01",
        orgSlug,
        projectId: bookId,
        projectName: bookName,
        campaignId: "camp-investing-archive",
        campaignName: "Book 1 · Ten Commandments of Investing (Archive)",
        platform: "facebook",
        format: "Post",
        title: "Book 1 Reader Guide: Three timeless habits before every decision",
        copy: "Thank you to every reader circle who joined San Eng’s Book 1 study series.\n\n• Write down your assumptions before looking at headlines.\n• Separate signal from short-term noise.\n• Review outcomes calmly once a quarter.\n\nExplore the archive at workoptional.ai/book.",
        mediaUrl: media("book2-three-books.jpg"),
        originType: "campaign",
        originLabel: "Book 1 · Ten Commandments of Investing (Archive)",
        originHref: "/workoptional-ai?section=campaigns#campaigns/camp-investing-archive",
        author: "Inky",
        approvalStatus: "approved",
        releaseStatus: "published",
        scheduledDate: "2026-11-12",
        scheduledTime: "09:00",
        liveUrl: "https://facebook.com/workoptional/posts/book1-reader-guide",
        metrics: publishedMetrics(14200, 684, 73, 412),
        reviewerNote: null,
        createdAt: "2026-11-10T08:00:00Z",
        updatedAt: "2026-11-12T09:15:00Z",
      },
      {
        id: "archive-book1-02",
        orgSlug,
        projectId: bookId,
        projectName: bookName,
        campaignId: "camp-investing-archive",
        campaignName: "Book 1 · Ten Commandments of Investing (Archive)",
        platform: "email",
        format: "Newsletter",
        title: "Author Notes: Why Book 1’s discipline led directly to Book 2",
        copy: "Dear reader,\n\nWhen we closed the Book 1 reading circle in November, one question came up in every city: how do those same calm decision habits apply when AI enters every workday?\n\nThat question became The Ten Commandments for the AI Age.\n\nRead the full archive at workoptional.ai/book.",
        mediaUrl: media("authors-meet.jpg"),
        originType: "campaign",
        originLabel: "Book 1 · Ten Commandments of Investing (Archive)",
        originHref: "/workoptional-ai?section=campaigns#campaigns/camp-investing-archive",
        author: "Ollie",
        approvalStatus: "approved",
        releaseStatus: "published",
        scheduledDate: "2026-11-19",
        scheduledTime: "08:30",
        liveUrl: "https://workoptional.ai/newsletter/book1-to-book2-notes",
        metrics: publishedMetrics(9840, 412, 54, 628),
        reviewerNote: null,
        createdAt: "2026-11-17T08:00:00Z",
        updatedAt: "2026-11-19T08:45:00Z",
      },
      {
        id: "archive-book1-03",
        orgSlug,
        projectId: bookId,
        projectName: bookName,
        campaignId: "camp-investing-archive",
        campaignName: "Book 1 · Ten Commandments of Investing (Archive)",
        platform: "website",
        format: "Article",
        title: "Book 1 Study Group Highlights & Reader Takeaways",
        copy: "A summary of the top reader discussions from our Autumn 2026 Book 1 study circles across Singapore, Kuala Lumpur, and Hong Kong — including downloadable worksheets for leadership teams.",
        mediaUrl: media("wo-campaign-12-learn-transform-invest.jpg"),
        originType: "campaign",
        originLabel: "Book 1 · Ten Commandments of Investing (Archive)",
        originHref: "/workoptional-ai?section=campaigns#campaigns/camp-investing-archive",
        author: "Inky",
        approvalStatus: "approved",
        releaseStatus: "published",
        scheduledDate: "2026-11-26",
        scheduledTime: "10:00",
        liveUrl: "https://workoptional.ai/book1-study-group-highlights",
        metrics: publishedMetrics(11350, 329, 38, 790),
        reviewerNote: null,
        createdAt: "2026-11-24T08:00:00Z",
        updatedAt: "2026-11-26T10:15:00Z",
      },
    )
    if (includeTrend) trends.forEach(([platform, format, title, copy, file], i) => items.push({
      id: "trend-book2-" + i, orgSlug, projectId: bookId, projectName: bookName,
      platform, format, title, copy, campaignId: TREND_ID, campaignName: ENGINE, mediaUrl: media(file),
      originType: "workflow", originLabel: "Daily 20-Trend Research & Content Engine",
      originHref: "/workoptional-ai?section=campaigns#campaigns/" + TREND_ID, author: "Inky",
      approvalStatus: "waiting_go", releaseStatus: "unscheduled", scheduledDate: null, scheduledTime: null,
      metrics: null, liveUrl: null, createdAt: "2026-12-21T07:00:00Z", updatedAt: "2026-12-21T07:05:00Z",
    }))
    const slots = new Map<string,number>()
    const earlier = ["deliv-out-101","deliv-out-102","deliv-out-103"]
    let slot = 0
    for (const item of items) {
      if (item.releaseStatus === "published" || item.releaseStatus === "scheduled") {
        item.scheduledDate = "2026-12-" + (21 + slot % 7)
        item.scheduledTime = ["09:00","14:30","17:00"][Math.floor(slot++ / 7) % 3]
      }
      if (item.originType === "chat" || item.id === "cnt-book2-02" || item.projectId === ACADEMY_PROJECT_ID) {
        item.campaignName = item.campaignId = null
        item.groupTitle = item.projectId === ACADEMY_PROJECT_ID ? "Q1 2027 Organic Growth & Speaking Plan" : "Book 2 Launch · 100 Signups"
      } else if (["cnt-book2-11", "cnt-book2-12"].includes(item.id)) {
        item.campaignId = "camp-asia-keynote-bulk"
        item.campaignName = "San Eng Asia Keynote & Bulk-Order Drive"
      } else if (item.id === "cnt-company-07" || item.id === "cnt-book2-01") {
        item.campaignId = "camp-website-fanpage-sprint"
        item.campaignName = "WorkOptional Website & Fanpage Conversion Sprint"
      } else if (item.campaignName === "Book 2 V5.1 Launch") {
        item.campaignId = "camp-preorder-launch"
        item.campaignName = "Book 2 Pre-Order Launch · Jan–Feb 2027"
      }
      if(item.id==="deliv-out-109")item.copy=socialCopy(["linkedin","","","Three shortcuts I won’t take with AI.",
        "The fastest answer in the room still needs someone willing to ask a second question.",
        ["Open the original source.","Check the date on the evidence.","Name the person who owns the decision."]])
      if(item.id==="deliv-out-205")item.copy=socialCopy(["facebook","","","How do you keep a keynote alive after everyone flies home?",
        "Ask your Asia leadership cohort to take a copy of Book 2 back to their teams.",
        ["Choose a chapter together.","Try one change for a week.","Report the hours you reclaimed."]])
      if(item.id==="deliv-out-304")item.copy=socialCopy(["facebook","","","You asked us how to read Chapter 1 with a team.",
        "Our favorite format starts with a real customer question. Pick one from your inbox.",
        ["Draft an answer together.","Compare it with the AI version.","Keep the sentence that earns trust."]])
      if (item.campaignId && item.scheduledDate) {
        const n = slots.get(item.campaignId) ?? 0
        if (earlier.includes(item.id)) item.scheduledDate="2026-11-"+(23+earlier.indexOf(item.id))
        else {
          item.scheduledDate = "2026-12-" + [21,22,23,24,26,27][n % 6]
          slots.set(item.campaignId,n+1)
        }
      }
    }
  }
  return items.map(item => ({
    ...item, ...groupFor(item), contentType: typeOfPost(item),
    mediaUrl: item.mediaUrl || media("book2-reading-desk.jpg"),
    versions: [
      { platform: item.platform, copy: item.title + ". " + item.copy.split(/[.!?]\s/)[0] + ".", label: "Initial draft by Inky" },
      { platform: item.platform, copy: item.copy, label: "Polished by Ikigai" },
    ],
  }))
}

export function createSeedIdeas(orgSlug: string, defaultProjectId?: string): IdeaNote[] {
  const bookId = defaultProjectId ?? BOOK2_PROJECT_ID
  return [
    {
      id: "idea-01",
      orgSlug,
      projectId: bookId,
      group: "unassigned",
      tag: "Video",
      title: "Behind-the-scenes studio tour",
      note: "Walk through how one trend becomes a post, a GO gate, and a published link in the same afternoon.",
      mediaUrl: media("authors-meet.jpg"),
      source: "Studio Chat",
      updatedAt: "2026-12-17T10:20:00Z",
    },
    {
      id: "idea-02",
      orgSlug,
      projectId: bookId,
      group: "todo",
      tag: "LinkedIn",
      title: "Three questions readers ask before pre-order",
      note: "Turn the most common reader questions into a three-post checklist with one Commandment each.",
      mediaUrl: media("wo-campaign-07-from-the-authors.jpg"),
      source: "Reader Inbox",
      updatedAt: "2026-12-16T14:05:00Z",
    },
    {
      id: "idea-03",
      orgSlug,
      projectId: bookId,
      group: "in_progress",
      tag: "Carousel",
      title: "Commandment four visual breakdown",
      note: "Pair one busy launch page with one calm launch page, then name the single call to action that stayed.",
      mediaUrl: media("wo-campaign-06-commandment-four.jpg"),
      source: "Trend Radar",
      updatedAt: "2026-12-17T16:15:00Z",
    },
    {
      id: "idea-04",
      orgSlug,
      projectId: ACADEMY_PROJECT_ID,
      group: "done",
      tag: "Email",
      title: "Academy cohort welcome checklist",
      note: "Send the four-week reading plan, the one small experiment, and the calendar link in one short note.",
      mediaUrl: media("wo-campaign-12-learn-transform-invest.jpg"),
      source: "Academy Ops",
      updatedAt: "2026-12-12T09:45:00Z",
    },
    {
      id: "idea-05",
      orgSlug,
      projectId: bookId,
      group: "unassigned",
      tag: "Newsletter",
      title: "Founder note: why calm software wins",
      note: "Open with the calm desk photo and one paragraph on what the team removed from the dashboard last week.",
      mediaUrl: media("book2-reading-desk.jpg"),
      source: "Manual Note",
      updatedAt: "2026-12-15T11:30:00Z",
    },
  ]
}

export function createSeedTasks(orgSlug: string, defaultProjectId?: string): OperationalTask[] {
  const bookId = defaultProjectId ?? BOOK2_PROJECT_ID
  return [
    {
      id: "task-01",
      orgSlug,
      projectId: bookId,
      title: "Approve Book 2 launch video script",
      subtitle: "GO gate · Reel 9:16 captions and final voiceover cue sheet",
      assignee: "Linh Pham",
      priority: "high",
      status: "waiting_go",
      dueLabel: "Today · 16:00",
    },
    {
      id: "task-02",
      orgSlug,
      projectId: bookId,
      title: "Rewrite Commandment four carousel copy",
      subtitle: "Tighten slide 3 and replace the generic call to action",
      assignee: "An Nguyen",
      priority: "normal",
      status: "in_progress",
      dueLabel: "Tomorrow",
    },
    {
      id: "task-03",
      orgSlug,
      projectId: ACADEMY_PROJECT_ID,
      title: "Academy January cohort welcome email",
      subtitle: "Final read-through before the Monday send",
      assignee: "Sonny",
      priority: "normal",
      status: "approved",
      dueLabel: "Dec 21",
    },
    {
      id: "task-04",
      orgSlug,
      projectId: bookId,
      title: "Archive Book 2 Week 1 trend sources",
      subtitle: "Move verified links into the launch research folder",
      assignee: "Ikigai",
      priority: "normal",
      status: "done",
      dueLabel: "Done Dec 15",
    },
  ]
}

export const DEFAULT_CONTENT_TEMPLATES: ContentTemplate[] = [
  {
    id: "tpl-linkedin-founder",
    platform: "linkedin",
    name: "LinkedIn Founder Note",
    summary: "Short opener, concrete scene, one Commandment, one clear next step.",
    starterCopy:
      "Most teams add another tool before they write down the human problem.\n\nHere is the one change that made our week calmer:\n\nWrite your problem sentence before your next tool demo.",
    skillLabel: "Anti-Slop Copywriting",
  },
  {
    id: "tpl-instagram-carousel",
    platform: "instagram",
    name: "Instagram Carousel",
    summary: "Five calm slides with one idea per slide and a clear save prompt.",
    starterCopy:
      "Slide 1: One real workflow from your week.\nSlide 2: The human problem before the tool list.\nSlide 3: One rule that still works next quarter.\nSlide 4: A five-minute rewrite.\nSlide 5: Save this for your next team session.",
    skillLabel: "Editorial Zero-Void Layout",
  },
  {
    id: "tpl-x-thread",
    platform: "x",
    name: "X / Threads Three-Line Hook",
    summary: "Claim, proof, then turn. Each line stands on its own.",
    starterCopy:
      "Your AI stack is not the problem.\nThe order in which you add tools is.\nWrite the human problem first, then compare models.",
    skillLabel: "Platform-Native Hook Engineering",
  },
  {
    id: "tpl-email-brief",
    platform: "email",
    name: "Email Brief",
    summary: "One reader story, one Book 2 rule, one question to reply with.",
    starterCopy:
      "Hi there,\n\nThis week we watched one consulting team remove two tools and finish intake faster. The rule behind the change is simple: name the human step before you compare software.\n\nReply with the one workflow you will simplify this week.",
    skillLabel: "Brand Compliance QA",
  },
]

export const DEFAULT_TREND_FEEDS: TrendFeedSource[] = [
  {
    id: "feed-linkedin-ai-work",
    name: "LinkedIn AI & Work Signals",
    category: "Professional Networks",
    active: true,
    signalsToday: 14,
  },
  {
    id: "feed-x-calm-tech",
    name: "X / Threads Calm Tech",
    category: "Social Feeds",
    active: true,
    signalsToday: 9,
  },
  {
    id: "feed-reddit-ai-workflow",
    name: "Reddit Workflow Operators",
    category: "Community Threads",
    active: true,
    signalsToday: 6,
  },
  {
    id: "feed-youtube-creator-ops",
    name: "YouTube Creator Operations",
    category: "Video Research",
    active: true,
    signalsToday: 4,
  },
  {
    id: "feed-substack-future-work",
    name: "Substack Future of Work",
    category: "Newsletters",
    active: false,
    signalsToday: 3,
  },
  {
    id: "feed-producthunt-agents",
    name: "Product Hunt AI Agents",
    category: "Product Launches",
    active: true,
    signalsToday: 7,
  },
]

export function platformDefaultFormat(platform: ContentPlatform): string {
  switch (platform) {
    case "facebook":
      return "Post"
    case "instagram":
      return "Carousel"
    case "linkedin":
      return "Post"
    case "x":
      return "Thread"
    case "youtube":
      return "Short"
    case "email":
      return "Newsletter"
    case "website":
      return "Article"
  }
}

export function platformLiveUrl(platform: ContentPlatform, slug: string): string {
  switch (platform) {
    case "facebook":
      return `https://facebook.com/workoptional/posts/${slug}`
    case "instagram":
      return `https://instagram.com/p/${slug}`
    case "linkedin":
      return `https://linkedin.com/posts/workoptional-${slug}`
    case "x":
      return `https://x.com/workoptional/status/${slug}`
    case "youtube":
      return `https://youtube.com/shorts/${slug}`
    case "email":
      return `https://workoptional.ai/newsletter/${slug}`
    case "website":
      return `https://workoptional.ai/${slug}`
  }
}

export { campaignIdFor, publishedMetrics, slugify }

const outputArt: Record<string,string> = {
  "deliv-out-101":"book2-cover.jpg",
  "deliv-out-102":"wo-campaign-04-humans-make-the-final-call.jpg",
  "deliv-out-103":"wo-campaign-06-commandment-four.jpg",
  "deliv-out-104":"authors-meet.jpg",
  "deliv-out-105":"book2-reading-desk.jpg",
  "deliv-out-110":"wo-campaign-02-your-ai-chief-of-staff.jpg",
  "deliv-out-106":"san-bloomberg.jpg",
  "deliv-out-107":"san-keynote-aef.jpg",
  "deliv-out-108":"authors-meet.jpg",
  "deliv-out-109":"wo-campaign-11-automate-work-amplify-life.jpg",
  "deliv-out-202":"san-bloomberg.jpg",
  "deliv-out-204":"authors-meet.jpg",
  "deliv-out-205":"book2-cover.jpg",
  "deliv-out-301":"book2-moonlit-launch.jpg",
  "deliv-out-302":"authors-meet.jpg",
  "deliv-out-303":"book2-cover.jpg",
  "deliv-out-304":"wo-campaign-05-the-reading-ritual.jpg",
  "deliv-trd-01":"art-roots-signals.jpg",
  "deliv-trd-02":"art-source-check.jpg",
  "deliv-trd-03":"wo-campaign-08-a-day-with-ikicrew.jpg",
  "deliv-trd-04":"book2-reading-desk.jpg",
  "deliv-trd-05":"book2-cover.jpg",
}

export function campaignPost(orgSlug: string, campaign: ProjectCampaign, output: CampaignDeliverable, projectName = DEFAULT_BOOK2_PROJECT_NAME): ContentItem {
  const a = output.artifact
  const copy = a.kind === "script" ? a.markdown : a.kind === "image" ? a.caption || a.alt : a.kind === "video" ? a.scriptMarkdown || a.caption : a.body
  const publication = output.publications[0]
  const date = publication?.scheduledFor || publication?.publishedAt
  const status = output.status
  const file = campaign.id.includes("keynote") ? "san-keynote-aef.jpg" : campaign.id.includes("website") ? "book2-early-reader.jpg" : "book2-moonlit-launch.jpg"
  return {
    workflowId: output.workflowId, workflowName: output.workflowName,
    id: output.id, orgSlug, projectId: campaign.projectId, projectName,
    campaignId: campaign.id, campaignName: campaign.name,
    title: output.title, copy, author: output.agentId[0].toUpperCase() + output.agentId.slice(1),
    platform: publication?.channel === "telegram" ? "website" : publication?.channel || "website",
    format: output.kind, mediaUrl: media(outputArt[output.id] ?? file), originType: "campaign", originLabel: campaign.name,
    originHref: "/workoptional-ai?section=campaigns#campaigns/" + campaign.id,
    approvalStatus: status === "scheduled" || status === "published" ? "approved" : status,
    releaseStatus: status === "scheduled" || status === "published" ? status : "unscheduled",
    scheduledDate: date?.slice(0,10) ?? null, scheduledTime: date?.slice(11,16) ?? null,
    liveUrl: publication?.publishedUrl ?? null, metrics: null, createdAt: output.createdAt, updatedAt: output.updatedAt,
  }
}
