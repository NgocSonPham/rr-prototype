"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { CheckCircle2Icon, XIcon } from "lucide-react"

/**
 * Floating bottom-center dark pill status toast (zero layout shift; clears bottom-right Pin orb).
 * Portaled to `document.body` so ancestor `backdrop-filter` / `transform` containers never trap `fixed` positioning.
 * Auto-dismisses after `durationMs` (default 3500ms) whenever `message` changes.
 */
export function FloatingStatusToast({
  message,
  onDismiss,
  action,
  testId,
  dismissLabel = "Dismiss notice",
  durationMs = 3500,
}: {
  message: string | null | undefined
  onDismiss: () => void
  action?: React.ReactNode
  testId?: string
  dismissLabel?: string
  durationMs?: number
}) {
  React.useEffect(() => {
    if (!message || durationMs <= 0) return
    const timer = window.setTimeout(onDismiss, durationMs)
    return () => window.clearTimeout(timer)
  }, [message, onDismiss, durationMs])

  if (!message) return null

  const pill = (
    <div
      role="status"
      aria-live="polite"
      data-testid={testId}
      className="fixed bottom-[max(1.5rem,env(safe-area-inset-bottom))] left-1/2 z-50 flex w-max max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-2.5 rounded-xl bg-foreground py-1.5 pr-1.5 pl-3.5 text-[13px] font-medium text-background shadow-lg"
    >
      <CheckCircle2Icon className="size-4 shrink-0 text-emerald-400" strokeWidth={2} aria-hidden="true" />
      <span className="min-w-0 truncate">{message}</span>
      {action}
      <button
        type="button"
        aria-label={dismissLabel}
        onClick={onDismiss}
        className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-lg text-background/75 transition-colors hover:bg-background/15 hover:text-background"
      >
        <XIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
      </button>
    </div>
  )

  return typeof document !== "undefined" ? createPortal(pill, document.body) : pill
}
