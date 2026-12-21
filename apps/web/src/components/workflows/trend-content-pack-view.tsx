"use client"

import { runDemo, trendSteps } from "@/lib/mock/demo-runner"

import { useCompanyPreview } from "../../lib/data/company-preview"
import * as React from "react"
import { IS_MOCK } from "../../lib/data/client"
import {
  ActivityIcon,
  ArrowUpRightIcon,
  CheckCircle2Icon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ClipboardCopyIcon,
  EyeIcon,
  FilmIcon,
  ImageIcon,
  LayersIcon,
  Loader2Icon,
  Maximize2Icon,
  PlayIcon,
  RadioIcon,
  SendIcon,
  SlidersHorizontalIcon,
  SparklesIcon,
  XIcon,
} from "lucide-react"
import type { Company } from "../../lib/entry-path"
import { useBrandIdentity } from "../../lib/data/brand-identity"
import { getClient } from "../../lib/data/client"
import { pushTrendPostToCampaign } from "../../lib/project-os/index"
import { getOrgSignalBus } from "../../lib/realtime-bus"
import {
  CREATOR_SKILLS_REGISTRY,
  evaluatePlatformPresentationQA,
  getCreatorSkillById,
  recommendVisualEngine,
  recordTrendSourceFetchResults,
  SEEDED_TREND_FACTORY_PACK,
  useTrendSourcesStore,
  WORKOPTIONAL_DEMO_ASSETS,
  type BrandCanvasTheme,
  type ShotRecipeId,
  type TrendFactoryPack,
  type TrendFactoryPost,
  type TrendPostArchetype,
  type TrendPostPlatform,
  type VisualProductionMode,
} from "../../lib/workflows/index"
import { cn } from "../../lib/utils"
import {
  ActiveFilterChips,
  ListFilterPopover,
  ListPaginationBar,
  ListSearchInput,
  ListSortPopover,
  type ActiveFilterChip,
  type ListFilterGroup,
} from "../shell/list-controls"
import { ResizableSplitPane } from "../shell/resizable-split-pane"
import { PlatformPostPreview, PresentationQaStrip } from "./platform-post-preview"
import {
  DEFAULT_REFERENCE_ASSETS,
  ReferenceAssetPicker,
  referenceAssetToPngDataUrl,
} from "./reference-asset-picker"
import { RemotionBrandRenderer } from "./remotion-brand-renderer"
import { TrendSourcesManager } from "./trend-sources-manager"

function demoVisual(index: number) {
  return { generatedImageUrl: WORKOPTIONAL_DEMO_ASSETS[(index - 1) % WORKOPTIONAL_DEMO_ASSETS.length]!.path, imageEngine: "demo-library" as const }
}

export async function demoTrendPack(topic: string, report: (text: string) => void) {
  await runDemo(trendSteps, report)
  return {
    ...SEEDED_TREND_FACTORY_PACK,
    packId: `demo-${Date.now()}`, generatedAt: new Date().toISOString(),
    focusTopic: topic.trim() || SEEDED_TREND_FACTORY_PACK.focusTopic,
    posts: SEEDED_TREND_FACTORY_PACK.posts.map(post => ({ ...post, ...demoVisual(post.index) })),
  }
}

export type TrendPackEngine = TrendFactoryPack["engine"] | "seeded-fallback"

export type MediaAttemptTrace = {
  attempt: number
  provider: string
  model: string
  endpoint: string
  durationMs: number
  status: "succeeded" | "failed" | "fallback"
  httpStatus?: number
  reason?: string
}

export type TrendFactoryTraceEntry = {
  step: number
  stage: string
  provider: string
  durationMs: number
  status: "succeeded" | "failed" | "fallback"
  detail: string
}

export type LiveTrendPackState = Omit<TrendFactoryPack, "engine"> & {
  engine: TrendPackEngine
  liveSignalsCount?: number
  fallbackReason?: string
}

const TARGET_CAMPAIGN_ID = "camp-daily-ai-trend-posts"
const POSTS_PAGE_SIZE = 10

const PLATFORM_FILTER_OPTIONS: ReadonlyArray<{ id: "all" | TrendPostPlatform; label: string }> = [
  { id: "all", label: "All platforms" },
  { id: "linkedin", label: "LinkedIn" },
  { id: "facebook", label: "Facebook" },
  { id: "x_threads", label: "X / Threads" },
  { id: "reels_9x16", label: "Reels 9:16" },
  { id: "website", label: "Website" },
]

const STATUS_FILTER_OPTIONS: ReadonlyArray<{
  id: "all" | TrendFactoryPost["approvalStatus"]
  label: string
}> = [
  { id: "all", label: "All statuses" },
  { id: "waiting_go", label: "Waiting GO" },
  { id: "approved", label: "Approved" },
  { id: "pushed_to_campaign", label: "In Campaign" },
]

const SORT_OPTIONS = [
  { value: "index", label: "Matrix order (1-20)" },
  { value: "qa", label: "Highest QA score" },
  { value: "waiting", label: "Waiting GO first" },
] as const

const ARCHETYPE_LABELS: Record<TrendPostArchetype, string> = {
  fact_card: "Fact Card",
  brand_safe_meme: "Brand-Safe Meme",
  leader_reaction: "Leader Reaction",
  framework_carousel: "Framework Carousel",
  video_9x16: "9:16 Video",
  editorial_post: "Editorial Post",
}

const VISUAL_MODE_OPTIONS: ReadonlyArray<{ id: VisualProductionMode; label: string }> = [
  { id: "code_render", label: "Code Render (Remotion)" },
  { id: "ai_reference", label: "AI Gen + Ref" },
  { id: "hybrid_composite", label: "Hybrid Composite" },
]

const APPROVAL_META: Record<
  TrendFactoryPost["approvalStatus"],
  { label: string; badge: string }
> = {
  waiting_go: {
    label: "Waiting GO",
    badge: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  },
  approved: {
    label: "Approved (GO)",
    badge: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  },
  pushed_to_campaign: {
    label: "In Campaign",
    badge: "border-foreground/25 bg-foreground/8 text-foreground",
  },
}

const CANVAS_ANIMATION_STEP_IDS = [
  "step-trend-radar",
  "step-editorial-matrix",
  "step-copy-20",
  "step-visual-studio",
  "step-brand-qa-gate",
  "step-batch-go",
] as const

async function readSupabaseAccessToken(): Promise<string | null> {
  try {
    const client = getClient()
    if (!client) return null
    const res = await client.auth.getSession()
    return res?.data?.session?.access_token ?? null
  } catch {
    return null
  }
}

export function TrendContentPackView({
  org,
  canAdmin,
  activeSkillIds,
  onNavigateCompany,
  onRunningStepChange,
  initialInspectorView = "preview",
}: {
  org: Company
  canAdmin: boolean
  activeSkillIds?: readonly string[]
  onNavigateCompany?: (href: string) => void
  onRunningStepChange?: (stepId: string | null) => void
  initialInspectorView?: "studio" | "preview"
}) {
  const defaultProject = org.projects[0] ?? null
  const projectId = defaultProject?.id ?? "proj-book-2"
  const campaignHref = defaultProject
    ? `/${org.slug}/${defaultProject.slug}#campaigns`
    : `/${org.slug}?section=workflows`

  const { sources: trendSources } = useTrendSourcesStore(org.slug, projectId)
  const enabledSourcesCount = trendSources.filter(
    (s) => s.enabled && s.status !== "needs_connector",
  ).length

  const [pack, setPack] = React.useState<LiveTrendPackState>(() => ({
    ...SEEDED_TREND_FACTORY_PACK,
    trends: SEEDED_TREND_FACTORY_PACK.trends.map((t) => ({ ...t })),
    posts: SEEDED_TREND_FACTORY_PACK.posts.map((p) => ({
      ...p,
      hashtags: [...p.hashtags],
      skillsUsed: [...p.skillsUsed],
      storyboard: p.storyboard ? [...p.storyboard] : undefined,
    })),
  }))

  const brandIdentity = useBrandIdentity()
  const companyPreview = useCompanyPreview(org)
  const liveBrandTheme = React.useMemo<Partial<BrandCanvasTheme>>(() => {
    const companyName = brandIdentity.name.trim() || org.name || "WorkOptional"
    const websiteDomain = brandIdentity.handle.trim() || "workoptional.ai"
    return {
      companyName,
      websiteDomain,
      primaryBg: "#1B2A4A",
      surfaceBg: "#23365D",
      cardBg: "#2A3F6B",
      secondaryAccent: "#5099C9",
      fontDisplay: "Inter Tight, Inter, system-ui, sans-serif",
    }
  }, [brandIdentity.name, brandIdentity.handle, org.name])

  const [focusTopicInput, setFocusTopicInput] = React.useState(SEEDED_TREND_FACTORY_PACK.focusTopic)
  const [selectedTrendId, setSelectedTrendId] = React.useState<string | null>(null)
  const [statusFilter, setStatusFilter] = React.useState<"all" | TrendFactoryPost["approvalStatus"]>("all")
  const [sourcesDrawerOpen, setSourcesDrawerOpen] = React.useState(false)
  const [runTraceOpen, setRunTraceOpen] = React.useState(false)
  const [runTrace, setRunTrace] = React.useState<TrendFactoryTraceEntry[]>([
    {
      step: 1,
      stage: "Live Web Radar (Scout)",
      provider: "TrendSourceAdapters",
      durationMs: 420,
      status: "succeeded",
      detail: "Grounded on 4 WorkOptional Book 2 trend pillars (click Run Live Factory to fetch fresh internet signals)",
    },
    {
      step: 2,
      stage: "Vero Anti-Slop & Brand QA",
      provider: "auditAntiSlopCopy",
      durationMs: 18,
      status: "succeeded",
      detail: "20/20 posts audited >= 90 QA · zero cliches · Book 2 facts verified",
    },
  ])

  const [platformFilter, setPlatformFilter] = React.useState<"all" | TrendPostPlatform>("all")
  const [searchQuery, setSearchQuery] = React.useState("")
  const [sortBy, setSortBy] = React.useState<"index" | "qa" | "waiting">("index")
  const [visibleLimit, setVisibleLimit] = React.useState(POSTS_PAGE_SIZE)
  const [selectedPostId, setSelectedPostId] = React.useState<string>(
    SEEDED_TREND_FACTORY_PACK.posts[0]?.id ?? "",
  )
  const [inspectorView, setInspectorView] = React.useState<"studio" | "preview">(initialInspectorView)

  // Per-post visual production modes, recipe overrides, reference selections, and attempt trace logs
  const [visualModesByPost, setVisualModesByPost] = React.useState<
    Record<string, VisualProductionMode>
  >({})
  const [recipeOverridesByPost, setRecipeOverridesByPost] = React.useState<
    Record<string, ShotRecipeId>
  >({})
  const [selectedRefIdsByPost, setSelectedRefIdsByPost] = React.useState<Record<string, string[]>>({})
  const [mediaTracesByPost, setMediaTracesByPost] = React.useState<
    Record<string, MediaAttemptTrace[]>
  >({})
  const [expandedMediaTracePostId, setExpandedMediaTracePostId] = React.useState<string | null>(null)

  const [isRunningFactory, setIsRunningFactory] = React.useState(false)
  const [generatingPostIds, setGeneratingPostIds] = React.useState<Record<string, boolean>>({})
  const [mediaQualityTier, setMediaQualityTier] = React.useState<"fast" | "precision">("fast")
  const [mediaConfigured, setMediaConfigured] = React.useState<boolean | null>(null)
  const [copiedPostId, setCopiedPostId] = React.useState<string | null>(null)
  const [lightboxImage, setLightboxImage] = React.useState<{ url: string; title: string } | null>(null)
  const [statusMessage, setStatusMessage] = React.useState<{
    tone: "info" | "warn" | "error"
    text: string
    showCampaignLink?: boolean
  } | null>(null)

  React.useEffect(() => {
    if (IS_MOCK) return
    let active = true
    if (typeof fetch !== "function") return
    void fetch("/api/workflows/media/generate", { method: "GET", cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { configured?: boolean } | null) => {
        if (active && data) setMediaConfigured(Boolean(data.configured))
      })
      .catch(() => {
        if (active) setMediaConfigured(false)
      })
    return () => {
      active = false
    }
  }, [])

  const filteredPosts = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const matched = pack.posts.filter((post) => {
      if (selectedTrendId && post.trendId !== selectedTrendId) return false
      if (platformFilter !== "all" && post.platform !== platformFilter) return false
      if (statusFilter !== "all" && post.approvalStatus !== statusFilter) return false
      if (q) {
        const hay = `${post.title} ${post.hook} ${post.body} ${post.trendTopic} ${post.platformLabel} ${post.hashtags.join(" ")}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })

    return [...matched].sort((a, b) => {
      if (sortBy === "qa") return b.qaScore - a.qaScore || a.index - b.index
      if (sortBy === "waiting") {
        const rank = (s: TrendFactoryPost["approvalStatus"]) =>
          s === "waiting_go" ? 0 : s === "approved" ? 1 : 2
        return rank(a.approvalStatus) - rank(b.approvalStatus) || a.index - b.index
      }
      return a.index - b.index
    })
  }, [pack.posts, selectedTrendId, platformFilter, statusFilter, searchQuery, sortBy])

  const visiblePosts = React.useMemo(
    () => filteredPosts.slice(0, visibleLimit),
    [filteredPosts, visibleLimit],
  )

  const selectedPost =
    pack.posts.find((p) => p.id === selectedPostId) ?? filteredPosts[0] ?? pack.posts[0] ?? null

  const platformCounts = React.useMemo(() => {
    const counts: Record<string, number> = { all: 0 }
    for (const post of pack.posts) {
      if (selectedTrendId && post.trendId !== selectedTrendId) continue
      if (statusFilter !== "all" && post.approvalStatus !== statusFilter) continue
      counts.all = (counts.all ?? 0) + 1
      counts[post.platform] = (counts[post.platform] ?? 0) + 1
    }
    return counts
  }, [pack.posts, selectedTrendId, statusFilter])

  const trendCounts = React.useMemo(() => {
    const counts: Record<string, number> = { all: pack.posts.length }
    for (const post of pack.posts) {
      counts[post.trendId] = (counts[post.trendId] ?? 0) + 1
    }
    return counts
  }, [pack.posts])

  const statusCounts = React.useMemo(() => {
    const counts: Record<string, number> = {
      all: pack.posts.length,
      waiting_go: 0,
      approved: 0,
      pushed_to_campaign: 0,
    }
    for (const post of pack.posts) {
      counts[post.approvalStatus] = (counts[post.approvalStatus] ?? 0) + 1
    }
    return counts
  }, [pack.posts])

  const filterGroups = React.useMemo<ListFilterGroup[]>(
    () => [
      {
        id: "platform",
        label: "Platform",
        value: platformFilter,
        options: PLATFORM_FILTER_OPTIONS.map((opt) => ({
          value: opt.id,
          label: opt.label,
          count: platformCounts[opt.id] ?? 0,
        })),
      },
      {
        id: "trend",
        label: "Discovered Trend",
        value: selectedTrendId ?? "all",
        options: [
          {
            value: "all",
            label: "All discovered trends",
            count: trendCounts.all ?? pack.posts.length,
          },
          ...pack.trends.map((trend) => ({
            value: trend.id,
            label: trend.topic,
            count: trendCounts[trend.id] ?? 0,
            badge: `Fit ${trend.brandFitScore}/100`,
            subtitle: trend.commandmentRef,
            href: trend.sourceUrl,
          })),
        ],
      },
      {
        id: "status",
        label: "Status",
        value: statusFilter,
        options: STATUS_FILTER_OPTIONS.map((opt) => ({
          value: opt.id,
          label: opt.label,
          count: statusCounts[opt.id] ?? 0,
        })),
      },
    ],
    [platformFilter, platformCounts, selectedTrendId, pack.trends, pack.posts.length, trendCounts, statusFilter, statusCounts],
  )

  const activeFilterChips = React.useMemo<ActiveFilterChip[]>(() => {
    const chips: ActiveFilterChip[] = []
    if (platformFilter !== "all") {
      const pOpt = PLATFORM_FILTER_OPTIONS.find((p) => p.id === platformFilter)
      chips.push({
        id: "platform",
        label: `Platform: ${pOpt?.label ?? platformFilter}`,
        onRemove: () => {
          setPlatformFilter("all")
          setVisibleLimit(POSTS_PAGE_SIZE)
        },
      })
    }
    if (selectedTrendId) {
      const tr = pack.trends.find((t) => t.id === selectedTrendId)
      chips.push({
        id: "trend",
        label: `Trend: ${tr?.topic ?? selectedTrendId}`,
        onRemove: () => {
          setSelectedTrendId(null)
          setVisibleLimit(POSTS_PAGE_SIZE)
        },
      })
    }
    if (statusFilter !== "all") {
      const sOpt = STATUS_FILTER_OPTIONS.find((s) => s.id === statusFilter)
      chips.push({
        id: "status",
        label: `Status: ${sOpt?.label ?? statusFilter}`,
        onRemove: () => {
          setStatusFilter("all")
          setVisibleLimit(POSTS_PAGE_SIZE)
        },
      })
    }
    return chips
  }, [platformFilter, selectedTrendId, pack.trends, statusFilter])

  const resetAllFilters = React.useCallback(() => {
    setPlatformFilter("all")
    setSelectedTrendId(null)
    setStatusFilter("all")
    setVisibleLimit(POSTS_PAGE_SIZE)
  }, [])

  const updatePost = React.useCallback(
    (postId: string, updater: (post: TrendFactoryPost) => TrendFactoryPost) => {
      setPack((prev) => ({
        ...prev,
        posts: prev.posts.map((p) => (p.id === postId ? updater(p) : p)),
      }))
    },
    [],
  )

  const getVisualModeForPost = React.useCallback(
    (post: TrendFactoryPost): VisualProductionMode =>
      visualModesByPost[post.id] ?? post.visualMode ?? recommendVisualEngine(post).mode,
    [visualModesByPost],
  )

  const getRefIdsForPost = React.useCallback(
    (postId: string): string[] =>
      selectedRefIdsByPost[postId] ?? ["ref-wo-logo", "ref-book2-cover"],
    [selectedRefIdsByPost],
  )

  const generateVisualForPost = React.useCallback(
    async (
      post: TrendFactoryPost,
      requestedMode: "ai_reference" | "hybrid_background" = "ai_reference",
      silent = false,
    ) => {
      setGeneratingPostIds((prev) => ({ ...prev, [post.id]: true }))
      const startedAt = Date.now()
      try {
        if (IS_MOCK) {
          await runDemo(["Checking visual brief…", "Generating visual assets…"], text => {
            if (!silent) setStatusMessage({ tone: "info", text })
          })
          updatePost(post.id, curr => ({ ...curr, ...demoVisual(post.index) }))
          if (!silent) setStatusMessage({ tone: "info", text: "WorkOptional.ai visual ready." })
          return
        }
        const token = await readSupabaseAccessToken()
        const headers: Record<string, string> = { "Content-Type": "application/json" }
        if (token) headers.Authorization = `Bearer ${token}`

        // Rasterize attached Reference Objects when in ai_reference mode
        const referenceImages: Array<{
          name: string
          dataUrl: string
          role: "logo" | "product" | "character"
        }> = []
        if (requestedMode === "ai_reference") {
          const refIds = getRefIdsForPost(post.id)
          const selectedRefs = DEFAULT_REFERENCE_ASSETS.filter((r) => refIds.includes(r.id))
          for (const ref of selectedRefs) {
            const png = await referenceAssetToPngDataUrl(ref)
            if (png) {
              referenceImages.push({ name: ref.name, dataUrl: png, role: ref.role })
            }
          }
        }

        const res = await fetch("/api/workflows/media/generate", {
          method: "POST",
          headers,
          body: JSON.stringify({
            prompt: post.visualPrompt,
            aspectRatio: post.aspectRatio,
            style: post.visualStyle,
            qualityTier: mediaQualityTier,
            quality: "medium",
            mode: requestedMode,
            referenceImages: referenceImages.length > 0 ? referenceImages : undefined,
          }),
        })

        const payload = (await res.json().catch(() => null)) as {
          imageUrl?: string
          engine?:
            | "openai-gpt-image-2.6-flare"
            | "openai-gpt-image-2.6-sunburst"
            | "openai-gpt-image-2"
          error?: string
          errorCode?: string
          attempts?: MediaAttemptTrace[]
        } | null

        const serverAttempts: MediaAttemptTrace[] = Array.isArray(payload?.attempts)
          ? payload.attempts
          : []

        if (!res.ok || !payload?.imageUrl) {
          // AUTO-FALLBACK: Never leave the user on a dead error — switch immediately to Remotion Code Render
          const fallbackReason =
            payload?.errorCode === "openai_quota_exhausted" || res.status === 402
              ? "OpenAI credits exhausted (HTTP 402)"
              : res.status === 401
                ? "Unauthenticated workspace session (HTTP 401)"
                : res.status === 503
                  ? "OPENAI_API_KEY not configured (HTTP 503)"
                  : payload?.error || `HTTP ${res.status} upstream error`

          const fallbackAsset =
            post.generatedImageUrl ||
            WORKOPTIONAL_DEMO_ASSETS[(post.index - 1) % WORKOPTIONAL_DEMO_ASSETS.length]?.path ||
            "/demo/workoptional/wo-campaign-01-inside-woagentos.jpg"
          const combinedTrace: MediaAttemptTrace[] = [
            ...(serverAttempts.length > 0
              ? serverAttempts
              : [
                  {
                    attempt: 1,
                    provider: "OpenAI",
                    model:
                      mediaQualityTier === "precision"
                        ? "gpt-image-2.6-sunburst"
                        : "gpt-image-2.6-flare",
                    endpoint:
                      requestedMode === "ai_reference" && referenceImages.length > 0
                        ? "images/edits"
                        : "images/generations",
                    durationMs: Date.now() - startedAt,
                    status: "failed" as const,
                    httpStatus: res.status,
                    reason: fallbackReason,
                  },
                ]),
            {
              attempt: (serverAttempts.length > 0 ? serverAttempts.length : 1) + 1,
              provider: "WorkOptional Studio Library",
              model: "curated-brand-asset",
              endpoint: fallbackAsset,
              durationMs: 12,
              status: "fallback",
              reason: `Auto-Fallback -> Curated WorkOptional Studio Asset after ${fallbackReason}`,
            },
          ]

          setMediaTracesByPost((prev) => ({ ...prev, [post.id]: combinedTrace }))
          updatePost(post.id, (curr) => ({
            ...curr,
            generatedImageUrl: fallbackAsset,
            imageEngine: "demo-library",
          }))
          if (res.status === 503) setMediaConfigured(false)
          if (!silent) {
            setStatusMessage({
              tone: "warn",
              text: `${fallbackReason} — automatically attached curated WorkOptional Studio Asset.`,
            })
          }
          return
        }

        setMediaConfigured(true)
        setMediaTracesByPost((prev) => ({
          ...prev,
          [post.id]:
            serverAttempts.length > 0
              ? serverAttempts
              : [
                  {
                    attempt: 1,
                    provider: "OpenAI",
                    model:
                      mediaQualityTier === "precision"
                        ? "gpt-image-2.6-sunburst"
                        : "gpt-image-2.6-flare",
                    endpoint:
                      requestedMode === "ai_reference" && referenceImages.length > 0
                        ? "images/edits"
                        : "images/generations",
                    durationMs: Date.now() - startedAt,
                    status: "succeeded",
                    httpStatus: 200,
                  },
                ],
        }))

        updatePost(post.id, (curr) => ({
          ...curr,
          generatedImageUrl: payload.imageUrl,
          imageEngine:
            requestedMode === "hybrid_background"
              ? "hybrid-composite"
              : payload.engine ?? "openai-gpt-image-2.6-flare",
        }))

        if (!silent) {
          setStatusMessage({
            tone: "info",
            text: `Generated live visual for #${String(post.index).padStart(2, "0")} (${payload.engine ?? "openai-gpt-image-2.6-flare"}).`,
          })
        }
      } catch {
        // Network error -> automatic fallback to Code Render (Remotion)
        const fallbackTrace: MediaAttemptTrace[] = [
          {
            attempt: 1,
            provider: "OpenAI",
            model:
              mediaQualityTier === "precision"
                ? "gpt-image-2.6-sunburst"
                : "gpt-image-2.6-flare",
            endpoint: "images/generations",
            durationMs: Date.now() - startedAt,
            status: "failed",
            reason: "Network timeout or unreachable server",
          },
          {
            attempt: 2,
            provider: "Code Render (Remotion Brand Canvas)",
            model: "remotion-svg-deterministic",
            endpoint: "client/brand-canvas",
            durationMs: 10,
            status: "fallback",
            reason: "Auto-Fallback -> Code Render (Remotion) after network failure",
          },
        ]
        setMediaTracesByPost((prev) => ({ ...prev, [post.id]: fallbackTrace }))
        setVisualModesByPost((prev) => ({ ...prev, [post.id]: "code_render" }))
        updatePost(post.id, (curr) => ({
          ...curr,
          visualMode: "code_render",
          imageEngine: "code-render-remotion",
        }))
        if (!silent) {
          setStatusMessage({
            tone: "warn",
            text: "OpenAI media endpoint unreachable — automatically rendered Brand Canvas via Code Render (Remotion).",
          })
        }
      } finally {
        setGeneratingPostIds((prev) => {
          const next = { ...prev }
          delete next[post.id]
          return next
        })
      }
    },
    [updatePost, mediaQualityTier, getRefIdsForPost],
  )

  const handleRunLiveFactory = async () => {
    if (isRunningFactory) return
    setIsRunningFactory(true)
    setStatusMessage({
      tone: "info",
      text: `Scanning ${enabledSourcesCount} live trend sources and running parallel @rr/llm 20-post batches…`,
    })

    let stepIdx = 0
    onRunningStepChange?.(CANVAS_ANIMATION_STEP_IDS[0]!)
    const timer = window.setInterval(() => {
      stepIdx = (stepIdx + 1) % CANVAS_ANIMATION_STEP_IDS.length
      onRunningStepChange?.(CANVAS_ANIMATION_STEP_IDS[stepIdx]!)
    }, 650)

    try {
      if (IS_MOCK) {
        const pack = await demoTrendPack(focusTopicInput, text => setStatusMessage({ tone: "info", text }))
        setPack(pack)
        setSelectedPostId(pack.posts[0]!.id)
        setSelectedTrendId(null)
        setPlatformFilter("all")
        setStatusFilter("all")
        setStatusMessage({ tone: "info", text: `${pack.posts.length} Book 2 posts ready for review.` })
        return
      }
      const token = await readSupabaseAccessToken()
      const headers: Record<string, string> = { "Content-Type": "application/json" }
      if (token) headers.Authorization = `Bearer ${token}`

      const skillsPayload =
        activeSkillIds && activeSkillIds.length > 0
          ? [...activeSkillIds]
          : CREATOR_SKILLS_REGISTRY.map((s) => s.id)

      const res = await fetch("/api/workflows/trend-factory/run", {
        method: "POST",
        headers,
        body: JSON.stringify({
          focusTopic: focusTopicInput.trim() || SEEDED_TREND_FACTORY_PACK.focusTopic,
          orgName: org.name,
          productName: defaultProject?.name ?? "The Ten Commandments for the AI Age (Book 2)",
          activeSkillIds: skillsPayload,
          sources: trendSources,
          postCount: 20,
        }),
      })

      if (res.ok) {
        const data = (await res.json()) as {
          pack: LiveTrendPackState
          engine: TrendPackEngine
          liveSignalsCount?: number
          sourceStats?: Record<string, { fetched: number; ok: boolean }>
          executionTrace?: TrendFactoryTraceEntry[]
          fallbackReason?: string
        }
        if (data.sourceStats) {
          recordTrendSourceFetchResults(org.slug, data.sourceStats, projectId)
        }
        if (Array.isArray(data.executionTrace) && data.executionTrace.length > 0) {
          setRunTrace(data.executionTrace)
        }
        if (data?.pack?.posts?.length) {
          setPack({
            ...data.pack,
            engine: data.engine,
            liveSignalsCount: data.liveSignalsCount ?? data.pack.liveSignalsCount,
            fallbackReason: data.fallbackReason,
          })
          setSelectedPostId(data.pack.posts[0]!.id)
          setSelectedTrendId(null)
          setPlatformFilter("all")
          const signalText =
            typeof data.liveSignalsCount === "number" && data.liveSignalsCount > 0
              ? `Live Web Radar (${data.liveSignalsCount} signals) · `
              : ""
          setStatusMessage({
            tone: "info",
            text:
              data.engine === "live-llm"
                ? `${signalText}Generated ${data.pack.posts.length} fresh anti-slop posts via @rr/llm.`
                : `${signalText}${data.fallbackReason || `Refreshed ${data.pack.posts.length} grounded Book 2 posts.`}`,
          })
          return
        }
      }

      const now = new Date().toISOString()
      const trimmedFocus = focusTopicInput.trim() || SEEDED_TREND_FACTORY_PACK.focusTopic
      setPack((prev) => ({
        ...prev,
        packId: `pack-preview-${Date.now()}`,
        generatedAt: now,
        engine: "seeded-fallback",
        focusTopic: trimmedFocus,
      }))
      setRunTrace([
        {
          step: 1,
          stage: "Live Web Radar (Scout)",
          provider: "Local Preview",
          durationMs: 14,
          status: "fallback",
          detail:
            res.status === 401
              ? "Sign in with a live session to execute server-side Live Web Radar + @rr/llm"
              : "Served grounded 20-post Book 2 pack locally",
        },
      ])
      setStatusMessage({
        tone: "info",
        text:
          res.status === 401
            ? "Preview run complete (sign in with a live session to execute Live Web Radar + @rr/llm)."
            : "Refreshed 20-post Book 2 pack in grounded fallback mode.",
      })
    } catch {
      setStatusMessage({
        tone: "info",
        text: "Refreshed 20-post Book 2 pack locally (offline preview mode).",
      })
    } finally {
      window.clearInterval(timer)
      onRunningStepChange?.(null)
      setIsRunningFactory(false)
    }
  }

  const handleApprovePost = (post: TrendFactoryPost) => {
    if (!canAdmin) return
    updatePost(post.id, (curr) => ({
      ...curr,
      approvalStatus: curr.approvalStatus === "approved" ? "waiting_go" : "approved",
    }))
    setStatusMessage({
      tone: "info",
      text:
        post.approvalStatus === "approved"
          ? `Moved #${String(post.index).padStart(2, "0")} back to Waiting GO.`
          : `Approved #${String(post.index).padStart(2, "0")} (GO). Ready to push to Campaign Outputs.`,
    })
  }

  const handlePushToCampaign = (post: TrendFactoryPost) => {
    if (!canAdmin) return
    const pushed = pushTrendPostToCampaign(
      org.slug,
      projectId,
      TARGET_CAMPAIGN_ID,
      post,
      "Sonny",
    )
    if (!pushed) {
      setStatusMessage({
        tone: "error",
        text: "Could not push post to campaign outputs.",
      })
      return
    }
    updatePost(post.id, (curr) => ({ ...curr, approvalStatus: "pushed_to_campaign" }))

    try {
      const bus = getOrgSignalBus(org.slug)
      bus.emit({
        eventId: `evt-trend-push-${pushed.id}`,
        orgId: org.slug,
        projectId,
        topic: "approvals",
        type: "campaign.deliverable_pushed",
        level: "info",
        title: `Pushed to Campaign: ${post.title}`,
        body: `Added ${post.platformLabel} post #${String(post.index).padStart(2, "0")} to Book 2 Daily AI Trend & 5-Post Content Engine.`,
        source: { kind: "workflow", id: "wf-daily-trend-20-posts" },
        entityRef: {
          kind: "approval",
          id: pushed.id,
          href: campaignHref,
        },
        dedupeKey: `trend-push-${pushed.id}`,
        createdAt: new Date().toISOString(),
      })
    } catch {
      /* keep UI resilient if signal bus is unavailable */
    }

    setStatusMessage({
      tone: "info",
      text: `Pushed "${post.title}" to Book 2 Daily AI Trend & 5-Post Content Engine (${pushed.code}).`,
      showCampaignLink: true,
    })
  }

  const handleCopyPost = async (post: TrendFactoryPost) => {
    const fullText = [post.hook, "", post.body, "", post.cta, "", post.hashtags.join(" ")].join("\n")
    try {
      await navigator.clipboard?.writeText(fullText)
    } catch {
      /* clipboard may be blocked in headless contexts */
    }
    setCopiedPostId(post.id)
    window.setTimeout(() => setCopiedPostId((curr) => (curr === post.id ? null : curr)), 1800)
  }

  const approvedCount = pack.posts.filter(
    (p) => p.approvalStatus === "approved" || p.approvalStatus === "pushed_to_campaign",
  ).length

  const selectedVisualMode = selectedPost ? getVisualModeForPost(selectedPost) : "code_render"
  const selectedRecommendation = selectedPost ? recommendVisualEngine(selectedPost) : null
  const selectedMediaTrace = selectedPost ? mediaTracesByPost[selectedPost.id] ?? [] : []
  const selectedPresentationQa = selectedPost
    ? evaluatePlatformPresentationQA(selectedPost, {
        hasVisual: Boolean(
          selectedPost.generatedImageUrl ||
            selectedVisualMode === "code_render" ||
            selectedVisualMode === "hybrid_composite",
        ),
        visualMode: selectedVisualMode,
      })
    : null

  const engineShortLabel =
    pack.engine === "live-llm"
      ? pack.liveSignalsCount
        ? `Live Web (${pack.liveSignalsCount}) · Live LLM`
        : "Live LLM"
      : pack.engine === "seeded-fallback"
        ? "Fallback"
        : "Showcase"

  return (
    <div
      data-testid="trend-content-pack-view"
      className="flex h-full min-h-0 flex-col overflow-y-auto bg-muted/25 lg:overflow-hidden"
    >
      {/* Single Compact ~44px Top Toolbar (~85% viewport height for split studio!) */}
      <div className="shrink-0 space-y-2 border-b border-border/80 bg-card px-4 py-2 lg:px-5">
        <div
          data-testid="trend-compact-toolbar"
          className="flex flex-wrap items-center gap-2 lg:flex-nowrap"
        >
          <div className="relative min-w-[200px] flex-1">
            <label htmlFor="trend-focus-topic" className="sr-only">
              Trend focus topic
            </label>
            <input
              id="trend-focus-topic"
              data-testid="trend-focus-topic-input"
              type="text"
              value={focusTopicInput}
              onChange={(e) => setFocusTopicInput(e.target.value)}
              placeholder="Today's trend focus topic…"
              className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/80 px-3 text-[12px] text-foreground outline-none focus:border-primary/60"
            />
          </div>

          <button
            type="button"
            data-testid="run-live-trend-factory-btn"
            disabled={isRunningFactory}
            onClick={handleRunLiveFactory}
            className="inline-flex h-8.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 text-[12px] font-semibold text-primary-foreground shadow-2xs transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-65"
          >
            {isRunningFactory ? (
              <>
                <Loader2Icon className="size-3.5 animate-spin" aria-hidden="true" />
                Running…
              </>
            ) : (
              <>
                <PlayIcon className="size-3 fill-current" aria-hidden="true" />
                Run Live Factory
              </>
            )}
          </button>

          <button
            type="button"
            data-testid="manage-trend-sources-btn"
            onClick={() => setSourcesDrawerOpen(true)}
            className="inline-flex h-8.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-2.5 text-[11.5px] font-medium text-foreground transition-colors hover:bg-muted"
          >
            <RadioIcon className="size-3.5 text-primary" aria-hidden="true" />
            <span>Sources ({enabledSourcesCount})</span>
          </button>

          <button
            type="button"
            data-testid="toggle-run-trace-btn"
            aria-expanded={runTraceOpen}
            onClick={() => setRunTraceOpen((o) => !o)}
            className="inline-flex h-8.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-muted/35 px-2.5 text-[11px] font-medium text-foreground/85 transition-colors hover:bg-muted"
          >
            <ActivityIcon className="size-3 text-emerald-600" aria-hidden="true" />
            <span data-testid="trend-engine-badge">{engineShortLabel}</span>
            <span className="font-mono text-[10px] text-muted-foreground">({runTrace.length})</span>
          </button>

          <button
            type="button"
            data-testid="open-trend-campaign-btn"
            onClick={() => onNavigateCompany?.(campaignHref)}
            className="inline-flex h-8.5 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-border-strong/80 bg-card px-2.5 text-[11.5px] font-medium text-foreground transition-colors hover:bg-muted"
          >
            <span className="text-muted-foreground">{approvedCount}/20 ·</span>
            <span>Campaign 5/day</span>
            <ArrowUpRightIcon className="size-3" aria-hidden="true" />
          </button>
        </div>

        {/* Expandable Run Execution Trace Strip */}
        {runTraceOpen && (
          <div
            data-testid="run-execution-trace-panel"
            className="rounded-lg border border-border-strong/75 bg-muted/25 px-3 py-2 text-[11px]"
          >
            <div className="mb-1.5 flex items-center justify-between">
              <span className="font-semibold uppercase tracking-wide text-[10px] text-muted-foreground">
                Run Execution Trace ({runTrace.length} steps) ·{" "}
                {mediaConfigured ? "OpenAI Media Key Ready" : "Code Render Ready"}
              </span>
              <button
                type="button"
                onClick={() => setRunTraceOpen(false)}
                className="cursor-pointer text-muted-foreground hover:text-foreground"
              >
                <XIcon className="size-3.5" aria-hidden="true" />
              </button>
            </div>
            <ol className="space-y-1">
              {runTrace.map((entry) => (
                <li key={entry.step} className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[10px] text-muted-foreground">#{entry.step}</span>
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold",
                      entry.status === "succeeded"
                        ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400"
                        : entry.status === "fallback"
                          ? "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                          : "bg-danger-soft text-destructive",
                    )}
                  >
                    {entry.status}
                  </span>
                  <span className="font-semibold text-foreground">{entry.stage}</span>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {entry.provider} · {entry.durationMs}ms
                  </span>
                  <span className="text-muted-foreground">— {entry.detail}</span>
                </li>
              ))}
            </ol>
          </div>
        )}

        {/* Inline Status Notice (when present) */}
        {statusMessage && (
          <div
            role={statusMessage.tone === "error" ? "alert" : "status"}
            data-testid="trend-pack-status"
            className={cn(
              "flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-[11.5px]",
              statusMessage.tone === "error"
                ? "border-destructive/30 bg-danger-soft/65 text-destructive"
                : statusMessage.tone === "warn"
                  ? "border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-200"
                  : "border-border-strong/75 bg-muted/40 text-foreground",
            )}
          >
            <span className="flex items-center gap-1.5">
              <CheckCircle2Icon
                className={cn(
                  "size-3.5 shrink-0",
                  statusMessage.tone === "error"
                    ? "text-destructive"
                    : statusMessage.tone === "warn"
                      ? "text-amber-600"
                      : "text-emerald-600",
                )}
                aria-hidden="true"
              />
              {statusMessage.text}
            </span>
            <div className="flex items-center gap-2">
              {statusMessage.showCampaignLink && (
                <button
                  type="button"
                  data-testid="status-open-campaign-link"
                  onClick={() => onNavigateCompany?.(campaignHref)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-foreground px-2 py-0.5 text-[11px] font-semibold text-background hover:opacity-90"
                >
                  Open Campaign
                  <ArrowUpRightIcon className="size-3" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                aria-label="Dismiss status"
                onClick={() => setStatusMessage(null)}
                className="cursor-pointer rounded p-0.5 text-muted-foreground hover:text-foreground"
              >
                <XIcon className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 20-Post ResizableSplitPane Gallery + Dual-Engine Creator Inspector (~85% viewport height!) */}
      <div className="flex flex-col lg:min-h-0 lg:flex-1 lg:overflow-hidden">
        <ResizableSplitPane
          storageKey="trend-pack-studio"
          defaultLeftPercent={40}
          minLeftPx={280}
          minRightPx={400}
          disableLeftInnerScroll
          disableRightInnerScroll
          left={
            <div
              data-testid="trend-posts-list"
              className="flex h-full min-h-0 flex-col bg-card"
            >
              {/* Single Ultra-Clean Never-Wrapping Row: Search + Filter Popover + Sort Popover */}
              <div className="shrink-0 space-y-1.5 border-b border-border/80 p-3">
                <div
                  data-testid="trend-list-controls"
                  className="flex items-center gap-2"
                >
                  <ListSearchInput
                    ariaLabel="Search 20-post pack"
                    testId="trend-posts-search"
                    value={searchQuery}
                    onChange={(v) => {
                      setSearchQuery(v)
                      setVisibleLimit(POSTS_PAGE_SIZE)
                    }}
                    placeholder="Search posts…"
                    className="min-w-[120px] flex-1"
                  />
                  <ListFilterPopover
                    testId="trend-posts-filter"
                    groups={filterGroups}
                    activeCount={activeFilterChips.length}
                    align="left"
                    onChange={(groupId, value) => {
                      if (groupId === "platform") {
                        setPlatformFilter(value as "all" | TrendPostPlatform)
                      } else if (groupId === "trend") {
                        setSelectedTrendId(value === "all" ? null : value)
                      } else if (groupId === "status") {
                        setStatusFilter(value as "all" | TrendFactoryPost["approvalStatus"])
                      }
                      setVisibleLimit(POSTS_PAGE_SIZE)
                    }}
                    onReset={resetAllFilters}
                  />
                  <ListSortPopover
                    testId="trend-posts-sort"
                    value={sortBy}
                    options={SORT_OPTIONS}
                    align="right"
                    onChange={(v) => setSortBy(v as "index" | "qa" | "waiting")}
                  />
                </div>
                <ActiveFilterChips
                  testId="trend-active-filter-chips"
                  chips={activeFilterChips}
                  onClearAll={resetAllFilters}
                />
              </div>

              {/* Scrollable Post Cards */}
              <div className="flex-1 overflow-y-auto overscroll-contain divide-y divide-border/75">
                {visiblePosts.length === 0 ? (
                  <div className="px-4 py-12 text-center">
                    <p className="text-[13px] font-medium text-foreground">No matching posts</p>
                    <p className="mt-1 text-[12px] text-muted-foreground">
                      Clear the trend or platform filter to view all 20 posts.
                    </p>
                  </div>
                ) : (
                  visiblePosts.map((post) => {
                    const active = selectedPost?.id === post.id
                    const aMeta = APPROVAL_META[post.approvalStatus]
                    const archetypeLabel = post.archetype
                      ? ARCHETYPE_LABELS[post.archetype]
                      : "Editorial Post"
                    return (
                      <button
                        key={post.id}
                        type="button"
                        data-testid={`trend-post-card-${post.id}`}
                        onClick={() => setSelectedPostId(post.id)}
                        className={cn(
                          "flex w-full cursor-pointer flex-col gap-1.5 px-4 py-3 text-left transition-colors",
                          active
                            ? "bg-primary-soft/35 shadow-[inset_2px_0_0_0_var(--primary)]"
                            : "hover:bg-muted/45",
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[11px] font-semibold text-muted-foreground">
                              #{String(post.index).padStart(2, "0")}
                            </span>
                            <span className="rounded bg-muted px-1.5 py-0.5 text-[10.5px] font-medium text-foreground/85">
                              {post.platformLabel}
                            </span>
                            <span className="rounded border border-border-strong/65 bg-card px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                              {archetypeLabel}
                            </span>
                          </div>
                          <span className="shrink-0 font-mono text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-400">
                            QA {post.qaScore}
                          </span>
                        </div>

                        <div className="line-clamp-1 text-[13px] font-semibold text-foreground">
                          {post.title}
                        </div>

                        <p className="line-clamp-2 text-[11.5px] leading-snug text-muted-foreground">
                          {post.hook}
                        </p>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                          <span
                            className={cn(
                              "inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-medium",
                              aMeta.badge,
                            )}
                          >
                            {aMeta.label}
                          </span>

                          <div className="flex items-center gap-2 text-[10.5px] text-muted-foreground">
                            {post.generatedImageUrl && (
                              <span className="inline-flex items-center gap-1 font-medium text-foreground">
                                <ImageIcon className="size-3 text-primary" aria-hidden="true" />
                                Visual ready
                              </span>
                            )}
                            {post.storyboard && post.storyboard.length > 0 && (
                              <span className="inline-flex items-center gap-1">
                                <FilmIcon className="size-3" aria-hidden="true" />
                                {post.storyboard.length} shots
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    )
                  })
                )}
              </div>

              <ListPaginationBar
                total={filteredPosts.length}
                shown={visiblePosts.length}
                pageSize={POSTS_PAGE_SIZE}
                itemLabel="posts"
                testId="trend-posts-pagination"
                onLoadMore={() => setVisibleLimit((n) => n + POSTS_PAGE_SIZE)}
              />
            </div>
          }
          right={
            selectedPost ? (
              <div
                data-testid="trend-post-inspector"
                className="flex h-full min-h-0 flex-col bg-card"
              >
                {/* Inspector Scrollable Body (pb-20 clears the floating Pin orb at bottom-right!) */}
                <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-5 pb-20">
                  {/* Post Header + Studio / Platform Preview Toggle */}
                  <div className="space-y-3 border-b border-border/80 pb-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="rounded bg-muted px-2 py-0.5 font-mono font-semibold text-foreground">
                          Post #{String(selectedPost.index).padStart(2, "0")}
                        </span>
                        <span className="rounded border border-border-strong/75 px-2 py-0.5 font-medium text-foreground">
                          {selectedPost.platformLabel}
                        </span>
                        {selectedPost.archetype && (
                          <span className="rounded bg-muted px-2 py-0.5 font-medium text-muted-foreground">
                            {ARCHETYPE_LABELS[selectedPost.archetype]}
                          </span>
                        )}
                      </div>

                      <div
                        role="group"
                        aria-label="Inspector view mode"
                        className="inline-flex items-center rounded-lg border border-border-strong/80 bg-muted/40 p-0.5 text-[11.5px] font-medium"
                      >
                        <button
                          type="button"
                          data-testid="inspector-view-studio"
                          aria-pressed={inspectorView === "studio"}
                          onClick={() => setInspectorView("studio")}
                          className={cn(
                            "inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2.5 transition-colors",
                            inspectorView === "studio"
                              ? "bg-card text-foreground shadow-2xs"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          <SlidersHorizontalIcon className="size-3" aria-hidden="true" />
                          Copy &amp; Visual Studio
                        </button>
                        <button
                          type="button"
                          data-testid="inspector-view-preview"
                          aria-pressed={inspectorView === "preview"}
                          onClick={() => setInspectorView("preview")}
                          className={cn(
                            "inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2.5 transition-colors",
                            inspectorView === "preview"
                              ? "bg-card text-foreground shadow-2xs"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          <EyeIcon className="size-3" aria-hidden="true" />
                          Platform Preview
                        </button>
                      </div>
                    </div>

                    <h3 className="text-[16px] font-semibold tracking-tight text-foreground">
                      {selectedPost.title}
                    </h3>

                    {/* 2-Axis QA Strip (Content QA + Presentation QA) */}
                    {selectedPresentationQa && (
                      <PresentationQaStrip
                        contentQaScore={selectedPost.qaScore}
                        presentationQa={selectedPresentationQa}
                      />
                    )}
                  </div>

                  {inspectorView === "preview" ? (
                    <PlatformPostPreview
                      post={selectedPost}
                      visualMode={selectedVisualMode}
                      orgName={companyPreview.name || org.name}
                      avatarUrl={companyPreview.logoUrl}
                      tagline={companyPreview.tagline}
                      brandTheme={liveBrandTheme}
                      recipeOverride={recipeOverridesByPost[selectedPost.id]}
                      backgroundImageUrl={selectedPost.generatedImageUrl}
                      hideQaStrip
                    />
                  ) : (
                    <>
                      {/* Active Creator Skills */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                          <LayersIcon className="size-3" aria-hidden="true" />
                          Skills:
                        </span>
                        {selectedPost.skillsUsed.map((skillId) => {
                          const skill = getCreatorSkillById(skillId)
                          return (
                            <span
                              key={skillId}
                              className="rounded-md border border-border-strong/70 bg-muted/35 px-2 py-0.5 text-[10.5px] font-medium text-foreground/85"
                            >
                              {skill?.name ?? skillId}
                            </span>
                          )
                        })}
                      </div>

                      {/* Dual-Engine Visual Studio (Code Render / AI Gen + Ref / Hybrid Composite) */}
                      <div
                        data-testid="trend-visual-studio"
                        className="space-y-3.5 rounded-xl border border-border-strong/75 bg-muted/20 p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <SparklesIcon className="size-3.5 text-primary" aria-hidden="true" />
                            <h4 className="text-[12.5px] font-semibold text-foreground">
                              Dual-Engine Visual Studio (Ikigai)
                            </h4>
                          </div>
                          {selectedRecommendation && (
                            <span
                              data-testid="milo-recommended-badge"
                              className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700 dark:text-emerald-400"
                            >
                              Recommended by Ikigai:{" "}
                              {VISUAL_MODE_OPTIONS.find((o) => o.id === selectedRecommendation.mode)?.label}
                            </span>
                          )}
                        </div>

                        {/* Real Attached WorkOptional Studio Asset + 1-Click Brand Asset Picker (for static/carousel posts; 9:16 Reels render real scenes directly in the Motion Player below) */}
                        {selectedPost.generatedImageUrl && selectedPost.format !== "video_9x16" && (
                          <div
                            data-testid="studio-active-brand-asset"
                            className="space-y-2.5 rounded-xl border border-border-strong/75 bg-card p-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-foreground">
                                <ImageIcon className="size-3.5 text-primary" aria-hidden="true" />
                                <span>Attached WorkOptional Studio Asset</span>
                                <span className="rounded bg-emerald-500/12 px-1.5 py-0.5 font-mono text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                                  {selectedPost.imageEngine === "demo-library"
                                    ? "Brand Library"
                                    : selectedPost.imageEngine ?? "Studio Asset"}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setLightboxImage({
                                    url: selectedPost.generatedImageUrl!,
                                    title: selectedPost.title,
                                  })
                                }
                                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border-strong/75 px-2 py-0.5 text-[11px] font-medium text-foreground hover:bg-muted"
                              >
                                <Maximize2Icon className="size-3" aria-hidden="true" />
                                Fullscreen
                              </button>
                            </div>

                            <div className="overflow-hidden rounded-lg border border-border bg-slate-950/90">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={selectedPost.generatedImageUrl}
                                alt={selectedPost.title}
                                className="mx-auto max-h-64 w-full object-contain"
                              />
                            </div>

                            {/* Pick from Brand Assets thumbnail strip */}
                            <div data-testid="studio-brand-asset-picker" className="space-y-1.5">
                              <div className="flex items-center justify-between text-[10.5px] font-semibold tracking-wide text-muted-foreground uppercase">
                                <span>Pick from Brand Assets</span>
                                <span className="font-mono font-normal normal-case">
                                  {WORKOPTIONAL_DEMO_ASSETS.length} real studio visuals
                                </span>
                              </div>
                              <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]">
                                {WORKOPTIONAL_DEMO_ASSETS.filter((a) => a.category !== "brand").map((asset) => {
                                  const isCurrent = selectedPost.generatedImageUrl === asset.path
                                  return (
                                    <button
                                      key={asset.id}
                                      type="button"
                                      data-testid={`brand-asset-thumb-${asset.id}`}
                                      aria-pressed={isCurrent}
                                      title={asset.title}
                                      onClick={() => {
                                        updatePost(selectedPost.id, (curr) => ({
                                          ...curr,
                                          generatedImageUrl: asset.path,
                                          imageEngine: "demo-library",
                                        }))
                                        setRecipeOverridesByPost((prev) => {
                                          const next = { ...prev }
                                          delete next[selectedPost.id]
                                          return next
                                        })
                                      }}
                                      className={cn(
                                        "group relative flex w-20 shrink-0 cursor-pointer flex-col overflow-hidden rounded-lg border text-left transition-all",
                                        isCurrent
                                          ? "border-primary ring-2 ring-primary/35"
                                          : "border-border-strong/75 hover:border-foreground/45",
                                      )}
                                    >
                                      <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-950">
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img
                                          src={asset.path}
                                          alt={asset.title}
                                          className="size-full object-cover transition-transform duration-150 group-hover:scale-[1.04]"
                                        />
                                        {isCurrent && (
                                          <span className="absolute top-1 right-1 grid size-4 place-items-center rounded-full bg-primary text-primary-foreground shadow-xs">
                                            <CheckIcon className="size-2.5" strokeWidth={2.5} aria-hidden="true" />
                                          </span>
                                        )}
                                      </div>
                                      <span className="truncate bg-card px-1.5 py-1 text-[9.5px] font-medium text-foreground/85">
                                        {asset.title}
                                      </span>
                                    </button>
                                  )
                                })}
                              </div>
                            </div>
                          </div>
                        )}

                        {/* 3-Mode Segmented Switcher */}
                        <div
                          role="group"
                          aria-label="Visual production engine"
                          className="grid grid-cols-1 gap-1.5 sm:grid-cols-3"
                        >
                          {VISUAL_MODE_OPTIONS.map((opt) => {
                            const active = selectedVisualMode === opt.id
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                data-testid={`visual-mode-${opt.id}`}
                                aria-pressed={active}
                                onClick={() =>
                                  setVisualModesByPost((prev) => ({
                                    ...prev,
                                    [selectedPost.id]: opt.id,
                                  }))
                                }
                                className={cn(
                                  "h-8 cursor-pointer rounded-lg border px-2.5 text-[11.5px] font-semibold transition-colors",
                                  active
                                    ? "border-foreground bg-foreground text-background"
                                    : "border-border-strong/80 bg-card text-foreground/80 hover:bg-muted hover:text-foreground",
                                )}
                              >
                                {opt.label}
                              </button>
                            )
                          })}
                        </div>

                        {selectedRecommendation && (
                          <p className="text-[11px] leading-snug text-muted-foreground">
                            {selectedRecommendation.reason}
                          </p>
                        )}

                        {/* Mode 1: Remotion Code Render (Deterministic Brand Shotcraft + 9:16 Motion Player) */}
                        {selectedVisualMode === "code_render" && (
                          <RemotionBrandRenderer
                            post={selectedPost}
                            mode="code_render"
                            brandTheme={liveBrandTheme}
                            recipeOverride={recipeOverridesByPost[selectedPost.id] ?? null}
                            onRecipeChange={(recipe) =>
                              setRecipeOverridesByPost((prev) => ({
                                ...prev,
                                [selectedPost.id]: recipe,
                              }))
                            }
                            onCapturedPng={(pngUrl) =>
                              updatePost(selectedPost.id, (curr) => ({
                                ...curr,
                                generatedImageUrl: pngUrl,
                                imageEngine: "code-render-remotion",
                              }))
                            }
                          />
                        )}

                        {/* Mode 2 & 3: Reference Asset Picker */}
                        {(selectedVisualMode === "ai_reference" ||
                          selectedVisualMode === "hybrid_composite") && (
                          <ReferenceAssetPicker
                            selectedIds={getRefIdsForPost(selectedPost.id)}
                            onChange={(nextIds) =>
                              setSelectedRefIdsByPost((prev) => ({
                                ...prev,
                                [selectedPost.id]: nextIds,
                              }))
                            }
                          />
                        )}

                        {/* Mode 3: Hybrid Composite Live Preview */}
                        {selectedVisualMode === "hybrid_composite" && (
                          <RemotionBrandRenderer
                            post={selectedPost}
                            mode="hybrid_composite"
                            brandTheme={liveBrandTheme}
                            recipeOverride={recipeOverridesByPost[selectedPost.id] ?? null}
                            onRecipeChange={(recipe) =>
                              setRecipeOverridesByPost((prev) => ({
                                ...prev,
                                [selectedPost.id]: recipe,
                              }))
                            }
                            backgroundImageUrl={selectedPost.generatedImageUrl}
                            includeLogo={getRefIdsForPost(selectedPost.id).includes("ref-wo-logo")}
                            includeBookBadge={getRefIdsForPost(selectedPost.id).includes("ref-book2-cover")}
                            onCapturedPng={(pngUrl) =>
                              updatePost(selectedPost.id, (curr) => ({
                                ...curr,
                                generatedImageUrl: pngUrl,
                                imageEngine: "hybrid-composite",
                              }))
                            }
                          />
                        )}

                        {/* Mode 2: AI Gen + Ref Preview Frame */}
                        {selectedVisualMode === "ai_reference" &&
                          (selectedPost.generatedImageUrl ? (
                            <div className="relative overflow-hidden rounded-xl border border-border-strong bg-background">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={selectedPost.generatedImageUrl}
                                alt={`Generated editorial visual for ${selectedPost.title}`}
                                className="max-h-72 w-full bg-muted/30 object-contain"
                              />
                              <div className="flex items-center justify-between gap-2 border-t border-border/80 bg-card/95 px-3 py-2 text-[11px]">
                                <span className="font-mono text-muted-foreground">
                                  Engine: {selectedPost.imageEngine ?? "openai-gpt-image-2.6-flare"}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLightboxImage({
                                      url: selectedPost.generatedImageUrl!,
                                      title: selectedPost.title,
                                    })
                                  }
                                  className="inline-flex cursor-pointer items-center gap-1 font-medium text-foreground hover:text-primary"
                                >
                                  <Maximize2Icon className="size-3" aria-hidden="true" />
                                  Fullscreen
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="rounded-xl border border-dashed border-border-strong bg-card p-3.5 text-[11.5px] text-muted-foreground">
                              Attach 1–3 Reference Objects above and click Generate Visual (OpenAI). If OpenAI credits are unavailable, Ikigai automatically falls back to Code Render (Remotion).
                            </div>
                          ))}

                        {/* Visual Prompt + OpenAI Tier + Generate CTA (for AI & Hybrid modes) */}
                        {selectedVisualMode !== "code_render" && (
                          <div className="space-y-2.5">
                            <div className="space-y-1">
                              <label
                                htmlFor="trend-visual-prompt"
                                className="block text-[11.5px] font-semibold text-foreground"
                              >
                                Visual prompt ({selectedPost.visualStyle} · {selectedPost.aspectRatio})
                              </label>
                              <textarea
                                id="trend-visual-prompt"
                                data-testid="trend-visual-prompt-input"
                                rows={3}
                                value={selectedPost.visualPrompt}
                                onChange={(e) =>
                                  updatePost(selectedPost.id, (curr) => ({
                                    ...curr,
                                    visualPrompt: e.target.value,
                                  }))
                                }
                                className="w-full rounded-lg border border-border-strong/80 bg-card p-2.5 text-[12px] leading-relaxed text-foreground outline-none focus:border-primary/60"
                              />
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div
                                role="group"
                                aria-label="OpenAI image tier"
                                className="inline-flex items-center rounded-lg border border-border-strong/75 bg-card p-0.5 text-[11px] font-medium"
                              >
                                <button
                                  type="button"
                                  data-testid="media-tier-fast"
                                  aria-pressed={mediaQualityTier === "fast"}
                                  onClick={() => setMediaQualityTier("fast")}
                                  className={cn(
                                    "h-6.5 cursor-pointer rounded-md px-2 transition-colors",
                                    mediaQualityTier === "fast"
                                      ? "bg-foreground text-background"
                                      : "text-muted-foreground hover:text-foreground",
                                  )}
                                >
                                  Fast (2.6-flare)
                                </button>
                                <button
                                  type="button"
                                  data-testid="media-tier-precision"
                                  aria-pressed={mediaQualityTier === "precision"}
                                  onClick={() => setMediaQualityTier("precision")}
                                  className={cn(
                                    "h-6.5 cursor-pointer rounded-md px-2 transition-colors",
                                    mediaQualityTier === "precision"
                                      ? "bg-foreground text-background"
                                      : "text-muted-foreground hover:text-foreground",
                                  )}
                                >
                                  Precision (2.6-sunburst)
                                </button>
                              </div>

                              <button
                                type="button"
                                data-testid="generate-visual-openai-btn"
                                disabled={Boolean(generatingPostIds[selectedPost.id])}
                                onClick={() =>
                                  void generateVisualForPost(
                                    selectedPost,
                                    selectedVisualMode === "hybrid_composite"
                                      ? "hybrid_background"
                                      : "ai_reference",
                                  )
                                }
                                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-foreground px-3 text-[12px] font-semibold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                              >
                                {generatingPostIds[selectedPost.id] ? (
                                  <>
                                    <Loader2Icon className="size-3.5 animate-spin" aria-hidden="true" />
                                    Generating…
                                  </>
                                ) : (
                                  <>
                                    <ImageIcon className="size-3.5" aria-hidden="true" />
                                    {selectedVisualMode === "hybrid_composite"
                                      ? "Generate Scene (OpenAI)"
                                      : selectedPost.generatedImageUrl
                                        ? "Regenerate Visual (OpenAI)"
                                        : "Generate Visual (OpenAI)"}
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Attempt-by-Attempt Media Execution Trace Log */}
                        {selectedMediaTrace.length > 0 && (
                          <div
                            data-testid="media-attempt-trace-bar"
                            className="rounded-lg border border-border-strong/75 bg-card px-3 py-2 text-[11px]"
                          >
                            <button
                              type="button"
                              data-testid="toggle-media-trace-btn"
                              onClick={() =>
                                setExpandedMediaTracePostId((curr) =>
                                  curr === selectedPost.id ? null : selectedPost.id,
                                )
                              }
                              className="flex w-full cursor-pointer items-center justify-between gap-2 text-left"
                            >
                              <span className="font-medium text-foreground">
                                Trace: {selectedMediaTrace.length}{" "}
                                {selectedMediaTrace.length === 1 ? "attempt" : "attempts"}
                                {selectedMediaTrace.some((a) => a.status === "fallback")
                                  ? " · Fallback: Code Render (Remotion)"
                                  : " · Succeeded"}
                              </span>
                              {expandedMediaTracePostId === selectedPost.id ? (
                                <ChevronDownIcon className="size-3.5 text-muted-foreground" />
                              ) : (
                                <ChevronRightIcon className="size-3.5 text-muted-foreground" />
                              )}
                            </button>

                            {expandedMediaTracePostId === selectedPost.id && (
                              <ol className="mt-2 space-y-1 border-t border-border/75 pt-2 font-mono text-[10.5px]">
                                {selectedMediaTrace.map((att) => (
                                  <li key={att.attempt} className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-muted-foreground">#{att.attempt}</span>
                                    <span
                                      className={cn(
                                        "rounded px-1 py-0.5 font-semibold",
                                        att.status === "succeeded"
                                          ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400"
                                          : att.status === "fallback"
                                            ? "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                                            : "bg-danger-soft text-destructive",
                                      )}
                                    >
                                      {att.status}
                                    </span>
                                    <span className="text-foreground">
                                      {att.provider} ({att.model})
                                    </span>
                                    <span className="text-muted-foreground">
                                      {att.durationMs}ms
                                      {att.httpStatus ? ` · HTTP ${att.httpStatus}` : ""}
                                    </span>
                                    {att.reason && (
                                      <span className="font-sans text-muted-foreground">
                                        — {att.reason}
                                      </span>
                                    )}
                                  </li>
                                ))}
                              </ol>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Full Platform-Native Copy */}
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
                            Creator Copy
                          </h4>
                          <button
                            type="button"
                            onClick={() => handleCopyPost(selectedPost)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border-strong/75 bg-card px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted"
                          >
                            {copiedPostId === selectedPost.id ? (
                              <>
                                <CheckIcon className="size-3 text-emerald-600" aria-hidden="true" />
                                Copied
                              </>
                            ) : (
                              <>
                                <ClipboardCopyIcon className="size-3" aria-hidden="true" />
                                Copy post
                              </>
                            )}
                          </button>
                        </div>

                        <div className="space-y-3 rounded-xl border border-border-strong/75 bg-muted/20 p-4 text-[13px] leading-relaxed text-foreground">
                          <div>
                            <div className="text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                              Hook
                            </div>
                            <p className="mt-1 whitespace-pre-line font-semibold">
                              {selectedPost.hook}
                            </p>
                          </div>

                          <div className="border-t border-border/70 pt-3">
                            <div className="text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                              Body
                            </div>
                            <p className="mt-1 whitespace-pre-line text-foreground/90">
                              {selectedPost.body}
                            </p>
                          </div>

                          <div className="border-t border-border/70 pt-3">
                            <div className="text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                              Call to action
                            </div>
                            <p className="mt-1 font-medium text-foreground">{selectedPost.cta}</p>
                          </div>

                          <div className="flex flex-wrap gap-1.5 border-t border-border/70 pt-2.5">
                            {selectedPost.hashtags.map((tag) => (
                              <span
                                key={tag}
                                className="rounded bg-card px-2 py-0.5 font-mono text-[11px] text-muted-foreground"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* 9:16 Video Storyboard (Reels / TikTok posts) */}
                      {selectedPost.storyboard && selectedPost.storyboard.length > 0 && (
                        <div data-testid="trend-video-storyboard" className="space-y-2">
                          <div className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
                            <FilmIcon className="size-3.5" aria-hidden="true" />
                            9:16 Retention Storyboard ({selectedPost.storyboard.length} timed beats)
                          </div>
                          <ol className="space-y-1.5">
                            {selectedPost.storyboard.map((shot, idx) => (
                              <li
                                key={idx}
                                className="rounded-lg border border-border-strong/70 bg-muted/20 px-3 py-2 text-[12px] leading-relaxed text-foreground/90"
                              >
                                {shot}
                              </li>
                            ))}
                          </ol>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Pinned Footer Actions */}
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border/85 bg-card px-5 py-3 sm:pr-20">
                  <span
                    className={cn(
                      "inline-flex items-center rounded-md border px-2 py-1 text-[11px] font-medium",
                      APPROVAL_META[selectedPost.approvalStatus].badge,
                    )}
                  >
                    Status: {APPROVAL_META[selectedPost.approvalStatus].label}
                  </span>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-testid="approve-trend-post-btn"
                      disabled={!canAdmin}
                      onClick={() => handleApprovePost(selectedPost)}
                      className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/85 bg-card px-3 text-[12px] font-semibold text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-55"
                    >
                      <CheckIcon className="size-3.5 text-emerald-600" aria-hidden="true" />
                      {selectedPost.approvalStatus === "approved" ? "Approved (GO)" : "Approve (GO)"}
                    </button>

                    <button
                      type="button"
                      data-testid="push-trend-post-campaign-btn"
                      disabled={!canAdmin}
                      onClick={() => handlePushToCampaign(selectedPost)}
                      className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3.5 text-[12px] font-semibold text-primary-foreground shadow-2xs transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-55"
                    >
                      <SendIcon className="size-3.5" aria-hidden="true" />
                      {selectedPost.approvalStatus === "pushed_to_campaign"
                        ? "Push Copy Again"
                        : "Push to Campaign Outputs"}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid h-full place-items-center p-8 text-center text-[13px] text-muted-foreground">
                Select a post from the 20-post editorial matrix to inspect copy, visual studio, and live platform preview.
              </div>
            )
          }
        />
      </div>

      {/* Slide-over Manage Trend Sources Drawer */}
      {sourcesDrawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Manage Trend Radar Sources"
          data-testid="trend-sources-drawer"
          onClick={() => setSourcesDrawerOpen(false)}
          className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="h-full w-full max-w-xl border-l border-border-strong bg-card shadow-2xl"
          >
            <TrendSourcesManager
              orgSlug={org.slug}
              projectId={projectId}
              canEdit={canAdmin}
              onClose={() => setSourcesDrawerOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Fullscreen Visual Lightbox */}
      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightboxImage.title}
          data-testid="trend-image-lightbox"
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-2xl border border-border-strong bg-card shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5">
              <span className="truncate text-[13px] font-semibold text-foreground">
                {lightboxImage.title}
              </span>
              <button
                type="button"
                aria-label="Close fullscreen visual"
                onClick={() => setLightboxImage(null)}
                className="grid size-7 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <XIcon className="size-4" aria-hidden="true" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxImage.url}
              alt={lightboxImage.title}
              className="max-h-[80vh] w-auto object-contain"
            />
          </div>
        </div>
      )}
    </div>
  )
}
