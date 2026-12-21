"use client"

import * as React from "react"
import { cn } from "../../lib/utils"

export type PageHeaderTabItem = {
  id: string
  label: React.ReactNode
  count?: number
  testId?: string
  /** Optional accessible name when the visible label is shortened. */
  ariaLabel?: string
}

export function PageHeaderTab({
  tab,
  active,
  onSelect,
}: {
  tab: PageHeaderTabItem
  active: boolean
  onSelect?: (id: string) => void
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      aria-label={tab.ariaLabel}
      data-testid={tab.testId}
      onClick={() => onSelect?.(tab.id)}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 pb-2 text-[12.5px] whitespace-nowrap transition-colors outline-none focus:outline-none focus-visible:text-foreground",
        active
          ? "border-primary font-semibold text-foreground"
          : "border-transparent font-medium text-muted-foreground hover:text-foreground",
      )}
    >
      <span>{tab.label}</span>
      {typeof tab.count === "number" ? (
        <span className="text-[10.5px] text-muted-foreground tabular-nums">{tab.count}</span>
      ) : null}
    </button>
  )
}

/** Canonical page header title typography shared across every screen. */
export const PAGE_HEADER_TITLE_CLASS =
  "truncate text-[18px] font-semibold tracking-tight text-foreground"

/**
 * Canonical full-width flush page header shared by every screen:
 * Row 1 — icon chip + semibold page title + optional scope badge, with actions on the right.
 * Row 2 — clean underline tabs on the left, compact inline controls on the right.
 * Deliberately has no verbose sub-header paragraph.
 */
export function PageHeader({
  title,
  titleId,
  titleAriaLabel,
  icon,
  iconClassName,
  badge,
  badgeTestId,
  actions,
  tabs,
  activeTab,
  onTabChange,
  tablistLabel = "Page sections",
  controls,
  notice,
  summary,
  className,
  testId,
}: {
  title: React.ReactNode
  titleId?: string
  titleAriaLabel?: string
  icon?: React.ReactNode
  iconClassName?: string
  badge?: React.ReactNode
  badgeTestId?: string
  actions?: React.ReactNode
  tabs?: readonly PageHeaderTabItem[]
  activeTab?: string
  onTabChange?: (id: string) => void
  tablistLabel?: string
  controls?: React.ReactNode
  notice?: React.ReactNode
  /** Optional screen-reader-only summary line (keeps DOM semantic without visual clutter). */
  summary?: string
  className?: string
  testId?: string
}) {
  const hasTabs = Boolean(tabs && tabs.length > 0)
  const hasRow2 = hasTabs || Boolean(controls)

  return (
    <div
      data-testid={testId}
      className={cn(
        "w-full shrink-0 border-b border-border bg-card px-4 sm:px-6 pt-3",
        hasRow2 ? "pb-0" : "pb-3",
        className,
      )}
    >
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          {icon ? (
            <span
              className={cn(
                "grid size-[30px] shrink-0 place-items-center rounded-lg bg-primary/10 text-primary",
                iconClassName,
              )}
            >
              {icon}
            </span>
          ) : null}
          <h1
            id={titleId}
            aria-label={titleAriaLabel}
            className={PAGE_HEADER_TITLE_CLASS}
          >
            {title}
          </h1>
          {badge ? (
            <span
              data-testid={badgeTestId}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border-strong/80 bg-muted/60 px-2.5 py-0.5 text-[11.5px] font-medium text-foreground/85"
            >
              {badge}
            </span>
          ) : null}
          {summary ? <span className="sr-only">{summary}</span> : null}
        </div>
        {actions ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
        ) : null}
      </div>

      {notice ? <div className="mt-2">{notice}</div> : null}

      {hasRow2 ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          {hasTabs ? (
            <div
              role="tablist"
              aria-label={tablistLabel}
              className="flex min-w-0 flex-wrap items-center gap-4"
            >
              {tabs!.map((tab) => (
                <PageHeaderTab
                  key={tab.id}
                  tab={tab}
                  active={activeTab === tab.id}
                  onSelect={onTabChange}
                />
              ))}
            </div>
          ) : (
            <div />
          )}
          {controls ? (
            <div className="flex flex-wrap items-center gap-1.5 pb-1.5">{controls}</div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
