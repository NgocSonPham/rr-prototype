"use client"

import * as React from "react"
import {
  FileTextIcon,
  Loader2Icon,
  SparklesIcon,
  UploadCloudIcon,
  XIcon,
} from "lucide-react"
import {
  analyzeBrainFileContent,
  DEMO_BRAIN_SAMPLE_FILES,
  readAndAnalyzeBrowserFile,
  type AnalyzedBrainFile,
  type BrainVisibility,
} from "../../lib/company-brain"
import { cn } from "../../lib/utils"

export function BrainFileDropzone({
  files,
  onChange,
  defaultVisibility = "internal",
  onFilesAnalyzed,
}: {
  files: readonly AnalyzedBrainFile[]
  onChange: (next: AnalyzedBrainFile[]) => void
  defaultVisibility?: BrainVisibility
  onFilesAnalyzed?: (added: AnalyzedBrainFile[], all: AnalyzedBrainFile[]) => void
}) {
  const inputRef = React.useRef<HTMLInputElement | null>(null)
  const [dragging, setDragging] = React.useState(false)
  const [analyzing, setAnalyzing] = React.useState(false)

  const handleBrowserFiles = async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList)
    if (incoming.length === 0) return
    setAnalyzing(true)
    try {
      const analyzed = await Promise.all(
        incoming.map((file) => readAndAnalyzeBrowserFile(file, defaultVisibility)),
      )
      const deduped = [
        ...files.filter((existing) => !analyzed.some((next) => next.name === existing.name)),
        ...analyzed,
      ]
      onChange(deduped)
      onFilesAnalyzed?.(analyzed, deduped)
    } finally {
      setAnalyzing(false)
      if (inputRef.current) inputRef.current.value = ""
    }
  }

  const handleSampleFile = (sampleId: string) => {
    const sample = DEMO_BRAIN_SAMPLE_FILES.find((s) => s.id === sampleId)
    if (!sample) return
    const analyzed = analyzeBrainFileContent({
      id: sample.id,
      name: sample.name,
      sizeBytes: new TextEncoder().encode(sample.content).length,
      text: sample.content,
      defaultVisibility,
    })
    const deduped = [
      ...files.filter((existing) => existing.name !== analyzed.name),
      analyzed,
    ]
    onChange(deduped)
    onFilesAnalyzed?.([analyzed], deduped)
  }

  const totalExtracted = files.reduce((sum, f) => sum + f.items.length, 0)

  return (
    <div className="space-y-3">
      <div
        data-testid="brain-file-dropzone"
        role="button"
        tabIndex={0}
        aria-label="Upload knowledge files"
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault()
            inputRef.current?.click()
          }
        }}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
          setDragging(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          void handleBrowserFiles(e.dataTransfer.files)
        }}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-5 py-7 text-center transition-colors outline-none focus-visible:border-primary",
          dragging
            ? "border-primary bg-primary/5"
            : "border-border-strong/80 bg-muted/20 hover:border-foreground/40 hover:bg-muted/35",
        )}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          data-testid="brain-file-input"
          accept=".md,.markdown,.txt,.pdf,.docx,.doc,.csv,.json,.html,.htm"
          onChange={(e) => {
            if (e.target.files) void handleBrowserFiles(e.target.files)
          }}
          className="sr-only"
        />
        <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
          {analyzing ? (
            <Loader2Icon className="size-5 animate-spin" aria-hidden="true" />
          ) : (
            <UploadCloudIcon className="size-5" strokeWidth={1.75} aria-hidden="true" />
          )}
        </span>
        <div className="mt-2.5 text-[13.5px] font-semibold text-foreground">
          {analyzing ? "Analyzing uploaded files…" : "Drop files here or click to upload"}
        </div>
        <p className="mt-1 text-[12px] text-muted-foreground">
          MD, TXT, PDF, DOCX, CSV, JSON — auto-extracts sections, category, visibility &amp; conflicts
        </p>
      </div>

      {files.length > 0 ? (
        <div className="space-y-2" data-testid="brain-uploaded-files-list">
          <div className="flex items-center justify-between text-[11.5px] font-medium text-muted-foreground">
            <span>
              {files.length} {files.length === 1 ? "file" : "files"} analyzed · {totalExtracted}{" "}
              {totalExtracted === 1 ? "knowledge item" : "knowledge items"} extracted
            </span>
            <button
              type="button"
              onClick={() => onChange([])}
              className="cursor-pointer text-muted-foreground hover:text-foreground"
            >
              Clear all
            </button>
          </div>
          <ul className="space-y-1.5">
            {files.map((file) => (
              <li
                key={file.id}
                data-testid={`brain-uploaded-file-${file.name}`}
                className="flex items-center justify-between gap-2.5 rounded-lg border border-border/80 bg-card px-3 py-2"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="grid size-7 shrink-0 place-items-center rounded-md bg-muted text-foreground/75">
                    <FileTextIcon className="size-3.5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[12.5px] font-semibold text-foreground">
                        {file.name}
                      </span>
                      <span className="shrink-0 rounded bg-muted px-1.5 py-px text-[10px] font-semibold uppercase text-muted-foreground">
                        {file.extension} · {file.sizeLabel}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      {file.items.length} {file.items.length === 1 ? "item" : "items"} detected
                      {file.items.length > 0
                        ? ` (${Array.from(new Set(file.items.map((i) => i.category))).join(", ")})`
                        : ""}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${file.name}`}
                  onClick={() => onChange(files.filter((entry) => entry.id !== file.id))}
                  className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <XIcon className="size-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
        <span className="text-[11.5px] text-muted-foreground">Quick test file:</span>
        {DEMO_BRAIN_SAMPLE_FILES.map((sample) => (
          <button
            key={sample.id}
            type="button"
            data-testid={`brain-sample-file-${sample.id}`}
            onClick={() => handleSampleFile(sample.id)}
            className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border border-border-strong/80 bg-card px-2.5 text-[11.5px] font-medium text-foreground transition-colors hover:bg-muted"
          >
            <SparklesIcon className="size-3 text-primary" aria-hidden="true" />
            <span>{sample.name}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
