import { expect, it } from "vitest"
import { performanceFor } from "../../components/content-os/post-insights"
import { reviseCopy } from "../../components/approvals/use-rework"
import { produce, type Brief } from "./produce"
import { loadContentItems, restorePostVersion, savePostVersion } from "./content-store"

const brief: Brief = {
  orgSlug:"workoptional-ai",
  projectId:"workoptional-book-2",
  campaignId:"camp-preorder-launch",
  campaignName:"Book 2 Pre-Order Launch",
  prompt:"A reading ritual for leaders",
  platforms:["linkedin","facebook","instagram","x","email"],
  assets:["/demo/workoptional/book2-cover.jpg","/demo/workoptional/authors-meet.jpg"],
  remix:false,
}

it("saves a single batch with distinct copy and exact assets for each platform",()=>{
  const posts=produce(brief)
  expect(posts.map(p=>p.platform)).toEqual(brief.platforms)
  expect(new Set(posts.map(p=>p.batchId)).size).toBe(1)
  expect(new Set(posts.map(p=>p.copy)).size).toBe(5)
  for(const post of posts){
    expect(post.mediaUrls).toEqual(brief.assets)
    expect(post.approvalStatus).toBe("draft")
    expect(post.versions).toHaveLength(1)
  }
})

it("moves a produced script to final approval and keeps a reversible record of rework",()=>{
  const [post]=produce({...brief,remix:true,topicId:"test-topic",platforms:["linkedin"]})
  expect(post.mediaUrls?.every(src=>!brief.assets.includes(src))).toBe(true)
  expect(post.approvalStatus).toBe("waiting_go")
  expect(post.releaseStatus).toBe("unscheduled")
  const feedback="Add charity note"
  const revised=savePostVersion(post,{feedback,label:"Revision",platform:post.platform,copy:reviseCopy(post.copy,feedback,2)})!
  expect(revised.versions?.[1].feedback).toBe(feedback)
  expect(revised.copy).toContain("go to charity")
  expect(restorePostVersion(revised,1)?.copy).toBe(post.copy)
})

it("uses unique pre-order publication images and stable channel-specific insights",()=>{
  const posts=loadContentItems(brief.orgSlug).filter(p=>p.campaignId===brief.campaignId && p.releaseStatus==="published")
  expect(posts.length).toBeGreaterThan(2)
  expect(new Set(posts.map(p=>p.mediaUrl)).size).toBe(posts.length)
  for (const post of posts){
    const info=performanceFor(post)
    expect(info).toEqual(performanceFor(post))
    expect(info.metrics.at(-1)).toEqual(["Opt-in signups",info.signups])
    expect(info.metrics[0][0]).toBe(post.platform==="email"?"Open rate":post.platform==="website"?"Views":"Impressions")
  }
})
