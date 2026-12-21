import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/auth", () => ({ useSession: () => ({ user: null }) }))
vi.mock("@/lib/data/client", () => ({ getClient: () => null }))
vi.mock("../assistant/profile", () => ({ Welcome: () => null, ProfileDialog: () => null }))

import { SKILL_LIBRARY } from "../../lib/agent-config"
import { FIXED_AGENT_TEAM } from "../shell/agent-team"
import { AgentSkillsEditor } from "./agent-skills-editor"
import { cloneVersionConfig, createInitialStudioAgents, getActiveConfig } from "./agent-studio-seed"
import { AgentTeamRoster } from "./agent-team-roster"
import { AgentToolsEditor, resolveStudioToolMeta } from "./agent-tools-editor"
import { areVersionConfigsEqual, computeConfigDiff } from "./agent-version-diff"

const EMOJI_RE = /\p{Extended_Pictographic}/u

describe("AgentToolsEditor & AgentSkillsEditor", () => {
  it("renders policy precedence, grouped tools, GO approval badge, and Allow caution on publish tools", () => {
    const inky = createInitialStudioAgents().find((a) => a.templateKey === "inky")!
    const config = cloneVersionConfig(getActiveConfig(inky)!)

    const defaultHtml = renderToStaticMarkup(
      <AgentToolsEditor tools={config.tools} onChangeTools={() => {}} />,
    )
    expect(defaultHtml).toContain("Default: Deny · Precedence: Deny &gt; Ask (GO) &gt; Allow")
    expect(defaultHtml).toContain("MCP &amp; Composio OAuth connectors")
    expect(defaultHtml).toContain("web.search")
    expect(defaultHtml).toContain("brain.search")
    expect(defaultHtml).toContain("media.generate")
    expect(defaultHtml).toContain('data-testid="tool-async-media.generate"')
    expect(defaultHtml).toContain("Async job")
    expect(defaultHtml).toContain("content.publish")
    expect(defaultHtml).toContain("GO approval")
    expect(defaultHtml).not.toContain('data-testid="tool-caution-content.publish"')
    expect(EMOJI_RE.test(defaultHtml)).toBe(false)

    // Switching publish tool to Allow triggers gentle caution warning
    const riskyTools = config.tools.map((t) =>
      t.id === "content.publish" ? { ...t, permission: "allow" as const } : t,
    )
    const riskyHtml = renderToStaticMarkup(
      <AgentToolsEditor tools={riskyTools} onChangeTools={() => {}} />,
    )
    expect(riskyHtml).toContain('data-testid="tool-caution-content.publish"')
    expect(riskyHtml).toContain("bypasses human GO approval")
  })

  it("renders attached SKILL_LIBRARY skills with instructions-only note, SKILL.md preview button, and enable switches", () => {
    const inky = createInitialStudioAgents().find((a) => a.templateKey === "inky")!
    const config = cloneVersionConfig(getActiveConfig(inky)!)

    const html = renderToStaticMarkup(
      <AgentSkillsEditor skills={config.skills} onChangeSkills={() => {}} />,
    )
    expect(html).toContain("Skills provide instructions only and never grant tool permissions.")
    expect(html).toContain("Add skill")
    expect(html).toContain("SKILL.md")
    expect(html).toContain("human-voice")
    expect(html).toContain("landing-page")
    expect(EMOJI_RE.test(html)).toBe(false)
  })
})

describe("Extended Diff — Brain, Tools, and Skills Tracking", () => {
  it("detects Brain, Tools, and Skills mutations cleanly in areVersionConfigsEqual and computeConfigDiff", () => {
    const inky = createInitialStudioAgents().find((a) => a.templateKey === "inky")!
    const base = cloneVersionConfig(getActiveConfig(inky)!)
    const edited = cloneVersionConfig(base)

    expect(areVersionConfigsEqual(base, edited)).toBe(true)

    edited.brain.useCompanyBrain = false
    edited.brain.learningMode = "paused"
    edited.brain.learnedMemory.push({
      id: "new-rule",
      rule: "Keep headlines concise.",
      source: "Manual",
      learnedAt: "2026-12-17T00:00:00Z",
      enabled: true,
    })
    edited.tools = [
      ...edited.tools.map((t) => (t.id === "web.search" ? { ...t, permission: "deny" as const } : t)),
      { id: "web.read", permission: "allow" },
    ]
    edited.skills = edited.skills.map((s) => (s.id === "human-voice" ? { ...s, enabled: false } : s))

    expect(areVersionConfigsEqual(base, edited)).toBe(false)

    const diff = computeConfigDiff(base, edited)
    expect(diff.hasChanges).toBe(true)
    expect(diff.brainChanged).toBe(true)
    expect(diff.brainChanges.some((c) => c.includes("Company Brain"))).toBe(true)
    expect(diff.brainChanges.some((c) => c.includes("+1 memory rule"))).toBe(true)

    expect(diff.toolsChanged).toBe(true)
    expect(diff.toolChanges).toEqual(
      expect.arrayContaining([
        { id: "web.search", kind: "permission", before: "allow", after: "deny" },
        { id: "web.read", kind: "added", after: "allow" },
      ]),
    )

    expect(diff.skillsChanged).toBe(true)
    expect(diff.skillChanges).toEqual([
      { id: "human-voice", kind: "toggled", before: "enabled", after: "disabled" },
    ])
  })
})

describe("All 8 Fixed Specialists Rollout", () => {
  it("configures all 8 fixed agents with valid skills, safe publish permissions, and full 5-tab Studio UI", () => {
    const agents = createInitialStudioAgents()
    const skillIds = new Set(SKILL_LIBRARY.map((s) => s.id))

    expect(agents).toHaveLength(8)
    for (const member of FIXED_AGENT_TEAM) {
      const agent = agents.find((a) => a.templateKey === member.id)!
      expect(agent.configured).toBe(true)
      expect(agent.currentVersion).toBe(1)
      expect(agent.versions).toHaveLength(1)
      expect(agent.versions[0]?.stage).toBe("published")

      const config = getActiveConfig(agent)!
      expect(config.description.length).toBeGreaterThan(25)
      expect(config.instructions.length).toBeGreaterThan(40)
      expect(config.guardrails.maxConcurrentRuns).toBe(5)
      expect(config.tools.length).toBeGreaterThanOrEqual(3)
      expect(config.tools.length).toBeLessThanOrEqual(5)
      for (const tool of config.tools) {
        const meta = resolveStudioToolMeta(tool.id)
        if (meta.risk === "publish") {
          expect(tool.permission).toBe("ask")
        }
      }
      expect(config.skills.length).toBeGreaterThan(0)
      for (const skill of config.skills) {
        expect(skillIds.has(skill.id)).toBe(true)
      }

      // Every single agent renders the full 5-tab Studio cleanly with zero emojis
      const detailHtml = renderToStaticMarkup(
        <AgentTeamRoster orgSlug="workoptional" orgName="WorkOptional" selectedAgentId={member.id} />,
      )
      expect(detailHtml).toContain('data-testid="company-agent-detail"')
      expect(detailHtml).toContain("Overview")
      expect(detailHtml).toContain("Tools (")
      expect(detailHtml).toContain("Skills (")
      expect(detailHtml).toContain("Workflows (0)")
      expect(detailHtml).not.toContain('data-testid="agent-unconfigured-notice"')
      expect(EMOJI_RE.test(detailHtml)).toBe(false)
    }
  })
})
