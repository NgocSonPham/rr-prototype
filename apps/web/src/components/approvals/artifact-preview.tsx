"use client"

import * as React from "react"
import {
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  FileTextIcon,
  FilmIcon,
  ImageIcon,
  MailIcon,
  Maximize2Icon,
  Share2Icon,
  XIcon,
} from "lucide-react"
import { cn } from "../../lib/utils"
import type { ApprovalArtifact } from "./approvals-types"

function artifactLabel(artifact: ApprovalArtifact): { badge: string; title: string; icon: React.ElementType } {
  switch (artifact.kind) {
    case "post":
      return { badge: `${artifact.platform} Post`, title: artifact.accountName, icon: Share2Icon }
    case "email":
      return { badge: "Email Draft", title: artifact.subject, icon: MailIcon }
    case "script":
      return { badge: "Script / Document", title: artifact.filename, icon: FileTextIcon }
    case "image":
      return { badge: `Image · ${artifact.dimensions}`, title: artifact.filename, icon: ImageIcon }
    case "video":
      return {
        badge: `Video · ${artifact.aspectRatio} · ${artifact.duration}`,
        title: artifact.filename,
        icon: FilmIcon,
      }
  }
}

function artifactCopyText(artifact: ApprovalArtifact): string {
  switch (artifact.kind) {
    case "post":
      return artifact.body
    case "email":
      return `Subject: ${artifact.subject}\n\n${artifact.body}${artifact.signature ? `\n\n${artifact.signature}` : ""}`
    case "script":
      return artifact.markdown
    case "image":
      return artifact.caption ?? artifact.alt
    case "video":
      return artifact.scriptMarkdown ?? artifact.caption
  }
}

/** Safe, zero-dependency structured markdown renderer (headings, bullets, bold, inline code). */
function StructuredMarkdown({ markdown }: { markdown: string }) {
  const lines = markdown.split("\n")
  const blocks: React.ReactNode[] = []
  let listItems: string[] = []

  const renderInline = (text: string) => {
    const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
    return parts.map((part, idx) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        return (
          <strong key={idx} className="font-semibold text-foreground">
            {part.slice(2, -2)}
          </strong>
        )
      }
      if (part.startsWith("`") && part.endsWith("`")) {
        return (
          <code key={idx} className="rounded bg-muted px-1 py-0.5 font-mono text-[12px] text-foreground">
            {part.slice(1, -1)}
          </code>
        )
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>
    })
  }

  const flushList = (key: string) => {
    if (listItems.length === 0) return
    blocks.push(
      <ul key={key} className="list-disc space-y-1 pl-5 text-[13px] leading-relaxed text-foreground/85">
        {listItems.map((item, i) => (
          <li key={i}>{renderInline(item)}</li>
        ))}
      </ul>,
    )
    listItems = []
  }

  lines.forEach((raw, idx) => {
    const line = raw.trim()
    if (!line) {
      flushList(`ul-${idx}`)
      return
    }
    if (line.startsWith("- ") || line.startsWith("* ")) {
      listItems.push(line.slice(2))
      return
    }
    flushList(`ul-${idx}`)
    if (line.startsWith("# ")) {
      blocks.push(
        <h3 key={`h1-${idx}`} className="text-[15px] font-semibold text-foreground">
          {renderInline(line.slice(2))}
        </h3>,
      )
    } else if (line.startsWith("## ")) {
      blocks.push(
        <h4 key={`h2-${idx}`} className="pt-1 text-[13.5px] font-semibold text-foreground">
          {renderInline(line.slice(3))}
        </h4>,
      )
    } else {
      blocks.push(
        <p key={`p-${idx}`} className="text-[13px] leading-relaxed text-foreground/85">
          {renderInline(line)}
        </p>,
      )
    }
  })
  flushList("ul-end")

  return <div className="space-y-2">{blocks}</div>
}

function ArtifactBody({
  artifact,
  expanded,
}: {
  artifact: ApprovalArtifact
  expanded: boolean
}) {
  const [scriptView, setScriptView] = React.useState<"preview" | "source">("preview")
  const [videoView, setVideoView] = React.useState<"storyboard" | "script">("storyboard")

  if (artifact.kind === "post") {
    return (
      <div className="space-y-3" data-testid="artifact-body-post">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-muted-foreground">
          <span className="font-medium text-foreground">{artifact.accountName}</span>
          {artifact.scheduledSlot && <span>{artifact.scheduledSlot}</span>}
        </div>
        <div
          className={cn(
            "whitespace-pre-wrap rounded-lg border border-border bg-background/60 p-3.5 text-[13.5px] leading-relaxed text-foreground/90",
            expanded && "p-5 text-[14.5px]",
          )}
        >
          {artifact.body}
        </div>
        {artifact.imageUrl && (
          <div className="overflow-hidden rounded-lg border border-border bg-muted/20">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={artifact.imageUrl}
              alt={artifact.visualSummary ?? `${artifact.platform} visual`}
              className={cn("w-full object-cover", expanded ? "max-h-[55vh]" : "max-h-[280px]")}
            />
          </div>
        )}
        {artifact.visualSummary && (
          <div className="rounded-lg border border-dashed border-border-strong bg-muted/30 px-3.5 py-2.5 text-[12.5px] text-foreground/80">
            <span className="font-medium text-foreground">Visual card:</span> {artifact.visualSummary}
          </div>
        )}
        {artifact.ctaUrl && (
          <div className="flex items-center gap-1.5 font-mono text-[12px] text-muted-foreground">
            <ExternalLinkIcon className="size-3.5 shrink-0 text-foreground/60" strokeWidth={1.75} aria-hidden="true" />
            <span className="truncate">{artifact.ctaUrl}</span>
          </div>
        )}
      </div>
    )
  }

  if (artifact.kind === "email") {
    return (
      <div className="space-y-3" data-testid="artifact-body-email">
        <dl className="divide-y divide-border/70 rounded-lg border border-border bg-muted/25 text-[12.5px]">
          <div className="flex gap-3 px-3.5 py-2">
            <dt className="w-16 shrink-0 font-medium text-muted-foreground">From</dt>
            <dd className="min-w-0 truncate text-foreground">{artifact.from}</dd>
          </div>
          <div className="flex gap-3 px-3.5 py-2">
            <dt className="w-16 shrink-0 font-medium text-muted-foreground">To</dt>
            <dd className="min-w-0 truncate text-foreground">{artifact.to}</dd>
          </div>
          <div className="flex gap-3 px-3.5 py-2">
            <dt className="w-16 shrink-0 font-medium text-muted-foreground">Subject</dt>
            <dd className="min-w-0 font-medium text-foreground">{artifact.subject}</dd>
          </div>
        </dl>
        <div
          className={cn(
            "whitespace-pre-wrap rounded-lg border border-border bg-background/60 p-4 text-[13.5px] leading-relaxed text-foreground/90",
            expanded && "p-5 text-[14.5px]",
          )}
        >
          {artifact.body}
          {artifact.signature && (
            <div className="mt-4 border-t border-border/60 pt-3 text-[12.5px] text-muted-foreground">
              {artifact.signature}
            </div>
          )}
        </div>
      </div>
    )
  }

  if (artifact.kind === "script") {
    return (
      <div className="space-y-3" data-testid="artifact-body-script">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[12px] text-muted-foreground">{artifact.filename}</span>
          <div className="inline-flex rounded-md border border-border-strong/70 bg-muted/40 p-0.5 text-[11.5px]">
            {(["preview", "source"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setScriptView(mode)}
                className={cn(
                  "h-6 cursor-pointer rounded px-2 font-medium capitalize transition-colors",
                  scriptView === mode ? "bg-card text-foreground shadow-2xs" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>
        {scriptView === "preview" ? (
          <div className="rounded-lg border border-border bg-background/60 p-4">
            <StructuredMarkdown markdown={artifact.markdown} />
          </div>
        ) : (
          <pre className="overflow-x-auto whitespace-pre-wrap rounded-lg border border-border bg-muted/25 p-4 font-mono text-[12px] leading-relaxed text-foreground/85">
            {artifact.markdown}
          </pre>
        )}
      </div>
    )
  }

  if (artifact.kind === "image") {
    return (
      <div className="space-y-2.5" data-testid="artifact-body-image">
        <div className="flex min-h-[180px] flex-col items-center justify-center rounded-lg border border-border bg-muted/30 p-6 text-center">
          {artifact.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={artifact.imageUrl}
              alt={artifact.alt}
              className={cn("rounded-md object-contain", expanded ? "max-h-[65vh]" : "max-h-[260px]")}
            />
          ) : (
            <>
              <ImageIcon className="size-6 text-foreground/55" strokeWidth={1.75} aria-hidden="true" />
              <p className="mt-2 text-[13px] font-medium text-foreground">{artifact.filename}</p>
              <p className="mt-0.5 text-[12px] text-muted-foreground">{artifact.dimensions}</p>
            </>
          )}
        </div>
        {artifact.caption && <p className="text-[12.5px] text-muted-foreground">{artifact.caption}</p>}
      </div>
    )
  }

  // Video + Storyboard + optional Script toggle
  return (
    <div className="space-y-3" data-testid="artifact-body-video">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-foreground/85">{artifact.caption}</p>
        {artifact.scriptMarkdown && (
          <div className="inline-flex rounded-md border border-border-strong/70 bg-muted/40 p-0.5 text-[11.5px]">
            {(
              [
                { id: "storyboard", label: "Storyboard" },
                { id: "script", label: "Script" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setVideoView(opt.id)}
                className={cn(
                  "h-6 cursor-pointer rounded px-2 font-medium transition-colors",
                  videoView === opt.id ? "bg-card text-foreground shadow-2xs" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {artifact.posterUrl && (
        <div className="overflow-hidden rounded-lg border border-border bg-slate-950">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={artifact.posterUrl}
            alt={artifact.caption}
            className={cn("w-full object-cover", expanded ? "max-h-[55vh]" : "max-h-[260px]")}
          />
        </div>
      )}

      {videoView === "script" && artifact.scriptMarkdown ? (
        <div className="rounded-lg border border-border bg-background/60 p-4">
          <StructuredMarkdown markdown={artifact.scriptMarkdown} />
        </div>
      ) : (
        <div className={cn("grid gap-2.5", expanded ? "sm:grid-cols-2" : "grid-cols-1")}>
          {artifact.storyboardFrames.map((frame, idx) => (
            <div
              key={idx}
              className="rounded-lg border border-border bg-background/60 p-3 text-[12.5px]"
            >
              <div className="font-mono text-[11.5px] font-semibold text-foreground">{frame.time}</div>
              <p className="mt-1 text-muted-foreground">{frame.visual}</p>
              <p className="mt-1.5 border-t border-border/60 pt-1.5 text-foreground/90">
                &ldquo;{frame.voiceover}&rdquo;
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function ArtifactPreviewCard({
  artifact,
  initialExpanded = false,
}: {
  artifact: ApprovalArtifact
  initialExpanded?: boolean
}) {
  const [expanded, setExpanded] = React.useState(initialExpanded)
  const [copied, setCopied] = React.useState(false)
  const meta = artifactLabel(artifact)
  const Icon = meta.icon

  React.useEffect(() => {
    if (!expanded) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpanded(false)
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [expanded])

  const handleCopy = () => {
    const text = artifactCopyText(artifact)
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).catch(() => {})
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }

  return (
    <section
      data-testid="artifact-preview-card"
      className="rounded-xl border border-border-strong/75 bg-card shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <Icon className="size-4 shrink-0 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
          <span className="rounded-md bg-muted px-2 py-0.5 text-[11.5px] font-medium text-foreground/80">
            {meta.badge}
          </span>
          <span className="truncate text-[12.5px] font-medium text-foreground">{meta.title}</span>
        </div>

        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-border-strong/80 bg-background/70 px-2.5 text-[12px] font-medium text-foreground transition-colors hover:bg-muted"
        >
          <Maximize2Icon className="size-3.5 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
          Expand artifact
        </button>
      </div>

      <div className="p-4">
        <ArtifactBody artifact={artifact} expanded={false} />
      </div>

      {expanded && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="artifact-expand-title"
          data-testid="artifact-expand-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4 backdrop-blur-[1px]"
        >
          <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-border-strong bg-card shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <Icon className="size-4 shrink-0 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                <span className="rounded-md bg-muted px-2 py-0.5 text-[11.5px] font-medium text-foreground/80">
                  {meta.badge}
                </span>
                <h2 id="artifact-expand-title" className="truncate text-[14.5px] font-semibold text-foreground">
                  {meta.title}
                </h2>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-md border border-border-strong/80 bg-background/70 px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
                >
                  {copied ? (
                    <>
                      <CheckIcon className="size-3.5 text-emerald-600" strokeWidth={1.75} aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <CopyIcon className="size-3.5 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                      Copy
                    </>
                  )}
                </button>
                <button
                  type="button"
                  aria-label="Close artifact modal"
                  onClick={() => setExpanded(false)}
                  className="grid size-7.5 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <XIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto p-6">
              <ArtifactBody artifact={artifact} expanded />
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
