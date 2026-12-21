import { describe, expect, it } from "vitest"
import {
  CANVAS_DEFAULT_ZOOM,
  CANVAS_MAX_ZOOM,
  CANVAS_MIN_ZOOM,
  CREATOR_SKILLS_REGISTRY,
  SEEDED_TREND_FACTORY_PACK,
  SEEDED_TREND_FACTORY_POSTS,
  SEEDED_TREND_SIGNALS,
  TREND_FACTORY_WORKFLOW,
  auditAntiSlopCopy,
  buildCreatorSkillPromptBlock,
  clampZoom,
  computeAutoLayout,
  computeBezierEdgePath,
  computeFitViewport,
  computeMinimapProjection,
  computeReworkLoopPath,
  getCreatorSkillById,
  pinchDistance,
  pinchMidpoint,
  zoomAroundPoint,
} from "./index"

const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u

function postAuditText(post: (typeof SEEDED_TREND_FACTORY_POSTS)[number]): string {
  return [post.title, post.hook, post.body, post.cta, post.qaNotes, post.visualPrompt].join("\n")
}

describe("Creator Skills registry", () => {
  it("exposes all 11 creator skills (7 core + 2 visual studio + 2 shotcraft) with complete, unique definitions", () => {
    expect(CREATOR_SKILLS_REGISTRY).toHaveLength(11)
    expect(CREATOR_SKILLS_REGISTRY.map((skill) => skill.id)).toEqual([
      "skill-ai-trend-bridge",
      "skill-editorial-matrix-20",
      "skill-anti-slop-copywriting",
      "skill-platform-native-hooks",
      "skill-brand-art-direction",
      "skill-retention-video-9x16",
      "skill-remotion-shotcraft",
      "skill-editorial-zero-void",
      "skill-brand-compliance-qa",
      "skill-visual-engine-router",
      "skill-reference-fidelity",
    ])
    expect(new Set(CREATOR_SKILLS_REGISTRY.map((skill) => skill.id)).size).toBe(11)
    for (const skill of CREATOR_SKILLS_REGISTRY) {
      expect(skill.name.length).toBeGreaterThan(0)
      expect(skill.version).toMatch(/^\d+\.\d+\.\d+$/)
      expect([
        "trend_intelligence",
        "copywriting",
        "visual_art_direction",
        "video_retention",
        "brand_qa",
      ]).toContain(skill.category)
      expect(skill.recommendedAgents.length).toBeGreaterThan(0)
      expect(skill.summary.length).toBeGreaterThan(20)
      expect(skill.promptRules.length).toBeGreaterThanOrEqual(4)
      expect(skill.antiSlopChecks.length).toBeGreaterThanOrEqual(4)
      expect(skill.sampleOutputPattern.length).toBeGreaterThan(10)
    }
  })

  it("maps skills to the expected agent IDs and categories", () => {
    expect(getCreatorSkillById("skill-ai-trend-bridge")).toMatchObject({
      category: "trend_intelligence",
      recommendedAgents: ["scout"],
    })
    expect(getCreatorSkillById("skill-anti-slop-copywriting")?.recommendedAgents).toEqual(["inky"])
    expect(getCreatorSkillById("skill-brand-art-direction")).toMatchObject({
      category: "visual_art_direction",
      recommendedAgents: ["milo"],
    })
    expect(getCreatorSkillById("skill-retention-video-9x16")?.recommendedAgents).toEqual([
      "milo",
      "inky",
    ])
    expect(getCreatorSkillById("skill-brand-compliance-qa")).toMatchObject({
      category: "brand_qa",
      recommendedAgents: ["vero"],
    })
    expect(getCreatorSkillById("skill-does-not-exist")).toBeUndefined()
  })

  it("builds deterministic deduped prompt blocks and ignores unknown skills", () => {
    expect(buildCreatorSkillPromptBlock([])).toBe("")
    expect(buildCreatorSkillPromptBlock(["missing"])).toBe("")
    const block = buildCreatorSkillPromptBlock([
      "skill-anti-slop-copywriting",
      "skill-platform-native-hooks",
      "skill-anti-slop-copywriting",
      "missing",
    ])
    expect(block).toContain("Creator Skills playbook:")
    expect(block).toContain("[Creator Skill: Anti-Slop Creator Copywriting v1.1.0 · copywriting]")
    expect(block).toContain("[Creator Skill: Platform-Native Hook Engineering")
    expect(block).not.toContain("missing")
    expect(block.split("Anti-Slop Creator Copywriting").length - 1).toBe(1)
    expect(block).toContain("Prompt rules:")
    expect(block).toContain("Anti-slop checks:")
    expect(block).toContain("Output pattern:")
    expect(block).not.toMatch(EMOJI_RE)
    expect(block).not.toContain("$")
  })

  it("registry copy contains no currency/spend strings or emojis", () => {
    const serialized = JSON.stringify(CREATOR_SKILLS_REGISTRY)
    expect(serialized).not.toContain("$")
    expect(serialized).not.toMatch(/\bUSD\b|budget|adSpend|\bcpc\b/i)
    expect(serialized).not.toMatch(EMOJI_RE)
  })
})

describe("auditAntiSlopCopy", () => {
  it("passes clean anti-slop copy with a perfect score", () => {
    const result = auditAntiSlopCopy(
      "Most teams add another AI tool before they write down the problem. Start with one human sentence, test one workflow, then share what changed.",
    )
    expect(result).toEqual({ score: 100, flaggedPhrases: [], passed: true })
  })

  it("flags every required robotic cliche and fails", () => {
    for (const phrase of [
      "delve",
      "game-changer",
      "in today's fast-paced world",
      "unlock the power",
      "tapestry",
      "realm",
    ]) {
      const result = auditAntiSlopCopy(`Let us ${phrase} right now.`)
      expect(result.flaggedPhrases.length).toBeGreaterThan(0)
      expect(result.passed).toBe(false)
      expect(result.score).toBeLessThan(85)
    }
  })

  it("catches multiple cliches, normalizes apostrophes, and clamps score at 0", () => {
    const result = auditAntiSlopCopy(
      "Let's delve into this game-changer in today’s fast-paced world and unlock the power across a tapestry of ideas in the realm.",
    )
    expect(result.flaggedPhrases).toEqual(
      expect.arrayContaining([
        "delve",
        "game-changer",
        "in today's fast-paced world",
        "unlock the power",
        "tapestry",
        "realm",
      ]),
    )
    expect(result.passed).toBe(false)
    expect(result.score).toBe(0)
    expect(auditAntiSlopCopy("").passed).toBe(true)
  })
})

describe("SEEDED_TREND_FACTORY_PACK", () => {
  it("ships 4 Book 2 trend signals with Brand Fit scores and Commandment mappings", () => {
    expect(SEEDED_TREND_SIGNALS).toHaveLength(4)
    expect(SEEDED_TREND_FACTORY_PACK.trends).toHaveLength(4)
    expect(SEEDED_TREND_FACTORY_PACK.engine).toBe("seeded-showcase")
    expect(SEEDED_TREND_FACTORY_PACK.packId.length).toBeGreaterThan(0)
    expect(SEEDED_TREND_FACTORY_PACK.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    for (const trend of SEEDED_TREND_FACTORY_PACK.trends) {
      expect(trend.id.length).toBeGreaterThan(0)
      expect(trend.topic.length).toBeGreaterThan(0)
      expect(trend.source.length).toBeGreaterThan(0)
      expect(["rising", "peaking", "evergreen"]).toContain(trend.momentum)
      expect(trend.brandFitScore).toBeGreaterThanOrEqual(0)
      expect(trend.brandFitScore).toBeLessThanOrEqual(100)
      expect(trend.brandFitScore).toBeGreaterThanOrEqual(70)
      expect(trend.commandmentRef).toMatch(/^Commandment #\d+ · /)
      expect(trend.productAngle.length).toBeGreaterThan(20)
      expect(trend.summary.length).toBeGreaterThan(20)
    }
    expect(new Set(SEEDED_TREND_FACTORY_PACK.trends.map((trend) => trend.commandmentRef)).size).toBe(4)
  })

  it("has exactly 20 distinct posts across the 5 required platforms", () => {
    expect(SEEDED_TREND_FACTORY_POSTS).toHaveLength(20)
    expect(SEEDED_TREND_FACTORY_PACK.posts).toHaveLength(20)
    const counts: Record<string, number> = {}
    for (const post of SEEDED_TREND_FACTORY_PACK.posts) {
      counts[post.platform] = (counts[post.platform] ?? 0) + 1
    }
    expect(counts).toEqual({
      linkedin: 6,
      facebook: 5,
      x_threads: 4,
      reels_9x16: 3,
      website: 2,
    })
    expect(SEEDED_TREND_FACTORY_PACK.posts.map((post) => post.index)).toEqual(
      Array.from({ length: 20 }, (_, index) => index + 1),
    )
    expect(new Set(SEEDED_TREND_FACTORY_PACK.posts.map((post) => post.id)).size).toBe(20)
    expect(new Set(SEEDED_TREND_FACTORY_PACK.posts.map((post) => post.title)).size).toBe(20)
    expect(new Set(SEEDED_TREND_FACTORY_PACK.posts.map((post) => post.hook)).size).toBe(20)
    const trendIds = new Set(SEEDED_TREND_FACTORY_PACK.trends.map((trend) => trend.id))
    for (const post of SEEDED_TREND_FACTORY_PACK.posts) {
      expect(post.platformLabel.length).toBeGreaterThan(0)
      expect(["post", "carousel", "video_9x16", "thread", "article_snippet"]).toContain(post.format)
      expect(trendIds.has(post.trendId)).toBe(true)
      expect(post.trendTopic.length).toBeGreaterThan(0)
      expect(post.title.length).toBeGreaterThan(5)
      expect(post.hook.length).toBeGreaterThan(10)
      expect(post.body.length).toBeGreaterThan(50)
      expect(post.cta.length).toBeGreaterThan(5)
      expect(post.hashtags.length).toBeGreaterThan(0)
      expect(post.visualPrompt.length).toBeGreaterThan(30)
      expect(post.visualStyle.length).toBeGreaterThan(0)
      expect(["1:1", "4:5", "16:9", "9:16"]).toContain(post.aspectRatio)
      expect(post.qaScore).toBeGreaterThanOrEqual(88)
      expect(post.qaScore).toBeLessThanOrEqual(99)
      expect(post.qaNotes.length).toBeGreaterThan(5)
      expect(["waiting_go", "approved", "pushed_to_campaign"]).toContain(post.approvalStatus)
    }
  })

  it("includes full 9:16 storyboards for all Reels posts", () => {
    const reels = SEEDED_TREND_FACTORY_PACK.posts.filter((post) => post.platform === "reels_9x16")
    expect(reels).toHaveLength(3)
    for (const reel of reels) {
      expect(reel.format).toBe("video_9x16")
      expect(reel.aspectRatio).toBe("9:16")
      expect(Array.isArray(reel.storyboard)).toBe(true)
      expect(reel.storyboard!.length).toBeGreaterThanOrEqual(5)
      expect(reel.storyboard!.join(" ")).toMatch(/0-3s/)
      expect(reel.storyboard!.join(" ")).toMatch(/48-55s/)
      expect(reel.skillsUsed).toContain("skill-retention-video-9x16")
    }
  })

  it("passes the anti-slop audit on every post with score >= 88 and zero cliches", () => {
    for (const post of SEEDED_TREND_FACTORY_PACK.posts) {
      const audit = auditAntiSlopCopy(postAuditText(post))
      expect({
        index: post.index,
        score: audit.score,
        flagged: audit.flaggedPhrases,
        passed: audit.passed,
      }).toEqual({ index: post.index, score: 100, flagged: [], passed: true })
    }
  })

  it("uses only valid creator skill IDs on every post", () => {
    const validSkillIds = new Set(CREATOR_SKILLS_REGISTRY.map((skill) => skill.id))
    for (const post of SEEDED_TREND_FACTORY_PACK.posts) {
      expect(post.skillsUsed.length).toBeGreaterThan(0)
      for (const skillId of post.skillsUsed) {
        expect(validSkillIds.has(skillId)).toBe(true)
      }
    }
    for (const post of SEEDED_TREND_FACTORY_PACK.posts.filter(
      (item) => item.platform !== "reels_9x16",
    )) {
      expect(post.skillsUsed).toContain("skill-anti-slop-copywriting")
    }
  })

  it("contains zero emojis, zero dollar strings, zero forbidden spend terms and no invented pricing", () => {
    const serialized = JSON.stringify(SEEDED_TREND_FACTORY_PACK)
    expect(serialized).not.toContain("$")
    expect(serialized).not.toMatch(/\bUSD\b/i)
    expect(serialized).not.toMatch(/budget|adSpend|\bcpc\b|\bcost\b/i)
    expect(serialized).not.toMatch(EMOJI_RE)
    expect(serialized).not.toMatch(/pre-order price|discount code|tier price|per copy/i)
    expect(serialized).toContain("Education, not investment advice")
  })
})

describe("TREND_FACTORY_WORKFLOW (Flagship #9)", () => {
  it("defines the 7-step DAG with skills, media tool, QA gate, Human GO and fan-out", () => {
    expect(TREND_FACTORY_WORKFLOW.id).toBe("wf-daily-trend-20-posts")
    expect(TREND_FACTORY_WORKFLOW.name).toBe("Daily AI Trend Radar -> 20-Post Content Factory")
    expect(TREND_FACTORY_WORKFLOW.category).toBe("content_video")
    expect(TREND_FACTORY_WORKFLOW.status).toBe("active")
    expect(TREND_FACTORY_WORKFLOW.currentVersion).toBe(2)
    expect(TREND_FACTORY_WORKFLOW.ownerName).toBe("Sonny")
    expect(TREND_FACTORY_WORKFLOW.versions).toHaveLength(2)
    expect(TREND_FACTORY_WORKFLOW.versions[1].version).toBe(2)
    expect(TREND_FACTORY_WORKFLOW.versions[1].steps).toEqual(TREND_FACTORY_WORKFLOW.publishedSteps)
    expect(TREND_FACTORY_WORKFLOW.publishedSteps).toHaveLength(7)

    const steps = TREND_FACTORY_WORKFLOW.publishedSteps
    expect(steps.map((step) => step.id)).toEqual([
      "step-trend-radar",
      "step-editorial-matrix",
      "step-copy-20",
      "step-visual-studio",
      "step-brand-qa-gate",
      "step-batch-go",
      "step-publish-fanout",
    ])
    expect(steps.map((step) => step.kind)).toEqual([
      "agent",
      "agent",
      "agent",
      "agent",
      "quality_gate",
      "human_go",
      "connector_action",
    ])

    const agents = steps.filter((step) => step.kind === "agent")
    expect(agents.map((step) => (step.kind === "agent" ? step.agentId : ""))).toEqual([
      "scout",
      "ollie",
      "inky",
      "milo",
    ])
    expect(agents[0].attachedSkillIds).toEqual(["skill-ai-trend-bridge"])
    expect(agents[1].attachedSkillIds).toEqual(["skill-editorial-matrix-20"])
    expect(agents[2].attachedSkillIds).toEqual([
      "skill-anti-slop-copywriting",
      "skill-platform-native-hooks",
    ])
    expect(agents[3].attachedSkillIds).toEqual([
      "skill-brand-art-direction",
      "skill-retention-video-9x16",
    ])
    expect(agents[3].mediaTool).toBe("openai_image")
    expect(agents.slice(0, 3).every((step) => step.mediaTool === "none")).toBe(true)

    const gate = steps[4]
    expect(gate.kind).toBe("quality_gate")
    if (gate.kind === "quality_gate") {
      expect(gate.reviewerAgentId).toBe("vero")
      expect(gate.reworkTargetStepId).toBe("step-copy-20")
      expect(gate.maxReworkAttempts).toBeGreaterThanOrEqual(1)
      expect(gate.attachedSkillIds).toEqual(["skill-brand-compliance-qa"])
    }

    const go = steps[5]
    expect(go.kind).toBe("human_go")
    expect(go.name).toBe("Batch Approve 20-Post Pack (GO)")

    const fanout = steps[6]
    expect(fanout.kind).toBe("connector_action")
    if (fanout.kind === "connector_action") {
      expect(fanout.connectorIds).toEqual([
        "conn-linkedin-company",
        "conn-fb-page",
        "conn-website",
      ])
      expect(fanout.requiresGo).toBe(true)
    }

    const validSkillIds = new Set(CREATOR_SKILLS_REGISTRY.map((skill) => skill.id))
    for (const step of steps) {
      for (const skillId of step.attachedSkillIds ?? []) {
        expect(validSkillIds.has(skillId)).toBe(true)
      }
    }
  })

  it("has triggers, required connectors, a showcase artifact and a completed run in Project Assets", () => {
    expect(
      TREND_FACTORY_WORKFLOW.triggers.some(
        (trigger) =>
          trigger.kind === "schedule" &&
          trigger.cronExpr === "0 7 * * *" &&
          trigger.timezone === "Asia/Ho_Chi_Minh",
      ),
    ).toBe(true)
    expect(TREND_FACTORY_WORKFLOW.requiredConnectorIds).toEqual([
      "conn-linkedin-company",
      "conn-fb-page",
      "conn-website",
    ])
    expect(TREND_FACTORY_WORKFLOW.outputAssetScope).toBe("project")
    expect(TREND_FACTORY_WORKFLOW.showcaseArtifact).toBeTruthy()
    expect(TREND_FACTORY_WORKFLOW.showcaseArtifact!.title).toContain("20-Post")
    expect(TREND_FACTORY_WORKFLOW.showcaseArtifact!.recommendedActions?.length ?? 0).toBeGreaterThan(0)
    expect(TREND_FACTORY_WORKFLOW.runHistory).toHaveLength(1)
    const run = TREND_FACTORY_WORKFLOW.runHistory[0]
    expect(run.workflowId).toBe("wf-daily-trend-20-posts")
    expect(run.workflowVersion).toBe(2)
    expect(run.externalSideEffectsBlocked).toBe(true)
    expect(run.steps).toHaveLength(7)
    expect(run.producedArtifact?.title).toBe(TREND_FACTORY_WORKFLOW.showcaseArtifact!.title)
    expect(TREND_FACTORY_WORKFLOW.lastRunId).toBe(run.runId)

    const asset = run.savedAsset!
    expect(asset.scope).toBe("project")
    expect(asset.projectId).toBe("book2-launch")
    expect(asset.shared).toBe(false)
    expect(asset.bucket).toBe("rr-assets")
    expect(asset.objectPathHint).toBe(`workoptional/book2-launch/${asset.id}`)
    expect(asset.category).toBe("media")
    expect(asset.originLabel).toBe("Workflow · Trend Factory")
    expect(asset.originLabel).not.toContain("wf-daily-trend-20-posts")
    expect(asset.originLabel).not.toContain(run.runId)
    expect(asset.tags.join(" ")).not.toContain("wf-daily-trend-20-posts")
    expect(asset.tags.join(" ")).not.toContain(run.runId)
    expect(asset.deliverableLink.workflowId).toBe("wf-daily-trend-20-posts")
    expect(asset.deliverableLink.runId).toBe(run.runId)
    expect(asset.deliverableLink.stepRunId).toContain(run.runId)
  })
})

describe("Canvas geometry", () => {
  it("clamps zoom within canvas bounds and defaults deterministically", () => {
    expect(CANVAS_MIN_ZOOM).toBe(0.35)
    expect(CANVAS_MAX_ZOOM).toBe(1.8)
    expect(CANVAS_DEFAULT_ZOOM).toBe(0.92)
    expect(clampZoom(0.1)).toBe(0.35)
    expect(clampZoom(3.5)).toBe(1.8)
    expect(clampZoom(0.92)).toBe(0.92)
    expect(clampZoom(Number.NaN)).toBe(0.92)
  })

  it("keeps the world point under the pointer stationary while zooming", () => {
    const viewport = { x: 40, y: -20, zoom: 1 }
    const anchor = { x: 300, y: 200 }
    const worldBefore = {
      x: (anchor.x - viewport.x) / viewport.zoom,
      y: (anchor.y - viewport.y) / viewport.zoom,
    }
    const zoomedIn = zoomAroundPoint(viewport, 1.5, anchor)
    expect(zoomedIn.zoom).toBe(1.5)
    expect((anchor.x - zoomedIn.x) / zoomedIn.zoom).toBeCloseTo(worldBefore.x, 10)
    expect((anchor.y - zoomedIn.y) / zoomedIn.zoom).toBeCloseTo(worldBefore.y, 10)

    const zoomedOut = zoomAroundPoint(zoomedIn, 0.6, anchor)
    expect((anchor.x - zoomedOut.x) / zoomedOut.zoom).toBeCloseTo(worldBefore.x, 10)
    expect((anchor.y - zoomedOut.y) / zoomedOut.zoom).toBeCloseTo(worldBefore.y, 10)

    const clamped = zoomAroundPoint(viewport, 9, anchor)
    expect(clamped.zoom).toBe(CANVAS_MAX_ZOOM)
    expect((anchor.x - clamped.x) / clamped.zoom).toBeCloseTo(worldBefore.x, 10)
  })

  it("computes pinch distance and midpoint", () => {
    expect(pinchDistance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5)
    expect(pinchDistance({ x: 10, y: 10 }, { x: 10, y: 10 })).toBe(0)
    expect(pinchMidpoint({ x: 0, y: 0 }, { x: 3, y: 4 })).toEqual({ x: 1.5, y: 2 })
    expect(pinchMidpoint({ x: -10, y: 20 }, { x: 30, y: 40 })).toEqual({ x: 10, y: 30 })
  })

  it("lays out nodes horizontally and vertically with custom spacing", () => {
    const ids = ["a", "b", "c"]
    expect(computeAutoLayout(ids, "horizontal", { nodeWidth: 100, nodeHeight: 50, gapX: 20 })).toEqual({
      a: { x: 0, y: 0 },
      b: { x: 120, y: 0 },
      c: { x: 240, y: 0 },
    })
    expect(computeAutoLayout(ids, "vertical", { nodeHeight: 50, gapY: 10 })).toEqual({
      a: { x: 0, y: 0 },
      b: { x: 0, y: 60 },
      c: { x: 0, y: 120 },
    })
    expect(computeAutoLayout([], "horizontal")).toEqual({})
    expect(computeAutoLayout(["single"], "vertical")).toEqual({ single: { x: 0, y: 0 } })
  })

  it("fits and centers all nodes inside any viewport with padding", () => {
    const nodes = [
      { id: "a", x: 0, y: 0, width: 200, height: 100 },
      { id: "b", x: 400, y: 300, width: 200, height: 100 },
    ]
    const viewport = computeFitViewport(nodes, 1200, 800, 50)
    expect(viewport.zoom).toBeCloseTo(1.75, 5)
    expect(viewport.x).toBeCloseTo(75, 5)
    expect(viewport.y).toBeCloseTo(50, 5)
    for (const node of nodes) {
      const left = viewport.x + node.x * viewport.zoom
      const top = viewport.y + node.y * viewport.zoom
      const right = left + node.width * viewport.zoom
      const bottom = top + node.height * viewport.zoom
      expect(left).toBeGreaterThanOrEqual(50 - 0.01)
      expect(top).toBeGreaterThanOrEqual(50 - 0.01)
      expect(right).toBeLessThanOrEqual(1200 - 50 + 0.01)
      expect(bottom).toBeLessThanOrEqual(800 - 50 + 0.01)
    }
    // Content is centered.
    const boundsCenterX = viewport.x + (0 + 600 / 2) * viewport.zoom
    const boundsCenterY = viewport.y + (0 + 400 / 2) * viewport.zoom
    expect(boundsCenterX).toBeCloseTo(600, 5)
    expect(boundsCenterY).toBeCloseTo(400, 5)
  })

  it("handles empty nodes, zoom clamping and exact vertical fit", () => {
    expect(computeFitViewport([], 800, 600)).toEqual({ x: 0, y: 0, zoom: CANVAS_DEFAULT_ZOOM })
    const single = [{ id: "a", x: 0, y: 0, width: 400, height: 200 }]
    const fit = computeFitViewport(single, 1000, 600, 40)
    expect(fit.zoom).toBe(CANVAS_MAX_ZOOM)
    expect(fit.x).toBeCloseTo(140, 5)
    expect(fit.y).toBeCloseTo(120, 5)
    const huge = [{ id: "huge", x: 0, y: 0, width: 10000, height: 10000 }]
    expect(computeFitViewport(huge, 800, 600).zoom).toBe(CANVAS_MIN_ZOOM)
  })

  it("builds smooth cubic Bezier edge paths for horizontal and vertical directions", () => {
    expect(computeBezierEdgePath({ x: 0, y: 50 }, { x: 300, y: 150 }, "horizontal")).toBe(
      "M 0 50 C 150 50, 150 150, 300 150",
    )
    expect(computeBezierEdgePath({ x: 50, y: 0 }, { x: 150, y: 300 }, "vertical")).toBe(
      "M 50 0 C 50 150, 150 150, 150 300",
    )
    const shortEdge = computeBezierEdgePath({ x: 0, y: 0 }, { x: 10, y: 0 }, "horizontal")
    expect(shortEdge).toBe("M 0 0 C 40 0, -30 0, 10 0")
  })

  it("builds curved rework loop paths from a gate back to its target", () => {
    expect(computeReworkLoopPath({ x: 300, y: 100 }, { x: 100, y: 100 }, "horizontal")).toBe(
      "M 300 100 C 300 172, 100 172, 100 100",
    )
    expect(computeReworkLoopPath({ x: 100, y: 300 }, { x: 100, y: 100 }, "vertical")).toBe(
      "M 100 300 C 172 300, 172 100, 100 100",
    )
    const path = computeReworkLoopPath({ x: 0, y: 0 }, { x: 900, y: 400 }, "horizontal")
    expect(path.startsWith("M ")).toBe(true)
    expect(path).toContain(" C ")
    expect(path.endsWith("900 400")).toBe(true)
  })

  it("projects nodes and the visible viewport into minimap bounds", () => {
    const nodes = [
      { id: "a", x: 0, y: 0, width: 240, height: 112 },
      { id: "b", x: 320, y: 0, width: 240, height: 112 },
    ]
    const projection = computeMinimapProjection(
      nodes,
      { x: 0, y: 0, zoom: 1 },
      1000,
      600,
      200,
      140,
    )
    expect(projection.nodes).toHaveLength(2)
    expect(projection.scale).toBeGreaterThan(0)
    for (const rect of [...projection.nodes, projection.viewport]) {
      expect(rect.x).toBeGreaterThanOrEqual(0)
      expect(rect.y).toBeGreaterThanOrEqual(0)
      expect(rect.x + rect.width).toBeLessThanOrEqual(200.01)
      expect(rect.y + rect.height).toBeLessThanOrEqual(140.01)
    }
    const nodeA = projection.nodes.find((node) => node.id === "a")!
    const nodeB = projection.nodes.find((node) => node.id === "b")!
    expect(nodeB.x).toBeGreaterThan(nodeA.x)
    expect(nodeA.width).toBeCloseTo(240 * projection.scale, 1)
    expect(projection.viewport.width).toBeCloseTo((1000 / 1) * projection.scale, 1)
  })

  it("updates minimap viewport indicator for zoom and pan changes", () => {
    const nodes = [{ id: "a", x: 0, y: 0, width: 240, height: 112 }]
    const wide = computeMinimapProjection(nodes, { x: 0, y: 0, zoom: 0.5 }, 1000, 600, 200, 140)
    const tight = computeMinimapProjection(nodes, { x: -200, y: -100, zoom: 2 }, 1000, 600, 200, 140)
    expect(tight.scale).toBeGreaterThanOrEqual(wide.scale)
    expect(tight.viewport.width).toBeLessThan(wide.viewport.width)
    expect(tight.viewport.x).toBeGreaterThanOrEqual(0)
    expect(tight.viewport.y).toBeGreaterThanOrEqual(0)
    const empty = computeMinimapProjection([], { x: 0, y: 0, zoom: 1 }, 1000, 600, 200, 140)
    expect(empty.nodes).toEqual([])
    expect(empty.viewport.width).toBeGreaterThan(0)
  })
})
