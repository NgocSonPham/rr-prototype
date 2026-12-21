// Keep each quick action beside the draft Ikigai returns in the offline demo.
type Guide = { greeting: string; actions: Record<string, string> }
export const guides: Record<string, Guide> = {
  Campaigns: {
    greeting: "I can see your Campaigns. Would you like me to create a new campaign or review an active one?",
    actions: {
      "Create a new campaign": "Draft campaign · One myth a day. Open with San’s story on LinkedIn, share a practical rule on Facebook and send readers to workoptional.ai/book. Aim for 100 confirmed opt-ins in 14 days.",
      "Review Book 2 launch campaign": "The sprint targets 100 confirmed opt-ins by Day 14. Check for 15 on Day 3 and 50 on Day 7. I’d prioritize the founder post and verify the charity wording before approval.",
      "Check Day-3 checkpoint status": "Day 3 target · 15 confirmed signups. I don’t have a verified count here. If the list shows 10 or fewer, test a myth-led opener and move the signup link above the fold.",
    },
  },
  "Content Library": {
    greeting: "I can see your Content Library. Want me to draft a new post, polish an existing draft or repurpose it across channels?",
    actions: {
      "Draft a LinkedIn post": "What would you do with an extra hour each day? Start with one repeatable task. Let AI draft it, check every claim and keep the decision yours. Join the Book 2 launch list at workoptional.ai/book.",
      "Repurpose for Facebook": "One myth to drop this week? AI knows best. One rule to keep? Check the source before you share. Discover all ten on 23 February at workoptional.ai/book.",
    },
  },
  "Approvals & Tasks": {
    greeting: "I can see your approvals. Want a summary of pending items or a final edit before sign-off?",
    actions: {
      "Summarize pending approvals": "Review the time-sensitive Book 2 posts first. Check the 23 Feb 2027 date, all three author credits and the signup link. Leave each post in draft until San approves.",
      "Refine the launch CTA": "Suggested closing line · Join the launch list for The Ten Commandments for the AI Age at workoptional.ai/book. Net proceeds go to charity.",
    },
  },
  Schedule: {
    greeting: "I’m viewing your publishing Schedule. Want to plan approved posts or check this week for gaps?",
    actions: {
      "Plan approved posts": "Lead with San’s LinkedIn story, follow with a Facebook myth card two days later and reserve Friday for reader questions. Keep the slots tentative until approval.",
      "Check for gaps": "Look for a quiet day between the founder story and launch reminder. Use it for a short reader Q&A with Coco and a single opt-in link.",
    },
  },
  "Notes & Ideas": {
    greeting: "I can see your Notes & Ideas. Want to turn a note into a brief or brainstorm hooks for Book 2?",
    actions: {
      "Draft a campaign brief": "Audience · mid-career professionals. Promise · reclaim one hour a week. Format · a three-post myth and rule series. Goal · 100 opt-ins in 14 days.",
      "Brainstorm Book 2 hooks": "Try these openers. What should you never delegate to AI? Which task would you happily give up tomorrow? When did a confident answer last fool you?",
    },
  },
  Workflows: {
    greeting: "I can see your Workflows. Want to preview a content run or draft an automation?",
    actions: {
      "Preview a trend pack": "Scout checks AI productivity trends, Inky drafts Book 2 posts, and the visual studio pairs them with the cover and author photos. Review the 20-post pack before scheduling.",
      "Draft an automation": "Each morning, collect three reader questions. Ask Inky for a verified myth and rule pair, then send the draft to San for review.",
    },
  },
  "Agent Team": {
    greeting: "I can see your specialist crew. Want me to recommend a specialist or brief the team?",
    actions: {
      "Recommend a specialist": "Ask Scout to verify claims, Inky to draft the launch copy and Ollie to check voice. Bea can prepare approved posts for the calendar.",
      "Brief the crew": "Team, prepare one LinkedIn post and one Facebook adaptation for Book 2. Use the approved cover, name all three authors and route drafts to San.",
    },
  },
  "Brand Kit": {
    greeting: "I can see your Brand Kit. Want me to check the tone or suggest a visual direction?",
    actions: {
      "Check the brand voice": "Use short, practical examples. Replace promises of guaranteed gains with a verifiable habit such as checking the original source. Keep the copy educational.",
      "Suggest a visual": "Pair the Book 2 cover with a white background, Inter headings and one #E11D48 accent. Keep the wave logo clear of the title.",
    },
  },
  Brain: {
    greeting: "I can see your Brain. Want to test the crew’s knowledge or review launch facts?",
    actions: {
      "Test crew knowledge": "Ask Coco who wrote Book 2. The expected answer is San Eng, Dr. Felix Arndt and Alvin Foo. Verify that Coco cites public material only.",
      "Review launch facts": "The Ten Commandments for the AI Age releases 23 Feb 2027. Net proceeds go to charity. The approved signup destination is workoptional.ai/book.",
    },
  },
}
for (const section of ["Leads", "Customer Inbox"]) {
  guides[section] = {
    greeting: `I’m viewing your ${section}. Want me to identify high-intent readers or draft a follow-up?`,
    actions: {
      "Identify high-intent readers": "Prioritize readers asking about the release date, team orders or author talks. Separate confirmed opt-ins from questions before following up.",
      "Draft a follow-up": "Thanks for asking about Book 2. It launches on 23 February 2027. You can opt in for updates at workoptional.ai/book. Is there a topic you’d like the authors to cover?",
    },
  }
}
const other: Record<string, [string, string, string, string]> = {
  Overview: ["Review launch goals", "Aim for 100 confirmed signups in 14 days. Check 15 on Day 3 and 50 on Day 7.", "Plan today’s priorities", "Verify the opt-in page, approve San’s founder post and review Coco’s answers."],
  "Media Assets": ["Choose launch imagery", "Use the cover for the announcement and authors-meet.jpg for the founder story.", "Draft alt text", "Book cover for The Ten Commandments for the AI Age by San Eng, Dr. Felix Arndt and Alvin Foo."],
  "Channels & Connectors": ["Check channel readiness", "Check LinkedIn page access, Facebook permissions and Coco’s website binding.", "Plan channel roles", "Use LinkedIn for San’s story, Facebook for reader questions and Coco for signup guidance."],
  "Activity Log": ["Review a run", "Start with the first incomplete step. Check Scout’s sources, then verify the draft reached review.", "Plan a retry", "Retry only the failed step. Reuse the approved copy and check the calendar for duplicates."],
  "Website Assistants": ["Test Coco", "Ask Coco when Book 2 launches. Expect 23 Feb 2027 and a link to workoptional.ai/book.", "Draft a welcome", "Welcome to WorkOptional.ai. Would you like to explore the ten rules or join the launch list?"],
  Settings: ["Review access", "Keep San as approver and give the crew draft access only.", "Check notifications", "Route approval requests to San and send a daily digest of confirmed signups."],
  Projects: ["Review project scope", "Keep Book 2 posts, approvals and campaign metrics in the launch project.", "Draft a goal", "Reach 100 confirmed signups for Book 2 within 14 days."],
  People: ["Suggest roles", "Ask San to own approval and assign a reviewer for manuscript facts.", "Draft an invitation", "Please join our Book 2 launch workspace to review author credits and sources."],
  Insights: ["Choose key metrics", "Track confirmed signups, landing page conversion and qualified questions.", "Compare channels", "Compare opt-ins per 100 visits from LinkedIn and Facebook over the same seven days."],
  "Usage & Billing": ["Review usage", "Compare the cost of the last trend pack with the number of approved drafts.", "Reduce usage", "Reuse the approved cover and cache verified sources before the next Book 2 run."],
  "Project chats": ["Prepare a handoff", "Share the launch brief, approved author credits and the opt-in goal with Inky.", "Draft a question", "Which myth should we lead with for mid-career readers, and what evidence supports it?"],
  "Browser QA": ["Check the launch page", "Check the cover, date and signup link on mobile and desktop.", "Test the signup flow", "Verify consent, the confirmation email and the thank-you page using a test address."],
}
for (const [section, [a, first, b, second]] of Object.entries(other)) {
  guides[section] = {
    greeting: `I’m viewing ${section}. Would you like me to ${a.toLowerCase()} or ${b.toLowerCase()}?`,
    actions: { [a]: first, [b]: second },
  }
}
