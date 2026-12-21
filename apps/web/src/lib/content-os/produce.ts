import { upsertExternalContentOutput, withPostVersion } from "./content-store"
import { draftPost } from "./draft"
import { DEFAULT_BOOK2_PROJECT_NAME } from "./seed"
import type { ContentItem, ContentPlatform } from "./types"

export type Brief = {
  orgSlug:string
  projectId:string
  projectName?:string
  campaignId?:string|null
  campaignName?:string|null
  groupTitle?:string
  threadId?:string
  turnId?:string
  topicId?:string
  prompt:string
  assets:string[]
  remix:boolean
  platforms:ContentPlatform[]
}

export function produce(brief:Brief) {
  const {orgSlug, projectId, prompt, assets, remix, topicId, turnId, threadId}=brief
  const now=new Date().toISOString()
  const batch=turnId ?? topicId ?? crypto.randomUUID()
  return brief.platforms.map(platform=>{
    const item:ContentItem={
      id:"generated-"+batch+"-"+platform, orgSlug,projectId,projectName:brief.projectName || DEFAULT_BOOK2_PROJECT_NAME,
      campaignId:brief.campaignId??null,campaignName:brief.campaignName??null,groupTitle:brief.groupTitle || "Book 2 Launch · 100 Signups",
      platform,format:"Post",title:"Untitled Post",copy:"",mediaUrl:null,mediaUrls:[],versions:[],
      author:"Inky",originType:topicId?"workflow":"chat",originLabel:topicId?"Approved script":"Create with Ikigai",
      batchId:batch,originHref:threadId?"/"+orgSlug+"?thread="+threadId:null,threadId,turnId,topicId,
      approvalStatus:topicId?"waiting_go":"draft",releaseStatus:"unscheduled",scheduledDate:null,scheduledTime:null,metrics:null,liveUrl:null,
      createdAt:now,updatedAt:now,
    }
    const draft=draftPost(item,prompt)
    const visual=/keynote|speaking|summit/i.test(prompt+assets.join(" "))?"san-bloomberg.jpg":"wo-campaign-04-humans-make-the-final-call.jpg"
    const mediaUrls=remix ? [visual,"wo-campaign-06-commandment-four.jpg","authors-meet.jpg","book2-reading-desk.jpg","san-keynote-aef.jpg"]
      .map(name=>"/demo/workoptional/"+name).filter(url=>!assets.includes(url)).slice(0,2) : assets.length ? assets : draft.mediaUrls
    const story=topicId?prompt
      .replace("Open with a rule from The Ten Commandments for the AI Age.","One rule from The Ten Commandments for the AI Age: keep the final decision human.")
      .replace("Show how a team replaces a weekly meeting with an AI-assisted brief.","We traded our weekly status meeting for an AI-assisted brief. The biggest gain was the time we had left to ask better questions.")
      .replace("Invite readers to get Chapter 1 at workoptional.ai/book.","Get Chapter 1 at workoptional.ai/book.")
      .replace("Invite event hosts to request a keynote and a team book bundle.","Hosting a leadership event? Ask us about San Eng’s keynote and a book bundle for your team.")
      :draft.copy
    const title=topicId?prompt.split("\n")[0]:draft.title
    const copy=platform==="facebook" ? "A question for our reading community 👋\n\n"+story+"\n\nWhich rule would you try with a friend?" :
      platform==="instagram" ? story.split("\n\n").slice(0,2).join("\n\n")+"\n\nSave this for later. Chapter 1 is in our bio.\n#WorkOptional #AIAge" :
      platform==="x" ? story.slice(0,208).trim()+"\n\nRead Chapter 1 → workoptional.ai/book" :
      platform==="email" ? "Subject: "+title+"\n\nHello,\n\n"+story+"\n\nSan and the WorkOptional team" : story
    return upsertExternalContentOutput(orgSlug,withPostVersion({...item,title,format:draft.format},
      {platform,copy,mediaUrls,prompt,label:"Drafted by Inky with Ollie"}))
  })
}
