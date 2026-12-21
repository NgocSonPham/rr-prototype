import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("../assistant/state", () => ({ useAssistant: () => null }))

import type { Company } from "../../lib/entry-path"
import {
  getCampaignDetail,
  getProjectCampaignsState,
  pushTrendPostToCampaign,
  resetCampaignDetailStore,
  resetProjectCampaignsStore,
} from "../../lib/project-os/index"
import {
  CREATOR_SKILLS_REGISTRY,
  getWorkflowsState,
  resetWorkflowsStore,
  SEEDED_TREND_FACTORY_PACK,
  TREND_FACTORY_WORKFLOW,
} from "../../lib/workflows/index"
import { TrendContentPackView } from "./trend-content-pack-view"
import { WorkflowStudio } from "./workflow-studio"

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u
const COST_RE = /\$\s*\d/

const ORG_ADMIN: Company = {
  id: "org-wo",
  slug: "workoptional",
  name: "WorkOptional",
  canCreate: true,
  projects: [
    {
      id: "proj-book-2",
      slug: "book-2-ai-age",
      name: "Book 2: The Ten Commandments for the AI Age",
      role: "owner",
      active: true,
    },
  ],
}

afterEach(() => {
  resetWorkflowsStore(ORG_ADMIN.slug)
  resetProjectCampaignsStore(ORG_ADMIN.slug, "proj-book-2")
  resetCampaignDetailStore(ORG_ADMIN.slug, "proj-book-2")
})

describe("Slice 8: Interactive Zoom/Pan Canvas + Creator Skills + 20-Post Trend Factory", () => {
  it("renders interactive horizontal workflow canvas with zoom/pan controls dock, Fit, layout toggle, minimap, and Creator Skills inspector", () => {
    const state = getWorkflowsState(ORG_ADMIN.slug)
    const trendWf = state.workflows.find((w) => w.id === TREND_FACTORY_WORKFLOW.id)
    expect(trendWf).toBeTruthy()

    const html = renderToStaticMarkup(
      <WorkflowStudio
        org={ORG_ADMIN}
        workflow={trendWf!}
        canAdmin
        expiredConnectorIds={[]}
        initialTab="canvas"
        onBack={() => {}}
        onSelectWorkflow={() => {}}
      />,
    )

    // Interactive horizontal canvas + controls dock + minimap
    expect(html).toContain('data-testid="workflow-flow-canvas"')
    expect(html).toContain('data-layout-direction="horizontal"')
    expect(html).toContain('data-testid="workflow-canvas-viewport"')
    expect(html).toContain('data-testid="workflow-canvas-world"')
    expect(html).toContain('data-testid="canvas-controls-dock"')
    expect(html).toContain('data-testid="canvas-zoom-out"')
    expect(html).toContain('data-testid="canvas-zoom-reset"')
    expect(html).toContain('data-testid="canvas-zoom-in"')
    expect(html).toContain('data-testid="canvas-fit-btn"')
    expect(html).toContain('data-testid="canvas-layout-toggle"')
    expect(html).toContain('data-testid="canvas-tidy-btn"')
    expect(html).toContain('data-testid="canvas-minimap"')
    expect(html).toContain("Horizontal (L -&gt; R)")

    // Flagship 20-Post Creator Pack tab & header shortcut
    expect(html).toContain('data-testid="studio-tab-pack"')
    expect(html).toContain('data-testid="open-trend-pack-btn"')
    expect(html).toContain("20-Post Creator Pack")

    // Creator Skills (SKILL.md) + Media Generation Tool inside Node Inspector
    expect(html).toContain("Creator Skills (SKILL.md)")
    expect(html).toContain("AI Trend-to-Product Bridge")
    expect(html).toContain("Prompt Rules")
    expect(html).toContain("Anti-Slop Checks")
    expect(html).toContain("Sample Output Pattern")
    expect(html).toContain('data-testid="inspector-media-tool-select"')
    expect(html).toContain("OpenAI Image Studio (gpt-image-2.6-flare / sunburst)")
    expect(html).toContain('data-testid="media-readiness-badge"')

    expect(EMOJI_RE.test(html)).toBe(false)
    expect(COST_RE.test(html)).toBe(false)
  })

  it("renders TrendContentPackView defaulting to Platform Preview with real WorkOptional assets and supports Copy & Visual Studio", () => {
    // Default right pane = Platform Preview showing real WorkOptional photography
    const previewHtml = renderToStaticMarkup(
      <TrendContentPackView
        org={ORG_ADMIN}
        canAdmin
        activeSkillIds={CREATOR_SKILLS_REGISTRY.map((s) => s.id)}
      />,
    )

    expect(previewHtml).toContain('data-testid="trend-content-pack-view"')
    expect(previewHtml).toContain('data-testid="trend-compact-toolbar"')
    expect(previewHtml).toContain('data-testid="trend-focus-topic-input"')
    expect(previewHtml).toContain('data-testid="run-live-trend-factory-btn"')
    expect(previewHtml).toContain("Run Live Factory")
    expect(previewHtml).toContain('data-testid="manage-trend-sources-btn"')
    expect(previewHtml).not.toContain('data-testid="trend-radar-strip"')

    // Single never-wrapping left pane row: Search + Filter Popover + Sort Popover
    expect(previewHtml).toContain('data-testid="trend-list-controls"')
    expect(previewHtml).toContain('data-testid="trend-posts-search"')
    expect(previewHtml).toContain('data-testid="trend-posts-filter-trigger"')
    expect(previewHtml).toContain('data-testid="trend-posts-sort-trigger"')

    // Default right pane renders PlatformPostPreview with real WorkOptional photography
    expect(previewHtml).toContain('data-testid="platform-post-preview"')
    expect(previewHtml).toContain("/demo/workoptional/wo-campaign-01-inside-woagentos.jpg")
    expect(previewHtml).toContain('data-testid="inspector-qa-score"')
    expect(previewHtml).toContain('data-testid="presentation-qa-score"')
    expect(previewHtml).toContain('data-testid="approve-trend-post-btn"')
    expect(previewHtml).toContain('data-testid="push-trend-post-campaign-btn"')
    expect(previewHtml).toContain("Push to Campaign Outputs")

    // Studio view renders Attached WorkOptional Studio Asset, Pick from Brand Assets, and Dual-Engine Remotion Renderer
    const studioHtml = renderToStaticMarkup(
      <TrendContentPackView
        org={ORG_ADMIN}
        canAdmin
        initialInspectorView="studio"
        activeSkillIds={CREATOR_SKILLS_REGISTRY.map((s) => s.id)}
      />,
    )
    expect(studioHtml).toContain('data-testid="trend-visual-studio"')
    expect(studioHtml).toContain('data-testid="studio-active-brand-asset"')
    expect(studioHtml).toContain('data-testid="studio-brand-asset-picker"')
    expect(studioHtml).toContain('data-testid="visual-mode-code_render"')
    expect(studioHtml).toContain('data-testid="visual-mode-ai_reference"')
    expect(studioHtml).toContain('data-testid="visual-mode-hybrid_composite"')
    expect(studioHtml).toContain('data-testid="remotion-brand-renderer"')
    expect(studioHtml).toContain('data-testid="shot-recipe-switcher"')

    expect(EMOJI_RE.test(previewHtml)).toBe(false)
    expect(COST_RE.test(previewHtml)).toBe(false)
    expect(EMOJI_RE.test(studioHtml)).toBe(false)
    expect(COST_RE.test(studioHtml)).toBe(false)
  })

  it("pushes a generated trend post into camp-daily-ai-trend-posts (Goal: 5 posts/day) and increments campaign counts", () => {
    const { campaigns } = getProjectCampaignsState(ORG_ADMIN.slug, "proj-book-2")
    const target = campaigns.find((c) => c.id === "camp-daily-ai-trend-posts")
    expect(target).toBeTruthy()
    expect(target!.name).toBe("Book 2 Daily AI Trend & 5-Post Content Engine")

    const before = getCampaignDetail(ORG_ADMIN.slug, "proj-book-2", "camp-daily-ai-trend-posts")
    expect(before).not.toBeNull()
    expect(before!.goals[0]).toMatchObject({
      title: "Daily Published Trend Posts",
      current: 3,
      target: 5,
      unit: "posts/day",
    })
    const initialCount = before!.deliverables.length

    const post = SEEDED_TREND_FACTORY_PACK.posts[0]!
    const created = pushTrendPostToCampaign(
      ORG_ADMIN.slug,
      "proj-book-2",
      "camp-daily-ai-trend-posts",
      {
        ...post,
        generatedImageUrl: "data:image/png;base64,iVBORw0KGgo=",
      },
      "Sonny",
    )
    expect(created).not.toBeNull()
    expect(created!.status).toBe("waiting_go")
    expect(created!.artifact.kind).toBe("image")
    if (created!.artifact.kind === "image") {
      expect(created!.artifact.previewUrl).toBe("data:image/png;base64,iVBORw0KGgo=")
    }

    const after = getCampaignDetail(ORG_ADMIN.slug, "proj-book-2", "camp-daily-ai-trend-posts")
    expect(after!.deliverables).toHaveLength(initialCount + 1)
    expect(after!.deliverables[0]!.title).toBe(post.title)
  })
})
