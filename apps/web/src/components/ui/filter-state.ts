// The filter popover's pure rules and types (components/ui/filter-popover.tsx
// documents the props). No React, so they are unit-tested on their own.

export type FilterOption = { value: string; label: string; count?: number | string }

type SectionBase = { id: string; label: string; options: FilterOption[] }
export type FilterSection =
  | (SectionBase & { type: "single"; value: string; onChange: (value: string) => void; defaultValue?: string; columns?: 1 | 2 })
  | (SectionBase & { type: "select"; value: string; onChange: (value: string) => void; allLabel: string })
  | (SectionBase & { type: "multi"; value: string[]; onChange: (value: string[]) => void; emptyLabel?: string })

export type FilterChip = { key: string; label: string; remove: () => void }

function isOn(section: FilterSection): boolean {
  if (section.type === "multi") return section.value.length > 0
  return section.value !== (section.type === "single" ? section.defaultValue ?? "" : "")
}

/** How many sections are not at their default (the badge). A multi section counts once. */
export function activeFilterCount(sections: readonly FilterSection[]): number {
  return sections.filter(isOn).length
}

/** One chip per active single/select value and per chosen multi value; removing it turns just that off. */
export function activeFilterChips(sections: readonly FilterSection[]): FilterChip[] {
  const label = (section: FilterSection, value: string) => section.options.find((option) => option.value === value)?.label ?? section.label
  return sections.filter(isOn).flatMap((section): FilterChip[] => {
    if (section.type === "multi") {
      return section.value.map((value) => ({
        key: `${section.id}:${value}`, label: label(section, value),
        remove: () => section.onChange(section.value.filter((other) => other !== value)),
      }))
    }
    const off = section.type === "single" ? section.defaultValue ?? "" : ""
    return [{ key: section.id, label: label(section, section.value), remove: () => section.onChange(off) }]
  })
}
