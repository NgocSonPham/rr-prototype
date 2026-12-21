"use client"

import { ChevronDown, MessageCircle, Plus, Search, Settings, Star, X } from "lucide-react"
import { useState } from "react"
import { hasUnsentDraft } from "../chat"
import { RailFlyout } from "../shell/rail-flyout"
import { Portrait } from "./portrait"
import { useAssistant } from "./state"

export function AssistantSidebar({ collapsed, close }: { collapsed: boolean; close?: () => void }) {
  const state = useAssistant()
  const [finding, find] = useState(false)
  const [folded, fold] = useState(false)
  const [prior, restore] = useState(3)
  if (!state) return null
  const { data, open, home, q, search, more, limit, draftKey } = state
  const profile = data?.profile

  const stop = () => {
    find(false)
    search("")
    more(prior)
  }

  function go(id?: string, project = state!.project) {
    close?.()
    open(id, project)
  }

  const active = home && !state.thread
  const expanded = limit > 3
  let rows = data?.threads ?? []
  const selected = state.thread && data?.selected?.id === state.thread ? data.selected : null
  if (!expanded && !q && home && selected && !rows.some((t) => t.id === selected.id)) {
    rows = [...rows.slice(0, 2), selected]
  }
  const total = data?.total ?? 0

  if (collapsed) {
    const recentItems = (data?.threads ?? []).slice(0, 5).map((t) => ({
      id: t.id,
      label: t.title,
      icon: t.starred ? Star : MessageCircle,
      pill: t.project_id
        ? (t.label.match(/\b[A-Z]\d+$/i)?.[0] ?? t.label.slice(0, 4))
        : "Org",
      active: home && t.id === state.thread,
      onClick: () => go(t.id, t.project_id),
    }))
    const railItems = [
      ...recentItems,
      ...(profile
        ? [
            {
              id: "customize-assistant",
              label: `Customize ${profile.name}`,
              icon: Settings,
              onClick: () => state.edit(true),
            },
          ]
        : []),
    ]
    return (
      <RailFlyout
        label={profile?.name ?? "My assistant"}
        mode="group"
        header={profile?.name ?? "My assistant"}
        headerAction={{ label: "+ New chat", onClick: () => go() }}
        items={railItems}
        emptyText="Start a new chat with your assistant."
        active={home}
        hasSubmenu={railItems.length > 0}
        onClick={() => go()}
        testId="rail-assistant"
        triggerContent={
          <span className="size-7 overflow-hidden rounded-full">
            <Portrait index={profile?.avatar} />
          </span>
        }
      />
    )
  }

  return (
    <div className="rr-personal mt-3">
      <div className="personal-side assistant-section">
        <div className="assistant-link">
          <button
            type="button"
            className={active ? "active" : ""}
            aria-current={active ? "page" : undefined}
            onClick={() => go()}
          >
            <Portrait index={profile?.avatar} />
            <span>{profile?.name ?? "My assistant"}</span>
          </button>
          <button type="button" className="new-thread" aria-label="New chat" title="New chat" onClick={() => go()}>
            <Plus />
          </button>
        </div>

        {profile && (
          <>
            <div className="history-tools">
              {finding ? (
                <>
                  <input
                    type="search"
                    aria-label="Search chats"
                    autoFocus
                    placeholder="Search chats"
                    maxLength={120}
                    value={q}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        e.stopPropagation()
                        stop()
                      }
                    }}
                    onChange={(e) => {
                      search(e.target.value)
                      more(3)
                    }}
                  />
                  <button type="button" aria-label="Close search" onClick={stop}>
                    <X />
                  </button>
                </>
              ) : (
                <>
                  <button type="button" data-toggle-history aria-expanded={!folded} onClick={() => fold(!folded)}>
                    Chats <ChevronDown />
                  </button>
                  <button
                    type="button"
                    aria-label="Search chats"
                    title="Search chats"
                    onClick={() => {
                      restore(limit)
                      more(3)
                      find(true)
                    }}
                  >
                    <Search />
                  </button>
                </>
              )}
            </div>

            {(!folded || finding) && (
              <>
                <div className="threadRows">
                  {rows.map((t) => {
                    const full = t.project_id ? t.label : state.org.name
                    const short = t.project_id
                      ? (t.label.match(/\b[A-Z]\d+$/i)?.[0] ??
                        t.label
                          .split(/\s+/)
                          .map((s) => s[0])
                          .join("")
                          .slice(0, 4))
                      : "Org"
                    const current = home && t.id === state.thread
                    const draft =
                      typeof window !== "undefined" && hasUnsentDraft(sessionStorage, draftKey(t.id, t.project_id))
                    const labelSuffix = draft ? " · Unsent draft" : ""
                    return (
                      <button
                        type="button"
                        key={t.id}
                        title={t.title + " · " + full + labelSuffix}
                        aria-label={t.title + " · " + full + labelSuffix}
                        aria-current={current ? "page" : undefined}
                        className={
                          "conversation" +
                          (current ? " active" : "") +
                          (t.starred ? " starred" : "") +
                          (draft ? " draft" : "")
                        }
                        onClick={() => go(t.id, t.project_id)}
                      >
                        {t.starred ? <Star /> : <MessageCircle />}
                        <b className="text-left">{t.title}</b>
                        <small>{short}</small>
                      </button>
                    )
                  })}
                </div>
                {finding && !rows.length && <p className="no-results">No results</p>}
                {total > 3 && (
                  <button
                    type="button"
                    className="show-history"
                    aria-expanded={expanded}
                    onClick={() => more(expanded ? 3 : Math.min(50, total))}
                  >
                    <ChevronDown />
                    {expanded ? "Show less" : "Show more"}
                    {!expanded && <small>{total - 3}</small>}
                  </button>
                )}
                {expanded && limit < total && limit < 5000 && (
                  <button
                    type="button"
                    className="show-history"
                    onClick={() => more(Math.min(limit + 50, 5000))}
                  >
                    Load more <small>{total - limit}</small>
                  </button>
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
