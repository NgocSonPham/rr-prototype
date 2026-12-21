import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/auth", () => ({ useSession: () => ({ user: null }) }))
vi.mock("@/lib/data/client", () => ({ getClient: () => null }))
vi.mock("../assistant/profile", () => ({ Welcome: () => null, ProfileDialog: () => null }))

import { cloneVersionConfig, createInitialStudioAgents, getActiveConfig } from "./agent-studio-seed"
import { AgentTeamRoster } from "./agent-team-roster"
import { areVersionConfigsEqual, computeConfigDiff } from "./agent-version-diff"

const EMOJI_RE = /\p{Extended_Pictographic}/u

describe("Coco Omnichannel (Website · Email · Telegram) & Cleo Refinement", () => {
  it("renders Channels (3) tab ONLY for Coco with tailored forms for Website, Email, and Telegram", () => {
    for (const channelKind of ["website", "email", "telegram"] as const) {
      const html = renderToStaticMarkup(
        <AgentTeamRoster
          orgSlug="workoptional"
          orgName="WorkOptional"
          selectedAgentId="coco"
          initialDetailTab="channels"
          initialChannelKind={channelKind}
        />,
      )

      expect(html).toContain('data-testid="company-agent-detail"')
      expect(html).toContain("Channels (3)")
      expect(html).toContain("Website")
      expect(html).toContain("Email")
      expect(html).toContain("Telegram")
      expect(html).toContain("Internal")
      expect(html).toContain("strictly blocked")
      expect(EMOJI_RE.test(html)).toBe(false)

      if (channelKind === "website") {
        expect(html).toContain('data-testid="channel-form-website"')
        expect(html).toContain("Website deployments (2)")
        expect(html).toContain("WorkOptional.ai")
        expect(html).toContain("RevenuesRocket.ai")
        expect(html).toContain("workoptional.ai")
        expect(html).toContain("New website")
      } else if (channelKind === "email") {
        expect(html).toContain('data-testid="channel-form-email"')
        expect(html).toContain("hello@workoptional.com")
        expect(html).toContain("Email signature")
        expect(html).toContain("Draft · GO approval")
      } else {
        expect(html).toContain('data-testid="channel-form-telegram"')
        expect(html).toContain("@workoptional_support_bot")
        expect(html).toContain("DM &amp; @mention")
        expect(html).toContain("Welcome message")
      }
    }
  })

  it("hides Channels tab for non-Coco specialists (e.g., Scout, Inky, Cleo)", () => {
    for (const id of ["scout", "inky", "closer"] as const) {
      const html = renderToStaticMarkup(
        <AgentTeamRoster orgSlug="workoptional" orgName="WorkOptional" selectedAgentId={id} />,
      )
      expect(html).not.toContain("Channels (")
      expect(html).not.toContain('id="agent-tab-channels"')
    }
  })

  it("tracks channel edits in dirty state and Diff inspector", () => {
    const coco = createInitialStudioAgents().find((a) => a.templateKey === "coco")!
    const base = cloneVersionConfig(getActiveConfig(coco)!)
    const edited = cloneVersionConfig(base)
    edited.channels = edited.channels!.map((ch) =>
      ch.kind === "telegram" ? { ...ch, enabled: true, replyMode: "ask_go" } : ch,
    )

    expect(areVersionConfigsEqual(base, edited)).toBe(false)
    const diff = computeConfigDiff(base, edited)
    expect(diff.hasChanges).toBe(true)
    expect(diff.channelsChanged).toBe(true)
    expect(diff.channelChanges).toEqual([
      { kind: "telegram", summary: "enabled, reply mode -> ask_go" },
    ])

    const diffHtml = renderToStaticMarkup(
      <AgentTeamRoster
        orgSlug="workoptional"
        orgName="WorkOptional"
        selectedAgentId="coco"
        initialInspectorTab="diff"
        initialDraftOverride={{ channels: edited.channels }}
      />,
    )
    expect(diffHtml).toContain('data-testid="agent-unsaved-badge"')
    expect(diffHtml).toContain('data-testid="diff-channels-section"')
    expect(diffHtml).toContain("telegram")
  })

  it("refines Cleo for lead scoring, prospect credibility research, and Ask (GO) closing + seeds Coco mixed Brain visibility", () => {
    const agents = createInitialStudioAgents()
    const cleo = agents.find((a) => a.templateKey === "closer")!
    const cleoCfg = getActiveConfig(cleo)!

    expect(cleoCfg.description.toLowerCase()).toContain("scores incoming leads")
    expect(cleoCfg.description.toLowerCase()).toContain("credibility")
    expect(cleoCfg.instructions).toContain("Ask (GO)")
    expect(cleoCfg.tools.find((t) => t.id === "facebook.messenger")?.permission).toBe("ask")

    const coco = agents.find((a) => a.templateKey === "coco")!
    const cocoCfg = getActiveConfig(coco)!
    const docVisibilities = new Set(cocoCfg.brain.knowledge.map((d) => d.visibility))
    expect(docVisibilities.has("public")).toBe(true)
    expect(docVisibilities.has("channel")).toBe(true)
    expect(docVisibilities.has("internal")).toBe(true)

    const cocoBrainHtml = renderToStaticMarkup(
      <AgentTeamRoster
        orgSlug="workoptional"
        orgName="WorkOptional"
        selectedAgentId="coco"
        initialDetailTab="brain"
        initialBrainSubTab="files"
      />,
    )
    expect(cocoBrainHtml).toContain("Daily digest")
    expect(cocoBrainHtml).toContain("Paused")
    expect(cocoBrainHtml).toContain("Nothing is saved to Brain without your approval.")
    expect(cocoBrainHtml).toContain("Public · All channels")
    expect(cocoBrainHtml).toContain("Channel · Website")
    expect(cocoBrainHtml).toContain("Channel · Email")
    expect(cocoBrainHtml).toContain("Internal only")
  })
})
