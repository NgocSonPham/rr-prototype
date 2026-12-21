"use client"

// Project-level Conversations: every chat on the project's websites, whichever
// assistant answered it, so chats outlive an assistant that is deleted or
// replaced. Reuses the assistant Inbox's list and thread; adds one filter
// button (status, website, assistant), who follows each chat, read state,
// spam and the Auto-reply switch.

import { LoadingState } from "../../ui/loading-state"
import * as React from "react"
import { CheckCheckIcon, EllipsisIcon } from "lucide-react"
import { getClient, IS_MOCK } from "@/lib/data/client"
import { IS_RELEASE } from "@/lib/release"
import { clearPinScreenContext, publishPinScreenContext } from "@/lib/pin-widget"
import { deriveConversationIntel, type ConversationHandlerMode } from "@/lib/project-os"
import { AgentAvatar } from "@/components/agent-avatar"
import { CompanyContext } from "@/components/shell/project-switcher"
import {
  ConversationIntelStrip,
  OmnichannelFilterBar,
  type HandlerFilter,
  type OmnichannelFilter,
} from "@/components/project-os/conversation-intel-strip"
import { assistantLabel, type ProjectDirectory } from "@/lib/data/project-crm"
import { markAllConversationsSeen, markConversation, matchesWebsiteInboxQuery, readWebsiteConversation, readWebsiteInboxSummary, type ConversationMark } from "@/lib/data/website-inbox"
import { useWidgetData, type WidgetConversation } from "@/lib/data/widget"
import { InboxList, type Follower } from "../website-agents/conversations/inbox-list"
import type { ThreadAction } from "../website-agents/conversations/inbox-thread"
import { SessionPanel } from "../website-agents/conversations/session-panel"
import { useCanOperate, useInboxList, useThreadMessages } from "../website-agents/conversations/conversations"
import { conversationsInTab, lastMessageByConversation, tabCounts, tabOf, type ConversationTab } from "../website-agents/conversations/logic"
import { useWebsiteHash } from "../website-agents/routes"
import { WorkspaceLayout } from "../website-agents/shell/workspace-layout"
import { FilterChips, FilterPopover } from "@/components/ui/filter-popover"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { conversationFilterSections } from "./filter-popover"
import { CLEARED_FILTERS, initialFilters, parseConversationsHash, type ConversationFilters, type ConversationsRoute } from "./route"
import { ConversationThread } from "./conversation-thread"
import { conversationsChanged, useActiveProjectId, useMemberNames, useProjectDirectory } from "./use-project"

/** The assistant filter: "" every chat, an assistant id, or NONE for chats whose assistant was deleted. */
const NONE = "none"

export function ConversationsView({ projectId }: { projectId?: string } = {}) {
  const hash = useWebsiteHash()
  const active = useActiveProjectId()
  const workspaceId = projectId ?? active
  const directory = useProjectDirectory(workspaceId)
  const route = parseConversationsHash(hash)
  return (
    <div className="flex h-full min-h-0 flex-col bg-background" data-testid="conversations">
      <h1 className="sr-only">Customer Inbox</h1>
      <div className="min-h-0 flex-1">
        {route.chat && !IS_MOCK
          ? <LinkedChat key={`${hash}|${workspaceId}`} workspaceId={workspaceId} chat={route.chat} directory={directory} />
          : <ProjectInbox key={`${hash}|${workspaceId}`} workspaceId={workspaceId} route={route} directory={directory} />}
      </div>
    </div>
  )
}

/** `#conversations:chat:<widget>:<chat>` opens that chat (from a lead, a lesson or an old Inbox link). */
function LinkedChat({ workspaceId, chat, directory }: { workspaceId?: string; chat: NonNullable<ConversationsRoute["chat"]>; directory: ProjectDirectory }) {
  const [result, setResult] = React.useState<{ thread?: WidgetConversation; error?: string }>()
  React.useEffect(() => {
    const client = getClient()
    if (!client || !workspaceId) return
    const request = new AbortController()
    void readWebsiteConversation(client, { workspaceId, widgetId: chat.widgetId }, chat.conversationId, request.signal).then(
      (thread) => setResult({ thread }),
      () => { if (!request.signal.aborted) setResult({ error: "This conversation may have expired or is unavailable in this project." }) },
    )
    return () => request.abort()
  }, [workspaceId, chat.widgetId, chat.conversationId])
  if (result?.thread) return <ProjectInbox workspaceId={workspaceId} route={{}} directory={directory} linked={result.thread} />
  return (
    <div className="flex flex-wrap items-center gap-2 p-4 text-[13px]">
      {result?.error ? (
        <>
          <p role="alert" className="m-0 text-destructive">{result.error}</p>
          <a href="#conversations" className="text-primary hover:underline">See all conversations</a>
        </>
      ) : <LoadingState label="Loading conversation" size="compact" />}
    </div>
  )
}

function useSummary(workspaceId: string | undefined, widgetId: string, agentId: string | null | undefined, revision: number) {
  const key = JSON.stringify([workspaceId, widgetId, agentId, revision])
  const [result, setResult] = React.useState<{ key: string; counts: Partial<Record<ConversationTab, number>> }>()
  React.useEffect(() => {
    const client = getClient()
    if (!client || !workspaceId) return
    let cancelled = false
    void readWebsiteInboxSummary(client, { workspaceId, widgetId: widgetId || undefined, agentId }).then(
      (counts) => { if (!cancelled) setResult({ key, counts }) },
      () => undefined,
    )
    return () => { cancelled = true }
  }, [key, workspaceId, widgetId, agentId])
  return result?.counts
}

function ProjectInbox({ workspaceId, route, directory, linked }: {
  workspaceId?: string
  route: ConversationsRoute
  directory: ProjectDirectory & { loading?: boolean }
  linked?: WidgetConversation
}) {
  const companyOrg = React.useContext(CompanyContext)
  const mock = useWidgetData()
  // All by default; a link may ask for a filter or an assistant. A linked spam chat opens under Spam.
  const [filters, setFilters] = React.useState<ConversationFilters>(() => initialFilters(route, linked?.spam ? "spam" : undefined))
  const { tab, site, assistant } = filters
  const [query, setQuery] = React.useState("")
  const [channelFilter, setChannelFilter] = React.useState<OmnichannelFilter>("all")
  const [handlerFilter, setHandlerFilter] = React.useState<HandlerFilter>("all")
  const [handlerOverrides, setHandlerOverrides] = React.useState<Record<string, ConversationHandlerMode>>({})
  const [selection, setSelection] = React.useState(linked)
  const [revision, bump] = React.useReducer((value: number) => value + 1, 0)
  const members = useMemberNames(IS_MOCK ? undefined : workspaceId)
  const agentId = assistant === NONE ? null : assistant || undefined
  const search = query.trim().toLowerCase()
  const list = useInboxList(workspaceId, site || undefined, tab, search, { agentId })
  const { refresh } = list
  const conversations = IS_MOCK ? mock.conversations : list.conversations
  const previews = IS_MOCK ? mock.messages : list.previews
  const last = React.useMemo(() => lastMessageByConversation(previews), [previews])
  const baseVisible = React.useMemo(
    () => IS_MOCK
      ? conversationsInTab(conversations, tab).filter((c) => matchesWebsiteInboxQuery(c, last.get(c.id)?.body ?? "", search))
      : conversations,
    [conversations, tab, last, search],
  )
  const intelById = React.useMemo(() => {
    const map = new Map<string, ReturnType<typeof deriveConversationIntel>>()
    if (IS_RELEASE) return map
    for (const c of conversations) {
      const siteLabel = directory.sites.find((s) => s.id === c.widgetId)?.label
      map.set(
        c.id,
        deriveConversationIntel({
          id: c.id,
          text: last.get(c.id)?.body ?? "",
          source: c.channel ?? siteLabel ?? "Website Chat",
          visitorName: c.visitorName,
          autoReply: c.status !== "needs_human",
        }),
      )
    }
    return map
  }, [conversations, directory.sites, last])

  const visible = React.useMemo(() => {
    if (IS_RELEASE || (channelFilter === "all" && handlerFilter === "all")) return baseVisible
    return baseVisible.filter((c) => {
      const intel = intelById.get(c.id)
      if (!intel) return true
      const effectiveHandler = handlerOverrides[c.id] ?? intel.handler
      if (channelFilter !== "all" && intel.channel !== channelFilter) return false
      if (handlerFilter !== "all" && effectiveHandler !== handlerFilter) return false
      return true
    })
  }, [baseVisible, channelFilter, handlerFilter, handlerOverrides, intelById])

  const summary = useSummary(workspaceId, site, agentId, revision)
  const counts = IS_MOCK ? tabCounts(mock.conversations) : summary
  const current = (selection && (conversations.find((c) => c.id === selection.id) ?? selection)) || (IS_MOCK && typeof window !== "undefined" && window.innerWidth >= 1024 ? visible[0] : undefined)
  const thread = useThreadMessages(workspaceId, undefined, current, IS_MOCK ? mock.messages : undefined)
  const currentIntel = React.useMemo(() => {
    if (IS_RELEASE || !current) return null
    const latestText = thread.messages[thread.messages.length - 1]?.body ?? last.get(current.id)?.body ?? ""
    const siteLabel = directory.sites.find((s) => s.id === current.widgetId)?.label
    return deriveConversationIntel({
      id: current.id,
      text: latestText,
      source: current.channel ?? siteLabel ?? "Website Chat",
      visitorName: current.visitorName,
      autoReply: current.status !== "needs_human",
    })
  }, [current, directory.sites, last, thread.messages])
  const currentEffectiveHandler: ConversationHandlerMode | null = current && currentIntel
    ? handlerOverrides[current.id] ?? currentIntel.handler
    : null

  React.useEffect(() => {
    if (IS_RELEASE) return
    publishPinScreenContext({
      section: "Customer Inbox",
      entityId: current?.id,
      entityTitle: current?.visitorName || current?.visitorEmail || current?.id,
      summary: currentIntel
        ? `${currentIntel.channelLabel} · ${currentIntel.intentTag} · Handler: ${currentEffectiveHandler} · Cleo score ${currentIntel.cleoScore}.`
        : `${visible.length} visible customer conversations.`,
      highlights: currentIntel
        ? [currentIntel.channelLabel, currentIntel.intentTag, `Score ${currentIntel.cleoScore}`]
        : [`${visible.length} conversations`],
    })
    return () => clearPinScreenContext()
  }, [current, currentEffectiveHandler, currentIntel, visible.length])
  const canOperate = useCanOperate(IS_MOCK ? undefined : workspaceId)
  /** The person who took the chat over ("You" for yourself), if one did and auto-reply is still off. */
  const takeover = (c: WidgetConversation) => c.takenOverBy && c.status === "needs_human" ? members.get(c.takenOverBy) ?? "A team member" : undefined
  const label = (c: WidgetConversation): Follower => {
    const person = takeover(c)
    return person ? { name: person, deleted: false, person: true } : assistantLabel(c, directory.assistants)
  }
  const currentLabel = current ? assistantLabel(current, directory.assistants) : undefined
  const currentTakeover = current ? takeover(current) : undefined
  const siteName = (id?: string) => directory.sites.find((s) => s.id === id)?.label
  const follows = currentTakeover ? (currentTakeover === "You" ? "You're following this chat" : `${currentTakeover} is following this chat`)
    : currentLabel?.deleted ? `No assistant${currentLabel.was ? ` (was ${currentLabel.was})` : ""}` : currentLabel && `Followed by ${currentLabel.name}`
  // Who follows first: the header truncates the end of this line when it is narrow.
  const context = current ? [follows, siteName(current.widgetId)].filter(Boolean).join(" · ") : undefined

  function setFilter(next: ConversationFilters) {
    setFilters(next)
  }

  async function changed(action: ThreadAction, next: WidgetConversation) {
    setSelection(next)
    // Under a narrow filter the chat follows to where it now lives; All keeps showing it.
    if (action !== "reply" && tab !== "all") setFilters((f) => ({ ...f, tab: tabOf(next) }))
    thread.reload()
    bump()
    list.refresh()
  }

  const mark = React.useCallback(async (action: ConversationMark, next: WidgetConversation) => {
    const client = getClient()
    if (!client || IS_MOCK) return
    await markConversation(client, next.id, action)
    setSelection(next)
    bump()
    conversationsChanged()
    refresh()
  }, [refresh])

  const [markError, setMarkError] = React.useState("")
  /** "Mark all as read": every unread chat of the project; the list, counts and nav badge follow. */
  const markAll = async () => {
    const client = getClient()
    if (!client || IS_MOCK || !workspaceId) return
    setMarkError("")
    try {
      await markAllConversationsSeen(client, workspaceId)
    } catch (failure) {
      setMarkError(failure instanceof Error ? failure.message : "The chats could not be marked as read.")
      return
    }
    bump()
    conversationsChanged()
    refresh()
  }
  const unread = counts?.new ?? 0

  const loading = IS_MOCK ? mock.loading : (!workspaceId || list.loading)
  const emptyNote = (site || assistant) && !search ? "No chats match these filters." : undefined
  const siteOptions = directory.sites.map((s) => ({ value: s.id, label: s.label }))
  const assistantOptions = [
    ...directory.assistants.map((a) => ({ value: a.id, label: a.name })),
    { value: NONE, label: "No assistant (deleted)" },
  ]
  const sections = conversationFilterSections({ filters, onChange: setFilter, counts, sites: siteOptions, assistants: assistantOptions })

  return (
    <div className="flex h-full min-h-0 flex-col p-3 md:p-4">
      <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden rounded-xl border bg-card">
        {!IS_RELEASE && (
          <OmnichannelFilterBar
            channel={channelFilter}
            onChannelChange={setChannelFilter}
            handler={handlerFilter}
            onHandlerChange={setHandlerFilter}
          />
        )}
        <div className="min-h-0 flex-1">
          <WorkspaceLayout
          id="project-conversations"
          label="Customer Inbox"
          main={IS_MOCK && !linked ? "list" : "thread"}
          columns={[
            {
              id: "list", label: "Chats", defaultSize: 30, minSize: 300, maxSize: "50%",
              children: (
                <InboxList
                  tab={tab}
                  onTab={(next) => { if (next !== tab) setFilter({ ...filters, tab: next }) }}
                  query={query}
                  onQuery={setQuery}
                  counts={counts}
                  conversations={visible}
                  previews={last}
                  selectedId={current?.id}
                  onSelect={setSelection}
                  loading={loading}
                  error={list.error}
                  onRetry={list.reload}
                  emptyNote={emptyNote}
                  filterButton={<FilterPopover sections={sections} onClear={() => setFilter(CLEARED_FILTERS)} label="Filter chats" summary="Showing all chats" />}
                  chips={markError ? <p role="alert" className="m-0 truncate text-[12.5px] text-destructive">{markError}</p> : <FilterChips sections={sections} />}
                  assistantOf={IS_MOCK ? undefined : label}
                  more={IS_MOCK ? undefined : list.control}
                  menu={IS_MOCK ? undefined : (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button type="button" aria-label="Chat list options" title="Options"
                          className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary">
                          <EllipsisIcon className="size-4" aria-hidden />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="rounded-xl p-1.5">
                        <DropdownMenuItem disabled={unread === 0} onSelect={() => void markAll()} className="min-h-10 rounded-lg px-3">
                          <CheckCheckIcon className="size-4" aria-hidden />Mark all as read{unread ? ` (${unread})` : ""}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                />
              ),
            },
            {
              id: "thread", label: "Conversation", collapsible: false,
              children: (
                <div className="flex h-full min-h-0 flex-col">
                  <ConversationThread
                    conversation={current}
                    messages={thread.messages}
                    loading={thread.loading}
                    loadError={thread.error}
                    onRetry={thread.reload}
                    scope={workspaceId && !IS_MOCK ? { workspaceId } : undefined}
                    agentName={IS_MOCK ? "Coco" : currentLabel && !currentLabel.deleted ? currentLabel.name : currentLabel?.was ?? "The assistant"}
                    agentAvatar={currentLabel?.assistant && <AgentAvatar {...currentLabel.assistant} size="xs" className="size-4 text-[9px]" />}
                    context={context}
                    subtitle={current ? [siteName(current.widgetId) ?? currentIntel?.channelLabel ?? "Website Chat", currentIntel ? `Score ${currentIntel.cleoScore}` : null].filter(Boolean).join(" · ") : undefined}
                    takeoverName={currentTakeover}
                    canOperate={IS_MOCK ? true : canOperate === true}
                    onChanged={changed}
                    onMark={IS_MOCK || !workspaceId ? undefined : mark}
                    onToggleTakeover={!IS_RELEASE && current && currentIntel && currentEffectiveHandler ? () => {
                      setHandlerOverrides((prev) => ({
                        ...prev,
                        [current.id]:
                          currentEffectiveHandler === "human_takeover" ? "coco_auto" : "human_takeover",
                      }))
                    } : undefined}
                    takeoverActive={currentEffectiveHandler === "human_takeover"}
                    detailsExtra={!IS_RELEASE && current && currentIntel && currentEffectiveHandler ? (
                      <ConversationIntelStrip
                        intel={currentIntel}
                        effectiveHandler={currentEffectiveHandler}
                        orgSlug={companyOrg?.slug}
                        onToggleTakeover={() => {
                          setHandlerOverrides((prev) => ({
                            ...prev,
                            [current.id]:
                              currentEffectiveHandler === "human_takeover"
                                ? "coco_auto"
                                : "human_takeover",
                          }))
                        }}
                      />
                    ) : null}
                  />
                </div>
              ),
            },
            {
              id: "session", label: "Session", defaultSize: 20, minSize: 240, maxSize: "34%",
              children: <SessionPanel conversation={current} />,
            },
          ]}
        />
        </div>
      </div>
    </div>
  )
}
