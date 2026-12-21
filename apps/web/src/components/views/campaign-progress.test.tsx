import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { CampaignProgressView } from "./campaign-progress"

describe("CampaignProgressView", () => {
  it("shows steps with who and state, the latest activity and the posts so far", () => {
    const html = renderToStaticMarkup(
      <CampaignProgressView
        defaultOpen
        onOpenContent={() => {}}
        progress={{
          steps: [
            { code: "T1", agent: "scout", title: "Audience research", state: "done", note: "3 segments with quotes" },
            { code: "T2", agent: "inky", title: "Week 1 posts", state: "needs-you", note: "Which offer goes first?" },
          ],
          done: 1,
          activity: [{ actor: "ollie", text: "scored 6 posts: 5 passed, 1 rewritten", at: "2026-12-09T10:00:00Z" }],
          posts: { total: 6, waiting: 5, approved: 1, published: 0, preview: [] },
          schedules: [
            { id: "s1", name: "Trend scan", cadence: "every 6 hours", next: "2026-12-10T08:00:00Z", enabled: true, runs: 3, steps: ["Scan trends and news"] },
            { id: "s2", name: "Daily posts", cadence: "every day", next: "2026-12-10T08:00:00Z", enabled: false, runs: 0, steps: ["Write", "Review", "Approvals"] },
          ],
        }}
        onSchedule={() => {}}
      />,
    )
    expect(html).toContain("1/2 steps done")
    expect(html).toContain("Audience research")
    expect(html).toContain("· Scout")
    expect(html).toContain("· needs you")
    expect(html).toContain("Which offer goes first?")
    expect(html).toContain("Ollie</span> scored 6 posts")
    expect(html).toContain("6 written · 5 waiting for you · 1 approved · 0 published")
    expect(html).toContain("Review posts")
    expect(html).toContain("Runs around the clock")
    expect(html).toContain("every 6 hours · 3 runs · next")
    expect(html).toContain("every day · off")
    expect(html).toContain("Write → Review → Approvals")
    expect(html).toContain(">Run now</button>")
    expect(html).toContain(">Turn on</button>")
  })

  const steps = Array.from({ length: 14 }, (_, i) => ({ code: `T${i + 1}`, agent: "inky", title: `Step ${i + 1}`, state: (i === 2 ? "working" : i < 2 ? "done" : "waiting") as "working" | "done" | "waiting", note: "" }))
  const many = { steps, done: 2, activity: [], posts: { total: 0, waiting: 0, approved: 0, published: 0, preview: [] }, schedules: [] }

  it("is folded by default, with the count and what is running in the header", () => {
    const html = renderToStaticMarkup(<CampaignProgressView progress={many} onOpenTasks={() => {}} />)
    expect(html).toContain("2/14 steps done")
    expect(html).toContain("working on #T3")
    expect(html).toContain('aria-expanded="false"')
    expect(html).not.toContain("Step 1<")
  })

  it("lists at most 10 steps when open, then links to all of them", () => {
    const html = renderToStaticMarkup(<CampaignProgressView progress={many} defaultOpen onOpenTasks={() => {}} />)
    expect(html).toContain("Step 10<")
    expect(html).not.toContain("Step 11<")
    expect(html).toContain("View all 14 steps")
  })
})
