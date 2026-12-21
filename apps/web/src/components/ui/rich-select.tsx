"use client"

/**
 * Canonical App-Wide Custom Select Component (`RichSelect`).
 *
 * APP RULE: Do not render native `<select>` elements anywhere in product UI.
 * Always use `RichSelect` so every dropdown across the app renders a consistent
 * portaled, viewport-clamped popover with avatars, icons, status dots, badges,
 * and secondary descriptions.
 */

import * as React from "react"
import { createPortal } from "react-dom"
import { Check, ChevronDown, Search } from "lucide-react"
import { cn } from "../../lib/utils"

export interface RichSelectOption<T extends string = string> {
  value: T
  label: string
  description?: string
  badge?: string
  badgeClassName?: string
  avatar?: React.ReactNode
  icon?: React.ReactNode
  dotClassName?: string
  keywords?: string
  disabled?: boolean
}

export interface RichSelectProps<T extends string = string> {
  value: T
  onChange: (value: T) => void
  options: readonly RichSelectOption<T>[]
  placeholder?: string
  ariaLabel?: string
  id?: string
  testId?: string
  size?: "xs" | "sm" | "md"
  searchable?: boolean
  searchPlaceholder?: string
  emptyText?: string
  disabled?: boolean
  className?: string
  menuClassName?: string
  minMenuWidth?: number
  align?: "left" | "right"
}

interface MenuPosition {
  top: number
  left: number
  width: number
  maxHeight: number
  placement: "bottom" | "top"
}

const SIZE_CLASSES: Record<NonNullable<RichSelectProps["size"]>, string> = {
  xs: "h-7 px-2 text-[11.5px] rounded-md",
  sm: "h-8 px-2.5 text-[12px] rounded-lg",
  md: "h-9 px-3 text-[13px] rounded-lg",
}

function computeMenuPosition(
  triggerRect: DOMRect,
  minMenuWidth: number,
  align: "left" | "right",
): MenuPosition {
  const margin = 8
  const gap = 6
  const vw = window.innerWidth
  const vh = window.innerHeight
  const width = Math.min(Math.max(triggerRect.width, minMenuWidth), vw - margin * 2)

  let left = align === "right" ? triggerRect.right - width : triggerRect.left
  if (left + width > vw - margin) left = vw - margin - width
  if (left < margin) left = margin

  const spaceBelow = vh - triggerRect.bottom - gap - margin
  const spaceAbove = triggerRect.top - gap - margin
  const preferredMax = 300

  if (spaceBelow >= 200 || spaceBelow >= spaceAbove) {
    return {
      top: triggerRect.bottom + gap,
      left,
      width,
      maxHeight: Math.max(140, Math.min(preferredMax, spaceBelow)),
      placement: "bottom",
    }
  }

  const maxHeight = Math.max(140, Math.min(preferredMax, spaceAbove))
  return {
    top: Math.max(margin, triggerRect.top - gap - maxHeight),
    left,
    width,
    maxHeight,
    placement: "top",
  }
}

export function RichSelect<T extends string = string>({
  value,
  onChange,
  options,
  placeholder = "Select…",
  ariaLabel,
  id,
  testId,
  size = "sm",
  searchable,
  searchPlaceholder = "Search options…",
  emptyText = "No matching options",
  disabled = false,
  className = "",
  menuClassName = "",
  minMenuWidth = 220,
  align = "left",
}: RichSelectProps<T>) {
  const [open, setOpen] = React.useState(false)
  const [query, setQuery] = React.useState("")
  const [highlightedIndex, setHighlightedIndex] = React.useState(-1)
  const [menuPos, setMenuPos] = React.useState<MenuPosition | null>(null)

  const triggerRef = React.useRef<HTMLButtonElement | null>(null)
  const menuRef = React.useRef<HTMLDivElement | null>(null)
  const searchRef = React.useRef<HTMLInputElement | null>(null)

  const selected = React.useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  )

  const showSearch = searchable ?? options.length >= 8

  const filteredOptions = React.useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return options
    return options.filter((opt) =>
      [opt.label, opt.description ?? "", opt.badge ?? "", opt.keywords ?? "", opt.value]
        .some((field) => field.toLowerCase().includes(q)),
    )
  }, [options, query])

  const updatePosition = React.useCallback(() => {
    const el = triggerRef.current
    if (!el || typeof window === "undefined") return
    setMenuPos(computeMenuPosition(el.getBoundingClientRect(), minMenuWidth, align))
  }, [minMenuWidth, align])

  const closeMenu = React.useCallback(() => {
    setOpen(false)
    setQuery("")
  }, [])

  const openMenu = React.useCallback(() => {
    setQuery("")
    const activeIdx = options.findIndex((o) => o.value === value && !o.disabled)
    setHighlightedIndex(activeIdx >= 0 ? activeIdx : 0)
    setOpen(true)
  }, [options, value])

  React.useEffect(() => {
    if (!open) return
    const frameId = requestAnimationFrame(() => {
      updatePosition()
      if (showSearch) searchRef.current?.focus()
    })

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (!target) return
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return
      }
      closeMenu()
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault()
        closeMenu()
        triggerRef.current?.focus()
      }
    }

    const handleResizeOrScroll = (event: Event) => {
      if (event.type === "scroll" && menuRef.current?.contains(event.target as Node)) {
        return
      }
      updatePosition()
    }

    document.addEventListener("pointerdown", handlePointerDown)
    document.addEventListener("keydown", handleKeyDown)
    window.addEventListener("resize", handleResizeOrScroll)
    window.addEventListener("scroll", handleResizeOrScroll, true)

    return () => {
      cancelAnimationFrame(frameId)
      document.removeEventListener("pointerdown", handlePointerDown)
      document.removeEventListener("keydown", handleKeyDown)
      window.removeEventListener("resize", handleResizeOrScroll)
      window.removeEventListener("scroll", handleResizeOrScroll, true)
    }
  }, [open, showSearch, updatePosition, closeMenu])

  const selectOption = (opt: RichSelectOption<T>) => {
    if (opt.disabled) return
    onChange(opt.value)
    closeMenu()
    triggerRef.current?.focus()
  }

  const moveHighlight = (delta: 1 | -1) => {
    if (filteredOptions.length === 0) return
    let next = highlightedIndex
    for (let step = 0; step < filteredOptions.length; step++) {
      next = (next + delta + filteredOptions.length) % filteredOptions.length
      if (!filteredOptions[next]?.disabled) {
        setHighlightedIndex(next)
        return
      }
    }
  }

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault()
      if (!open) {
        openMenu()
      } else {
        moveHighlight(event.key === "ArrowDown" ? 1 : -1)
      }
    } else if (event.key === "Enter" || event.key === " ") {
      if (open && highlightedIndex >= 0 && filteredOptions[highlightedIndex]) {
        event.preventDefault()
        selectOption(filteredOptions[highlightedIndex])
      }
    }
  }

  const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault()
      moveHighlight(1)
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      moveHighlight(-1)
    } else if (event.key === "Enter") {
      if (highlightedIndex >= 0 && filteredOptions[highlightedIndex]) {
        event.preventDefault()
        selectOption(filteredOptions[highlightedIndex])
      }
    }
  }

  const renderLeading = (opt: RichSelectOption<T>, compact = false) => {
    if (opt.avatar) {
      return <span className="shrink-0">{opt.avatar}</span>
    }
    if (opt.icon) {
      return (
        <span
          className={`grid shrink-0 place-items-center text-muted-foreground ${
            compact ? "size-4" : "size-5 rounded-md bg-muted/70"
          }`}
          aria-hidden="true"
        >
          {opt.icon}
        </span>
      )
    }
    if (opt.dotClassName) {
      return (
        <span
          className={`size-2 shrink-0 rounded-full ${opt.dotClassName}`}
          aria-hidden="true"
        />
      )
    }
    return null
  }

  const menuNode =
    open && menuPos && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-label={ariaLabel ?? placeholder}
            data-testid={testId ? `${testId}-menu` : undefined}
            style={{
              position: "fixed",
              top: menuPos.top,
              left: menuPos.left,
              width: menuPos.width,
              maxHeight: menuPos.maxHeight,
              zIndex: 110,
            }}
            className={`flex flex-col overflow-hidden rounded-xl border border-border-strong/90 bg-card text-foreground shadow-xl ring-1 ring-black/5 ${menuClassName}`}
          >
            {showSearch ? (
              <div className="shrink-0 border-b border-border/75 p-2">
                <div className="relative flex items-center">
                  <Search
                    className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <input
                    ref={searchRef}
                    type="text"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value)
                      setHighlightedIndex(0)
                    }}
                    onKeyDown={handleSearchKeyDown}
                    placeholder={searchPlaceholder}
                    className="h-7 w-full rounded-md border border-border/80 bg-background pr-2 pl-7 text-[11.5px] text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:outline-none"
                  />
                </div>
              </div>
            ) : null}

            <div className="min-h-0 flex-1 overflow-y-auto p-1">
              {filteredOptions.length === 0 ? (
                <p className="px-3 py-4 text-center text-[11.5px] text-muted-foreground">
                  {emptyText}
                </p>
              ) : (
                filteredOptions.map((opt, index) => {
                  const isSelected = opt.value === value
                  const isHighlighted = index === highlightedIndex
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={opt.disabled}
                      data-testid={testId ? `${testId}-option-${opt.value}` : undefined}
                      onMouseEnter={() => setHighlightedIndex(index)}
                      onClick={() => selectOption(opt)}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                        opt.disabled
                          ? "cursor-not-allowed opacity-45"
                          : "cursor-pointer"
                      } ${
                        isSelected
                          ? "bg-primary/[0.07] text-foreground"
                          : isHighlighted
                            ? "bg-muted/75 text-foreground"
                            : "text-foreground hover:bg-muted/60"
                      }`}
                    >
                      {renderLeading(opt, false)}
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate text-[12px] font-medium leading-tight text-foreground">
                            {opt.label}
                          </span>
                          {opt.badge ? (
                            <span
                              className={`shrink-0 rounded-full border px-1.5 py-px text-[9.5px] font-medium leading-tight ${
                                opt.badgeClassName ??
                                "border-border bg-muted/70 text-muted-foreground"
                              }`}
                            >
                              {opt.badge}
                            </span>
                          ) : null}
                        </span>
                        {opt.description ? (
                          <span className="mt-0.5 block truncate text-[10.5px] leading-snug text-muted-foreground">
                            {opt.description}
                          </span>
                        ) : null}
                      </span>
                      <span className="flex size-4 shrink-0 items-center justify-center">
                        {isSelected ? (
                          <Check className="size-3.5 text-primary" strokeWidth={2.2} aria-hidden="true" />
                        ) : null}
                      </span>
                    </button>
                  )
                })
              )}
            </div>
          </div>,
          document.body,
        )
      : null

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        data-testid={testId}
        onClick={() => {
          if (disabled) return
          if (open) closeMenu()
          else openMenu()
        }}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          "inline-flex w-full min-w-0 items-center justify-between gap-2 border border-border-strong/80 bg-card font-medium text-foreground shadow-2xs outline-none transition-colors hover:border-border-strong focus-visible:border-primary/60 disabled:cursor-not-allowed disabled:opacity-55",
          open && "border-primary/60 ring-2 ring-primary/15",
          SIZE_CLASSES[size],
          className,
        )}
      >
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          {selected ? (
            <>
              {renderLeading(selected, true)}
              <span className="truncate">{selected.label}</span>
              {selected.badge ? (
                <span
                  className={`shrink-0 rounded-full border px-1.5 py-px text-[9.5px] font-medium leading-tight ${
                    selected.badgeClassName ??
                    "border-border bg-muted/70 text-muted-foreground"
                  }`}
                >
                  {selected.badge}
                </span>
              ) : null}
            </>
          ) : (
            <span className="truncate text-muted-foreground">{placeholder}</span>
          )}
        </span>
        <ChevronDown
          className={`size-3.5 shrink-0 text-muted-foreground transition-transform ${
            open ? "rotate-180 text-foreground" : ""
          }`}
          strokeWidth={1.8}
          aria-hidden="true"
        />
      </button>
      {menuNode}
    </>
  )
}
