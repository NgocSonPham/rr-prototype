import { expect, it } from "vitest"
import { campaignTeam, parseCampaign, wantsCampaign } from "./chat-campaign"
import { createProjectCampaign, ensureCampaignDetail, getProjectCampaignsState } from "./project-os"

const answer = `# Campaign: Hard Call
## Goal
100 signups
## Days
14
## Target
100
## Unit
signups
## Audience
Owners
## Strategy
Review after day 3
## CTA
Get updates
## LinkedIn
What would you do?
## Facebook
Your call`

it("requires an explicit draft request and resolves project specialists by name", () => {
  expect(wantsCampaign("Tạo bản nháp chiến dịch theo hướng này")).toBe(true)
  expect(wantsCampaign("Draft a campaign for me")).toBe(true)
  expect(wantsCampaign("Don't create a campaign")).toBe(false)
  expect(wantsCampaign("So sánh hai cách tạo chiến dịch")).toBe(false)
  expect(campaignTeam([{id:"42", name:"Inky"}, {id:"ollie",name:"Ollie"}])).toEqual(["42","ollie"])
})

it("rejects incomplete plans and accepts one channel without manufacturing another", () => {
  expect(parseCampaign("Please clarify")).toBeUndefined()
  expect(parseCampaign(answer.replace("14","0"))).toBeUndefined()
  expect(parseCampaign(answer.split("## LinkedIn")[0])).toBeUndefined()
  expect(parseCampaign(answer.split("## Facebook")[0])?.posts).toHaveLength(1)
})

it("keeps one campaign per turn in its project with drafts and no scheduled publication", () => {
  const plan = parseCampaign(answer)!
  const input = { sourceTurn:"t1", name:plan.name, timeframe:"14 days", goal:plan.goal, attachedWorkflowIds:["weekly"] }
  const campaign = createProjectCampaign("test", "book", input)
  const detail = ensureCampaignDetail("test","book",campaign,{
    plan, threadId:"chat", workflowName:"Weekly", account:"Brand", email:"", revision:"file1",
  })
  expect(createProjectCampaign("test","book",input).id).toBe(campaign.id)
  expect(getProjectCampaignsState("test","other").campaigns.some(c => c.sourceTurn === "t1")).toBe(false)
  expect(campaign.status).toBe("draft")
  expect(detail.totalDays).toBe(14)
  expect(detail.goals).toMatchObject([{target:100,current:0}])
  expect(detail.deliverables.map(d => d.artifact)).toMatchObject([{body:"What would you do?"},{body:"Your call"}])
  expect(detail.deliverables.every(d => d.publications.every(p => p.status === "draft" && !p.scheduledFor))).toBe(true)
  expect(detail.ganttTasks.every(t => t.plannedEndDay <= 14)).toBe(true)
})
