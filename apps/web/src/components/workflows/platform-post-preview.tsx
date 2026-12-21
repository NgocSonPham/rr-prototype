"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import {
  AlertTriangleIcon,
  BookmarkIcon,
  CheckCircle2Icon,
  ChevronDownIcon,
  ChevronRightIcon,
  GlobeIcon,
  HeartIcon,
  Maximize2Icon,
  MessageCircleIcon,
  Repeat2Icon,
  Share2Icon,
  ShieldCheckIcon,
  SmartphoneIcon,
  XIcon,
} from "lucide-react"
import {
  evaluatePlatformPresentationQA,
  type BrandCanvasTheme,
  type PlatformPresentationQaResult,
  type ShotRecipeId,
  type TrendFactoryPost,
  type VisualProductionMode,
} from "../../lib/workflows/index"
import { cn } from "../../lib/utils"
import { PostPreview } from "../post-preview"
import { buildBrandPosterSvg } from "./remotion-brand-renderer"

export function PresentationQaStrip({
  contentQaScore,
  presentationQa,
  testId = "two-axis-qa-strip",
}: {
  contentQaScore?: number
  presentationQa: PlatformPresentationQaResult
  testId?: string
}) {
  const [expanded, setExpanded] = React.useState(false)
  const warnCount = presentationQa.checks.filter((c) => c.status === "warn").length

  return (
    <div
      data-testid={testId}
      className="rounded-xl border border-border-strong/75 bg-muted/20 p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {typeof contentQaScore === "number" && (
            <span
              data-testid="inspector-qa-score"
              className={cn(
                "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold",
                contentQaScore >= 85
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                  : "border-destructive/35 bg-danger-soft/70 text-destructive",
              )}
            >
              <ShieldCheckIcon className="size-3" aria-hidden="true" />
              Content QA {contentQaScore}/100
            </span>
          )}

          <span
            data-testid="presentation-qa-score"
            className={cn(
              "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold",
              presentationQa.passed
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                : "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300",
            )}
          >
            {presentationQa.passed ? (
              <CheckCircle2Icon className="size-3" aria-hidden="true" />
            ) : (
              <AlertTriangleIcon className="size-3" aria-hidden="true" />
            )}
            Presentation QA {presentationQa.score}/100
          </span>
        </div>

        <button
          type="button"
          data-testid="toggle-presentation-qa-checks"
          onClick={() => setExpanded((e) => !e)}
          className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
        >
          <span>
            {warnCount === 0
              ? `All ${presentationQa.checks.length} checks passed`
              : `${warnCount} check${warnCount === 1 ? "" : "s"} to review`}
          </span>
          {expanded ? (
            <ChevronDownIcon className="size-3.5" aria-hidden="true" />
          ) : (
            <ChevronRightIcon className="size-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      {expanded && (
        <ul
          data-testid="presentation-qa-checks-list"
          className="mt-2.5 space-y-1.5 border-t border-border/75 pt-2.5 text-[11.5px]"
        >
          {presentationQa.checks.map((chk) => (
            <li key={chk.id} className="flex items-start gap-2">
              {chk.status === "pass" ? (
                <CheckCircle2Icon className="mt-0.5 size-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
              ) : (
                <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0 text-amber-600" aria-hidden="true" />
              )}
              <div className="min-w-0">
                <span className="font-semibold text-foreground">{chk.label}: </span>
                <span className="text-muted-foreground">{chk.detail}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function PlatformPostPreview({
  post,
  visualMode,
  orgName = "WorkOptional",
  avatarUrl,
  tagline,
  backgroundImageUrl,
  brandTheme,
  recipeOverride,
  hideQaStrip = false,
  hideFullPreview = false,
  modalFooter,
}: {
  post: TrendFactoryPost
  visualMode: VisualProductionMode
  orgName?: string
  avatarUrl?: string
  tagline?: string
  backgroundImageUrl?: string
  brandTheme?: Partial<BrandCanvasTheme>
  recipeOverride?: ShotRecipeId
  hideQaStrip?: boolean
  hideFullPreview?: boolean
  /** Optional footer slot rendered inside the Fullscreen Review Modal (e.g. Approve GO / Request Changes). */
  modalFooter?: React.ReactNode
}) {
  const [showSafeZone, setShowSafeZone] = React.useState(true)
  const [fullscreenOpen, setFullscreenOpen] = React.useState(false)

  React.useEffect(() => {
    if (!fullscreenOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFullscreenOpen(false)
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [fullscreenOpen])

  const deterministicSvgUri = React.useMemo(() => {
    const svg = buildBrandPosterSvg(post, {
      brandTheme,
      recipeOverride,
      backgroundImageUrl: visualMode === "hybrid_composite" ? backgroundImageUrl : undefined,
      hybridTransparentBg: visualMode === "hybrid_composite" && Boolean(backgroundImageUrl),
    })
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  }, [post, visualMode, backgroundImageUrl, brandTheme, recipeOverride])

  const activeVisualUrl = recipeOverride
    ? deterministicSvgUri
    : post.generatedImageUrl || deterministicSvgUri

  const fullText = React.useMemo(
    () =>
      [post.hook, "", post.body, "", post.cta, "", post.hashtags.join(" ")]
        .filter((part, idx, arr) => !(part === "" && arr[idx - 1] === ""))
        .join("\n"),
    [post],
  )

  const presentationQa = React.useMemo(
    () =>
      evaluatePlatformPresentationQA(post, {
        hasVisual: Boolean(activeVisualUrl),
        visualMode,
      }),
    [post, activeVisualUrl, visualMode],
  )

  const feedFrame = (
    <>
      {post.platform === "linkedin" && (
        <div className="mx-auto max-w-[560px]">
          <PostPreview
            post={{
              platform: "linkedin",
              name: orgName,
              avatarUrl,
              companyPage: true,
              headline: tagline,
              text: fullText,
              imageUrl: activeVisualUrl,
              presigned: true,
              visual: post.visualPrompt,
            }}
          />
        </div>
      )}

      {post.platform === "facebook" && (
        <div className="mx-auto max-w-[560px]">
          <PostPreview
            post={{
              platform: "facebook",
              name: orgName,
              avatarUrl,
              companyPage: true,
              text: fullText,
              imageUrl: activeVisualUrl,
              presigned: true,
              visual: post.visualPrompt,
            }}
          />
        </div>
      )}

      {post.platform === "x_threads" && (
        <article
          data-testid="x-threads-native-preview"
          className="mx-auto max-w-[540px] rounded-xl border border-border-strong/80 bg-card p-4 shadow-xs"
        >
          <div className="flex items-start gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-full bg-slate-900 font-semibold text-white text-[13px]">
              WO
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
                <span className="font-bold text-foreground">{orgName}</span>
                <span className="text-muted-foreground">@workoptional · Just now</span>
              </div>

              <p className="whitespace-pre-line text-[14px] leading-relaxed text-foreground">
                {post.hook}
              </p>

              <p className="whitespace-pre-line text-[13.5px] leading-relaxed text-foreground/90">
                {post.body}
              </p>

              <div className="overflow-hidden rounded-xl border border-border bg-slate-950">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={activeVisualUrl}
                  alt={post.title}
                  className="aspect-video w-full object-cover"
                />
              </div>

              <div className="flex flex-wrap gap-1.5 text-[12px] text-primary">
                {post.hashtags.map((tag) => (
                  <span key={tag}>{tag}</span>
                ))}
              </div>

              <div className="flex items-center justify-between border-t border-border/75 pt-2.5 text-muted-foreground">
                <span className="inline-flex items-center gap-1 text-[12px]">
                  <MessageCircleIcon className="size-3.5" aria-hidden="true" />
                  14
                </span>
                <span className="inline-flex items-center gap-1 text-[12px]">
                  <Repeat2Icon className="size-3.5" aria-hidden="true" />
                  28
                </span>
                <span className="inline-flex items-center gap-1 text-[12px]">
                  <HeartIcon className="size-3.5" aria-hidden="true" />
                  112
                </span>
                <span className="inline-flex items-center gap-1 text-[12px]">
                  <BookmarkIcon className="size-3.5" aria-hidden="true" />
                </span>
                <span className="inline-flex items-center gap-1 text-[12px]">
                  <Share2Icon className="size-3.5" aria-hidden="true" />
                </span>
              </div>
            </div>
          </div>
        </article>
      )}

      {post.platform === "reels_9x16" && (
        <div
          data-testid="reels-phone-preview"
          className="flex flex-col items-center space-y-3"
        >
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-muted-foreground">
              <SmartphoneIcon className="size-3.5" aria-hidden="true" />
              9:16 Reels / TikTok Feed Frame
            </span>
            <button
              type="button"
              data-testid="reels-safe-zone-toggle"
              aria-pressed={showSafeZone}
              onClick={() => setShowSafeZone((s) => !s)}
              className={cn(
                "cursor-pointer rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors",
                showSafeZone
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border-strong/75 bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              Safe-Zone Overlay: {showSafeZone ? "On" : "Off"}
            </button>
          </div>

          <div className="relative aspect-[9/16] w-[270px] overflow-hidden rounded-[28px] border-[5px] border-slate-900 bg-slate-950 shadow-xl">
            {visualMode === "hybrid_composite" && backgroundImageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={backgroundImageUrl}
                alt={post.title}
                className="absolute inset-0 size-full object-cover"
              />
            )}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={activeVisualUrl}
              alt={post.title}
              className="relative z-10 size-full object-cover"
            />

            {/* Safe-Zone Dead Zone Overlay */}
            {showSafeZone && (
              <div
                data-testid="reels-safe-zone-overlay"
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-20"
              >
                <div className="absolute inset-x-0 top-0 h-[12%] border-b border-dashed border-amber-400/80 bg-amber-500/15 px-2 pt-1 text-[9px] font-mono font-semibold text-amber-200">
                  TOP UI DEAD ZONE
                </div>
                <div className="absolute top-[42%] right-0 bottom-[22%] w-[19%] border-l border-dashed border-rose-400/80 bg-rose-500/15" />
                <div className="absolute inset-x-0 bottom-0 h-[22%] border-t border-dashed border-rose-400/80 bg-rose-500/20 px-2.5 py-2 text-[9px] font-mono font-semibold text-rose-100">
                  CAPTION &amp; AUDIO DEAD ZONE
                </div>
              </div>
            )}

            {/* Simulated Native Reels Chrome */}
            <div className="pointer-events-none absolute right-2.5 bottom-20 z-30 flex flex-col items-center gap-3 text-white">
              <HeartIcon className="size-4.5 drop-shadow" />
              <MessageCircleIcon className="size-4.5 drop-shadow" />
              <Share2Icon className="size-4.5 drop-shadow" />
            </div>
            <div className="pointer-events-none absolute right-11 bottom-3 left-3 z-30 space-y-1 text-white">
              <div className="text-[11px] font-semibold drop-shadow">@workoptional</div>
              <p className="line-clamp-2 text-[10.5px] leading-snug text-white/90 drop-shadow">
                {post.hook}
              </p>
            </div>
          </div>
        </div>
      )}

      {post.platform === "website" && (
        <article
          data-testid="website-article-preview"
          className="mx-auto max-w-[580px] overflow-hidden rounded-xl border border-border-strong/80 bg-card shadow-xs"
        >
          <div className="flex items-center gap-2 border-b border-border/80 bg-muted/35 px-3.5 py-2 text-[11px] text-muted-foreground">
            <GlobeIcon className="size-3.5" aria-hidden="true" />
            <span className="font-mono">workoptional.ai/journal/{post.id}</span>
          </div>
          <div className="overflow-hidden border-b border-border/80 bg-slate-950">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={activeVisualUrl}
              alt={post.title}
              className="aspect-video w-full object-cover"
            />
          </div>
          <div className="space-y-2.5 p-5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-primary">
              WorkOptional Journal · Book 2 Dispatch
            </div>
            <h3 className="text-[18px] font-semibold tracking-tight text-foreground">
              {post.title}
            </h3>
            <p className="text-[12px] text-muted-foreground">
              By San Eng, Dr. Felix Arndt, and Alvin Foo · Feb 23, 2027 Launch Series
            </p>
            <p className="text-[13.5px] leading-relaxed text-foreground/90">{post.hook}</p>
            <p className="line-clamp-4 whitespace-pre-line text-[13px] leading-relaxed text-muted-foreground">
              {post.body}
            </p>
            <div className="pt-2">
              <span className="inline-flex rounded-lg bg-primary px-3 py-1.5 text-[12px] font-semibold text-primary-foreground">
                {post.cta}
              </span>
            </div>
          </div>
        </article>
      )}
    </>
  )

  const fullscreenModal = fullscreenOpen ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Fullscreen platform preview: ${post.title}`}
      data-testid="platform-full-preview-modal"
      onClick={() => setFullscreenOpen(false)}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-border-strong bg-card shadow-2xl"
      >
        {/* Modal Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-5 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 rounded-md bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground">
              {post.platformLabel}
            </span>
            <h3 className="truncate text-[14.5px] font-semibold text-foreground">
              {post.title}
            </h3>
          </div>
          <button
            type="button"
            data-testid="platform-full-preview-close"
            aria-label="Close fullscreen preview"
            onClick={() => setFullscreenOpen(false)}
            className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg border border-border-strong/75 bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-4" aria-hidden="true" />
          </button>
        </div>

        {/* Modal Body: Full Platform Preview + Expanded QA Checklist */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_320px] lg:overflow-hidden">
          <div className="min-h-0 overflow-y-auto bg-muted/25 p-5 sm:p-6">
            {feedFrame}
          </div>

          <aside className="flex min-h-0 flex-col gap-4 border-t border-border bg-card p-5 lg:overflow-y-auto lg:border-t-0 lg:border-l">
            <div className="space-y-2">
              <div className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                Quality Audit
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {typeof post.qaScore === "number" && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    <ShieldCheckIcon className="size-3" aria-hidden="true" />
                    Content QA {post.qaScore}/100
                  </span>
                )}
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold",
                    presentationQa.passed
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                      : "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300",
                  )}
                >
                  {presentationQa.passed ? (
                    <CheckCircle2Icon className="size-3" aria-hidden="true" />
                  ) : (
                    <AlertTriangleIcon className="size-3" aria-hidden="true" />
                  )}
                  Presentation QA {presentationQa.score}/100
                </span>
              </div>
            </div>

            <ul className="space-y-2.5 text-[12px]">
              {presentationQa.checks.map((chk) => (
                <li
                  key={chk.id}
                  className="flex items-start gap-2 rounded-lg border border-border/75 bg-muted/25 p-2.5"
                >
                  {chk.status === "pass" ? (
                    <CheckCircle2Icon className="mt-0.5 size-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0 text-amber-600" aria-hidden="true" />
                  )}
                  <div className="min-w-0">
                    <div className="font-semibold text-foreground">{chk.label}</div>
                    <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{chk.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          </aside>
        </div>

        {/* Optional Modal Footer (e.g. Approve GO / Request Changes) */}
        {modalFooter && (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border bg-card px-5 py-3">
            {modalFooter}
          </div>
        )}
      </div>
    </div>
  ) : null

  return (
    <div data-testid="platform-post-preview" className="space-y-3">
      {/* Compact Top Preview Action Bar with Full Preview CTA */}
      {!hideFullPreview && (
        <div className="flex items-center justify-end">
          <button
            type="button"
            data-testid="platform-full-preview-btn"
            onClick={() => setFullscreenOpen(true)}
            className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-2.5 text-[11.5px] font-medium text-foreground shadow-2xs transition-colors hover:bg-muted"
          >
            <Maximize2Icon className="size-3.5 text-muted-foreground" aria-hidden="true" />
            <span>Full Preview</span>
          </button>
        </div>
      )}

      {/* Native Feed Frame */}
      {feedFrame}

      {/* Presentation QA breakdown right beneath the real feed frame */}
      {!hideQaStrip && (
        <PresentationQaStrip
          contentQaScore={post.qaScore}
          presentationQa={presentationQa}
          testId="preview-presentation-qa-strip"
        />
      )}

      {fullscreenModal &&
        (typeof document !== "undefined" ? createPortal(fullscreenModal, document.body) : fullscreenModal)}
    </div>
  )
}
