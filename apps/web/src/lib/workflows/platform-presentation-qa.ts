import type { VisualProductionMode } from "./creator-skills"
import type { TrendFactoryPost } from "./trend-factory-seed"

export type PlatformPresentationCheck = {
  id: string
  label: string
  status: "pass" | "warn"
  detail: string
}

export type PlatformPresentationQaResult = {
  score: number
  passed: boolean
  checks: PlatformPresentationCheck[]
}

export function evaluatePlatformPresentationQA(
  post: Pick<
    TrendFactoryPost,
    "platform" | "format" | "hook" | "body" | "hashtags" | "aspectRatio" | "generatedImageUrl"
  >,
  options: {
    hasVisual?: boolean
    visualMode?: VisualProductionMode
  } = {},
): PlatformPresentationQaResult {
  const checks: PlatformPresentationCheck[] = []
  const hookLen = (post.hook ?? "").trim().length
  const firstLineLen = (post.hook ?? "").split("\n")[0]?.trim().length ?? 0

  // (a) Above-the-fold hook length by platform
  if (post.platform === "linkedin") {
    const ok = hookLen > 0 && hookLen <= 210
    checks.push({
      id: "fold_hook",
      label: "LinkedIn above-the-fold hook",
      status: ok ? "pass" : "warn",
      detail: ok
        ? `${hookLen}/210 chars — fits cleanly above LinkedIn "...see more" fold.`
        : `${hookLen} chars exceeds 210-char LinkedIn fold; tighten the opening two lines.`,
    })
  } else if (post.platform === "facebook") {
    const ok = hookLen > 0 && hookLen <= 180
    checks.push({
      id: "fold_hook",
      label: "Facebook above-the-fold opener",
      status: ok ? "pass" : "warn",
      detail: ok
        ? `${hookLen}/180 chars — visible above Facebook "See more" cutoff.`
        : `${hookLen} chars exceeds 180-char Facebook fold; shorten the opening story hook.`,
    })
  } else if (post.platform === "x_threads") {
    const ok = firstLineLen > 0 && hookLen <= 280
    checks.push({
      id: "fold_hook",
      label: "X / Threads 280-char rhythm",
      status: ok ? "pass" : "warn",
      detail: ok
        ? `${hookLen}/280 chars — crisp standalone feed hook.`
        : `${hookLen} chars exceeds 280-char X single-card rhythm; split into tighter lines.`,
    })
  } else if (post.platform === "reels_9x16") {
    const ok = hookLen > 0 && hookLen <= 150
    checks.push({
      id: "fold_hook",
      label: "0-3s spoken Reels hook",
      status: ok ? "pass" : "warn",
      detail: ok
        ? `${hookLen}/150 chars — lands naturally inside the first 3 seconds.`
        : `${hookLen} chars may run past 3 seconds spoken; trim to under 22 words.`,
    })
  } else {
    const ok = hookLen > 0 && hookLen <= 220
    checks.push({
      id: "fold_hook",
      label: "Website / Newsletter lead",
      status: ok ? "pass" : "warn",
      detail: ok
        ? `${hookLen}/220 chars — clean scannable article deck.`
        : `${hookLen} chars is long for a hero lead; keep under 220 chars.`,
    })
  }

  // (b) Mobile paragraph density (<= 3 lines / ~240 chars per paragraph) & hashtag discipline
  const paragraphs = (post.body ?? "")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
  const denseParagraphs = paragraphs.filter((p) => p.length > 260).length
  const hashtagCount = post.hashtags?.length ?? 0
  const densityOk = denseParagraphs === 0 && hashtagCount <= 5
  checks.push({
    id: "mobile_density",
    label: "Mobile scannability & hashtags",
    status: densityOk ? "pass" : "warn",
    detail: densityOk
      ? `${paragraphs.length} clean blocks (<= 3 mobile lines) · ${hashtagCount} focused hashtags.`
      : `${denseParagraphs > 0 ? `${denseParagraphs} dense paragraph(s) > 3 mobile lines` : "Blocks clean"}${hashtagCount > 5 ? ` · ${hashtagCount} hashtags exceeds max 5` : ""}.`,
  })

  // (c) Platform aspect ratio & 9:16 safe-zone match
  const validRatios: Record<TrendFactoryPost["platform"], readonly TrendFactoryPost["aspectRatio"][]> = {
    linkedin: ["4:5", "1:1", "16:9"],
    facebook: ["4:5", "1:1"],
    x_threads: ["16:9", "1:1"],
    reels_9x16: ["9:16"],
    website: ["16:9", "4:5"],
  }
  const ratioOk = validRatios[post.platform].includes(post.aspectRatio)
  checks.push({
    id: "aspect_safe_zone",
    label: post.platform === "reels_9x16" ? "9:16 vertical & safe-zone fit" : "Native aspect ratio fit",
    status: ratioOk ? "pass" : "warn",
    detail: ratioOk
      ? post.platform === "reels_9x16"
        ? "9:16 vertical composition clears bottom caption and right action rail dead zones."
        : `${post.aspectRatio} matches ${post.platform} native feed framing.`
      : `${post.aspectRatio} is non-native for ${post.platform} (recommended: ${validRatios[post.platform].join(" or ")}).`,
  })

  // (d) Visual asset readiness (Code Render / Hybrid / Generated OpenAI image)
  const mode = options.visualMode ?? "code_render"
  const visualReady = Boolean(
    options.hasVisual || post.generatedImageUrl || mode === "code_render" || mode === "hybrid_composite",
  )
  checks.push({
    id: "visual_asset",
    label: "Visual asset readiness",
    status: visualReady ? "pass" : "warn",
    detail: post.generatedImageUrl
      ? "Generated image asset attached and ready for publish."
      : mode === "code_render"
        ? "Deterministic Remotion Brand Canvas ready for instant PNG / MP4 render."
        : mode === "hybrid_composite"
          ? "Hybrid Brand Overlay ready; generate or attach a clean background scene."
          : "No generated visual attached yet; generate with OpenAI or switch to Code Render.",
  })

  const warnCount = checks.filter((c) => c.status === "warn").length
  const score = Math.max(40, 100 - warnCount * 15)
  return {
    score,
    passed: score >= 85,
    checks,
  }
}
