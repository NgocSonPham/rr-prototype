"use client"

import * as React from "react"
import {
  ActivityIcon,
  ArrowUpRightIcon,
  BellIcon,
  CheckIcon,
  CopyIcon,
  FileTextIcon,
  FolderOpenIcon,
  Maximize2Icon,
  ShieldCheckIcon,
  SparklesIcon,
  XIcon,
} from "lucide-react"
import type { WorkflowDefinition, WorkflowDryRunResult } from "../../lib/workflows/index"
import { cn } from "../../lib/utils"
import {
  dryRunOverallMeta,
  dryRunStepStatusMeta,
  formatDurationMs,
  formatShortTimestamp,
  targetSectionToHref,
} from "./workflows-helpers"

function renderInlineBold(text: string): React.ReactNode {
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
        <code key={idx} className="rounded bg-muted px-1 py-0.5 font-mono text-[11.5px] text-foreground">
          {part.slice(1, -1)}
        </code>
      )
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>
  })
}

export function StructuredMarkdownDocument({ markdown }: { markdown: string }) {
  const lines = markdown.split("\n")
  const blocks: React.ReactNode[] = []
  let i = 0

  while (i < lines.length) {
    const raw = lines[i]!
    const trimmed = raw.trim()

    if (!trimmed) {
      i += 1
      continue
    }

    // Code block
    if (trimmed.startsWith("```")) {
      const codeLines: string[] = []
      i += 1
      while (i < lines.length && !lines[i]!.trim().startsWith("```")) {
        codeLines.push(lines[i]!)
        i += 1
      }
      i += 1
      blocks.push(
        <pre
          key={`code-${i}`}
          className="overflow-x-auto rounded-lg border border-border-strong/75 bg-muted/40 p-3 font-mono text-[11.5px] leading-relaxed text-foreground"
        >
          {codeLines.join("\n")}
        </pre>,
      )
      continue
    }

    // Markdown table
    if (trimmed.startsWith("|") && i + 1 < lines.length && lines[i + 1]!.trim().startsWith("|")) {
      const tableLines: string[] = []
      while (i < lines.length && lines[i]!.trim().startsWith("|")) {
        tableLines.push(lines[i]!.trim())
        i += 1
      }
      const rows = tableLines
        .filter((line) => !/^\|[\s:|-]+\|$/.test(line))
        .map((line) =>
          line
            .slice(1, -1)
            .split("|")
            .map((cell) => cell.trim()),
        )
      if (rows.length > 0) {
        const [header, ...body] = rows
        blocks.push(
          <div key={`tbl-${i}`} className="overflow-x-auto rounded-lg border border-border-strong/75">
            <table className="w-full border-collapse text-left text-[12px]">
              <thead className="bg-muted/45 text-[11px] font-semibold text-foreground">
                <tr>
                  {header!.map((cell, ci) => (
                    <th key={ci} className="border-b border-border/80 px-3 py-2">
                      {renderInlineBold(cell)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {body.map((row, ri) => (
                  <tr key={ri}>
                    {row.map((cell, ci) => (
                      <td key={ci} className="px-3 py-2 text-foreground/85">
                        {renderInlineBold(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>,
        )
      }
      continue
    }

    // Headings
    if (trimmed.startsWith("### ")) {
      blocks.push(
        <h4 key={`h3-${i}`} className="pt-2 text-[13px] font-semibold text-foreground">
          {renderInlineBold(trimmed.slice(4))}
        </h4>,
      )
      i += 1
      continue
    }
    if (trimmed.startsWith("## ")) {
      blocks.push(
        <h3 key={`h2-${i}`} className="pt-2.5 text-[14px] font-semibold tracking-tight text-foreground">
          {renderInlineBold(trimmed.slice(3))}
        </h3>,
      )
      i += 1
      continue
    }
    if (trimmed.startsWith("# ")) {
      blocks.push(
        <h2 key={`h1-${i}`} className="text-[15.5px] font-semibold tracking-tight text-foreground">
          {renderInlineBold(trimmed.slice(2))}
        </h2>,
      )
      i += 1
      continue
    }

    // Blockquote
    if (trimmed.startsWith("> ")) {
      blocks.push(
        <blockquote
          key={`bq-${i}`}
          className="border-l-2 border-border-strong pl-3 text-[12px] italic text-muted-foreground"
        >
          {renderInlineBold(trimmed.slice(2))}
        </blockquote>,
      )
      i += 1
      continue
    }

    // Bullet list
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = []
      while (i < lines.length && /^[-*]\s+/.test(lines[i]!.trim())) {
        items.push(lines[i]!.trim().replace(/^[-*]\s+/, ""))
        i += 1
      }
      blocks.push(
        <ul key={`ul-${i}`} className="list-disc space-y-1 pl-5 text-[12.5px] leading-relaxed text-foreground/85">
          {items.map((item, li) => (
            <li key={li}>{renderInlineBold(item)}</li>
          ))}
        </ul>,
      )
      continue
    }

    // Numbered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = []
      while (i < lines.length && /^\d+\.\s+/.test(lines[i]!.trim())) {
        items.push(lines[i]!.trim().replace(/^\d+\.\s+/, ""))
        i += 1
      }
      blocks.push(
        <ol key={`ol-${i}`} className="list-decimal space-y-1 pl-5 text-[12.5px] leading-relaxed text-foreground/85">
          {items.map((item, li) => (
            <li key={li}>{renderInlineBold(item)}</li>
          ))}
        </ol>,
      )
      continue
    }

    // Paragraph
    blocks.push(
      <p key={`p-${i}`} className="text-[12.5px] leading-relaxed text-foreground/85">
        {renderInlineBold(trimmed)}
      </p>,
    )
    i += 1
  }

  return <div className="space-y-2.5">{blocks}</div>
}

export function WorkflowRunReport({
  orgSlug,
  workflow,
  run,
  onNavigateCompany,
}: {
  orgSlug: string
  workflow: WorkflowDefinition
  run: WorkflowDryRunResult
  onNavigateCompany?: (href: string) => void
}) {
  const [copied, setCopied] = React.useState(false)
  const [expandedOpen, setExpandedOpen] = React.useState(false)

  React.useEffect(() => {
    if (!expandedOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpandedOpen(false)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [expandedOpen])

  const overallMeta = dryRunOverallMeta(run.overallStatus)
  const totalDurationMs = run.steps.reduce((acc, s) => acc + s.durationMs, 0)
  const artifact = run.producedArtifact ?? workflow.showcaseArtifact

  const handleCopyMarkdown = () => {
    if (!artifact?.markdown) return
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(artifact.markdown).catch(() => {})
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  const navigate = (href: string) => {
    if (onNavigateCompany) onNavigateCompany(href)
  }

  return (
    <div data-testid="workflow-run-report" className="space-y-5 p-5">
      {/* Report Header */}
      <section className="rounded-xl border border-border-strong/75 bg-card p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[12px] font-semibold text-foreground">{run.runId}</span>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-semibold",
                  overallMeta.badge,
                )}
              >
                <span className={cn("size-1.5 rounded-full", overallMeta.dot)} aria-hidden="true" />
                {overallMeta.label}
              </span>
              {run.externalSideEffectsBlocked && (
                <span className="rounded-md border border-border-strong/75 bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-foreground/80">
                  External side effects blocked
                </span>
              )}
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground">
              <span>v{run.workflowVersion}</span>
              <span aria-hidden="true">·</span>
              <span>{formatShortTimestamp(run.finishedAt)}</span>
              <span aria-hidden="true">·</span>
              <span>Total {formatDurationMs(totalDurationMs)}</span>
              {run.notifiedFollowers.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-foreground/85">
                    <BellIcon className="size-3 text-muted-foreground" aria-hidden="true" />
                    Notified: {run.notifiedFollowers.join(", ")}
                  </span>
                </>
              )}
            </div>
          </div>

          {artifact && (
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                data-testid="copy-report-markdown-btn"
                onClick={handleCopyMarkdown}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
              >
                {copied ? (
                  <>
                    <CheckIcon className="size-3.5 text-emerald-600" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <CopyIcon className="size-3.5" aria-hidden="true" />
                    Copy Markdown
                  </>
                )}
              </button>
              <button
                type="button"
                data-testid="expand-report-btn"
                onClick={() => setExpandedOpen(true)}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
              >
                <Maximize2Icon className="size-3.5" aria-hidden="true" />
                Expand full report
              </button>
            </div>
          )}
        </div>

        {/* Executive KPI Strip */}
        {artifact && artifact.metrics.length > 0 && (
          <div
            data-testid="report-kpi-strip"
            className="mt-4 grid grid-cols-2 gap-2.5 border-t border-border/75 pt-4 sm:grid-cols-4"
          >
            {artifact.metrics.map((m) => (
              <div
                key={m.label}
                className="rounded-lg border border-border/80 bg-muted/25 px-3 py-2.5"
              >
                <div className="text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">
                  {m.label}
                </div>
                <div className="mt-1 text-[15px] font-semibold tracking-tight text-foreground">
                  {m.value}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Deliverable Artifact Card */}
      {artifact && (
        <section
          data-testid="report-deliverable-card"
          className="overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <FileTextIcon className="size-4 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
              <h3 className="text-[14px] font-semibold text-foreground">{artifact.title}</h3>
            </div>
            <span className="rounded bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              {artifact.kind.replace(/_/g, " ")}
            </span>
          </div>

          <div className="px-5 py-4">
            <StructuredMarkdownDocument markdown={artifact.markdown} />
          </div>

          {/* Saved Asset Lineage Bar */}
          {run.savedAsset && (
            <div
              data-testid="report-saved-asset-lineage"
              className="flex flex-wrap items-center justify-between gap-2 border-t border-border/80 bg-muted/30 px-5 py-3 text-[12px]"
            >
              <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
                <FolderOpenIcon className="size-3.5 shrink-0 text-foreground/70" aria-hidden="true" />
                <span className="font-semibold text-foreground">
                  Saved to {run.savedAsset.scope === "company" ? "Company Assets" : "Project Assets"}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[11px]">{run.savedAsset.bucket}</span>
                <span aria-hidden="true">·</span>
                <span className="rounded bg-card px-1.5 py-0.5 text-[11px] font-medium text-foreground/85 ring-1 ring-border">
                  {run.savedAsset.originLabel}
                </span>
              </div>
              <a
                href={`/${orgSlug}?section=assets`}
                onClick={(e) => {
                  if (!onNavigateCompany) return
                  e.preventDefault()
                  navigate(`/${orgSlug}?section=assets`)
                }}
                className="inline-flex items-center gap-1 text-[12px] font-semibold text-foreground hover:text-primary"
              >
                Open in Assets
                <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
              </a>
            </div>
          )}
        </section>
      )}

      {/* Actionable Recommended Adjustments */}
      {artifact?.recommendedActions && artifact.recommendedActions.length > 0 && (
        <section
          data-testid="report-recommended-actions"
          className="rounded-xl border border-border-strong/75 bg-card p-5 shadow-xs"
        >
          <div className="flex items-center gap-2">
            <SparklesIcon className="size-4 text-primary" strokeWidth={1.85} aria-hidden="true" />
            <h3 className="text-[14px] font-semibold text-foreground">Recommended Adjustments</h3>
          </div>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            One-click operational follow-ups generated from this run&apos;s findings.
          </p>

          <ul className="mt-3.5 space-y-2">
            {artifact.recommendedActions.map((act) => {
              const href = targetSectionToHref(orgSlug, act.targetSection)
              return (
                <li
                  key={act.id}
                  data-testid={`recommended-action-${act.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/80 bg-muted/20 px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={cn(
                        "shrink-0 rounded px-1.5 py-0.5 text-[10.5px] font-semibold uppercase",
                        act.impact === "high"
                          ? "bg-primary/10 text-primary"
                          : "bg-muted text-foreground/80",
                      )}
                    >
                      {act.impact}
                    </span>
                    <span className="text-[12.5px] font-medium text-foreground">{act.title}</span>
                  </div>

                  <a
                    href={href}
                    onClick={(e) => {
                      if (!onNavigateCompany) return
                      e.preventDefault()
                      navigate(href)
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border-strong/80 bg-card px-2.5 py-1 text-[11.5px] font-semibold text-foreground transition-colors hover:bg-muted"
                  >
                    {act.targetLabel}
                    <ArrowUpRightIcon className="size-3" aria-hidden="true" />
                  </a>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {/* Step-by-Step Execution Timeline */}
      <section className="overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <ActivityIcon className="size-4 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
            <h3 className="text-[14px] font-semibold text-foreground">
              Step-by-Step Execution Timeline ({run.steps.length})
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`/${orgSlug}?section=runs`}
              onClick={(e) => {
                if (!onNavigateCompany) return
                e.preventDefault()
                navigate(`/${orgSlug}?section=runs`)
              }}
              className="inline-flex items-center gap-1 text-[12px] font-medium text-foreground/85 hover:text-primary"
            >
              Open full trace in Runs &amp; Traces
              <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
            </a>

            {run.overallStatus === "waiting_go" && (
              <a
                href={`/${orgSlug}?tasks=mine`}
                data-testid="review-go-in-approvals-link"
                onClick={(e) => {
                  if (!onNavigateCompany) return
                  e.preventDefault()
                  navigate(`/${orgSlug}?tasks=mine`)
                }}
                className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-[11.5px] font-semibold text-primary-foreground hover:bg-primary-hover"
              >
                <ShieldCheckIcon className="size-3.5" aria-hidden="true" />
                Review &amp; Approve GO in Approvals &amp; Tasks
                <ArrowUpRightIcon className="size-3" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>

        <ul className="divide-y divide-border/75">
          {run.steps.map((step, idx) => {
            const sMeta = dryRunStepStatusMeta(step.status)
            return (
              <li key={step.stepRunId} className="px-5 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-muted-foreground">{idx + 1}.</span>
                    <span className="text-[13px] font-semibold text-foreground">{step.stepName}</span>
                    <span className={cn("rounded px-1.5 py-0.5 text-[10.5px] font-semibold", sMeta.badge)}>
                      {sMeta.label}
                    </span>
                  </div>
                  <span className="font-mono text-[11.5px] text-muted-foreground">
                    {formatDurationMs(step.durationMs)}
                  </span>
                </div>
                <p className="mt-1 pl-5 text-[12px] text-muted-foreground">{step.summary}</p>
                {step.externalBlockedNote && (
                  <p className="mt-1.5 ml-5 rounded bg-muted/45 px-2.5 py-1 text-[11px] text-foreground/80">
                    {step.externalBlockedNote}
                  </p>
                )}
              </li>
            )
          })}
        </ul>
      </section>

      {/* Fullscreen Report Modal */}
      {expandedOpen && artifact && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={artifact.title}
          data-testid="expanded-report-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
        >
          <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-border-strong bg-card shadow-2xl">
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border/80 px-5 py-3.5">
              <div className="min-w-0">
                <h2 className="truncate text-[15px] font-semibold text-foreground">{artifact.title}</h2>
                <p className="text-[11.5px] text-muted-foreground">
                  {run.runId} · {workflow.name} · v{run.workflowVersion}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyMarkdown}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
                >
                  {copied ? <CheckIcon className="size-3.5 text-emerald-600" /> : <CopyIcon className="size-3.5" />}
                  {copied ? "Copied" : "Copy Markdown"}
                </button>
                <button
                  type="button"
                  aria-label="Close expanded report"
                  onClick={() => setExpandedOpen(false)}
                  className="grid size-8 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <XIcon className="size-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto overscroll-contain p-6">
              <StructuredMarkdownDocument markdown={artifact.markdown} />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
