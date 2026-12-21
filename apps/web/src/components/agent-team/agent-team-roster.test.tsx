import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/auth", () => ({ useSession: () => ({ user: null }) }))
vi.mock("@/lib/data/client", () => ({ IS_MOCK: true, getClient: () => null }))
vi.mock("../assistant/profile", () => ({ Welcome: () => null, ProfileDialog: () => null }))

import { SKILL_LIBRARY } from "../../lib/agent-config"
import { AssistantContext } from "../assistant/state"
import { FIXED_AGENT_TEAM } from "../shell/agent-team"
import {
  AgentDetailTabs,
  buildDetailTabs,
  UnconfiguredAgentNotice,
  UnsavedChangesDialog,
} from "./agent-detail-view"
import {
  createInitialStudioAgents,
  getActiveConfig,
  loadStudioAgents,
  PILOT_AGENT_ID,
  resetStudioAgents,
  saveStudioAgents,
  storageKeyForOrg,
} from "./agent-studio-seed"
import {
  AgentTeamRoster,
  filterStudioAgents,
  PersonalAssistantRow,
} from "./agent-team-roster"

const EMOJI_RE = /\p{Extended_Pictographic}/u

function findElements(
  node: React.ReactNode,
  predicate: (el: React.ReactElement<Record<string, unknown>>) => boolean,
): Array<React.ReactElement<Record<string, unknown>>> {
  const results: Array<React.ReactElement<Record<string, unknown>>> = []
  const visit = (current: React.ReactNode) => {
    if (Array.isArray(current)) {
      for (const child of current) visit(child)
      return
    }
    if (!React.isValidElement<Record<string, unknown>>(current)) return
    if (predicate(current)) results.push(current)
    if (current.props && "children" in current.props) {
      visit(current.props.children as React.ReactNode)
    }
  }
  visit(node)
  return results
}

afterEach(() => {
  vi.unstubAllGlobals()
  resetStudioAgents("workoptional")
  resetStudioAgents("broken")
})

describe("Agent Studio Data Foundation & 8-Agent Rollout Seed", () => {
  it("seeds all 8 canonical fixed agents with v1 Published configs and rich Inky pilot metadata", () => {
    const agents = createInitialStudioAgents()
    expect(agents).toHaveLength(8)
    expect(agents.map((a) => a.templateKey)).toEqual(FIXED_AGENT_TEAM.map((a) => a.id))

    const libraryIds = new Set(SKILL_LIBRARY.map((s) => s.id))
    for (const agent of agents) {
      expect(agent.configured).toBe(true)
      expect(agent.currentVersion).toBe(1)
      expect(agent.activeRuns).toBe(0)
      expect(agent.versions).toHaveLength(1)
      expect(agent.versions[0]?.stage).toBe("published")

      const cfg = getActiveConfig(agent)!
      expect(cfg.description.length).toBeGreaterThan(20)
      expect(cfg.description.length).toBeLessThanOrEqual(1024)
      expect(cfg.instructions.length).toBeGreaterThan(40)
      expect(cfg.instructions.length).toBeLessThanOrEqual(16000)
      expect(cfg.model).toBeNull()
      expect(cfg.guardrails.maxConcurrentRuns).toBe(5)
      expect(cfg.brain.useCompanyBrain).toBe(true)
      for (const skill of cfg.skills) {
        expect(libraryIds.has(skill.id)).toBe(true)
      }
    }

    const inky = agents.find((a) => a.templateKey === PILOT_AGENT_ID)!
    const inkyCfg = getActiveConfig(inky)!
    expect(inkyCfg.brain.learningMode).toBe("daily_digest")
    expect(inkyCfg.brain.knowledge).toHaveLength(2)
    expect(inkyCfg.brain.pendingLessons).toHaveLength(2)
    expect(inkyCfg.tools).toEqual([
      { id: "web.search", permission: "allow", execution: "sync" },
      { id: "brain.search", permission: "allow", execution: "sync" },
      { id: "media.generate", permission: "allow", execution: "async" },
      { id: "content.publish", permission: "ask", execution: "sync" },
    ])
  })

  it("persists and reloads studio state safely per orgSlug and upgrades legacy empty slots cleanly", () => {
    expect(loadStudioAgents("workoptional")).toHaveLength(8)

    const store = new Map<string, string>()
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => store.set(key, value),
        removeItem: (key: string) => store.delete(key),
      },
    })

    const initial = createInitialStudioAgents()
    const updated = initial.map((a) => (a.templateKey === "closer" ? { ...a, archived: true } : a))
    saveStudioAgents("workoptional", updated)

    expect(store.has(storageKeyForOrg("workoptional"))).toBe(true)
    const reloaded = loadStudioAgents("workoptional")
    expect(reloaded.find((a) => a.templateKey === "closer")?.archived).toBe(true)
    expect(reloaded.find((a) => a.templateKey === "inky")?.configured).toBe(true)

    // Legacy Slice 1/2 saved slots with empty versions auto-hydrate to v1 Published
    const legacy = initial.map((a) =>
      a.templateKey === "scout" ? { ...a, configured: false, currentVersion: null, versions: [] } : a,
    )
    saveStudioAgents("workoptional", legacy)
    const upgraded = loadStudioAgents("workoptional")
    expect(upgraded.find((a) => a.templateKey === "scout")?.configured).toBe(true)
    expect(upgraded.find((a) => a.templateKey === "scout")?.versions).toHaveLength(1)

    // Corrupt JSON never throws and falls back cleanly.
    store.set(storageKeyForOrg("broken"), "{not-valid-json")
    expect(loadStudioAgents("broken")).toHaveLength(8)
  })
})

describe("AgentTeamRoster — Roster View", () => {
  it("renders all 8 configured agents with SVG mascots, NO + New agent, NO Teams tab, NO emojis", () => {
    const html = renderToStaticMarkup(
      <AgentTeamRoster orgSlug="workoptional" orgName="WorkOptional" />,
    )

    expect(html).toContain('data-testid="company-agent-team"')
    expect(html).toContain("md:h-[61px]")
    expect(html).toContain("Agent Team")
    expect(html).toContain("8 company specialists shared across WorkOptional.")

    for (const member of FIXED_AGENT_TEAM) {
      expect(html).toContain(`data-testid="agent-card-${member.id}"`)
      expect(html).toContain(member.name)
      expect(html).toContain(member.shortRole)
    }

    // All 8 SVG mascots + Portrait SVG are rendered.
    const mascotSvgs = html.match(/viewBox="0 0 64 64"/g) ?? []
    expect(mascotSvgs).toHaveLength(8)
    expect(html).toContain('viewBox="0 0 120 120"')

    expect(html).toContain("v1 Published")
    expect(html).toContain("Open studio")
    expect(html).toContain("Brain · 4 tools · 10 skills")
    expect(html).toContain("Idle")

    // V1 exclusions & aesthetic guardrails.
    expect(html).not.toMatch(/\+\s*New agent/i)
    expect(html).not.toContain(">Teams<")
    expect(EMOJI_RE.test(html)).toBe(false)
  })

  it("filters by name and role, renders Clear search empty state, and supports Active/Archived tabs", () => {
    const agents = createInitialStudioAgents()
    expect(filterStudioAgents(agents, "inky", "active").map((a) => a.templateKey)).toEqual(["inky"])
    expect(filterStudioAgents(agents, "brand", "active").map((a) => a.templateKey)).toEqual(["ollie", "inky"])
    expect(filterStudioAgents(agents, "closer", "active").map((a) => a.templateKey)).toEqual(["closer"])
    expect(filterStudioAgents(agents, "", "archived")).toHaveLength(0)

    const withArchived = agents.map((a) => (a.templateKey === "zip" ? { ...a, archived: true } : a))
    expect(filterStudioAgents(withArchived, "", "active")).toHaveLength(7)
    expect(filterStudioAgents(withArchived, "", "archived").map((a) => a.templateKey)).toEqual(["zip"])

    const emptySearchHtml = renderToStaticMarkup(
      <AgentTeamRoster orgSlug="workoptional" orgName="WorkOptional" initialSearch="nonexistent-role" />,
    )
    expect(emptySearchHtml).toContain('data-testid="agent-roster-empty"')
    expect(emptySearchHtml).toContain("Clear search")
    expect(emptySearchHtml).toContain('aria-label="Clear search"')

    const emptyArchivedHtml = renderToStaticMarkup(
      <AgentTeamRoster orgSlug="workoptional" orgName="WorkOptional" initialStatusFilter="archived" />,
    )
    expect(emptyArchivedHtml).toContain("No archived agents.")
  })

  it("renders real Personal Assistant name from AssistantContext and triggers edit(true) on Profile click", () => {
    const edit = vi.fn()
    const onOpenChat = vi.fn()
    const mockAssistant = {
      data: {
        profile: { name: "Ikigai", avatar: 2, bio: "Partner", revision: 1 },
        threads: [],
        selected: null,
        total: 0,
      },
      edit,
    } as unknown as React.ContextType<typeof AssistantContext>

    const html = renderToStaticMarkup(
      <AssistantContext.Provider value={mockAssistant}>
        <AgentTeamRoster orgSlug="workoptional" orgName="WorkOptional" />
      </AssistantContext.Provider>,
    )
    expect(html).toContain('data-testid="personal-assistant-row"')
    expect(html).toContain("Ikigai")
    expect(html).toContain("Private across Company and Projects")
    expect(html).toContain("Profile")
    expect(html).toContain("Open chat")

    const rowTree = PersonalAssistantRow({
      name: "Ikigai",
      avatarIndex: 2,
      orgSlug: "workoptional",
      onEditProfile: () => edit(true),
      onOpenChat,
    })
    const profileBtn = findElements(
      rowTree,
      (el) => el.type === "button" && String(el.props.children).includes("Profile"),
    )[0]
    expect(profileBtn).toBeDefined()
    ;(profileBtn!.props.onClick as () => void)()
    expect(edit).toHaveBeenCalledWith(true)

    const chatLink = findElements(
      rowTree,
      (el) => el.type === "a" && el.props.href === "/workoptional",
    )[0]
    expect(chatLink).toBeDefined()
    ;(chatLink!.props.onClick as (e: { preventDefault: () => void }) => void)({ preventDefault: vi.fn() })
    expect(onOpenChat).toHaveBeenCalledTimes(1)
  })
})

describe("AgentTeamRoster — Full 5-Tab Studio Detail View", () => {
  it("renders Inky Detail view across all 5 tabs with inline Back button, interactive editors, and zero emojis", () => {
    const tabs = ["overview", "brain", "tools", "skills", "workflows"] as const

    for (const tab of tabs) {
      const html = renderToStaticMarkup(
        <AgentTeamRoster
          orgSlug="workoptional"
          orgName="WorkOptional"
          selectedAgentId="inky"
          initialDetailTab={tab}
        />,
      )
      expect(html).toContain('data-testid="company-agent-detail"')
      expect(html).toContain('aria-label="Back to Agent Team"')
      expect(html).toContain("Inky")
      expect(html).toContain("Current v1")
      expect(html).toContain("View runs")
      expect(html).toContain("Up to 5 parallel runs")
      expect(html).toContain("Reads Company Brain")
      expect(html).toContain("Overview")
      expect(html).toContain("Brain (2)")
      expect(html).toContain("Tools (4)")
      expect(html).toContain("Skills (10)")
      expect(html).toContain("Workflows (0)")
      expect(EMOJI_RE.test(html)).toBe(false)

      if (tab === "overview") {
        expect(html).toContain('aria-label="Description"')
        expect(html).toContain('aria-label="Instructions"')
        expect(html).toContain('aria-label="Model"')
        expect(html).toContain("Workspace Default · DeepSeek V4.1")
        expect(html).toContain('data-testid="agent-inspector-panel"')
      } else if (tab === "brain") {
        expect(html).toContain('data-testid="brain-needs-review"')
        expect(html).toContain("Compact brain")
        expect(html).toContain('data-testid="brain-test-recall"')
      } else if (tab === "tools") {
        expect(html).toContain("web.search")
        expect(html).toContain("content.publish")
        expect(html).toContain("GO approval")
      } else if (tab === "skills") {
        expect(html).toContain("human-voice")
        expect(html).toContain("SKILL.md")
      } else if (tab === "workflows") {
        expect(html).toContain("No workflows pin Inky yet")
        expect(html).toContain("/workoptional?section=workflows")
      }
    }

    const inky = createInitialStudioAgents().find((a) => a.templateKey === "inky")!
    const onTabChange = vi.fn()
    const tabTree = AgentDetailTabs({
      tabs: buildDetailTabs(getActiveConfig(inky)!),
      activeTab: "overview",
      onTabChange,
    })
    const toolsTab = findElements(tabTree, (el) => el.type === "button" && el.props.id === "agent-tab-tools")[0]
    expect(toolsTab).toBeDefined()
    ;(toolsTab!.props.onClick as () => void)()
    expect(onTabChange).toHaveBeenCalledWith("tools")
  })

  it("shows Unsaved changes badge, Discard/Save draft CTAs, and live Diff when dirty", () => {
    const html = renderToStaticMarkup(
      <AgentTeamRoster
        orgSlug="workoptional"
        orgName="WorkOptional"
        selectedAgentId="inky"
        initialInspectorTab="diff"
        initialDraftOverride={{
          description: "Sharper launch copywriter description.",
        }}
      />,
    )

    expect(html).toContain('data-testid="agent-unsaved-badge"')
    expect(html).toContain("Unsaved changes")
    expect(html).toContain("Discard")
    expect(html).toContain("Save draft (v2)")
    expect(html).toContain('data-testid="inspector-diff"')
    expect(html).toContain("Sharper launch copywriter description.")
    expect(EMOJI_RE.test(html)).toBe(false)
  })

  it("renders Summary inspector tab cleanly and UnsavedChangesDialog + UnconfiguredAgentNotice wire callbacks", () => {
    const summaryHtml = renderToStaticMarkup(
      <AgentTeamRoster
        orgSlug="workoptional"
        orgName="WorkOptional"
        selectedAgentId="inky"
        initialInspectorTab="summary"
      />,
    )
    expect(summaryHtml).toContain('data-testid="inspector-summary"')
    expect(summaryHtml).toContain("10000000-0000-4000-8000-000000000004")
    expect(summaryHtml).toContain("Active runs stay pinned")

    const onSave = vi.fn()
    const onDiscard = vi.fn()
    const onStay = vi.fn()
    const dialogTree = UnsavedChangesDialog({
      nextDraftVersion: 2,
      onSaveAndContinue: onSave,
      onDiscardAndContinue: onDiscard,
      onStay,
    })
    const buttons = findElements(dialogTree, (el) => el.type === "button")
    expect(buttons).toHaveLength(3)
    ;(buttons.find((b) => b.props.children === "Stay")!.props.onClick as () => void)()
    ;(buttons.find((b) => b.props.children === "Discard changes")!.props.onClick as () => void)()
    ;(buttons.find((b) => b.props.children === "Save draft")!.props.onClick as () => void)()
    expect(onStay).toHaveBeenCalledTimes(1)
    expect(onDiscard).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledTimes(1)

    const onSelectAgent = vi.fn()
    const syntheticUnconfigured = {
      ...createInitialStudioAgents().find((a) => a.templateKey === "closer")!,
      configured: false,
      currentVersion: null,
      versions: [],
    }
    const noticeTree = UnconfiguredAgentNotice({
      agent: syntheticUnconfigured,
      orgSlug: "workoptional",
      orgName: "WorkOptional",
      onSelectAgent,
    })
    const pilotLink = findElements(noticeTree, (el) => el.type === "a")[0]
    expect(pilotLink).toBeDefined()
    ;(pilotLink!.props.onClick as (e: { preventDefault: () => void }) => void)({ preventDefault: vi.fn() })
    expect(onSelectAgent).toHaveBeenCalledWith("inky")
  })
})
