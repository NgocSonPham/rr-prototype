"use client"

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { computeFloatingPopoverPosition, type FloatingPopoverPosition } from "./ChatMessagePrimitives"
import type { ChatContextMeterProps } from "./types"

export function contextMeterColor(ratio: number): string {
  if (ratio >= 0.85) return "var(--chat-accent)"
  if (ratio >= 0.7) return "var(--chat-warning)"
  return "#475569"
}

export function ChatContextMeter({
  ratio,
  usageLabel,
  modelLabel,
  onInspect,
  expanded = false,
  className,
}: ChatContextMeterProps) {
  const btnRef = useRef<HTMLButtonElement>(null)
  const tipRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [coords, setCoords] = useState<FloatingPopoverPosition | null>(null)

  const clamped = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0))
  const percent = Math.round(clamped * 100)
  const degrees = clamped * 360
  const fillColor = contextMeterColor(clamped)
  const shortModel = modelLabel ? modelLabel.split("/").pop() : ""

  const reposition = useCallback(() => {
    const el = btnRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const tip = tipRef.current
    const width = tip?.offsetWidth || 210
    const height = tip?.offsetHeight || 76
    setCoords(
      computeFloatingPopoverPosition(
        { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width },
        { width, height },
        { width: window.innerWidth, height: window.innerHeight },
        { gap: 8, gutter: 8, minAbove: 90, align: "end" },
      ),
    )
  }, [])

  useLayoutEffect(() => {
    if (!open) return
    reposition()
    const frame = window.requestAnimationFrame(reposition)
    const onResize = () => reposition()
    const onScroll = () => setOpen(false)
    window.addEventListener("resize", onResize)
    window.addEventListener("scroll", onScroll, true)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener("resize", onResize)
      window.removeEventListener("scroll", onScroll, true)
    }
  }, [open, reposition])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [open])

  return (
    <div className={`rr-chat-meter-wrap${className ? ` ${className}` : ""}`}>
      {shortModel && (
        <span className="rr-chat-model-pill" title={modelLabel}>
          {shortModel}
        </span>
      )}
      <button
        ref={btnRef}
        type="button"
        id="context"
        className="rr-chat-meter-btn"
        onClick={onInspect}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        aria-expanded={expanded}
        aria-label={`${percent}% context used (${usageLabel}). Click to inspect or compact.`}
      >
        <span
          className="rr-chat-meter-ring"
          aria-hidden="true"
          style={{
            background: `conic-gradient(${fillColor} ${degrees}deg, var(--chat-border) 0)`,
          }}
        >
          <span className="rr-chat-meter-hole" />
        </span>
      </button>
      {open &&
        coords &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={tipRef}
            className="rr-chat-meter-tip"
            data-placement={coords.placement}
            role="tooltip"
            style={{
              position: "fixed",
              zIndex: 70,
              left: `${coords.left}px`,
              ...(coords.top !== undefined ? { top: `${coords.top}px` } : {}),
              ...(coords.bottom !== undefined ? { bottom: `${coords.bottom}px` } : {}),
            }}
          >
            <strong>{percent}% context used</strong>
            <br />
            <span>{usageLabel}</span>
            <br />
            <span className="rr-chat-meter-tip-sub">Click to inspect or compact</span>
          </div>,
          document.body,
        )}
    </div>
  )
}
