import { describe, expect, it, vi } from "vitest"
import { activeFilterChips, activeFilterCount, type FilterSection } from "./filter-state"

function sections(values: { status?: string; site?: string; tags?: string[] }) {
  const onStatus = vi.fn(), onSite = vi.fn(), onTags = vi.fn()
  const list: FilterSection[] = [
    { id: "status", type: "single", label: "Status", value: values.status ?? "all", defaultValue: "all", onChange: onStatus,
      options: [{ value: "all", label: "All", count: 9 }, { value: "new", label: "New", count: 2 }] },
    { id: "site", type: "select", label: "Website", allLabel: "All websites", value: values.site ?? "", onChange: onSite,
      options: [{ value: "s1", label: "shop.example" }] },
    { id: "tags", type: "multi", label: "Tag", value: values.tags ?? [], onChange: onTags,
      options: [{ value: "vip", label: "vip" }, { value: "book", label: "book" }] },
  ]
  return { list, onStatus, onSite, onTags }
}

describe("filter popover state", () => {
  it("counts sections that are not at their default; a multi section counts once", () => {
    expect(activeFilterCount(sections({}).list)).toBe(0)
    expect(activeFilterCount(sections({ status: "new" }).list)).toBe(1)
    expect(activeFilterCount(sections({ status: "new", site: "s1", tags: ["vip", "book"] }).list)).toBe(3)
  })

  it("makes one chip per active value with the option's label", () => {
    const chips = activeFilterChips(sections({ status: "new", site: "s1", tags: ["vip", "book"] }).list)
    expect(chips.map((chip) => chip.label)).toEqual(["New", "shop.example", "vip", "book"])
  })

  it("removing a chip turns only that value off", () => {
    const { list, onStatus, onSite, onTags } = sections({ status: "new", site: "s1", tags: ["vip", "book"] })
    const chips = activeFilterChips(list)
    chips[0].remove()
    expect(onStatus).toHaveBeenCalledWith("all")
    chips[1].remove()
    expect(onSite).toHaveBeenCalledWith("")
    chips[2].remove()
    expect(onTags).toHaveBeenCalledWith(["book"])
  })

  it("falls back to the section name for a value it has no option for", () => {
    expect(activeFilterChips(sections({ site: "gone" }).list)[0].label).toBe("Website")
  })
})
