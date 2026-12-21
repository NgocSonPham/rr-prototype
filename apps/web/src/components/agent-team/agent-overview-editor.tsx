"use client"

import * as React from "react"
import { ChevronDownIcon, RotateCcwIcon, Trash2Icon } from "lucide-react"
import { cn } from "../../lib/utils"
import { useByokModels } from "../connectors/connectors-helpers"
import { ResizableSplitPane } from "../shell/resizable-split-pane"
import {
  getPublishedVersion,
  MAX_BUDGET_USD,
  MAX_CONCURRENT_RUNS,
  MAX_DESCRIPTION_LENGTH,
  MAX_INSTRUCTIONS_LENGTH,
  MIN_BUDGET_USD,
  MIN_CONCURRENT_RUNS,
} from "./agent-studio-seed"
import type { AgentStudioRecord, AgentVersionConfig, AgentVersionRecord } from "./agent-studio-types"
import {
  computeConfigDiff,
  formatModelLabel,
  keyToModelRef,
  modelRefToKey,
  STUDIO_MODEL_OPTIONS,
} from "./agent-version-diff"

export type InspectorTab = "history" | "diff" | "summary"

function formatVersionTimestamp(iso: string): string {
  const parsed = Date.parse(iso)
  if (Number.isNaN(parsed)) return iso
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(new Date(parsed))
}

function buildDiffHunks(lines: ReturnType<typeof computeConfigDiff>["instructionLines"]) {
  const CONTEXT = 2
  const keep = new Set<number>()
  lines.forEach((line, idx) => {
    if (line.type !== "same") {
      for (let k = Math.max(0, idx - CONTEXT); k <= Math.min(lines.length - 1, idx + CONTEXT); k++) {
        keep.add(k)
      }
    }
  })

  const out: Array<{ kind: "line"; line: (typeof lines)[number]; key: string } | { kind: "gap"; key: string; hidden: number }> = []
  let i = 0
  while (i < lines.length) {
    if (keep.has(i)) {
      out.push({ kind: "line", line: lines[i]!, key: `l-${i}` })
      i += 1
    } else {
      const start = i
      while (i < lines.length && !keep.has(i)) i += 1
      out.push({ kind: "gap", key: `g-${start}`, hidden: i - start })
    }
  }
  return out
}

export function AgentOverviewEditor({
  orgSlug = "workoptional-ai",
  agent,
  viewingVersion,
  draftConfig,
  isDirty,
  inspectorOpen,
  inspectorTab,
  onInspectorTabChange,
  onChangeConfig,
  onSelectVersion,
  onRollbackVersion,
  onDeleteDraft,
  validationError,
}: {
  orgSlug?: string
  agent: AgentStudioRecord
  viewingVersion: AgentVersionRecord
  draftConfig: AgentVersionConfig
  isDirty: boolean
  inspectorOpen: boolean
  inspectorTab: InspectorTab
  onInspectorTabChange: (tab: InspectorTab) => void
  onChangeConfig: (updater: (prev: AgentVersionConfig) => AgentVersionConfig) => void
  onSelectVersion: (version: number) => void
  onRollbackVersion: (version: number) => void
  onDeleteDraft: (version: number) => void
  validationError?: string | null
}) {
  const byokModels = useByokModels(orgSlug)
  const modelOptions = React.useMemo(() => {
    const map = new Map<string, { key: string; label: string }>()
    for (const opt of STUDIO_MODEL_OPTIONS) {
      map.set(opt.key, { key: opt.key, label: opt.label })
    }
    for (const entry of byokModels) {
      if (!entry.enabled) continue
      const key = `${entry.modelRef.id}:${entry.modelRef.version}`
      if (!map.has(key)) {
        const vendorPrefix =
          entry.vendor === "managed"
            ? "Managed"
            : entry.vendor === "muse"
              ? "Muse"
              : entry.vendor === "anthropic"
                ? "Anthropic"
                : entry.vendor === "openai"
                  ? "OpenAI"
                  : entry.vendor === "google"
                    ? "Google"
                    : entry.vendor === "xai"
                      ? "xAI"
                      : entry.vendor === "mistral"
                        ? "Mistral"
                        : entry.vendor === "openrouter"
                          ? "OpenRouter"
                          : "Custom"
        map.set(key, { key, label: `${vendorPrefix} · ${entry.label}` })
      }
    }
    return Array.from(map.values())
  }, [byokModels])
  const currentPublished = getPublishedVersion(agent)
  const diff = React.useMemo(
    () => computeConfigDiff(currentPublished?.config ?? null, draftConfig),
    [currentPublished, draftConfig],
  )

  const sortedVersions = React.useMemo(
    () => [...agent.versions].sort((a, b) => b.version - a.version),
    [agent.versions],
  )

  const descLen = draftConfig.description.length
  const instrLen = draftConfig.instructions.length
  const descOver = descLen > MAX_DESCRIPTION_LENGTH
  const instrOver = instrLen > MAX_INSTRUCTIONS_LENGTH

  const editorPane = (
      <div className="rounded-xl border border-border-strong/75 bg-card p-5 shadow-xs space-y-5">
        {validationError && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/30 bg-danger-soft px-3.5 py-2.5 text-[12.5px] font-medium text-destructive"
          >
            {validationError}
          </div>
        )}

        {/* Description */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <label htmlFor="agent-description" className="block text-[13px] leading-5 font-semibold text-foreground">
              Description
            </label>
            <span
              className={cn(
                "text-[11.5px] tabular-nums",
                descOver ? "font-medium text-destructive" : "text-muted-foreground",
              )}
            >
              {descLen.toLocaleString()} / {MAX_DESCRIPTION_LENGTH.toLocaleString()}
            </span>
          </div>
          <textarea
            id="agent-description"
            aria-label="Description"
            rows={2}
            value={draftConfig.description}
            onChange={(e) => {
              const value = e.target.value
              onChangeConfig((prev) => ({ ...prev, description: value }))
            }}
            placeholder="Summarize what this specialist owns and delivers..."
            className={cn(
              "w-full resize-y rounded-lg border bg-background/60 px-3 py-2 text-[13.5px] leading-relaxed text-foreground/90 placeholder:text-faint transition-colors",
              "focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/15",
              descOver
                ? "border-destructive focus:border-destructive"
                : "border-border-strong/80 focus:border-primary/50",
            )}
          />
        </div>

        {/* Instructions */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <label htmlFor="agent-instructions" className="block text-[13px] leading-5 font-semibold text-foreground">
              Instructions
            </label>
            <span
              className={cn(
                "text-[11.5px] tabular-nums",
                instrOver ? "font-medium text-destructive" : "text-muted-foreground",
              )}
            >
              {instrLen.toLocaleString()} / {MAX_INSTRUCTIONS_LENGTH.toLocaleString()}
            </span>
          </div>
          <textarea
            id="agent-instructions"
            aria-label="Instructions"
            value={draftConfig.instructions}
            onChange={(e) => {
              const value = e.target.value
              onChangeConfig((prev) => ({ ...prev, instructions: value }))
            }}
            placeholder="Define role behavior, tone, and task guardrails..."
            className={cn(
              "min-h-[260px] w-full resize-y rounded-lg border bg-muted/25 px-3.5 py-3 font-mono text-[12.5px] leading-relaxed text-foreground/90 placeholder:text-faint transition-colors",
              "focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/15",
              instrOver
                ? "border-destructive focus:border-destructive"
                : "border-border-strong/80 focus:border-primary/50",
            )}
          />
          <p className="text-[12px] text-muted-foreground">
            Defines task behavior only. Mentioning files or tools here does not grant data access.
          </p>
        </div>

        {/* Model & Runtime Guardrails */}
        <div className="grid grid-cols-1 gap-4 border-t border-border/70 pt-5 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="agent-model" className="block text-[13px] leading-5 font-semibold text-foreground">
              Model
            </label>
            <div className="relative">
              <select
                id="agent-model"
                aria-label="Model"
                value={modelRefToKey(draftConfig.model)}
                onChange={(e) => {
                  const nextModel = keyToModelRef(e.target.value)
                  onChangeConfig((prev) => ({ ...prev, model: nextModel }))
                }}
                className="h-9 w-full appearance-none truncate rounded-lg border border-border-strong/80 bg-background/60 px-3 pr-9 text-[13px] text-foreground transition-colors focus:border-primary/50 focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/15"
              >
                {modelOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <ChevronDownIcon
                className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </div>
            <p className="text-[12px] text-muted-foreground">
              Connect Muse, Claude, OpenAI, Gemini, xAI, Mistral &amp; custom models in Connectors → AI Providers (BYOK).
            </p>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="block text-[13px] leading-5 font-semibold text-foreground">
              Parallel runs &amp; daily limit
            </span>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="agent-max-runs" className="sr-only">
                  Max parallel runs
                </label>
                <div className="relative">
                  <input
                    id="agent-max-runs"
                    aria-label="Max parallel runs"
                    type="number"
                    min={MIN_CONCURRENT_RUNS}
                    max={MAX_CONCURRENT_RUNS}
                    step={1}
                    value={draftConfig.guardrails.maxConcurrentRuns}
                    onChange={(e) => {
                      const raw = Number(e.target.value)
                      if (Number.isNaN(raw)) return
                      onChangeConfig((prev) => ({
                        ...prev,
                        guardrails: { ...prev.guardrails, maxConcurrentRuns: Math.trunc(raw) },
                      }))
                    }}
                    className="h-9 w-full rounded-lg border border-border-strong/80 bg-background/60 px-3 pr-12 text-[13px] tabular-nums text-foreground transition-colors focus:border-primary/50 focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/15"
                  />
                  <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[11.5px] text-muted-foreground">
                    runs
                  </span>
                </div>
              </div>

              <div>
                <label htmlFor="agent-budget-cap" className="sr-only">
                  Daily run limit
                </label>
                <div className="relative">
                  <input
                    id="agent-budget-cap"
                    aria-label="Daily run limit"
                    type="number"
                    min={MIN_BUDGET_USD}
                    max={MAX_BUDGET_USD}
                    step={1}
                    value={draftConfig.guardrails.budgetPerDayUsd}
                    onChange={(e) => {
                      const raw = Number(e.target.value)
                      if (Number.isNaN(raw)) return
                      onChangeConfig((prev) => ({
                        ...prev,
                        guardrails: { ...prev.guardrails, budgetPerDayUsd: raw },
                      }))
                    }}
                    className="h-9 w-full rounded-lg border border-border-strong/80 bg-background/60 px-3 pr-16 text-[13px] tabular-nums text-foreground transition-colors focus:border-primary/50 focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/15"
                  />
                  <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[11.5px] text-muted-foreground">
                    runs/day
                  </span>
                </div>
              </div>
            </div>
            <p className="text-[12px] text-muted-foreground">
              Shared entity across concurrent tasks
            </p>
          </div>
        </div>
      </div>
  )

  const inspectorPane = (
        <aside
          data-testid="agent-inspector-panel"
          className="flex flex-col overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs"
        >
          <div
            role="tablist"
            aria-label="Version inspector"
            className="grid grid-cols-3 border-b border-border bg-muted/30 p-1"
          >
            {(
              [
                { id: "history", label: `History (${agent.versions.length})` },
                { id: "diff", label: "Diff" },
                { id: "summary", label: "Summary" },
              ] as const
            ).map((tab) => {
              const active = inspectorTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onInspectorTabChange(tab.id)}
                  className={cn(
                    "inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-md text-[12px] font-medium transition-colors",
                    "outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/35",
                    active
                      ? "bg-card text-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span>{tab.label}</span>
                  {tab.id === "diff" && diff.hasChanges && (
                    <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
                  )}
                </button>
              )
            })}
          </div>

          {inspectorTab === "history" && (
            <div data-testid="inspector-history" className="divide-y divide-border/70">
              {sortedVersions.map((v) => {
                const isCurrent = v.version === agent.currentVersion
                const isViewing = v.version === viewingVersion.version
                const canRollback = v.stage === "published" && !isCurrent
                const canDelete = v.stage === "draft" && !isCurrent && agent.versions.length > 1

                return (
                  <div
                    key={v.version}
                    data-testid={`history-version-${v.version}`}
                    className={cn(
                      "px-4 py-3 transition-colors",
                      isViewing ? "bg-muted/45" : "hover:bg-muted/25",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectVersion(v.version)}
                        className="min-w-0 flex-1 cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[12.5px] font-semibold text-foreground">
                            v{v.version}
                          </span>
                          {isCurrent && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                              <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                              Current
                            </span>
                          )}
                          {v.stage === "draft" && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                              <span className="size-1.5 rounded-full bg-amber-500" aria-hidden="true" />
                              Draft
                            </span>
                          )}
                          {!isCurrent && v.stage === "published" && (
                            <span className="text-[11px] font-medium text-muted-foreground">Published</span>
                          )}
                          {isViewing && (
                            <span className="text-[11px] font-medium text-foreground/70">· Viewing</span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                          {formatVersionTimestamp(v.updatedAt)}
                        </p>
                      </button>

                      <div className="flex shrink-0 items-center gap-1">
                        {canRollback && (
                          <button
                            type="button"
                            aria-label={`Set v${v.version} as current`}
                            onClick={() => onRollbackVersion(v.version)}
                            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border-strong/70 bg-card px-2 text-[11.5px] font-medium text-foreground transition-colors hover:bg-muted"
                          >
                            <RotateCcwIcon className="size-3 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                            Rollback
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            aria-label={`Delete draft v${v.version}`}
                            onClick={() => onDeleteDraft(v.version)}
                            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border-strong/70 bg-card px-2 text-[11.5px] font-medium text-muted-foreground transition-colors hover:border-destructive/40 hover:text-destructive"
                          >
                            <Trash2Icon className="size-3" strokeWidth={1.75} aria-hidden="true" />
                            Delete
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {inspectorTab === "diff" && (
            <div data-testid="inspector-diff" className="flex flex-col">
              <div className="border-b border-border/70 px-4 py-2.5 text-[11.5px] text-muted-foreground">
                Comparing{" "}
                <strong className="font-medium text-foreground">
                  {isDirty ? "Unsaved edits" : `v${viewingVersion.version}`}
                </strong>{" "}
                against{" "}
                <strong className="font-medium text-foreground">
                  {agent.currentVersion != null ? `Current v${agent.currentVersion}` : "empty"}
                </strong>
              </div>

              {!diff.hasChanges ? (
                <div className="px-4 py-8 text-center text-[12.5px] text-muted-foreground">
                  No differences from {agent.currentVersion != null ? `Current v${agent.currentVersion}` : "baseline"}.
                </div>
              ) : (
                <div className="max-h-[460px] space-y-3 overflow-y-auto p-4 text-[12px]">
                  {diff.descriptionChanged && (
                    <div className="space-y-1">
                      <div className="font-semibold text-foreground">Description</div>
                      <div className="rounded-md bg-red-500/10 px-2.5 py-1.5 text-red-800 dark:text-red-300">
                        - {diff.baseDescription || "(empty)"}
                      </div>
                      <div className="rounded-md bg-emerald-500/10 px-2.5 py-1.5 text-emerald-800 dark:text-emerald-300">
                        + {diff.targetDescription || "(empty)"}
                      </div>
                    </div>
                  )}

                  {diff.modelChanged && (
                    <div className="space-y-1">
                      <div className="font-semibold text-foreground">Model</div>
                      <div className="rounded-md bg-red-500/10 px-2.5 py-1 text-red-800 dark:text-red-300">
                        - {diff.baseModelLabel}
                      </div>
                      <div className="rounded-md bg-emerald-500/10 px-2.5 py-1 text-emerald-800 dark:text-emerald-300">
                        + {diff.targetModelLabel}
                      </div>
                    </div>
                  )}

                  {diff.guardrailsChanged && (
                    <div className="space-y-1">
                      <div className="font-semibold text-foreground">Parallel runs &amp; daily limit</div>
                      <div className="rounded-md bg-red-500/10 px-2.5 py-1 text-red-800 dark:text-red-300">
                        - {diff.baseGuardrails.maxConcurrentRuns} runs · {diff.baseGuardrails.budgetPerDayUsd} runs/day
                      </div>
                      <div className="rounded-md bg-emerald-500/10 px-2.5 py-1 text-emerald-800 dark:text-emerald-300">
                        + {diff.targetGuardrails.maxConcurrentRuns} runs · {diff.targetGuardrails.budgetPerDayUsd} runs/day
                      </div>
                    </div>
                  )}

                  {diff.instructionsChanged && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">Instructions</span>
                        <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                          <span className="text-emerald-700 dark:text-emerald-400">+{diff.addedLines}</span>{" "}
                          <span className="text-red-700 dark:text-red-400">-{diff.removedLines}</span>
                        </span>
                      </div>
                      <div className="overflow-x-auto rounded-lg border border-border bg-background/70 font-mono text-[11.5px] leading-relaxed">
                        {buildDiffHunks(diff.instructionLines).map((item) =>
                          item.kind === "gap" ? (
                            <div
                              key={item.key}
                              className="border-y border-border/50 bg-muted/40 px-2.5 py-0.5 text-[10.5px] text-faint"
                            >
                              ··· {item.hidden} unchanged {item.hidden === 1 ? "line" : "lines"}
                            </div>
                          ) : (
                            <div
                              key={item.key}
                              className={cn(
                                "whitespace-pre-wrap break-words px-2.5 py-0.5",
                                item.line.type === "add" && "bg-emerald-500/10 text-emerald-900 dark:text-emerald-200",
                                item.line.type === "remove" && "bg-red-500/10 text-red-900 dark:text-red-200",
                                item.line.type === "same" && "text-muted-foreground",
                              )}
                            >
                              <span className="mr-2 inline-block w-3 select-none opacity-70">
                                {item.line.type === "add" ? "+" : item.line.type === "remove" ? "-" : " "}
                              </span>
                              {item.line.text || " "}
                            </div>
                          ),
                        )}
                      </div>
                    </div>
                  )}

                  {diff.brainChanged && (
                    <div className="space-y-1" data-testid="diff-brain-section">
                      <div className="font-semibold text-foreground">Brain</div>
                      <ul className="space-y-1">
                        {diff.brainChanges.map((change, idx) => (
                          <li
                            key={idx}
                            className="rounded-md bg-muted/60 px-2.5 py-1 text-[12px] text-foreground/90"
                          >
                            {change}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {diff.toolsChanged && (
                    <div className="space-y-1" data-testid="diff-tools-section">
                      <div className="font-semibold text-foreground">Tools</div>
                      <ul className="space-y-1 font-mono text-[11.5px]">
                        {diff.toolChanges.map((change) => (
                          <li
                            key={`${change.kind}-${change.id}`}
                            className={cn(
                              "rounded-md px-2.5 py-1",
                              change.kind === "added" && "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
                              change.kind === "removed" && "bg-red-500/10 text-red-800 dark:text-red-300",
                              change.kind === "permission" && "bg-amber-500/10 text-amber-800 dark:text-amber-300",
                            )}
                          >
                            {change.kind === "added"
                              ? `+ ${change.id} (${change.after})`
                              : change.kind === "removed"
                                ? `- ${change.id}`
                                : `~ ${change.id}: ${change.before} -> ${change.after}`}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {diff.skillsChanged && (
                    <div className="space-y-1" data-testid="diff-skills-section">
                      <div className="font-semibold text-foreground">Skills</div>
                      <ul className="space-y-1 font-mono text-[11.5px]">
                        {diff.skillChanges.map((change) => (
                          <li
                            key={`${change.kind}-${change.id}`}
                            className={cn(
                              "rounded-md px-2.5 py-1",
                              change.kind === "added" && "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
                              change.kind === "removed" && "bg-red-500/10 text-red-800 dark:text-red-300",
                              change.kind === "toggled" && "bg-muted/70 text-foreground/90",
                            )}
                          >
                            {change.kind === "added"
                              ? `+ ${change.id}`
                              : change.kind === "removed"
                                ? `- ${change.id}`
                                : `~ ${change.id}: ${change.before} -> ${change.after}`}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {diff.channelsChanged && (
                    <div className="space-y-1" data-testid="diff-channels-section">
                      <div className="font-semibold text-foreground">Channels</div>
                      <ul className="space-y-1 text-[12px]">
                        {diff.channelChanges.map((change) => (
                          <li
                            key={change.kind}
                            className="rounded-md bg-muted/60 px-2.5 py-1 text-foreground/90"
                          >
                            <span className="font-mono font-medium capitalize">{change.kind}</span>: {change.summary}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {inspectorTab === "summary" && (
            <div data-testid="inspector-summary" className="divide-y divide-border/70 text-[12.5px]">
              <dl className="divide-y divide-border/70">
                <div className="px-4 py-2.5">
                  <dt className="text-[11.5px] text-muted-foreground">Component ID</dt>
                  <dd className="mt-0.5 truncate font-mono text-[11.5px] text-foreground/85">
                    {agent.componentId}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <dt className="text-muted-foreground">Viewing</dt>
                  <dd className="font-mono font-medium text-foreground">
                    v{viewingVersion.version} ({viewingVersion.stage})
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <dt className="text-muted-foreground">Current</dt>
                  <dd className="font-mono font-medium text-foreground">
                    {agent.currentVersion != null ? `v${agent.currentVersion}` : "None"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <dt className="text-muted-foreground">Model</dt>
                  <dd className="truncate font-medium text-foreground">
                    {formatModelLabel(draftConfig.model, true)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <dt className="text-muted-foreground">Parallel runs</dt>
                  <dd className="tabular-nums font-medium text-foreground">
                    Up to {draftConfig.guardrails.maxConcurrentRuns} · {draftConfig.guardrails.budgetPerDayUsd} runs/day
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <dt className="text-muted-foreground">Capabilities</dt>
                  <dd className="font-medium text-foreground">
                    {draftConfig.brain.useCompanyBrain ? "Brain · " : ""}
                    {draftConfig.tools.length} tools · {draftConfig.skills.filter((s) => s.enabled).length} skills
                  </dd>
                </div>
              </dl>
              <p className="px-4 py-3 text-[11.5px] leading-relaxed text-muted-foreground">
                Active runs stay pinned to the published version they started on. Publishing a new version affects new
                runs without interrupting in-flight work.
              </p>
            </div>
          )}
        </aside>
  )

  return (
    <div
      id="agent-panel-overview"
      role="tabpanel"
      aria-labelledby="agent-tab-overview"
      className="flex flex-1 flex-col lg:h-full lg:min-h-0 lg:overflow-hidden"
    >
      {inspectorOpen ? (
        <ResizableSplitPane
          storageKey="agent-overview"
          defaultLeftPercent={66}
          minLeftPx={400}
          minRightPx={280}
          left={<div className="pb-4">{editorPane}</div>}
          right={<div className="pb-4">{inspectorPane}</div>}
        />
      ) : (
        <div className="pb-4">{editorPane}</div>
      )}
    </div>
  )
}
