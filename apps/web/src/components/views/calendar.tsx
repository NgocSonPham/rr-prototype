"use client"

import { useStore } from "@/lib/store"
import { cn } from "@/lib/utils"
import { IS_MOCK } from "@/lib/data"
import { calendarPost, useContentItems } from "@/lib/data/content-items"
import { useCalendarSync } from "@/lib/data/google-calendar"
import { ChannelBadge } from "./approvals"
import { CalendarSyncLine } from "./calendar-sync"

const MOCK_DAYS = ["Mon 14", "Tue 15", "Wed 16", "Thu 17", "Fri 18", "Sat 19", "Sun 20"]
const LIVE_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
const SLOTS = ["07:30", "12:15", "20:30"]

export function CalendarView() {
  const { posts: mockPosts, setCampaignTab, setView } = useStore()
  const sync = useCalendarSync()
  const DAYS = IS_MOCK ? MOCK_DAYS : LIVE_DAYS
  const items = useContentItems()
  const posts = IS_MOCK ? mockPosts : items.flatMap((i) => calendarPost(i) ?? [])
  return (
    <div className="h-full overflow-y-auto">
      <div className="w-full px-4 py-6 md:px-6">
        <h1 className="text-xl font-semibold">Calendar</h1>
        <p className="mt-0.5 text-[13.5px] text-muted-foreground">{IS_MOCK ? "Week of Dec 14 · times are Vietnam time, picked by Bea from Scout's personas." : posts.length === 0 ? "Nothing scheduled yet. Bea places posts here once they are queued." : "Times are Vietnam time."}</p>
        {sync && <CalendarSyncLine sync={sync} onReconnect={() => setView("connections")} className="mt-3 rounded-lg border bg-card px-3 py-2" />}
        <div className="mt-5 flex flex-col gap-4 md:hidden">
          {DAYS.map((d, i) => {
            const day = posts.filter((x) => x.day === i)
            return (
              <section key={d}>
                <h2 className="mb-1.5 text-[13px] font-semibold">{d}</h2>
                {day.length === 0 ? <p className="text-[13px] text-faint">Nothing scheduled</p> : day.map((p) => (
                  <button key={p.id} onClick={() => setCampaignTab("content")} className={cn("mb-2 flex w-full gap-3 rounded-lg border bg-card p-2.5 text-left text-[13px]", p.status === "skipped" && "opacity-40")} style={{ borderLeft: `3px solid hsl(${p.hue} 55% 45%)` }}>
                    <span className="w-11 shrink-0 font-mono text-[12px] text-faint">{p.when.split(" ")[1]}</span>
                    <span className="min-w-0 flex-1"><span className="flex items-center gap-1.5"><ChannelBadge c={p.channel} /><span className={cn("ml-auto text-[11px] font-medium capitalize", p.status === "pending" ? "text-warning" : "text-success")}>{p.status}</span></span><span className="mt-1 line-clamp-2 block">{p.text}</span></span>
                  </button>
                ))}
              </section>
            )
          })}
        </div>
        <div className="mt-5 hidden overflow-x-auto rounded-xl border bg-card md:block">
          <div className="grid min-w-[900px] grid-cols-[70px_repeat(7,1fr)]">
            <div />
            {DAYS.map((d) => <div key={d} className="border-b border-l px-2 py-2 text-[12.5px] font-semibold">{d}</div>)}
            {SLOTS.map((s) => (
              <div key={s} className="contents">
                <div className="border-b px-2 py-3 font-mono text-[11.5px] text-faint">{s}</div>
                {DAYS.map((d, i) => {
                  const p = posts.find((x) => x.day === i && x.when.endsWith(s))
                  return (
                    <div key={d + s} className="min-h-[92px] border-b border-l p-1.5">
                      {p && (
                        <button onClick={() => setCampaignTab("content")} className={cn("w-full rounded-lg border p-2 text-left text-[12px]", p.status === "skipped" && "opacity-40 line-through")} style={{ borderLeft: `3px solid hsl(${p.hue} 55% 45%)` }}>
                          <div className="flex items-center gap-1"><ChannelBadge c={p.channel} /><span className={cn("ml-auto text-[11px] font-medium capitalize", p.status === "pending" ? "text-warning" : "text-success")}>{p.status}</span></div>
                          <div className="mt-1 line-clamp-2">{p.text}</div>
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
