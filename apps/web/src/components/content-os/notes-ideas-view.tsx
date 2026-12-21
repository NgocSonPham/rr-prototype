"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import {
  LayoutGridIcon,
  LightbulbIcon,
  PlusIcon,
  RadioIcon,
  SparklesIcon,
  SquareKanbanIcon,
  XIcon,
} from "lucide-react"
import { cn } from "../../lib/utils"
import { KanbanBoard, type KanbanCard, type KanbanColumnDef } from "../ui/kanban-board"
import { ListSearchInput, ListSortPopover } from "../shell/list-controls"
import { PageHeader } from "../shell/page-header"
import { FloatingStatusToast } from "../ui/floating-status-toast"
import { RichSelect } from "../ui/rich-select"
import { MultiFilterPopover, type MultiFilterGroup } from "./multi-filter-popover"
import {
  AssetImg,
  GridBackdrop,
  PlatformChip,
  formatShortDate,
} from "./shared"
import { PostComposerModal } from "./post-composer-modal"
import {
  BOOK2_PROJECT_ID,
  DEFAULT_CONTENT_TEMPLATES,
  DEFAULT_TREND_FEEDS,
  DEMO_BRAND_ASSETS,
  filterIdeasByScope,
  generateScoutIdea,
  getServerIdeas,
  loadIdeas,
  moveIdeaGroup,
  saveIdea,
  subscribeIdeas,
  type ContentItem,
  type ContentOriginType,
  type ContentPlatform,
  type ContentScopeContext,
  type IdeaGroup,
  type IdeaNote,
} from "../../lib/content-os"

type NotesTab = "ideas" | "templates" | "feeds"
type NotesViewMode = "board" | "gallery"

const IDEA_GROUPS: ReadonlyArray<{ id: IdeaGroup; label: string; dotClassName: string }> = [
  { id: "unassigned", label: "Unassigned", dotClassName: "bg-slate-400" },
  { id: "todo", label: "To Do", dotClassName: "bg-amber-500" },
  { id: "in_progress", label: "In Progress", dotClassName: "bg-sky-500" },
  { id: "done", label: "Done", dotClassName: "bg-emerald-500" },
]

const GROUP_LABELS: Record<IdeaGroup, string> = {
  unassigned: "Unassigned",
  todo: "To Do",
  in_progress: "In Progress",
  done: "Done",
}

const TAG_PRESETS = [
  "Video",
  "LinkedIn",
  "Carousel",
  "Email",
  "Newsletter",
  "Trend",
  "Studio",
]

const IDEA_SORT_OPTIONS = [
  { value: "updated", label: "Recently updated" },
  { value: "oldest", label: "Oldest first" },
] as const

function resolveDefaultIdeaProjectId(
  scope: ContentScopeContext,
  defaultProjectId?: string,
): string | null {
  if (
    scope.activeProjectId &&
    (scope.canSeeAllProjects || scope.allowedProjectIds.includes(scope.activeProjectId))
  ) {
    return scope.activeProjectId
  }
  if (!scope.canSeeAllProjects) return scope.allowedProjectIds[0] ?? null
  return defaultProjectId ?? BOOK2_PROJECT_ID
}

function IdeaEditorModal({
  orgSlug,
  idea,
  initialGroup,
  scope,
  defaultProjectId,
  onClose,
  onSaved,
  onCreatePost,
}: {
  orgSlug: string
  idea: IdeaNote | null
  initialGroup: IdeaGroup
  scope: ContentScopeContext
  defaultProjectId?: string
  onClose: () => void
  onSaved: (saved: IdeaNote, message: string) => void
  onCreatePost: (draft: {
    title: string
    note: string
    mediaUrl: string | null
    tag: string
  }) => void
}) {
  const [group, setGroup] = React.useState<IdeaGroup>(idea?.group ?? initialGroup)
  const [tag, setTag] = React.useState<string>(idea?.tag ?? TAG_PRESETS[0]!)
  const [title, setTitle] = React.useState(idea?.title ?? "")
  const [note, setNote] = React.useState(idea?.note ?? "")
  const [mediaUrl, setMediaUrl] = React.useState<string | null>(idea?.mediaUrl ?? null)
  const [showAi, setShowAi] = React.useState(false)
  const openedAtRef = React.useRef(0)

  React.useEffect(() => {
    openedAtRef.current = Date.now()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) onClose()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [onClose])

  const tagOptions = (() => {
    const set = new Set(TAG_PRESETS)
    if (idea?.tag) set.add(idea.tag)
    return Array.from(set)
  })()

  const aiAngle = title.trim()
    ? `Lead with one concrete scene behind "${title.trim()}" and name the single rule that changed the result.`
    : "Lead with one concrete scene from your week and name the single rule that changed the result."
  const aiCta =
    tag === "Email"
      ? "Invite readers to reply with the one workflow they will simplify this week."
      : "Invite readers to save the checklist and share it with one teammate."

  const persist = (groupOverride: IdeaGroup): IdeaNote => {
    const resolvedTitle = title.trim() || "Untitled idea"
    return saveIdea(orgSlug, {
      id: idea?.id,
      projectId: idea ? idea.projectId : resolveDefaultIdeaProjectId(scope, defaultProjectId),
      group: groupOverride,
      tag,
      title: resolvedTitle,
      note: note.trim(),
      mediaUrl,
      source: idea?.source ?? "Manual Note",
    })
  }

  const modal = (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-5"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && Date.now() - openedAtRef.current > 250) {
          onClose()
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={idea ? "Edit idea" : "New idea"}
        data-testid="idea-editor-modal"
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border-strong/75 bg-card shadow-2xl"
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/75 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <RichSelect
              ariaLabel="Idea group"
              testId="idea-group-select"
              size="sm"
              minMenuWidth={180}
              className="w-36"
              value={group}
              onChange={(val) => setGroup(val as IdeaGroup)}
              options={IDEA_GROUPS.map((entry) => ({
                value: entry.id,
                label: GROUP_LABELS[entry.id],
                dotClassName:
                  entry.id === "done"
                    ? "bg-emerald-500"
                    : entry.id === "in_progress"
                      ? "bg-amber-500"
                      : entry.id === "todo"
                        ? "bg-sky-500"
                        : "bg-slate-400",
              }))}
            />
            <RichSelect
              ariaLabel="Idea tag"
              testId="idea-tag-select"
              size="sm"
              minMenuWidth={180}
              className="w-36"
              value={tag}
              onChange={(val) => setTag(val)}
              options={tagOptions.map((option) => ({
                value: option,
                label: option,
              }))}
            />
          </div>
          <button
            type="button"
            aria-label="Close idea editor"
            data-testid="idea-modal-close-btn"
            onClick={onClose}
            className="grid size-7 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-4" strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          <input
            type="text"
            aria-label="Idea title"
            data-testid="idea-title-input"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Untitled idea"
            className="w-full border-0 bg-transparent text-[20px] font-semibold tracking-[-0.015em] text-foreground outline-none placeholder:text-muted-foreground"
          />
          <textarea
            aria-label="Idea note"
            data-testid="idea-note-input"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={6}
            placeholder="Write the note"
            className="mt-1 min-h-[140px] w-full resize-none border-0 bg-transparent text-[13px] leading-relaxed text-foreground outline-none placeholder:text-muted-foreground"
          />

          <div className="mt-2">
            <div className="mb-1.5 text-[11px] font-semibold text-muted-foreground">Brand assets</div>
            <div className="grid max-h-28 grid-cols-6 gap-1.5 overflow-y-auto rounded-lg border border-border/70 bg-muted/20 p-1.5">
              {DEMO_BRAND_ASSETS.map((asset) => {
                const selected = mediaUrl === asset.url
                return (
                  <button
                    key={asset.id}
                    type="button"
                    title={asset.name}
                    data-testid={`idea-media-${asset.id}`}
                    aria-pressed={selected}
                    onClick={() => setMediaUrl(selected ? null : asset.url)}
                    className={cn(
                      "aspect-square cursor-pointer overflow-hidden rounded-md border-2 bg-muted transition-all",
                      selected ? "border-primary" : "border-transparent hover:border-border-strong",
                    )}
                  >
                    <AssetImg src={asset.url} alt={asset.name} className="size-full object-cover" />
                  </button>
                )
              })}
            </div>
          </div>

          {showAi ? (
            <div
              data-testid="idea-ai-panel"
              className="mt-3 space-y-1.5 rounded-xl border border-primary/25 bg-primary-soft/30 p-3 text-[12px]"
            >
              <div>
                <span className="font-semibold text-foreground">Angle: </span>
                <span className="text-foreground/85">{aiAngle}</span>
              </div>
              <div>
                <span className="font-semibold text-foreground">CTA: </span>
                <span className="text-foreground/85">{aiCta}</span>
              </div>
              <button
                type="button"
                data-testid="idea-ai-add-btn"
                onClick={() => {
                  const addition = `${aiAngle} ${aiCta}`
                  setNote((prev) => (prev.trim() ? `${prev.trim()}\n\n${addition}` : addition))
                  setShowAi(false)
                }}
                className="cursor-pointer text-[11.5px] font-semibold text-primary hover:underline"
              >
                Add to note
              </button>
            </div>
          ) : null}
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border/75 px-4 py-3">
          <button
            type="button"
            data-testid="idea-ai-assistant-btn"
            onClick={() => setShowAi((prev) => !prev)}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/75 bg-card px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
          >
            <SparklesIcon className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
            AI Assistant
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="idea-create-post-btn"
              onClick={() => {
                const saved = persist("done")
                onCreatePost({
                  title: saved.title,
                  note: saved.note,
                  mediaUrl: saved.mediaUrl,
                  tag: saved.tag,
                })
                onClose()
              }}
              className="inline-flex h-8 cursor-pointer items-center rounded-lg bg-primary px-3 text-[12px] font-semibold text-primary-foreground hover:bg-primary/90"
            >
              Create Post
            </button>
            <button
              type="button"
              data-testid="idea-save-btn"
              onClick={() => {
                const saved = persist(group)
                onSaved(saved, "Idea saved.")
                onClose()
              }}
              className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-border-strong/80 bg-card px-3 text-[12px] font-medium text-foreground hover:bg-muted"
            >
              Save Idea
            </button>
          </div>
        </div>
      </div>
    </div>
  )

  return typeof document !== "undefined" ? createPortal(modal, document.body) : modal
}

export function NotesIdeasView({
  orgSlug,
  scope,
  projects,
  defaultProjectId,
  defaultProjectName,
  onPostCreated,
  initialEmpty = false,
  initialTab = "ideas",
  initialView = "board",
}: {
  orgSlug: string
  scope: ContentScopeContext
  projects: Array<{ id: string; name: string }>
  defaultProjectId?: string
  defaultProjectName?: string
  onPostCreated?: (item: ContentItem) => void
  initialEmpty?: boolean
  initialTab?: NotesTab
  initialView?: NotesViewMode
}) {
  const subscribe = React.useCallback(
    (listener: () => void) => subscribeIdeas(orgSlug, listener),
    [orgSlug],
  )
  const getSnapshot = React.useCallback(
    () => loadIdeas(orgSlug, defaultProjectId),
    [orgSlug, defaultProjectId],
  )
  const getServerSnapshot = React.useCallback(
    () => getServerIdeas(orgSlug, defaultProjectId),
    [orgSlug, defaultProjectId],
  )
  const storeIdeas = React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
  const sourceIdeas = React.useMemo(
    () => (initialEmpty ? [] : storeIdeas),
    [initialEmpty, storeIdeas],
  )

  const [activeTab, setActiveTab] = React.useState<NotesTab>(initialTab)
  const [viewMode, setViewMode] = React.useState<NotesViewMode>(initialView)
  const [search, setSearch] = React.useState("")
  const [tagFilters, setTagFilters] = React.useState<string[]>([])
  const [groupFilters, setGroupFilters] = React.useState<IdeaGroup[]>([])
  const [sortBy, setSortBy] = React.useState<"updated" | "oldest">("updated")
  const [ideaModal, setIdeaModal] = React.useState<{
    idea: IdeaNote | null
    initialGroup: IdeaGroup
  } | null>(null)
  const [composer, setComposer] = React.useState<{
    platform?: ContentPlatform
    title?: string
    copy?: string
    media?: string | null
    originType?: ContentOriginType
    originLabel?: string
    originHref?: string | null
  } | null>(null)
  const [toast, setToast] = React.useState<string | null>(null)

  const scopedIdeas = React.useMemo(
    () => filterIdeasByScope(sourceIdeas, scope),
    [sourceIdeas, scope],
  )
  const visibleIdeas = React.useMemo(() => {
    let list = scopedIdeas
    if (tagFilters.length > 0) {
      list = list.filter((idea) => tagFilters.includes(idea.tag))
    }
    if (groupFilters.length > 0) {
      list = list.filter((idea) => groupFilters.includes(idea.group))
    }
    const q = search.trim().toLowerCase()
    if (q) {
      list = list.filter((idea) =>
        `${idea.title} ${idea.note} ${idea.tag} ${idea.source}`.toLowerCase().includes(q),
      )
    }
    return [...list].sort((a, b) =>
      sortBy === "updated"
        ? b.updatedAt.localeCompare(a.updatedAt)
        : a.updatedAt.localeCompare(b.updatedAt),
    )
  }, [scopedIdeas, tagFilters, groupFilters, search, sortBy])

  const tagOptions = React.useMemo(() => {
    const set = new Set<string>()
    for (const idea of scopedIdeas) set.add(idea.tag)
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [scopedIdeas])

  const filterGroups = React.useMemo<MultiFilterGroup[]>(
    () => [
      {
        id: "tag",
        label: "Tags",
        values: tagFilters,
        options: tagOptions.map((tag) => ({
          value: tag,
          label: tag,
          count: scopedIdeas.filter((idea) => idea.tag === tag).length,
        })),
      },
      {
        id: "group",
        label: "Group",
        values: groupFilters,
        options: IDEA_GROUPS.map((group) => ({
          value: group.id,
          label: group.label,
          count: scopedIdeas.filter((idea) => idea.group === group.id).length,
        })),
      },
    ],
    [groupFilters, scopedIdeas, tagFilters, tagOptions],
  )

  const activeFilterCount = tagFilters.length + groupFilters.length
  const activeFilterSummary = React.useMemo<string[]>(() => {
    const summary: string[] = []
    for (const tag of tagFilters) summary.push(`Tag: ${tag}`)
    for (const group of groupFilters) summary.push(`Group: ${GROUP_LABELS[group]}`)
    return summary
  }, [groupFilters, tagFilters])

  const clearAllFilters = React.useCallback(() => {
    setTagFilters([])
    setGroupFilters([])
  }, [])

  const handleGenerateIdeas = () => {
    const projectId = resolveDefaultIdeaProjectId(scope, defaultProjectId)
    generateScoutIdea(orgSlug, projectId, defaultProjectId)
    setActiveTab("ideas")
    setTagFilters([])
    setGroupFilters([])
    setSearch("")
    setToast("Scout added one idea.")
  }

  const openNewIdea = (group: IdeaGroup = "unassigned") => {
    setIdeaModal({ idea: null, initialGroup: group })
  }

  const handleIdeaSaved = (_saved: IdeaNote, message: string) => {
    setToast(message)
  }

  const handleCreatePostFromIdea = (draft: {
    title: string
    note: string
    mediaUrl: string | null
    tag: string
  }) => {
    setIdeaModal(null)
    setComposer({
      platform: "linkedin",
      title: draft.title,
      copy: draft.note,
      media: draft.mediaUrl,
      originType: "idea",
      originLabel: `Idea Vault · ${draft.tag}`,
      originHref: "/content/ideas",
    })
  }

  const renderIdeaCard = (idea: IdeaNote, gallery = false) => (
    <button
      type="button"
      data-testid={`idea-card-${idea.id}`}
      onClick={() => setIdeaModal({ idea, initialGroup: idea.group })}
      className="w-full cursor-pointer rounded-lg border border-border/75 bg-card p-2.5 text-left shadow-2xs transition-colors hover:border-border-strong"
    >
      {idea.mediaUrl ? (
        <div
          className={cn(
            "mb-2 overflow-hidden rounded-md bg-muted",
            gallery ? "h-32" : "h-20",
          )}
        >
          <AssetImg src={idea.mediaUrl} alt={idea.title} className="size-full object-cover" />
        </div>
      ) : null}
      <div className="line-clamp-2 text-[12.5px] leading-snug font-semibold text-foreground">
        {idea.title}
      </div>
      <div className="mt-1 line-clamp-2 text-[11.5px] leading-snug text-muted-foreground">
        {idea.note}
      </div>
      <div className="mt-2 flex items-center justify-between gap-2 text-[10.5px]">
        <span className="rounded-md bg-muted px-1.5 py-0.5 font-medium text-foreground/80">
          {idea.tag}
        </span>
        <span className="text-muted-foreground">{formatShortDate(idea.updatedAt)}</span>
      </div>
    </button>
  )

  const kanbanColumns: KanbanColumnDef[] = IDEA_GROUPS.map((group) => ({
    id: group.id,
    label: group.label,
    dotClassName: group.dotClassName,
    count: visibleIdeas.filter((idea) => idea.group === group.id).length,
    footer: (
      <button
        type="button"
        data-testid={`idea-add-${group.id}`}
        onClick={() => openNewIdea(group.id)}
        className="flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg border border-dashed border-border-strong/60 py-1.5 text-[11.5px] font-medium text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
      >
        <PlusIcon className="size-3" strokeWidth={2} aria-hidden="true" />
        New Idea
      </button>
    ),
  }))

  const kanbanCards: KanbanCard[] = visibleIdeas.map((idea) => ({
    id: idea.id,
    columnId: idea.group,
    content: renderIdeaCard(idea),
  }))

  return (
    <section
      data-testid="notes-ideas-view"
      className="flex h-full min-h-0 w-full flex-col bg-muted/25"
    >
      <PageHeader
        testId="notes-ideas-header"
        title="Notes & Ideas"
        icon={
          <LightbulbIcon
            className="size-4"
            strokeWidth={1.8}
            aria-hidden="true"
          />
        }
        iconClassName="bg-amber-500/12 text-amber-600 dark:text-amber-400"
        actions={
          <>
            <button
              type="button"
              data-testid="notes-generate-btn"
              onClick={handleGenerateIdeas}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/75 bg-card px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
            >
              <SparklesIcon className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
              Generate Ideas
            </button>
            <button
              type="button"
              data-testid="notes-new-idea-btn"
              onClick={() => openNewIdea("unassigned")}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 text-[12px] font-semibold text-primary-foreground hover:bg-primary/90"
            >
              <PlusIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
              New Idea
            </button>
          </>
        }
        tabs={[
          { id: "ideas", label: "Ideas", testId: "notes-tab-ideas" },
          { id: "templates", label: "Templates", testId: "notes-tab-templates" },
          { id: "feeds", label: "Feeds", testId: "notes-tab-feeds" },
        ]}
        activeTab={activeTab}
        onTabChange={(id) => setActiveTab(id as NotesTab)}
        tablistLabel="Notes and ideas tabs"
        controls={
          <>
            <ListSearchInput
              ariaLabel="Search ideas"
              testId="notes-search-input"
              value={search}
              onChange={setSearch}
              placeholder="Search"
              className="w-28 min-w-0 sm:w-36"
            />
            <MultiFilterPopover
              testId="notes-filter-popover"
              groups={filterGroups}
              activeCount={activeFilterCount}
              activeSummary={activeFilterSummary}
              align="left"
              onChange={(groupId, nextValues) => {
                if (groupId === "tag") setTagFilters(nextValues)
                else if (groupId === "group") setGroupFilters(nextValues as IdeaGroup[])
              }}
              onReset={clearAllFilters}
            />
            <ListSortPopover
              testId="notes-sort-popover"
              value={sortBy}
              options={IDEA_SORT_OPTIONS}
              align="right"
              onChange={(value) => setSortBy(value as "updated" | "oldest")}
            />
            <div
              role="group"
              aria-label="Ideas view mode"
              className="inline-flex h-8 items-center rounded-lg border border-border-strong/70 bg-muted/40 p-0.5"
            >
              <button
                type="button"
                data-testid="notes-view-board"
                aria-pressed={viewMode === "board"}
                onClick={() => setViewMode("board")}
                className={cn(
                  "inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-[11.5px] font-medium transition-colors",
                  viewMode === "board"
                    ? "bg-card text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <SquareKanbanIcon className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
                Board
              </button>
              <button
                type="button"
                data-testid="notes-view-gallery"
                aria-pressed={viewMode === "gallery"}
                onClick={() => setViewMode("gallery")}
                className={cn(
                  "inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-[11.5px] font-medium transition-colors",
                  viewMode === "gallery"
                    ? "bg-card text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <LayoutGridIcon className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
                Gallery
              </button>
            </div>
          </>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 lg:px-8">
        <div className="mx-auto w-full max-w-[1280px]">
          {activeTab === "ideas" ? (
            scopedIdeas.length === 0 ? (
              <div className="flex items-center justify-center py-8">
                <div
                  data-testid="notes-ideas-empty"
                  className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-border/75 bg-card px-6 py-12 text-center shadow-xs"
                >
                  <GridBackdrop />
                  <div className="relative flex flex-col items-center">
                    <span className="grid size-10 place-items-center rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-400">
                      <LightbulbIcon className="size-5" strokeWidth={1.8} aria-hidden="true" />
                    </span>
                    <h2 className="mt-3 text-[16px] font-semibold text-foreground">
                      Plan your next posts
                    </h2>
                    <p className="mt-1 text-[12.5px] text-muted-foreground">
                      Save rough notes and ideas before writing.
                    </p>
                    <div className="mt-4 flex items-center gap-2">
                      <button
                        type="button"
                        data-testid="notes-empty-new-idea-btn"
                        onClick={() => openNewIdea("unassigned")}
                        className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 text-[12px] font-semibold text-primary-foreground hover:bg-primary/90"
                      >
                        <PlusIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
                        New Idea
                      </button>
                      <button
                        type="button"
                        data-testid="notes-empty-generate-btn"
                        onClick={handleGenerateIdeas}
                        className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/75 bg-card px-3 text-[12px] font-medium text-foreground hover:bg-muted"
                      >
                        <SparklesIcon className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
                        Generate Ideas
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : viewMode === "gallery" ? (
              <div
                data-testid="notes-gallery"
                className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
              >
                {visibleIdeas.map((idea) => (
                  <div key={idea.id}>{renderIdeaCard(idea, true)}</div>
                ))}
              </div>
            ) : (
              <KanbanBoard
                testId="ideas-kanban"
                columns={kanbanColumns}
                cards={kanbanCards}
                onMoveCard={(cardId, toColumnId) => {
                  moveIdeaGroup(orgSlug, cardId, toColumnId as IdeaGroup)
                  setToast("Idea moved.")
                }}
              />
            )
          ) : null}

          {activeTab === "templates" ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {DEFAULT_CONTENT_TEMPLATES.map((template) => (
                <div
                  key={template.id}
                  data-testid={`template-card-${template.id}`}
                  className="flex flex-col rounded-xl border border-border/75 bg-card p-4 shadow-2xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-foreground">
                      {template.name}
                    </span>
                    <PlatformChip platform={template.platform} />
                  </div>
                  <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                    {template.summary}
                  </p>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground">
                      {template.skillLabel}
                    </span>
                    <button
                      type="button"
                      data-testid={`template-use-${template.id}`}
                      onClick={() => {
                        setComposer({
                          platform: template.platform,
                          title: template.name,
                          copy: template.starterCopy,
                          originType: "manual",
                          originLabel: `Template · ${template.name}`,
                          originHref: null,
                        })
                      }}
                      className="inline-flex h-8 cursor-pointer items-center rounded-lg bg-primary px-3 text-[12px] font-semibold text-primary-foreground hover:bg-primary/90"
                    >
                      Use Template
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {activeTab === "feeds" ? (
            <div
              data-testid="feeds-list"
              className="divide-y divide-border/65 overflow-hidden rounded-xl border border-border/75 bg-card shadow-2xs"
            >
              {DEFAULT_TREND_FEEDS.map((feed) => (
                <div
                  key={feed.id}
                  data-testid={`feed-row-${feed.id}`}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={cn(
                        "size-2 shrink-0 rounded-full",
                        feed.active ? "bg-emerald-500" : "bg-muted-foreground/45",
                      )}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-[12.5px] font-semibold text-foreground">
                        {feed.name}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <RadioIcon className="size-3" strokeWidth={1.8} aria-hidden="true" />
                        <span>{feed.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {feed.signalsToday} signals today
                        </span>
                        {!feed.active ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Paused</span>
                          </>
                        ) : null}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid={`feed-save-${feed.id}`}
                    onClick={() => {
                      saveIdea(orgSlug, {
                        projectId: resolveDefaultIdeaProjectId(scope, defaultProjectId),
                        group: "unassigned",
                        tag: "Trend",
                        title: feed.name,
                        note: `Signals from ${feed.category}. ${feed.signalsToday} signals today.`,
                        mediaUrl: null,
                        source: `Feed · ${feed.name}`,
                      })
                      setToast("Saved to ideas.")
                    }}
                    className="inline-flex h-8 shrink-0 cursor-pointer items-center rounded-lg border border-border-strong/75 bg-card px-2.5 text-[11.5px] font-medium text-foreground hover:bg-muted"
                  >
                    Save to Ideas
                  </button>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {ideaModal ? (
        <IdeaEditorModal
          orgSlug={orgSlug}
          idea={ideaModal.idea}
          initialGroup={ideaModal.initialGroup}
          scope={scope}
          defaultProjectId={defaultProjectId}
          onClose={() => setIdeaModal(null)}
          onSaved={handleIdeaSaved}
          onCreatePost={handleCreatePostFromIdea}
        />
      ) : null}

      {composer ? (
        <PostComposerModal
          orgSlug={orgSlug}
          orgName="WorkOptional.ai"
          scope={scope}
          projects={projects}
          defaultProjectId={defaultProjectId}
          defaultProjectName={defaultProjectName}
          prefillPlatform={composer.platform}
          prefillTitle={composer.title}
          prefillCopy={composer.copy}
          prefillMedia={composer.media}
          originType={composer.originType}
          originLabel={composer.originLabel}
          originHref={composer.originHref}
          onSaved={(saved, message) => {
            const first = Array.isArray(saved) ? saved[0] : saved
            if (first && !Array.isArray(saved)) onPostCreated?.(first)
            setToast(message)
            setComposer(null)
          }}
          onClose={() => setComposer(null)}
        />
      ) : null}

      <FloatingStatusToast
        message={toast}
        onDismiss={() => setToast(null)}
        testId="notes-ideas-toast"
      />
    </section>
  )
}
