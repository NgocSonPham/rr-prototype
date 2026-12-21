"use client"

import { AlertCircle, ArrowRight, CheckCircle2, LoaderCircle, X } from "lucide-react"

export type ChatBackgroundJobBarProps = {
  status: "running" | "done" | "error"
  label: string
  progress?: string
  actionLabel?: string
  actionDisabled?: boolean
  onAction?: () => void
  onDismiss?: () => void
  className?: string
}

export function ChatBackgroundJobBar({
  status,
  label,
  progress,
  actionLabel,
  actionDisabled = false,
  onAction,
  onDismiss,
  className,
}: ChatBackgroundJobBarProps) {
  const defaultAction = status === "running" ? "Stop" : status === "done" ? "View result" : "Retry"
  const cta = actionLabel ?? defaultAction

  return (
    <div
      className={`rr-chat-job-bar backgroundRun${status === "error" ? " is-error" : ""}${status === "done" ? " is-done" : ""}${className ? ` ${className}` : ""}`}
      data-status={status}
      role={status === "error" ? "alert" : "status"}
      aria-live="polite"
    >
      <span className="rr-chat-job-icon" aria-hidden="true">
        {status === "running" ? (
          <LoaderCircle size={14} className="rr-chat-spin" />
        ) : status === "done" ? (
          <CheckCircle2 size={14} />
        ) : (
          <AlertCircle size={14} />
        )}
      </span>

      <span className="rr-chat-job-label backgroundText">{label}</span>

      {progress && <span className="rr-chat-job-progress">{progress}</span>}

      {onAction && (
        <button
          type="button"
          className="rr-chat-job-action"
          disabled={actionDisabled}
          onClick={onAction}
        >
          <span>{cta}</span>
          {status === "done" && <ArrowRight size={12} aria-hidden="true" />}
        </button>
      )}

      {onDismiss && (
        <button
          type="button"
          className="rr-chat-job-dismiss"
          aria-label="Dismiss status"
          title="Dismiss"
          onClick={onDismiss}
        >
          <X size={13} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
