import type { ContentItem, ContentPlatform, PostVersion } from "./types"

export const TYPES = ["Social Post", "Carousel", "Video Script", "Email", "Article"] as const
export const TREND_ID = "camp-daily-ai-trend-posts"
export const ENGINE = "Book 2 Daily AI Trend & 5-Post Content Engine"
export const TREND_THREAD = "11111111-1111-4111-8111-111111111103"

export function typeOfPost(item: ContentItem) {
  if (item.platform === "email") return "Email"
  if (/carousel/i.test(item.format)) return "Carousel"
  if (/short|reel|video/i.test(item.format)) return "Video Script"
  if (item.platform === "website" || /article/i.test(item.format)) return "Article"
  return "Social Post"
}

export function groupFor(item: ContentItem) {
  return {
    groupKind: item.campaignId ? "campaign" as const : "chat" as const,
    groupTitle: item.campaignName || item.groupTitle || (item.originType === "chat" ? item.originLabel : "Standalone posts"),
  }
}

export function postMedia(item: Pick<ContentItem,"mediaUrl"|"mediaUrls">) {
  return item.mediaUrls ?? (item.mediaUrl ? [item.mediaUrl] : [])
}

export function historyFor(item: ContentItem): PostVersion[] {
  const versions = item.versions ?? [{ copy: item.copy, platform: item.platform, label: "Initial draft by " + item.author }]
  return versions.map(v=>v.mediaUrls ? v : {...v,mediaUrls:postMedia(item)})
}

export function approvedCampaignContent(items:readonly ContentItem[], campaignId:string) {
  return items.filter(item=>item.campaignId===campaignId && item.approvalStatus==="approved")
}

export function groupPosts(posts: ContentItem[]) {
  const groups = new Map<string, ContentItem[]>()
  for (const post of posts) {
    const key = post.campaignId || "chat:" + groupFor(post).groupTitle
    const entries = groups.get(key) ?? []
    entries.push(post)
    groups.set(key, entries)
  }
  return Array.from(groups, ([key, items]) => ({ key, items, ...groupFor(items[0]) }))
}

export function scheduledSlot(index = 0) {
  const date = new Date()
  date.setDate(date.getDate() + 1 + Math.floor(index / 2))
  return { date: [date.getFullYear(), String(date.getMonth()+1).padStart(2,"0"), String(date.getDate()).padStart(2,"0")].join("-"), time: ["08:30","17:00","09:00","16:30","07:30"][index] || "09:00" }
}

export function revisePost(item: ContentItem, prompt: string): PostVersion {
  const text = item.copy.trim()
  const first = text.split(/(?<=[.!?])\s+/)[0]
  const version = historyFor(item).length
  let platform: ContentPlatform = item.platform
  let copy: string
  let label: string
  if (/facebook/i.test(prompt)) {
    platform = "facebook"
    copy = first + "\n\nWhat would you try with your team? Tell us below. Join the Book 2 conversation at workoptional.ai/book."
    label = "Adapted for Facebook with a reader question"
  } else if (/short|concise|trim/i.test(prompt)) {
    copy = first.length > 100 ? first.slice(0,96).replace(/\s+\S*$/, "") + "…" : first
    if (copy.length + 23 < text.length) copy += " workoptional.ai/book"
    if (copy === text) copy = text.split(" ").slice(0, Math.max(1, Math.ceil(text.split(" ").length * .65))).join(" ") + "…"
    label = "Cut the copy to one main idea"
  } else if (/charity|cta|sign.?up/i.test(prompt)) {
    copy = text + "\n\nJoin the launch list at workoptional.ai/book. Net proceeds from the book go to charity."
    label = "Added the charity message and signup link"
  } else if (/founder|san\b|first person/i.test(prompt)) {
    copy = "When Felix, Alvin and I wrote The Ten Commandments for the AI Age, we kept coming back to this question. Where does human judgment matter most?\n\n" + text + "\n\n— San Eng"
    label = "Reframed the opening in San’s voice"
  } else if (/brand|tone|hype/i.test(prompt)) {
    copy = text.replace(/revolutionary|game-changing|guaranteed/gi,"practical").replace(/!+/g,".") + "\n\nTry it on one task this week and check the result yourself."
    label = "Applied the Brand Kit’s practical, educational tone"
  } else {
    const hooks = ["Which part of your day would you take back?", "What would you keep in human hands?", "If AI gave you an hour back tomorrow, where would you spend it?"]
    copy = hooks[version % hooks.length] + "\n\n" + text
    label = "Opened with a direct question for Book 2 readers"
  }
  if (copy === text && platform === item.platform) copy += "\n\nWhat would you change first?"
  return { copy, platform, label, prompt }
}
