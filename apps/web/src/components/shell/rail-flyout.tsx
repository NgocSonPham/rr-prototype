"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { IS_RELEASE } from "../../lib/release"
import { cn } from "../../lib/utils"

export type RailFlyoutItem = {
  id: string
  label: string
  href?: string
  onClick?: (e: React.MouseEvent) => void
  icon?: React.ElementType
  avatar?: React.ReactNode
  pill?: string
  badge?: number
  active?: boolean
  testId?: string
}

export type RailFlyoutAction = {
  label: string
  href?: string
  onClick?: (e: React.MouseEvent) => void
}

export type RailFlyoutProps = {
  label: string
  mode?: "label" | "group"
  icon?: React.ElementType
  triggerContent?: React.ReactNode
  href?: string
  onClick?: (e: React.MouseEvent) => void
  active?: boolean
  badge?: number
  badgeTone?: "danger" | "muted"
  dot?: boolean
  hasSubmenu?: boolean
  outlined?: boolean
  soon?: boolean
  testId?: string
  /** For mode="group": optional header text (defaults to `label`). */
  header?: string
  /** For mode="group": optional count pill next to header. */
  count?: number
  /** For mode="group": optional quick action link/button in header (e.g. "View all →" or "+ New chat"). */
  headerAction?: RailFlyoutAction
  /** For mode="group": clickable rows inside the floating menu. */
  items?: readonly RailFlyoutItem[]
  /** Optional empty message when items is empty in group mode. */
  emptyText?: string
}

const VIEWPORT_GUTTER = 8
const OFFSET_X = 14
const CLOSE_GRACE_MS = 130

export function clampFlyoutPosition(
  anchor: { right: number; top: number; height: number },
  flyout: { width: number; height: number },
  viewport: { width: number; height: number },
  mode: "label" | "group",
): { left: number; top: number; maxHeight: number } {
  const maxHeight = Math.max(120, viewport.height - VIEWPORT_GUTTER * 2)
  const effectiveHeight = Math.min(flyout.height, maxHeight)
  const desiredLeft = anchor.right + OFFSET_X
  const maxLeft = Math.max(VIEWPORT_GUTTER, viewport.width - flyout.width - VIEWPORT_GUTTER)
  const left = Math.max(VIEWPORT_GUTTER, Math.min(desiredLeft, maxLeft))

  const rawTop =
    mode === "label"
      ? anchor.top + anchor.height / 2 - effectiveHeight / 2
      : anchor.top - 4
  const maxTop = Math.max(VIEWPORT_GUTTER, viewport.height - effectiveHeight - VIEWPORT_GUTTER)
  const top = Math.max(VIEWPORT_GUTTER, Math.min(rawTop, maxTop))

  return { left, top, maxHeight }
}

export function RailFlyout({
  label,
  mode = "label",
  icon: Icon,
  triggerContent,
  href,
  onClick,
  active = false,
  badge,
  badgeTone = "danger",
  dot = false,
  hasSubmenu = false,
  outlined = false,
  soon = false,
  testId,
  header,
  count,
  headerAction,
  items = [],
  emptyText,
}: RailFlyoutProps) {
  const triggerRef = React.useRef<HTMLElement>(null)
  const popupRef = React.useRef<HTMLDivElement>(null)
  const closeTimer = React.useRef<number | null>(null)
  const suppressFocusOpen = React.useRef(false)
  const [open, setOpen] = React.useState(false)
  const [coords, setCoords] = React.useState<{ left: number; top: number; maxHeight: number }>({
    left: -9999,
    top: -9999,
    maxHeight: 420,
  })

  const cancelClose = React.useCallback(() => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current)
      closeTimer.current = null
    }
  }, [])

  const scheduleClose = React.useCallback(() => {
    cancelClose()
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null
      setOpen(false)
    }, CLOSE_GRACE_MS)
  }, [cancelClose])

  const openNow = React.useCallback(() => {
    cancelClose()
    setOpen(true)
  }, [cancelClose])

  const closeImmediately = React.useCallback(() => {
    cancelClose()
    setOpen(false)
  }, [cancelClose])

  const reposition = React.useCallback(() => {
    const anchor = triggerRef.current
    if (!anchor) return
    const rect = anchor.getBoundingClientRect()
    const popup = popupRef.current
    const estimatedWidth = popup?.offsetWidth || (mode === "group" ? 244 : 160)
    const estimatedHeight = popup?.offsetHeight || (mode === "group" ? Math.min(360, 48 + items.length * 36) : 34)
    setCoords(
      clampFlyoutPosition(
        { right: rect.right, top: rect.top, height: rect.height },
        { width: estimatedWidth, height: estimatedHeight },
        { width: window.innerWidth, height: window.innerHeight },
        mode,
      ),
    )
  }, [items.length, mode])

  React.useLayoutEffect(() => {
    if (!open) return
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
  }, [open, reposition])

  React.useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault()
        suppressFocusOpen.current = true
        closeImmediately()
        triggerRef.current?.focus()
      }
    }
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null
      if (!triggerRef.current?.contains(target) && !popupRef.current?.contains(target)) {
        closeImmediately()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    document.addEventListener("mousedown", onPointerDown)
    return () => {
      window.removeEventListener("keydown", onKeyDown)
      document.removeEventListener("mousedown", onPointerDown)
    }
  }, [open, closeImmediately])

  React.useEffect(() => () => cancelClose(), [cancelClose])

  const handleBlur = (e: React.FocusEvent) => {
    const next = e.relatedTarget as Node | null
    if (next && (triggerRef.current?.contains(next) || popupRef.current?.contains(next))) {
      return
    }
    scheduleClose()
  }

  const triggerClass = cn(
    "relative grid size-10 shrink-0 place-items-center rounded-lg transition-colors",
    "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary",
    soon
      ? "cursor-not-allowed text-faint"
      : active
        ? IS_RELEASE
          ? "bg-accent text-foreground"
          : "bg-[#fce8eb] text-primary"
        : "text-muted-foreground hover:bg-accent hover:text-foreground",
    outlined && "border border-border-strong text-foreground",
  )

  const showDot = dot || (badge !== undefined && badge > 0)

  const inner = (
    <>
      {triggerContent ?? (Icon ? <Icon className="size-[18px]" aria-hidden="true" /> : null)}
      {showDot && (
        <span
          aria-hidden="true"
          className="absolute top-1.5 right-1.5 size-2 rounded-full bg-primary ring-2 ring-card"
        />
      )}
      {hasSubmenu && !showDot && (
        <span
          aria-hidden="true"
          className="absolute right-1 bottom-1 size-1.5 rounded-full bg-faint/60"
        />
      )}
    </>
  )

  const commonHandlers = {
    onMouseEnter: openNow,
    onMouseLeave: scheduleClose,
    onFocus: () => {
      if (suppressFocusOpen.current) {
        suppressFocusOpen.current = false
        return
      }
      openNow()
    },
    onBlur: handleBlur,
  }

  const popup =
    open && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={popupRef}
            data-testid={testId ? `${testId}-flyout` : "rail-flyout"}
            role={mode === "group" ? "menu" : "tooltip"}
            aria-label={header ?? label}
            onMouseEnter={cancelClose}
            onMouseLeave={scheduleClose}
            onBlur={handleBlur}
            style={{
              position: "fixed",
              left: coords.left,
              top: coords.top,
              maxHeight: coords.maxHeight,
              zIndex: 60,
            }}
            className={cn(
              mode === "group"
                ? "min-w-[228px] max-w-[272px] overflow-y-auto rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-lg"
                : "pointer-events-none flex items-center gap-2 rounded-lg border border-border bg-popover px-2.5 py-1.5 text-[12.5px] font-medium whitespace-nowrap text-popover-foreground shadow-md",
            )}
          >
            {/* Invisible hover bridge between rail button and floating popup */}
            {mode === "group" && <span aria-hidden="true" className="absolute top-0 bottom-0 -left-4 w-4" />}

            {mode === "label" ? (
              <>
                <span>{soon ? `${label} · Coming soon` : label}</span>
                {badge !== undefined && badge > 0 && (
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-px text-[11px] font-semibold tabular-nums",
                      badgeTone === "danger" ? "bg-[#fce8eb] text-primary" : "bg-muted text-muted-foreground",
                    )}
                  >
                    {badge}
                  </span>
                )}
              </>
            ) : (
              <div className="flex flex-col gap-0.5">
                <div className="flex items-center justify-between gap-2 px-2 py-1">
                  <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold tracking-wide text-faint uppercase">
                    <span className="truncate">{header ?? label}</span>
                    {count !== undefined && (
                      <span className="rounded-full bg-muted px-1.5 py-px text-[10.5px] font-semibold text-muted-foreground tabular-nums">
                        {count}
                      </span>
                    )}
                  </span>
                  {headerAction &&
                    (headerAction.href ? (
                      <a
                        href={headerAction.href}
                        onClick={(e) => {
                          headerAction.onClick?.(e)
                          closeImmediately()
                        }}
                        className="shrink-0 text-[11.5px] font-medium text-primary hover:underline"
                      >
                        {headerAction.label}
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          headerAction.onClick?.(e)
                          closeImmediately()
                        }}
                        className="shrink-0 text-[11.5px] font-medium text-primary hover:underline"
                      >
                        {headerAction.label}
                      </button>
                    ))}
                </div>

                {items.length === 0 && emptyText ? (
                  <p className="px-2 py-1.5 text-[12px] text-muted-foreground">{emptyText}</p>
                ) : (
                  items.map((item) => {
                    const ItemIcon = item.icon
                    const rowClass = cn(
                      "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] font-medium transition-colors",
                      "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary",
                      item.active
                        ? "bg-[#fce8eb] text-primary"
                        : "text-foreground hover:bg-accent",
                    )
                    const rowContent = (
                      <>
                        {item.avatar ? (
                          <span className="shrink-0 overflow-hidden rounded-full">{item.avatar}</span>
                        ) : ItemIcon ? (
                          <ItemIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        ) : null}
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        {item.pill && (
                          <span className="shrink-0 rounded-full bg-muted px-1.5 py-px text-[10.5px] font-medium text-muted-foreground">
                            {item.pill}
                          </span>
                        )}
                        {item.badge !== undefined && item.badge > 0 && (
                          <span className="shrink-0 rounded-full bg-[#fce8eb] px-1.5 py-px text-[10.5px] font-semibold text-primary tabular-nums">
                            {item.badge}
                          </span>
                        )}
                      </>
                    )
                    if (item.href) {
                      return (
                        <a
                          key={item.id}
                          role="menuitem"
                          href={item.href}
                          data-testid={item.testId}
                          aria-current={item.active ? "page" : undefined}
                          onClick={(e) => {
                            item.onClick?.(e)
                            closeImmediately()
                          }}
                          className={rowClass}
                        >
                          {rowContent}
                        </a>
                      )
                    }
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitem"
                        data-testid={item.testId}
                        aria-current={item.active ? "page" : undefined}
                        onClick={(e) => {
                          item.onClick?.(e)
                          closeImmediately()
                        }}
                        className={rowClass}
                      >
                        {rowContent}
                      </button>
                    )
                  })
                )}
              </div>
            )}
          </div>,
          document.body,
        )
      : null

  return (
    <>
      {href ? (
        <a
          ref={triggerRef as React.RefObject<HTMLAnchorElement>}
          href={href}
          aria-label={label}
          aria-current={active ? "page" : undefined}
          aria-haspopup={mode === "group" ? "menu" : undefined}
          aria-expanded={mode === "group" ? open : undefined}
          data-testid={testId}
          className={triggerClass}
          onClick={(e) => {
            onClick?.(e)
            closeImmediately()
          }}
          {...commonHandlers}
        >
          {inner}
        </a>
      ) : (
        <button
          ref={triggerRef as React.RefObject<HTMLButtonElement>}
          type="button"
          disabled={soon}
          aria-label={label}
          aria-current={active ? "page" : undefined}
          aria-haspopup={mode === "group" ? "menu" : undefined}
          aria-expanded={mode === "group" ? open : undefined}
          data-testid={testId}
          className={triggerClass}
          onClick={(e) => {
            if (soon) return
            if (onClick) {
              onClick(e)
              closeImmediately()
            } else if (mode === "group") {
              setOpen((v) => !v)
            }
          }}
          {...commonHandlers}
        >
          {inner}
        </button>
      )}
      {popup}
    </>
  )
}
