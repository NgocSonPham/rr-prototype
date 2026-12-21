import { expect, it } from "vitest"
import { approveShortlist, activateTrendCampaign, filterContentItems, groupPosts, historyFor, loadContentItems, restorePostVersion, revisePost, savePostVersion, TREND_ID } from "./index"

it("filters group and type, saves a new version, and restores both channel and copy", () => {
  const scope = {activeProjectId:null, canSeeAllProjects:true, allowedProjectIds:[]}
  const initialItems = loadContentItems("workoptional-ai")
  const baseline = initialItems.filter(p=>p.campaignId===TREND_ID).length
  const baselineCarousels = filterContentItems(initialItems, scope, { campaign:TREND_ID, contentType:"Carousel" }).length
  activateTrendCampaign("workoptional-ai","workoptional-book-2","Book 2")
  expect(loadContentItems("workoptional-ai").filter(p=>p.campaignId===TREND_ID).length).toBe(baseline)
  approveShortlist("workoptional-ai",{id:TREND_ID,name:"Book 2",projectId:"workoptional-book-2"},[0,1,2,3,4])
  const items = loadContentItems("workoptional-ai")
  const posts = filterContentItems(items, scope, { campaign:TREND_ID, contentType:"Carousel" })
  expect(posts).toHaveLength(baselineCarousels + 1)
  expect(groupPosts(items).find(g=>g.key===TREND_ID)?.items).toHaveLength(baseline + 5)
  const original = posts[0]
  const changed = savePostVersion(original,revisePost(original,"Adapt for Facebook"))!
  expect(changed.platform).toBe("facebook")
  expect(changed.copy).not.toBe(original.copy)
  expect(historyFor(changed)).toHaveLength(3)
  const restored = restorePostVersion(changed,2)!
  expect(restored.copy).toBe(original.copy)
  expect(restored.platform).toBe(original.platform)
  expect(historyFor(restored)).toHaveLength(4)
})

it("keeps the first image and ordered gallery aligned across media edits and restore", async ()=>{
  const {draftPost,starters,suggestedImages}=await import("./draft")
  const initial=loadContentItems("workoptional-ai").find(p=>!p.campaignId)!
  const carousel=savePostVersion(initial,draftPost(initial,starters[1]))!
  const version=historyFor(carousel).length
  expect(carousel.mediaUrls).toHaveLength(3)
  const extra=suggestedImages(carousel,"Add 2 more images")
  expect(new Set(extra).size).toBe(5)
  const edited=savePostVersion(carousel,{copy:carousel.copy,platform:carousel.platform,mediaUrls:extra,label:"Add two"})!
  const swapped=suggestedImages(edited,"Swap image")
  expect(swapped[0]).not.toBe(edited.mediaUrl)
  expect(swapped.slice(1)).toEqual(extra.slice(1))
  const restored=restorePostVersion(edited,version)!
  expect(restored.mediaUrls).toEqual(carousel.mediaUrls)
  expect(restored.mediaUrl).toBe(carousel.mediaUrls![0])
})

it("produces only checked trends and keeps the approved batch stable across repeat clicks", () => {
  const campaign = {id:"camp-preorder-launch",name:"Book 2",projectId:"workoptional-book-2"}
  const posts = approveShortlist("workoptional-ai",campaign,[0,5,8],"Add charity CTA")
  expect(posts.map(p=>p.id)).toEqual([0,5,8].map(i=>campaign.id+"-trend-book2-"+i))
  expect(posts.every(p=>p.copy.includes("charity") && p.approvalStatus==="waiting_go")).toBe(true)
  approveShortlist("workoptional-ai",campaign,[1,2])
  expect(loadContentItems("workoptional-ai").filter(p=>p.topicId===campaign.id+"-0")).toHaveLength(3)
})
