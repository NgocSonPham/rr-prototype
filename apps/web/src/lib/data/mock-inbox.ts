// Mock-mode fixtures for the Inbox redesign (#160): one of every group, with
// realistic bodies. Live mode never reads this file.

import type { InboxItem } from "../campaign"

export const MOCK_CAMPAIGN_NAMES: Record<string, string> = {
  "mock-book-launch": "Book launch",
  "mock-newsletter": "Newsletter growth",
}

const GROUPS = [
  ["Founders & Operators Hub", "https://www.facebook.com/groups/foundersoperatorshub"],
  ["Indie Authors Collective", "https://www.facebook.com/groups/indieauthorscollective"],
  ["Startup Reading Club", "https://www.facebook.com/groups/startupreadingclub"],
  ["Solo Founders Lounge", "https://www.facebook.com/groups/solofounderslounge"],
  ["Small Business Growth Tactics", "https://www.facebook.com/groups/smallbizgrowthtactics"],
  ["Product Managers Anonymous", "https://www.facebook.com/groups/pmanonymous"],
  ["Creator Economy Weekly", "https://www.facebook.com/groups/creatoreconomyweekly"],
  ["B2B Marketing Practitioners", "https://www.facebook.com/groups/b2bmarketingpractitioners"],
  ["No-Code Builders", "https://www.facebook.com/groups/nocodebuilders"],
  ["Founders Who Write", "https://www.facebook.com/groups/founderswhowrite"],
] as const

/** The body `inbox.share_kit` writes for these groups. */
export const MOCK_SHARE_KIT_BODY = GROUPS.map(
  ([name, url], i) =>
    `## ${i + 1}. ${name}\n${url}\n\nI just finished a book on launching without an ad budget. The first chapter is free, and I would love your feedback: workoptional.ai/book`,
).join("\n\n---\n\n")

const AGO = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()

/** One of each group, open, plus a couple of done items for the Done toggle. */
export function mockInboxFixtures(): InboxItem[] {
  return [
    {
      id: "fx-share-kit",
      kind: "approval",
      agent: "scout",
      title: "Share kit: 10 groups",
      detail: MOCK_SHARE_KIT_BODY,
      due: "Share when the book post is live",
      urgency: "today",
      campaignId: "mock-book-launch",
      createdAt: AGO(22),
    },
    {
      id: "fx-post-approval",
      kind: "approval",
      agent: "bea",
      task: "T5",
      title: "Approve facebook.post",
      detail: "Week 1 post for Facebook, already brand-checked by Ollie.",
      due: "Goes out Mon 20:30",
      urgency: "now",
      campaignId: "mock-book-launch",
      createdAt: AGO(95),
      post: {
        text: "Most launches fail in week one, not because the book is weak but because nobody knew it existed.\n\nHere is the 3-step list I use to make sure the right readers hear about it first. Chapter one is free.",
        imageUrl: "/mock/post-launch.svg",
        brandScore: 92,
      },
    },
    {
      id: "fx-question",
      kind: "question",
      agent: "inky",
      task: "T3",
      title: "Can I quote the bestseller line in ads?",
      detail: "The line \"a bestseller in its category\" is in the manuscript notes, but I cannot find the ranking proof. Quoting it in a paid ad could break the ad rules.",
      options: ["Quote it with the ranking date", "Leave it out of ads"],
      due: "T3 is paused until you answer",
      urgency: "today",
      campaignId: "mock-book-launch",
      createdAt: AGO(180),
    },
    {
      id: "fx-reply",
      kind: "reply",
      agent: "coco",
      task: "T8",
      title: "1 reply needs you",
      detail: "\"Which stock should I buy now?\" is outside the templates. Coco drafted a reply.",
      reply: {
        channel: "Facebook",
        author: "Maria Lopez",
        comment: "Which stock should I buy now?",
        draft: "I cannot give investment advice, but chapter 4 covers how I think about picking what to test first. Happy to point you there.",
        reason: "it is outside the approved templates",
      },
      due: "Comment is 40 minutes old",
      urgency: "today",
      campaignId: "mock-newsletter",
      createdAt: AGO(40),
    },
    {
      id: "fx-brand-diff",
      kind: "plan",
      agent: "ollie",
      title: "Brand profile: update the voice and the banned phrases",
      detail: "",
      due: "Applies to every new draft",
      urgency: "today",
      campaignId: null,
      createdAt: AGO(300),
      diff: {
        kind: "brand_change",
        reason: "The last three approved posts all dropped the formal tone, so the profile should match what you actually approve.",
        changes: [
          { label: "Voice", before: "Professional and measured", after: "Warm, direct, a little dry" },
          { label: "Banned phrases", before: "game-changer, unlock", after: "game-changer, unlock, revolutionary, 10x" },
          { label: "Call to action", before: "Learn more", after: "Read chapter one free" },
        ],
      },
    },
    {
      id: "fx-knowledge-diff",
      kind: "plan",
      agent: "ollie",
      title: "Knowledge base: 3 changes from the new manuscript",
      detail: "",
      due: "Agents use this in their next turn",
      urgency: "today",
      campaignId: "mock-book-launch",
      createdAt: AGO(520),
      diff: {
        kind: "knowledge_change",
        reason: "The manuscript was updated on Dec 8, so these facts changed.",
        changes: [
          { op: "update", label: "Book length", before: "212 pages", after: "236 pages" },
          { op: "add", label: "Chapter 12: Pricing without discounts", after: "New chapter on holding price through a launch." },
          { op: "remove", label: "Early reader quote from J. Park", before: "\"The best book on launching I have read.\"" },
        ],
      },
    },
    {
      id: "fx-failed",
      kind: "failed",
      agent: "zip",
      task: "T9",
      title: "Publishing to Instagram stopped",
      detail: "The Instagram token expired, so the post could not go out. Reconnect the account, then try again.\n\n- Post: Week 1, Instagram\n- Error: `OAuthException 190`",
      due: "T9 is paused",
      urgency: "now",
      campaignId: "mock-book-launch",
      createdAt: AGO(12),
    },
    {
      id: "fx-done-1",
      kind: "approval",
      agent: "bea",
      task: "T4",
      title: "Approve instagram.post",
      detail: "Week 1 post for Instagram.",
      due: "",
      urgency: "today",
      status: "done",
      campaignId: "mock-book-launch",
      createdAt: AGO(60 * 30),
    },
    {
      id: "fx-done-2",
      kind: "question",
      agent: "scout",
      title: "Which two groups should go first?",
      detail: "I found 12 groups. Posting in all at once looks spammy.",
      due: "",
      urgency: "today",
      status: "done",
      campaignId: "mock-newsletter",
      createdAt: AGO(60 * 52),
    },
  ]
}

/** Built once at load, so the relative times stay put while the view re-renders. */
export const MOCK_INBOX_FIXTURES: InboxItem[] = mockInboxFixtures()
export const MOCK_CREATED_AT = new Date(Date.now() - 30 * 60_000).toISOString()
