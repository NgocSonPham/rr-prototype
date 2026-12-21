"use client"

import * as React from "react"
import { BellIcon, CheckCheckIcon, SettingsIcon } from "lucide-react"
import {
  getOrgSignalBus,
  type NotificationItem,
  type SignalLevel,
} from "../../lib/realtime-bus"
import { cn } from "../../lib/utils"

export type NotificationFilterTab = "unread" | "action" | "alerts" | "all"

const INITIAL_FEED_LIMIT = 6

function severityDot(level: SignalLevel): string {
  switch (level) {
    case "critical":
      return "bg-destructive"
    case "action_required":
      return "bg-amber-500"
    case "warning":
      return "bg-amber-400"
    default:
      return "bg-muted-foreground/70"
  }
}

function formatSignalTime(iso: string): string {
  const parsed = Date.parse(iso)
  if (Number.isNaN(parsed)) return ""
  return new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(new Date(parsed))
}

export function filterNotifications(
  items: readonly NotificationItem[],
  filter: NotificationFilterTab,
): NotificationItem[] {
  switch (filter) {
    case "unread":
      return items.filter((item) => !item.read)
    case "action":
      return items.filter((item) => item.level === "action_required")
    case "alerts":
      return items.filter((item) => item.level === "critical" || item.level === "warning")
    case "all":
    default:
      return [...items]
  }
}

export function NotificationBell({
  orgSlug,
  onOpenSettings,
  onNavigate,
  initialOpen = false,
}: {
  orgSlug: string
  onOpenSettings?: () => void
  onNavigate?: (href: string) => void
  initialOpen?: boolean
}) {
  const bus = React.useMemo(() => getOrgSignalBus(orgSlug), [orgSlug])
  const snapshot = React.useSyncExternalStore(
    React.useCallback((cb) => bus.subscribe("all", cb), [bus]),
    () => bus.getSnapshot(),
    () => bus.getSnapshot(),
  )

  const [open, setOpen] = React.useState(initialOpen)
  const [filter, setFilter] = React.useState<NotificationFilterTab>("all")
  const [limit, setLimit] = React.useState(INITIAL_FEED_LIMIT)
  const containerRef = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("mousedown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("mousedown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [open])

  const filtered = React.useMemo(
    () => filterNotifications(snapshot.items, filter),
    [snapshot.items, filter],
  )
  const visible = React.useMemo(() => filtered.slice(0, limit), [filtered, limit])
  const remaining = Math.max(0, filtered.length - visible.length)

  const handleItemClick = (item: NotificationItem) => {
    bus.markRead(item.eventId)
    setOpen(false)
    if (onNavigate && item.entityRef?.href) {
      onNavigate(item.entityRef.href)
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={snapshot.unreadCount > 0 ? `Notifications (${snapshot.unreadCount} unread)` : "Notifications"}
        aria-expanded={open}
        aria-haspopup="dialog"
        data-testid="notification-bell"
        onClick={() => setOpen((o) => !o)}
        className="relative grid size-8 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
      >
        <BellIcon className="size-[17px]" strokeWidth={1.75} aria-hidden="true" />
        {snapshot.unreadCount > 0 && (
          <span
            data-testid="notification-unread-badge"
            className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground tabular-nums ring-2 ring-card"
          >
            {snapshot.unreadCount > 99 ? "99+" : snapshot.unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          data-testid="notification-popover"
          className="absolute right-0 z-50 mt-2 flex w-[380px] max-w-[92vw] flex-col overflow-hidden rounded-xl border border-border-strong bg-card shadow-xl"
        >
          {/* Fixed Header */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/80 px-4 py-3">
            <div className="flex items-center gap-2">
              <h2 className="text-[13.5px] font-semibold text-foreground">Notifications</h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground">
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    snapshot.status === "connected"
                      ? "bg-emerald-500"
                      : snapshot.status === "reconnecting"
                        ? "bg-amber-500"
                        : "bg-muted-foreground/70",
                  )}
                  aria-hidden="true"
                />
                {snapshot.status === "connected" ? "Live" : snapshot.status === "reconnecting" ? "Syncing" : "Offline"}
              </span>
            </div>

            <div className="flex items-center gap-1">
              {snapshot.unreadCount > 0 && (
                <button
                  type="button"
                  data-testid="mark-all-read-btn"
                  onClick={() => bus.markAllRead()}
                  className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-[11.5px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <CheckCheckIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Mark all read
                </button>
              )}
              {onOpenSettings && (
                <button
                  type="button"
                  aria-label="Notification settings"
                  data-testid="notification-settings-btn"
                  onClick={() => {
                    setOpen(false)
                    onOpenSettings()
                  }}
                  className="grid size-7 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <SettingsIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {/* Filter Tabs */}
          <div
            role="tablist"
            aria-label="Filter notifications"
            className="flex shrink-0 items-center gap-4 border-b border-border/80 px-4"
          >
            {(
              [
                { id: "unread", label: "Unread" },
                { id: "action", label: "Action" },
                { id: "alerts", label: "Alerts" },
                { id: "all", label: "All" },
              ] as const
            ).map((t) => {
              const active = filter === t.id
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setFilter(t.id)
                    setLimit(INITIAL_FEED_LIMIT)
                  }}
                  className={cn(
                    "-mb-px cursor-pointer border-b-2 py-2 text-[12px] font-medium outline-none focus:outline-none",
                    active
                      ? "border-primary text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t.label}
                </button>
              )
            })}
          </div>

          {/* Scrollable Feed */}
          <div className="max-h-[380px] overflow-y-auto overscroll-contain">
            {visible.length === 0 ? (
              <div className="px-4 py-10 text-center text-[12.5px] text-muted-foreground">
                You are all caught up.
              </div>
            ) : (
              <ul className="divide-y divide-border/70">
                {visible.map((item) => (
                  <li key={item.eventId}>
                    <button
                      type="button"
                      data-testid={`notification-item-${item.eventId}`}
                      onClick={() => handleItemClick(item)}
                      className={cn(
                        "flex w-full cursor-pointer items-start gap-2.5 px-4 py-3 text-left transition-colors hover:bg-muted/40",
                        !item.read && "bg-muted/25",
                      )}
                    >
                      <span
                        className={cn("mt-1.5 size-2 shrink-0 rounded-full", severityDot(item.level))}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={cn(
                              "truncate text-[12.5px]",
                              item.read ? "font-medium text-foreground/80" : "font-semibold text-foreground",
                            )}
                          >
                            {item.title}
                          </span>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {item.count > 1 && (
                              <span className="rounded bg-muted px-1 py-0.5 font-mono text-[10px] font-semibold text-foreground/80">
                                ×{item.count}
                              </span>
                            )}
                            <span
                              suppressHydrationWarning
                              className="text-[11px] text-muted-foreground tabular-nums"
                            >
                              {formatSignalTime(item.createdAt)}
                            </span>
                          </div>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-muted-foreground">
                          {item.body}
                        </p>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Footer Load More */}
          {remaining > 0 && (
            <div className="shrink-0 border-t border-border/80 bg-muted/20 px-4 py-2 text-center">
              <button
                type="button"
                data-testid="notification-load-more"
                onClick={() => setLimit((n) => n + INITIAL_FEED_LIMIT)}
                className="cursor-pointer text-[12px] font-medium text-foreground hover:text-primary"
              >
                Load more ({remaining} remaining)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
