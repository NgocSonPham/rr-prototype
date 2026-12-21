"use client"

import * as React from "react"
import {
  ArrowUpRightIcon,
  CheckCircle2Icon,
  LockIcon,
  PinIcon,
  RotateCcwIcon,
  SearchIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  SparklesIcon,
  XIcon,
} from "lucide-react"
import {
  estimateBrainTokenBudget,
  formatTokenCount,
  type AnalyzedBrainFile,
  type BrainChannelTarget,
  type BrainVisibility,
  type CompanyBrainCategory,
  type CompanyBrainImportResolutionEntry,
  type CompanyBrainState,
  type IncomingBrainItem,
} from "../../lib/company-brain"
import {
  BrainCompactBudgetCard,
  BrainCompactPreviewComparison,
} from "../company-brain/brain-capacity-gauge"
import { BrainFileDropzone } from "../company-brain/brain-file-dropzone"

type ImportResolutionChoice = CompanyBrainImportResolutionEntry["resolution"]
import {
  applyProjectBrainCompact,
  applyProjectBrainImport,
  applyPromoteToCompany,
  previewProjectBrainCompact,
  previewProjectBrainImport,
  previewPromoteToCompany,
  recallProjectAndCompanyBrain,
  undoProjectBrainCompact,
  type ProjectBrainImportPreview,
  type ProjectBrainItem,
  type ProjectBrainState,
  type PromoteToCompanyResolution,
} from "../../lib/project-os"
import { cn } from "../../lib/utils"

const CATEGORIES: ReadonlyArray<{ value: CompanyBrainCategory; label: string }> = [
  { value: "fact", label: "Fact" },
  { value: "product", label: "Product" },
  { value: "brand", label: "Brand" },
  { value: "policy", label: "Policy" },
  { value: "faq", label: "FAQ" },
]

const VISIBILITIES: ReadonlyArray<{ value: BrainVisibility; label: string }> = [
  { value: "internal", label: "Internal (Team & agents only)" },
  { value: "public", label: "Public (Safe for Coco & visitors)" },
  { value: "channel", label: "Channel-scoped (Website / Email / Telegram)" },
]

const CHANNELS: ReadonlyArray<{ value: BrainChannelTarget; label: string }> = [
  { value: "website", label: "Website" },
  { value: "email", label: "Email" },
  { value: "telegram", label: "Telegram" },
]

function classificationBadge(c: "new" | "duplicate" | "conflict"): { label: string; cls: string } {
  if (c === "new") return { label: "New", cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" }
  if (c === "duplicate") return { label: "Duplicate", cls: "bg-amber-500/10 text-amber-700 dark:text-amber-400" }
  return { label: "Conflict", cls: "bg-danger-soft text-destructive" }
}

function ModalShell({
  testId,
  title,
  subtitle,
  onClose,
  children,
  footer,
  panelClassName,
}: {
  testId: string
  title: string
  subtitle?: string
  onClose: () => void
  children: React.ReactNode
  footer?: React.ReactNode
  panelClassName?: string
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid={testId}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className={cn(
          "flex max-h-[88vh] w-full max-w-[640px] flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl",
          panelClassName,
        )}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border/80 px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-foreground">{title}</h2>
            {subtitle && <p className="mt-0.5 text-[12.5px] text-muted-foreground">{subtitle}</p>}
          </div>
          <button
            type="button"
            aria-label={`Close ${title}`}
            onClick={onClose}
            className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border/80 bg-muted/30 px-5 py-3.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* 1. Mandatory 2-Step Analyze & Conflict Preview Import Modal                */
/* -------------------------------------------------------------------------- */

export function ProjectBrainImportModal({
  orgSlug,
  projectId,
  projectName,
  projectState,
  onClose,
  onImported,
  initialDraft,
  initialStep = "draft",
}: {
  orgSlug: string
  projectId: string
  projectName: string
  projectState: ProjectBrainState
  onClose: () => void
  onImported: (summary: string) => void
  initialDraft?: Partial<IncomingBrainItem>
  initialStep?: "draft" | "preview"
}) {
  const [inputMode, setInputMode] = React.useState<"upload" | "manual">(
    initialDraft?.title || initialDraft?.content ? "manual" : "upload",
  )
  const [uploadedFiles, setUploadedFiles] = React.useState<AnalyzedBrainFile[]>([])
  const [title, setTitle] = React.useState(initialDraft?.title ?? "")
  const [content, setContent] = React.useState(initialDraft?.content ?? "")
  const [category, setCategory] = React.useState<CompanyBrainCategory>(initialDraft?.category ?? "fact")
  const [visibility, setVisibility] = React.useState<BrainVisibility>(initialDraft?.visibility ?? "internal")
  const [channelTarget, setChannelTarget] = React.useState<BrainChannelTarget>(
    initialDraft?.channelTarget ?? "website",
  )
  const [source, setSource] = React.useState(initialDraft?.source ?? "Project note")
  const [pinned, setPinned] = React.useState(Boolean(initialDraft?.pinned))
  const [error, setError] = React.useState<string | null>(null)
  const [itemOverrides, setItemOverrides] = React.useState<
    Record<number, { category?: CompanyBrainCategory; visibility?: BrainVisibility }>
  >({})

  const buildIncoming = React.useCallback((): IncomingBrainItem => {
    return {
      title: title.trim(),
      content: content.trim(),
      category,
      visibility,
      ...(visibility === "channel" ? { channelTarget } : {}),
      source: source.trim() || "Project note",
      pinned,
      enabled: true,
    }
  }, [title, content, category, visibility, channelTarget, source, pinned])

  const initialPreview = React.useMemo<ProjectBrainImportPreview | null>(() => {
    if (initialStep !== "preview" || !initialDraft?.title || !initialDraft?.content) return null
    return previewProjectBrainImport(projectState, [
      {
        title: initialDraft.title,
        content: initialDraft.content,
        category: initialDraft.category ?? "fact",
        visibility: initialDraft.visibility ?? "internal",
        ...(initialDraft.visibility === "channel" && initialDraft.channelTarget
          ? { channelTarget: initialDraft.channelTarget }
          : {}),
        source: initialDraft.source ?? "Project note",
        pinned: Boolean(initialDraft.pinned),
        enabled: true,
      },
    ])
  }, [initialDraft, initialStep, projectState])

  const [step, setStep] = React.useState<"draft" | "preview">(initialPreview ? "preview" : "draft")
  const [preview, setPreview] = React.useState<ProjectBrainImportPreview | null>(initialPreview)
  const [resolutions, setResolutions] = React.useState<Record<number, ImportResolutionChoice>>(() => {
    if (!initialPreview) return {}
    const map: Record<number, ImportResolutionChoice> = {}
    initialPreview.items.forEach((entry, idx) => {
      map[idx] = entry.classification === "duplicate" ? "skip" : entry.classification === "conflict" ? "replace" : "import"
    })
    return map
  })

  const runPreviewForItems = React.useCallback(
    (items: IncomingBrainItem[]) => {
      if (items.length === 0) {
        setError("Upload at least one file or enter knowledge content before analyzing.")
        return
      }
      setError(null)
      const nextPreview = previewProjectBrainImport(projectState, items)
      const defaults: Record<number, ImportResolutionChoice> = {}
      nextPreview.items.forEach((entry, idx) => {
        defaults[idx] =
          entry.classification === "duplicate"
            ? "skip"
            : entry.classification === "conflict"
              ? "replace"
              : "import"
      })
      setPreview(nextPreview)
      setResolutions(defaults)
      setItemOverrides({})
      setStep("preview")
    },
    [projectState],
  )

  const handleAnalyze = () => {
    if (inputMode === "upload") {
      const extracted = uploadedFiles.flatMap((file) => file.items)
      if (extracted.length === 0) {
        setError("Drop or select at least one file to analyze.")
        return
      }
      runPreviewForItems(extracted)
      return
    }
    const incoming = buildIncoming()
    if (!incoming.title || !incoming.content) {
      setError("Enter both a title and knowledge content before running conflict analysis.")
      return
    }
    runPreviewForItems([incoming])
  }

  const handleApply = () => {
    if (!preview) return
    const result = applyProjectBrainImport(
      orgSlug,
      projectId,
      preview.items.map((entry, idx) => {
        const override = itemOverrides[idx]
        const nextVis = override?.visibility ?? entry.incoming.visibility
        return {
          incoming: {
            ...entry.incoming,
            category: override?.category ?? entry.incoming.category,
            visibility: nextVis,
            ...(nextVis === "channel"
              ? { channelTarget: entry.incoming.channelTarget ?? "website" }
              : { channelTarget: undefined }),
          },
          resolution: resolutions[idx] ?? "import",
          ...(entry.matchedItemId ? { targetItemId: entry.matchedItemId } : {}),
        }
      }),
    )
    onImported(
      `Imported ${result.addedCount} new, replaced ${result.replacedCount}, skipped ${result.skippedCount} in ${projectName}.`,
    )
    onClose()
  }

  return (
    <ModalShell
      testId="project-brain-import-modal"
      title={step === "draft" ? "Import Files to Project Brain" : "Analysis & Conflict Preview"}
      subtitle={`Isolated to ${projectName}. Auto-analyzes uploaded files and checks conflicts before saving.`}
      onClose={onClose}
      footer={
        step === "draft" ? (
          <>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-border-strong bg-background px-3.5 text-[13px] font-medium text-foreground hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              data-testid="project-brain-analyze-btn"
              onClick={handleAnalyze}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-4 text-[13px] font-medium text-primary-foreground hover:bg-primary/90"
            >
              <SparklesIcon className="size-3.5" aria-hidden="true" />
              Analyze &amp; Preview Conflicts
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setStep("draft")}
              className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-border-strong bg-background px-3.5 text-[13px] font-medium text-foreground hover:bg-muted"
            >
              Back to edit
            </button>
            <button
              type="button"
              data-testid="project-brain-confirm-import-btn"
              onClick={handleApply}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-4 text-[13px] font-medium text-primary-foreground hover:bg-primary/90"
            >
              <CheckCircle2Icon className="size-3.5" aria-hidden="true" />
              Confirm &amp; Save to Project Brain
            </button>
          </>
        )
      }
    >
      {/* 2-step indicator */}
      <div className="mb-4 flex items-center gap-2 text-[12px]">
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-medium",
            step === "draft" ? "bg-foreground text-background" : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
          )}
        >
          1. Upload &amp; Analyze
        </span>
        <span className="text-muted-foreground">/</span>
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-medium",
            step === "preview" ? "bg-foreground text-background" : "bg-muted text-muted-foreground",
          )}
        >
          2. Preview &amp; Save
        </span>
      </div>

      {step === "draft" ? (
        <div className="space-y-3.5">
          <div role="tablist" aria-label="Import source" className="flex items-center gap-4 border-b border-border/80">
            {(
              [
                { id: "upload", label: "Upload Files" },
                { id: "manual", label: "Manual Note" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                data-testid={`project-brain-import-tab-${t.id}`}
                aria-selected={inputMode === t.id}
                onClick={() => {
                  setInputMode(t.id)
                  setError(null)
                }}
                className={cn(
                  "cursor-pointer border-b-2 pb-2 text-[12.5px] font-semibold transition-colors outline-none",
                  inputMode === t.id
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {t.label}
              </button>
            ))}
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-destructive/30 bg-danger-soft/60 px-3 py-2 text-[12.5px] text-destructive">
              {error}
            </div>
          )}

          {inputMode === "upload" ? (
            <BrainFileDropzone
              files={uploadedFiles}
              onChange={setUploadedFiles}
              defaultVisibility="internal"
              onFilesAnalyzed={(_added, all) => {
                const extracted = all.flatMap((file) => file.items)
                if (extracted.length > 0) runPreviewForItems(extracted)
              }}
            />
          ) : (
            <>

          <div>
            <label htmlFor="pb-import-title" className="block text-[12px] font-medium text-foreground">
              Title
            </label>
            <input
              id="pb-import-title"
              data-testid="project-brain-import-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Launch week press kit embargo rules"
              className="mt-1 h-9 w-full rounded-lg border border-border-strong bg-background px-3 text-[13px] text-foreground placeholder:text-muted-foreground focus:border-foreground/50 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="pb-import-category" className="block text-[12px] font-medium text-foreground">
                Category
              </label>
              <select
                id="pb-import-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as CompanyBrainCategory)}
                className="mt-1 h-9 w-full rounded-lg border border-border-strong bg-background px-2.5 text-[13px] text-foreground focus:border-foreground/50 focus:outline-none"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="pb-import-visibility" className="block text-[12px] font-medium text-foreground">
                Visibility scope
              </label>
              <select
                id="pb-import-visibility"
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as BrainVisibility)}
                className="mt-1 h-9 w-full rounded-lg border border-border-strong bg-background px-2.5 text-[13px] text-foreground focus:border-foreground/50 focus:outline-none"
              >
                {VISIBILITIES.map((v) => (
                  <option key={v.value} value={v.value}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {visibility === "channel" && (
            <div>
              <label htmlFor="pb-import-channel" className="block text-[12px] font-medium text-foreground">
                Channel target
              </label>
              <select
                id="pb-import-channel"
                value={channelTarget}
                onChange={(e) => setChannelTarget(e.target.value as BrainChannelTarget)}
                className="mt-1 h-9 w-full rounded-lg border border-border-strong bg-background px-2.5 text-[13px] text-foreground focus:border-foreground/50 focus:outline-none"
              >
                {CHANNELS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="pb-import-content" className="block text-[12px] font-medium text-foreground">
              Knowledge content
            </label>
            <textarea
              id="pb-import-content"
              data-testid="project-brain-import-content"
              rows={4}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write verified facts, checklists, or channel-safe answers scoped only to this project."
              className="mt-1 w-full rounded-lg border border-border-strong bg-background px-3 py-2 text-[13px] text-foreground placeholder:text-muted-foreground focus:border-foreground/50 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <label htmlFor="pb-import-source" className="block text-[12px] font-medium text-foreground">
                Source label
              </label>
              <input
                id="pb-import-source"
                type="text"
                value={source}
                onChange={(e) => setSource(e.target.value)}
                className="mt-1 h-8 w-full rounded-lg border border-border-strong bg-background px-2.5 text-[12.5px] text-foreground focus:border-foreground/50 focus:outline-none"
              />
            </div>
            <label className="mt-4 inline-flex cursor-pointer items-center gap-2 text-[12.5px] text-foreground">
              <input
                type="checkbox"
                checked={pinned}
                onChange={(e) => setPinned(e.target.checked)}
                className="size-4 rounded border-border-strong accent-primary"
              />
              Pin item (protected from Compact)
            </label>
          </div>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-3" data-testid="project-brain-import-preview">
          {preview && (
            <>
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border/80 bg-muted/40 px-3.5 py-2.5 text-[12px]">
                <span className="font-medium text-foreground">
                  Analysis summary ({preview.items.length}{" "}
                  {preview.items.length === 1 ? "item" : "items"}):
                </span>
                <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-700 dark:text-emerald-400">
                  {preview.summary.newCount} new
                </span>
                <span className="rounded-full bg-amber-500/10 px-2 py-0.5 font-medium text-amber-700 dark:text-amber-400">
                  {preview.summary.duplicateCount} duplicate
                </span>
                <span className="rounded-full bg-danger-soft px-2 py-0.5 font-medium text-destructive">
                  {preview.summary.conflictCount} conflict
                </span>
              </div>

              {preview.items.map((entry, idx) => {
                const badge = classificationBadge(entry.classification)
                const choice = resolutions[idx] ?? "import"
                const effectiveCategory = itemOverrides[idx]?.category ?? entry.incoming.category
                const effectiveVisibility =
                  itemOverrides[idx]?.visibility ?? entry.incoming.visibility
                return (
                  <div
                    key={`${entry.incoming.title}-${idx}`}
                    data-testid={`project-brain-preview-item-${idx}`}
                    className="rounded-xl border border-border bg-background p-3.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", badge.cls)}>
                            {badge.label}
                          </span>
                          {entry.incoming.source ? (
                            <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground">
                              {entry.incoming.source}
                            </span>
                          ) : null}
                          <span className="text-[13.5px] font-semibold text-foreground">
                            {entry.incoming.title}
                          </span>
                        </div>
                        <p className="mt-1 text-[12px] text-muted-foreground">{entry.reason}</p>
                        {entry.matchedTitle && (
                          <p className="mt-1 text-[12px] text-foreground/80">
                            Matched existing: <span className="font-medium">{entry.matchedTitle}</span>
                          </p>
                        )}
                      </div>

                      <select
                        aria-label={`Resolution for ${entry.incoming.title}`}
                        value={choice}
                        onChange={(e) =>
                          setResolutions((prev) => ({
                            ...prev,
                            [idx]: e.target.value as ImportResolutionChoice,
                          }))
                        }
                        className="h-8 rounded-lg border border-border-strong bg-card px-2.5 text-[12px] font-medium text-foreground"
                      >
                        <option value="import">Import as new</option>
                        {entry.matchedItemId && <option value="replace">Replace existing</option>}
                        <option value="skip">Skip</option>
                      </select>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <select
                        aria-label={`Category for ${entry.incoming.title}`}
                        value={effectiveCategory}
                        onChange={(e) =>
                          setItemOverrides((prev) => ({
                            ...prev,
                            [idx]: {
                              ...prev[idx],
                              category: e.target.value as CompanyBrainCategory,
                            },
                          }))
                        }
                        className="h-7 rounded-md border border-border-strong/75 bg-card px-2 text-[11.5px] font-medium text-foreground"
                      >
                        {CATEGORIES.map((c) => (
                          <option key={c.value} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label={`Visibility for ${entry.incoming.title}`}
                        value={effectiveVisibility}
                        onChange={(e) =>
                          setItemOverrides((prev) => ({
                            ...prev,
                            [idx]: {
                              ...prev[idx],
                              visibility: e.target.value as BrainVisibility,
                            },
                          }))
                        }
                        className="h-7 rounded-md border border-border-strong/75 bg-card px-2 text-[11.5px] font-medium text-foreground"
                      >
                        <option value="internal">Internal only</option>
                        <option value="public">Public</option>
                        <option value="channel">Channel · website</option>
                      </select>
                    </div>
                    <p className="mt-2 rounded-lg bg-muted/45 px-3 py-2 text-[12.5px] leading-relaxed text-foreground/85">
                      {entry.incoming.content}
                    </p>
                  </div>
                )
              })}
            </>
          )}
        </div>
      )}
    </ModalShell>
  )
}

/* -------------------------------------------------------------------------- */
/* 2. Mandatory Promote to Company Brain Conflict Preview Modal               */
/* -------------------------------------------------------------------------- */

export function ProjectBrainPromoteModal({
  orgSlug,
  projectId,
  projectName,
  item,
  companyState,
  onClose,
  onPromoted,
}: {
  orgSlug: string
  projectId: string
  projectName: string
  item: ProjectBrainItem
  companyState: CompanyBrainState
  onClose: () => void
  onPromoted: (summary: string) => void
}) {
  const preview = React.useMemo(
    () => previewPromoteToCompany(item, companyState),
    [item, companyState],
  )
  const [resolution, setResolution] = React.useState<PromoteToCompanyResolution>(() =>
    preview.classification === "conflict"
      ? "replace"
      : preview.classification === "duplicate"
        ? "skip"
        : "import",
  )

  const badge = classificationBadge(preview.classification)

  const handleConfirm = () => {
    const result = applyPromoteToCompany(
      orgSlug,
      projectId,
      item.id,
      resolution,
      preview.matchedCompanyItemId,
    )
    if (!result) return
    if (resolution === "skip") {
      onPromoted(`Skipped promoting "${item.title}" to Company Brain.`)
    } else if (result.ok) {
      onPromoted(`Promoted "${item.title}" from ${projectName} into shared Company Brain.`)
    }
    onClose()
  }

  return (
    <ModalShell
      testId="project-brain-promote-modal"
      title="Promote to Company Brain"
      subtitle={`Conflict preview before copying from ${projectName} into shared Company Brain.`}
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-border-strong bg-background px-3.5 text-[13px] font-medium text-foreground hover:bg-muted"
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid="project-brain-confirm-promote-btn"
            onClick={handleConfirm}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-4 text-[13px] font-medium text-primary-foreground hover:bg-primary/90"
          >
            <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
            Confirm Promote
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Explicit privacy warning */}
        <div
          role="alert"
          data-testid="promote-privacy-warning"
          className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-3 text-[12.5px] text-amber-900 dark:text-amber-200"
        >
          <ShieldAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>
            Promoting copies this item into shared Company Brain accessible across authorized projects.
          </p>
        </div>

        {/* Classification & matched Company Brain item */}
        <div className="rounded-xl border border-border bg-background p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                data-testid="promote-classification-badge"
                className={cn("rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold", badge.cls)}
              >
                {badge.label}
              </span>
              <span className="text-[14px] font-semibold text-foreground">{item.title}</span>
            </div>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              {item.visibility}
            </span>
          </div>

          <p className="mt-2 text-[12.5px] text-muted-foreground">{preview.reason}</p>
          <p className="mt-1 text-[12px] text-foreground/80">{preview.warningNote}</p>

          {preview.matchedCompanyTitle && (
            <div className="mt-3 rounded-lg border border-border/80 bg-muted/40 px-3 py-2 text-[12px]">
              <span className="font-medium text-foreground">Matched Company Brain item: </span>
              <span className="text-foreground/85">{preview.matchedCompanyTitle}</span>
            </div>
          )}

          <p className="mt-3 rounded-lg bg-muted/45 px-3 py-2.5 text-[12.5px] leading-relaxed text-foreground/90">
            {item.content}
          </p>
        </div>

        {/* Resolution picker */}
        <div>
          <label htmlFor="promote-resolution-select" className="block text-[12.5px] font-medium text-foreground">
            Resolution action
          </label>
          <select
            id="promote-resolution-select"
            data-testid="promote-resolution-select"
            value={resolution}
            onChange={(e) => setResolution(e.target.value as PromoteToCompanyResolution)}
            className="mt-1.5 h-9 w-full rounded-lg border border-border-strong bg-background px-3 text-[13px] text-foreground"
          >
            <option value="import">Import as new Company Brain item</option>
            {preview.matchedCompanyItemId && (
              <option value="replace">Replace matched Company Brain item</option>
            )}
            <option value="skip">Skip (do not copy to Company Brain)</option>
          </select>
        </div>
      </div>
    </ModalShell>
  )
}

/* -------------------------------------------------------------------------- */
/* 3. Combined Scoped Recall Test Modal (Project + Inherited Company)         */
/* -------------------------------------------------------------------------- */

export function ProjectBrainRecallModal({
  projectName,
  projectState,
  companyState,
  onClose,
  initialQuery = "Feb 23 2027 speaking giveaway",
  initialAudience = "internal",
}: {
  projectName: string
  projectState: ProjectBrainState
  companyState: CompanyBrainState
  onClose: () => void
  initialQuery?: string
  initialAudience?: "internal" | "public"
}) {
  const [query, setQuery] = React.useState(initialQuery)
  const [audience, setAudience] = React.useState<"internal" | "public">(initialAudience)
  const [channel, setChannel] = React.useState<BrainChannelTarget>("website")

  const result = React.useMemo(
    () =>
      recallProjectAndCompanyBrain(projectState, companyState, query, {
        audience,
        ...(audience === "public" ? { channel } : {}),
        limit: 12,
      }),
    [projectState, companyState, query, audience, channel],
  )

  return (
    <ModalShell
      testId="project-brain-recall-modal"
      title="Test Scoped Recall"
      subtitle={`Simulates live recall across ${projectName} (Project-only) and inherited Company Brain.`}
      panelClassName="h-[min(620px,84vh)]"
      onClose={onClose}
      footer={
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-border-strong bg-background px-4 text-[13px] font-medium text-foreground hover:bg-muted"
        >
          Done
        </button>
      }
    >
      <div className="space-y-4">
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            data-testid="project-recall-query"
            aria-label="Test recall query"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ask a question or enter keywords to test recall…"
            className="h-10 w-full rounded-lg border border-border-strong bg-background pr-3 pl-9 text-[13px] text-foreground placeholder:text-muted-foreground focus:border-foreground/50 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-border bg-muted/50 p-0.5">
            <button
              type="button"
              data-testid="project-recall-audience-internal"
              onClick={() => setAudience("internal")}
              className={cn(
                "cursor-pointer rounded-md px-3 py-1.5 text-[12px] font-medium transition-colors",
                audience === "internal"
                  ? "bg-card text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Internal (Team &amp; agents)
            </button>
            <button
              type="button"
              data-testid="project-recall-audience-public"
              onClick={() => setAudience("public")}
              className={cn(
                "cursor-pointer rounded-md px-3 py-1.5 text-[12px] font-medium transition-colors",
                audience === "public"
                  ? "bg-card text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Public (Coco)
            </button>
          </div>

          {audience === "public" && (
            <select
              aria-label="Public channel"
              value={channel}
              onChange={(e) => setChannel(e.target.value as BrainChannelTarget)}
              className="h-8 rounded-lg border border-border-strong bg-background px-2.5 text-[12px] font-medium text-foreground"
            >
              {CHANNELS.map((c) => (
                <option key={c.value} value={c.value}>
                  Channel: {c.label}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Separate Project vs Company counts */}
        <div
          data-testid="project-recall-summary"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-muted/40 px-3.5 py-2.5 text-[12.5px]"
        >
          <span className="font-medium text-foreground">
            {result.projectHitCount} project · {result.inheritedCompanyHitCount} company inherited
          </span>
          <span className="text-[12px] text-muted-foreground">
            Project-only matches receive priority boost
          </span>
        </div>

        {/* Public security banner */}
        {audience === "public" && result.blockedInternalCount > 0 && (
          <div
            role="status"
            data-testid="project-recall-blocked-banner"
            className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-[12.5px] font-medium text-emerald-800 dark:text-emerald-300"
          >
            <ShieldCheckIcon className="size-4 shrink-0" aria-hidden="true" />
            <span>
              Blocked {result.blockedInternalCount} internal{" "}
              {result.blockedInternalCount === 1 ? "item" : "items"} from Public (Coco) recall.
            </span>
          </div>
        )}

        {/* Hits list */}
        <div className="space-y-2.5">
          {result.hits.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-6 text-center text-[13px] text-muted-foreground">
              No matching knowledge items for this query and audience scope.
            </div>
          ) : (
            result.hits.map((hit) => (
              <div
                key={`${hit.originScope}-${hit.sourceId}`}
                className="rounded-xl border border-border/80 bg-background p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                        hit.originScope === "project_only"
                          ? "bg-primary/10 text-primary"
                          : "bg-muted text-foreground/80",
                      )}
                    >
                      {hit.originScope === "project_only" ? "Project-only" : "Company inherited"}
                    </span>
                    <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">
                      {hit.visibility}
                    </span>
                    {hit.pinned && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-foreground/80">
                        <PinIcon className="size-3" aria-hidden="true" />
                        Pinned
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] tabular-nums text-muted-foreground">
                    Score {hit.score}
                  </span>
                </div>
                <p className="mt-1.5 text-[13.5px] font-semibold text-foreground">{hit.title}</p>
                <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
                  {hit.snippet}
                </p>
              </div>
            ))
          )}
        </div>
      </div>
    </ModalShell>
  )
}

/* -------------------------------------------------------------------------- */
/* 4. Safe Reversible Compact Dry-Run Modal                                   */
/* -------------------------------------------------------------------------- */

export function ProjectBrainCompactModal({
  orgSlug,
  projectId,
  projectName,
  projectState,
  onClose,
  onCompacted,
}: {
  orgSlug: string
  projectId: string
  projectName: string
  projectState: ProjectBrainState
  onClose: () => void
  onCompacted: (snapshotId: string, summary: string) => void
}) {
  const preview = React.useMemo(() => previewProjectBrainCompact(projectState), [projectState])
  const budget = React.useMemo(
    () =>
      estimateBrainTokenBudget({
        items: projectState.items,
        docs: projectState.docs,
        snapshots: projectState.snapshots,
        activity: projectState.activity,
        duplicateCount: preview.duplicateGroups.length,
        staleCount: preview.staleItems.length,
      }),
    [preview.duplicateGroups.length, preview.staleItems.length, projectState],
  )
  const [phase, setPhase] = React.useState<"review" | "preview" | "applied">("review")
  const [appliedSnapshotId, setAppliedSnapshotId] = React.useState<string | null>(null)
  const [appliedReduction, setAppliedReduction] = React.useState<{
    reductionPercent: number
    savedTokens: number
  } | null>(null)

  const handleApply = () => {
    const res = applyProjectBrainCompact(orgSlug, projectId)
    setAppliedSnapshotId(res.snapshotId)
    setAppliedReduction({
      reductionPercent: budget.reductionPercent,
      savedTokens: budget.savedTokens,
    })
    setPhase("applied")
    onCompacted(
      res.snapshotId,
      `Compacted ${projectName}: -${budget.reductionPercent}% (${formatTokenCount(budget.savedTokens)} tokens saved), merged ${res.mergedItemIds.length} duplicates and archived ${res.archivedItemIds.length} stale items.`,
    )
  }

  const handleUndo = () => {
    if (!appliedSnapshotId) return
    undoProjectBrainCompact(orgSlug, projectId, appliedSnapshotId)
    setAppliedSnapshotId(null)
    setPhase("review")
    onClose()
  }

  return (
    <ModalShell
      testId="project-brain-compact-modal"
      title={
        phase === "preview"
          ? "Compacted Brain Preview"
          : phase === "applied"
            ? "Compact Applied"
            : "Compact Project Brain"
      }
      subtitle={`Token budget & safe compaction for ${projectName}. Pinned items are always protected and a rollback snapshot is saved on apply.`}
      onClose={onClose}
      footer={
        phase === "applied" && appliedSnapshotId ? (
          <>
            <button
              type="button"
              data-testid="project-brain-compact-undo-btn"
              onClick={handleUndo}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-background px-3.5 text-[13px] font-medium text-foreground hover:bg-muted"
            >
              <RotateCcwIcon className="size-3.5" aria-hidden="true" />
              Undo Compact
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 cursor-pointer items-center rounded-lg bg-foreground px-4 text-[13px] font-medium text-background hover:bg-foreground/90"
            >
              Done
            </button>
          </>
        ) : phase === "preview" ? (
          <>
            <button
              type="button"
              onClick={() => setPhase("review")}
              className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-border-strong bg-background px-3.5 text-[13px] font-medium text-foreground hover:bg-muted"
            >
              Back
            </button>
            <button
              type="button"
              data-testid="project-brain-apply-compact-btn"
              onClick={handleApply}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-4 text-[13px] font-semibold text-primary-foreground hover:bg-primary/90"
            >
              <CheckCircle2Icon className="size-3.5" aria-hidden="true" />
              Apply Compacted Brain
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-border-strong bg-background px-3.5 text-[13px] font-medium text-foreground hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              data-testid="project-brain-run-compact-preview-btn"
              onClick={() => setPhase("preview")}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-4 text-[13px] font-semibold text-primary-foreground hover:bg-primary/90"
            >
              <SparklesIcon className="size-3.5" aria-hidden="true" />
              Compact &amp; Preview Reduction
            </button>
          </>
        )
      }
    >
      <div className="space-y-4">
        <BrainCompactBudgetCard budget={budget} />

        {phase === "preview" && (
          <BrainCompactPreviewComparison
            budget={budget}
            mergeableCount={preview.duplicateGroups.length}
            staleCount={preview.staleItems.length}
            protectedPinnedCount={preview.protectedPinnedItems.length}
          />
        )}

        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-border bg-background p-3">
            <div className="text-[11.5px] text-muted-foreground">Duplicate groups</div>
            <div className="mt-1 text-[20px] font-semibold tabular-nums text-foreground">
              {preview.duplicateGroups.length}
            </div>
          </div>
          <div className="rounded-xl border border-border bg-background p-3">
            <div className="text-[11.5px] text-muted-foreground">Stale items</div>
            <div className="mt-1 text-[20px] font-semibold tabular-nums text-foreground">
              {preview.staleItems.length}
            </div>
          </div>
          <div className="rounded-xl border border-border bg-background p-3">
            <div className="text-[11.5px] text-muted-foreground">Pinned protected</div>
            <div className="mt-1 text-[20px] font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
              {preview.protectedPinnedItems.length}
            </div>
          </div>
        </div>

        {phase === "review" && (
          <div className="flex items-start gap-2.5 rounded-xl border border-border/80 bg-muted/40 px-3.5 py-3 text-[12.5px] text-foreground/85">
            <LockIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div>
              <p className="font-medium text-foreground">Reversible snapshot protection</p>
              <p className="mt-0.5 text-muted-foreground">
                Pinned project items are never archived. Preview the compacted size first — Brain is only replaced when you click Apply.
              </p>
            </div>
          </div>
        )}

        {preview.protectedPinnedItems.length > 0 && phase !== "applied" && (
          <div>
            <div className="mb-1.5 text-[12px] font-medium text-foreground">Protected pinned items</div>
            <ul className="space-y-1.5">
              {preview.protectedPinnedItems.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-background px-3 py-2 text-[12.5px]"
                >
                  <span className="truncate font-medium text-foreground">{item.title}</span>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    <PinIcon className="size-3" aria-hidden="true" />
                    Protected
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {phase === "applied" && appliedSnapshotId && (
          <div
            role="status"
            data-testid="project-brain-compact-applied-banner"
            className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-[12.5px] text-emerald-800 dark:text-emerald-300"
          >
            <CheckCircle2Icon className="size-4 shrink-0" aria-hidden="true" />
            <span>
              Compact applied
              {appliedReduction
                ? ` (-${appliedReduction.reductionPercent}%, ${formatTokenCount(appliedReduction.savedTokens)} tokens saved)`
                : ""}
              . Rollback snapshot {appliedSnapshotId} saved.
            </span>
          </div>
        )}
      </div>
    </ModalShell>
  )
}
