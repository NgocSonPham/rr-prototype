import { describe, expect, it } from "vitest"
import { channelOptions, channelRowFor, defaultChannelSelection, shownChannelOptions, stepTitleFor, withSelectedChannels } from "./channel-switches"
import { rowsOfWorkspace } from "./use-agents"

const page = (name: string, primary: boolean, status = "connected") => ({
  provider: "facebook", kind: "page", status, capabilities: ["analyze", "publish"], display_name: name, meta: { primary },
})
const linkedin = { provider: "linkedin", kind: "personal", status: "connected", capabilities: ["profile", "publish"], display_name: "Son Pham", meta: {} }

describe("campaign channel switches", () => {
  it("offers a switch only for connected channels, Instagram coming soon", () => {
    const options = channelOptions([page("Other", false), page("Work Optional Lab", true), linkedin], "https://workoptional.ai/")
    expect(options.map((o) => [o.kind, o.available, o.comingSoon])).toEqual([
      ["facebook", true, false],
      ["linkedin", true, false],
      ["instagram", false, true],
      ["landing", true, false],
    ])
    // The primary Page is the one named.
    expect(options[0]!.detail).toBe("Posts as Work Optional Lab")
    expect(options[3]!.detail).toBe("workoptional.ai")
  })

  it("with several Pages and none picked: the brand's Page, else a picker, never the first one (11 Dec)", () => {
    const pages = [{ ...page("Mozzie Toons", false), id: "a" }, { ...page("Moozie", false), id: "b" }, { ...page("Work Optional Lab", false), id: "c" }]
    const named = channelOptions(pages, "", "Moozie")[0]!
    expect(named.detail).toBe("Posts as Moozie")
    expect(named.pageId).toBe("b")
    expect(named.pageSaved).toBe(false)
    expect(named.pages?.map((p) => p.name)).toEqual(["Mozzie Toons", "Moozie", "Work Optional Lab"])
    const none = channelOptions(pages, "", "QA Test Page")[0]!
    expect(none.available).toBe(true)
    expect(none.pageId).toBeNull()
    expect(none.detail).toBe("Choose the Page to post to")
  })

  it("needs a usable connection that can publish", () => {
    const options = channelOptions([page("Gone", true, "revoked"), { ...linkedin, capabilities: ["profile"] }], undefined)
    expect(options.filter((o) => o.available)).toEqual([])
    expect(options[0]!.detail).toBe("Not connected")
    expect(options[3]!.detail).toBe("No website yet")
  })

  it("turns every connected channel on for a new campaign", () => {
    const options = channelOptions([page("Lab", true), linkedin], "")
    expect(defaultChannelSelection(options)).toEqual(["facebook", "linkedin"])
  })

  it("sends the owner's switches with the plan, only for connected channels", () => {
    const options = channelOptions([linkedin], "https://site.example")
    expect(withSelectedChannels({ title: "Plan" }, options, ["linkedin", "facebook", "landing"])).toEqual({ title: "Plan", channels_selected: ["linkedin", "landing"] })
    expect(withSelectedChannels({ title: "Plan" }, options, [])).toEqual({ title: "Plan", channels_selected: [] })
    // Nothing connected: the plan goes unchanged and the database keeps its default.
    expect(withSelectedChannels({ title: "Plan" }, channelOptions([], undefined), ["facebook"])).toEqual({ title: "Plan" })
  })

  it("names a new row like the database does", () => {
    expect(channelRowFor("linkedin")).toEqual({ kind: "linkedin", category: "social", name: "LinkedIn profile", role: "Publishes and listens" })
    expect(channelRowFor("landing").category).toBe("capture")
  })
})

describe("crew rows of one workspace", () => {
  it("keeps the active project's rows when several workspaces are visible", () => {
    const rows = [{ workspace_id: "a", id: "inky" }, { workspace_id: "b", id: "inky" }, { workspace_id: "b", id: "zip" }]
    expect(rowsOfWorkspace(rows, "b")).toEqual([{ workspace_id: "b", id: "inky" }, { workspace_id: "b", id: "zip" }])
    expect(rowsOfWorkspace(rows, null)).toEqual([{ workspace_id: "a", id: "inky" }])
    expect(rowsOfWorkspace(rows.slice(0, 1), "z")).toEqual(rows.slice(0, 1))
  })
})

describe("a proposal shows the channels Chief chose (owner 10 Dec)", () => {
  const opts = [
    { kind: "facebook" as const, label: "Facebook Page", available: true, comingSoon: false, detail: "" },
    { kind: "linkedin" as const, label: "LinkedIn", available: true, comingSoon: false, detail: "" },
    { kind: "instagram" as const, label: "Instagram", available: false, comingSoon: false, detail: "" },
  ]
  it("switches on only the planned channels and hides the rest behind + Add a channel", () => {
    expect(defaultChannelSelection(opts, ["facebook"])).toEqual(["facebook"])
    expect(defaultChannelSelection(opts)).toEqual(["facebook", "linkedin"])
    expect(shownChannelOptions(opts, ["facebook"], ["facebook"], false).map((o) => o.kind)).toEqual(["facebook"])
    expect(shownChannelOptions(opts, ["facebook"], ["facebook", "linkedin"], false).map((o) => o.kind)).toEqual(["facebook", "linkedin"])
    expect(shownChannelOptions(opts, ["facebook"], ["facebook"], true)).toHaveLength(3)
  })
  it("drops 'All channels:' when the plan has one channel", () => {
    expect(stepTitleFor("All channels: brand and Page audit", 1)).toBe("Brand and Page audit")
    expect(stepTitleFor("All channels: numbers", 2)).toBe("All channels: numbers")
    expect(stepTitleFor("Facebook Page: viết kịch bản và dựng video", 1)).toBe("Viết kịch bản và dựng video")
    expect(stepTitleFor("Facebook Page: posts", 2)).toBe("Facebook Page: posts")
  })
})
