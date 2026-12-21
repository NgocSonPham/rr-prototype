"use client"

import * as React from "react"
import { Building2Icon, FolderIcon } from "lucide-react"
import { cn } from "../../lib/utils"

export type ResourceScopeOption = {
  id: string
  label: string
  badge?: string
  testId?: string
}

/**
 * Compact segmented scope bar shown at the top of project-scoped Resources & Settings
 * views (`Assets`, `Brand Kit`, `Brain`, `Channels & Connectors`) so users can switch
 * cleanly between `This Project` and `Company Base` without duplicated sidebar links.
 */
export function ResourceScopeBar({
  resourceLabel,
  projectName,
  companyName,
  value,
  onChange,
  options,
}: {
  resourceLabel: string
  projectName: string
  companyName: string
  value: string
  onChange: (next: string) => void
  options?: readonly ResourceScopeOption[]
}) {
  const resolvedOptions: readonly ResourceScopeOption[] = options ?? [
    { id: "project", label: "This Project", testId: "resource-scope-project" },
    { id: "company", label: "Company Base", testId: "resource-scope-company" },
  ]

  return (
    <div
      data-testid="resource-scope-bar"
      className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-border/80 bg-card/95 px-4 py-2 sm:px-6 lg:px-8"
    >
      <div className="flex min-w-0 items-center gap-2 text-[12px] text-muted-foreground">
        <span className="font-medium text-foreground">{resourceLabel}</span>
        <span aria-hidden="true" className="text-border-strong">
          /
        </span>
        <span className="inline-flex min-w-0 items-center gap-1 truncate">
          {value === "company" ? (
            <>
              <Building2Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="truncate">{companyName}</span>
            </>
          ) : (
            <>
              <FolderIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="truncate">{projectName}</span>
            </>
          )}
        </span>
      </div>

      <div
        role="tablist"
        aria-label={`${resourceLabel} scope`}
        className="inline-flex shrink-0 items-center rounded-lg border border-border bg-muted/50 p-0.5"
      >
        {resolvedOptions.map((option) => {
          const active = value === option.id
          return (
            <button
              key={option.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={option.testId ?? `resource-scope-${option.id}`}
              onClick={() => onChange(option.id)}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px] font-medium whitespace-nowrap transition-colors",
                active
                  ? "bg-card text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <span>{option.label}</span>
              {option.badge && (
                <span className="rounded bg-muted px-1 py-px text-[10px] font-semibold text-muted-foreground">
                  {option.badge}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
