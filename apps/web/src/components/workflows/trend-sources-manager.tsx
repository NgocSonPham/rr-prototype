"use client"

import * as React from "react"
import {
  ChevronDownIcon,
  GlobeIcon,
  PlusIcon,
  RadioIcon,
  ShieldCheckIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react"
import {
  addTrendSource,
  removeTrendSource,
  toggleTrendSource,
  TREND_SOURCE_CATEGORIES,
  TREND_SOURCE_CATEGORY_LABELS,
  TREND_SOURCE_KIND_LABELS,
  TREND_SOURCE_KINDS,
  useTrendSourcesStore,
  type TrendSourceCategory,
  type TrendSourceItem,
  type TrendSourceKind,
} from "../../lib/workflows/index"
import { cn } from "../../lib/utils"

function targetPlaceholderForKind(kind: TrendSourceKind): string {
  switch (kind) {
    case "voice_watchlist":
      return "Ethan Mollick, Andrej Karpathy, Andrew Ng"
    case "subreddit":
      return "r/ChatGPT, r/ArtificialInteligence"
    case "rss_feed":
      return "https://www.oneusefulthing.org/feed"
    case "connector_feed":
      return "connector:youtube-channels or mcp:market-radar"
    case "keyword_query":
    default:
      return "AI workplace adoption study 2026"
  }
}

export function TrendSourcesManager({
  orgSlug,
  projectId,
  canEdit,
  compact = false,
  onClose,
}: {
  orgSlug: string
  projectId?: string | null
  canEdit: boolean
  compact?: boolean
  onClose?: () => void
}) {
  const { sources } = useTrendSourcesStore(orgSlug, projectId)
  const [adding, setAdding] = React.useState(false)
  const [name, setName] = React.useState("")
  const [kind, setKind] = React.useState<TrendSourceKind>("voice_watchlist")
  const [category, setCategory] = React.useState<TrendSourceCategory>("industry_voices")
  const [target, setTarget] = React.useState("")
  const [brandSafetyMode, setBrandSafetyMode] = React.useState<"strict" | "standard">("strict")
  const [weight, setWeight] = React.useState<1 | 2 | 3>(2)
  const [formError, setFormError] = React.useState<string | null>(null)

  const grouped = React.useMemo(() => {
    const map = new Map<TrendSourceCategory, TrendSourceItem[]>()
    for (const src of sources) {
      const list = map.get(src.category) ?? []
      list.push(src)
      map.set(src.category, list)
    }
    return [...map.entries()]
  }, [sources])

  const activeCount = sources.filter((s) => s.enabled && s.status !== "needs_connector").length

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!canEdit) return
    const trimmedName = name.trim()
    const trimmedTarget = target.trim()
    if (!trimmedName || !trimmedTarget) {
      setFormError("Enter both a source name and a target URL, subreddit, query, or person.")
      return
    }
    if (kind === "rss_feed" && !/^https:\/\//i.test(trimmedTarget)) {
      setFormError("Custom RSS feeds must use a public https:// URL.")
      return
    }
    addTrendSource(
      orgSlug,
      {
        name: trimmedName,
        kind,
        category,
        target: trimmedTarget,
        scope: projectId ? "project" : "company",
        brandSafetyMode,
        weight,
      },
      projectId,
    )
    setName("")
    setTarget("")
    setFormError(null)
    setAdding(false)
  }

  return (
    <div
      data-testid="trend-sources-manager"
      className={cn(
        "flex flex-col bg-card",
        compact
          ? "space-y-2.5 rounded-xl border border-border-strong/75 bg-muted/20 p-3.5"
          : "h-full min-h-0 overflow-hidden",
      )}
    >
      {/* Header */}
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-2",
          !compact && "shrink-0 border-b border-border/80 px-5 py-3.5",
        )}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <RadioIcon className="size-3.5 text-primary" aria-hidden="true" />
            <h3 className={cn("font-semibold text-foreground", compact ? "text-[12.5px]" : "text-[15px]")}>
              Trend Radar Sources
            </h3>
            <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground">
              {activeCount} live / {sources.length} total
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Plug-and-play news, research studies, brand-safe meme threads, thought leaders, and custom RSS/MCP feeds.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {canEdit && (
            <button
              type="button"
              data-testid="open-add-trend-source-btn"
              onClick={() => {
                setAdding((v) => !v)
                setFormError(null)
              }}
              className="inline-flex h-7.5 cursor-pointer items-center gap-1 rounded-lg bg-foreground px-2.5 text-[11.5px] font-semibold text-background hover:opacity-90"
            >
              <PlusIcon className="size-3.5" aria-hidden="true" />
              Add Trend Source
            </button>
          )}
          {onClose && (
            <button
              type="button"
              aria-label="Close Trend Sources Manager"
              onClick={onClose}
              className="grid size-7.5 cursor-pointer place-items-center rounded-lg border border-border-strong/75 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <XIcon className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Add Trend Source Form */}
      {adding && canEdit && (
        <form
          data-testid="add-trend-source-form"
          onSubmit={handleSubmit}
          className={cn(
            "space-y-3 border-b border-border/80 bg-muted/25",
            compact ? "rounded-lg border p-3" : "shrink-0 px-5 py-4",
          )}
        >
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="ts-kind" className="block text-[11px] font-semibold text-foreground">
                Source kind
              </label>
              <div className="relative">
                <select
                  id="ts-kind"
                  data-testid="trend-source-kind-select"
                  value={kind}
                  onChange={(e) => {
                    const nextKind = e.target.value as TrendSourceKind
                    setKind(nextKind)
                    if (nextKind === "voice_watchlist") setCategory("industry_voices")
                    if (nextKind === "subreddit") setCategory("memes_culture")
                    if (nextKind === "rss_feed") setCategory("custom")
                  }}
                  className="h-8 w-full appearance-none rounded-lg border border-border-strong/80 bg-card pr-8 pl-2.5 text-[12px] text-foreground outline-none focus:border-primary/60"
                >
                  {TREND_SOURCE_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {TREND_SOURCE_KIND_LABELS[k]}
                    </option>
                  ))}
                </select>
                <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="ts-category" className="block text-[11px] font-semibold text-foreground">
                Category
              </label>
              <div className="relative">
                <select
                  id="ts-category"
                  data-testid="trend-source-category-select"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as TrendSourceCategory)}
                  className="h-8 w-full appearance-none rounded-lg border border-border-strong/80 bg-card pr-8 pl-2.5 text-[12px] text-foreground outline-none focus:border-primary/60"
                >
                  {TREND_SOURCE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {TREND_SOURCE_CATEGORY_LABELS[c]}
                    </option>
                  ))}
                </select>
                <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="ts-name" className="block text-[11px] font-semibold text-foreground">
                Display name
              </label>
              <input
                id="ts-name"
                data-testid="trend-source-name-input"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. One Useful Thing (Substack)"
                className="h-8 w-full rounded-lg border border-border-strong/80 bg-card px-2.5 text-[12px] text-foreground outline-none focus:border-primary/60"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="ts-target" className="block text-[11px] font-semibold text-foreground">
                Target (URL, subreddit, query, or people)
              </label>
              <input
                id="ts-target"
                data-testid="trend-source-target-input"
                type="text"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder={targetPlaceholderForKind(kind)}
                className="h-8 w-full rounded-lg border border-border-strong/80 bg-card px-2.5 text-[12px] text-foreground outline-none focus:border-primary/60"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3 text-[11.5px]">
              <label className="flex items-center gap-1.5 text-foreground">
                <span className="font-medium">Brand safety:</span>
                <select
                  aria-label="Brand safety mode"
                  value={brandSafetyMode}
                  onChange={(e) => setBrandSafetyMode(e.target.value as "strict" | "standard")}
                  className="h-7 rounded-md border border-border-strong/75 bg-card px-2 text-[11.5px] text-foreground outline-none"
                >
                  <option value="strict">Strict (WorkOptional)</option>
                  <option value="standard">Standard</option>
                </select>
              </label>

              <label className="flex items-center gap-1.5 text-foreground">
                <span className="font-medium">Priority weight:</span>
                <select
                  aria-label="Source priority weight"
                  value={weight}
                  onChange={(e) => setWeight(Number(e.target.value) as 1 | 2 | 3)}
                  className="h-7 rounded-md border border-border-strong/75 bg-card px-2 text-[11.5px] text-foreground outline-none"
                >
                  <option value={3}>High (3x)</option>
                  <option value={2}>Normal (2x)</option>
                  <option value={1}>Watchlist (1x)</option>
                </select>
              </label>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setAdding(false)}
                className="h-7.5 cursor-pointer rounded-lg border border-border-strong/75 bg-card px-2.5 text-[11.5px] font-medium text-muted-foreground hover:text-foreground"
              >
                Cancel
              </button>
              <button
                type="submit"
                data-testid="submit-trend-source-btn"
                className="h-7.5 cursor-pointer rounded-lg bg-primary px-3 text-[11.5px] font-semibold text-primary-foreground hover:bg-primary-hover"
              >
                Save Source
              </button>
            </div>
          </div>

          {formError && (
            <p role="alert" className="text-[11.5px] font-medium text-destructive">
              {formError}
            </p>
          )}
        </form>
      )}

      {/* Grouped Sources List */}
      <div className={cn("space-y-3", !compact && "flex-1 overflow-y-auto overscroll-contain p-5")}>
        {grouped.map(([cat, items]) => (
          <div key={cat} className="space-y-1.5">
            <div className="flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
              <span>{TREND_SOURCE_CATEGORY_LABELS[cat]}</span>
              <span>{items.length}</span>
            </div>

            <div className="space-y-1.5">
              {items.map((src) => {
                const isConnector = src.status === "needs_connector"
                return (
                  <div
                    key={src.id}
                    data-testid={`trend-source-row-${src.id}`}
                    className="flex items-start justify-between gap-2.5 rounded-lg border border-border-strong/70 bg-card px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-[12px] font-semibold text-foreground">
                          {src.name}
                        </span>
                        <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[9.5px] text-muted-foreground">
                          W{src.weight}
                        </span>
                        {src.brandSafetyMode === "strict" && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/10 px-1.5 py-0.5 text-[9.5px] font-medium text-emerald-700 dark:text-emerald-400">
                            <ShieldCheckIcon className="size-2.5" aria-hidden="true" />
                            Strict
                          </span>
                        )}
                        {isConnector && (
                          <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[9.5px] font-medium text-amber-700 dark:text-amber-400">
                            Needs Connector
                          </span>
                        )}
                        {typeof src.lastSignalCount === "number" && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-muted px-1.5 py-0.5 font-mono text-[9.5px] text-foreground/80">
                            <GlobeIcon className="size-2.5" aria-hidden="true" />
                            {src.lastSignalCount} signals
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[10.5px] text-muted-foreground">
                        {src.target}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={src.enabled}
                        aria-label={`Toggle ${src.name}`}
                        data-testid={`toggle-trend-source-${src.id}`}
                        disabled={!canEdit || isConnector}
                        onClick={() => toggleTrendSource(orgSlug, src.id, projectId)}
                        className={cn(
                          "relative inline-flex h-5 w-8.5 cursor-pointer items-center rounded-full border transition-colors",
                          src.enabled
                            ? "border-foreground bg-foreground"
                            : "border-border-strong bg-border-strong/75",
                          (!canEdit || isConnector) && "cursor-not-allowed opacity-45",
                        )}
                      >
                        <span
                          className={cn(
                            "block size-3.5 rounded-full bg-background shadow-2xs transition-transform",
                            src.enabled ? "translate-x-4" : "translate-x-0.5",
                          )}
                        />
                      </button>

                      {canEdit && (
                        <button
                          type="button"
                          aria-label={`Remove ${src.name}`}
                          onClick={() => removeTrendSource(orgSlug, src.id, projectId)}
                          className="grid size-6 cursor-pointer place-items-center rounded text-muted-foreground hover:bg-danger-soft hover:text-destructive"
                        >
                          <Trash2Icon className="size-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
