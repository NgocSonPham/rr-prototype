import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { SEEDED_TREND_FACTORY_POSTS } from "../../lib/workflows/index"
import { PlatformPostPreview } from "./platform-post-preview"
import { ReferenceAssetPicker } from "./reference-asset-picker"
import {
  buildBrandPosterSvg,
  buildRemotionTsxSource,
  RemotionBrandRenderer,
} from "./remotion-brand-renderer"
import { TrendSourcesManager } from "./trend-sources-manager"

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u
const COST_RE = /\$\s*\d/

describe("Slice 8B UI: RemotionBrandRenderer, ReferenceAssetPicker, PlatformPostPreview, TrendSourcesManager", () => {
  it("renders Shotcraft Remotion Brand Canvas, interactive recipe switcher, 4-keyframe QA strip, dynamic brand theme, Azure TTS toggle, and TSX export", () => {
    const reelPost = SEEDED_TREND_FACTORY_POSTS.find((p) => p.format === "video_9x16")!
    const svg = buildBrandPosterSvg(reelPost)
    expect(svg).toContain("#0B1220")
    expect(svg).toContain("#DC2626")
    expect(svg).toContain("WorkOptional")

    // Custom Company Brand Kit theme override
    const customSvg = buildBrandPosterSvg(SEEDED_TREND_FACTORY_POSTS[0]!, {
      recipeOverride: "book_launch_3d",
      brandTheme: {
        companyName: "Acme Advisory",
        websiteDomain: "acme.example",
        primaryBg: "#1B2A4A",
        secondaryAccent: "#5099C9",
      },
    })
    expect(customSvg).toContain("#1B2A4A")
    expect(customSvg).toContain("#5099C9")
    expect(customSvg).toContain("Acme Advisory")
    expect(customSvg).toContain("acme.example")
    expect(customSvg).toContain('data-recipe="book_launch_3d"')

    const tsx = buildRemotionTsxSource(reelPost, { includeAudioTrack: true })
    expect(tsx).toContain('from "remotion"')
    expect(tsx).toContain("spring(")
    expect(tsx).toContain("<Sequence")
    expect(tsx).toContain("<Audio")

    const reelHtml = renderToStaticMarkup(
      <RemotionBrandRenderer
        post={reelPost}
        mode="code_render"
        brandTheme={{ primaryBg: "#1B2A4A", secondaryAccent: "#5099C9" }}
      />,
    )
    expect(reelHtml).toContain('data-testid="remotion-brand-renderer"')
    expect(reelHtml).toContain('data-shot-recipe="motion_reel_9x16"')
    expect(reelHtml).toContain('data-testid="shot-recipe-switcher"')
    expect(reelHtml).toContain('data-testid="shot-recipe-contrast_split"')
    expect(reelHtml).toContain('data-testid="shot-recipe-book_launch_3d"')
    expect(reelHtml).toContain('data-testid="shot-recipe-framework_steps"')
    expect(reelHtml).toContain('data-testid="shot-recipe-metric_slam"')
    expect(reelHtml).toContain('data-testid="shot-recipe-motion_reel_9x16"')
    expect(reelHtml).toContain('data-testid="remotion-motion-controls"')
    expect(reelHtml).toContain('data-testid="remotion-voiceover-toggle"')
    expect(reelHtml).toContain("Voiceover (Azure TTS)")
    expect(reelHtml).toContain('data-testid="shotcraft-keyframe-strip"')
    expect(reelHtml).toContain('data-testid="shotcraft-keyframe-0"')
    expect(reelHtml).toContain('data-testid="shotcraft-keyframe-1"')
    expect(reelHtml).toContain('data-testid="shotcraft-keyframe-2"')
    expect(reelHtml).toContain('data-testid="shotcraft-keyframe-3"')
    expect(reelHtml).toContain('data-testid="reel-active-scene-img"')
    expect(reelHtml).toContain("/demo/workoptional/book2-moonlit-launch.jpg")
    expect(reelHtml).toContain("/demo/workoptional/logo-wave.png")
    expect(reelHtml).toContain("0-3s HOOK")
    expect(reelHtml).toContain("48-55s CTA")
    expect(reelHtml).toContain('data-testid="remotion-export-png-btn"')
    expect(reelHtml).toContain('data-testid="remotion-toggle-tsx-btn"')
    expect(EMOJI_RE.test(reelHtml)).toBe(false)
    expect(COST_RE.test(reelHtml)).toBe(false)

    const hybridHtml = renderToStaticMarkup(
      <RemotionBrandRenderer
        post={SEEDED_TREND_FACTORY_POSTS[3]!}
        mode="hybrid_composite"
        backgroundImageUrl="data:image/png;base64,AQID"
      />,
    )
    expect(hybridHtml).toContain('data-render-mode="hybrid_composite"')
    expect(hybridHtml).toContain("Hybrid Composite Layer")
  })

  it("renders ReferenceAssetPicker with real WorkOptional Logo, Book 2 Cover, Keynote, and Meet the Authors thumbnails", () => {
    const html = renderToStaticMarkup(
      <ReferenceAssetPicker
        selectedIds={["ref-wo-logo", "ref-book2-cover"]}
        onChange={() => {}}
      />,
    )
    expect(html).toContain('data-testid="reference-asset-picker"')
    expect(html).toContain('data-testid="ref-asset-ref-wo-logo"')
    expect(html).toContain('data-testid="ref-asset-ref-book2-cover"')
    expect(html).toContain('data-testid="ref-asset-ref-author-keynote"')
    expect(html).toContain('data-testid="ref-asset-ref-authors-meet"')
    expect(html).toContain("/demo/workoptional/logo-wave.png")
    expect(html).toContain("/demo/workoptional/book2-cover.jpg")
    expect(html).toContain("/demo/workoptional/san-keynote-aef.jpg")
    expect(html).toContain("/demo/workoptional/authors-meet.jpg")
    expect(html).toContain("2/3 attached")
    expect(EMOJI_RE.test(html)).toBe(false)

    // Every seeded post in the 20-post pack carries a real WorkOptional demo image
    expect(SEEDED_TREND_FACTORY_POSTS).toHaveLength(20)
    for (const p of SEEDED_TREND_FACTORY_POSTS) {
      expect(p.generatedImageUrl?.startsWith("/demo/workoptional/")).toBe(true)
    }
  })

  it("renders native PlatformPostPreview across all 5 platforms with Presentation QA strip and 9:16 Safe-Zone Overlay", () => {
    const platforms = ["linkedin", "facebook", "x_threads", "reels_9x16", "website"] as const
    for (const platform of platforms) {
      const post = SEEDED_TREND_FACTORY_POSTS.find((p) => p.platform === platform)!
      const html = renderToStaticMarkup(
        <PlatformPostPreview post={post} visualMode="code_render" orgName="WorkOptional" />,
      )
      expect(html).toContain('data-testid="platform-post-preview"')
      expect(html).toContain('data-testid="preview-presentation-qa-strip"')
      expect(html).toContain("Presentation QA")
      if (platform === "reels_9x16") {
        expect(html).toContain('data-testid="reels-safe-zone-toggle"')
        expect(html).toContain('data-testid="reels-safe-zone-overlay"')
      }
      expect(EMOJI_RE.test(html)).toBe(false)
      expect(COST_RE.test(html)).toBe(false)
    }
  })

  it("renders TrendSourcesManager grouped by category with Add Trend Source button", () => {
    const html = renderToStaticMarkup(
      <TrendSourcesManager orgSlug="workoptional" projectId="proj-book-2" canEdit />,
    )
    expect(html).toContain('data-testid="trend-sources-manager"')
    expect(html).toContain('data-testid="open-add-trend-source-btn"')
    expect(html).toContain("Industry Voices Watchlist")
    expect(html).toContain("r/ChatGPT &amp; r/ProgrammerHumor")
    expect(html).toContain("Needs Connector")
    expect(EMOJI_RE.test(html)).toBe(false)
    expect(COST_RE.test(html)).toBe(false)
  })
})
