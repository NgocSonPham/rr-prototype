"use client"

import * as React from "react"
import { SearchIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { AgentAvatar } from "@/components/agent-avatar"
import type { AgentLook } from "@/lib/agent-avatar"
import { formatClock } from "@/lib/time"
import { visitorLabel, type WidgetConversation, type WidgetMessage } from "@/lib/data/widget"
import type { InfiniteControl } from "@/lib/use-infinite-list"
import { LoadMore } from "@/components/ui/load-more"
import { PanelSection } from "../shell/panel-section"
import { ScrollRow } from "../shell/scroll-row"
import { SkeletonList } from "../shell/skeleton"
import { useWorkspace } from "../shell/workspace-layout"
import { Btn, Pill } from "../ui"
import { formatAgo, previewText, rowState, type ConversationTab } from "./logic"

export const ROW_HEIGHT = 78

export const FILTERS: { id: ConversationTab; label: string; empty: string }[] = [
  { id: "all", label: "All", empty: "No chats yet. Once visitors talk to the assistant on your site, they show up here." },
  { id: "new", label: "New", empty: "You have read every chat. Chats with a new visitor message show up here." },
  { id: "needsHuman", label: "Needs a person", empty: "Nobody is waiting for you. When a visitor asks for a person, the chat shows up here." },
  { id: "unanswered", label: "Couldn't answer", empty: "The assistant answered every question it was asked. Questions it could not answer show up here so you can teach it." },
  { id: "answered", label: "Answered by assistant", empty: "No chats yet. Once visitors talk to the assistant on your site, they show up here." },
  { id: "email", label: "Left an email", empty: "No visitor has left an email yet." },
  { id: "closed", label: "Done", empty: "Chats you mark done show up here." },
  { id: "spam", label: "Spam", empty: "No spam. Chats you mark as spam show up here, and only here." },
]

/** The list column: search, filters and a fixed-size list that never changes height while loading. */
export function InboxList({ tab, onTab, query, onQuery, counts, conversations, previews, selectedId, onSelect, loading, error, onRetry, emptyNote, more, filterButton, chips, assistantOf, menu }: {
  tab: ConversationTab
  onTab: (tab: ConversationTab) => void
  query: string
  onQuery: (query: string) => void
  counts?: Partial<Record<ConversationTab, number>>
  conversations: WidgetConversation[]
  previews: Map<string, WidgetMessage>
  selectedId?: string
  onSelect: (conversation: WidgetConversation) => void
  loading: boolean
  error?: string
  onRetry: () => void
  emptyNote?: string
  /** The next pages (shared infinite list); none in mock mode. */
  more?: InfiniteControl
  /** A filter button beside the search (project Conversations). It replaces the row of status filters. */
  filterButton?: React.ReactNode
  /** The active filters, one line under the search, shown with `filterButton`. */
  chips?: React.ReactNode
  /** Project Conversations: who follows each chat (an assistant, or the person who took it over), shown on its row. */
  assistantOf?: (conversation: WidgetConversation) => Follower
  /** A menu at the right of the list's title ("Mark all as read"). */
  menu?: React.ReactNode
}) {
  const workspace = useWorkspace()
  const searching = query.trim() !== ""
  const filter = FILTERS.find((item) => item.id === tab) ?? FILTERS[0]
  return (
    <PanelSection
      title="Chats"
      actions={menu}
      bodyClassName="flex flex-col overflow-hidden p-0"
    >
      <div className="shrink-0 space-y-2 border-b p-3">
        <div className="flex items-center gap-2">
        <label className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-[10px] border bg-card px-2.5 text-faint focus-within:border-primary">
          <SearchIcon className="size-4 shrink-0" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            placeholder="Search by email or message"
            aria-label="Search chats"
            className="min-w-0 flex-1 bg-transparent text-[13.5px] text-foreground outline-none placeholder:text-faint"
          />
        </label>
        {filterButton}
        </div>
        {filterButton ? chips : (
        /* One row at every width: it scrolls sideways, the chosen filter stays in view and a fade shows there are more. */
        <ScrollRow role="group" aria-label="Filter chats" active={tab} className="-mx-3" rowClassName="h-11 items-center gap-1.5 px-3">
          {FILTERS.map((item) => {
            const on = item.id === tab
            const count = counts?.[item.id]
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={on}
                onClick={() => onTab(item.id)}
                className={cn(
                  "relative inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] text-[12.5px] font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-primary",
                  on ? "border-primary bg-primary-soft text-primary" : "bg-card text-muted-foreground hover:border-border-strong hover:text-foreground",
                )}
              >
                {item.label}
                <span className="min-w-4 text-center text-[11.5px] tabular-nums">{item.id === "closed" ? "" : count ?? "–"}</span>
              </button>
            )
          })}
        </ScrollRow>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]" aria-busy={loading}>
        {error && (
          <div className="flex flex-wrap items-center gap-2 p-3">
            <p role="alert" className="text-[13px] text-destructive">{error}</p>
            <Btn variant="secondary" onClick={onRetry}>Retry</Btn>
          </div>
        )}
        {loading && !conversations.length ? (
          <>
            <p role="status" className="sr-only">Loading chats</p>
            <SkeletonList rows={8} rowHeight={ROW_HEIGHT} className="px-3" />
          </>
        ) : conversations.length === 0 ? (!error && (
          <p role="status" className="p-4 text-[13px] text-muted-foreground">
            {emptyNote ?? (searching ? "No chats match that search." : filter.empty)}
          </p>
        )) : (
          <ul aria-label="Chats">
            {conversations.map((conversation) => (
              <Row
                key={conversation.id}
                conversation={conversation}
                last={previews.get(conversation.id)}
                assistant={assistantOf?.(conversation)}
                selected={conversation.id === selectedId}
                onSelect={() => {
                  onSelect(conversation)
                  if (workspace?.stacked) workspace.show("thread")
                }}
              />
            ))}
          </ul>
        )}
        {more && <LoadMore list={more} noun="chats" />}
      </div>
    </PanelSection>
  )
}

/** Who follows a chat: an assistant (deleted: it was removed) or a person who took the chat over. */
export type Follower = { name: string; deleted: boolean; was?: string; person?: boolean; assistant?: { id: string; name: string } & Partial<AgentLook> }

function Row({ conversation, last, assistant, selected, onSelect }: {
  conversation: WidgetConversation
  last?: WidgetMessage
  assistant?: Follower
  selected: boolean
  onSelect: () => void
}) {
  const state = rowState(conversation)
  const unread = Boolean(conversation.unread)
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? "true" : undefined}
        style={{ height: ROW_HEIGHT }}
        className={cn(
          "flex w-full flex-col justify-center gap-1 border-b border-border/60 px-4 text-left transition-colors hover:bg-accent/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none",
          selected && "bg-primary-soft/60 shadow-[inset_3px_0_0_var(--primary)]",
        )}
      >
        <span className="flex items-center gap-2">
          {/* New (unread): a dot and bold text. The dot's slot is always there, so names line up. */}
          <span aria-hidden className={cn("size-2 shrink-0 rounded-full", unread ? "bg-primary" : "bg-transparent")} />
          <span className={cn("min-w-0 flex-1 truncate text-[13.5px]", unread ? "font-semibold text-foreground" : "font-medium")}>
            {unread && <span className="sr-only">New: </span>}{visitorLabel(conversation)}
          </span>
          <span className={cn("shrink-0 text-[12px]", unread ? "font-semibold text-primary" : "text-faint")} title={conversation.lastMessageAt}>{formatAgo(conversation.lastMessageAt) || formatClock(conversation.lastMessageAt)}</span>
        </span>
        <span className={cn("truncate pl-4 text-[12.5px]", unread ? "font-medium text-foreground" : "text-muted-foreground")}>{last?.body ? previewText(last.body) : "No messages yet"}</span>
        <span className="flex min-w-0 items-center gap-1.5 pl-4">
          <Pill tone={state.tone}>{state.label}</Pill>
          {conversation.channel ? <Pill>{conversation.channel}</Pill> : conversation.visitorEmail && <Pill>Has email</Pill>}
          {assistant && (
            <span title={assistant.person ? (assistant.name === "You" ? "You're following this chat" : `${assistant.name} is following this chat`)
              : assistant.was ? `Was ${assistant.was} (deleted)` : `Followed by ${assistant.name}`}
              className={cn("flex min-w-0 items-center gap-1 text-[11.5px]", assistant.deleted ? "text-faint italic" : "text-muted-foreground")}>
              {assistant.assistant && !assistant.person && <AgentAvatar {...assistant.assistant} size="xs" className="size-4 text-[9px]" />}
              <span className="truncate">{assistant.name}</span>
            </span>
          )}
        </span>
      </button>
    </li>
  )
}
