"use client"

import * as React from "react"
import { ArrowUpRightIcon, PlusIcon } from "lucide-react"
import { cn } from "../../lib/utils"

export function WorkspaceSectionPlaceholder({
  icon: Icon,
  title,
  subtitle,
  scopeLabel,
  ctaLabel,
  onCtaClick,
  secondaryLabel,
  onSecondaryClick,
  tabs,
  initialTab,
  emptyHeading,
  emptyDetail,
  testId,
}: {
  icon: React.ElementType
  title: string
  subtitle: string
  scopeLabel?: string
  ctaLabel?: string
  onCtaClick?: () => void
  secondaryLabel?: string
  onSecondaryClick?: () => void
  tabs?: readonly { id: string; label: string }[]
  initialTab?: string
  emptyHeading: string
  emptyDetail: string
  testId: string
}) {
  const fallbackTab = initialTab ?? tabs?.[0]?.id ?? "all"
  const [selected, setSelected] = React.useState<{ base: string; id: string } | null>(null)
  const activeTab = selected && selected.base === fallbackTab ? selected.id : fallbackTab
  const setActiveTab = (id: string) => setSelected({ base: fallbackTab, id })

  return (
    <section
      data-testid={testId}
      className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-muted/30"
    >
      {/* Clean 2-Row Buffer-Style Header */}
      <header className="shrink-0 border-b border-border/80 bg-card/95 backdrop-blur-xs">
        <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-3 px-4 pt-4 pb-3 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-foreground">
                  {title}
                </h1>
                {scopeLabel && (
                  <span className="inline-flex items-center rounded-md border border-border-strong/75 bg-muted/50 px-2 py-0.5 text-[11px] font-medium text-foreground/85">
                    {scopeLabel}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[13px] text-foreground/70">{subtitle}</p>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {secondaryLabel && onSecondaryClick && (
                <button
                  type="button"
                  onClick={onSecondaryClick}
                  className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] font-medium text-foreground transition-colors hover:bg-muted"
                >
                  <span>{secondaryLabel}</span>
                  <ArrowUpRightIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
                </button>
              )}
              {ctaLabel && onCtaClick && (
                <button
                  type="button"
                  onClick={onCtaClick}
                  className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3.5 text-[12.5px] font-semibold text-primary-foreground shadow-2xs transition-colors hover:bg-primary-hover"
                >
                  <PlusIcon className="size-4" strokeWidth={2} aria-hidden="true" />
                  <span>{ctaLabel}</span>
                </button>
              )}
            </div>
          </div>

          {tabs && tabs.length > 0 && (
            <div
              role="tablist"
              aria-label={`${title} views`}
              className="-mb-3 flex items-center gap-5 overflow-x-auto"
            >
              {tabs.map((tab) => {
                const active = activeTab === tab.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      "relative inline-flex shrink-0 cursor-pointer items-center pb-3 text-[13px] font-medium whitespace-nowrap outline-none",
                      active
                        ? "text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-primary"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {tab.label}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </header>

      {/* Clean Centered Workspace Canvas */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-8 sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-lg flex-col items-center rounded-2xl border border-dashed border-border-strong bg-card px-6 py-12 text-center shadow-2xs">
          <div className="grid size-11 place-items-center rounded-xl border border-border bg-muted/50 text-foreground/75">
            <Icon className="size-5" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-[15px] font-semibold text-foreground">{emptyHeading}</h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">{emptyDetail}</p>
        </div>
      </div>
    </section>
  )
}
