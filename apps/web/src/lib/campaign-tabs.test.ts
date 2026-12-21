import { describe, expect, it } from "vitest"
import { CAMPAIGN_PANES, campaignRouteTab, campaignViewLabel, defaultPlanMode, isCampaignTab, resolveCampaignTab } from "./campaign-tabs"

describe("old campaign tab ids map to the new places", () => {
  it("routes each old id", () => {
    expect(resolveCampaignTab("results")).toEqual({ pane: "overview", sheet: null })
    expect(resolveCampaignTab("inbox")).toEqual({ pane: "needs", sheet: null })
    expect(resolveCampaignTab("strategy")).toEqual({ pane: "plan", planMode: "strategy", sheet: null })
    expect(resolveCampaignTab("tasks")).toEqual({ pane: "plan", planMode: "tasks", sheet: null })
    expect(resolveCampaignTab("activity")).toEqual({ pane: "overview", sheet: "activity" })
    expect(resolveCampaignTab("settings")).toEqual({ pane: "overview", sheet: "settings" })
  })

  it("keeps the new tabs as they are and rejects unknown ids", () => {
    for (const pane of CAMPAIGN_PANES) expect(resolveCampaignTab(pane)).toEqual({ pane, sheet: null })
    expect(resolveCampaignTab("bogus")).toBeNull()
    expect(isCampaignTab("tasks")).toBe(true)
    expect(isCampaignTab("bogus")).toBe(false)
  })

  it("writes a hash tab that resolves back to the same place", () => {
    expect(campaignRouteTab("plan", "strategy", null)).toBe("strategy")
    expect(campaignRouteTab("plan", null, null)).toBe("plan")
    expect(campaignRouteTab("overview", "tasks", "activity")).toBe("activity")
    expect(campaignRouteTab("website", "tasks", null)).toBe("website")
    expect(resolveCampaignTab(campaignRouteTab("plan", "tasks", null))).toEqual({ pane: "plan", planMode: "tasks", sheet: null })
  })
})

describe("campaignViewLabel", () => {
  it("names what Chief sees", () => {
    expect(campaignViewLabel("plan", "tasks", null)).toBe("Plan · Tasks")
    expect(campaignViewLabel("plan", "strategy", null)).toBe("Plan · Strategy")
    expect(campaignViewLabel("overview", "tasks", "activity")).toBe("Overview · Activity")
    expect(campaignViewLabel("files", "tasks", "settings")).toBe("Settings")
    expect(campaignViewLabel("files", "tasks", null)).toBe("Files")
  })
})

describe("defaultPlanMode", () => {
  it("opens Strategy until a task has started, then Tasks", () => {
    expect(defaultPlanMode([])).toBe("strategy")
    expect(defaultPlanMode(["submitted", "blocked"])).toBe("strategy")
    expect(defaultPlanMode(["submitted", "working"])).toBe("tasks")
    expect(defaultPlanMode(["completed"])).toBe("tasks")
  })
})
