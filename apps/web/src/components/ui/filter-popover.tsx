"use client"

// One filter control for every list (owner 12/2026: "Filter component shared").
// A filter icon button beside the search with a badge of how many filters are
// on; a popover with sections; Clear; and the active filters as removable
// chips on one line under the search. Fully controlled: each section holds its
// own value and onChange, so the list keeps its filter state where it wants.
//
// <FilterPopover label="Filter chats" summary="Showing all chats" onClear={…} sections={[…]} />
// <FilterChips sections={[…same sections…]} />
//
// Sections (all have `id` and `label`, the heading):
// - type "single": a grid of chips, one chosen, each with an optional count.
//     options, value, onChange(value), defaultValue (the "off" value, default ""), columns (1 or 2, default 2)
// - type "select": a native select with an "all" first option ("" = off).
//     options, value, onChange(value), allLabel ("All websites")
// - type "multi": a list of checkable options (tags, categories); [] = off.
//     options, value (string[]), onChange(values), emptyLabel (shown when there are no options)
// Options are { value, label, count? }: count is shown at the end of a chip or row
// (a number, or text such as "–" while it loads; omit it to show nothing).
//
// `activeFilterCount(sections)` and `activeFilterChips(sections)` are the pure
// rules (filter-state.ts, unit-tested in filter-state.test.ts).

import * as React from "react"
import { CheckIcon, ListFilterIcon, XIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { activeFilterChips, activeFilterCount, type FilterSection } from "./filter-state"
import { RichSelect } from "./rich-select"

export { activeFilterChips, activeFilterCount, type FilterChip, type FilterOption, type FilterSection } from "./filter-state"

const countClass = "shrink-0 text-[11.5px] tabular-nums"

export function FilterPopover({ sections, onClear, label = "Filters", summary = "No filters on", align = "end" }: {
  sections: FilterSection[]
  /** Turn every section off. */
  onClear: () => void
  /** The popover's accessible name, e.g. "Filter chats". */
  label?: string
  /** The footer text when nothing is on, e.g. "Showing all chats". */
  summary?: string
  align?: "start" | "end"
}) {
  const active = activeFilterCount(sections)
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={active ? `Filters, ${active} on` : "Filters"}
          className={cn(
            "relative grid size-9 shrink-0 place-items-center rounded-[10px] border bg-card text-muted-foreground hover:border-border-strong hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary data-[state=open]:border-primary data-[state=open]:text-primary",
            active > 0 && "border-primary text-primary",
          )}
        >
          <ListFilterIcon className="size-4" aria-hidden />
          {active > 0 && (
            <span aria-hidden className="absolute -top-1.5 -right-1.5 grid size-[18px] place-items-center rounded-full bg-primary text-[10.5px] font-semibold text-white tabular-nums">{active}</span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align={align} className="w-[min(372px,calc(100vw-24px))] p-0" aria-label={label}>
        <div className="flex max-h-[min(70vh,560px)] flex-col gap-3 overflow-y-auto p-3 [scrollbar-width:thin]">
          {sections.map((section) => <Section key={section.id} section={section} />)}
        </div>
        <div className="flex items-center justify-between border-t px-3 py-2">
          <span className="text-[12px] text-muted-foreground">{active ? `${active} ${active === 1 ? "filter" : "filters"} on` : summary}</span>
          <button type="button" disabled={!active} onClick={onClear}
            className="h-8 rounded-lg border bg-card px-3 text-[13px] font-medium hover:bg-accent focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50">Clear</button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

function Section({ section }: { section: FilterSection }) {
  if (section.type === "select") {
    return (
      <div className="flex flex-col gap-1">
        <span className="text-[12px] font-semibold text-muted-foreground">{section.label}</span>
        <RichSelect
          ariaLabel={section.label}
          size="md"
          value={section.value}
          onChange={(nextValue) => section.onChange(nextValue)}
          options={[
            { value: "", label: section.allLabel },
            ...section.options.map((option) => ({
              value: option.value,
              label: option.label,
              badge:
                option.count !== undefined && option.count !== ""
                  ? String(option.count)
                  : undefined,
            })),
          ]}
        />
      </div>
    )
  }
  if (section.type === "single") {
    return (
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className="mb-1.5 text-[12px] font-semibold text-muted-foreground">{section.label}</legend>
        <div className={cn("grid gap-1", section.columns === 1 ? "grid-cols-1" : "grid-cols-2")}>
          {section.options.map((option) => {
            const on = option.value === section.value
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={on}
                onClick={() => section.onChange(option.value)}
                className={cn(
                  "flex min-h-8 min-w-0 items-center justify-between gap-1.5 rounded-lg border px-2 py-1 text-left text-[12.5px] leading-tight font-medium focus-visible:outline-2 focus-visible:outline-primary",
                  on ? "border-primary bg-primary-soft text-primary" : "border-transparent text-muted-foreground hover:bg-accent hover:text-foreground",
                )}
              >
                {/* Long labels ("Answered by assistant") wrap instead of being cut off. */}
                <span className="min-w-0 break-words">{option.label}</span>
                {option.count !== undefined && <span className={countClass}>{option.count}</span>}
              </button>
            )
          })}
        </div>
      </fieldset>
    )
  }
  const chosen = new Set(section.value)
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="mb-1.5 text-[12px] font-semibold text-muted-foreground">{section.label}</legend>
      {section.options.length === 0 ? (
        <p className="m-0 text-[12.5px] text-muted-foreground">{section.emptyLabel ?? "Nothing to choose yet."}</p>
      ) : (
        <ul className="m-0 flex max-h-48 list-none flex-col gap-0.5 overflow-y-auto p-0 [scrollbar-width:thin]">
          {section.options.map((option) => {
            const on = chosen.has(option.value)
            return (
              <li key={option.value}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => section.onChange(on ? section.value.filter((value) => value !== option.value) : [...section.value, option.value])}
                  className={cn(
                    "flex h-8 w-full min-w-0 items-center gap-2 rounded-lg px-2 text-left text-[12.5px] font-medium focus-visible:outline-2 focus-visible:outline-primary",
                    on ? "bg-primary-soft text-primary" : "text-foreground hover:bg-accent",
                  )}
                >
                  <span aria-hidden className={cn("grid size-4 shrink-0 place-items-center rounded border", on ? "border-primary bg-primary text-white" : "border-border-strong")}>
                    {on && <CheckIcon className="size-3" />}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{option.label}</span>
                  {option.count !== undefined && <span className={cn(countClass, "text-muted-foreground")}>{option.count}</span>}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </fieldset>
  )
}

/** The active filters as removable chips on one line; ones that don't fit stay counted on the button. */
export function FilterChips({ sections }: { sections: FilterSection[] }) {
  const chips = activeFilterChips(sections)
  if (!chips.length) return null
  return (
    <ul aria-label="Active filters" className="m-0 flex h-7 min-w-0 list-none items-center gap-1.5 overflow-hidden p-0">
      {chips.map((chip) => (
        <li key={chip.key} className="min-w-0 shrink">
          <button
            type="button"
            onClick={chip.remove}
            aria-label={`Remove filter ${chip.label}`}
            className="flex h-7 max-w-full items-center gap-1 rounded-full border border-primary bg-primary-soft pr-1.5 pl-2.5 text-[12px] font-medium text-primary hover:bg-primary-soft/70 focus-visible:outline-2 focus-visible:outline-primary"
          >
            <span className="min-w-0 truncate">{chip.label}</span>
            <XIcon className="size-3.5 shrink-0" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  )
}
