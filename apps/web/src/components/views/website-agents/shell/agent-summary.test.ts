import { describe, expect, it } from "vitest"
import { WEBSITE_AGENT } from "../../../../lib/mock/website-agent"
import type { WebsiteAgentData } from "../../../../lib/data/website-agents"
import { publishSummary, statusSummary } from "./agent-summary"

type Live = NonNullable<WebsiteAgentData["live"]>

function live({ draft, diff = 0, version = "v2", enabled = true, domain = "workoptional.ai", locale }: {
  draft: string | null; diff?: number; version?: string; enabled?: boolean; domain?: string; locale?: string
}): WebsiteAgentData {
  const base = WEBSITE_AGENT as unknown as WebsiteAgentData
  return {
    ...base,
    setupLocale: locale,
    agent: { ...base.agent, live: { label: domain, version } },
    live: {
      site: { enabled } as Live["site"],
      diff: Array.from({ length: diff }, () => ({ icon: "~", tag: "Skill", title: "x" })),
      overview: { publishedVersion: null, draftVersion: draft, syncedAt: null, latestSyncSource: null },
    } as unknown as Live,
  }
}

describe("Assistant header summary", () => {
  it("counts draft changes for the publish bar", () => {
    expect(publishSummary(live({ draft: "v3", diff: 2 }))).toEqual({ pending: 2, canPublish: true, draftVersion: "v3", label: "2 unpublished changes" })
    expect(publishSummary(live({ draft: "v3", diff: 1 })).label).toBe("1 unpublished change")
  })

  it("says all changes are published when there is no draft or it matches live", () => {
    expect(publishSummary(live({ draft: null })).label).toBe("All changes published")
    expect(publishSummary(live({ draft: "v3", diff: 0 }))).toMatchObject({ canPublish: false, label: "All changes published" })
  })

  it("offers a first draft when nothing is live yet", () => {
    expect(publishSummary(live({ draft: "v1", diff: 0, version: "" }))).toMatchObject({ canPublish: true, label: "Draft not published yet" })
  })

  it("reads the fixture's draft count", () => {
    expect(publishSummary(WEBSITE_AGENT as unknown as WebsiteAgentData)).toMatchObject({ pending: 9, canPublish: true, draftVersion: "v4" })
  })

  it("shows live, paused or not live", () => {
    expect(statusSummary(live({ draft: null }))).toEqual({ label: "Live · v2", tone: "ok" })
    expect(statusSummary(live({ draft: null, enabled: false }))).toEqual({ label: "Paused · v2", tone: "warn" })
    expect(statusSummary(live({ draft: "v1", version: "" }))).toEqual({ label: "Not live yet", tone: "plain" })
  })
})
