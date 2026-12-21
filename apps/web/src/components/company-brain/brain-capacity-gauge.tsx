"use client"

import * as React from "react"
import { ArrowRightIcon, ClockIcon, SparklesIcon } from "lucide-react"
import {
  formatTokenCount,
  type BrainCapacityTier,
  type BrainTokenBudget,
} from "../../lib/company-brain"
import { cn } from "../../lib/utils"

function ringColor(tier: BrainCapacityTier): string {
  if (tier === "high") return "text-destructive"
  if (tier === "recommended") return "text-amber-500"
  return "text-emerald-600 dark:text-emerald-400"
}

function barColor(tier: BrainCapacityTier): string {
  if (tier === "high") return "bg-destructive"
  if (tier === "recommended") return "bg-amber-500"
  return "bg-emerald-500"
}

function pillColor(tier: BrainCapacityTier): string {
  if (tier === "high") return "bg-danger-soft text-destructive"
  if (tier === "recommended") return "bg-amber-500/12 text-amber-700 dark:text-amber-400"
  return "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
}

export function BrainCapacityRing({
  percent,
  tier,
  size = 15,
}: {
  percent: number
  tier: BrainCapacityTier
  size?: number
}) {
  const clamped = Math.max(0, Math.min(100, percent))
  const r = 5.5
  const circumference = 2 * Math.PI * r
  const offset = circumference * (1 - clamped / 100)

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className="shrink-0 -rotate-90"
    >
      <circle
        cx="8"
        cy="8"
        r={r}
        stroke="currentColor"
        strokeWidth="2.2"
        className="text-border-strong/70"
      />
      <circle
        cx="8"
        cy="8"
        r={r}
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        className={ringColor(tier)}
      />
    </svg>
  )
}

export function BrainCompactTriggerButton({
  budget,
  testId,
  onClick,
}: {
  budget: BrainTokenBudget
  testId: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      title={`${formatTokenCount(budget.usedTokens)} / ${formatTokenCount(budget.limitTokens)} recommended tokens (${budget.usedPercent}%) — ${budget.tierLabel}`}
      className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-2.5 text-[12.5px] font-medium text-foreground transition-colors hover:bg-muted"
    >
      <BrainCapacityRing percent={budget.usedPercent} tier={budget.tier} />
      <span>Compact Brain</span>
      <span
        data-testid={`${testId}-usage`}
        className={cn(
          "rounded-full px-1.5 py-px text-[10.5px] font-semibold tabular-nums",
          pillColor(budget.tier),
        )}
      >
        {budget.usedPercent}%
      </span>
    </button>
  )
}

export function BrainCompactBudgetCard({
  budget,
  testId = "brain-compact-budget-card",
}: {
  budget: BrainTokenBudget
  testId?: string
}) {
  return (
    <div
      data-testid={testId}
      className="space-y-2.5 rounded-xl border border-border/80 bg-muted/25 p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BrainCapacityRing percent={budget.usedPercent} tier={budget.tier} size={18} />
          <div className="text-[12.5px] font-semibold text-foreground tabular-nums">
            {formatTokenCount(budget.usedTokens)}{" "}
            <span className="font-normal text-muted-foreground">
              / {formatTokenCount(budget.limitTokens)} recommended tokens ({budget.usedPercent}%)
            </span>
          </div>
        </div>
        <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", pillColor(budget.tier))}>
          {budget.tierLabel}
        </span>
      </div>

      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className={cn("h-full rounded-full transition-all", barColor(budget.tier))}
          style={{ width: `${Math.max(2, budget.usedPercent)}%` }}
        />
      </div>

      <div
        data-testid="brain-last-compacted"
        className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground"
      >
        <ClockIcon className="size-3.5 shrink-0" aria-hidden="true" />
        <span>
          Last compacted: <strong className="font-medium text-foreground">{budget.lastCompactedLabel}</strong>
        </span>
      </div>
    </div>
  )
}

export function BrainCompactPreviewComparison({
  budget,
  mergeableCount,
  staleCount,
  protectedPinnedCount,
}: {
  budget: BrainTokenBudget
  mergeableCount: number
  staleCount: number
  protectedPinnedCount: number
}) {
  return (
    <div
      data-testid="brain-compact-preview-comparison"
      className="space-y-3 rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-emerald-700 dark:text-emerald-400">
          <SparklesIcon className="size-4 shrink-0" aria-hidden="true" />
          <span>Compacted preview ready</span>
        </div>
        <span
          data-testid="brain-compact-reduction-badge"
          className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[12px] font-bold text-emerald-700 tabular-nums dark:text-emerald-300"
        >
          -{budget.reductionPercent}% ({formatTokenCount(budget.savedTokens)} tokens saved)
        </span>
      </div>

      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2.5">
        <div className="rounded-lg border border-border bg-card p-3">
          <div className="text-[10.5px] font-medium text-muted-foreground uppercase">Current</div>
          <div className="mt-0.5 text-[15px] font-semibold text-foreground tabular-nums">
            {formatTokenCount(budget.usedTokens)}
            <span className="ml-1 text-[11.5px] font-normal text-muted-foreground">
              ({budget.usedPercent}%)
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className={cn("h-full rounded-full", barColor(budget.tier))}
              style={{ width: `${Math.max(2, budget.usedPercent)}%` }}
            />
          </div>
        </div>

        <ArrowRightIcon className="size-4 text-muted-foreground" aria-hidden="true" />

        <div className="rounded-lg border border-emerald-500/40 bg-card p-3">
          <div className="text-[10.5px] font-semibold text-emerald-700 uppercase dark:text-emerald-400">
            After Compact
          </div>
          <div className="mt-0.5 text-[15px] font-semibold text-foreground tabular-nums">
            {formatTokenCount(budget.projectedTokens)}
            <span className="ml-1 text-[11.5px] font-normal text-emerald-700 dark:text-emerald-400">
              ({budget.projectedPercent}%)
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-emerald-500"
              style={{ width: `${Math.max(2, budget.projectedPercent)}%` }}
            />
          </div>
        </div>
      </div>

      <p className="text-[12px] leading-relaxed text-muted-foreground">
        Merges {mergeableCount} duplicate {mergeableCount === 1 ? "group" : "groups"}, archives{" "}
        {staleCount} stale {staleCount === 1 ? "item" : "items"}, and compresses overlapping recall
        chunks while keeping {protectedPinnedCount} pinned{" "}
        {protectedPinnedCount === 1 ? "item" : "items"} untouched. Nothing is replaced until you
        click <strong className="font-medium text-foreground">Apply Compacted Brain</strong>.
      </p>
    </div>
  )
}
