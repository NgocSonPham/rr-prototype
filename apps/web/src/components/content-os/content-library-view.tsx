"use client"

import { FinalReview } from "../approvals/review-decision"
import { Insights } from "./post-insights"
import { sourceThread } from "@/lib/mock/demo-assistant"
import * as React from "react"
import {
  AlertCircleIcon,
  CalendarClock, MoreHorizontal,
  CopyIcon,

  LibraryIcon,
  PencilIcon,
  PlusIcon, MessageCircle, Megaphone,
  SendIcon,
} from "lucide-react"
import { cn } from "../../lib/utils"
import {

  PlatformIcon, PLATFORM_META,

} from "../schedule/platform-badge"
import { ResizableSplitPane } from "../shell/resizable-split-pane"
import { ListSearchInput, ListSortPopover } from "../shell/list-controls"
import { PageHeader } from "../shell/page-header"
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "../ui/dropdown-menu"
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover"
import { DatePicker, TimePicker } from "../ui/date-time-picker"
import { FloatingStatusToast } from "../ui/floating-status-toast"
import { RichSelect } from "../ui/rich-select"
import { ContentPostEditorView, FullPreview, channels } from "./content-post-editor-view"
import { useProjectCampaignsStore } from "@/lib/project-os/project-campaigns-store"
import {
  AssetImg,
  BrandPostPreviewCard,
  GridBackdrop,

  StatusPills,
  formatLongDate,
} from "./shared"

import { PostComposerModal } from "./post-composer-modal"
import {
  countContentItemsByTab,
  duplicateContentItem,
  filterContentItems,
  getServerContentItems,
  loadContentItems,
  publishContentItemNow,
  scheduleContentItem,
  submitContentForGo,
  subscribeContentItems,
  updateContentItem,
  type ContentItem,
  approvedCampaignContent, groupPosts, groupFor, historyFor, typeOfPost, TYPES, scheduledSlot,
  type ContentPlatform,
  type ContentScopeContext,
} from "../../lib/content-os"

type LibraryTab = "unscheduled" | "all" | "drafts" | "approval" | "scheduled" | "published"

const TAB_DEFS: ReadonlyArray<{ id: Exclude<LibraryTab,"unscheduled">; label: string }> = [
  { id: "all", label: "All" },
  { id: "approval", label: "Needs Approval" },
  { id: "drafts", label: "Drafts" },
  { id: "scheduled", label: "Scheduled" },
  { id: "published", label: "Published" },
]

const approvedTabs = ["all","scheduled","unscheduled","published"].map(id=>({
  id:id as LibraryTab, label:id[0].toUpperCase()+id.slice(1),
}))
const approvedSorts = [
  { value:"soonest",label:"Schedule date (soonest)" },
  { value:"latest",label:"Schedule date (latest)" },
  { value:"updated",label:"Recently updated" },
  { value:"channel",label:"Channel" },
]
function publishTime(item:ContentItem) {
  if(!item.scheduledDate)return "Not scheduled"
  const day=new Date(item.scheduledDate+"T12:00").toLocaleDateString("en-US",{month:"short",day:"numeric"})
  return day+" · "+(item.scheduledTime || "09:30")
}

const SORT_OPTIONS = [
  { value: "updated", label: "Recently updated" },
  { value: "count", label: "Most posts" },
  { value: "pending", label: "Pending approval first" },
  { value: "title", label: "A–Z" },
] as const

function SourceLink({item}: {item: ContentItem}) {
  const thread = sourceThread(item)
  const href = "/" + item.orgSlug + (item.campaignId ? "?section=campaigns#campaigns/" + encodeURIComponent(item.campaignId) : "?thread=" + thread)
  return <a className="relative z-10 inline-flex w-fit shrink-0 text-xs font-semibold text-primary hover:underline" href={href}>See {item.campaignId ? "campaign" : "conversation"} →</a>
}

function GroupCard({group, onOpen}: {group: ReturnType<typeof groupPosts>[number]; onOpen: () => void}) {
  const {items, groupTitle, groupKind} = group
  const counts = countContentItemsByTab(items)
  const approved = items.filter(p => p.approvalStatus === "approved" && p.releaseStatus === "unscheduled").length
  const visuals = [...new Set(items.map(i => i.mediaUrl).filter((url): url is string => !!url))].slice(0,3)
  const Icon = groupKind === "campaign" ? Megaphone : MessageCircle
  return <article data-testid="content-group-card" className="group relative flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-card text-left shadow-xs transition hover:-translate-y-0.5 hover:border-rose-200 hover:shadow-md">
    <div className="relative grid aspect-[16/10] w-full gap-0.5 overflow-hidden bg-muted" style={{gridTemplateColumns:visuals.length>1?"3fr 2fr":"1fr", gridTemplateRows:visuals.length===3?"1fr 1fr":"1fr"}}>
      {visuals.map((url,i)=><AssetImg key={url} src={url} alt="" className={cn("size-full min-h-0 object-cover", !i && visuals.length===3 && "row-span-2")}/>)}
      <span className="absolute top-3 left-3 flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-xs font-medium capitalize shadow-sm"><Icon size={13}/>{groupKind}</span>
      <span className="absolute top-3 right-3 rounded-full bg-black/65 px-2.5 py-1 text-xs font-medium text-white">{items.length} {items.length===1?"post":"posts"}</span>
    </div>
    <div className="flex w-full flex-1 flex-col gap-3 p-4">
      <button onClick={onOpen} className="line-clamp-2 text-left text-[15px] leading-snug font-semibold tracking-tight after:absolute after:inset-0">{groupTitle}</button>
      <div className="flex flex-wrap gap-1.5 text-[11px] font-medium">
        {Object.entries({"Needs Approval":counts.approval, Scheduled:counts.scheduled, Draft:counts.drafts, Approved:approved, Published:counts.published}).map(([label,count])=>count>0 && <span key={label} className={cn("rounded-md px-2 py-1",label==="Needs Approval"?"bg-amber-50 text-amber-800":label==="Scheduled"?"bg-teal-50 text-teal-800":"bg-muted text-muted-foreground")}>{count} {label}</span>)}
      </div>
      <span className="mt-auto flex items-center gap-2 border-t pt-3 text-xs text-muted-foreground">
        {[...new Set(items.map(i=>i.platform))].map(platform=><PlatformIcon key={platform} platform={platform} size={16}/>)}
        <span className="ml-auto">{formatLongDate(items[0].updatedAt.slice(0,10))}</span>
      </span>
      <SourceLink item={items[0]}/>
    </div>
  </article>
}

function InspectorScheduleControls({
  item,
  orgSlug,
  onToast,
  showDate,
}: {
  showDate?:boolean
  item: ContentItem
  orgSlug: string
  onToast: (message: string) => void
}) {
  const [open,setOpen] = React.useState(false)
  const [date, setDate] = React.useState(item.scheduledDate ?? scheduledSlot().date)
  const [time, setTime] = React.useState(item.scheduledTime ?? "09:30")
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button title="Schedule" aria-label="Schedule" className="inline-flex items-center gap-1 rounded-lg border bg-card p-2 text-xs hover:bg-muted"><CalendarClock size={15}/>{showDate && publishTime(item)}</button>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex flex-wrap items-center gap-2 rounded-xl">
      <strong className="w-full text-sm">Schedule post</strong>
      <DatePicker
        value={date}
        onChange={setDate}
        ariaLabel="Schedule date"
        size="sm"
        testId="content-schedule-date-input"
      />
      <TimePicker
        value={time}
        onChange={setTime}
        ariaLabel="Schedule time"
        size="sm"
        testId="content-schedule-time-input"
      />
      <button
        type="button"
        data-testid="content-save-schedule-btn"
        onClick={() => {
          scheduleContentItem(orgSlug, item.id, date || scheduledSlot().date, time || "09:30")
          setOpen(false)
          onToast("Post scheduled.")
        }}
        className="inline-flex h-8 cursor-pointer items-center rounded-lg bg-foreground px-2.5 text-[11.5px] font-semibold text-background hover:opacity-90"
      >
        Save Schedule
      </button>
      </PopoverContent>
    </Popover>
  )
}

export function ContentLibraryView({
  orgSlug,
  orgName,
  scope,
  projects,
  defaultProjectId,
  defaultProjectName,
  onNavigateSection,
  review=false,
  initialEmpty = false,
  campaignGroup,
  initialSelection,
  initialTab = "all",
  onEditPost,
}: {
  orgSlug: string
  orgName: string
  scope: ContentScopeContext
  projects: Array<{ id: string; name: string }>
  defaultProjectId?: string
  defaultProjectName?: string
  onNavigateSection?: (href: string) => void
  review?:boolean
  initialEmpty?: boolean
  campaignGroup?: string
  initialSelection?: string | null
  initialTab?: LibraryTab
  onEditPost?: (item: ContentItem) => void
}) {
  const subscribe = React.useCallback(
    (listener: () => void) => subscribeContentItems(orgSlug, listener),
    [orgSlug],
  )
  const getSnapshot = React.useCallback(
    () => loadContentItems(orgSlug, defaultProjectId, defaultProjectName),
    [orgSlug, defaultProjectId, defaultProjectName],
  )
  const getServerSnapshot = React.useCallback(
    () => getServerContentItems(orgSlug, defaultProjectId, defaultProjectName),
    [orgSlug, defaultProjectId, defaultProjectName],
  )
  const storeItems = React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
  const items = React.useMemo(
    () => (initialEmpty ? [] : storeItems),
    [initialEmpty, storeItems],
  )

  const [activeTab, setActiveTab] = React.useState<LibraryTab>(initialTab)
  const [platform, setPlatform] = React.useState<ContentPlatform | "all">("all")
  const [source, setSource] = React.useState("all")
  const [campaign, setCampaign] = React.useState("all")
  const [contentType, setType] = React.useState("all")
  const [search, setSearch] = React.useState("")
  const [sortBy, setSortBy] = React.useState(campaignGroup?"soonest":"updated")
  const [entry] = React.useState(() => {
    if (campaignGroup || typeof window === "undefined") return
    const query = new URLSearchParams(window.location.search)
    const id = query.get("post")
    const group = groupPosts(filterContentItems(items,scope,{})).find(group=>group.items.some(item=>item.id===id))
    if (id && group) return {id, group: group.key, edit:query.get("edit")==="1"}
  })
  const [groupKey, selectGroup] = React.useState(campaignGroup ?? entry?.group ?? "")
  const [editorId, setEditorId] = React.useState(entry?.edit ? entry.id : "")
  const {campaigns} = useProjectCampaignsStore(orgSlug, defaultProjectId ?? "")
  const [scopeView, setScopeView] = React.useState<"project" | "all">(
    scope.showAllCompany ? "all" : "project",
  )
  const [deciding,decide]=React.useState(false)
  const [selectedId, setSelectedId] = React.useState<string | null>(initialSelection ?? entry?.id ?? null)
  const [composer, setComposer] = React.useState<{ editItem: ContentItem | null } | null>(null)

  const [toast, setToast] = React.useState<string | null>(null)

  const showScopeToggle = scope.canSeeAllProjects && Boolean(scope.activeProjectId)
  const effectiveScope = React.useMemo<ContentScopeContext>(
    () => ({
      ...scope,
      showAllCompany: showScopeToggle ? scopeView === "all" : Boolean(scope.showAllCompany),
    }),
    [scope, scopeView, showScopeToggle],
  )

  const scopedItems = React.useMemo(
    () => filterContentItems(items, effectiveScope, {}),
    [items, effectiveScope],
  )
  const campaignOptions = new Map(campaigns.map(c => [c.id, c.name]))
  for (const item of scopedItems) if (item.campaignId && item.campaignName) campaignOptions.set(item.campaignId, item.campaignName)
  const activeGroup = groupPosts(scopedItems).find(g=>g.key===groupKey)
  const base = campaignGroup ? approvedCampaignContent(scopedItems,campaignGroup) : activeGroup?.items ?? scopedItems
  const tabCounts = countContentItemsByTab(base)
  const filtered = filterContentItems(base, effectiveScope, { tab:activeTab==="unscheduled"?"all":activeTab, platform, source, campaign, contentType, search })
    .filter(post=>activeTab!=="unscheduled" || !post.scheduledDate)
  if(sortBy==="soonest" || sortBy==="latest") {
    const stamp=(post:ContentItem)=>post.scheduledDate+"T"+post.scheduledTime
    filtered.sort((a,b)=>!a.scheduledDate || !b.scheduledDate
      ? Number(!a.scheduledDate)-Number(!b.scheduledDate)
      : stamp(a).localeCompare(stamp(b))*(sortBy==="latest"?-1:1))
  }
  if(sortBy==="channel")filtered.sort((a,b)=>a.platform.localeCompare(b.platform))
  if (!campaignGroup && sortBy==="updated") {
    const priority=(item:ContentItem)=>item.id.startsWith("generated-")?2:item.id.startsWith("social-camp-")?1:0
    filtered.sort((a,b)=>priority(b)-priority(a))
  }
  const groups = groupPosts(filtered)
  const pending = (items: ContentItem[]) => countContentItemsByTab(items).approval
  if (sortBy === "title") {
    groups.sort((a,b)=>a.groupTitle.localeCompare(b.groupTitle))
    filtered.sort((a,b)=>a.title.localeCompare(b.title))
  } else if (sortBy === "pending") {
    groups.sort((a,b)=>pending(b.items)-pending(a.items))
    filtered.sort((a,b)=>pending([b])-pending([a]))
  } else if (sortBy === "count") groups.sort((a,b)=>b.items.length-a.items.length)

  const clearAllFilters = () => {
    setPlatform("all")
    setSource("all")
    setCampaign("all")
    setType("all")
    setSearch("")
    setActiveTab("all")
  }
  const selectedItem = filtered.find(item => item.id === selectedId) ?? filtered[0] ?? null
  const openNewPost = () => setComposer({ editItem: null })
  const openEdit = (item: ContentItem) => onEditPost ? onEditPost(item) : setEditorId(item.id)
  const editing = scopedItems.find(item=>item.id===editorId)
  if (editing) return <ContentPostEditorView item={editing} onBack={()=>{setEditorId(""); clearAllFilters()}}/>

  const handleSaved = (saved: ContentItem | ContentItem[], message: string) => {
    setToast(message)
    const first = Array.isArray(saved) ? saved[0] : saved
    if (first) {
      if (activeGroup && first.originLabel !== "Create with Ikigai") {
        const {campaignId, campaignName} = activeGroup.items[0]
        for (const item of Array.isArray(saved) ? saved : [saved]) updateContentItem(orgSlug, item.id, {campaignId, campaignName, groupTitle:activeGroup.groupTitle, groupKind:activeGroup.groupKind})
      }
      if(activeGroup && !campaignGroup && first.originLabel==="Create with Ikigai") selectGroup(first.campaignId||"chat:"+groupFor(first).groupTitle)
      clearAllFilters()
      setSelectedId(first.id)
    }
    setComposer(null)
  }

  const compact = review || !!activeGroup || !!campaignGroup
  const newPost = (
          <button
            type="button"
            data-testid="content-new-post-btn"
            onClick={openNewPost}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 max-sm:px-2 text-[12px] font-semibold text-primary-foreground shadow-2xs hover:bg-primary/90"
          >
            <PlusIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
            New Post
          </button>
  )
  const controls = <>
          <ListSearchInput
            ariaLabel="Search content"
            testId="content-search-input"
            value={search}
            onChange={setSearch}
            placeholder="Search"
            className={compact?"w-24 max-sm:w-20 min-w-0 [&_input:placeholder-shown]:pr-1":"w-32 min-w-0 sm:w-40"}
          />
          <ListSortPopover
            testId="content-sort-popover"
            value={sortBy}
            options={campaignGroup ? approvedSorts : activeGroup ? SORT_OPTIONS.filter(o=>o.value!=="count") : SORT_OPTIONS}
            align="right"
            onChange={setSortBy}
          />
  </>
  const filters = <>
        {!campaignGroup && <RichSelect ariaLabel="Content type" testId="content-type" className={compact?"min-w-0 w-24":"min-w-0 sm:w-36"} value={contentType} onChange={setType} options={[{value:"all",label:"All Types"},...TYPES.map(value=>({value,label:value}))]}/>}
        <RichSelect<ContentPlatform|"all"> ariaLabel="Channel" testId="content-channel-filter" className={campaignGroup?"min-w-0 w-32 max-sm:w-[116px] [&_button]:text-xs":compact?"min-w-0 w-28":"min-w-0 sm:w-40"} value={platform} onChange={setPlatform} options={[{value:"all",label:compact && !campaignGroup?"Channels":"All Channels"},...channels]}/>
  </>
  const header = compact ? <>
    {activeGroup && !campaignGroup && <div className="flex flex-wrap items-center gap-2 bg-card px-4 pt-3 text-sm">
      <button className="font-medium hover:text-primary" onClick={()=>{selectGroup("");clearAllFilters()}}>← Content Library</button>
      <strong className="min-w-0 truncate">/ {activeGroup.groupTitle}</strong>
      <span className="rounded-full bg-muted px-2 text-xs capitalize">{activeGroup.groupKind} · {base.length} posts</span><SourceLink item={base[0]}/>
    </div>}
    <div className="flex shrink-0 flex-wrap items-center gap-1 border-b bg-card px-6 py-1.5 [&_[data-testid=content-sort-popover-trigger]>span]:hidden">
      <div className="mr-auto flex max-w-full items-center overflow-x-auto max-sm:w-full">
        {(campaignGroup?approvedTabs:TAB_DEFS).map(tab=><button key={tab.id} data-testid={"content-tab-"+tab.id} aria-pressed={activeTab===tab.id} onClick={()=>setActiveTab(tab.id)} className="h-8 shrink-0 rounded-lg px-1.5 text-[11.5px] font-medium text-muted-foreground hover:bg-muted aria-pressed:bg-rose-50 aria-pressed:text-primary">{tab.label}</button>)}
      </div>
      {controls}{filters}{newPost}
    </div>
  </> : (
    <PageHeader
      testId="content-library-header"
      title={campaignGroup ? "Campaign posts" : activeGroup ? <button className="hover:text-primary" onClick={()=>{selectGroup("");clearAllFilters()}}>← Content Library</button> : "Content Library"}
      icon={<LibraryIcon className="size-4" strokeWidth={1.8} aria-hidden="true" />}
      actions={
        <>
          {showScopeToggle && !campaignGroup ? (
            <div
              role="group"
              aria-label="Content scope"
              className="inline-flex h-8 items-center rounded-lg border border-border-strong/70 bg-muted/40 p-0.5"
            >
              <button
                type="button"
                data-testid="content-scope-project"
                aria-pressed={scopeView === "project"}
                onClick={() => setScopeView("project")}
                className={cn(
                  "h-7 cursor-pointer rounded-md px-2.5 text-[11.5px] font-medium transition-colors",
                  scopeView === "project"
                    ? "bg-card text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                This Project
              </button>
              <button
                type="button"
                data-testid="content-scope-all"
                aria-pressed={scopeView === "all"}
                onClick={() => setScopeView("all")}
                className={cn(
                  "h-7 cursor-pointer rounded-md px-2.5 text-[11.5px] font-medium transition-colors",
                  scopeView === "all"
                    ? "bg-card text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                All
              </button>
            </div>
          ) : null}
          {newPost}
        </>
      }
      tabs={TAB_DEFS.map((tab) => ({
        id: tab.id,
        label: tab.label,
        count: tabCounts[tab.id],
        testId: `content-tab-${tab.id}`,
      }))}
      activeTab={activeTab}
      onTabChange={(id) => setActiveTab(id as LibraryTab)}
      tablistLabel="Content tabs"
      controls={
        <>
          {controls}
        </>
      }
    />
  )

  if (scopedItems.length === 0) {
    return (
      <section
        data-testid="content-library-view"
        className="flex h-full min-h-full w-full flex-col bg-muted/25"
      >
        {header}
        <div className="flex flex-1 items-center justify-center px-4 py-10">
          <div
            data-testid="content-library-empty"
            className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-border/75 bg-card px-6 py-12 text-center shadow-xs"
          >
            <GridBackdrop />
            <div className="relative flex flex-col items-center">
              <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
                <LibraryIcon className="size-5" strokeWidth={1.8} aria-hidden="true" />
              </span>
              <h2 className="mt-3 text-[16px] font-semibold text-foreground">No posts yet</h2>
              <p className="mt-1 text-[12.5px] text-muted-foreground">
                Drafts, AI outputs, and published posts appear here.
              </p>
              <div className="mt-4 flex items-center gap-2">
                <button
                  type="button"
                  data-testid="content-empty-new-post"
                  onClick={openNewPost}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 max-sm:px-2 text-[12px] font-semibold text-primary-foreground hover:bg-primary/90"
                >
                  <PlusIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
                  New Post
                </button>
                <button
                  type="button"
                  data-testid="content-empty-ideas-btn"
                  onClick={() => onNavigateSection?.("/content/ideas")}
                  className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-border-strong/75 bg-card px-3 text-[12px] font-medium text-foreground hover:bg-muted"
                >
                  Notes &amp; Ideas
                </button>
              </div>
            </div>
          </div>
        </div>
        {composer ? (
          <PostComposerModal initialCampaignId={campaignGroup}
            orgSlug={orgSlug}
            orgName={orgName}
            scope={scope}
            projects={projects}
            defaultProjectId={defaultProjectId}
            defaultProjectName={defaultProjectName}
            editItem={composer.editItem}
            onSaved={handleSaved}
            onClose={() => setComposer(null)}
          />
        ) : null}
        <FloatingStatusToast
          message={toast}
          onDismiss={() => setToast(null)}
          testId="content-library-toast"
        />
      </section>
    )
  }

  return (
    <section
      data-testid="content-library-view"
      className="flex h-full min-h-0 w-full flex-1 flex-col overflow-y-auto bg-muted/25"
    >
      {header}
      {!compact && <div className="grid grid-cols-2 gap-2 border-b bg-card px-4 py-3 sm:flex sm:flex-wrap sm:px-6">
        {!activeGroup && !campaignGroup && <>
          <RichSelect ariaLabel="Group source" className="min-w-0 sm:w-36" value={source} onChange={setSource} options={[{value:"all",label:"All Sources"},{value:"campaign",label:"Campaigns"},{value:"chat",label:"Chats"}]}/>
          <RichSelect ariaLabel="Campaign" testId="content-campaign" className="min-w-0 sm:w-48" minMenuWidth={300} value={campaign} onChange={setCampaign} options={[{value:"all",label:"All Campaigns"},{value:"standalone",label:"Standalone"},...[...campaignOptions].map(([value,label])=>({value,label}))]}/>
        </>}
        {filters}
      </div>}
      <div className="px-6 py-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
        <div className="min-h-0 w-full lg:h-full">
          {!compact ? groups.length ? <div className="grid grid-cols-1 gap-5 pb-8 md:grid-cols-2 xl:grid-cols-3">
            {groups.map(group=><GroupCard key={group.key} group={group} onOpen={()=>{selectGroup(group.key);setSelectedId(group.items[0].id);if(sortBy==="count")setSortBy("updated")}}/>)}
          </div> : <div className="py-12 text-center text-sm">No posts match. <button className="text-primary" onClick={clearAllFilters}>Clear filters</button></div> :
          <ResizableSplitPane
            storageKey="content-library-split"
            defaultLeftPercent={36}
            minLeftPx={300}
            minRightPx={420}
            disableInnerScroll
            className="min-h-0 flex-1"
            left={
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border-strong/70 bg-card shadow-xs">
                {filtered.length === 0 ? (
                  <div className="flex flex-1 flex-col items-center justify-center gap-2 px-5 py-12 text-center">
                    <AlertCircleIcon className="size-5 text-muted-foreground" strokeWidth={1.7} aria-hidden="true" />
                    <div className="text-[13px] font-medium text-foreground">No posts match</div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab("all")
                        clearAllFilters()
                        setSearch("")
                      }}
                      className="cursor-pointer text-[12px] font-medium text-primary hover:underline"
                    >
                      Clear filters
                    </button>
                  </div>
                ) : (
                  <div
                    data-testid="content-library-list"
                    className="max-h-[34dvh] min-h-0 flex-1 divide-y divide-border/60 overflow-y-auto overscroll-contain lg:max-h-none"
                  >
                    {filtered.map((item) => {
                      const selected = selectedItem?.id === item.id
                      return (
                        <button
                          key={item.id}
                          type="button"
                          data-testid="content-library-card"
                          data-item-id={item.id}
                          aria-current={selected ? "true" : undefined}
                          onClick={() => setSelectedId(item.id)}
                          className={cn(
                            "flex w-full cursor-pointer items-start gap-3 px-3 py-3 text-left transition-colors",
                            selected ? "bg-muted/55" : "hover:bg-muted/30",
                          )}
                        >
                          <div className="relative size-14 shrink-0 overflow-hidden rounded-lg border border-border/60 bg-muted">
                            {item.mediaUrl ? (
                              <AssetImg
                                src={item.mediaUrl}
                                alt={item.title}
                                className="size-full object-cover"
                              />
                            ) : null}
                            <span className="absolute right-1 bottom-1 grid size-5 place-items-center rounded-md border border-border/70 bg-card shadow-xs">
                              <PlatformIcon platform={item.platform} size={11} />
                            </span>
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[13px] font-medium text-foreground">
                              {item.title}
                            </div>
                            <div className="mt-0.5 text-[11.5px] text-muted-foreground">
                              {campaignGroup ? <span className="inline-flex items-center gap-1.5"><span className="rounded bg-zinc-100 px-1.5 py-0.5 font-medium">{PLATFORM_META[item.platform].label}</span><CalendarClock size={12}/><span className={item.scheduledDate?"":"rounded-full bg-amber-50 px-2 py-0.5 text-amber-800"}>{publishTime(item)}</span></span>:groupFor(item).groupTitle}
                            </div>
                            {!campaignGroup && <div className="mt-1 text-xs font-medium">{typeOfPost(item)} · v{historyFor(item).length}</div>}
                            <Insights item={item} inline/>
                            {item.approvalStatus==="changes_requested"?<span className="animate-pulse text-xs text-amber-800">Returned to Inky · Reworking…</span>:
                              item.versions?.at(-1)?.feedback && item.approvalStatus==="waiting_go" && <span className="text-xs text-emerald-800">Revised · v{item.versions.length} ready for re-review</span>}
                            {!(campaignGroup && item.releaseStatus==="unscheduled") && <StatusPills
                              approvalStatus={item.approvalStatus}
                              releaseStatus={item.releaseStatus}
                              className="mt-1.5"
                            />}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            }
            right={
              selectedItem ? (
                <div
                  data-testid="content-inspector"
                  className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-zinc-200/60 bg-zinc-100/75"
                >
                  <div className="@container min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3 pb-24 sm:p-5 sm:pb-24">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h2 className="min-w-0 flex-1 basis-24 truncate text-sm font-semibold @max-[540px]:basis-[60%]">{selectedItem.title}</h2>
                      {campaignGroup ? selectedItem.releaseStatus!=="published" && <InspectorScheduleControls showDate key={selectedItem.id} item={selectedItem} orgSlug={orgSlug} onToast={setToast}/> : <span className="rounded bg-muted px-1.5 py-1 text-[11px]">v{historyFor(selectedItem).length} · {selectedItem.releaseStatus !== "unscheduled" ? selectedItem.releaseStatus : selectedItem.approvalStatus === "waiting_go" ? "Needs approval" : selectedItem.approvalStatus.replace("_"," ")}</span>}
                      {deciding && <FinalReview item={selectedItem} close={()=>decide(false)} edit={()=>{decide(false);openEdit(selectedItem)}} notify={(_,message)=>{decide(false);setToast(message)}}/>}
                      <FullPreview item={selectedItem} onEdit={()=>openEdit(selectedItem)}/>
                      <button data-testid="content-edit-btn" onClick={()=>openEdit(selectedItem)} className="inline-flex items-center gap-1 rounded-lg border bg-card px-2 py-2 text-xs font-medium hover:bg-muted"><PencilIcon size={13}/>Edit with Ikigai</button>
                      {selectedItem.releaseStatus !== "published" && <>
                        {selectedItem.approvalStatus !== "approved" ?
                          <button disabled={selectedItem.approvalStatus==="changes_requested"} data-testid="content-approve-btn" className="rounded-lg bg-primary px-2 py-2 text-xs font-semibold text-white" onClick={()=>{
                            const slot=scheduledSlot()
                            scheduleContentItem(orgSlug,selectedItem.id,slot.date,slot.time)
                            if(orgSlug!=="workoptional-ai")setToast("Approved and scheduled for "+slot.date)
                          }}>Approve &amp; Schedule</button> :
                          <button data-testid="content-publish-btn" className="rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-white" onClick={()=>{
                            publishContentItemNow(orgSlug, selectedItem.id)
                            setToast("Post published.")
                          }}>Publish</button>}
                        {!campaignGroup && <InspectorScheduleControls key={selectedItem.id} item={selectedItem} orgSlug={orgSlug} onToast={setToast}/>}
                      </>}
                      {!campaignGroup && <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button className="rounded-lg border bg-card p-2 hover:bg-muted" aria-label="More post actions"><MoreHorizontal size={15}/></button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem data-testid="content-duplicate-btn" onSelect={()=>{
                            const copy=duplicateContentItem(orgSlug,selectedItem.id)
                            if (copy) {setSelectedId(copy.id);setToast("Post duplicated.")}
                          }}><CopyIcon/>Duplicate</DropdownMenuItem>
                          {selectedItem.approvalStatus==="waiting_go" && <DropdownMenuItem data-testid="content-changes-btn" onSelect={()=>{
                            decide(true)
                          }}>Request changes</DropdownMenuItem>}
                          {["draft","changes_requested"].includes(selectedItem.approvalStatus) && <DropdownMenuItem data-testid="content-request-go-btn" onSelect={()=>{
                            submitContentForGo(orgSlug,selectedItem.id)
                            setToast("Sent for review.")
                          }}><SendIcon/>Request approval</DropdownMenuItem>}
                          {selectedItem.releaseStatus!=="published" && <DropdownMenuItem data-testid="content-move-draft-btn" onSelect={()=>{
                            updateContentItem(orgSlug,selectedItem.id,{approvalStatus:"draft",releaseStatus:"unscheduled",scheduledDate:null,scheduledTime:null,liveUrl:null,metrics:null})
                            setToast("Moved to draft.")
                          }}>Move to Draft</DropdownMenuItem>}
                          {selectedItem.reviewerNote && <p className="max-w-52 p-2 text-xs text-muted-foreground">{selectedItem.reviewerNote}</p>}
                        </DropdownMenuContent>
                      </DropdownMenu>}
                    </div>
                    <Insights item={selectedItem}/>
                    <BrandPostPreviewCard className="border border-zinc-200/80 bg-white shadow-sm [overflow-wrap:anywhere]" platform={selectedItem.platform} orgName={orgName} title="" copy={selectedItem.copy} mediaUrl={selectedItem.mediaUrl} mediaUrls={selectedItem.mediaUrls} testId="content-inspector-preview"/>
                  </div>
                </div>
              ) : (
                <div className="grid min-h-[260px] flex-1 place-items-center rounded-xl border border-border-strong/70 bg-card text-[12.5px] text-muted-foreground shadow-xs">
                  Select a post to inspect
                </div>
              )
            }
          />}
        </div>
      </div>

      {composer ? (
        <PostComposerModal initialCampaignId={campaignGroup}
          orgSlug={orgSlug}
          orgName={orgName}
          scope={scope}
          projects={projects}
          defaultProjectId={defaultProjectId}
          defaultProjectName={defaultProjectName}
          editItem={composer.editItem}
          groupItem={activeGroup?.items[0]}
          onSaved={handleSaved}
          onClose={() => setComposer(null)}
        />
      ) : null}

      <FloatingStatusToast
        message={toast}
        onDismiss={() => setToast(null)}
        testId="content-library-toast"
      />
    </section>
  )
}
