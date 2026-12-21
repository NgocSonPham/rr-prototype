"use client"

import * as React from "react"
import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClipboardCopyIcon,
  Code2Icon,
  DownloadIcon,
  FilmIcon,
  LayersIcon,
  PauseIcon,
  PlayIcon,
  RotateCcwIcon,
  SparklesIcon,
  Volume2Icon,
  VolumeXIcon,
} from "lucide-react"
import { getClient } from "../../lib/data/client"
import {
  createBrowserVoiceAdapter,
  type VoiceAdapter,
  type VoiceTtsEngine,
} from "../../lib/pin-widget/index"
import {
  extractShotcraftKeyframes,
  generateShotcraftRemotionTsx,
  REEL_BEAT_SCENE_ASSETS,
  renderShotcraftPosterSvg,
  resolveBrandCanvasTheme,
  selectShotRecipe,
  type BrandCanvasTheme,
  type ShotRecipeId,
  type TrendFactoryPost,
} from "../../lib/workflows/index"
import { cn } from "../../lib/utils"

const REEL_TOTAL_SECONDS = 55

export const SHOT_RECIPE_OPTIONS: ReadonlyArray<{ id: ShotRecipeId; label: string }> = [
  { id: "contrast_split", label: "Contrast Split" },
  { id: "book_launch_3d", label: "3D Book Launch" },
  { id: "framework_steps", label: "Framework Steps" },
  { id: "metric_slam", label: "Metric Slam" },
  { id: "motion_reel_9x16", label: "9:16 Reel" },
]

function parseCarouselSlideCount(post: TrendFactoryPost): number {
  const lines = post.body
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
  const slideLines = lines.filter((l) => /^(?:slide\s*\d+|check\s+\w+|\d+[.)])/i.test(l))
  return slideLines.length >= 2 ? Math.min(slideLines.length, 6) : 3
}

function canvasDimensionsForRatio(ratio: TrendFactoryPost["aspectRatio"]): { width: number; height: number } {
  switch (ratio) {
    case "1:1":
      return { width: 1080, height: 1080 }
    case "16:9":
      return { width: 1280, height: 720 }
    case "9:16":
      return { width: 1080, height: 1920 }
    case "4:5":
    default:
      return { width: 1080, height: 1350 }
  }
}

export function buildBrandPosterSvg(
  post: TrendFactoryPost,
  options: {
    brandTheme?: Partial<BrandCanvasTheme>
    recipeOverride?: ShotRecipeId
    slideIndex?: number
    beatIndex?: number
    backgroundImageUrl?: string
    referenceBadges?: string[]
    showSafeZones?: boolean
    /** Legacy compatibility flags kept for callers */
    slideHeading?: string
    slideBody?: string
    beatLabel?: string
    beatCaption?: string
    includeLogo?: boolean
    includeBookBadge?: boolean
    hybridTransparentBg?: boolean
  } = {},
): string {
  const mergedBadges = [...(options.referenceBadges ?? [])]
  if (options.includeLogo && !mergedBadges.includes("Brand Logo")) {
    mergedBadges.push("Brand Logo")
  }
  if (options.includeBookBadge && !mergedBadges.includes("Book 2 Cover")) {
    mergedBadges.push("Book 2 Cover")
  }
  return renderShotcraftPosterSvg(post, options.brandTheme, {
    recipeOverride: options.recipeOverride,
    slideIndex: options.slideIndex,
    beatIndex: options.beatIndex,
    backgroundImageUrl: options.backgroundImageUrl,
    referenceBadges: mergedBadges.length > 0 ? mergedBadges : undefined,
    showSafeZones: options.showSafeZones,
  })
}

export function buildRemotionTsxSource(
  post: TrendFactoryPost,
  options?: {
    brandTheme?: Partial<BrandCanvasTheme>
    recipeOverride?: ShotRecipeId
    includeAudioTrack?: boolean
  },
): string {
  return generateShotcraftRemotionTsx(post, options?.brandTheme, {
    recipeOverride: options?.recipeOverride,
    includeAudioTrack: options?.includeAudioTrack ?? post.format === "video_9x16",
  })
}

export function RemotionBrandRenderer({
  post,
  mode,
  backgroundImageUrl,
  brandTheme,
  referenceBadges,
  includeLogo = true,
  includeBookBadge = true,
  recipeOverride: controlledRecipeOverride,
  onRecipeChange,
  onCapturedPng,
}: {
  post: TrendFactoryPost
  mode: "code_render" | "hybrid_composite"
  backgroundImageUrl?: string
  brandTheme?: Partial<BrandCanvasTheme>
  referenceBadges?: string[]
  includeLogo?: boolean
  includeBookBadge?: boolean
  recipeOverride?: ShotRecipeId | null
  onRecipeChange?: (recipe: ShotRecipeId) => void
  onCapturedPng?: (pngDataUrl: string) => void
}) {
  const autoSelection = React.useMemo(() => selectShotRecipe(post), [post])
  const [localRecipeOverride, setLocalRecipeOverride] = React.useState<{
    postId: string
    recipe: ShotRecipeId
  } | null>(null)

  const activeRecipe: ShotRecipeId =
    controlledRecipeOverride ??
    (localRecipeOverride?.postId === post.id ? localRecipeOverride.recipe : autoSelection.recipe)

  const isVideo = post.format === "video_9x16" || activeRecipe === "motion_reel_9x16"
  const isCarousel = post.format === "carousel" || activeRecipe === "framework_steps"
  const slideCount = React.useMemo(() => parseCarouselSlideCount(post), [post])

  const resolvedTheme = React.useMemo(() => resolveBrandCanvasTheme(brandTheme), [brandTheme])

  const keyframes = React.useMemo(
    () => extractShotcraftKeyframes(post, resolvedTheme),
    [post, resolvedTheme],
  )

  const [slideState, setSlideState] = React.useState<{ postId: string; index: number }>({
    postId: post.id,
    index: 0,
  })
  const activeSlideIndex =
    slideState.postId === post.id && slideState.index < slideCount ? slideState.index : 0

  const [isPlaying, setIsPlaying] = React.useState(false)
  const [currentSec, setCurrentSec] = React.useState(0)
  const [showCode, setShowCode] = React.useState(false)
  const [copiedTsx, setCopiedTsx] = React.useState(false)
  const [exportState, setExportState] = React.useState<"idle" | "done">("idle")

  // Azure Neural TTS Voiceover state (with graceful browser speechSynthesis fallback)
  const [voiceoverEnabled, setVoiceoverEnabled] = React.useState(false)
  const [voiceEngine, setVoiceEngine] = React.useState<VoiceTtsEngine | null>(null)
  const [isSpeaking, setIsSpeaking] = React.useState(false)
  const voiceAdapterRef = React.useRef<VoiceAdapter | null>(null)
  const lastSpokenBeatRef = React.useRef<string | null>(null)

  const stopVoiceoverAudio = React.useCallback(() => {
    voiceAdapterRef.current?.stopSpeaking()
    lastSpokenBeatRef.current = null
  }, [])

  const stopVoiceover = React.useCallback(() => {
    stopVoiceoverAudio()
    setIsSpeaking(false)
  }, [stopVoiceoverAudio])

  const ensureVoiceAdapter = React.useCallback((): VoiceAdapter => {
    if (voiceAdapterRef.current) return voiceAdapterRef.current
    const adapter = createBrowserVoiceAdapter({
      lang: "en-US",
      ttsEndpoint: "/api/voice/tts",
      getAuthToken: async () => {
        try {
          const client = getClient()
          if (!client) return null
          const res = await client.auth.getSession()
          return res?.data?.session?.access_token ?? null
        } catch {
          return null
        }
      },
    })
    voiceAdapterRef.current = adapter
    return adapter
  }, [])

  // Cleanup voiceover audio on unmount or post change
  React.useEffect(() => {
    return () => {
      voiceAdapterRef.current?.dispose()
      voiceAdapterRef.current = null
    }
  }, [])

  React.useEffect(() => {
    stopVoiceoverAudio()
  }, [post.id, stopVoiceoverAudio])

  const activeBeatIndex = React.useMemo(() => {
    let idx = 0
    for (let i = 0; i < keyframes.length; i += 1) {
      if (currentSec >= (keyframes[i]?.timeSec ?? 0)) {
        idx = i
      }
    }
    return idx
  }, [keyframes, currentSec])

  const activeKeyframe = keyframes[activeBeatIndex] ?? keyframes[0]
  const activeReelSceneUrl =
    REEL_BEAT_SCENE_ASSETS[activeBeatIndex % REEL_BEAT_SCENE_ASSETS.length] ??
    post.generatedImageUrl ??
    "/demo/workoptional/book2-moonlit-launch.jpg"

  // Playback loop for 9:16 Motion Player
  React.useEffect(() => {
    if (!isPlaying || !isVideo) return
    let rafId = 0
    let lastTs = performance.now()
    const tick = (now: number) => {
      const dt = (now - lastTs) / 1000
      lastTs = now
      setCurrentSec((prev) => {
        const next = prev + dt
        if (next >= REEL_TOTAL_SECONDS) {
          setIsPlaying(false)
          return 0
        }
        return next
      })
      rafId = window.requestAnimationFrame(tick)
    }
    rafId = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(rafId)
  }, [isPlaying, isVideo])

  // Narrate active beat via Azure Neural TTS (or browser speechSynthesis fallback) while playing with voiceover enabled
  React.useEffect(() => {
    if (!isVideo || !voiceoverEnabled || !isPlaying || !activeKeyframe) {
      stopVoiceoverAudio()
      return
    }
    const beatKey = `${post.id}:${activeKeyframe.id}`
    if (lastSpokenBeatRef.current === beatKey) return
    lastSpokenBeatRef.current = beatKey

    const spokenScript = `${activeKeyframe.headline}. ${activeKeyframe.caption}`.trim()
    const adapter = ensureVoiceAdapter()
    adapter.speak(spokenScript, {
      onEngineChange: (engine) => setVoiceEngine(engine),
      onStart: () => setIsSpeaking(true),
      onEnd: () => setIsSpeaking(false),
      onError: () => setIsSpeaking(false),
    })
  }, [
    isVideo,
    voiceoverEnabled,
    isPlaying,
    activeKeyframe,
    post.id,
    ensureVoiceAdapter,
    stopVoiceoverAudio,
  ])

  const computedBadges = React.useMemo(() => {
    if (referenceBadges && referenceBadges.length > 0) return referenceBadges
    const list: string[] = []
    if (mode === "hybrid_composite") {
      if (includeLogo) list.push("Brand Logo")
      if (includeBookBadge) list.push("Book 2 Cover")
    }
    return list.length > 0 ? list : undefined
  }, [referenceBadges, mode, includeLogo, includeBookBadge])

  const svgMarkup = React.useMemo(
    () =>
      buildBrandPosterSvg(post, {
        brandTheme: resolvedTheme,
        recipeOverride: activeRecipe,
        slideIndex: isCarousel ? activeSlideIndex : undefined,
        beatIndex: isVideo ? activeBeatIndex : 0,
        backgroundImageUrl: mode === "hybrid_composite" ? backgroundImageUrl : undefined,
        referenceBadges: computedBadges,
      }),
    [
      post,
      resolvedTheme,
      activeRecipe,
      isCarousel,
      activeSlideIndex,
      isVideo,
      activeBeatIndex,
      mode,
      backgroundImageUrl,
      computedBadges,
    ],
  )

  const svgDataUri = React.useMemo(
    () => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`,
    [svgMarkup],
  )

  const remotionTsx = React.useMemo(
    () =>
      buildRemotionTsxSource(post, {
        brandTheme: resolvedTheme,
        recipeOverride: activeRecipe,
        includeAudioTrack: voiceoverEnabled || isVideo,
      }),
    [post, resolvedTheme, activeRecipe, voiceoverEnabled, isVideo],
  )

  const handleSelectRecipe = (recipe: ShotRecipeId) => {
    setLocalRecipeOverride({ postId: post.id, recipe })
    onRecipeChange?.(recipe)
    if (recipe !== "motion_reel_9x16") {
      setIsPlaying(false)
      stopVoiceover()
    }
  }

  const handleExportPng = async () => {
    if (typeof window === "undefined" || typeof document === "undefined") return
    const ratio = activeRecipe === "motion_reel_9x16" ? "9:16" : post.aspectRatio
    const { width, height } = canvasDimensionsForRatio(ratio)
    const canvas = document.createElement("canvas")
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    const loadImg = (src: string) =>
      new Promise<HTMLImageElement | null>((resolve) => {
        const img = new window.Image()
        img.crossOrigin = "anonymous"
        img.onload = () => resolve(img)
        img.onerror = () => resolve(null)
        img.src = src
      })

    if (isVideo) {
      const sceneImg = await loadImg(activeReelSceneUrl)
      if (sceneImg) {
        ctx.drawImage(sceneImg, 0, 0, width, height)
      }
      ctx.fillStyle = "rgba(11, 18, 32, 0.45)"
      ctx.fillRect(0, 0, width, height)
    } else if (mode === "hybrid_composite" && backgroundImageUrl) {
      const bgImg = await loadImg(backgroundImageUrl)
      if (bgImg) {
        ctx.drawImage(bgImg, 0, 0, width, height)
      }
    }

    const overlayImg = await loadImg(svgDataUri)
    if (overlayImg && !isVideo) {
      ctx.drawImage(overlayImg, 0, 0, width, height)
    } else if (isVideo && activeKeyframe) {
      // Draw crisp safe-zone kinetic caption card onto exported 9:16 PNG
      ctx.fillStyle = "rgba(11, 18, 32, 0.82)"
      ctx.fillRect(56, height - 560, width - 112, 300)
      ctx.fillStyle = "#DC2626"
      ctx.fillRect(88, height - 524, 210, 42)
      ctx.fillStyle = "#F8FAFC"
      ctx.font = "700 22px system-ui, sans-serif"
      ctx.fillText(activeKeyframe.label, 108, height - 496)
      ctx.font = "800 42px system-ui, sans-serif"
      ctx.fillText(activeKeyframe.headline.slice(0, 34), 88, height - 420)
      ctx.fillStyle = "#CBD5E1"
      ctx.font = "500 26px system-ui, sans-serif"
      ctx.fillText(activeKeyframe.caption.slice(0, 56), 88, height - 356)
    }

    try {
      const pngDataUrl = canvas.toDataURL("image/png")
      onCapturedPng?.(pngDataUrl)
      const link = document.createElement("a")
      link.href = pngDataUrl
      link.download = `${post.id}-${activeRecipe}-${mode}.png`
      link.click()
      setExportState("done")
      window.setTimeout(() => setExportState("idle"), 1800)
    } catch {
      /* ignore tainted canvas in cross-origin demo environments */
    }
  }

  const handleCopyTsx = async () => {
    try {
      await navigator.clipboard?.writeText(remotionTsx)
    } catch {
      /* ignore clipboard block */
    }
    setCopiedTsx(true)
    window.setTimeout(() => setCopiedTsx(false), 1800)
  }

  const effectiveAspect = activeRecipe === "motion_reel_9x16" ? "9:16" : post.aspectRatio
  const aspectClass =
    effectiveAspect === "16:9"
      ? "aspect-video max-w-full"
      : effectiveAspect === "1:1"
        ? "aspect-square max-w-[380px]"
        : effectiveAspect === "9:16"
          ? "aspect-[9/16] max-w-[245px]"
          : "aspect-[4/5] max-w-[340px]"

  return (
    <div
      data-testid="remotion-brand-renderer"
      data-render-mode={mode}
      data-shot-recipe={activeRecipe}
      className="space-y-3 rounded-xl border border-border-strong/75 bg-card p-3.5"
    >
      {/* Top Renderer Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-foreground">
          {isVideo ? (
            <FilmIcon className="size-3.5 text-primary" aria-hidden="true" />
          ) : (
            <LayersIcon className="size-3.5 text-primary" aria-hidden="true" />
          )}
          <span>
            {mode === "hybrid_composite"
              ? "Hybrid Composite Layer (AI Scene + Brand Shotcraft)"
              : isVideo
                ? "Remotion 9:16 Motion Player (30fps)"
                : isCarousel
                  ? `Shotcraft Carousel (${activeSlideIndex + 1}/${slideCount})`
                  : "Remotion Brand Shotcraft Canvas"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="remotion-export-png-btn"
            onClick={() => void handleExportPng()}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border-strong/80 bg-card px-2 text-[11px] font-medium text-foreground hover:bg-muted"
          >
            {exportState === "done" ? (
              <>
                <CheckIcon className="size-3 text-emerald-600" aria-hidden="true" />
                Exported PNG
              </>
            ) : (
              <>
                <DownloadIcon className="size-3" aria-hidden="true" />
                Export PNG
              </>
            )}
          </button>

          <button
            type="button"
            data-testid="remotion-toggle-tsx-btn"
            onClick={() => setShowCode((s) => !s)}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border-strong/80 bg-card px-2 text-[11px] font-medium text-foreground hover:bg-muted"
          >
            <Code2Icon className="size-3" aria-hidden="true" />
            {showCode ? "Hide TSX" : "Remotion TSX"}
          </button>
        </div>
      </div>

      {/* Interactive Shot Recipe Switcher */}
      <div
        role="group"
        aria-label="Shotcraft visual recipe"
        data-testid="shot-recipe-switcher"
        className="flex flex-wrap items-center gap-1.5"
      >
        <span className="inline-flex items-center gap-1 pr-1 text-[10.5px] font-semibold tracking-wide text-muted-foreground uppercase">
          <SparklesIcon className="size-3 text-primary" aria-hidden="true" />
          Recipe
        </span>
        {SHOT_RECIPE_OPTIONS.map((opt) => {
          const isSelected = activeRecipe === opt.id
          const isAuto = autoSelection.recipe === opt.id
          return (
            <button
              key={opt.id}
              type="button"
              data-testid={`shot-recipe-${opt.id}`}
              aria-pressed={isSelected}
              onClick={() => handleSelectRecipe(opt.id)}
              className={cn(
                "inline-flex h-6.5 cursor-pointer items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors",
                isSelected
                  ? "border-foreground bg-foreground text-background"
                  : "border-border-strong/75 bg-muted/25 text-foreground/85 hover:bg-muted hover:text-foreground",
              )}
            >
              <span>{opt.label}</span>
              {isAuto && (
                <span
                  className={cn(
                    "rounded px-1 py-px text-[9.5px] font-semibold uppercase",
                    isSelected
                      ? "bg-background/20 text-background"
                      : "bg-primary-soft/60 text-primary",
                  )}
                >
                  Auto
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* Live Preview Stage */}
      <div className="flex flex-col items-center rounded-xl border border-border/80 bg-muted/35 p-4">
        <div
          className={cn(
            "relative w-full overflow-hidden rounded-xl border border-border-strong/80 bg-slate-950 shadow-sm",
            aspectClass,
          )}
        >
          {isVideo ? (
            <>
              {/* Full-bleed real cinematic WorkOptional scene photo */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeReelSceneUrl}
                alt={`${activeKeyframe?.label ?? "9:16 scene"} — ${post.title}`}
                data-testid="reel-active-scene-img"
                className="absolute inset-0 size-full object-cover transition-opacity duration-300"
              />
              {/* Subtle studio top & bottom dark scrims for crisp safe-zone legibility */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/60 via-slate-950/15 to-slate-950/90"
              />

              {/* Top-left WorkOptional Wave Logo */}
              <div className="absolute top-2.5 left-2.5 z-20 inline-flex items-center gap-1.5 rounded-full bg-slate-950/75 py-1 pr-2.5 pl-1.5 backdrop-blur-xs ring-1 ring-white/15">
                <span className="grid size-5 place-items-center overflow-hidden rounded-full bg-white p-0.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/demo/workoptional/logo-wave.png"
                    alt="WorkOptional wave logo"
                    className="size-full object-contain"
                  />
                </span>
                <span className="text-[10px] font-semibold tracking-wide text-white">
                  {resolvedTheme.companyName}
                </span>
              </div>

              {/* Safe-Zone Kinetic Subtitle Card (above bottom platform caption dead-zone) */}
              {activeKeyframe && (
                <div
                  data-testid="reel-kinetic-caption-card"
                  className="absolute inset-x-3 bottom-12 z-20 rounded-xl bg-slate-950/80 p-3 text-left backdrop-blur-sm ring-1 ring-white/15"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="rounded bg-primary px-1.5 py-0.5 font-mono text-[9.5px] font-bold tracking-wide text-primary-foreground">
                      {activeKeyframe.label}
                    </span>
                    <span className="font-mono text-[9px] font-semibold tracking-wider text-sky-300 uppercase">
                      {activeKeyframe.highlightWord}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[12.5px] leading-snug font-bold text-white">
                    {activeKeyframe.headline}
                  </p>
                  <p className="mt-1 line-clamp-2 text-[10.5px] leading-snug text-slate-200/90">
                    {activeKeyframe.caption}
                  </p>
                </div>
              )}

              <div className="absolute right-2.5 bottom-2.5 z-20 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                {currentSec.toFixed(1)}s / {REEL_TOTAL_SECONDS}s
              </div>
            </>
          ) : (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={svgDataUri}
              alt={`Brand-locked preview for ${post.title}`}
              className="relative z-10 size-full object-contain"
            />
          )}
        </div>

        {/* Carousel Slide Switcher */}
        {isCarousel && slideCount > 1 && (
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              aria-label="Previous slide"
              disabled={activeSlideIndex === 0}
              onClick={() =>
                setSlideState({ postId: post.id, index: Math.max(0, activeSlideIndex - 1) })
              }
              className="grid size-7 cursor-pointer place-items-center rounded-md border border-border-strong/75 bg-card text-foreground hover:bg-muted disabled:opacity-40"
            >
              <ChevronLeftIcon className="size-3.5" aria-hidden="true" />
            </button>
            <span className="font-mono text-[11px] font-medium text-muted-foreground">
              Slide {activeSlideIndex + 1} of {slideCount}
            </span>
            <button
              type="button"
              aria-label="Next slide"
              disabled={activeSlideIndex >= slideCount - 1}
              onClick={() =>
                setSlideState({
                  postId: post.id,
                  index: Math.min(slideCount - 1, activeSlideIndex + 1),
                })
              }
              className="grid size-7 cursor-pointer place-items-center rounded-md border border-border-strong/75 bg-card text-foreground hover:bg-muted disabled:opacity-40"
            >
              <ChevronRightIcon className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Playable 9:16 Motion Timeline Controls + Azure Neural Voiceover + Director's 4-Keyframe Strip */}
        {isVideo && (
          <div
            data-testid="remotion-motion-controls"
            className="mt-3 w-full space-y-3 rounded-lg border border-border-strong/75 bg-card p-3"
          >
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="remotion-play-toggle"
                aria-label={isPlaying ? "Pause motion preview" : "Play motion preview"}
                onClick={() => {
                  if (isPlaying) {
                    setIsPlaying(false)
                    stopVoiceover()
                  } else {
                    setIsPlaying(true)
                  }
                }}
                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md bg-foreground px-2.5 text-[11px] font-semibold text-background hover:opacity-90"
              >
                {isPlaying ? (
                  <>
                    <PauseIcon className="size-3" aria-hidden="true" />
                    Pause
                  </>
                ) : (
                  <>
                    <PlayIcon className="size-3 fill-current" aria-hidden="true" />
                    Play 9:16
                  </>
                )}
              </button>

              <button
                type="button"
                aria-label="Restart timeline"
                onClick={() => {
                  setIsPlaying(false)
                  stopVoiceover()
                  setCurrentSec(0)
                }}
                className="grid size-7 cursor-pointer place-items-center rounded-md border border-border-strong/75 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <RotateCcwIcon className="size-3" aria-hidden="true" />
              </button>

              <input
                type="range"
                aria-label="Motion timeline scrubber"
                min={0}
                max={REEL_TOTAL_SECONDS}
                step={0.5}
                value={currentSec}
                onChange={(e) => {
                  setIsPlaying(false)
                  stopVoiceover()
                  setCurrentSec(Number(e.target.value))
                }}
                className="h-1.5 min-w-[90px] flex-1 cursor-pointer accent-primary"
              />

              <span className="shrink-0 font-mono text-[10.5px] text-muted-foreground">
                {Math.round(currentSec * 30)}f
              </span>

              <button
                type="button"
                data-testid="remotion-voiceover-toggle"
                aria-pressed={voiceoverEnabled}
                onClick={() => {
                  const next = !voiceoverEnabled
                  setVoiceoverEnabled(next)
                  if (!next) {
                    stopVoiceover()
                  }
                }}
                className={cn(
                  "inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-[11px] font-medium transition-colors",
                  voiceoverEnabled
                    ? "border-primary bg-primary-soft/45 text-primary"
                    : "border-border-strong/80 bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {voiceoverEnabled ? (
                  <Volume2Icon className="size-3.5" aria-hidden="true" />
                ) : (
                  <VolumeXIcon className="size-3.5" aria-hidden="true" />
                )}
                <span>Voiceover (Azure TTS)</span>
                {voiceoverEnabled && isPlaying && isSpeaking && (
                  <span className="rounded bg-primary/15 px-1 py-px font-mono text-[9.5px] font-semibold">
                    {voiceEngine === "azure-neural" ? "Azure" : "Voice"}
                  </span>
                )}
              </button>
            </div>

            {/* Director's 4-Keyframe QA Strip */}
            <div data-testid="shotcraft-keyframe-strip" className="space-y-1.5">
              <div className="flex items-center justify-between text-[10.5px] font-semibold tracking-wide text-muted-foreground uppercase">
                <span>Director&apos;s 4-Keyframe QA Strip</span>
                <span className="font-mono text-[10px] font-normal normal-case">
                  Click any beat to scrub
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {keyframes.map((kf) => {
                  const isActive = activeBeatIndex === kf.beatIndex
                  const sceneUrl =
                    REEL_BEAT_SCENE_ASSETS[kf.beatIndex % REEL_BEAT_SCENE_ASSETS.length] ??
                    "/demo/workoptional/book2-moonlit-launch.jpg"
                  return (
                    <button
                      key={kf.id}
                      type="button"
                      data-testid={`shotcraft-keyframe-${kf.beatIndex}`}
                      aria-pressed={isActive}
                      onClick={() => {
                        setIsPlaying(false)
                        stopVoiceover()
                        setCurrentSec(kf.timeSec)
                      }}
                      className={cn(
                        "group flex cursor-pointer flex-col overflow-hidden rounded-lg border text-left transition-colors",
                        isActive
                          ? "border-primary bg-primary-soft/25 ring-1 ring-primary/40"
                          : "border-border-strong/75 bg-muted/20 hover:border-foreground/40",
                      )}
                    >
                      <div className="relative aspect-[9/16] w-full overflow-hidden bg-slate-950">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={sceneUrl}
                          alt={`${kf.label} cinematic scene`}
                          className="size-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                        />
                      </div>
                      <div className="space-y-0.5 p-2">
                        <span
                          className={cn(
                            "inline-block rounded px-1.5 py-0.5 font-mono text-[9.5px] font-bold",
                            isActive
                              ? "bg-primary text-primary-foreground"
                              : "bg-muted text-foreground/85",
                          )}
                        >
                          {kf.label}
                        </span>
                        <div className="truncate text-[10.5px] font-semibold text-foreground">
                          {kf.headline}
                        </div>
                        <div className="truncate text-[9.5px] text-muted-foreground">
                          {kf.highlightWord}
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Expandable Remotion TSX Source Drawer */}
      {showCode && (
        <div
          data-testid="remotion-tsx-panel"
          className="space-y-2 rounded-lg border border-border-strong/75 bg-muted/30 p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-semibold text-foreground">
              {post.id}.{activeRecipe}.remotion.tsx
            </span>
            <button
              type="button"
              data-testid="remotion-copy-tsx-btn"
              onClick={() => void handleCopyTsx()}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border-strong/75 bg-card px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted"
            >
              {copiedTsx ? (
                <>
                  <CheckIcon className="size-3 text-emerald-600" aria-hidden="true" />
                  Copied TSX
                </>
              ) : (
                <>
                  <ClipboardCopyIcon className="size-3" aria-hidden="true" />
                  Copy Remotion TSX
                </>
              )}
            </button>
          </div>
          <pre className="max-h-56 overflow-auto rounded-md border border-border bg-card p-2.5 font-mono text-[10.5px] leading-relaxed text-foreground/90">
            {remotionTsx}
          </pre>
        </div>
      )}
    </div>
  )
}
