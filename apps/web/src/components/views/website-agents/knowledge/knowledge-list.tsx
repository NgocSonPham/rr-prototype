"use client"

// The list column: one flat list of knowledge (owner 12/2026: "a list is a
// list"). Search, the shared filter popover (Category, Type, Status) and a
// sort; each row shows the title, the item's category as a small badge (only
// while no category filter is on), its draft status and when it changed. The
// header menu opens the category manager. Its size never depends on the data:
// the header strips have fixed heights, the list scrolls inside, more rows
// load as it scrolls (shared infinite list) and loading shows fixed-height
// skeleton rows in the same box.

import * as React from "react"
import {
  ArrowUpDownIcon, EllipsisIcon, FolderCogIcon, GlobeIcon, MessageSquareIcon, RotateCcwIcon, SearchIcon, ShieldIcon, StickyNoteIcon, TagIcon, XIcon,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { useInfiniteSlice } from "@/lib/use-infinite-list"
import { LoadMore } from "@/components/ui/load-more"
import { activeFilterCount, FilterChips, FilterPopover, type FilterSection } from "@/components/ui/filter-popover"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { KnowledgeItem, KnowledgeKind } from "@/lib/website-agent/knowledge/types"
import { PanelSection } from "../shell/panel-section"
import { SkeletonList } from "../shell/skeleton"
import type { CategoriesData } from "./categories"
import {
  ALL_KNOWLEDGE, KIND_ORDER, KIND_SINGULAR, KNOWLEDGE_SORTS, STATUS_FILTERS, UNCATEGORIZED, shortDate, statusChip, viewCounts, viewItems,
  type KnowledgeSort, type KnowledgeView, type StatusFilter,
} from "./logic"
import { StatusPill } from "./status-pill"

const ROW = 56

const KIND_ICON: Record<KnowledgeKind, React.ComponentType<{ className?: string }>> = {
  faq: MessageSquareIcon,
  product: TagIcon,
  policy: ShieldIcon,
  page: GlobeIcon,
  note: StickyNoteIcon,
}

export function KnowledgeList({ items, loading, error, onRetry, selectedId, onSelect, onRestore, restoring, view, onView, categories, searchRef, summary, empty, onManageCategories }: {
  items: KnowledgeItem[]
  loading: boolean
  error: string | null
  onRetry: () => void
  selectedId: string | null
  onSelect: (item: KnowledgeItem) => void
  onRestore: (item: KnowledgeItem) => void
  restoring: string | null
  view: KnowledgeView
  onView: (view: KnowledgeView) => void
  categories: CategoriesData
  searchRef: React.RefObject<HTMLInputElement | null>
  summary: string
  /** What to show when there is no knowledge at all. */
  empty: React.ReactNode
  /** Opens the category manager (header menu). */
  onManageCategories: () => void
}) {
  const { known } = categories
  const shown = React.useMemo(() => viewItems(items, view, known), [items, view, known])
  const counts = React.useMemo(() => viewCounts(items, view, known), [items, view, known])
  const selectedIndex = shown.findIndex((item) => item.id === selectedId)
  const { count, control } = useInfiniteSlice(shown.length, { key: JSON.stringify(view), minimum: selectedIndex + 1 })
  const names = React.useMemo(() => new Map(categories.categories.map((category) => [category.id, category.name])), [categories.categories])
  const set = (patch: Partial<KnowledgeView>) => onView({ ...view, ...patch })
  const sections = filterSections(view, set, counts, categories)
  const filtered = view.query.trim() !== "" || activeFilterCount(sections) > 0
  const showCategory = view.categories.length === 0
  const sortLabel = KNOWLEDGE_SORTS.find((sort) => sort.id === view.sort)?.label

  return (
    <PanelSection
      title="Knowledge"
      description={summary}
      bodyClassName="flex flex-col overflow-hidden p-0"
      actions={(
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="Knowledge list options" title="Options"
              className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary">
              <EllipsisIcon className="size-4" aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="rounded-xl p-1.5">
            <DropdownMenuItem onSelect={onManageCategories} className="min-h-10 rounded-lg px-3"><FolderCogIcon className="size-4" aria-hidden />Manage categories</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    >
      <div className="shrink-0 space-y-2 border-b p-3">
        <div className="flex items-center gap-2">
          <label className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-[10px] border bg-card px-2.5 text-faint focus-within:border-primary">
            <SearchIcon className="size-4 shrink-0" aria-hidden />
            <input
              ref={searchRef}
              type="search"
              value={view.query}
              onChange={(event) => set({ query: event.target.value })}
              onKeyDown={(event) => { if (event.key === "Escape" && view.query) { event.preventDefault(); set({ query: "" }) } }}
              placeholder="Search knowledge"
              aria-label="Search knowledge"
              aria-keyshortcuts="/"
              className="h-full min-w-0 flex-1 bg-transparent text-[13.5px] text-foreground outline-none placeholder:text-faint [&::-webkit-search-cancel-button]:hidden"
            />
            {view.query ? (
              <button type="button" aria-label="Clear search" onClick={() => set({ query: "" })} className="grid size-7 place-items-center rounded-md hover:bg-accent hover:text-foreground">
                <XIcon className="size-3.5" aria-hidden />
              </button>
            ) : <kbd aria-hidden className="rounded border px-1.5 text-[11px] text-faint">/</kbd>}
          </label>
          <FilterPopover sections={sections} onClear={() => onView({ ...ALL_KNOWLEDGE, query: view.query, sort: view.sort })}
            label="Filter knowledge" summary="Showing all knowledge" />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label={`Sort: ${sortLabel}`} title={`Sort: ${sortLabel}`}
                className="grid size-9 shrink-0 place-items-center rounded-[10px] border bg-card text-muted-foreground hover:border-border-strong hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary data-[state=open]:border-primary data-[state=open]:text-primary">
                <ArrowUpDownIcon className="size-4" aria-hidden />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuRadioGroup value={view.sort} onValueChange={(value) => set({ sort: value as KnowledgeSort })}>
                {KNOWLEDGE_SORTS.map((sort) => <DropdownMenuRadioItem key={sort.id} value={sort.id}>{sort.label}</DropdownMenuRadioItem>)}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {/* One line, always there, so the list never moves when a filter turns on. */}
        <div className="flex h-7 min-w-0 items-center gap-2 text-[12.5px] text-muted-foreground">
          {activeFilterCount(sections) > 0 ? <FilterChips sections={sections} /> : (
            <span className="truncate" role="status">
              {loading ? "" : filtered ? `${shown.length} of ${items.length} ${items.length === 1 ? "item" : "items"}` : allLine(items, sortLabel)}
            </span>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]" aria-busy={loading || undefined}>
        {loading ? (
          <div role="status" aria-label="Loading knowledge" className="px-3">
            <SkeletonList rows={9} rowHeight={ROW} />
          </div>
        ) : error ? (
          <div role="alert" className="flex flex-col items-start gap-2 p-4 text-[13.5px]">
            <p className="m-0 text-destructive">{error}</p>
            <button type="button" onClick={onRetry} className="min-h-10 rounded-lg border px-3 font-medium hover:bg-accent">Try again</button>
          </div>
        ) : !items.length ? empty : !shown.length ? (
          <div className="flex flex-col items-start gap-2 p-4 text-[13.5px] text-muted-foreground">
            <p className="m-0">{view.query.trim() ? <>Nothing matches “{view.query.trim()}”{filtered ? " with these filters" : ""}.</> : "Nothing matches these filters."}</p>
            <button type="button" onClick={() => onView({ ...ALL_KNOWLEDGE, sort: view.sort })} className="min-h-10 rounded-lg border bg-card px-3 font-medium text-foreground hover:bg-accent">Show everything</button>
          </div>
        ) : (
          <>
            <ul className="m-0 list-none p-0" aria-label="Knowledge items">
              {shown.slice(0, count).map((item) => (
                <Row key={item.id} item={item} selected={item.id === selectedId} onSelect={onSelect}
                  category={showCategory ? (item.category_id && names.get(item.category_id)) || undefined : undefined}
                  onRestore={onRestore} restoring={restoring === item.id} />
              ))}
            </ul>
            <LoadMore list={control} noun="items" />
          </>
        )}
      </div>
    </PanelSection>
  )
}

/** The popover's sections: Category (any of, with Uncategorized), Type and Status, each with counts. */
function filterSections(view: KnowledgeView, set: (patch: Partial<KnowledgeView>) => void, counts: ReturnType<typeof viewCounts>, categories: CategoriesData): FilterSection[] {
  const kinds = KIND_ORDER.filter((kind) => kind !== "page" || (counts.types.page ?? 0) > 0 || view.type === "page")
  return [
    {
      id: "categories", type: "multi", label: "Category", value: view.categories, onChange: (value) => set({ categories: value }),
      emptyLabel: "No categories yet. Add them with Manage categories.",
      options: [
        ...categories.categories.map((category) => ({ value: category.id, label: category.name, count: counts.categories[category.id] ?? 0 })),
        { value: UNCATEGORIZED, label: "Uncategorized", count: counts.categories[UNCATEGORIZED] ?? 0 },
      ],
    },
    {
      id: "type", type: "single", label: "Type", value: view.type, onChange: (value) => set({ type: value as KnowledgeView["type"] }),
      options: [{ value: "", label: "All", count: counts.types.all ?? 0 }, ...kinds.map((kind) => ({ value: kind, label: KIND_SINGULAR[kind], count: counts.types[kind] ?? 0 }))],
    },
    {
      id: "status", type: "single", label: "Status", value: view.status, onChange: (value) => set({ status: value as StatusFilter }),
      options: STATUS_FILTERS.map((status) => ({ value: status.value, label: status.label, count: counts.statuses[status.value] })),
    },
  ]
}

function Row({ item, category, selected, onSelect, onRestore, restoring }: {
  item: KnowledgeItem
  /** The category's name, shown as a badge (left out while filtering by category). */
  category?: string
  selected: boolean
  onSelect: (item: KnowledgeItem) => void
  onRestore: (item: KnowledgeItem) => void
  restoring: boolean
}) {
  const chip = statusChip(item.status)
  const deleted = item.status === "deleted"
  const Icon = KIND_ICON[item.kind]
  const when = shortDate(item.updated_at)
  const ref = React.useRef<HTMLLIElement>(null)
  // Keep the open item in view when it is picked elsewhere (a new item, an import, a link).
  React.useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ block: "nearest" })
  }, [selected])
  return (
    <li ref={ref} className={cn("relative flex items-center border-b border-border/60", selected && "bg-[#EEF3FF] shadow-[inset_3px_0_0_#2563EB]")}>
      <button
        type="button"
        aria-current={selected ? "true" : undefined}
        onClick={() => onSelect(item)}
        style={{ height: ROW }}
        className="flex min-w-0 flex-1 items-center gap-2.5 px-3 text-left hover:bg-accent/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
      >
        <span title={KIND_SINGULAR[item.kind]} className="grid size-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
          <Icon className="size-3.5" aria-hidden />
          <span className="sr-only">{KIND_SINGULAR[item.kind]}: </span>
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className={cn("truncate text-[13.5px] font-medium", deleted && "text-muted-foreground line-through decoration-1")}>{item.title || "Untitled"}</span>
          <span className="flex min-w-0 items-center gap-1.5 text-[12px] text-muted-foreground">
            {category && <span className="max-w-[60%] shrink truncate rounded border bg-card px-1.5 leading-[18px]">{category}</span>}
            <span className="shrink-0">{when ? (item.status === "new" ? `Added ${when}` : `Updated ${when}`) : ""}</span>
          </span>
        </span>
        {chip && !deleted && <StatusPill chip={chip} />}
      </button>
      {deleted && (
        <span className="flex shrink-0 items-center gap-1.5 pr-2">
          {chip && <StatusPill chip={chip} />}
          <button type="button" disabled={restoring} onClick={() => onRestore(item)} aria-label={`Restore “${item.title}”`}
            className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-[12.5px] font-medium text-primary hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50">
            <RotateCcwIcon className="size-3.5" aria-hidden />{restoring ? "Restoring…" : "Restore"}
          </button>
        </span>
      )}
    </li>
  )
}

/** "31 items · 1 deleted · Recently updated": deleted rows are listed last but are not counted as items, as in the header. */
function allLine(items: KnowledgeItem[], sortLabel: string | undefined) {
  const deleted = items.filter((item) => item.status === "deleted").length
  const live = items.length - deleted
  return [`${live} ${live === 1 ? "item" : "items"}`, deleted ? `${deleted} deleted` : "", sortLabel].filter(Boolean).join(" · ")
}
