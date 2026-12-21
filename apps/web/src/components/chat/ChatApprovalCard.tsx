"use client"

import { AlertTriangle, Check, CheckCircle2, Edit3, XCircle } from "lucide-react"
import { useState, type ReactNode } from "react"

export type ChatApprovalMetaItem = {
  label: string
  value: string
  tone?: "default" | "ok"
}

export type ChatApprovalCardProps = {
  title: string
  revision: string
  status: "pending" | "approved" | "changes" | "rejected"
  staleNotice?: { latestRevision: string; onOpenLatest?: () => void }
  meta: readonly ChatApprovalMetaItem[]
  preview: ReactNode
  diff?: ReactNode
  decidedSummary?: string
  onApprove?: () => void
  onRequestChanges?: (note: string) => void
  onReject?: (reason: string) => void
  busy?: boolean
  className?: string
}

export function ChatApprovalCard({
  title,
  revision,
  status,
  staleNotice,
  meta,
  preview,
  diff,
  decidedSummary,
  onApprove,
  onRequestChanges,
  onReject,
  busy = false,
  className,
}: ChatApprovalCardProps) {
  const [feedbackMode, setFeedbackMode] = useState<"changes" | "reject" | null>(null)
  const [note, setNote] = useState("")

  const locked = Boolean(staleNotice) || status !== "pending" || busy

  const submitFeedback = () => {
    const trimmed = note.trim()
    if (!trimmed || locked) return
    if (feedbackMode === "changes") onRequestChanges?.(trimmed)
    else if (feedbackMode === "reject") onReject?.(trimmed)
    setNote("")
    setFeedbackMode(null)
  }

  return (
    <section
      className={`rr-chat-approval${className ? ` ${className}` : ""}`}
      data-status={status}
      data-stale={staleNotice ? "true" : undefined}
      aria-label={`Approval: ${title}`}
    >
      <header className="rr-chat-approval-head">
        <div className="min-w-0 flex-1">
          <div className="rr-chat-approval-title-row">
            <h4 className="rr-chat-approval-title">{title}</h4>
            <span className="rr-chat-approval-rev">{revision}</span>
          </div>
          {meta.length > 0 && (
            <dl className="rr-chat-approval-meta">
              {meta.map((m) => (
                <div key={m.label} className="rr-chat-approval-meta-item" data-tone={m.tone ?? "default"}>
                  <dt>{m.label}</dt>
                  <dd>{m.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>

        <span className="rr-chat-approval-status" data-status={status}>
          {status === "approved" && <CheckCircle2 size={13} aria-hidden="true" />}
          {status === "changes" && <Edit3 size={13} aria-hidden="true" />}
          {status === "rejected" && <XCircle size={13} aria-hidden="true" />}
          <span>
            {status === "pending"
              ? "Pending approval"
              : status === "approved"
                ? "Approved"
                : status === "changes"
                  ? "Changes requested"
                  : "Rejected"}
          </span>
        </span>
      </header>

      {staleNotice && (
        <div className="rr-chat-approval-stale" role="status">
          <AlertTriangle size={14} className="shrink-0" aria-hidden="true" />
          <span>Superseded by {staleNotice.latestRevision}. Actions are locked on this revision.</span>
          {staleNotice.onOpenLatest && (
            <button type="button" onClick={staleNotice.onOpenLatest}>
              Open {staleNotice.latestRevision}
            </button>
          )}
        </div>
      )}

      <div className="rr-chat-approval-preview">{preview}</div>

      {diff && <div className="rr-chat-approval-diff">{diff}</div>}

      {status !== "pending" && decidedSummary && (
        <div className="rr-chat-approval-decided" role="status">
          {decidedSummary}
        </div>
      )}

      {status === "pending" && (
        <div className="rr-chat-approval-actions">
          {feedbackMode ? (
            <div className="rr-chat-approval-feedback">
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault()
                    submitFeedback()
                  } else if (e.key === "Escape") {
                    setFeedbackMode(null)
                    setNote("")
                  }
                }}
                placeholder={
                  feedbackMode === "changes" ? "Describe the changes needed…" : "Reason for rejecting…"
                }
                aria-label={feedbackMode === "changes" ? "Requested changes note" : "Rejection reason"}
                disabled={locked}
              />
              <button
                type="button"
                className={feedbackMode === "reject" ? "rr-chat-approval-btn--danger" : "rr-chat-approval-btn--primary"}
                disabled={locked || !note.trim()}
                onClick={submitFeedback}
              >
                {feedbackMode === "changes" ? "Send feedback" : "Confirm reject"}
              </button>
              <button
                type="button"
                className="rr-chat-approval-btn"
                onClick={() => {
                  setFeedbackMode(null)
                  setNote("")
                }}
              >
                Cancel
              </button>
            </div>
          ) : (
            <div className="rr-chat-approval-btn-row">
              <button
                type="button"
                className="rr-chat-approval-btn--primary"
                disabled={locked}
                onClick={onApprove}
              >
                <Check size={14} aria-hidden="true" />
                <span>Approve</span>
              </button>
              <button
                type="button"
                className="rr-chat-approval-btn"
                disabled={locked}
                onClick={() => setFeedbackMode("changes")}
              >
                <Edit3 size={13} aria-hidden="true" />
                <span>Request changes</span>
              </button>
              <button
                type="button"
                className="rr-chat-approval-btn--ghost-danger"
                disabled={locked}
                onClick={() => setFeedbackMode("reject")}
              >
                <XCircle size={13} aria-hidden="true" />
                <span>Reject</span>
              </button>
            </div>
          )}
        </div>
      )}

      <footer className="rr-chat-approval-foot">
        Approving marks this revision ready — nothing is published externally until scheduled or triggered.
      </footer>
    </section>
  )
}
