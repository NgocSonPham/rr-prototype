"use client"

import * as React from "react"
import {
  AlertTriangleIcon,
  CheckIcon,
  ChevronDownIcon,
  EyeIcon,
  FileTextIcon,
  Link2Icon,
  PinIcon,
  PlusIcon,
  RotateCcwIcon,
  SearchIcon,
  SlidersHorizontalIcon,
  Trash2Icon,
  UploadIcon,
  XIcon,
} from "lucide-react"
import { cn } from "../../lib/utils"
import type { AgentId } from "../../lib/mock"
import { ListPaginationBar, ListSearchInput, ListSelect } from "../shell/list-controls"
import { ResizableSplitPane } from "../shell/resizable-split-pane"
import {
  analyzeBrainImport,
  applyBrainCompact,
  applyBrainImport,
  computeBrainCompactPlan,
  runBrainRecall,
  undoBrainLogEntry,
  type BrainCompactOptions,
  type BrainImportPreviewItem,
  type ImportResolution,
  type IncomingBrainItem,
} from "./agent-brain-utils"
import type {
  AgentBrainConfig,
  AgentChannelKind,
  AgentKnowledgeDoc,
  AgentKnowledgeVisibility,
  AgentLearnedRule,
  AgentLearningLogAction,
  AgentPendingLesson,
  AgentStudioRecord,
} from "./agent-studio-types"

export type BrainSubTab = "memory" | "files" | "activity"
export type BrainVisibilityFilter = "all" | "internal" | "public" | "channel"
export type BrainRuleSortKey = "pinned" | "most_used" | "newest"

export const BRAIN_RULES_PAGE_SIZE = 6
export const BRAIN_ACTIVITY_PAGE_SIZE = 8

const BRAIN_VISIBILITY_OPTIONS = [
  { value: "all", label: "Visibility: All" },
  { value: "internal", label: "Visibility: Internal" },
  { value: "public", label: "Visibility: Public" },
  { value: "channel", label: "Visibility: Channel" },
] as const

const BRAIN_RULE_SORT_OPTIONS = [
  { value: "pinned", label: "Sort: Pinned first" },
  { value: "most_used", label: "Sort: Most used" },
  { value: "newest", label: "Sort: Newest" },
] as const

export function filterAndSortMemoryRules(
  rules: readonly AgentLearnedRule[],
  opts: {
    query: string
    visibility: BrainVisibilityFilter
    sortBy: BrainRuleSortKey
  },
): AgentLearnedRule[] {
  const q = opts.query.trim().toLowerCase()
  const filtered = rules.filter((rule) => {
    const vis = rule.visibility ?? "internal"
    if (opts.visibility !== "all" && vis !== opts.visibility) return false
    if (q) {
      const hay = `${rule.rule} ${rule.source}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })

  const sorted = [...filtered]
  sorted.sort((a, b) => {
    if (opts.sortBy === "most_used") {
      return (b.reinforcedCount ?? 1) - (a.reinforcedCount ?? 1)
    }
    if (opts.sortBy === "newest") {
      return Date.parse(b.learnedAt) - Date.parse(a.learnedAt)
    }
    // "pinned": pinned rules first, then most used
    const aPin = a.pinned ? 0 : 1
    const bPin = b.pinned ? 0 : 1
    if (aPin !== bPin) return aPin - bPin
    return (b.reinforcedCount ?? 1) - (a.reinforcedCount ?? 1)
  })
  return sorted
}

const MAX_CONTEXT_FILES = 10

const RECALL_PRESETS: Readonly<Record<AgentId, readonly [string, string]>> = {
  inky: ["Write a Facebook launch post with a reader hook", "Instagram caption for WorkOptional free chapter"],
  chief: ["Plan a 3-phase book launch with KPI targets", "Which channels should we schedule first?"],
  ollie: ["Review a draft promising guaranteed 10x returns", "Rewrite a hype headline in our calm brand voice"],
  scout: ["Compare Vietnam and Singapore posting engagement", "Summarize reader personas with verified metrics"],
  bea: ["Schedule 3 launch posts for Vietnam audience", "Check brand review before approval queue"],
  zip: ["Format carousel and caption for Instagram publish", "Prepare Facebook Page link placement"],
  coco: ["Reply to a comment asking for individual stock tips", "Answer a reader asking for the free chapter link"],
  closer: ["Follow up a warm lead who downloaded Chapter 1", "Handle a lead asking to opt out on Messenger"],
}

function formatShortDate(iso: string): string {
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

function originLabel(origin: AgentLearnedRule["origin"]): string {
  if (origin === "manual") return "Manual"
  if (origin === "approved") return "Approved"
  return "Learned"
}

function logActionLabel(action: AgentLearningLogAction): string {
  switch (action) {
    case "reinforced":
      return "Reinforced"
    case "kept_in_project":
      return "Kept in project"
    case "learned":
      return "Auto-learned"
    case "compacted":
      return "Compacted"
    case "approved":
      return "Approved"
    case "rejected":
      return "Dismissed"
    default:
      return "Updated"
  }
}

function knowledgeKindLabel(kind: AgentKnowledgeDoc["kind"]): string {
  switch (kind) {
    case "playbook":
      return "Playbook"
    case "style_guide":
      return "Style guide"
    case "example":
      return "Example"
    default:
      return "Reference"
  }
}

type VisibilityValue = "internal" | "public" | "channel:website" | "channel:email" | "channel:telegram"

function toVisibilityValue(
  visibility?: AgentKnowledgeVisibility,
  channelTarget?: AgentChannelKind,
): VisibilityValue {
  if (visibility === "public") return "public"
  if (visibility === "channel") {
    return `channel:${channelTarget ?? "website"}` as VisibilityValue
  }
  return "internal"
}

function fromVisibilityValue(val: VisibilityValue): {
  visibility: AgentKnowledgeVisibility
  channelTarget?: AgentChannelKind
} {
  if (val === "public") return { visibility: "public" }
  if (val.startsWith("channel:")) {
    return { visibility: "channel", channelTarget: val.slice(8) as AgentChannelKind }
  }
  return { visibility: "internal" }
}

function VisibilitySelect({
  ariaLabel,
  visibility,
  channelTarget,
  onChange,
}: {
  ariaLabel: string
  visibility?: AgentKnowledgeVisibility
  channelTarget?: AgentChannelKind
  onChange: (next: { visibility: AgentKnowledgeVisibility; channelTarget?: AgentChannelKind }) => void
}) {
  const value = toVisibilityValue(visibility, channelTarget)
  return (
    <span className="relative inline-flex items-center">
      <select
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange(fromVisibilityValue(e.target.value as VisibilityValue))}
        className={cn(
          "h-6.5 cursor-pointer appearance-none rounded-md border pr-6 pl-2 text-[11.5px] font-medium transition-colors focus:border-primary/50 focus:outline-none",
          value === "public"
            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
            : value.startsWith("channel:")
              ? "border-border-strong bg-muted text-foreground/85"
              : "border-border bg-background/70 text-muted-foreground",
        )}
      >
        <option value="internal">Internal only</option>
        <option value="public">Public · All channels</option>
        <option value="channel:website">Channel · Website</option>
        <option value="channel:email">Channel · Email</option>
        <option value="channel:telegram">Channel · Telegram</option>
      </select>
      <ChevronDownIcon
        className="pointer-events-none absolute right-1.5 size-3 text-current opacity-65"
        strokeWidth={1.75}
        aria-hidden="true"
      />
    </span>
  )
}

function FilePreviewModal({
  doc,
  onClose,
}: {
  doc: AgentKnowledgeDoc
  onClose: () => void
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="brain-file-preview-title"
      data-testid="brain-file-preview-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/25 p-4 backdrop-blur-[1px]"
    >
      <div className="flex max-h-[80vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-border-strong bg-card shadow-lg">
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-3.5">
          <div className="min-w-0">
            <h2 id="brain-file-preview-title" className="truncate text-[14.5px] font-semibold text-foreground">
              {doc.title}
            </h2>
            <p className="mt-0.5 text-[12px] text-muted-foreground">
              {knowledgeKindLabel(doc.kind)}
              {doc.source ? ` · ${doc.source}` : ""} · Updated {formatShortDate(doc.updatedAt)}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close file preview"
            onClick={onClose}
            className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4 space-y-3">
          <p className="text-[13px] leading-relaxed text-foreground/85">{doc.summary}</p>
          <pre className="whitespace-pre-wrap rounded-lg border border-border bg-muted/25 p-3.5 font-mono text-[12px] leading-relaxed text-foreground/85">
            {doc.content || doc.summary}
          </pre>
        </div>
      </div>
    </div>
  )
}

function BrainImportModal({
  mode,
  brain,
  onClose,
  onConfirm,
}: {
  mode: "upload" | "link" | "rules"
  brain: AgentBrainConfig
  onClose: () => void
  onConfirm: (resolved: BrainImportPreviewItem[]) => void
}) {
  const [rawInput, setRawInput] = React.useState(() => {
    if (mode === "link") {
      return "Launch Hook Swipe File.md"
    }
    if (mode === "upload") {
      return [
        "Always open LinkedIn carousels with a one-sentence reader mistake.",
        "Open Facebook posts with a single concrete reader situation before introducing the product or book.",
        "Always promise guaranteed 10x financial returns in paid campaign hooks.",
      ].join("\n")
    }
    return ""
  })
  const [docTitle, setDocTitle] = React.useState(
    mode === "link" ? "Company Launch Proof Sheet.md" : "Q1 Campaign Notes.md",
  )
  const [docSummary, setDocSummary] = React.useState(
    mode === "link"
      ? "Verified reader quotes, chapter topics, and approved launch dates from Company Assets."
      : "Draft notes and channel constraints for upcoming launch posts.",
  )
  const [preview, setPreview] = React.useState<BrainImportPreviewItem[] | null>(() => {
    if (mode === "upload") {
      const lines = [
        "Always open LinkedIn carousels with a one-sentence reader mistake.",
        "Open Facebook posts with a single concrete reader situation before introducing the product or book.",
        "Always promise guaranteed 10x financial returns in paid campaign hooks.",
      ]
      const incoming: IncomingBrainItem[] = lines.map((text, idx) => ({
        id: `imp-rule-${Date.now()}-${idx}`,
        kind: "rule",
        text,
        source: "Uploaded notes",
      }))
      return analyzeBrainImport(brain, incoming)
    }
    if (mode === "link") {
      const incoming: IncomingBrainItem[] = [
        {
          id: `imp-doc-${Date.now()}`,
          kind: "file",
          title: "Company Launch Proof Sheet.md",
          docKind: "reference",
          summary: "Verified reader quotes, chapter topics, and approved launch dates from Company Assets.",
          content: "# Company Launch Proof Sheet\n\n- Verified book title and launch dates.\n- Approved chapter excerpts for organic posts.",
          source: "Company Assets",
        },
      ]
      return analyzeBrainImport(brain, incoming)
    }
    return null
  })

  const runPreview = () => {
    if (mode === "link") {
      const title = docTitle.trim()
      if (!title) return
      const incoming: IncomingBrainItem[] = [
        {
          id: `imp-doc-${Date.now()}`,
          kind: "file",
          title,
          docKind: "reference",
          summary: docSummary.trim() || "Linked Company Asset reference.",
          content: docSummary.trim() || title,
          source: "Company Assets",
        },
      ]
      setPreview(analyzeBrainImport(brain, incoming))
      return
    }

    const lines = rawInput
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
    if (lines.length === 0) return

    const incoming: IncomingBrainItem[] = lines.map((text, idx) => ({
      id: `imp-rule-${Date.now()}-${idx}`,
      kind: "rule",
      text,
      source: mode === "upload" ? docTitle.trim() || "Uploaded notes" : "Imported rules",
    }))
    setPreview(analyzeBrainImport(brain, incoming))
  }

  const updateResolution = (index: number, resolution: ImportResolution) => {
    setPreview((prev) =>
      prev ? prev.map((row, idx) => (idx === index ? { ...row, resolution } : row)) : prev,
    )
  }

  const counts = React.useMemo(() => {
    if (!preview) return { added: 0, duplicates: 0, conflicts: 0 }
    return {
      added: preview.filter((p) => p.status === "new").length,
      duplicates: preview.filter((p) => p.status === "duplicate").length,
      conflicts: preview.filter((p) => p.status === "conflict").length,
    }
  }, [preview])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="brain-import-title"
      data-testid="brain-import-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/25 p-4 backdrop-blur-[1px]"
    >
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-border-strong bg-card shadow-lg">
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-3.5">
          <div>
            <h2 id="brain-import-title" className="text-[15px] font-semibold text-foreground">
              {mode === "link"
                ? "Link Company Asset · Conflict check"
                : "Pre-import duplicate & conflict preview"}
            </h2>
            <p className="mt-0.5 text-[12.5px] text-muted-foreground">
              Checks incoming items against Agent Memory, Files, and Company Brain before saving.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close import modal"
            onClick={onClose}
            className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4 space-y-4">
          {mode === "link" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <label htmlFor="import-doc-title" className="text-[12px] font-medium text-foreground">
                  Asset filename
                </label>
                <input
                  id="import-doc-title"
                  type="text"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  className="h-8.5 rounded-lg border border-border-strong/80 bg-background/60 px-2.5 text-[13px] text-foreground focus:border-primary/50 focus:bg-card focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="import-doc-summary" className="text-[12px] font-medium text-foreground">
                  Summary / guidance
                </label>
                <input
                  id="import-doc-summary"
                  type="text"
                  value={docSummary}
                  onChange={(e) => setDocSummary(e.target.value)}
                  className="h-8.5 rounded-lg border border-border-strong/80 bg-background/60 px-2.5 text-[13px] text-foreground focus:border-primary/50 focus:bg-card focus:outline-none"
                />
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="import-rules-input" className="text-[12px] font-medium text-foreground">
                Paste rules or notes (one per line)
              </label>
              <textarea
                id="import-rules-input"
                rows={4}
                value={rawInput}
                onChange={(e) => setRawInput(e.target.value)}
                placeholder="Enter one rule or playbook guideline per line..."
                className="w-full rounded-lg border border-border-strong/80 bg-muted/25 p-2.5 text-[12.5px] leading-relaxed text-foreground focus:border-primary/50 focus:bg-card focus:outline-none"
              />
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={runPreview}
              className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-border-strong/80 bg-background/70 px-3 text-[12.5px] font-medium text-foreground hover:bg-muted"
            >
              Run conflict check
            </button>
            {preview && (
              <span className="text-[12px] text-muted-foreground">
                {counts.added} new · {counts.duplicates} duplicate · {counts.conflicts} conflict
              </span>
            )}
          </div>

          {preview && preview.length > 0 && (
            <div className="divide-y divide-border rounded-xl border border-border-strong/75 bg-background/50">
              {preview.map((row, idx) => {
                const incomingText = row.item.kind === "file" ? `${row.item.title} — ${row.item.summary}` : row.item.text
                return (
                  <div key={row.item.id} className="space-y-2 p-3.5" data-testid={`import-preview-${row.status}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={cn(
                          "inline-flex items-center rounded-md px-2 py-0.5 text-[11.5px] font-medium",
                          row.status === "new" && "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
                          row.status === "duplicate" && "bg-muted text-foreground/75",
                          row.status === "conflict" && "bg-danger-soft text-destructive",
                        )}
                      >
                        {row.status === "new"
                          ? "New"
                          : row.status === "duplicate"
                            ? "Duplicate"
                            : "Conflict"}
                      </span>

                      {row.status === "duplicate" && (
                        <div className="inline-flex items-center gap-1 text-[11.5px]">
                          {(
                            [
                              { id: "skip", label: "Skip" },
                              { id: "merge", label: "Merge count" },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => updateResolution(idx, opt.id)}
                              className={cn(
                                "h-6.5 cursor-pointer rounded-md border px-2 font-medium transition-colors",
                                row.resolution === opt.id
                                  ? "border-foreground bg-foreground text-background"
                                  : "border-border-strong/70 bg-card text-muted-foreground hover:text-foreground",
                              )}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      )}

                      {row.status === "conflict" && (
                        <div className="inline-flex items-center gap-1 text-[11.5px]">
                          {(
                            [
                              { id: "keep_existing", label: "Keep existing" },
                              { id: "replace", label: "Replace" },
                              { id: "skip", label: "Skip" },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => updateResolution(idx, opt.id)}
                              className={cn(
                                "h-6.5 cursor-pointer rounded-md border px-2 font-medium transition-colors",
                                row.resolution === opt.id
                                  ? "border-foreground bg-foreground text-background"
                                  : "border-border-strong/70 bg-card text-muted-foreground hover:text-foreground",
                              )}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {row.status === "conflict" ? (
                      <div className="grid gap-2 text-[12px] sm:grid-cols-2">
                        <div className="rounded-lg border border-border bg-card p-2.5">
                          <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                            Existing ({row.existingLabel})
                          </div>
                          <p className="mt-1 leading-relaxed text-foreground/85">{row.existingText}</p>
                        </div>
                        <div className="rounded-lg border border-destructive/30 bg-danger-soft/50 p-2.5">
                          <div className="text-[11px] font-semibold uppercase tracking-wide text-destructive">
                            Incoming
                          </div>
                          <p className="mt-1 leading-relaxed text-foreground/90">{incomingText}</p>
                        </div>
                      </div>
                    ) : (
                      <p className="text-[12.5px] leading-relaxed text-foreground/85">{incomingText}</p>
                    )}

                    {row.reason && <p className="text-[11.5px] text-muted-foreground">{row.reason}</p>}
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="h-8 cursor-pointer rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] font-medium text-foreground hover:bg-muted"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!preview || preview.length === 0}
            onClick={() => preview && onConfirm(preview)}
            className="h-8 cursor-pointer rounded-lg bg-primary px-3.5 text-[12.5px] font-semibold text-primary-foreground shadow-xs hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            Confirm import
          </button>
        </div>
      </div>
    </div>
  )
}

function CompactBrainDialog({
  brain,
  onClose,
  onApply,
}: {
  brain: AgentBrainConfig
  onClose: () => void
  onApply: (options: BrainCompactOptions) => void
}) {
  const plan = React.useMemo(() => computeBrainCompactPlan(brain), [brain])
  const [options, setOptions] = React.useState<BrainCompactOptions>({
    mergeDuplicates: plan.duplicateRemoveCount > 0,
    archiveStale: plan.staleRules.length > 0,
    flagContradictions: plan.contradictions.length > 0,
    reindex: true,
  })

  const nothingSelected =
    !options.mergeDuplicates && !options.archiveStale && !options.flagContradictions && !options.reindex

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="compact-brain-title"
      data-testid="compact-brain-dialog"
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/25 p-4 backdrop-blur-[1px]"
    >
      <div className="w-full max-w-lg rounded-xl border border-border-strong bg-card shadow-lg">
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-3.5">
          <div>
            <h2 id="compact-brain-title" className="text-[15px] font-semibold text-foreground">
              Compact brain · Dry-run preview
            </h2>
            <p className="mt-0.5 text-[12.5px] text-muted-foreground">
              Creates a reversible snapshot in Activity so you can undo anytime.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close compact preview"
            onClick={onClose}
            className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="divide-y divide-border/70 px-5 py-2">
          <label className="flex cursor-pointer items-start gap-3 py-3">
            <input
              type="checkbox"
              checked={options.mergeDuplicates}
              onChange={(e) => setOptions((prev) => ({ ...prev, mergeDuplicates: e.target.checked }))}
              className="mt-0.5 size-4 rounded border-border-strong accent-primary"
            />
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-medium text-foreground">
                Merge duplicates ({plan.duplicateRemoveCount} found)
              </div>
              <p className="mt-0.5 text-[12px] text-muted-foreground">
                Combines near-identical rules and preserves total reinforcement counts.
              </p>
            </div>
          </label>

          <label className="flex cursor-pointer items-start gap-3 py-3">
            <input
              type="checkbox"
              checked={options.archiveStale}
              onChange={(e) => setOptions((prev) => ({ ...prev, archiveStale: e.target.checked }))}
              className="mt-0.5 size-4 rounded border-border-strong accent-primary"
            />
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-medium text-foreground">
                Archive stale rules ({plan.staleRules.length} unused)
              </div>
              <p className="mt-0.5 text-[12px] text-muted-foreground">
                Removes rules with 0 hits. Pinned (Always apply) rules are strictly protected.
              </p>
            </div>
          </label>

          <label className="flex cursor-pointer items-start gap-3 py-3">
            <input
              type="checkbox"
              checked={options.flagContradictions}
              onChange={(e) => setOptions((prev) => ({ ...prev, flagContradictions: e.target.checked }))}
              className="mt-0.5 size-4 rounded border-border-strong accent-primary"
            />
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-medium text-foreground">
                Flag contradictions ({plan.contradictions.length} detected)
              </div>
              <p className="mt-0.5 text-[12px] text-muted-foreground">
                Records opposing directives in Activity for manual cleanup.
              </p>
            </div>
          </label>

          <label className="flex cursor-pointer items-start gap-3 py-3">
            <input
              type="checkbox"
              checked={options.reindex}
              onChange={(e) => setOptions((prev) => ({ ...prev, reindex: e.target.checked }))}
              className="mt-0.5 size-4 rounded border-border-strong accent-primary"
            />
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-medium text-foreground">Re-index knowledge</div>
              <p className="mt-0.5 text-[12px] text-muted-foreground">
                Refreshes the retrieval index across {brain.knowledge.length} attached files and memory rules.
              </p>
            </div>
          </label>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="h-8 cursor-pointer rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] font-medium text-foreground hover:bg-muted"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={nothingSelected}
            onClick={() => onApply(options)}
            className="h-8 cursor-pointer rounded-lg bg-primary px-3.5 text-[12.5px] font-semibold text-primary-foreground shadow-xs hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            Apply compact
          </button>
        </div>
      </div>
    </div>
  )
}

export function AgentBrainEditor({
  agent,
  brain,
  onChangeBrain,
  initialSubTab = "memory",
}: {
  agent: AgentStudioRecord
  brain: AgentBrainConfig
  onChangeBrain: (updater: (prev: AgentBrainConfig) => AgentBrainConfig) => void
  initialSubTab?: BrainSubTab
}) {
  const [subTab, setSubTab] = React.useState<BrainSubTab>(initialSubTab)
  const [newRuleText, setNewRuleText] = React.useState("")
  const [previewDoc, setPreviewDoc] = React.useState<AgentKnowledgeDoc | null>(null)
  const [importMode, setImportMode] = React.useState<"upload" | "link" | "rules" | null>(null)
  const [compactOpen, setCompactOpen] = React.useState(false)
  const [recallQuery, setRecallQuery] = React.useState("")
  const [ruleSearch, setRuleSearch] = React.useState("")
  const [ruleVisibility, setRuleVisibility] = React.useState<BrainVisibilityFilter>("all")
  const [ruleSort, setRuleSort] = React.useState<BrainRuleSortKey>("pinned")
  const [ruleLimit, setRuleLimit] = React.useState(BRAIN_RULES_PAGE_SIZE)
  const [fileSearch, setFileSearch] = React.useState("")
  const [activityLimit, setActivityLimit] = React.useState(BRAIN_ACTIVITY_PAGE_SIZE)

  const compactPlan = React.useMemo(() => computeBrainCompactPlan(brain), [brain])
  const recallHits = React.useMemo(() => runBrainRecall(brain, recallQuery), [brain, recallQuery])
  const filteredRules = React.useMemo(
    () =>
      filterAndSortMemoryRules(brain.learnedMemory, {
        query: ruleSearch,
        visibility: ruleVisibility,
        sortBy: ruleSort,
      }),
    [brain.learnedMemory, ruleSearch, ruleVisibility, ruleSort],
  )
  const visibleRules = React.useMemo(
    () => filteredRules.slice(0, ruleLimit),
    [filteredRules, ruleLimit],
  )
  const filteredFiles = React.useMemo(() => {
    const q = fileSearch.trim().toLowerCase()
    if (!q) return brain.knowledge
    return brain.knowledge.filter((doc) =>
      `${doc.title} ${doc.summary} ${doc.source ?? ""}`.toLowerCase().includes(q),
    )
  }, [brain.knowledge, fileSearch])
  const visibleActivity = React.useMemo(
    () => brain.learningLog.slice(0, activityLimit),
    [brain.learningLog, activityLimit],
  )
  const presets = RECALL_PRESETS[agent.templateKey]
  const fileBudgetPct = Math.min(100, Math.round((brain.knowledge.length / MAX_CONTEXT_FILES) * 100))

  const handleAddRule = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = newRuleText.trim()
    if (!trimmed) return
    const now = new Date().toISOString()
    const rule: AgentLearnedRule = {
      id: `rule-${Date.now()}`,
      rule: trimmed,
      source: "Manual entry",
      learnedAt: now,
      confidence: "high",
      pinned: false,
      enabled: true,
      origin: "manual",
      reinforcedCount: 1,
    }
    onChangeBrain((prev) => ({
      ...prev,
      learnedMemory: [rule, ...prev.learnedMemory],
      learningLog: [
        {
          id: `log-add-${Date.now()}`,
          action: "updated",
          summary: `Added manual memory rule: "${trimmed.slice(0, 72)}"`,
          at: now,
          actor: "Manual",
        },
        ...prev.learningLog,
      ],
    }))
    setNewRuleText("")
  }

  const handleApprovePending = (lesson: AgentPendingLesson) => {
    const now = new Date().toISOString()
    const rule: AgentLearnedRule = {
      id: `rule-approved-${lesson.id}`,
      rule: lesson.proposedRule,
      source: lesson.evidence,
      learnedAt: now,
      confidence: "high",
      pinned: false,
      enabled: true,
      origin: "approved",
      reinforcedCount: 1,
    }
    onChangeBrain((prev) => ({
      ...prev,
      pendingLessons: prev.pendingLessons.filter((p) => p.id !== lesson.id),
      learnedMemory: [rule, ...prev.learnedMemory],
      learningLog: [
        {
          id: `log-approve-${Date.now()}`,
          action: "approved",
          summary: `Approved proposed lesson: "${lesson.title}".`,
          at: now,
          actor: "Review",
        },
        ...prev.learningLog,
      ],
    }))
  }

  const handleDismissPending = (lesson: AgentPendingLesson) => {
    const now = new Date().toISOString()
    onChangeBrain((prev) => ({
      ...prev,
      pendingLessons: prev.pendingLessons.filter((p) => p.id !== lesson.id),
      learningLog: [
        {
          id: `log-dismiss-${Date.now()}`,
          action: "rejected",
          summary: `Dismissed proposed lesson: "${lesson.title}".`,
          at: now,
          actor: "Review",
        },
        ...prev.learningLog,
      ],
    }))
  }

  return (
    <div
      id="agent-panel-brain"
      role="tabpanel"
      aria-labelledby="agent-tab-brain"
      className="flex flex-1 flex-col lg:h-full lg:min-h-0 lg:overflow-hidden"
    >
      <ResizableSplitPane
        storageKey="agent-brain"
        defaultLeftPercent={67}
        minLeftPx={400}
        minRightPx={280}
        left={
          <div className="flex flex-col gap-5 pb-4">
        {brain.pendingLessons.length > 0 && (
          <section
            data-testid="brain-needs-review"
            className="rounded-xl border border-border-strong/80 bg-card shadow-xs"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border/80 px-5 py-3">
              <div className="flex items-center gap-2">
                <span className="size-1.5 rounded-full bg-amber-500" aria-hidden="true" />
                <h2 className="text-[13px] font-semibold text-foreground">
                  Needs review ({brain.pendingLessons.length})
                </h2>
              </div>
              <span className="text-[12px] text-muted-foreground">Proposed from recent runs</span>
            </div>
            <ul className="divide-y divide-border/70">
              {brain.pendingLessons.map((lesson) => (
                <li
                  key={lesson.id}
                  data-testid={`pending-lesson-${lesson.id}`}
                  className="flex flex-col gap-2.5 px-5 py-3.5 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-[13.5px] leading-relaxed text-foreground/90">{lesson.proposedRule}</p>
                    <p className="text-[12px] text-muted-foreground">{lesson.evidence}</p>
                    {lesson.conflictNote && (
                      <p className="inline-flex items-center gap-1.5 text-[12px] font-medium text-destructive">
                        <AlertTriangleIcon className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        <span>{lesson.conflictNote}</span>
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleApprovePending(lesson)}
                      className="inline-flex h-7.5 cursor-pointer items-center gap-1 rounded-lg border border-border-strong/80 bg-card px-2.5 text-[12px] font-medium text-foreground transition-colors hover:bg-muted"
                    >
                      <CheckIcon className="size-3.5 text-emerald-600" strokeWidth={1.75} aria-hidden="true" />
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDismissPending(lesson)}
                      className="inline-flex h-7.5 cursor-pointer items-center rounded-lg px-2.5 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      Dismiss
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="rounded-xl border border-border-strong/75 bg-card shadow-xs">
          {/* Sub-tab header */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5">
            <div role="tablist" aria-label="Brain sections" className="flex items-center gap-5 overflow-x-auto">
              {(
                [
                  { id: "memory", label: `Memory (${brain.learnedMemory.length})` },
                  { id: "files", label: `Files (${brain.knowledge.length})` },
                  { id: "activity", label: "Activity" },
                ] as const
              ).map((tab) => {
                const active = subTab === tab.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSubTab(tab.id)}
                    className={cn(
                      "relative cursor-pointer whitespace-nowrap px-0.5 py-3 text-[13px] font-medium transition-colors",
                      "outline-none focus:outline-none focus-visible:bg-muted/60 focus-visible:text-foreground",
                      "after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:rounded-full",
                      active
                        ? "text-foreground after:bg-primary"
                        : "text-muted-foreground hover:text-foreground after:bg-transparent",
                    )}
                  >
                    {tab.label}
                  </button>
                )
              })}
            </div>

            <div className="flex items-center gap-1.5 py-2">
              {subTab === "files" ? (
                <>
                  <button
                    type="button"
                    onClick={() => setImportMode("upload")}
                    className="inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-background/70 px-2.5 text-[12px] font-medium text-foreground transition-colors hover:bg-muted"
                  >
                    <UploadIcon className="size-3.5 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                    Upload
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportMode("link")}
                    className="inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-background/70 px-2.5 text-[12px] font-medium text-foreground transition-colors hover:bg-muted"
                  >
                    <Link2Icon className="size-3.5 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                    Link asset
                  </button>
                </>
              ) : subTab === "memory" ? (
                <button
                  type="button"
                  onClick={() => setImportMode("upload")}
                  className="inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-background/70 px-2.5 text-[12px] font-medium text-foreground transition-colors hover:bg-muted"
                >
                  <UploadIcon className="size-3.5 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                  Import rules
                </button>
              ) : null}
            </div>
          </div>

          {/* Memory sub-tab */}
          {subTab === "memory" && (
            <div data-testid="brain-subtab-memory">
              <form onSubmit={handleAddRule} className="flex items-center gap-2 border-b border-border/70 px-5 py-3">
                <input
                  type="text"
                  aria-label={`Add a rule for ${agent.name} to remember`}
                  value={newRuleText}
                  onChange={(e) => setNewRuleText(e.target.value)}
                  placeholder={`Add a rule for ${agent.name} to remember…`}
                  className="h-8.5 min-w-0 flex-1 rounded-lg border border-border-strong/80 bg-background/60 px-3 text-[13px] text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:bg-card focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!newRuleText.trim()}
                  className="inline-flex h-8.5 shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-foreground px-3 text-[12.5px] font-medium text-background transition-colors hover:bg-foreground/90 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <PlusIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Add
                </button>
              </form>

              {/* Search, Visibility Filter & Sort toolbar */}
              {brain.learnedMemory.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 border-b border-border/70 bg-muted/20 px-5 py-2.5">
                  <ListSearchInput
                    ariaLabel="Search memory rules"
                    testId="brain-rules-search"
                    value={ruleSearch}
                    onChange={(val) => {
                      setRuleSearch(val)
                      setRuleLimit(BRAIN_RULES_PAGE_SIZE)
                    }}
                    placeholder="Search rules…"
                    className="min-w-[160px] flex-1"
                  />
                  <ListSelect
                    ariaLabel="Filter rules by visibility"
                    testId="brain-rules-visibility-filter"
                    value={ruleVisibility}
                    onChange={(val) => {
                      setRuleVisibility(val as BrainVisibilityFilter)
                      setRuleLimit(BRAIN_RULES_PAGE_SIZE)
                    }}
                    options={BRAIN_VISIBILITY_OPTIONS}
                    className="w-36"
                  />
                  <ListSelect
                    ariaLabel="Sort memory rules"
                    testId="brain-rules-sort"
                    value={ruleSort}
                    onChange={(val) => {
                      setRuleSort(val as BrainRuleSortKey)
                      setRuleLimit(BRAIN_RULES_PAGE_SIZE)
                    }}
                    options={BRAIN_RULE_SORT_OPTIONS}
                    className="w-40"
                  />
                </div>
              )}

              {brain.learnedMemory.length === 0 ? (
                <p className="px-5 py-8 text-center text-[13px] text-muted-foreground">
                  No memory rules yet. Add one above so {agent.name} applies it consistently.
                </p>
              ) : filteredRules.length === 0 ? (
                <p className="px-5 py-8 text-center text-[13px] text-muted-foreground">
                  No memory rules match this filter.
                </p>
              ) : (
                <>
                  <ul className="divide-y divide-border/70">
                    {visibleRules.map((rule) => {
                    const enabled = rule.enabled ?? true
                    const pinned = Boolean(rule.pinned)
                    const hits = rule.reinforcedCount ?? 1
                    return (
                      <li
                        key={rule.id}
                        data-testid={`memory-rule-${rule.id}`}
                        className={cn(
                          "flex items-start justify-between gap-3 px-5 py-3.5 transition-opacity",
                          !enabled && "opacity-55",
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-[13.5px] leading-relaxed text-foreground/90">{rule.rule}</p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted-foreground">
                            <span>
                              <span className={cn(pinned && "font-medium text-foreground/85")}>
                                {pinned ? "Always apply" : "On relevant tasks"}
                              </span>
                              {" · "}
                              {originLabel(rule.origin)}
                              {" · "}
                              Used {hits}×
                            </span>
                            <VisibilitySelect
                              ariaLabel={`Visibility for rule ${rule.id}`}
                              visibility={rule.visibility}
                              channelTarget={rule.channelTarget}
                              onChange={(nextVis) =>
                                onChangeBrain((prev) => ({
                                  ...prev,
                                  learnedMemory: prev.learnedMemory.map((r) =>
                                    r.id === rule.id
                                      ? { ...r, visibility: nextVis.visibility, channelTarget: nextVis.channelTarget }
                                      : r,
                                  ),
                                }))
                              }
                            />
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            aria-label={pinned ? "Unpin rule" : "Pin rule as Always apply"}
                            aria-pressed={pinned}
                            title={pinned ? "Pinned (Always apply)" : "Pin as Always apply"}
                            onClick={() =>
                              onChangeBrain((prev) => ({
                                ...prev,
                                learnedMemory: prev.learnedMemory.map((r) =>
                                  r.id === rule.id ? { ...r, pinned: !pinned } : r,
                                ),
                              }))
                            }
                            className={cn(
                              "grid size-7 cursor-pointer place-items-center rounded-md border transition-colors",
                              pinned
                                ? "border-primary/40 bg-primary-soft text-primary"
                                : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground",
                            )}
                          >
                            <PinIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                          </button>

                          <button
                            type="button"
                            role="switch"
                            aria-checked={enabled}
                            aria-label={enabled ? "Disable memory rule" : "Enable memory rule"}
                            onClick={() =>
                              onChangeBrain((prev) => ({
                                ...prev,
                                learnedMemory: prev.learnedMemory.map((r) =>
                                  r.id === rule.id ? { ...r, enabled: !enabled } : r,
                                ),
                              }))
                            }
                            className={cn(
                              "relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors",
                              enabled
                                ? "border-foreground bg-foreground"
                                : "border-border-strong bg-muted",
                            )}
                          >
                            <span
                              className={cn(
                                "block size-3.5 rounded-full bg-card transition-transform",
                                enabled ? "translate-x-4" : "translate-x-0.5",
                              )}
                            />
                          </button>

                          <button
                            type="button"
                            aria-label="Remove memory rule"
                            onClick={() =>
                              onChangeBrain((prev) => ({
                                ...prev,
                                learnedMemory: prev.learnedMemory.filter((r) => r.id !== rule.id),
                              }))
                            }
                            className="grid size-7 cursor-pointer place-items-center rounded-md text-muted-foreground transition-colors hover:bg-danger-soft hover:text-destructive"
                          >
                            <Trash2Icon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    )
                  })}
                  </ul>
                  <ListPaginationBar
                    total={filteredRules.length}
                    shown={visibleRules.length}
                    pageSize={BRAIN_RULES_PAGE_SIZE}
                    itemLabel="rules"
                    testId="brain-rules-pagination"
                    onLoadMore={() => setRuleLimit((n) => n + BRAIN_RULES_PAGE_SIZE)}
                  />
                </>
              )}
            </div>
          )}

          {/* Files sub-tab */}
          {subTab === "files" && (
            <div data-testid="brain-subtab-files">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-3">
                <div className="flex items-center gap-3">
                  <span className="text-[12px] text-muted-foreground">
                    {brain.knowledge.length} {brain.knowledge.length === 1 ? "file" : "files"} attached
                  </span>
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-foreground/75 transition-all"
                        style={{ width: `${fileBudgetPct}%` }}
                      />
                    </div>
                    <span className="text-[11.5px] tabular-nums text-muted-foreground">{fileBudgetPct}%</span>
                  </div>
                </div>
                {brain.knowledge.length > 0 && (
                  <ListSearchInput
                    ariaLabel="Search brain files"
                    testId="brain-files-search"
                    value={fileSearch}
                    onChange={setFileSearch}
                    placeholder="Search files…"
                    className="w-full sm:w-52"
                  />
                )}
              </div>

              {brain.knowledge.length === 0 ? (
                <p className="px-5 py-8 text-center text-[13px] text-muted-foreground">
                  No reference files attached yet. Upload notes or link an existing Company Asset.
                </p>
              ) : filteredFiles.length === 0 ? (
                <p className="px-5 py-8 text-center text-[13px] text-muted-foreground">
                  No reference files match &ldquo;{fileSearch}&rdquo;.
                </p>
              ) : (
                <ul className="divide-y divide-border/70">
                  {filteredFiles.map((doc) => (
                    <li key={doc.id} className="flex items-start justify-between gap-3 px-5 py-3.5">
                      <div className="flex min-w-0 items-start gap-3">
                        <FileTextIcon
                          className="mt-0.5 size-4 shrink-0 text-foreground/65"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2">
                            <span className="text-[13px] font-medium text-foreground">{doc.title}</span>
                            <span className="text-[12px] text-muted-foreground">
                              {knowledgeKindLabel(doc.kind)}
                              {doc.source ? ` · ${doc.source}` : ""}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[12.5px] leading-relaxed text-foreground/80">{doc.summary}</p>
                          <div className="mt-1.5">
                            <VisibilitySelect
                              ariaLabel={`Visibility for file ${doc.title}`}
                              visibility={doc.visibility}
                              channelTarget={doc.channelTarget}
                              onChange={(nextVis) =>
                                onChangeBrain((prev) => ({
                                  ...prev,
                                  knowledge: prev.knowledge.map((k) =>
                                    k.id === doc.id
                                      ? { ...k, visibility: nextVis.visibility, channelTarget: nextVis.channelTarget }
                                      : k,
                                  ),
                                }))
                              }
                            />
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewDoc(doc)}
                          className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border-strong/75 bg-background/70 px-2 text-[12px] font-medium text-foreground hover:bg-muted"
                        >
                          <EyeIcon className="size-3.5 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                          View
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${doc.title}`}
                          onClick={() =>
                            onChangeBrain((prev) => ({
                              ...prev,
                              knowledge: prev.knowledge.filter((k) => k.id !== doc.id),
                            }))
                          }
                          className="grid size-7 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-danger-soft hover:text-destructive"
                        >
                          <Trash2Icon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Activity sub-tab */}
          {subTab === "activity" && (
            <div data-testid="brain-subtab-activity">
              {brain.learningLog.length === 0 ? (
                <p className="px-5 py-8 text-center text-[13px] text-muted-foreground">
                  No Brain activity logged yet.
                </p>
              ) : (
                <>
                  <ul className="divide-y divide-border/70">
                    {visibleActivity.map((entry) => {
                      const canUndo = Boolean(entry.snapshot || entry.undoRuleId)
                      return (
                        <li
                          key={entry.id}
                          className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-[12.5px]"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium text-foreground/80">
                                {logActionLabel(entry.action)}
                              </span>
                              <span className="text-foreground/90">{entry.summary}</span>
                            </div>
                            <p className="mt-1 text-[11.5px] text-muted-foreground">
                              {entry.actor} · {formatShortDate(entry.at)}
                            </p>
                          </div>

                          {canUndo && (
                            <button
                              type="button"
                              onClick={() => onChangeBrain((prev) => undoBrainLogEntry(prev, entry.id))}
                              className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-border-strong/75 bg-card px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
                            >
                              <RotateCcwIcon className="size-3 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                              {entry.snapshot ? "Restore snapshot" : "Undo"}
                            </button>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                  <ListPaginationBar
                    total={brain.learningLog.length}
                    shown={visibleActivity.length}
                    pageSize={BRAIN_ACTIVITY_PAGE_SIZE}
                    itemLabel="events"
                    testId="brain-activity-pagination"
                    onLoadMore={() => setActivityLimit((n) => n + BRAIN_ACTIVITY_PAGE_SIZE)}
                  />
                </>
              )}
            </div>
          )}
        </section>
      </div>
        }
        right={
          <aside className="flex flex-col gap-4 pb-4">
        {/* Behavior */}
        <section className="rounded-xl border border-border-strong/75 bg-card p-4 shadow-xs space-y-4">
          <h2 className="text-[13px] font-semibold text-foreground">Behavior</h2>

          <div className="space-y-1.5">
            <span className="block text-[12px] font-medium text-muted-foreground">Learning mode</span>
            <div
              role="radiogroup"
              aria-label="Learning mode"
              className="grid grid-cols-2 gap-1 rounded-lg border border-border-strong/70 bg-muted/40 p-0.5"
            >
              {(
                [
                  { id: "daily_digest", label: "Daily digest" },
                  { id: "paused", label: "Paused" },
                ] as const
              ).map((opt) => {
                const active = brain.learningMode === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onChangeBrain((prev) => ({ ...prev, learningMode: opt.id }))}
                    className={cn(
                      "h-7 cursor-pointer rounded-md text-[12px] font-medium transition-colors",
                      "outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/35",
                      active ? "bg-card text-foreground shadow-2xs" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
            <p className="text-[11.5px] leading-relaxed text-muted-foreground">
              {brain.learningMode === "paused"
                ? "Learning is paused. No new candidate lessons will be queued during runs."
                : "Daily learning digest: flags candidate lessons during runs and notifies you daily to approve or dismiss. Nothing is saved to Brain without your approval."}
            </p>
          </div>

          <div className="flex items-start justify-between gap-3 border-t border-border/70 pt-3.5">
            <div className="min-w-0">
              <div className="text-[12.5px] font-medium text-foreground">Company Brain</div>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
                Read shared Brand Kit, product facts, and policies.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-label="Company Brain access"
              aria-checked={brain.useCompanyBrain}
              onClick={() =>
                onChangeBrain((prev) => ({ ...prev, useCompanyBrain: !prev.useCompanyBrain }))
              }
              className={cn(
                "relative mt-0.5 inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors",
                brain.useCompanyBrain
                  ? "border-foreground bg-foreground"
                  : "border-border-strong bg-muted",
              )}
            >
              <span
                className={cn(
                  "block size-3.5 rounded-full bg-card transition-transform",
                  brain.useCompanyBrain ? "translate-x-4" : "translate-x-0.5",
                )}
              />
            </button>
          </div>

          <p className="border-t border-border/70 pt-3 text-[11.5px] leading-relaxed text-muted-foreground">
            Project data stays isolated per run and is never copied into Agent Brain.
          </p>
        </section>

        {/* Maintenance */}
        <section className="rounded-xl border border-border-strong/75 bg-card p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[13px] font-semibold text-foreground">Maintenance</h2>
            <SlidersHorizontalIcon className="size-3.5 text-foreground/60" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <p className="text-[12px] leading-relaxed text-muted-foreground" data-testid="brain-health-summary">
            {compactPlan.duplicateRemoveCount} {compactPlan.duplicateRemoveCount === 1 ? "duplicate" : "duplicates"} ·{" "}
            {compactPlan.staleRules.length} stale · Last indexed {formatShortDate(brain.lastIndexedAt)}
          </p>
          <button
            type="button"
            onClick={() => setCompactOpen(true)}
            className="inline-flex h-8 w-full cursor-pointer items-center justify-center rounded-lg border border-border-strong/80 bg-background/70 px-3 text-[12.5px] font-medium text-foreground transition-colors hover:bg-muted"
          >
            Compact brain
          </button>
        </section>

        {/* Test Recall */}
        <section
          data-testid="brain-test-recall"
          className="rounded-xl border border-border-strong/75 bg-card p-4 shadow-xs space-y-3"
        >
          <h2 className="text-[13px] font-semibold text-foreground">Test recall</h2>
          <div className="relative">
            <SearchIcon
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-foreground/60"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Test recall prompt"
              value={recallQuery}
              onChange={(e) => setRecallQuery(e.target.value)}
              placeholder="Try a sample prompt…"
              className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/60 pr-2.5 pl-8 text-[12.5px] text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:bg-card focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {presets.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => setRecallQuery(sample)}
                className="max-w-full cursor-pointer truncate rounded-md border border-border bg-muted/40 px-2 py-1 text-left text-[11.5px] text-foreground/80 transition-colors hover:bg-muted hover:text-foreground"
              >
                {sample}
              </button>
            ))}
          </div>

          <div className="space-y-2 pt-1">
            {recallHits.length === 0 ? (
              <p className="text-[12px] text-muted-foreground">No matching Brain context for this prompt.</p>
            ) : (
              recallHits.map((hit) => (
                <div
                  key={hit.id}
                  data-testid="recall-hit"
                  className={cn(
                    "border-l-2 py-0.5 pl-2.5 text-[12px]",
                    hit.pinned ? "border-primary" : "border-border-strong",
                  )}
                >
                  <div className="text-[11px] font-semibold text-muted-foreground">{hit.sourceLabel}</div>
                  <p className="mt-0.5 leading-relaxed text-foreground/85">{hit.excerpt}</p>
                </div>
              ))
            )}
          </div>
        </section>
      </aside>
        }
      />

      {previewDoc && <FilePreviewModal doc={previewDoc} onClose={() => setPreviewDoc(null)} />}

      {importMode && (
        <BrainImportModal
          mode={importMode}
          brain={brain}
          onClose={() => setImportMode(null)}
          onConfirm={(resolved) => {
            onChangeBrain((prev) => applyBrainImport(prev, resolved))
            setImportMode(null)
          }}
        />
      )}

      {compactOpen && (
        <CompactBrainDialog
          brain={brain}
          onClose={() => setCompactOpen(false)}
          onApply={(opts) => {
            onChangeBrain((prev) => applyBrainCompact(prev, opts))
            setCompactOpen(false)
            setSubTab("activity")
          }}
        />
      )}
    </div>
  )
}
