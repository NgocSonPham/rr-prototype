"use client"

import * as React from "react"
import { cn } from "@/lib/utils"

/** One labelled row in a settings card: 150px label column at ≥sm, stacked when narrow. */
export function FieldRow({
  label,
  children,
  last,
}: {
  label: string
  children: React.ReactNode
  last?: boolean
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-1 gap-1.5 py-2 text-[13px] sm:grid-cols-[150px_minmax(0,1fr)] sm:items-center sm:gap-2.5",
        !last && "border-b border-border/50",
      )}
    >
      <span className="text-muted-foreground">{label}</span>
      <span className="flex min-w-0 flex-wrap items-center gap-2">{children}</span>
    </div>
  )
}

/** The design's bordered control box (30px tall, 10px radius). */
export function Box({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex h-[30px] min-w-0 max-w-full items-center rounded-[10px] border border-border-strong bg-card px-2.5 text-[13px] text-foreground",
        className,
      )}
    >
      {children}
    </span>
  )
}

/** The small grey helper text beside a control. */
export function Note({ children }: { children: React.ReactNode }) {
  return <span className="text-[12px] text-faint">{children}</span>
}

/** A blue inline link/button like the design's `a`. */
export function LinkButton({ onClick, className, children, disabled }: {
  onClick?: () => void
  className?: string
  children: React.ReactNode
  disabled?: boolean
}) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={cn("text-[12px] font-medium text-primary hover:underline", className)}>
      {children}
    </button>
  )
}

/**
 * Copy to clipboard with a short "Copied" confirmation. The Clipboard API can
 * be blocked (insecure context, no permission); the button then just stays as
 * it was instead of throwing.
 */
export function useCopy() {
  const [copied, setCopied] = React.useState<string | null>(null)
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null)

  const copy = React.useCallback(async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(key)
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(null), 1600)
    } catch {
      // Clipboard unavailable: leave the label unchanged.
    }
  }, [])

  React.useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])

  return { copied, copy }
}