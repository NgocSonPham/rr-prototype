import { postMedia } from "./editorial"
import { DEMO_BRAND_ASSETS } from "./seed"
import type { ContentItem, PostVersion } from "./types"

export const starters = ["Draft a Book 2 LinkedIn story", "Turn a myth into a 3-image carousel", "Write San Eng keynote invite", "Charity pre-order update"]

export function suggestedImages(item: ContentItem, prompt: string): string[] {
  const current = postMedia(item)
  const pool = DEMO_BRAND_ASSETS.filter(a=>!current.includes(a.url))
  const subject = /keynote|speaking|san eng/i.test(prompt+item.title) ? "Keynotes" : "Book 2"
  pool.sort((a,b)=>Number(b.folder===subject)-Number(a.folder===subject))
  const count = Number(prompt.match(/(\d+)\s*(?:more\s*)?(?:images?|photos?|pictures?)/i)?.[1] ?? 1)
  const picks = pool.slice(0,Math.max(1,count)).map(a=>a.url)
  return /swap|replace|change/i.test(prompt) ? [...picks,...current.slice(picks.length)] : [...current,...picks]
}

export function draftPost(item:ContentItem,prompt:string):PostVersion & { title:string;format:string } {
  const carousel=/carousel|myth/i.test(prompt)
  const keynote=/keynote|invite|speaking/i.test(prompt)
  const charity=/charity|donat/i.test(prompt)
  const title = carousel ? "One AI myth to retire this week" : keynote ? "Bring San Eng to your next leadership forum" : charity ? "One book, a gift that travels further" : prompt===starters[0] ? "The hour I got back" : prompt.slice(0,72)
  const story = carousel ? "1 · Myth — the fastest answer wins.\n\n2 · Rule — check the source before you share a claim.\n\n3 · Try it today. Take one AI summary and open the original. What did the summary leave out?" :
    keynote ? "What should a leader still decide when a machine can draft the answer?\n\nSan Eng is bringing lessons from The Ten Commandments for the AI Age to leadership teams across Asia. Bring one real decision and leave with a practical rule for your team. Reply with your city, event date and audience to explore a keynote." :
    charity ? "When you pre-order The Ten Commandments for the AI Age, you’re supporting more than a book. San Eng, Dr. Felix Arndt and Alvin Foo are donating the net proceeds to charity.\n\nThe book launches on 23 February 2027." :
    (prompt===starters[0] ? "I used to spend Monday morning rewriting the same weekly update." : title) + "\n\nTry this with your next team update. Let AI assemble the facts, then ask what the numbers leave out. That last question is where your judgment matters.\n\nIt’s one of the habits we explore in The Ten Commandments for the AI Age. What would you do with the hour you get back?"
  const files = carousel ? ["wo-campaign-04-humans-make-the-final-call.jpg","art-source-check.jpg","book2-cover.jpg"] : [keynote?"san-keynote-aef.jpg":charity?"book2-moonlit-launch.jpg":"authors-meet.jpg"]
  const mediaUrls = postMedia(item).length && !carousel ? postMedia(item) : files.map(file=>"/demo/workoptional/"+file)
  return {title,format:carousel?"Carousel":"Post",copy:story+"\n\nGet Chapter 1 at workoptional.ai/book.",mediaUrls,prompt,
    platform:/facebook/i.test(prompt)?"facebook":/linkedin/i.test(prompt)?"linkedin":item.platform,
    label:"Drafted the opening, a practical example and the Chapter 1 invitation"}
}
