"use client"

import * as React from "react"
import {
  ArrowUpRightIcon,
  BrainIcon,
  CheckCircle2Icon,
  EyeOffIcon,
  FileTextIcon,
  HistoryIcon,
  LayersIcon,
  LockIcon,
  PinIcon,
  PlusIcon,
  PowerIcon,
  RotateCcwIcon,
  SearchIcon,
  ShieldCheckIcon,
  SparklesIcon,
} from "lucide-react"
import type { Company, EntryProject } from "../../lib/entry-path"
import {
  estimateBrainTokenBudget,
  getCompanyBrainState,
  useCompanyBrainStore,
  type BrainVisibility,
  type CompanyBrainDoc,
  type CompanyBrainItem,
} from "../../lib/company-brain"
import { BrainCompactTriggerButton } from "../company-brain/brain-capacity-gauge"
import { clearPinScreenContext, publishPinScreenContext } from "../../lib/pin-widget"
import {
  getProjectBrainState,
  previewProjectBrainCompact,
  togglePinProjectBrainItem,
  toggleProjectBrainItem,
  undoProjectBrainCompact,
  useProjectBrainStore,
  type ProjectBrainDoc,
  type ProjectBrainItem,
} from "../../lib/project-os"
import { cn } from "../../lib/utils"
import { MultiFilterPopover, type MultiFilterGroup } from "../content-os/multi-filter-popover"
import { ListPaginationBar, ListSearchInput, ListSortPopover } from "../shell/list-controls"
import { PageHeader, type PageHeaderTabItem } from "../shell/page-header"
import { ResizableSplitPane } from "../shell/resizable-split-pane"
import { FloatingStatusToast } from "../ui/floating-status-toast"
import {
  ProjectBrainCompactModal,
  ProjectBrainImportModal,
  ProjectBrainPromoteModal,
  ProjectBrainRecallModal,
} from "./project-brain-modals"

export type ProjectBrainTab = "project" | "inherited" | "activity"

const PAGE_SIZE = 6

const VISIBILITY_OPTIONS = [
  { value: "public", label: "Public" },
  { value: "channel", label: "Channel" },
  { value: "internal", label: "Internal" },
] as const

const CHANNEL_OPTIONS = [
  { value: "website", label: "Website" },
  { value: "email", label: "Email" },
  { value: "telegram", label: "Telegram" },
] as const

const CATEGORY_OPTIONS = [
  { value: "fact", label: "Fact" },
  { value: "product", label: "Product" },
  { value: "policy", label: "Policy" },
  { value: "faq", label: "FAQ" },
  { value: "brand", label: "Brand" },
] as const

const DOCUMENT_TYPE_OPTION = { value: "document", label: "Document" } as const

const SORT_OPTIONS = [
  { value: "updated", label: "Recent" },
  { value: "name", label: "Name A-Z" },
  { value: "hits", label: "Most recalled" },
] as const

type ProjectEntry =
  | { kind: "item"; id: string; item: ProjectBrainItem }
  | { kind: "doc"; id: string; doc: ProjectBrainDoc }

type CompanyEntry =
  | { kind: "doc"; id: string; doc: CompanyBrainDoc }
  | { kind: "item"; id: string; item: CompanyBrainItem }

function formatShortTime(iso: string): string {
  const ms = Date.parse(iso)
  if (Number.isNaN(ms)) return iso
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(new Date(ms))
}

function visibilityBadge(visibility: BrainVisibility, channelTarget?: string): { label: string; cls: string } {
  if (visibility === "public") {
    return { label: "Public", cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" }
  }
  if (visibility === "channel") {
    return {
      label: channelTarget ? `Channel · ${channelTarget}` : "Channel",
      cls: "bg-sky-500/10 text-sky-700 dark:text-sky-400",
    }
  }
  return { label: "Internal", cls: "bg-muted text-foreground/75" }
}

function actionLabel(action: string): string {
  switch (action) {
    case "imported":
      return "Imported"
    case "compacted":
      return "Compacted"
    case "reverted":
      return "Restored"
    case "promoted":
      return "Promoted"
    default:
      return "Updated"
  }
}

export function ProjectBrainView({
  org,
  project,
  scopeSwitch,
  initialTab = "project",
  initialSelectedId,
  initialOpenModal,
}: {
  org: Company
  project: EntryProject
  scopeSwitch?: React.ReactNode
  initialTab?: ProjectBrainTab
  initialSelectedId?: string
  initialOpenModal?: "import" | "recall" | "compact" | "promote"
}) {
  const isAdmin = org.canCreate
  const rawProjectState = useProjectBrainStore(org.slug, project.id)
  const projectState =
    rawProjectState.lastIndexedAt ||
    rawProjectState.items.length > 0 ||
    rawProjectState.docs.length > 0
      ? rawProjectState
      : getProjectBrainState(org.slug, project.id)

  const rawCompanyState = useCompanyBrainStore(org.slug)
  const companyState =
    rawCompanyState.lastIndexedAt ||
    rawCompanyState.items.length > 0 ||
    rawCompanyState.docs.length > 0
      ? rawCompanyState
      : getCompanyBrainState(org.slug)

  const [tab, setTab] = React.useState<ProjectBrainTab>(initialTab)
  const [query, setQuery] = React.useState("")
  const [visFilters, setVisFilters] = React.useState<string[]>([])
  const [typeFilters, setTypeFilters] = React.useState<string[]>([])
  const [channelFilters, setChannelFilters] = React.useState<string[]>([])
  const [sortBy, setSortBy] = React.useState("updated")
  const [visibleLimit, setVisibleLimit] = React.useState(PAGE_SIZE)

  const [selectedProjectKey, setSelectedProjectKey] = React.useState<string | null>(
    initialSelectedId ?? null,
  )
  const [selectedCompanyKey, setSelectedCompanyKey] = React.useState<string | null>(null)

  const [importOpen, setImportOpen] = React.useState(initialOpenModal === "import")
  const [recallOpen, setRecallOpen] = React.useState(initialOpenModal === "recall")
  const [compactOpen, setCompactOpen] = React.useState(initialOpenModal === "compact")
  const [promoteTarget, setPromoteTarget] = React.useState<ProjectBrainItem | null>(() =>
    initialOpenModal === "promote" ? (projectState.items[0] ?? null) : null,
  )
  const [notice, setNotice] = React.useState<string | null>(null)
  const [lastCompactSnapshotId, setLastCompactSnapshotId] = React.useState<string | null>(null)

  const projectEntries = React.useMemo<ProjectEntry[]>(() => {
    const entries: ProjectEntry[] = [
      ...projectState.items.map((item): ProjectEntry => ({ kind: "item", id: item.id, item })),
      ...projectState.docs.map((doc): ProjectEntry => ({ kind: "doc", id: doc.id, doc })),
    ]
    const q = query.trim().toLowerCase()
    const filtered = entries.filter((entry) => {
      const vis = entry.kind === "item" ? entry.item.visibility : entry.doc.visibility
      if (visFilters.length > 0 && !visFilters.includes(vis)) return false
      const type = entry.kind === "item" ? entry.item.category : DOCUMENT_TYPE_OPTION.value
      if (typeFilters.length > 0 && !typeFilters.includes(type)) return false
      const channel = entry.kind === "item" ? entry.item.channelTarget : entry.doc.channelTarget
      if (channelFilters.length > 0 && (!channel || !channelFilters.includes(channel))) return false
      if (!q) return true
      const hay =
        entry.kind === "item"
          ? `${entry.item.title} ${entry.item.content} ${entry.item.category} ${entry.item.source}`.toLowerCase()
          : `${entry.doc.title} ${entry.doc.summary} ${entry.doc.content} ${entry.doc.kind}`.toLowerCase()
      return hay.includes(q)
    })
    filtered.sort((a, b) => {
      const aPinned = a.kind === "item" ? Number(a.item.pinned) : 0
      const bPinned = b.kind === "item" ? Number(b.item.pinned) : 0
      if (bPinned !== aPinned) return bPinned - aPinned
      const aTitle = a.kind === "item" ? a.item.title : a.doc.title
      const bTitle = b.kind === "item" ? b.item.title : b.doc.title
      if (sortBy === "name") return aTitle.localeCompare(bTitle)
      if (sortBy === "hits") {
        const aHits = a.kind === "item" ? a.item.hits : 0
        const bHits = b.kind === "item" ? b.item.hits : 0
        return bHits - aHits || aTitle.localeCompare(bTitle)
      }
      const aUpdated = a.kind === "item" ? a.item.updatedAt : a.doc.updatedAt
      const bUpdated = b.kind === "item" ? b.item.updatedAt : b.doc.updatedAt
      return Date.parse(bUpdated) - Date.parse(aUpdated)
    })
    return filtered
  }, [projectState.items, projectState.docs, query, visFilters, typeFilters, channelFilters, sortBy])

  const companyEntries = React.useMemo<CompanyEntry[]>(() => {
    const entries: CompanyEntry[] = [
      ...companyState.docs.map((doc): CompanyEntry => ({ kind: "doc", id: doc.id, doc })),
      ...companyState.items.map((item): CompanyEntry => ({ kind: "item", id: item.id, item })),
    ]
    const q = query.trim().toLowerCase()
    const filtered = entries.filter((entry) => {
      const vis = entry.kind === "item" ? entry.item.visibility : entry.doc.visibility
      if (visFilters.length > 0 && !visFilters.includes(vis)) return false
      const type = entry.kind === "item" ? entry.item.category : DOCUMENT_TYPE_OPTION.value
      if (typeFilters.length > 0 && !typeFilters.includes(type)) return false
      const channel = entry.kind === "item" ? entry.item.channelTarget : entry.doc.channelTarget
      if (channelFilters.length > 0 && (!channel || !channelFilters.includes(channel))) return false
      if (!q) return true
      const hay =
        entry.kind === "item"
          ? `${entry.item.title} ${entry.item.content} ${entry.item.category}`.toLowerCase()
          : `${entry.doc.title} ${entry.doc.summary} ${entry.doc.content}`.toLowerCase()
      return hay.includes(q)
    })
    filtered.sort((a, b) => {
      const aTitle = a.kind === "item" ? a.item.title : a.doc.title
      const bTitle = b.kind === "item" ? b.item.title : b.doc.title
      if (sortBy === "name") return aTitle.localeCompare(bTitle)
      if (sortBy === "hits") {
        const aHits = a.kind === "item" ? a.item.hits : 0
        const bHits = b.kind === "item" ? b.item.hits : 0
        return bHits - aHits || aTitle.localeCompare(bTitle)
      }
      const aUpdated = a.kind === "item" ? a.item.updatedAt : a.doc.updatedAt
      const bUpdated = b.kind === "item" ? b.item.updatedAt : b.doc.updatedAt
      return Date.parse(bUpdated) - Date.parse(aUpdated)
    })
    return filtered
  }, [companyState.docs, companyState.items, query, visFilters, typeFilters, channelFilters, sortBy])

  const selectedProjectEntry = React.useMemo(() => {
    if (selectedProjectKey) {
      const found = projectEntries.find((e) => e.id === selectedProjectKey)
      if (found) return found
    }
    return projectEntries[0] ?? null
  }, [projectEntries, selectedProjectKey])

  const selectedCompanyEntry = React.useMemo(() => {
    if (selectedCompanyKey) {
      const found = companyEntries.find((e) => e.id === selectedCompanyKey)
      if (found) return found
    }
    return companyEntries[0] ?? null
  }, [companyEntries, selectedCompanyKey])

  const compactPreview = React.useMemo(
    () => previewProjectBrainCompact(projectState),
    [projectState],
  )

  const totalProjectCount = projectState.items.length + projectState.docs.length
  const totalCompanyCount = companyState.items.length + companyState.docs.length
  const companyBrainHref = `/${org.slug}?section=brain`

  React.useEffect(() => {
    const activeTitle =
      tab === "project"
        ? selectedProjectEntry
          ? selectedProjectEntry.kind === "item"
            ? selectedProjectEntry.item.title
            : selectedProjectEntry.doc.title
          : undefined
        : tab === "inherited"
          ? selectedCompanyEntry
            ? selectedCompanyEntry.kind === "item"
              ? selectedCompanyEntry.item.title
              : selectedCompanyEntry.doc.title
            : undefined
          : "Activity & Compact"

    publishPinScreenContext({
      section: `Project Brain · ${project.name}`,
      tab:
        tab === "project"
          ? "Project-only Knowledge"
          : tab === "inherited"
            ? "Inherited from Company (Read-only)"
            : "Activity & Compact",
      entityId:
        tab === "project"
          ? selectedProjectEntry?.id
          : tab === "inherited"
            ? selectedCompanyEntry?.id
            : undefined,
      entityTitle: activeTitle,
      summary: `${totalProjectCount} isolated project sources · ${totalCompanyCount} inherited company sources for ${project.name}.`,
      highlights: [
        `Isolated · ${project.name}`,
        `${projectState.items.length} project items`,
        `${totalCompanyCount} inherited company sources`,
      ],
    })
    return () => clearPinScreenContext()
  }, [
    project.name,
    projectState.items.length,
    selectedCompanyEntry,
    selectedProjectEntry,
    tab,
    totalCompanyCount,
    totalProjectCount,
  ])

  const handleTogglePin = (item: ProjectBrainItem) => {
    const updated = togglePinProjectBrainItem(org.slug, project.id, item.id)
    if (updated) {
      setNotice(updated.pinned ? `Pinned "${updated.title}".` : `Unpinned "${updated.title}".`)
    }
  }

  const handleToggleEnabled = (item: ProjectBrainItem) => {
    const updated = toggleProjectBrainItem(org.slug, project.id, item.id)
    if (updated) {
      setNotice(
        updated.enabled
          ? `Enabled "${updated.title}" for project recall.`
          : `Disabled "${updated.title}" from project recall.`,
      )
    }
  }

  const handleUndoSnapshot = (snapshotId: string) => {
    const ok = undoProjectBrainCompact(org.slug, project.id, snapshotId)
    if (ok) {
      setLastCompactSnapshotId(null)
      setNotice(`Restored Project Brain snapshot ${snapshotId}.`)
    }
  }

  const clearAllFilters = React.useCallback(() => {
    setVisFilters([])
    setTypeFilters([])
    setChannelFilters([])
    setVisibleLimit(PAGE_SIZE)
  }, [])

  const typeOptions = React.useMemo(() => {
    const sourceItems =
      tab === "inherited" ? companyState.items : projectState.items
    const hasDocs =
      tab === "inherited" ? companyState.docs.length > 0 : projectState.docs.length > 0
    const present = new Set<string>(sourceItems.map((item) => item.category))
    const options: Array<{ value: string; label: string }> = CATEGORY_OPTIONS.filter((option) =>
      present.has(option.value),
    ).map((option) => ({ value: option.value, label: option.label }))
    for (const category of present) {
      if (!options.some((option) => option.value === category)) {
        options.push({ value: category, label: category })
      }
    }
    if (hasDocs) options.push({ ...DOCUMENT_TYPE_OPTION })
    return options
  }, [companyState.docs.length, companyState.items, projectState.docs.length, projectState.items, tab])

  const filterGroups = React.useMemo<MultiFilterGroup[]>(() => {
    const entries: Array<ProjectEntry | CompanyEntry> =
      tab === "inherited"
        ? [
            ...companyState.docs.map((doc): CompanyEntry => ({ kind: "doc", id: doc.id, doc })),
            ...companyState.items.map((item): CompanyEntry => ({ kind: "item", id: item.id, item })),
          ]
        : [
            ...projectState.items.map((item): ProjectEntry => ({ kind: "item", id: item.id, item })),
            ...projectState.docs.map((doc): ProjectEntry => ({ kind: "doc", id: doc.id, doc })),
          ]
    const typeCount = (value: string) =>
      entries.filter((entry) =>
        entry.kind === "item" ? entry.item.category === value : value === DOCUMENT_TYPE_OPTION.value,
      ).length
    const visCount = (value: string) =>
      entries.filter((entry) =>
        (entry.kind === "item" ? entry.item.visibility : entry.doc.visibility) === value,
      ).length
    const channelCount = (value: string) =>
      entries.filter(
        (entry) =>
          (entry.kind === "item" ? entry.item.channelTarget : entry.doc.channelTarget) === value,
      ).length
    return [
      {
        id: "type",
        label: "Type",
        values: typeFilters,
        options: typeOptions.map((option) => ({
          value: option.value,
          label: option.label,
          count: typeCount(option.value),
        })),
      },
      {
        id: "visibility",
        label: "Visibility",
        values: visFilters,
        options: VISIBILITY_OPTIONS.map((option) => ({
          value: option.value,
          label: option.label,
          count: visCount(option.value),
        })),
      },
      {
        id: "channel",
        label: "Channel",
        values: channelFilters,
        options: CHANNEL_OPTIONS.map((option) => ({
          value: option.value,
          label: option.label,
          count: channelCount(option.value),
        })),
      },
    ]
  }, [
    channelFilters,
    companyState.docs,
    companyState.items,
    projectState.docs,
    projectState.items,
    tab,
    typeFilters,
    typeOptions,
    visFilters,
  ])

  const activeFilterSummary = React.useMemo<string[]>(() => {
    const summary: string[] = []
    for (const value of typeFilters) {
      const option = typeOptions.find((item) => item.value === value)
      summary.push(`Type: ${option?.label ?? value}`)
    }
    for (const value of visFilters) {
      const option = VISIBILITY_OPTIONS.find((item) => item.value === value)
      summary.push(`Visibility: ${option?.label ?? value}`)
    }
    for (const value of channelFilters) {
      const option = CHANNEL_OPTIONS.find((item) => item.value === value)
      summary.push(`Channel: ${option?.label ?? value}`)
    }
    return summary
  }, [channelFilters, typeFilters, typeOptions, visFilters])

  const activeFilterCount = activeFilterSummary.length

  const projectTabs = React.useMemo<PageHeaderTabItem[]>(
    () => [
      {
        id: "project",
        label: "Project Knowledge",
        count: totalProjectCount,
        testId: "project-brain-tab-project",
        ariaLabel: "Project-only Knowledge",
      },
      {
        id: "inherited",
        label: "Inherited from Company",
        count: totalCompanyCount,
        testId: "project-brain-tab-inherited",
        ariaLabel: "Inherited from Company (Read-only)",
      },
      {
        id: "activity",
        label: "Activity",
        count: projectState.activity.length,
        testId: "project-brain-tab-activity",
        ariaLabel: "Activity & Compact",
      },
    ],
    [projectState.activity.length, totalCompanyCount, totalProjectCount],
  )

  const projectBudget = React.useMemo(() => {
    const plan = previewProjectBrainCompact(projectState)
    return estimateBrainTokenBudget({
      items: projectState.items,
      docs: projectState.docs,
      snapshots: projectState.snapshots,
      activity: projectState.activity,
      duplicateCount: plan.duplicateGroups.length,
      staleCount: plan.staleItems.length,
    })
  }, [projectState])

  const visibleProjectEntries = projectEntries.slice(0, visibleLimit)
  const visibleCompanyEntries = companyEntries.slice(0, visibleLimit)

  return (
    <section
      aria-labelledby="project-brain-heading"
      data-testid="project-brain"
      className="flex min-h-full w-full flex-col bg-muted/35 lg:h-full lg:min-h-0 lg:overflow-hidden"
    >
      <PageHeader
        testId="project-brain-fixed-header"
        title="Brain"
        titleId="project-brain-heading"
        titleAriaLabel="Project Brain"
        icon={<BrainIcon className="size-4" strokeWidth={1.8} aria-hidden="true" />}
        badge={
          <>
            <LockIcon className="size-3 text-muted-foreground" aria-hidden="true" />
            Isolated · {project.name}
          </>
        }
        badgeTestId="project-brain-isolation-pill"
        actions={
          <>
            {scopeSwitch}
            <button
              type="button"
              data-testid="project-brain-recall-btn"
              onClick={() => setRecallOpen(true)}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] font-medium text-foreground hover:bg-muted"
            >
              <SearchIcon className="size-3.5 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
              Test Recall
            </button>
            <BrainCompactTriggerButton
              budget={projectBudget}
              testId="project-brain-compact-btn"
              onClick={() => setCompactOpen(true)}
            />
            <button
              type="button"
              data-testid="project-brain-import-btn"
              onClick={() => setImportOpen(true)}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3.5 text-[12.5px] font-semibold text-primary-foreground shadow-2xs hover:bg-primary/90"
            >
              <PlusIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
              Add / Import
            </button>
          </>
        }
        tabs={projectTabs}
        activeTab={tab}
        onTabChange={(id) => {
          setTab(id as ProjectBrainTab)
          setVisibleLimit(PAGE_SIZE)
        }}
        tablistLabel="Project Brain sections"
        controls={
          tab !== "activity" ? (
            <>
              <ListSearchInput
                ariaLabel="Search project knowledge"
                testId="project-brain-search"
                value={query}
                onChange={(v) => {
                  setQuery(v)
                  setVisibleLimit(PAGE_SIZE)
                }}
                placeholder="Search knowledge…"
                className="w-40 min-w-0 sm:w-56"
              />
              <MultiFilterPopover
                testId="project-brain-filter-popover"
                groups={filterGroups}
                activeCount={activeFilterCount}
                activeSummary={activeFilterSummary}
                align="left"
                onChange={(groupId, nextValues) => {
                  if (groupId === "type") setTypeFilters(nextValues)
                  else if (groupId === "visibility") setVisFilters(nextValues)
                  else if (groupId === "channel") setChannelFilters(nextValues)
                  setVisibleLimit(PAGE_SIZE)
                }}
                onReset={clearAllFilters}
              />
              <ListSortPopover
                testId="project-brain-sort-popover"
                value={sortBy}
                options={SORT_OPTIONS}
                align="right"
                onChange={(value) => {
                  setSortBy(value)
                  setVisibleLimit(PAGE_SIZE)
                }}
              />
            </>
          ) : undefined
        }
      />

      <FloatingStatusToast
        message={notice}
        onDismiss={() => setNotice(null)}
        testId="project-brain-notice"
        action={
          lastCompactSnapshotId ? (
            <button
              type="button"
              onClick={() => handleUndoSnapshot(lastCompactSnapshotId)}
              className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md bg-background/15 px-2 text-[11.5px] font-medium text-background hover:bg-background/25"
            >
              <RotateCcwIcon className="size-3" aria-hidden="true" />
              Undo
            </button>
          ) : undefined
        }
      />

      {/* Body */}
      {tab === "project" && (
        <div className="flex-1 lg:min-h-0 lg:overflow-hidden">
          <div className="mx-auto flex w-full max-w-[1360px] flex-col px-4 py-4 sm:px-6 lg:h-full lg:min-h-0 lg:px-8">
            <ResizableSplitPane
              storageKey="rr.projectBrain.split.v1"
              defaultLeftPercent={56}
              minLeftPx={380}
              minRightPx={320}
              disableInnerScroll
              className="lg:min-h-0 lg:flex-1"
              leftClassName="lg:min-h-0"
              rightClassName="lg:min-h-0"
              left={
                <div
                  data-testid="project-brain-list"
                  className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs"
                >
                  {visibleProjectEntries.length === 0 ? (
                    <div className="flex flex-1 flex-col items-center justify-center px-5 py-12 text-center">
                      <p className="text-[13px] font-medium text-foreground">
                        No project-only knowledge matches your filter.
                      </p>
                    </div>
                  ) : (
                    <div className="min-h-0 flex-1 divide-y divide-border/75 overflow-y-auto overscroll-contain">
                      {visibleProjectEntries.map((entry) => {
                        const active = selectedProjectEntry?.id === entry.id
                        const title = entry.kind === "item" ? entry.item.title : entry.doc.title
                        const subtitle =
                          entry.kind === "item" ? entry.item.content : entry.doc.summary
                        const vis =
                          entry.kind === "item"
                            ? visibilityBadge(entry.item.visibility, entry.item.channelTarget)
                            : visibilityBadge(entry.doc.visibility, entry.doc.channelTarget)
                        const isPinned = entry.kind === "item" && entry.item.pinned
                        const isDisabled = entry.kind === "item" && !entry.item.enabled
                        const isPromoted =
                          entry.kind === "item" && Boolean(entry.item.promotedToCompanyId)

                        return (
                          <button
                            key={entry.id}
                            type="button"
                            data-testid={`project-brain-row-${entry.id}`}
                            onClick={() => setSelectedProjectKey(entry.id)}
                            className={cn(
                              "flex w-full cursor-pointer items-start justify-between gap-3 px-4 py-3.5 text-left transition-colors",
                              active ? "bg-muted/60" : "hover:bg-muted/30",
                              isDisabled && "opacity-65",
                            )}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[10.5px] font-medium text-foreground/80">
                                  {entry.kind === "doc" ? (
                                    <FileTextIcon className="size-3" aria-hidden="true" />
                                  ) : (
                                    <LayersIcon className="size-3" aria-hidden="true" />
                                  )}
                                  {entry.kind === "doc" ? "Document" : entry.item.category}
                                </span>
                                <span className={cn("rounded px-1.5 py-0.5 text-[10.5px] font-medium", vis.cls)}>
                                  {vis.label}
                                </span>
                                {isPinned && (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-muted px-1.5 py-0.5 text-[10.5px] font-medium text-foreground/80">
                                    <PinIcon className="size-2.5" aria-hidden="true" />
                                    Pinned
                                  </span>
                                )}
                                {isPromoted && (
                                  <span
                                    data-testid={`promoted-badge-${entry.id}`}
                                    className="inline-flex items-center gap-1 rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-400"
                                  >
                                    <CheckCircle2Icon className="size-2.5" aria-hidden="true" />
                                    Promoted to Company
                                  </span>
                                )}
                                {isDisabled && (
                                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground">
                                    Disabled
                                  </span>
                                )}
                              </div>
                              <p className="mt-1.5 text-[13.5px] font-semibold text-foreground">
                                {title}
                              </p>
                              <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-muted-foreground">
                                {subtitle}
                              </p>
                            </div>
                          </button>
                        )
                      })}
                    </div>
                  )}

                  <ListPaginationBar
                    shown={visibleProjectEntries.length}
                    total={projectEntries.length}
                    pageSize={PAGE_SIZE}
                    itemLabel="items"
                    testId="project-brain-pagination"
                    onLoadMore={() => setVisibleLimit((n) => n + PAGE_SIZE)}
                  />
                </div>
              }
              right={
                <aside
                  data-testid="project-brain-inspector"
                  className="flex min-h-[380px] flex-1 flex-col overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs lg:min-h-0"
                >
                  {!selectedProjectEntry ? (
                    <div className="flex flex-1 items-center justify-center px-5 py-12 text-center text-[12.5px] text-muted-foreground">
                      Select a project knowledge item or document to inspect details.
                    </div>
                  ) : selectedProjectEntry.kind === "item" ? (
                    <>
                      <div className="shrink-0 border-b border-border/80 px-5 py-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded border border-border bg-muted/50 px-1.5 py-0.5 text-[11px] font-medium text-foreground/80">
                            <LockIcon className="size-3 text-muted-foreground" aria-hidden="true" />
                            Project-only
                          </span>
                          <span
                            className={cn(
                              "rounded px-1.5 py-0.5 text-[11px] font-medium",
                              visibilityBadge(
                                selectedProjectEntry.item.visibility,
                                selectedProjectEntry.item.channelTarget,
                              ).cls,
                            )}
                          >
                            {
                              visibilityBadge(
                                selectedProjectEntry.item.visibility,
                                selectedProjectEntry.item.channelTarget,
                              ).label
                            }
                          </span>
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                            {selectedProjectEntry.item.category}
                          </span>
                          {selectedProjectEntry.item.promotedToCompanyId && (
                            <span
                              data-testid="inspector-promoted-pill"
                              className="inline-flex items-center gap-1 rounded bg-emerald-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400"
                            >
                              <CheckCircle2Icon className="size-3" aria-hidden="true" />
                              Promoted to Company
                            </span>
                          )}
                        </div>
                        <h2 className="mt-2 text-[16px] font-semibold tracking-tight text-foreground">
                          {selectedProjectEntry.item.title}
                        </h2>
                        <p className="mt-1 text-[12px] text-muted-foreground">
                          Source: {selectedProjectEntry.item.source} · {selectedProjectEntry.item.hits} recalls · Updated{" "}
                          {formatShortTime(selectedProjectEntry.item.updatedAt)}
                        </p>
                      </div>

                      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
                        <div className="rounded-lg border border-border bg-background/60 p-3.5 text-[13px] leading-relaxed text-foreground/90">
                          {selectedProjectEntry.item.content}
                        </div>

                        {selectedProjectEntry.item.promotedToCompanyId && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3.5 py-2.5 text-[12.5px]">
                            <span className="text-emerald-800 dark:text-emerald-300">
                              Copied to shared Company Brain ({selectedProjectEntry.item.promotedToCompanyId}).
                            </span>
                            <a
                              href={companyBrainHref}
                              className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline"
                            >
                              Open Company Brain
                              <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
                            </a>
                          </div>
                        )}
                      </div>

                      <div className="shrink-0 space-y-2 border-t border-border/80 bg-card px-5 py-3.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            data-testid="project-brain-pin-btn"
                            onClick={() => handleTogglePin(selectedProjectEntry.item)}
                            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-3 text-[12px] font-medium text-foreground hover:bg-muted"
                          >
                            <PinIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                            {selectedProjectEntry.item.pinned ? "Unpin" : "Pin"}
                          </button>

                          <button
                            type="button"
                            data-testid="project-brain-toggle-btn"
                            onClick={() => handleToggleEnabled(selectedProjectEntry.item)}
                            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-3 text-[12px] font-medium text-foreground hover:bg-muted"
                          >
                            {selectedProjectEntry.item.enabled ? (
                              <>
                                <EyeOffIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                                Disable
                              </>
                            ) : (
                              <>
                                <PowerIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                                Enable
                              </>
                            )}
                          </button>

                          {isAdmin && (
                            <button
                              type="button"
                              data-testid="project-brain-promote-btn"
                              onClick={() => setPromoteTarget(selectedProjectEntry.item)}
                              className="ml-auto inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-foreground px-3.5 text-[12px] font-semibold text-background hover:bg-foreground/90"
                            >
                              Promote to Company Brain
                              <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                        {!isAdmin && (
                          <p className="text-[11.5px] text-muted-foreground">
                            Only Org Admins can promote project knowledge into shared Company Brain.
                          </p>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="shrink-0 border-b border-border/80 px-5 py-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded border border-border bg-muted/50 px-1.5 py-0.5 text-[11px] font-medium text-foreground/80">
                            <FileTextIcon className="size-3 text-muted-foreground" aria-hidden="true" />
                            Project Document
                          </span>
                          <span
                            className={cn(
                              "rounded px-1.5 py-0.5 text-[11px] font-medium",
                              visibilityBadge(
                                selectedProjectEntry.doc.visibility,
                                selectedProjectEntry.doc.channelTarget,
                              ).cls,
                            )}
                          >
                            {
                              visibilityBadge(
                                selectedProjectEntry.doc.visibility,
                                selectedProjectEntry.doc.channelTarget,
                              ).label
                            }
                          </span>
                          <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                            {selectedProjectEntry.doc.ingestionStatus}
                          </span>
                        </div>
                        <h2 className="mt-2 text-[16px] font-semibold tracking-tight text-foreground">
                          {selectedProjectEntry.doc.title}
                        </h2>
                        <p className="mt-1 text-[12px] text-muted-foreground">
                          {selectedProjectEntry.doc.sizeLabel} · Rev {selectedProjectEntry.doc.revision} · Updated{" "}
                          {formatShortTime(selectedProjectEntry.doc.updatedAt)}
                        </p>
                      </div>
                      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
                        <p className="text-[13px] font-medium text-foreground/85">
                          {selectedProjectEntry.doc.summary}
                        </p>
                        <div className="rounded-lg border border-border bg-background/60 p-3.5 text-[13px] leading-relaxed text-foreground/90">
                          {selectedProjectEntry.doc.content}
                        </div>
                      </div>
                    </>
                  )}
                </aside>
              }
            />
          </div>
        </div>
      )}

      {tab === "inherited" && (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden" data-testid="project-brain-inherited-pane">
          <div className="shrink-0 border-b border-border/70 bg-muted/50 px-4 py-2.5 sm:px-6 lg:px-8">
            <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-2 text-[12.5px]">
              <span className="flex items-center gap-2 text-foreground/85">
                <ShieldCheckIcon className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
                Read-only inheritance — verified Company Brain sources automatically inform agents inside{" "}
                <strong className="font-medium text-foreground">{project.name}</strong>.
              </span>
              <a
                href={companyBrainHref}
                data-testid="manage-company-brain-link"
                className="inline-flex items-center gap-1 rounded-lg border border-border-strong bg-card px-3 py-1 text-[12px] font-medium text-foreground hover:bg-muted"
              >
                Manage in Company Brain
                <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-hidden">
            <div className="mx-auto flex w-full max-w-[1360px] flex-col px-4 py-4 sm:px-6 lg:h-full lg:min-h-0 lg:px-8">
              <ResizableSplitPane
                storageKey="rr.projectBrain.inheritedSplit.v1"
                defaultLeftPercent={56}
                minLeftPx={380}
                minRightPx={320}
                disableInnerScroll
                className="lg:min-h-0 lg:flex-1"
                leftClassName="lg:min-h-0"
                rightClassName="lg:min-h-0"
                left={
                  <div
                    data-testid="project-brain-inherited-list"
                    className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs"
                  >
                    {visibleCompanyEntries.length === 0 ? (
                      <div className="flex flex-1 flex-col items-center justify-center px-5 py-12 text-center">
                        <p className="text-[13px] font-medium text-foreground">
                          No inherited Company Brain sources match your filter.
                        </p>
                      </div>
                    ) : (
                      <div className="min-h-0 flex-1 divide-y divide-border/75 overflow-y-auto overscroll-contain">
                        {visibleCompanyEntries.map((entry) => {
                          const active = selectedCompanyEntry?.id === entry.id
                          const title = entry.kind === "item" ? entry.item.title : entry.doc.title
                          const summary =
                            entry.kind === "item" ? entry.item.content : entry.doc.summary
                          const vis =
                            entry.kind === "item"
                              ? visibilityBadge(entry.item.visibility, entry.item.channelTarget)
                              : visibilityBadge(entry.doc.visibility, entry.doc.channelTarget)

                          return (
                            <button
                              key={entry.id}
                              type="button"
                              data-testid={`project-brain-inherited-row-${entry.id}`}
                              onClick={() => setSelectedCompanyKey(entry.id)}
                              className={cn(
                                "flex w-full cursor-pointer items-start justify-between gap-3 px-4 py-3.5 text-left transition-colors",
                                active ? "bg-muted/60" : "hover:bg-muted/30",
                              )}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10.5px] font-medium text-foreground/80">
                                    Company · {entry.kind === "doc" ? "Document" : entry.item.category}
                                  </span>
                                  <span className={cn("rounded px-1.5 py-0.5 text-[10.5px] font-medium", vis.cls)}>
                                    {vis.label}
                                  </span>
                                  <span className="rounded border border-border px-1.5 py-0.5 text-[10.5px] text-muted-foreground">
                                    Read-only
                                  </span>
                                </div>
                                <p className="mt-1.5 text-[13.5px] font-semibold text-foreground">{title}</p>
                                <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-muted-foreground">
                                  {summary}
                                </p>
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    )}

                    <ListPaginationBar
                      shown={visibleCompanyEntries.length}
                      total={companyEntries.length}
                      pageSize={PAGE_SIZE}
                      itemLabel="inherited sources"
                      testId="project-brain-inherited-pagination"
                      onLoadMore={() => setVisibleLimit((n) => n + PAGE_SIZE)}
                    />
                  </div>
                }
                right={
                  <aside className="flex min-h-[380px] flex-1 flex-col overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs lg:min-h-0">
                    {!selectedCompanyEntry ? (
                      <div className="flex flex-1 items-center justify-center px-5 py-12 text-center text-[12.5px] text-muted-foreground">
                        Select an inherited Company Brain source to read.
                      </div>
                    ) : (
                      <>
                        <div className="shrink-0 border-b border-border/80 px-5 py-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-foreground/80">
                              Inherited from {org.name} Company Brain
                            </span>
                            <span className="rounded border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground">
                              Read-only
                            </span>
                          </div>
                          <h2 className="mt-2 text-[16px] font-semibold tracking-tight text-foreground">
                            {selectedCompanyEntry.kind === "item"
                              ? selectedCompanyEntry.item.title
                              : selectedCompanyEntry.doc.title}
                          </h2>
                          <p className="mt-1 text-[12px] text-muted-foreground">
                            Updated{" "}
                            {formatShortTime(
                              selectedCompanyEntry.kind === "item"
                                ? selectedCompanyEntry.item.updatedAt
                                : selectedCompanyEntry.doc.updatedAt,
                            )}
                          </p>
                        </div>
                        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
                          <div className="rounded-lg border border-border bg-background/60 p-3.5 text-[13px] leading-relaxed text-foreground/90">
                            {selectedCompanyEntry.kind === "item"
                              ? selectedCompanyEntry.item.content
                              : selectedCompanyEntry.doc.content}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center justify-end border-t border-border/80 bg-card px-5 py-3.5">
                          <a
                            href={companyBrainHref}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-3 py-1.5 text-[12px] font-medium text-foreground hover:bg-muted"
                          >
                            Manage in Company Brain
                            <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
                          </a>
                        </div>
                      </>
                    )}
                  </aside>
                }
              />
            </div>
          </div>
        </div>
      )}

      {tab === "activity" && (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[960px] space-y-5">
            {/* Compact & Snapshots Card */}
            <div className="rounded-xl border border-border-strong/75 bg-card p-5 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-[15px] font-semibold text-foreground">
                    Reversible Compact &amp; Rollback Snapshots
                  </h2>
                  <p className="mt-0.5 text-[12.5px] text-muted-foreground">
                    {compactPreview.duplicateGroups.length} duplicate groups · {compactPreview.staleItems.length} stale
                    candidates · {compactPreview.protectedPinnedItems.length} pinned items protected.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCompactOpen(true)}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-foreground px-3.5 text-[12.5px] font-medium text-background hover:bg-foreground/90"
                >
                  <SparklesIcon className="size-3.5" aria-hidden="true" />
                  Preview &amp; Run Compact
                </button>
              </div>

              {projectState.snapshots.length > 0 && (
                <div className="mt-4 space-y-2 border-t border-border/70 pt-4">
                  <div className="text-[12px] font-medium text-muted-foreground">
                    Saved snapshots ({projectState.snapshots.length})
                  </div>
                  {projectState.snapshots.map((snap) => (
                    <div
                      key={snap.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/80 bg-background px-3.5 py-2.5 text-[12.5px]"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-foreground">{snap.label}</p>
                        <p className="text-[11.5px] text-muted-foreground">
                          Saved {formatShortTime(snap.createdAt)} · {snap.items.length} items, {snap.docs.length} docs
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleUndoSnapshot(snap.id)}
                        className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-card px-3 text-[12px] font-medium text-foreground hover:bg-muted"
                      >
                        <RotateCcwIcon className="size-3.5" aria-hidden="true" />
                        Undo snapshot
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Activity Audit Log */}
            <div className="rounded-xl border border-border-strong/75 bg-card p-5 shadow-xs">
              <div className="flex items-center gap-2">
                <HistoryIcon className="size-4 text-muted-foreground" aria-hidden="true" />
                <h2 className="text-[15px] font-semibold text-foreground">Project Brain Audit Log</h2>
              </div>
              <ul className="mt-3 divide-y divide-border/70">
                {projectState.activity.map((entry) => (
                  <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-[13px]">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground/80">
                        {actionLabel(entry.action)}
                      </span>
                      <span className="text-foreground/90">{entry.detail}</span>
                    </div>
                    <span className="shrink-0 text-[11.5px] tabular-nums text-muted-foreground">
                      {formatShortTime(entry.at)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      {importOpen && (
        <ProjectBrainImportModal
          orgSlug={org.slug}
          projectId={project.id}
          projectName={project.name}
          projectState={projectState}
          onClose={() => setImportOpen(false)}
          onImported={(summary) => setNotice(summary)}
        />
      )}

      {recallOpen && (
        <ProjectBrainRecallModal
          projectName={project.name}
          projectState={projectState}
          companyState={companyState}
          onClose={() => setRecallOpen(false)}
        />
      )}

      {compactOpen && (
        <ProjectBrainCompactModal
          orgSlug={org.slug}
          projectId={project.id}
          projectName={project.name}
          projectState={projectState}
          onClose={() => setCompactOpen(false)}
          onCompacted={(snapId, summary) => {
            setLastCompactSnapshotId(snapId)
            setNotice(summary)
          }}
        />
      )}

      {promoteTarget && (
        <ProjectBrainPromoteModal
          orgSlug={org.slug}
          projectId={project.id}
          projectName={project.name}
          item={promoteTarget}
          companyState={companyState}
          onClose={() => setPromoteTarget(null)}
          onPromoted={(summary) => setNotice(summary)}
        />
      )}
    </section>
  )
}
