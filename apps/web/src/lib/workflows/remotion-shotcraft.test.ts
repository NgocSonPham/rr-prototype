import { describe, expect, it } from "vitest"
import {
  CREATOR_SKILLS_REGISTRY,
  DEFAULT_WORKOPTIONAL_BRAND_THEME,
  SEEDED_TREND_FACTORY_POSTS,
  extractShotcraftKeyframes,
  generateShotcraftRemotionTsx,
  renderShotcraftPosterSvg,
  resolveBrandCanvasTheme,
  selectShotRecipe,
  type BrandCanvasTheme,
  type ShotRecipeId,
  type TrendFactoryPost,
} from "./index"

function makePost(overrides: Partial<TrendFactoryPost> = {}): TrendFactoryPost {
  return {
    id: "post-test-01",
    index: 1,
    platform: "linkedin",
    platformLabel: "LinkedIn",
    format: "post",
    trendId: "trend-test",
    trendTopic: "Agentic workflow overload at work",
    title: "Your AI stack is not the problem. Your workflow is.",
    hook: "Most teams add another AI tool before they write down the problem.\nThat order is why the workflow feels slower after the demo.",
    body: "One consulting team added four AI tools in a single month. Intake got slower, not faster, because nobody agreed on the first human step.\n\nThey paused, wrote the problem in one sentence, and removed two tools that week. Commandment #1 starts here: name the human problem before you compare models.",
    cta: "Write your problem sentence before your next tool demo.",
    hashtags: ["#WorkOptional", "#AIAdoption"],
    visualPrompt: "Swiss editorial poster with deep navy and crimson accent.",
    visualStyle: "Swiss Editorial Poster",
    aspectRatio: "4:5",
    skillsUsed: ["skill-anti-slop-copywriting"],
    qaScore: 96,
    qaNotes: "Verified.",
    approvalStatus: "approved",
    ...overrides,
  }
}

function attrValue(svg: string, role: string, attr: string): string | undefined {
  const tagMatch = svg.match(new RegExp(`<[^>]*data-role="${role}"[^>]*>`))
  if (!tagMatch) return undefined
  const attrMatch = tagMatch[0].match(new RegExp(`${attr}="([^"]*)"`))
  return attrMatch?.[1]
}

function countRoles(svg: string, role: string): number {
  return (svg.match(new RegExp(`data-role="${role}"`, "g")) ?? []).length
}

const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F000}-\u{1F2FF}]/u

const ALL_RECIPES: ShotRecipeId[] = [
  "contrast_split",
  "book_launch_3d",
  "framework_steps",
  "metric_slam",
  "motion_reel_9x16",
]

describe("selectShotRecipe", () => {
  it("routes video_9x16 posts to motion_reel_9x16", () => {
    const result = selectShotRecipe(makePost({ format: "video_9x16", aspectRatio: "9:16" }))
    expect(result.recipe).toBe("motion_reel_9x16")
    expect(result.label).toBeTruthy()
    expect(result.reason.length).toBeGreaterThan(10)
  })

  it("routes carousel posts to framework_steps", () => {
    const result = selectShotRecipe(makePost({ format: "carousel", aspectRatio: "1:1" }))
    expect(result.recipe).toBe("framework_steps")
  })

  it("routes metric and question posts to metric_slam", () => {
    expect(
      selectShotRecipe(makePost({ title: "Three questions before you trust an AI case study" }))
        .recipe,
    ).toBe("metric_slam")
    expect(
      selectShotRecipe(makePost({ hook: "Teams waste 40% of review time on duplicate reports." }))
        .recipe,
    ).toBe("metric_slam")
  })

  it("routes contrarian and comparison posts to contrast_split", () => {
    expect(
      selectShotRecipe(makePost({ title: "Your AI stack is not the problem. Your workflow is." }))
        .recipe,
    ).toBe("contrast_split")
    expect(selectShotRecipe(makePost({ title: "Hype vs durable workflow rules" })).recipe).toBe(
      "contrast_split",
    )
  })

  it("routes book launch and editorial hero posts to book_launch_3d", () => {
    expect(
      selectShotRecipe(
        makePost({
          title: "The chapter that changed how our team launches",
          hook: "The Ten Commandments for the AI Age arrives Feb 23, 2027.",
          body: "An editorial note on the book launch keynote.",
        }),
      ).recipe,
    ).toBe("book_launch_3d")
  })

  it("selects a recipe for every seeded trend factory post", () => {
    for (const post of SEEDED_TREND_FACTORY_POSTS) {
      const selection = selectShotRecipe(post)
      expect(ALL_RECIPES).toContain(selection.recipe)
    }
  })
})

describe("resolveBrandCanvasTheme", () => {
  it("returns the default WorkOptional theme with no overrides", () => {
    const theme = resolveBrandCanvasTheme()
    expect(theme).toEqual(DEFAULT_WORKOPTIONAL_BRAND_THEME)
    expect(theme.companyName).toBe("WorkOptional")
    expect(theme.accentColor).toBe("#DC2626")
  })

  it("merges valid overrides and rejects malformed hex colors", () => {
    const theme = resolveBrandCanvasTheme({
      companyName: "RevenuesRocket",
      accentColor: "#2563EB",
      primaryBg: "not-a-color",
      productTitle: "Agent OS",
    })
    expect(theme.companyName).toBe("RevenuesRocket")
    expect(theme.accentColor).toBe("#2563EB")
    expect(theme.primaryBg).toBe(DEFAULT_WORKOPTIONAL_BRAND_THEME.primaryBg)
    expect(theme.productTitle).toBe("Agent OS")
    expect(theme.websiteDomain).toBe(DEFAULT_WORKOPTIONAL_BRAND_THEME.websiteDomain)
  })
})

describe("renderShotcraftPosterSvg", () => {
  it("renders all five recipes as valid SVG documents with the right dimensions", () => {
    const posts: Array<{ recipe: ShotRecipeId; post: TrendFactoryPost }> = [
      { recipe: "contrast_split", post: makePost({ aspectRatio: "4:5" }) },
      {
        recipe: "book_launch_3d",
        post: makePost({
          aspectRatio: "16:9",
          title: "The chapter that changed launch",
          format: "article_snippet",
          body: "The Ten Commandments for the AI Age arrives Feb 23, 2027 from San Eng and co-authors.",
        }),
      },
      {
        recipe: "framework_steps",
        post: makePost({
          format: "carousel",
          aspectRatio: "1:1",
          body: "1. One real workflow from your week.\n2. The human problem before the tool list.\n3. One rule from Book 2 and where it breaks.",
        }),
      },
      {
        recipe: "metric_slam",
        post: makePost({
          aspectRatio: "4:5",
          title: "Three questions before you trust an AI case study",
          hook: "A polished study can still be a press release with charts.",
        }),
      },
      {
        recipe: "motion_reel_9x16",
        post: makePost({ format: "video_9x16", aspectRatio: "9:16" }),
      },
    ]
    const expectedSizes: Record<ShotRecipeId, string> = {
      contrast_split: 'width="1080" height="1350"',
      book_launch_3d: 'width="1280" height="720"',
      framework_steps: 'width="1080" height="1080"',
      metric_slam: 'width="1080" height="1350"',
      motion_reel_9x16: 'width="1080" height="1920"',
    }
    for (const { recipe, post } of posts) {
      const svg = renderShotcraftPosterSvg(post)
      expect(svg.startsWith("<svg ")).toBe(true)
      expect(svg.endsWith("</svg>")).toBe(true)
      expect(svg).toContain(`data-recipe="${recipe}"`)
      expect(svg).toContain(expectedSizes[recipe])
      expect(svg).toContain("<radialGradient")
      expect(svg).toContain('data-role="swiss-grid"')
      expect(svg).toContain('data-role="centerpiece"')
      expect(svg.includes("Math.random")).toBe(false)
    }
  })

  it("renders contrast_split trap and rule cards with derived bullets", () => {
    const svg = renderShotcraftPosterSvg(makePost(), undefined, {
      recipeOverride: "contrast_split",
    })
    expect(svg).toContain('data-role="contrast-card-trap"')
    expect(svg).toContain('data-role="contrast-card-rule"')
    expect(svg).toContain("THE OLD TRAP")
    expect(svg).toContain("TOOL-FIRST CHAOS")
    expect(svg).toContain("WORKOPTIONAL RULE")
    expect(svg).toContain("SAVE THIS RULE")
    expect(svg).toContain('data-role="header"')
    expect(svg).toContain('data-role="footer"')
  })

  it("renders book_launch_3d with spine, cover, embossed title, authors and takeaway card", () => {
    const svg = renderShotcraftPosterSvg(
      makePost({
        format: "article_snippet",
        title: "The chapter that changed launch",
        body: "The Ten Commandments for the AI Age arrives Feb 23, 2027. Teams can pre-read Chapter 1 together.",
      }),
      undefined,
      { recipeOverride: "book_launch_3d" },
    )
    expect(svg).toContain('data-role="book-spine"')
    expect(svg).toContain('data-role="book-cover"')
    expect(svg).toContain('data-role="book-sheen"')
    expect(svg).toContain('data-role="book-band"')
    expect(svg).toContain('data-role="takeaway-card"')
    expect(svg).toContain('data-role="commandment-pill"')
    expect(svg).toContain("Commandments")
    expect(svg).toContain("San Eng")
    expect(svg).toContain("KEY TAKEAWAY")
  })

  it("renders framework_steps with three numbered cards, connector line, watermark and swipe pill", () => {
    const svg = renderShotcraftPosterSvg(
      makePost({
        format: "carousel",
        aspectRatio: "1:1",
        body: "1. One real workflow from your week.\n2. The human problem before the tool list.\n3. One rule from Book 2 and where it breaks.",
      }),
      undefined,
      { recipeOverride: "framework_steps", slideIndex: 1 },
    )
    expect(countRoles(svg, "step-card")).toBe(3)
    expect(countRoles(svg, "step-accent-line")).toBe(3)
    expect(countRoles(svg, "step-node")).toBe(3)
    expect(countRoles(svg, "progress-dot")).toBe(3)
    expect(svg).toContain('data-role="watermark"')
    expect(svg).toContain(">02</text>")
    expect(svg).toContain("SWIPE -&gt;")
    expect(svg).toContain("STEP 01")
    expect(svg).toContain("STEP 03")
  })

  it("renders metric_slam with a giant metric, three bars and a commandment pill", () => {
    const svg = renderShotcraftPosterSvg(
      makePost({
        title: "Three questions before you trust an AI case study",
        hook: "A polished case study can still be a press release with charts.",
      }),
      undefined,
      { recipeOverride: "metric_slam" },
    )
    expect(svg).toContain('data-role="metric"')
    expect(countRoles(svg, "metric-bar")).toBe(3)
    expect(svg).toContain('data-role="metric-commandment-pill"')
    expect(svg).toContain("3 Questions")
  })

  it("renders motion_reel_9x16 with four progress segments, beat pill and caption card", () => {
    const svg = renderShotcraftPosterSvg(
      makePost({ format: "video_9x16", aspectRatio: "9:16" }),
      undefined,
      { recipeOverride: "motion_reel_9x16" },
    )
    expect(countRoles(svg, "reel-progress-segment")).toBe(4)
    expect(svg).toContain('data-role="beat-pill"')
    expect(svg).toContain("0-3s HOOK")
    expect(svg).toContain('data-role="kinetic-caption-card"')
    expect(svg).toContain('data-role="highlight-bar"')
    expect(svg).toContain('data-role="mini-book-badge"')
    expect(svg).toContain("data-role=\"reel-cta\"")
  })

  it("keeps the mini book badge strictly inside the 9:16 safe zone", () => {
    const svg = renderShotcraftPosterSvg(
      makePost({ format: "video_9x16", aspectRatio: "9:16" }),
      undefined,
      { recipeOverride: "motion_reel_9x16" },
    )
    const x = Number(attrValue(svg, "mini-book-badge", "data-x"))
    const y = Number(attrValue(svg, "mini-book-badge", "data-y"))
    expect(Number.isFinite(x)).toBe(true)
    expect(Number.isFinite(y)).toBe(true)
    expect(x).toBeGreaterThanOrEqual(0)
    expect(x).toBeLessThanOrEqual(860)
    expect(y).toBeGreaterThanOrEqual(220)
    expect(y).toBeLessThanOrEqual(1440)
    expect(y + 186).toBeLessThanOrEqual(1440)
    expect(x + 300).toBeLessThanOrEqual(860)
  })

  it("keeps the accent bar at least 24px below the headline baseline for every recipe", () => {
    const variants: Array<Partial<TrendFactoryPost>> = [
      { aspectRatio: "4:5" },
      { aspectRatio: "1:1", format: "carousel" },
      { aspectRatio: "16:9", format: "article_snippet" },
      { aspectRatio: "9:16", format: "video_9x16" },
      { aspectRatio: "4:5", title: "A much longer headline that will certainly wrap across two lines on canvas" },
    ]
    for (const variant of variants) {
      const post = makePost(variant)
      for (const recipe of ALL_RECIPES) {
        const svg = renderShotcraftPosterSvg(post, undefined, {
          recipeOverride: recipe,
        })
        const lastBaseline = Number(attrValue(svg, "headline", "data-last-baseline"))
        const accentY = Number(attrValue(svg, "accent-bar", "data-y"))
        expect(Number.isFinite(lastBaseline)).toBe(true)
        expect(Number.isFinite(accentY)).toBe(true)
        expect(accentY - lastBaseline).toBeGreaterThanOrEqual(24)
        expect(accentY).toBeGreaterThan(lastBaseline)
      }
    }
  })

  it("keeps the centerpiece between 45 and 55 percent of canvas height", () => {
    const cases: Array<{ post: TrendFactoryPost; recipe: ShotRecipeId; height: number }> = [
      { post: makePost({ aspectRatio: "4:5" }), recipe: "contrast_split", height: 1350 },
      {
        post: makePost({ aspectRatio: "1:1", format: "carousel" }),
        recipe: "framework_steps",
        height: 1080,
      },
      {
        post: makePost({
          aspectRatio: "16:9",
          format: "article_snippet",
          title: "The chapter that changed launch",
          body: "Book 2 launch editorial.",
        }),
        recipe: "book_launch_3d",
        height: 720,
      },
      {
        post: makePost({ aspectRatio: "4:5", title: "Three questions before you trust an AI case study" }),
        recipe: "metric_slam",
        height: 1350,
      },
      {
        post: makePost({ aspectRatio: "9:16", format: "video_9x16" }),
        recipe: "motion_reel_9x16",
        height: 1920,
      },
    ]
    for (const { post, recipe, height } of cases) {
      const svg = renderShotcraftPosterSvg(post, undefined, {
        recipeOverride: recipe,
      })
      const centerHeight = Number(attrValue(svg, "centerpiece", "data-height"))
      expect(Number.isFinite(centerHeight)).toBe(true)
      const ratio = centerHeight / height
      expect(ratio).toBeGreaterThanOrEqual(0.45)
      expect(ratio).toBeLessThanOrEqual(0.55)
    }
  })

  it("applies dynamic Brand Kit theming and replaces WorkOptional tokens", () => {
    const post = makePost({
      format: "article_snippet",
      title: "The chapter that changed launch",
      body: "A practical guide for modern teams. Teams can pre-read Chapter 1 together.",
      hashtags: [],
    })
    const svg = renderShotcraftPosterSvg(
      post,
      {
        companyName: "RevenuesRocket",
        accentColor: "#2563EB",
        productTitle: "Agent OS",
        websiteDomain: "revenuesrocket.example",
        productBadge: "AGENT OS · V1",
      },
      { recipeOverride: "book_launch_3d" },
    )
    expect(svg).toContain("RevenuesRocket")
    expect(svg).toContain("#2563EB")
    expect(svg).toContain("Agent OS")
    expect(svg).toContain("revenuesrocket.example")
    expect(svg).toContain("AGENT OS · V1")
    expect(svg).not.toContain("WorkOptional")
    expect(svg).not.toContain("workoptional.ai")
    expect(svg).not.toContain("The Ten Commandments for the AI Age")
    expect(svg).not.toContain("#DC2626")
    expect(svg).not.toContain("BOOK 2 · FEB 23, 2027")
  })

  it("layers hybrid composite images behind a dark scrim with escaped href", () => {
    const svg = renderShotcraftPosterSvg(makePost(), undefined, {
      backgroundImageUrl: 'https://cdn.example.com/bg.jpg?x=1&y="two"',
    })
    expect(svg).toContain('data-role="hybrid-bg"')
    expect(svg).toContain(
      'href="https://cdn.example.com/bg.jpg?x=1&amp;y=&quot;two&quot;"',
    )
    expect(svg).toContain('preserveAspectRatio="xMidYMid slice"')
    expect(svg).toContain('data-role="editorial-scrim"')
    expect(svg).toContain('opacity="0.68"')
    expect(svg).not.toContain("<image href='")
  })

  it("does not embed a background image when none is provided", () => {
    const svg = renderShotcraftPosterSvg(makePost())
    expect(svg).not.toContain('data-role="hybrid-bg"')
    expect(svg).not.toContain('data-role="editorial-scrim"')
  })

  it("XML-escapes dynamic strings in headlines, CTAs and domains", () => {
    const svg = renderShotcraftPosterSvg(
      makePost({
        title: "<script>alert('x')</script> & workflow",
        cta: 'Write "problem" <first> & ship',
      }),
      { websiteDomain: "a&b.example", disclaimer: "<b>not advice</b>" },
    )
    expect(svg).not.toContain("<script>")
    expect(svg).toContain("&lt;script&gt;alert(&apos;x&apos;)&lt;/script&gt; &amp; workflow")
    expect(svg).toContain("Write &quot;problem&quot; &lt;first&gt; &amp; ship")
    expect(svg).toContain("a&amp;b.example")
    expect(svg).toContain("&lt;b&gt;not advice&lt;/b&gt;")
  })

  it("renders optional reference badges and safe-zone guides", () => {
    const svg = renderShotcraftPosterSvg(makePost(), undefined, {
      referenceBadges: ["remotion-dev/skills", "video-shotcraft"],
      showSafeZones: true,
    })
    expect(svg).toContain('data-role="reference-badges"')
    expect(svg).toContain("remotion-dev/skills")
    expect(svg).toContain("video-shotcraft")
    expect(svg).toContain('data-role="safe-zone"')
  })

  it("is deterministic for identical inputs", () => {
    const a = renderShotcraftPosterSvg(makePost())
    const b = renderShotcraftPosterSvg(makePost())
    expect(a).toBe(b)
  })
})

describe("extractShotcraftKeyframes", () => {
  it("returns four distinct timed beats with rendered SVG markup", () => {
    const post = makePost({ format: "video_9x16", aspectRatio: "9:16" })
    const frames = extractShotcraftKeyframes(post)
    expect(frames).toHaveLength(4)
    expect(frames.map((frame) => frame.beatIndex)).toEqual([0, 1, 2, 3])
    expect(frames.map((frame) => frame.label)).toEqual([
      "0-3s HOOK",
      "3-20s PROOF",
      "20-48s RULE",
      "48-55s CTA",
    ])
    expect(frames.map((frame) => frame.timeSec)).toEqual([0, 3, 20, 48])
    for (const frame of frames) {
      expect(frame.id).toBe(`post-test-01-keyframe-${frame.beatIndex}`)
      expect(frame.headline.length).toBeGreaterThan(0)
      expect(frame.caption.length).toBeGreaterThan(0)
      expect(frame.highlightWord.length).toBeGreaterThan(0)
      expect(frame.svgMarkup.startsWith("<svg ")).toBe(true)
      expect(frame.svgMarkup.endsWith("</svg>")).toBe(true)
      expect(frame.svgMarkup).toContain(`data-beat="${frame.beatIndex}"`)
      expect(frame.svgMarkup).toContain(frame.label)
    }
    expect(new Set(frames.map((frame) => frame.svgMarkup)).size).toBe(4)
  })

  it("works for non-video posts and honors custom brand theme", () => {
    const frames = extractShotcraftKeyframes(makePost({ format: "carousel", aspectRatio: "1:1" }), {
      companyName: "RevenuesRocket",
    })
    expect(frames).toHaveLength(4)
    for (const frame of frames) {
      expect(frame.svgMarkup).toContain("RevenuesRocket")
      expect(frame.svgMarkup).toContain(frame.label)
    }
  })
})

describe("generateShotcraftRemotionTsx", () => {
  it("emits clean Remotion TSX with hooks, spring, interpolate, Sequence and AbsoluteFill", () => {
    const tsx = generateShotcraftRemotionTsx(makePost(), undefined, {
      recipeOverride: "motion_reel_9x16",
    })
    expect(tsx).toContain("useCurrentFrame")
    expect(tsx).toContain("useVideoConfig")
    expect(tsx).toContain("spring(")
    expect(tsx).toContain("interpolate(")
    expect(tsx).toContain("<Sequence")
    expect(tsx).toContain("<AbsoluteFill")
    expect(tsx).toContain("translateY(")
    expect(tsx).toContain("scale(")
    expect(tsx).toContain("opacity")
    expect(tsx).toContain('recipe: "motion_reel_9x16"')
    expect(tsx).not.toContain("<Audio")
    expect(tsx).not.toContain("staticFile")
  })

  it("adds the optional Audio voiceover track when requested", () => {
    const tsx = generateShotcraftRemotionTsx(makePost(), undefined, {
      recipeOverride: "motion_reel_9x16",
      includeAudioTrack: true,
    })
    expect(tsx).toContain("<Audio")
    expect(tsx).toContain('staticFile("voiceover.mp3")')
    expect(tsx).toContain("voiceover.mp3")
  })

  it("injects brand kit tokens and all four beats into the TSX", () => {
    const tsx = generateShotcraftRemotionTsx(
      makePost({ format: "video_9x16", aspectRatio: "9:16" }),
      {
        companyName: "RevenuesRocket",
        accentColor: "#2563EB",
        productTitle: "Agent OS",
        websiteDomain: "revenuesrocket.example",
      },
    )
    expect(tsx).toContain('companyName: "RevenuesRocket"')
    expect(tsx).toContain('accentColor: "#2563EB"')
    expect(tsx).toContain('productTitle: "Agent OS"')
    expect(tsx).toContain('websiteDomain: "revenuesrocket.example"')
    expect(tsx).toContain('label: "0-3s HOOK"')
    expect(tsx).toContain('label: "3-20s PROOF"')
    expect(tsx).toContain('label: "20-48s RULE"')
    expect(tsx).toContain('label: "48-55s CTA"')
    expect(tsx).toContain("width: 1080")
    expect(tsx).toContain("height: 1920")
    expect(tsx).toContain("export default ShotcraftComposition")
  })
})

describe("creator skills registry", () => {
  it("includes skill-remotion-shotcraft and skill-editorial-zero-void", () => {
    const remotion = CREATOR_SKILLS_REGISTRY.find((skill) => skill.id === "skill-remotion-shotcraft")
    expect(remotion).toBeDefined()
    expect(remotion?.name).toContain("Remotion Shotcraft")
    expect(remotion?.category).toBe("video_retention")
    expect(remotion?.recommendedAgents).toEqual(["milo"])
    expect(remotion?.promptRules.join(" ")).toContain("spring")
    expect(remotion?.promptRules.join(" ")).toContain("Azure TTS")

    const editorial = CREATOR_SKILLS_REGISTRY.find(
      (skill) => skill.id === "skill-editorial-zero-void",
    )
    expect(editorial).toBeDefined()
    expect(editorial?.name).toBe("Magazine Zero-Void Centerpiece Layout")
    expect(editorial?.category).toBe("visual_art_direction")
    expect(editorial?.recommendedAgents).toEqual(["milo"])
    expect(editorial?.promptRules.join(" ")).toMatch(/45 to 55/)
    expect(editorial?.summary).toMatch(/centerpiece/i)
  })

  it("keeps all existing skills intact alongside the two shotcraft skills", () => {
    expect(CREATOR_SKILLS_REGISTRY.length).toBeGreaterThanOrEqual(11)
    const ids = CREATOR_SKILLS_REGISTRY.map((skill) => skill.id)
    expect(ids).toEqual(
      expect.arrayContaining([
        "skill-ai-trend-bridge",
        "skill-editorial-matrix-20",
        "skill-anti-slop-copywriting",
        "skill-platform-native-hooks",
        "skill-brand-art-direction",
        "skill-retention-video-9x16",
        "skill-brand-compliance-qa",
      ]),
    )
  })
})

describe("content guardrails", () => {
  it("emits zero emojis and zero dollar currency strings in all generated SVGs", () => {
    for (const post of SEEDED_TREND_FACTORY_POSTS) {
      for (const recipe of ALL_RECIPES) {
        const svg = renderShotcraftPosterSvg(post, undefined, {
          recipeOverride: recipe,
        })
        expect(svg).not.toContain("$")
        expect(svg.toLowerCase()).not.toContain("usd")
        expect(svg.toLowerCase()).not.toContain("adspend")
        expect(svg).not.toMatch(/\bcpc\b/i)
        expect(svg).not.toMatch(EMOJI_PATTERN)
      }
    }
  })

  it("emits zero emojis and zero dollar currency strings in the two new creator skills", () => {
    const newSkills = CREATOR_SKILLS_REGISTRY.filter(
      (skill) =>
        skill.id === "skill-remotion-shotcraft" || skill.id === "skill-editorial-zero-void",
    )
    expect(newSkills).toHaveLength(2)
    for (const skill of newSkills) {
      const serialized = JSON.stringify(skill)
      expect(serialized).not.toContain("$")
      expect(serialized.toLowerCase()).not.toContain("usd")
      expect(serialized.toLowerCase()).not.toContain("adspend")
      expect(serialized).not.toMatch(/\bbudget\b/i)
      expect(serialized).not.toMatch(/\bcpc\b/i)
      expect(serialized).not.toMatch(EMOJI_PATTERN)
    }
  })

  it("emits zero dollar strings in generated Remotion TSX", () => {
    const tsx = generateShotcraftRemotionTsx(makePost(), undefined, {
      includeAudioTrack: true,
    })
    expect(tsx).not.toContain("$")
    expect(tsx).not.toMatch(EMOJI_PATTERN)
  })

  it("supports a custom theme type override shape", () => {
    const theme: Partial<BrandCanvasTheme> = { accentColor: "#0EA5E9" }
    const svg = renderShotcraftPosterSvg(makePost(), theme)
    expect(svg).toContain("#0EA5E9")
  })
})
