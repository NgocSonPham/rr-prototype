import { describe, expect, it } from "vitest"
import { parseProposedPlan, planLayout } from "./campaigns"

const base = { title: "Moozie Page", channels: ["facebook"], kpis: [], steps: [{ id: "T1", title: "Hồ sơ Page", owner: "ollie", dependsOn: [] }] }

describe("the proposal card follows Chief's layout (owner 10 Dec: dynamic, not hard-coded)", () => {
  it("keeps Chief's order and headings, drops unknown sections", () => {
    const plan = parseProposedPlan(JSON.stringify({ ...base, layout: [{ section: "drafts", heading: "Bản nháp" }, { section: "steps", heading: "Ai làm gì" }, { section: "weather" }] }))!
    expect(planLayout(plan)).toEqual([
      { section: "drafts", heading: "Bản nháp" },
      { section: "steps", heading: "Ai làm gì" },
      // Left out by Chief: one compact line, since a campaign must know where it posts.
      { section: "channels", compact: true },
    ])
  })

  it("an older plan with one channel folds the channel switches to one line", () => {
    const plan = parseProposedPlan(JSON.stringify(base))!
    expect(planLayout(plan).at(-1)).toEqual({ section: "channels", compact: true })
    expect(planLayout({ ...plan, channels: ["facebook", "linkedin"] }).at(-1)).toEqual({ section: "channels" })
  })
})
