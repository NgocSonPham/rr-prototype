"use client"

import { LoadingState } from "../ui/loading-state"
import { XIcon, LockIcon } from "lucide-react"
import { useStore, CanvasTab } from "@/lib/store"
import { BOOK, INTERVIEW, PERSONAS, PLAN, TASKS, agent } from "@/lib/mock"
import { AgentAvatar } from "@/components/agent"
import { TASK_STATE } from "@/components/shell/side-panel"
import { cn } from "@/lib/utils"
import { PostPreview } from "./approvals"
import { useCampaignOverview } from "@/lib/data/campaigns-overview"
import { useChatCampaign } from "@/lib/data/campaigns"
import { postFromItem, useCampaignPosts } from "@/lib/data/content-items"
import { IS_MOCK } from "@/lib/data/client"
import { BrowserViewport } from "./browser"
import { BrowserComingSoon, LiveBrief, LivePersonas, LivePlan } from "./canvas-live"
import { DraftProposal } from "./canvas-draft"

const TABS: { id: CanvasTab; label: string }[] = [
  { id: "brief", label: "Brief" },
  { id: "personas", label: "Personas" },
  { id: "plan", label: "Plan" },
  { id: "calendar", label: "Posts" },
  { id: "browser", label: "Browser" },
]

// Inside the campaign's Files tab only Brief and Personas: Plan and Posts have
// their own campaign tabs, and Browser was a placeholder (owner 12/2026).
const FILES_TABS: CanvasTab[] = ["brief", "personas"]

export function Canvas({ embedded, chatId }: { embedded?: boolean; chatId?: string } = {}) {
  const { canvasTab: picked, openCanvas, setCanvasOpen } = useStore()
  const tabs = embedded ? TABS.filter((t) => FILES_TABS.includes(t.id)) : TABS
  const canvasTab = tabs.some((t) => t.id === picked) ? picked : tabs[0]!.id
  return (
    <div className="flex h-full flex-col border-l bg-card">
      <div className="flex h-11 shrink-0 items-center gap-1 overflow-x-auto border-b px-2">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => openCanvas(t.id)} className={cn("h-8 shrink-0 rounded-md px-2.5 text-[13px] font-medium whitespace-nowrap", canvasTab === t.id ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground")}>{t.label}</button>
        ))}
        {!embedded && <button aria-label="Close canvas" onClick={() => setCanvasOpen(false)} className="ml-auto grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-accent"><XIcon className="size-4" /></button>}
      </div>
      <div className="@container min-h-0 flex-1 overflow-y-auto">
        {IS_MOCK ? (
          <>
            {canvasTab === "brief" && <Brief />}
            {canvasTab === "personas" && <Personas />}
            {canvasTab === "plan" && <PlanTab />}
            {canvasTab === "browser" && <div className="p-4"><BrowserViewport compact /></div>}
          </>
        ) : (
          <LiveTabs tab={canvasTab} chatId={chatId ?? null} />
        )}
        {canvasTab === "calendar" && <PostsTab chatId={chatId ?? null} />}
      </div>
    </div>
  )
}

/** Live mode (#135): the chat's campaign, or the open one on the campaign page. */
function LiveTabs({ tab, chatId }: { tab: CanvasTab; chatId: string | null }) {
  const overview = useCampaignOverview()
  const openCampaignId = chatId ? null : overview.id
  if (tab === "brief") return <LiveBrief chatId={chatId} openCampaignId={openCampaignId} />
  if (tab === "personas") return <LivePersonas chatId={chatId} openCampaignId={openCampaignId} />
  if (tab === "plan") return <LivePlan chatId={chatId} openCampaignId={openCampaignId} />
  if (tab === "browser") return <BrowserComingSoon />
  if (tab === "calendar" && chatId) return <DraftProposal chatId={chatId} tab="posts" empty={null} />
  return null
}

function Meta({ who, v }: { who: "chief" | "scout" | "ollie"; v: string }) {
  return <div className="mb-4 flex items-start gap-2 text-[12px] text-faint"><AgentAvatar id={who} size={18} /> Written by {agent(who).name} · {v} · shared memory, every agent reads it</div>
}

function Brief() {
  const { answers } = useStore()
  const a = (id: string) => (answers[id]?.length ? answers[id].join(", ") : INTERVIEW.find((q) => q.id === id)!.options[0])
  return (
    <article className="mx-auto max-w-[640px] px-5 py-6 text-[14px] leading-relaxed">
      <Meta who="chief" v="v1" />
      <h2 className="font-serif text-2xl font-medium">Campaign brief</h2>
      <p className="mt-1 text-muted-foreground">{BOOK.title} · {BOOK.series} · by {BOOK.author}</p>
      <dl className="mt-5 grid gap-x-4 gap-y-1 @md:grid-cols-[140px_1fr] @md:gap-y-3 [&_dd]:mb-2 @md:[&_dd]:mb-0">
        <dt className="text-faint">Goal</dt><dd>{a("goal")}</dd>
        <dt className="text-faint">Launch date</dt><dd>January 15, 2027</dd>
        <dt className="text-faint">Audience</dt><dd>{a("audience")}</dd>
        <dt className="text-faint">Regions</dt><dd>{a("region")}</dd>
        <dt className="text-faint">Channels</dt><dd>{a("channels")}</dd>
        <dt className="text-faint">Voice</dt><dd>{a("tone")}</dd>
        <dt className="text-faint">Lead magnet</dt><dd>{BOOK.leadMagnet}</dd>
        <dt className="text-faint">Website</dt><dd>{BOOK.site}</dd>
      </dl>
      <h3 className="mt-6 font-semibold">Rules for every agent</h3>
      <ul className="mt-2 list-disc pl-5 text-muted-foreground">
        <li>Nothing is posted without your approval.</li>
        <li>No return promises, no individual stock tips.</li>
        <li>Replies outside approved templates come to you first.</li>
        <li>Vietnamese comments get Vietnamese replies.</li>
      </ul>
    </article>
  )
}

function Personas() {
  return (
    <div className="px-5 py-5">
      <Meta who="scout" v="v2 · refreshed daily" />
      <div className="grid gap-3 @2xl:grid-cols-2 @5xl:grid-cols-3">
        {PERSONAS.map((p, i) => (
          <div key={p.id} className="rounded-xl border p-4 text-[13px]">
            <div className="flex items-center gap-2">
              <span className="grid size-9 place-items-center rounded-full text-[13px] font-semibold text-white" style={{ background: ["#0ea5a4", "#e8590c", "#1f2a44"][i] }}>{p.name.split(" ")[1][0]}</span>
              <div><div className="font-semibold">{p.name}</div><div className="text-faint">{p.age} · {p.where}</div></div>
            </div>
            <dl className="mt-3 flex flex-col gap-2">
              <Row k="Who" v={p.job} />
              <Row k="Pain" v={p.pain} />
              <Row k="Hook" v={`"${p.hook}"`} />
              <Row k="Where" v={`${p.channel} · ${p.time}`} />
              <Row k="CTA" v={p.cta} />
            </dl>
          </div>
        ))}
      </div>
    </div>
  )
}
function Row({ k, v }: { k: string; v: string }) {
  return <div><dt className="text-[11.5px] font-semibold tracking-wide text-faint uppercase">{k}</dt><dd>{v}</dd></div>
}

function PlanTab() {
  const { taskState, setAgentSheet } = useStore()
  return (
    <div className="px-5 py-5">
      <Meta who="chief" v="v1 · approved" />
      <h2 className="text-lg font-semibold">{PLAN.title}</h2>
      <div className="mt-3 grid gap-2 @lg:grid-cols-3">
        {PLAN.phases.map((p) => (
          <div key={p.name} className="rounded-lg border p-3 text-[13px]">
            <div className="font-semibold">{p.name}</div>
            <div className="text-[12px] text-faint">{p.when}</div>
            <ul className="mt-2 list-disc pl-4 text-muted-foreground">{p.items.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
        ))}
      </div>
      <h3 className="mt-6 mb-2 text-[13px] font-semibold">Task list and dependencies</h3>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[460px] text-[13px]">
          <thead className="bg-muted text-left text-[12px] text-faint"><tr><th className="px-3 py-2 font-medium">Task</th><th className="px-3 py-2 font-medium">Owner</th><th className="px-3 py-2 font-medium">After</th><th className="px-3 py-2 font-medium">State</th></tr></thead>
          <tbody>
            {TASKS.map((t) => {
              const s = taskState(t); const S = TASK_STATE[s]
              return (
                <tr key={t.id} className="border-t">
                  <td className="px-3 py-2"><span className="mr-2 font-mono text-[11px] text-faint">{t.id}</span>{t.title}</td>
                  <td className="px-3 py-2"><button onClick={() => setAgentSheet(t.agent)} className="inline-flex items-center gap-1.5 hover:underline"><AgentAvatar id={t.agent} size={18} />{agent(t.agent).name}</button></td>
                  <td className="px-3 py-2 text-faint">{t.deps.join(", ") || "—"}</td>
                  <td className={cn("px-3 py-2 font-medium", S.cls)}><span className="inline-flex items-center gap-1">{s === "blocked" && <LockIcon className="size-3" />}{S.label}</span></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** In a chat, the chat's campaign; on the campaign page, the open campaign. */
function PostsTab({ chatId }: { chatId: string | null }) {
  const { posts } = useStore()
  const overview = useCampaignOverview()
  const chatCampaign = useChatCampaign(chatId)
  const live = useCampaignPosts(chatId ? chatCampaign.campaignId : overview.id)
  // Mock mode keeps the prototype's posts; live, the open campaign's content_items (#135).
  if (IS_MOCK) {
    return (
      <div className="grid gap-4 px-5 py-5 @2xl:grid-cols-2">
        {posts.map((p) => <PostPreview key={p.id} post={p} />)}
      </div>
    )
  }
  if (live === null || (chatId && chatCampaign.loading)) return <LoadingState label="Loading posts" size="page" />
  if (live.length === 0) {
    return <div className="px-5 py-10 text-center text-[13px] text-muted-foreground">No posts yet — Inky writes them after the brand step</div>
  }
  return (
    <div className="grid gap-4 px-5 py-5 @2xl:grid-cols-2">
      {live.map((item) => <PostPreview key={item.id} post={postFromItem(item)} />)}
    </div>
  )
}
