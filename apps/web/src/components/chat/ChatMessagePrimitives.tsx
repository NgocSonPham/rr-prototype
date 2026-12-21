"use client"

import { ArrowDown } from "lucide-react"
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react"
import { createPortal } from "react-dom"
import { AgentArt } from "../agent-art"
import { findFixedAgent } from "../shell/agent-team"
import { CHAT_REACTIONS, type ChatAgent } from "./types"

export type FloatingPopoverPosition = {
  placement: "above" | "below"
  left: number
  top?: number
  bottom?: number
}

export function computeFloatingPopoverPosition(
  anchor: { left: number; right: number; top: number; bottom: number; width: number },
  popover: { width: number; height: number },
  viewport: { width: number; height: number },
  opts?: { gap?: number; gutter?: number; minAbove?: number; align?: "start" | "center" | "end" },
): FloatingPopoverPosition {
  const gap = opts?.gap ?? 6
  const gutter = opts?.gutter ?? 8
  const minAbove = opts?.minAbove ?? Math.max(80, popover.height + gap + gutter)
  const align = opts?.align ?? "start"

  const rawLeft =
    align === "center"
      ? anchor.left + anchor.width / 2 - popover.width / 2
      : align === "end"
        ? anchor.right - popover.width
        : anchor.left
  const maxLeft = Math.max(gutter, viewport.width - popover.width - gutter)
  const left = Math.max(gutter, Math.min(rawLeft, maxLeft))

  const spaceAbove = anchor.top
  const spaceBelow = viewport.height - anchor.bottom
  const preferAbove = spaceAbove >= minAbove || spaceAbove >= spaceBelow

  if (preferAbove) {
    return {
      placement: "above",
      left,
      bottom: Math.max(gutter, viewport.height - anchor.top + gap),
    }
  }

  return {
    placement: "below",
    left,
    top: Math.max(gutter, anchor.bottom + gap),
  }
}

export function ChatMentionPill({ agent, text }: { agent: ChatAgent; text: string }) {
  const triggerRef = useRef<HTMLSpanElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const closeTimer = useRef<number | null>(null)
  const [open, setOpen] = useState(false)
  const [coords, setCoords] = useState<FloatingPopoverPosition | null>(null)

  const fixed = findFixedAgent(agent.id)

  const cancelClose = useCallback(() => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current)
      closeTimer.current = null
    }
  }, [])

  const scheduleClose = useCallback(() => {
    cancelClose()
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null
      setOpen(false)
    }, 120)
  }, [cancelClose])

  const openNow = useCallback(() => {
    cancelClose()
    setOpen(true)
  }, [cancelClose])

  const reposition = useCallback(() => {
    const el = triggerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const pop = popoverRef.current
    const width = pop?.offsetWidth || 240
    const height = pop?.offsetHeight || 64
    setCoords(
      computeFloatingPopoverPosition(
        { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width },
        { width, height },
        { width: window.innerWidth, height: window.innerHeight },
        { gap: 6, gutter: 8, minAbove: 80, align: "start" },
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

  useEffect(() => () => cancelClose(), [cancelClose])

  return (
    <>
      <span
        ref={triggerRef}
        className="rr-chat-mention-pill mention"
        tabIndex={0}
        role="button"
        aria-label={`${agent.name} — ${agent.role || "Agent"}`}
        aria-expanded={open}
        onMouseEnter={openNow}
        onMouseLeave={scheduleClose}
        onFocus={openNow}
        onBlur={scheduleClose}
        onClick={(e) => {
          e.currentTarget.focus()
          openNow()
        }}
        onTouchStart={(e) => {
          e.currentTarget.focus()
          openNow()
        }}
      >
        {text}
      </span>
      {open &&
        coords &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            className="rr-chat-mention-tip mention-tip"
            data-placement={coords.placement}
            role="tooltip"
            style={{
              position: "fixed",
              zIndex: 70,
              left: `${coords.left}px`,
              ...(coords.top !== undefined ? { top: `${coords.top}px` } : {}),
              ...(coords.bottom !== undefined ? { bottom: `${coords.bottom}px` } : {}),
            }}
            onMouseEnter={cancelClose}
            onMouseLeave={scheduleClose}
          >
            {fixed && (
              <span className="rr-chat-mention-tip-art">
                <AgentArt id={fixed.id} size={20} />
              </span>
            )}
            <span className="rr-chat-mention-tip-body">
              <strong>@{agent.name}</strong>
              {agent.role && <span className="rr-chat-mention-tip-role">{agent.role}</span>}
            </span>
          </div>,
          document.body,
        )}
    </>
  )
}

export function ChatMessageActions({
  children,
  alwaysVisible = false,
  align = "start",
  className,
}: {
  children: ReactNode
  alwaysVisible?: boolean
  align?: "start" | "end"
  className?: string
}) {
  return (
    <div
      className={`rr-chat-actions${align === "end" ? " rr-chat-actions--user" : ""}${className ? ` ${className}` : ""}`}
      data-visible={alwaysVisible ? "true" : undefined}
    >
      {children}
    </div>
  )
}

export function ChatReactionPicker({
  current,
  onSelect,
  anchorRef,
  onClose,
}: {
  current?: string
  onSelect: (emoji: string) => void
  anchorRef?: RefObject<HTMLElement | null>
  onClose?: () => void
}) {
  const pickerRef = useRef<HTMLDivElement>(null)
  const [coords, setCoords] = useState<FloatingPopoverPosition | null>(null)
  const usePortal = anchorRef !== undefined

  const reposition = useCallback(() => {
    const anchorEl = anchorRef?.current
    if (!anchorEl) return
    const rect = anchorEl.getBoundingClientRect()
    const pop = pickerRef.current
    const width = pop?.offsetWidth || 148
    const height = pop?.offsetHeight || 40
    setCoords(
      computeFloatingPopoverPosition(
        { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width },
        { width, height },
        { width: window.innerWidth, height: window.innerHeight },
        { gap: 6, gutter: 8, minAbove: 56, align: "end" },
      ),
    )
  }, [anchorRef])

  useLayoutEffect(() => {
    if (!usePortal) return
    reposition()
    const frame = window.requestAnimationFrame(reposition)
    const onResizeOrScroll = () => reposition()
    window.addEventListener("resize", onResizeOrScroll)
    window.addEventListener("scroll", onResizeOrScroll, true)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener("resize", onResizeOrScroll)
      window.removeEventListener("scroll", onResizeOrScroll, true)
    }
  }, [usePortal, reposition])

  useEffect(() => {
    if (!usePortal || !onClose) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null
      if (!pickerRef.current?.contains(target) && !anchorRef?.current?.contains(target)) {
        onClose()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    document.addEventListener("mousedown", onPointerDown)
    return () => {
      window.removeEventListener("keydown", onKeyDown)
      document.removeEventListener("mousedown", onPointerDown)
    }
  }, [usePortal, onClose, anchorRef])

  const content = (
    <div
      ref={pickerRef}
      className={`rr-chat-picker picker${usePortal ? " rr-chat-picker--portal" : ""}`}
      data-placement={coords?.placement}
      role="group"
      aria-label="Choose a reaction"
      style={
        usePortal && coords
          ? {
              position: "fixed",
              zIndex: 70,
              left: `${coords.left}px`,
              ...(coords.top !== undefined ? { top: `${coords.top}px` } : {}),
              ...(coords.bottom !== undefined ? { bottom: `${coords.bottom}px` } : {}),
            }
          : undefined
      }
    >
      {CHAT_REACTIONS.map((emoji) => (
        <button
          key={emoji}
          type="button"
          aria-label={`React ${emoji}`}
          aria-pressed={current === emoji}
          onClick={() => onSelect(current === emoji ? "" : emoji)}
        >
          {emoji}
        </button>
      ))}
    </div>
  )

  if (usePortal) {
    if (!coords || typeof document === "undefined") return null
    return createPortal(content, document.body)
  }

  return content
}

export function ChatReactionBadge({
  emoji,
  onToggle,
}: {
  emoji: string
  onToggle: () => void
}) {
  return (
    <div className="rr-chat-reaction-wrap">
      <button
        type="button"
        className="rr-chat-reaction-badge reaction"
        aria-label={`Remove reaction ${emoji}`}
        title="Click to remove reaction"
        onClick={onToggle}
      >
        <span>{emoji}</span>
      </button>
    </div>
  )
}

export function ChatInlineConfirm({
  label = "Remove?",
  confirmLabel = "Remove",
  cancelLabel = "Cancel",
  onConfirm,
  onCancel,
}: {
  label?: string
  confirmLabel?: string
  cancelLabel?: string
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <span className="rr-chat-inline-confirm" role="group" aria-label={label}>
      <span className="rr-chat-inline-confirm-label">{label}</span>
      <button type="button" className="rr-chat-inline-confirm-yes" onClick={onConfirm}>
        {confirmLabel}
      </button>
      <button type="button" className="rr-chat-inline-confirm-no" onClick={onCancel}>
        {cancelLabel}
      </button>
    </span>
  )
}

export function ChatScrollToBottom({
  visible,
  hasUnread = false,
  onClick,
}: {
  visible: boolean
  hasUnread?: boolean
  onClick: () => void
}) {
  if (!visible) return null
  return (
    <button
      type="button"
      className="rr-chat-scroll-btn"
      aria-label={hasUnread ? "Jump to latest reply" : "Scroll to bottom"}
      onClick={onClick}
    >
      {hasUnread && <span className="rr-chat-scroll-dot" aria-hidden="true" />}
      <ArrowDown size={15} aria-hidden="true" />
      {hasUnread && <span>New reply</span>}
    </button>
  )
}
