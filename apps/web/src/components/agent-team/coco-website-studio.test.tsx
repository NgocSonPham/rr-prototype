import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/auth", () => ({ useSession: () => ({ user: null }) }))
vi.mock("@/lib/data/client", () => ({ getClient: () => null }))
vi.mock("../assistant/profile", () => ({ Welcome: () => null, ProfileDialog: () => null }))

import { getCompanyBrainState, recallCompanyBrain } from "../../lib/company-brain"
import {
  getClientStudioAgents,
  getDraftVersion,
  resetStudioAgents,
} from "./agent-studio-seed"
import { AgentTeamRoster } from "./agent-team-roster"
import {
  buildProfileEmbedSnippet,
  cloneWebsiteProfile,
  createCocoWebsite,
  deleteCocoWebsite,
  duplicateCocoWebsite,
  getCocoWebsites,
  matchPageGreeting,
  normalizeDomain,
  PERSONALITY_PRESETS,
  resetCocoWebsitesStore,
  saveCocoWebsite,
  toggleCocoWebsiteStatus,
  validateWebsiteProfile,
} from "./coco-websites-store"

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u

afterEach(() => {
  resetCocoWebsitesStore("workoptional")
  resetStudioAgents("workoptional")
})

describe("Coco Multi-Website Channel Studio (Slice 6D)", () => {
  it("seeds WorkOptional.ai and RevenuesRocket.ai and supports Create, Duplicate, Pause/Resume, and Delete", () => {
    const initial = getCocoWebsites("workoptional")
    expect(initial.map((w) => w.name)).toEqual(["WorkOptional.ai", "RevenuesRocket.ai"])
    expect(initial[0]!.status).toBe("live")
    expect(initial[0]!.domains).toEqual([
      "workoptional.ai",
      "www.workoptional.ai",
      "book.workoptional.ai",
    ])
    expect(initial[1]!.status).toBe("draft")

    // + New website
    const created = createCocoWebsite("workoptional", {
      name: "Academy.WorkOptional.ai",
      domain: "https://academy.workoptional.ai/path",
      accentColor: "#0f3d3e",
    })
    expect(created.slug).toBe("academy-workoptional-ai")
    expect(created.domains).toEqual(["academy.workoptional.ai"])
    expect(getCocoWebsites("workoptional").length).toBe(3)

    // Duplicate clones Look, Personality, Starters, Page Greetings, Advanced into a new draft profile
    const duplicated = duplicateCocoWebsite("workoptional", "site-workoptional")
    expect(duplicated).not.toBeNull()
    expect(duplicated!.name).toBe("WorkOptional.ai (Copy)")
    expect(duplicated!.status).toBe("draft")
    expect(duplicated!.look.starterQuestions).toEqual(initial[0]!.look.starterQuestions)
    expect(duplicated!.look.pageGreetings.length).toBe(3)
    expect(getCocoWebsites("workoptional").length).toBe(4)

    // Pause / Resume
    const paused = toggleCocoWebsiteStatus("workoptional", "site-workoptional")
    expect(paused?.status).toBe("paused")
    const resumed = toggleCocoWebsiteStatus("workoptional", "site-workoptional")
    expect(resumed?.status).toBe("live")

    // Delete
    expect(deleteCocoWebsite("workoptional", created.id)).toBe(true)
    expect(getCocoWebsites("workoptional").some((w) => w.id === created.id)).toBe(false)
  })

  it("validates and normalizes multi-domain allowlist entries including wildcards", () => {
    expect(normalizeDomain("https://Book.WorkOptional.ai:443/chapter-1")).toBe("book.workoptional.ai")
    expect(normalizeDomain("*.workoptional.ai")).toBe("*.workoptional.ai")
    expect(normalizeDomain("not a domain")).toBeNull()

    const site = cloneWebsiteProfile(getCocoWebsites("workoptional")[0]!)
    site.domains.push("docs.workoptional.ai", "*.campaigns.workoptional.ai")
    const saved = saveCocoWebsite("workoptional", site)
    expect(saved.domains).toContain("docs.workoptional.ai")
    expect(saved.domains).toContain("*.campaigns.workoptional.ai")
  })

  it("saves Look, Page Greetings, and Starters directly to the website profile WITHOUT dirtying Coco's core Agent version", () => {
    const cocoBefore = getClientStudioAgents("workoptional").find((a) => a.templateKey === "coco")!
    expect(getDraftVersion(cocoBefore)).toBeNull()
    expect(cocoBefore.currentVersion).toBe(1)

    const site = cloneWebsiteProfile(getCocoWebsites("workoptional")[0]!)
    site.look.accentColor = "#065f46"
    site.look.displayName = "Coco · Book 2 Concierge"
    site.look.greeting = "Welcome to Book 2 Launch HQ."
    site.look.starterQuestions = ["Tell me about Rule 1", "How do I reserve a team bundle?"]
    site.look.pageGreetings.push({
      id: "pg-consulting",
      pathPattern: "/consulting",
      message: "Looking for AI transformation advisory?",
    })

    expect(validateWebsiteProfile(site)).toBeNull()
    const saved = saveCocoWebsite("workoptional", site)
    expect(saved.publishedRevision).toBe(5)
    expect(matchPageGreeting(saved.look, "/consulting").message).toBe(
      "Looking for AI transformation advisory?",
    )

    // Decoupled persistence check: Coco's core agent version stays clean (no draft created, still v1)!
    const cocoAfter = getClientStudioAgents("workoptional").find((a) => a.templateKey === "coco")!
    expect(getDraftVersion(cocoAfter)).toBeNull()
    expect(cocoAfter.currentVersion).toBe(1)
    expect(cocoAfter.versions.length).toBe(cocoBefore.versions.length)

    // Verify Live Preview reflects updated Look immediately in rendered HTML
    const html = renderToStaticMarkup(
      <AgentTeamRoster
        orgSlug="workoptional"
        orgName="WorkOptional"
        selectedAgentId="coco"
        initialDetailTab="channels"
        initialChannelKind="website"
        initialWebsiteProfileId="site-workoptional"
        initialWebsiteSubTab="look"
      />,
    )
    expect(html).toContain('data-testid="coco-website-studio"')
    expect(html).toContain('data-testid="split-pane-coco-website-studio"')
    expect(html).toContain('data-testid="coco-website-preview"')
    expect(html).toContain("Coco · Book 2 Concierge")
    expect(html).toContain("#065f46")
    expect(html).toContain("Welcome to Book 2 Launch HQ.")
    expect(html).toContain("Tell me about Rule 1")
    expect(html).toContain("Independent from Coco core")
    expect(html).not.toContain('data-testid="agent-unsaved-badge"')
    expect(html).not.toMatch(EMOJI_RE)
    expect(html).not.toMatch(/\$\d/)
  })

  it("supports Personality inherit_coco vs override, Install snippet, Test public-only recall, and Advanced message limits", () => {
    const site = getCocoWebsites("workoptional")[1]! // RevenuesRocket.ai (override mode)
    expect(site.personality.mode).toBe("override")
    expect(site.personality.sliders).toEqual(PERSONALITY_PRESETS.warm.sliders)

    const snippet = buildProfileEmbedSnippet(site)
    expect(snippet).toContain('data-agent="coco"')
    expect(snippet).toContain(`data-site-id="${site.id}"`)
    expect(snippet).toContain(`data-site-slug="${site.slug}"`)

    // Render all remaining studio sub-tabs (domains, personality, install, test, advanced)
    for (const subTab of ["domains", "personality", "install", "test", "advanced"] as const) {
      const html = renderToStaticMarkup(
        <AgentTeamRoster
          orgSlug="workoptional"
          orgName="WorkOptional"
          selectedAgentId="coco"
          initialDetailTab="channels"
          initialChannelKind="website"
          initialWebsiteProfileId={site.id}
          initialWebsiteSubTab={subTab}
        />,
      )
      expect(html).toContain(`data-testid="website-panel-${subTab}"`)
      expect(html).not.toMatch(EMOJI_RE)
      expect(html).not.toMatch(/\$\d/)
      if (subTab === "personality") {
        expect(html).toContain("Use Coco default")
        expect(html).toContain("Override for this website")
        expect(html).toContain("Warmth")
        expect(html).toContain("Sales pressure")
      }
      if (subTab === "install") {
        expect(html).toContain('data-testid="website-embed-snippet"')
        expect(html).toContain("revenuesrocket-ai")
      }
      if (subTab === "test") {
        expect(html).toContain('data-testid="ws-recall-security-banner"')
        expect(html).toContain("Only Public &amp; Website items exposed")
      }
      if (subTab === "advanced") {
        expect(html).toContain("messages/day")
        expect(html).toContain("consent_at")
        expect(html).toContain("Hand off high-intent buyers to Cleo")
      }
    }

    // Verify Company Brain recall used by Practice Chat strictly blocks Internal items
    const brain = getCompanyBrainState("workoptional")
    const recall = recallCompanyBrain(brain, "refund policy margin", {
      audience: "public",
      channel: "website",
      agentId: "coco",
    })
    expect(recall.blockedInternalCount).toBeGreaterThan(0)
    expect(recall.hits.every((h) => h.visibility !== "internal")).toBe(true)
  })

  it("enforces Admin vs Member view-only gating in both Website list and Studio views", () => {
    const memberListHtml = renderToStaticMarkup(
      <AgentTeamRoster
        orgSlug="workoptional"
        orgName="WorkOptional"
        canAdmin={false}
        selectedAgentId="coco"
        initialDetailTab="channels"
        initialChannelKind="website"
      />,
    )
    expect(memberListHtml).toContain("View only")
    expect(memberListHtml).not.toContain('data-testid="new-website-btn"')
    expect(memberListHtml).not.toContain('data-testid="delete-website-site-workoptional"')

    const memberStudioHtml = renderToStaticMarkup(
      <AgentTeamRoster
        orgSlug="workoptional"
        orgName="WorkOptional"
        canAdmin={false}
        selectedAgentId="coco"
        initialDetailTab="channels"
        initialChannelKind="website"
        initialWebsiteProfileId="site-workoptional"
      />,
    )
    expect(memberStudioHtml).toContain("View only")
    expect(memberStudioHtml).not.toContain('data-testid="website-studio-save-btn"')
    expect(memberStudioHtml).not.toContain('data-testid="website-studio-duplicate-btn"')
  })
})
