"use client"

import * as React from "react"
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  CheckCircle2Icon,
  FileTextIcon,
  PinIcon,
  RefreshCwIcon,
  SearchIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  SparklesIcon,
  XIcon,
} from "lucide-react"
import {
  applyCompanyBrainCompact,
  applyCompanyBrainImport,
  COMPANY_BRAIN_CATEGORIES,
  estimateBrainTokenBudget,
  formatTokenCount,
  previewCompanyBrainCompact,
  previewCompanyBrainImport,
  recallCompanyBrain,
  syncExternalSource,
  type AnalyzedBrainFile,
  type BrainChannelTarget,
  type BrainImportResolution,
  type BrainVisibility,
  type CompanyBrainCategory,
  type CompanyBrainDoc,
  type CompanyBrainImportPreview,
  type CompanyBrainItem,
  type CompanyBrainState,
  type IncomingBrainItem,
  type RecallAudience,
} from "../../lib/company-brain"
import { cn } from "../../lib/utils"
import { ListSelect } from "../shell/list-controls"
import {
  BrainCompactBudgetCard,
  BrainCompactPreviewComparison,
} from "./brain-capacity-gauge"
import { BrainFileDropzone } from "./brain-file-dropzone"

const CATEGORY_OPTIONS = COMPANY_BRAIN_CATEGORIES.map((c) => ({
  value: c,
  label: c.charAt(0).toUpperCase() + c.slice(1),
}))

const VISIBILITY_OPTIONS = [
  { value: "internal", label: "Internal only" },
  { value: "public", label: "Public (All channels)" },
  { value: "channel", label: "Channel specific" },
] as const

const CHANNEL_TARGET_OPTIONS = [
  { value: "website", label: "Website" },
  { value: "email", label: "Email" },
  { value: "telegram", label: "Telegram" },
] as const

const RESOLUTION_OPTIONS = [
  { value: "import", label: "Import as new" },
  { value: "replace", label: "Replace existing" },
  { value: "skip", label: "Skip" },
] as const

/* -------------------------------------------------------------------------- */
/* Mandatory Analyze & Preview Modal (Add / Paste / Edit / Re-sync)           */
/* -------------------------------------------------------------------------- */

export type ImportModalInitial =
  | { mode: "add" }
  | { mode: "edit_item"; item: CompanyBrainItem }
  | { mode: "resync_doc"; doc: CompanyBrainDoc }

export function CompanyBrainImportModal({
  orgSlug,
  state,
  initial,
  onClose,
  onApplied,
}: {
  orgSlug: string
  state: CompanyBrainState
  initial: ImportModalInitial
  onClose: () => void
  onApplied: (message: string) => void
}) {
  const [sourceTab, setSourceTab] = React.useState<"upload" | "add" | "resync">(
    initial.mode === "resync_doc"
      ? "resync"
      : initial.mode === "edit_item"
        ? "add"
        : "upload",
  )
  const [step, setStep] = React.useState<"input" | "preview">("input")
  const [uploadedFiles, setUploadedFiles] = React.useState<AnalyzedBrainFile[]>([])
  const [itemOverrides, setItemOverrides] = React.useState<
    Record<number, { category?: CompanyBrainCategory; visibility?: BrainVisibility }>
  >({})

  // Add / Edit item fields
  const [title, setTitle] = React.useState(
    initial.mode === "edit_item" ? initial.item.title : "",
  )
  const [category, setCategory] = React.useState<CompanyBrainCategory>(
    initial.mode === "edit_item" ? initial.item.category : "product",
  )
  const [visibility, setVisibility] = React.useState<BrainVisibility>(
    initial.mode === "edit_item" ? initial.item.visibility : "internal",
  )
  const [channelTarget, setChannelTarget] = React.useState<BrainChannelTarget>(
    initial.mode === "edit_item" && initial.item.channelTarget ? initial.item.channelTarget : "website",
  )
  const [pinned, setPinned] = React.useState(
    initial.mode === "edit_item" ? initial.item.pinned : false,
  )
  const [content, setContent] = React.useState(
    initial.mode === "edit_item" ? initial.item.content : "",
  )

  // Re-sync doc fields
  const [selectedDocId, setSelectedDocId] = React.useState<string>(
    initial.mode === "resync_doc" ? initial.doc.id : state.docs[0]?.id ?? "",
  )
  const selectedDoc = state.docs.find((d) => d.id === selectedDocId) ?? state.docs[0] ?? null
  const [resyncContent, setResyncContent] = React.useState<string>(
    initial.mode === "resync_doc"
      ? `${initial.doc.content ?? initial.doc.summary}\n\nUpdated revision: pre-order store buttons open February 2027.`
      : selectedDoc
        ? `${selectedDoc.content ?? selectedDoc.summary}\n\nUpdated revision notes.`
        : "",
  )

  const [preview, setPreview] = React.useState<CompanyBrainImportPreview | null>(null)
  const [resolutions, setResolutions] = React.useState<Record<number, BrainImportResolution>>({})
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [onClose])

  const loadBook2Sample = () => {
    setTitle("Book 2: The Ten Commandments for the AI Age")
    setCategory("product")
    setVisibility("public")
    setPinned(true)
    setContent(
      "The Ten Commandments for the AI Age — Ten Myths to Drop, Ten Rules to Keep by San Eng, Dr. Felix Arndt, and Alvin Foo. Ebook pre-order launches February 23, 2027 on KDP and Draft2Digital. Educational content only, never individual investment advice.",
    )
    setError(null)
  }

  const runPreviewForIncoming = React.useCallback(
    (incomingItems: IncomingBrainItem[]) => {
      const result = previewCompanyBrainImport(state, incomingItems)
      const initialRes: Record<number, BrainImportResolution> = {}
      for (const item of result.items) {
        if (initial.mode === "edit_item") {
          initialRes[item.index] = "replace"
        } else if (item.classification === "duplicate") {
          initialRes[item.index] = "skip"
        } else if (item.classification === "conflict") {
          initialRes[item.index] = "replace"
        } else {
          initialRes[item.index] = "import"
        }
      }
      setPreview(result)
      setResolutions(initialRes)
      setItemOverrides({})
      setStep("preview")
    },
    [initial.mode, state],
  )

  const handleAnalyze = (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    let incomingItems: IncomingBrainItem[] = []
    if (sourceTab === "upload") {
      incomingItems = uploadedFiles.flatMap((file) => file.items)
      if (incomingItems.length === 0) {
        setError("Drop or select at least one file to analyze.")
        return
      }
    } else if (sourceTab === "resync") {
      if (!selectedDoc) {
        setError("Select a knowledge source to re-sync.")
        return
      }
      if (selectedDoc.connectorRevoked) {
        setError("Cannot re-sync while this connector is revoked. Reconnect it first.")
        return
      }
      if (!resyncContent.trim()) {
        setError("Provide updated source content to analyze.")
        return
      }
      incomingItems = [
        {
          title: selectedDoc.title,
          content: resyncContent.trim(),
          category: selectedDoc.kind === "faq_sheet" ? "faq" : selectedDoc.kind === "brand_guide" ? "brand" : "product",
          visibility: selectedDoc.visibility,
          channelTarget: selectedDoc.channelTarget,
          source: `Re-sync (${selectedDoc.sourceKind})`,
        },
      ]
    } else {
      if (!title.trim() || !content.trim()) {
        setError("Title and content are required before analysis.")
        return
      }
      incomingItems = [
        {
          title: title.trim(),
          content: content.trim(),
          category,
          visibility,
          ...(visibility === "channel" ? { channelTarget } : {}),
          pinned,
          source: initial.mode === "edit_item" ? initial.item.source : "Admin import",
        },
      ]
    }

    runPreviewForIncoming(incomingItems)
  }

  const handleConfirmApply = () => {
    if (!preview) return
    if (sourceTab === "resync" && selectedDoc) {
      const updated = syncExternalSource(orgSlug, selectedDoc.id, resyncContent.trim())
      if (!updated) {
        setError("Re-sync failed because the connector is revoked or content is empty.")
        return
      }
      onApplied(`Synced "${updated.title}" to revision v${updated.revision} (In review until approved live).`)
      onClose()
      return
    }

    const entries = preview.items.map((item) => {
      const override = itemOverrides[item.index]
      const nextVis = override?.visibility ?? item.incoming.visibility
      return {
        incoming: {
          ...item.incoming,
          category: override?.category ?? item.incoming.category,
          visibility: nextVis,
          ...(nextVis === "channel"
            ? { channelTarget: item.incoming.channelTarget ?? "website" }
            : { channelTarget: undefined }),
        },
        resolution: resolutions[item.index] ?? "import",
        targetItemId:
          initial.mode === "edit_item"
            ? initial.item.id
            : item.matchedItemId,
      }
    })
    const res = applyCompanyBrainImport(orgSlug, entries)
    onApplied(
      `Applied Company Brain update: ${res.addedCount} added, ${res.replacedCount} replaced, ${res.skippedCount} skipped.`,
    )
    onClose()
  }

  const hasPublicIncoming =
    preview?.items.some((i) => i.incoming.visibility === "public" || i.incoming.visibility === "channel") ?? false

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="brain-import-modal-title"
      data-testid="company-brain-import-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4 backdrop-blur-[1px]"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-border-strong bg-card shadow-xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-border px-5 py-3.5">
          <div>
            <h2 id="brain-import-modal-title" className="text-[15px] font-semibold text-foreground">
              {step === "input"
                ? initial.mode === "edit_item"
                  ? "Edit Rule via Analyze & Preview"
                  : "Add or Re-sync Company Brain"
                : "Analyze & Conflict Preview"}
            </h2>
            <p className="mt-0.5 text-[12px] text-muted-foreground">
              Every Company Brain write runs duplicate and policy conflict checks before saving.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close import modal"
            onClick={onClose}
            className="grid size-7.5 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {error && (
            <p role="alert" className="mb-4 rounded-lg border border-destructive/30 bg-danger-soft/60 px-3 py-2 text-[12.5px] text-destructive">
              {error}
            </p>
          )}

          {step === "input" ? (
            <form id="brain-import-form" onSubmit={handleAnalyze} className="space-y-4">
              {initial.mode === "add" && (
                <div className="flex items-center justify-between gap-2 border-b border-border/80 pb-2.5">
                  <div role="tablist" className="flex items-center gap-4">
                    {(
                      [
                        { id: "upload", label: "Upload Files" },
                        { id: "add", label: "Manual Note" },
                        { id: "resync", label: "Re-sync Source" },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        role="tab"
                        data-testid={`company-brain-import-tab-${t.id}`}
                        aria-selected={sourceTab === t.id}
                        onClick={() => {
                          setSourceTab(t.id)
                          setError(null)
                        }}
                        className={cn(
                          "cursor-pointer border-b-2 pb-1.5 text-[12.5px] font-medium outline-none",
                          sourceTab === t.id
                            ? "border-primary text-foreground"
                            : "border-transparent text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  {sourceTab === "add" && (
                    <button
                      type="button"
                      data-testid="load-book2-sample-btn"
                      onClick={loadBook2Sample}
                      className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border-strong/80 bg-muted/40 px-2.5 text-[11.5px] font-medium text-foreground hover:bg-muted"
                    >
                      <SparklesIcon className="size-3 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                      Load Book 2 sample
                    </button>
                  )}
                </div>
              )}

              {sourceTab === "upload" ? (
                <BrainFileDropzone
                  files={uploadedFiles}
                  onChange={setUploadedFiles}
                  defaultVisibility="internal"
                  onFilesAnalyzed={(_added, all) => {
                    const extracted = all.flatMap((file) => file.items)
                    if (extracted.length > 0) runPreviewForIncoming(extracted)
                  }}
                />
              ) : sourceTab === "add" ? (
                <>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="brain-import-title" className="text-[12.5px] font-semibold text-foreground">
                      Title
                    </label>
                    <input
                      id="brain-import-title"
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. Refund policy or Book 2 pre-order facts"
                      className="h-9 w-full rounded-lg border border-border-strong/80 bg-background/60 px-3 text-[13px] text-foreground outline-none focus:border-primary/60"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="flex flex-col gap-1.5">
                      <span className="text-[12.5px] font-semibold text-foreground">Category</span>
                      <ListSelect
                        ariaLabel="Knowledge category"
                        value={category}
                        onChange={(v) => setCategory(v as CompanyBrainCategory)}
                        options={CATEGORY_OPTIONS}
                        className="w-full"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <span className="text-[12.5px] font-semibold text-foreground">Visibility</span>
                      <ListSelect
                        ariaLabel="Knowledge visibility"
                        value={visibility}
                        onChange={(v) => setVisibility(v as BrainVisibility)}
                        options={VISIBILITY_OPTIONS}
                        className="w-full"
                      />
                    </div>
                    {visibility === "channel" ? (
                      <div className="flex flex-col gap-1.5">
                        <span className="text-[12.5px] font-semibold text-foreground">Channel</span>
                        <ListSelect
                          ariaLabel="Channel target"
                          value={channelTarget}
                          onChange={(v) => setChannelTarget(v as BrainChannelTarget)}
                          options={CHANNEL_TARGET_OPTIONS}
                          className="w-full"
                        />
                      </div>
                    ) : (
                      <div className="flex items-end pb-1">
                        <label className="inline-flex cursor-pointer items-center gap-2 text-[12.5px] font-medium text-foreground">
                          <input
                            type="checkbox"
                            checked={pinned}
                            onChange={(e) => setPinned(e.target.checked)}
                            className="size-4 rounded border-border-strong accent-foreground"
                          />
                          Pin (protected from Compact)
                        </label>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="brain-import-content" className="text-[12.5px] font-semibold text-foreground">
                      Knowledge content
                    </label>
                    <textarea
                      id="brain-import-content"
                      rows={5}
                      value={content}
                      onChange={(e) => setContent(e.target.value)}
                      placeholder="Paste verified company facts, product details, FAQs, or policies…"
                      className="w-full rounded-lg border border-border-strong/80 bg-background/60 p-3 text-[13px] leading-relaxed text-foreground outline-none focus:border-primary/60"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[12.5px] font-semibold text-foreground">External source document</span>
                    <ListSelect
                      ariaLabel="Select source document to re-sync"
                      value={selectedDoc?.id ?? ""}
                      onChange={(id) => {
                        setSelectedDocId(id)
                        const doc = state.docs.find((d) => d.id === id)
                        if (doc) setResyncContent(`${doc.content ?? doc.summary}\n\nUpdated revision notes.`)
                      }}
                      options={state.docs.map((d) => ({
                        value: d.id,
                        label: `${d.title} (v${d.revision} · ${d.sourceKind})`,
                      }))}
                      className="w-full"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="brain-resync-content" className="text-[12.5px] font-semibold text-foreground">
                      Updated source content
                    </label>
                    <textarea
                      id="brain-resync-content"
                      rows={5}
                      value={resyncContent}
                      onChange={(e) => setResyncContent(e.target.value)}
                      className="w-full rounded-lg border border-border-strong/80 bg-background/60 p-3 text-[13px] leading-relaxed text-foreground outline-none focus:border-primary/60"
                    />
                  </div>
                </>
              )}
            </form>
          ) : (
            preview && (
              <div data-testid="brain-import-preview-step" className="space-y-4">
                {/* Summary Pills */}
                <div className="flex flex-wrap items-center gap-2 text-[12px]">
                  <span className="rounded-md bg-emerald-500/10 px-2.5 py-1 font-medium text-emerald-700 dark:text-emerald-400">
                    {preview.summary.newCount} New
                  </span>
                  <span className="rounded-md bg-muted px-2.5 py-1 font-medium text-foreground/85">
                    {preview.summary.duplicateCount} Duplicate
                  </span>
                  <span
                    className={cn(
                      "rounded-md px-2.5 py-1 font-medium",
                      preview.summary.conflictCount > 0
                        ? "bg-danger-soft text-destructive"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {preview.summary.conflictCount} Conflict
                  </span>
                </div>

                {hasPublicIncoming && (
                  <div
                    role="alert"
                    data-testid="public-visibility-warning"
                    className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-[12.5px] text-amber-800 dark:text-amber-300"
                  >
                    <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span>Public items can be recalled by Coco on Website/Email/Telegram.</span>
                  </div>
                )}

                <ul className="space-y-3">
                  {preview.items.map((entry) => (
                    <li
                      key={entry.index}
                      data-testid={`import-preview-item-${entry.index}`}
                      className="space-y-2.5 rounded-lg border border-border-strong/75 bg-muted/20 p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={cn(
                                "rounded px-1.5 py-0.5 text-[11px] font-semibold uppercase",
                                entry.classification === "conflict"
                                  ? "bg-danger-soft text-destructive"
                                  : entry.classification === "duplicate"
                                    ? "bg-amber-500/10 text-amber-700 dark:text-amber-400"
                                    : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
                              )}
                            >
                              {entry.classification}
                            </span>
                            {entry.incoming.source ? (
                              <span className="rounded bg-muted px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground">
                                {entry.incoming.source}
                              </span>
                            ) : null}
                            <span className="text-[13.5px] font-semibold text-foreground">
                              {entry.incoming.title}
                            </span>
                          </div>
                          <p className="mt-1 text-[12px] text-muted-foreground">{entry.reason}</p>
                        </div>

                        {sourceTab !== "resync" && (
                          <ListSelect
                            ariaLabel={`Resolution for ${entry.incoming.title}`}
                            value={resolutions[entry.index] ?? "import"}
                            onChange={(val) =>
                              setResolutions((prev) => ({
                                ...prev,
                                [entry.index]: val as BrainImportResolution,
                              }))
                            }
                            options={RESOLUTION_OPTIONS}
                            className="w-40"
                          />
                        )}
                      </div>

                      {sourceTab !== "resync" && (
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label={`Category for ${entry.incoming.title}`}
                            value={itemOverrides[entry.index]?.category ?? entry.incoming.category}
                            onChange={(e) =>
                              setItemOverrides((prev) => ({
                                ...prev,
                                [entry.index]: {
                                  ...prev[entry.index],
                                  category: e.target.value as CompanyBrainCategory,
                                },
                              }))
                            }
                            className="h-7 rounded-md border border-border-strong/75 bg-card px-2 text-[11.5px] font-medium text-foreground"
                          >
                            {CATEGORY_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                          <select
                            aria-label={`Visibility for ${entry.incoming.title}`}
                            value={itemOverrides[entry.index]?.visibility ?? entry.incoming.visibility}
                            onChange={(e) =>
                              setItemOverrides((prev) => ({
                                ...prev,
                                [entry.index]: {
                                  ...prev[entry.index],
                                  visibility: e.target.value as BrainVisibility,
                                },
                              }))
                            }
                            className="h-7 rounded-md border border-border-strong/75 bg-card px-2 text-[11.5px] font-medium text-foreground"
                          >
                            {VISIBILITY_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <p className="rounded-md border border-border bg-card px-3 py-2 text-[12.5px] leading-relaxed text-foreground/85">
                        {entry.incoming.content}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border bg-card px-5 py-3.5">
          {step === "preview" ? (
            <>
              <button
                type="button"
                onClick={() => setStep("input")}
                className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] font-medium text-foreground hover:bg-muted"
              >
                <ArrowLeftIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                Back
              </button>
              <button
                type="button"
                data-testid="confirm-apply-import-btn"
                onClick={handleConfirmApply}
                className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-4 text-[12.5px] font-semibold text-primary-foreground hover:bg-primary-hover"
              >
                <CheckCircle2Icon className="size-3.5" strokeWidth={2} aria-hidden="true" />
                Confirm &amp; Apply
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-8.5 cursor-pointer items-center rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] font-medium text-foreground hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="brain-import-form"
                data-testid="analyze-before-saving-btn"
                className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-4 text-[12.5px] font-semibold text-primary-foreground hover:bg-primary-hover"
              >
                Analyze before saving
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Compact Company Brain Modal (Dry-run + Pinned Protection + Snapshot)       */
/* -------------------------------------------------------------------------- */

export function CompanyBrainCompactModal({
  orgSlug,
  state,
  onClose,
  onApplied,
}: {
  orgSlug: string
  state: CompanyBrainState
  onClose: () => void
  onApplied: (message: string) => void
}) {
  const plan = React.useMemo(() => previewCompanyBrainCompact(state), [state])
  const budget = React.useMemo(
    () =>
      estimateBrainTokenBudget({
        items: state.items,
        docs: state.docs,
        snapshots: state.snapshots,
        activity: state.activity,
        duplicateCount: plan.mergeableCount,
        staleCount: plan.staleCount,
      }),
    [plan.mergeableCount, plan.staleCount, state],
  )
  const [step, setStep] = React.useState<"review" | "preview">("review")

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [onClose])

  const handleApply = () => {
    const res = applyCompanyBrainCompact(orgSlug)
    onApplied(
      `Compacted Company Brain (-${budget.reductionPercent}%, ${formatTokenCount(budget.savedTokens)} tokens saved · ${res.mergedItemIds.length} merged, ${res.archivedItemIds.length} stale archived). Snapshot ${res.snapshotId} saved for 1-click Undo.`,
    )
    onClose()
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="brain-compact-title"
      data-testid="company-brain-compact-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4 backdrop-blur-[1px]"
    >
      <div className="w-full max-w-xl overflow-hidden rounded-xl border border-border-strong bg-card shadow-xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div>
            <h2 id="brain-compact-title" className="text-[15px] font-semibold text-foreground">
              {step === "preview" ? "Compacted Company Brain Preview" : "Compact Company Brain"}
            </h2>
            <p className="mt-0.5 text-[12px] text-muted-foreground">
              Preview token savings before applying. A reversible snapshot is saved automatically on apply.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close compact modal"
            onClick={onClose}
            className="grid size-7.5 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-3.5 p-5 text-[13px]">
          <BrainCompactBudgetCard budget={budget} />

          {step === "preview" && (
            <BrainCompactPreviewComparison
              budget={budget}
              mergeableCount={plan.mergeableCount}
              staleCount={plan.staleCount}
              protectedPinnedCount={plan.protectedPinnedCount}
            />
          )}

          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-lg border border-border bg-muted/25 p-3">
              <div className="text-[11px] font-semibold text-muted-foreground uppercase">Duplicates</div>
              <div className="mt-1 text-[18px] font-semibold tabular-nums text-foreground">
                {plan.mergeableCount}
              </div>
            </div>
            <div className="rounded-lg border border-border bg-muted/25 p-3">
              <div className="text-[11px] font-semibold text-muted-foreground uppercase">Stale (0 hits)</div>
              <div className="mt-1 text-[18px] font-semibold tabular-nums text-foreground">
                {plan.staleCount}
              </div>
            </div>
            <div className="rounded-lg border border-border bg-emerald-500/10 p-3">
              <div className="text-[11px] font-semibold text-emerald-700 uppercase dark:text-emerald-400">
                Pinned Safe
              </div>
              <div className="mt-1 text-[18px] font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                {plan.protectedPinnedCount}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/20 px-3.5 py-2.5 text-[12px] text-foreground/85">
            <PinIcon className="mt-0.5 size-3.5 shrink-0 text-primary" strokeWidth={1.75} aria-hidden="true" />
            <span>
              {plan.protectedPinnedCount} pinned rules are strictly protected and will never be merged or archived.
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-border pt-3.5">
            {step === "preview" ? (
              <>
                <button
                  type="button"
                  onClick={() => setStep("review")}
                  className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] font-medium text-foreground hover:bg-muted"
                >
                  <ArrowLeftIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Back
                </button>
                <button
                  type="button"
                  data-testid="apply-compact-brain-btn"
                  onClick={handleApply}
                  className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-4 text-[12.5px] font-semibold text-primary-foreground hover:bg-primary-hover"
                >
                  <RefreshCwIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
                  Apply Compacted Brain
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex h-8.5 cursor-pointer items-center rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] font-medium text-foreground hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="company-brain-run-compact-preview-btn"
                  onClick={() => setStep("preview")}
                  className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-4 text-[12.5px] font-semibold text-primary-foreground hover:bg-primary-hover"
                >
                  <SparklesIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
                  Compact &amp; Preview Reduction
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Test Recall Modal (Audience Isolation + Blocked Internal Count)            */
/* -------------------------------------------------------------------------- */

const RECALL_AGENT_PRESETS = [
  { id: "coco", label: "Coco · Website Public", audience: "public" as RecallAudience, channel: "website" as BrainChannelTarget },
  { id: "inky", label: "Inky · Internal Creator", audience: "internal" as RecallAudience, channel: undefined },
  { id: "closer", label: "Cleo · Lead Closer", audience: "internal" as RecallAudience, channel: undefined },
  { id: "scout", label: "Scout · Analyst", audience: "internal" as RecallAudience, channel: undefined },
] as const

const RECALL_QUERY_CHIPS = [
  "refund policy",
  "get started",
  "workoptional book launch",
  "company founding",
] as const

export function CompanyBrainRecallModal({
  state,
  onClose,
}: {
  state: CompanyBrainState
  onClose: () => void
}) {
  const [agentPresetId, setAgentPresetId] = React.useState<string>("coco")
  const [audience, setAudience] = React.useState<RecallAudience>("public")
  const [includePreview, setIncludePreview] = React.useState(false)
  const [query, setQuery] = React.useState("refund policy")

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [onClose])

  const recallResult = React.useMemo(
    () =>
      recallCompanyBrain(state, query, {
        audience,
        channel: audience === "public" ? "website" : undefined,
        agentId: agentPresetId,
        includePreview,
      }),
    [state, query, audience, agentPresetId, includePreview],
  )

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="brain-recall-title"
      data-testid="company-brain-recall-modal"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4 backdrop-blur-[1px]"
    >
      <div className="flex h-[min(620px,84vh)] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-border-strong bg-card shadow-xl">
        <div className="flex shrink-0 items-center justify-between border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2">
            <h2 id="brain-recall-title" className="text-[15px] font-semibold text-foreground">
              Test Company Brain Recall
            </h2>
            <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-muted-foreground">
              matchMode: {recallResult.matchMode}
            </span>
          </div>
          <button
            type="button"
            aria-label="Close test recall modal"
            onClick={onClose}
            className="grid size-7.5 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="shrink-0 space-y-3 border-b border-border/75 bg-card px-5 py-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1">
              <span className="text-[11.5px] font-semibold text-muted-foreground uppercase">Agent preset</span>
              <ListSelect
                ariaLabel="Recall agent preset"
                testId="recall-agent-select"
                value={agentPresetId}
                onChange={(id) => {
                  setAgentPresetId(id)
                  const preset = RECALL_AGENT_PRESETS.find((p) => p.id === id)
                  if (preset) setAudience(preset.audience)
                }}
                options={RECALL_AGENT_PRESETS.map((p) => ({ value: p.id, label: p.label }))}
                className="w-full"
              />
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-[11.5px] font-semibold text-muted-foreground uppercase">Audience</span>
              <div className="grid grid-cols-2 rounded-lg border border-border-strong/80 bg-muted/35 p-0.5 text-[12px]">
                {(
                  [
                    { id: "public", label: "Public" },
                    { id: "internal", label: "Internal" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`recall-audience-${opt.id}`}
                    onClick={() => setAudience(opt.id)}
                    className={cn(
                      "h-7 cursor-pointer rounded-md font-medium",
                      audience === opt.id ? "bg-card text-foreground shadow-2xs" : "text-muted-foreground",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-[11.5px] font-semibold text-muted-foreground uppercase">Scope</span>
              <div className="grid grid-cols-2 rounded-lg border border-border-strong/80 bg-muted/35 p-0.5 text-[12px]">
                <button
                  type="button"
                  onClick={() => setIncludePreview(false)}
                  className={cn(
                    "h-7 cursor-pointer rounded-md font-medium",
                    !includePreview ? "bg-card text-foreground shadow-2xs" : "text-muted-foreground",
                  )}
                >
                  Live only
                </button>
                <button
                  type="button"
                  onClick={() => setIncludePreview(true)}
                  className={cn(
                    "h-7 cursor-pointer rounded-md font-medium",
                    includePreview ? "bg-card text-foreground shadow-2xs" : "text-muted-foreground",
                  )}
                >
                  + Preview
                </button>
              </div>
            </div>
          </div>

          <div className="relative">
            <SearchIcon
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Test recall query"
              data-testid="recall-query-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Enter a question or topic to simulate retrieval…"
              className="h-9.5 w-full rounded-lg border border-border-strong/80 bg-background/60 pr-3 pl-9 text-[13px] text-foreground outline-none focus:border-primary/60"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {RECALL_QUERY_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => setQuery(chip)}
                className="cursor-pointer rounded-full border border-border-strong/75 bg-muted/35 px-2.5 py-1 text-[11.5px] font-medium text-foreground/80 hover:bg-muted"
              >
                {chip}
              </button>
            ))}
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-muted/15 px-5 py-4">

          {recallResult.blockedInternalCount > 0 && (
            <div
              role="status"
              data-testid="recall-blocked-banner"
              className="flex items-start gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-[12.5px] font-medium text-emerald-800 dark:text-emerald-300"
            >
              <ShieldCheckIcon className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>
                Blocked {recallResult.blockedInternalCount} internal{" "}
                {recallResult.blockedInternalCount === 1 ? "item" : "items"} from Public/Channel recall.
              </span>
            </div>
          )}

          {recallResult.hits.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border-strong px-4 py-8 text-center text-[13px] text-muted-foreground">
              No recall hits for this audience and query.
            </div>
          ) : (
            <ul className="space-y-2.5">
              {recallResult.hits.map((hit) => (
                <li
                  key={`${hit.sourceType}-${hit.sourceId}`}
                  data-testid={`recall-hit-${hit.sourceId}`}
                  className="rounded-lg border border-border-strong/75 bg-muted/20 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-foreground">{hit.title}</span>
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <span className="rounded bg-card px-1.5 py-0.5 font-medium text-foreground/80 ring-1 ring-border">
                        {hit.sourceType === "knowledge" ? "Knowledge" : "Memory"}
                      </span>
                      <span className="rounded bg-muted px-1.5 py-0.5 font-medium text-muted-foreground">
                        {hit.visibility} · v{hit.revision}
                      </span>
                      <span
                        className={cn(
                          "rounded px-1.5 py-0.5 font-medium",
                          hit.isLive
                            ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                            : "bg-amber-500/10 text-amber-700 dark:text-amber-400",
                        )}
                      >
                        {hit.isLive ? "Live" : "Preview"}
                      </span>
                    </div>
                  </div>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-foreground/85">{hit.snippet}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Fullscreen Document Preview Modal                                          */
/* -------------------------------------------------------------------------- */

export function DocExpandModal({
  doc,
  onClose,
}: {
  doc: CompanyBrainDoc
  onClose: () => void
}) {
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [onClose])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="doc-expand-title"
      data-testid="brain-doc-expand-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4 backdrop-blur-[1px]"
    >
      <div className="flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-border-strong bg-card shadow-xl">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2">
            <FileTextIcon className="size-4 shrink-0 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
            <h2 id="doc-expand-title" className="truncate text-[15px] font-semibold text-foreground">
              {doc.title}
            </h2>
            <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
              v{doc.revision} · {doc.contentHash}
            </span>
          </div>
          <button
            type="button"
            aria-label="Close document preview"
            onClick={onClose}
            className="grid size-7.5 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-6">
          {doc.connectorRevoked && (
            <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-danger-soft/60 px-3.5 py-2.5 text-[12.5px] font-medium text-destructive">
              <ShieldAlertIcon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              Connector source revoked — excluded from live recall until reconnected and re-approved.
            </div>
          )}
          <div className="whitespace-pre-wrap rounded-lg border border-border bg-muted/20 p-4 text-[13.5px] leading-relaxed text-foreground/90">
            {doc.content ?? doc.summary}
          </div>
        </div>
      </div>
    </div>
  )
}
