"use client"

// The Inbox (v2): a list of compact rows and the selected item's detail, side
// by side on a wide container (like Gmail or Linear); on a narrow one the list
// fills the pane and a row opens its detail full width with a back button.

import * as React from "react"
import { ChevronDownIcon } from "lucide-react"
import { useStore } from "@/lib/store"
import { agent } from "@/lib/mock"
import type { InboxItem } from "@/lib/campaign"
import { IS_MOCK, useInboxAll } from "@/lib/data"
import { useCampaigns } from "@/lib/data/campaigns"
import { MOCK_CAMPAIGN_NAMES } from "@/lib/data/mock-inbox"
import { INBOX_GROUPS, WORKSPACE_CAMPAIGN, applyFilters, campaignKey, groupCounts, moveSelection, type InboxGroupFilter } from "@/lib/data/inbox-groups"
import { campaignFromHash, inboxHash, sortByUrgency, urgencyOf } from "@/lib/data/inbox-labels"
import { Kbd } from "@/components/ui/kbd"
import { cn } from "@/lib/utils"
import { InboxDetail, InboxRow, urgencyFor } from "./inbox-detail"

export { InboxDetail, InboxRow } from "./inbox-detail"

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The validated `?item=<uuid>` deep link for an unscoped `#inbox` URL, if any. */
function deepLinkedItem(scoped: boolean): string | null {
  if (scoped || typeof window === "undefined") return null
  if (window.location.hash !== "#inbox") return null
  const item = new URLSearchParams(window.location.search).get("item")
  return item && UUID_PATTERN.test(item) ? item.toLowerCase() : null
}

/** The campaign's name for a row: the campaigns list, then the row's own; "Workspace" without one. */
function campaignNameOf(item: InboxItem, names: Record<string, string>): string {
  if (!item.campaignId) return "Workspace"
  return names[item.campaignId] ?? item.campaign ?? "Campaign"
}

/**
 * The whole Inbox, or, with `campaignId`, one campaign's items (the campaign's
 * Needs you tab): the campaign filter is then fixed and hidden.
 */
export function InboxView({ campaignId }: { campaignId?: string } = {}) {
  const scoped = campaignId !== undefined
  const all = useInboxAll()
  const campaigns = useCampaigns()
  const { setView } = useStore()
  const [group, setGroup] = React.useState<InboxGroupFilter>("all")
  const [agentFilter, setAgentFilter] = React.useState<string>("all")
  // "Review in Inbox" on a campaign opens `#inbox:campaign=<id>`.
  const [campaignFilterState, setCampaignFilterState] = React.useState<string>(() =>
    typeof window === "undefined" ? "all" : (campaignFromHash(window.location.hash) ?? "all"),
  )
  const campaignFilter = scoped ? campaignId : campaignFilterState
  const [status, setStatus] = React.useState<"open" | "done">("open")
  const [resolved, setResolved] = React.useState<string[]>([])
  const [deepLink, setDeepLink] = React.useState<string | null>(() => deepLinkedItem(scoped))
  const [selected, setSelected] = React.useState<string | null>(() => deepLink)
  // Narrow container: the detail covers the list until Back.
  const [detailOpen, setDetailOpen] = React.useState(() => !!deepLink)

  const setCampaignFilter = (v: string) => {
    setCampaignFilterState(v)
    try {
      window.history.replaceState(null, "", `#${inboxHash(v === "all" ? null : v)}`)
    } catch {
      /* ignore */
    }
  }

  const names = React.useMemo(() => {
    const out: Record<string, string> = IS_MOCK ? { ...MOCK_CAMPAIGN_NAMES } : {}
    for (const c of campaigns) out[c.id] = c.name
    return out
  }, [campaigns])

  // Decided items leave the list straight away, so the count drops by one.
  const items = React.useMemo(
    () => all.map((i) => (resolved.includes(i.id) ? { ...i, status: "done" as const } : i)),
    [all, resolved],
  )
  const scope = { agent: agentFilter, campaign: campaignFilter, status }
  const counts = groupCounts(items, scope)
  const filtered = applyFilters(items, { ...scope, group })
  // Urgency is read against the time the Inbox opened (a render stays pure).
  const [now] = React.useState(() => Date.now())
  const list = status === "open" ? sortByUrgency(filtered, (i) => urgencyOf(i, agent(i.agent)?.name ?? "", now)) : filtered
  const agents = Array.from(new Set(items.map((i) => i.agent)))
  const campaignOptions = Array.from(new Set([...items.map(campaignKey), ...(campaignFilter !== "all" ? [campaignFilter] : [])]))
  const openTotal = items.filter((i) => (i.status ?? "open") === "open").length
  const missingDeepLink = deepLink !== null && selected === deepLink && !list.some((i) => i.id === deepLink)
  const shown = list.find((i) => i.id === selected) ?? (missingDeepLink ? null : list[0] ?? null)
  const blocking = list.filter((i) => urgencyFor(i).level === "high").length

  const decided = React.useCallback((item: InboxItem, r: { ok: boolean }) => {
    if (!r.ok) return
    setResolved((x) => (x.includes(item.id) ? x : [...x, item.id]))
    setDeepLink((d) => (d === item.id ? null : d))
  }, [])

  const open = (id: string) => {
    setSelected(id)
    setDetailOpen(true)
  }

  // j/k move, Enter opens (narrow), Escape goes back.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return
      if (document.querySelector("[role=dialog]")) return
      if (e.key === "j" || e.key === "k") {
        e.preventDefault()
        const at = list.findIndex((i) => i.id === shown?.id)
        const next = list[moveSelection(at, e.key === "j" ? 1 : -1, list.length)]
        if (next) {
          setSelected(next.id)
          document.getElementById(`inbox-${next.id}`)?.scrollIntoView({ block: "nearest" })
        }
      } else if (e.key === "Enter" && shown && !/^(BUTTON|A|SUMMARY|LABEL)$/.test(el?.tagName ?? "")) {
        e.preventDefault()
        setDetailOpen(true)
      } else if (e.key === "Escape") {
        setDetailOpen(false)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [list, shown])

  const groupInfo = INBOX_GROUPS.find((g) => g.id === group)
  const chips: { id: InboxGroupFilter; label: string }[] = [{ id: "all", label: "All" }, ...INBOX_GROUPS.map((g) => ({ id: g.id, label: g.label }))]

  return (
    <div className="@container flex h-full min-h-0 flex-col" data-testid="inbox">
      <div className="flex min-h-0 flex-1">
        {/* List */}
        <section
          aria-label="Inbox items"
          className={cn("flex min-h-0 w-full min-w-0 flex-col bg-card @4xl:w-[400px] @4xl:shrink-0 @4xl:border-r @6xl:w-[440px]", detailOpen && shown && "hidden @4xl:flex")}
        >
          <div className="shrink-0 border-b px-3 pt-3 pb-2">
            <div className="flex items-baseline gap-2 px-1">
              {scoped ? <h2 className="text-[14px] font-semibold">Needs you</h2> : <h1 className="text-[17px] font-semibold">Inbox</h1>}
              {status === "open" && list.length > 0 && (
                <span className="text-[12.5px] text-muted-foreground">
                  {list.length} waiting{blocking > 0 && <span className="text-destructive"> · {blocking} urgent</span>}
                </span>
              )}
            </div>
            <div role="tablist" aria-label="Inbox groups" className="mt-2 flex flex-wrap gap-1 pb-1">
              {/* Every type stays visible (wrapping, never cut off); empty types other than the one picked are left out. */}
              {chips.filter((c) => c.id === "all" || group === c.id || counts[c.id] > 0).map((c) => (
                <button
                  key={c.id}
                  role="tab"
                  aria-selected={group === c.id}
                  onClick={() => setGroup(c.id)}
                  className={cn(
                    "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[12.5px] whitespace-nowrap",
                    group === c.id ? "border-foreground bg-foreground text-white" : "bg-card text-muted-foreground hover:text-foreground",
                    group !== c.id && counts[c.id] === 0 && c.id !== "all" && "opacity-60",
                  )}
                >
                  {c.label}
                  <span className={cn("text-[11.5px] tabular-nums", group === c.id ? "opacity-80" : counts[c.id] > 0 ? "font-medium text-foreground" : "")}>{counts[c.id]}</span>
                </button>
              ))}
            </div>
            <div className="mt-1.5 flex items-center gap-1.5">
              <div role="group" aria-label="Open or done" className="inline-flex h-7 shrink-0 overflow-hidden rounded-md border bg-card text-[12px]">
                {(["open", "done"] as const).map((s) => (
                  <button key={s} onClick={() => setStatus(s)} aria-pressed={status === s} className={cn("px-2.5 capitalize", status === s ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}>{s}</button>
                ))}
              </div>
              <Select value={agentFilter} onChange={setAgentFilter} label="Filter by agent" className={cn("shrink-0", scoped ? "w-[8.5rem]" : "w-[7.5rem]")}>
                <option value="all">All agents</option>
                {agents.map((a) => <option key={a} value={a}>{agent(a)?.name ?? a}</option>)}
              </Select>
              {!scoped && (
                <Select value={campaignFilter} onChange={setCampaignFilter} label="Filter by campaign" className="min-w-0 flex-1">
                  <option value="all">All campaigns</option>
                  {campaignOptions.map((k) => <option key={k} value={k}>{k === WORKSPACE_CAMPAIGN ? "Workspace" : names[k] ?? items.find((i) => i.campaignId === k)?.campaign ?? "Campaign"}</option>)}
                </Select>
              )}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {list.length > 0 ? (
              <ul className="divide-y">
                {list.map((it) => (
                  <li key={it.id}>
                    <InboxRow item={it} campaignName={scoped ? undefined : campaignNameOf(it, names)} selected={shown?.id === it.id} onOpen={() => open(it.id)} />
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                status={status}
                caughtUp={status === "open" && (openTotal === 0 || (group === "all" && agentFilter === "all"))}
                hint={groupInfo?.empty}
                {...(scoped ? {} : { onCampaigns: () => setView("campaigns") })}
              />
            )}
          </div>
          <div className="hidden shrink-0 border-t px-4 py-1.5 text-[11.5px] text-faint @4xl:block">
            <Kbd>j</Kbd> <Kbd>k</Kbd> move · <Kbd>a</Kbd> approve · <Kbd>r</Kbd> reject or send back
          </div>
        </section>

        {/* Detail */}
        <section aria-label="Selected item" className={cn("min-h-0 min-w-0 flex-1 flex-col bg-card", detailOpen && shown ? "flex" : "hidden @4xl:flex")}>
          {shown ? (
            <InboxDetail
              key={shown.id}
              item={shown}
              campaignName={campaignNameOf(shown, names)}
              hotkeys
              onBack={() => setDetailOpen(false)}
              onDecided={(r) => decided(shown, r)}
              onOpenSource={(s) => (s === "brain" ? setView("knowledge") : s === "website" ? setView("widget") : s === "brand" ? setView("brand") : undefined)}
            />
          ) : (
            <div className="grid h-full place-items-center text-[13px] text-faint">{status === "open" ? "Nothing to review." : "Pick an item to see it here."}</div>
          )}
        </section>
      </div>
    </div>
  )
}

function Select({ value, onChange, label, className, children }: { value: string; onChange: (v: string) => void; label: string; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("relative inline-flex", className)}>
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className="h-7 w-full min-w-0 appearance-none truncate rounded-md border bg-card pr-6 pl-2 text-[12px] text-muted-foreground hover:text-foreground">
        {children}
      </select>
      <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-1.5 size-3.5 -translate-y-1/2 text-faint" />
    </span>
  )
}

function EmptyState({ status, caughtUp, hint, onCampaigns }: { status: "open" | "done"; caughtUp: boolean; hint?: string; onCampaigns?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-16 text-center" data-testid="inbox-empty">
      {status === "done" ? (
        <>
          <p className="text-[14px] font-medium">Nothing done yet</p>
          <p className="max-w-xs text-[13px] text-muted-foreground">Items you have handled show up here.</p>
        </>
      ) : caughtUp ? (
        <>
          <p className="text-[15px] font-semibold">All caught up 🎉</p>
          <p className="max-w-xs text-[13px] text-muted-foreground">The crew is working. New questions and approvals land here.</p>
          {onCampaigns && <button onClick={onCampaigns} className="mt-1 text-[13px] font-medium text-primary hover:underline">See running campaigns</button>}
        </>
      ) : (
        <>
          <p className="text-[14px] font-medium">Nothing here</p>
          <p className="max-w-xs text-[13px] text-muted-foreground">{hint ?? "Nothing matches these filters. Try another agent or campaign."}</p>
        </>
      )}
    </div>
  )
}
