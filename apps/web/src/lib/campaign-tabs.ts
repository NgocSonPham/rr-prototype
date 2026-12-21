// The campaign page's tabs (owner-approved 12/2026): Overview · Needs you · Plan ·
// Website · Content · Files, with Settings behind a gear and Activity in a drawer. The old
// tab ids (results, strategy, tasks, activity, settings) still arrive from chat
// cards, deep links and other views; this maps each to its new place.

/** A tab that is shown in the campaign tab row. */
export type CampaignPane = "overview" | "needs" | "plan" | "website" | "content" | "files"
export const CAMPAIGN_PANES: CampaignPane[] = ["overview", "needs", "plan", "website", "content", "files"]

/** Old ids kept as aliases so `setCampaignTab("tasks")` and `#campaign:tasks` keep working. */
export type LegacyCampaignTab = "strategy" | "tasks" | "activity" | "results" | "settings" | "inbox"
export type CampaignTab = CampaignPane | LegacyCampaignTab
export const CAMPAIGN_TABS: CampaignTab[] = [...CAMPAIGN_PANES, "strategy", "tasks", "activity", "results", "settings", "inbox"]

/** The Plan tab's segmented switch. */
export type PlanMode = "strategy" | "tasks"
/** What opens over the page: the activity drawer or the settings sheet. */
export type CampaignSheet = "activity" | "settings"

export type CampaignRoute = { pane: CampaignPane; planMode?: PlanMode; sheet: CampaignSheet | null }

export function isCampaignTab(v: string): v is CampaignTab {
  return (CAMPAIGN_TABS as string[]).includes(v)
}

/** Where a tab id (new or old) lands. Unknown ids → null. */
export function resolveCampaignTab(t: string): CampaignRoute | null {
  switch (t) {
    case "overview":
    case "needs":
    case "website":
    case "content":
    case "files":
    case "plan":
      return { pane: t, sheet: null }
    case "results":
      return { pane: "overview", sheet: null }
    case "inbox":
      return { pane: "needs", sheet: null }
    case "strategy":
      return { pane: "plan", planMode: "strategy", sheet: null }
    case "tasks":
      return { pane: "plan", planMode: "tasks", sheet: null }
    case "activity":
      return { pane: "overview", sheet: "activity" }
    case "settings":
      return { pane: "overview", sheet: "settings" }
    default:
      return null
  }
}

/** The hash segment for a route: an open sheet wins, then the plan's mode, then the pane. */
export function campaignRouteTab(pane: CampaignPane, planMode: PlanMode | null, sheet: CampaignSheet | null): CampaignTab {
  if (sheet) return sheet
  if (pane === "plan" && planMode) return planMode
  return pane
}

export const CAMPAIGN_PANE_LABEL: Record<CampaignPane, string> = {
  overview: "Overview",
  needs: "Needs you",
  plan: "Plan",
  website: "Website",
  content: "Content",
  files: "Files",
}

/** "Plan · Tasks", "Overview · Activity", "Settings": the label Chief sees for what is open. */
export function campaignViewLabel(pane: CampaignPane, planMode: PlanMode, sheet: CampaignSheet | null): string {
  if (sheet === "settings") return "Settings"
  if (sheet === "activity") return "Overview · Activity"
  if (pane === "plan") return `Plan · ${planMode === "strategy" ? "Strategy" : "Tasks"}`
  return CAMPAIGN_PANE_LABEL[pane]
}

const STARTED = new Set(["working", "input-required", "completed"])

/** Tasks once any task has started; Strategy for a campaign that was just created. */
export function defaultPlanMode(states: string[]): PlanMode {
  return states.some((s) => STARTED.has(s)) ? "tasks" : "strategy"
}
