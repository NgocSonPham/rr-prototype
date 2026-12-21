"use client"

import Image from "next/image"
import * as React from "react"
import { ArrowRightIcon, FileTextIcon, InboxIcon, PlayIcon, RocketIcon, TableIcon } from "lucide-react"
import { useCampaign, useCampaignOverview } from "@/lib/data"
import { useBrandKit } from "@/lib/data/brand-kit"
import { createChat, selectChat, useChatList } from "@/lib/data/chats"
import { IS_MOCK } from "@/lib/data/client"
import { IS_RELEASE } from "@/lib/release"
import { useStore } from "@/lib/store"
import { AGENTS, EXAMPLES } from "@/lib/mock"
import { Composer } from "@/components/composer"
import { AgentAvatar } from "@/components/agent"
import { FinishSetupCard } from "@/components/onboarding/finish-setup"
import { vnHour } from "@/lib/time"

/** Live-mode prompt ideas: generic goals, not the demo's book launch. */
const LIVE_EXAMPLES = [
  "Plan a month of Facebook posts for my page",
  "Grow my Facebook page's followers with daily posts",
  "Turn this article into 5 Facebook posts",
]

export function HomeView() {
  const { startCampaign, skipToRunning, setView, setCampaignTab } = useStore()
  const c = useCampaign()
  // Live (#135): the latest chats, not the prototype's samples.
  const overview = useCampaignOverview()
  const chats = useChatList()
  const signupTarget = c.plan.kpis.find((k) => k.k === "Email sign-ups")?.v
  // A content page's plan has its own goals (followers, reach): show the first one, not sign-ups.
  const firstKpi = !IS_MOCK && !signupTarget ? c.plan.kpis[0] : undefined
  const [starting, setStarting] = React.useState(false)
  const [chatError, setChatError] = React.useState<string | null>(null)

  // Mock keeps the prototype's in-memory flow; live starts a real chat (#87).
  const submit = (text: string, files: string[]) => {
    if (IS_MOCK) {
      startCampaign(text, files)
      return
    }
    if (starting) return
    setStarting(true)
    setChatError(null)
    void createChat(text).then(({ chatId, error }) => {
      setStarting(false)
      if (error) {
        setChatError(error)
        return
      }
      if (chatId) setView("workspace")
    })
  }

  return (
    <HomeChat onSubmit={submit} error={chatError} project>
      <FinishSetupCard />

      {c.running && (
        <div className="mt-10 grid gap-2 sm:grid-cols-2">
          <button onClick={() => setCampaignTab("overview")} className="flex items-center gap-3 rounded-xl border bg-card p-3 text-left hover:border-border-strong">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary"><RocketIcon className="size-4" /></span>
            <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-medium">{overview.name}</span><span className="block text-[12px] text-faint">Day {c.day} · {firstKpi ? `Goal: ${firstKpi.v}` : `${c.signups.toLocaleString()}${signupTarget ? ` of ${signupTarget}` : ""} sign-ups`} · {c.health}</span></span>
            <ArrowRightIcon className="size-4 text-faint" />
          </button>
          <button onClick={() => setView("inbox")} className="flex items-center gap-3 rounded-xl border bg-card p-3 text-left hover:border-border-strong">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-warning-soft text-warning"><InboxIcon className="size-4" /></span>
            <span className="min-w-0 flex-1"><span className="block text-[13.5px] font-medium">{c.items.length ? `${c.items.length} things need you` : "Nothing needs you"}</span><span className="block truncate text-[12px] text-faint">{c.items[0]?.title ?? "The crew is working"}</span></span>
            <ArrowRightIcon className="size-4 text-faint" />
          </button>
        </div>
      )}

      <div className="mt-10 flex items-center gap-2 text-[12px] font-semibold tracking-wide text-faint uppercase">Your crew</div>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {AGENTS.map((a) => (
          <div key={a.id} className="flex items-center gap-2 rounded-lg border bg-card p-2">
            <AgentAvatar id={a.id} size={26} />
            <span className="min-w-0 text-[12.5px] leading-tight">
              <span className="block font-semibold">{a.name}</span>
              <span className="block truncate text-faint">{a.role}</span>
            </span>
          </div>
        ))}
        <button onClick={() => setView("agents")} className="flex items-center justify-center gap-1 rounded-lg border border-dashed p-2 text-[12.5px] text-muted-foreground hover:text-foreground">Set up agents <ArrowRightIcon className="size-3.5" /></button>
      </div>

      {IS_MOCK ? (
        <>
          <div className="mt-8 text-[12px] font-semibold tracking-wide text-faint uppercase">Recent work</div>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <Recent icon={FileTextIcon} title="Campaign brief · Book launch" meta="Doc · edited yesterday" onClick={skipToRunning} />
            <Recent icon={TableIcon} title="Personas and message matrix" meta="Table · 3 personas" onClick={skipToRunning} />
          </div>
          <button onClick={skipToRunning} className="mt-6 inline-flex items-center gap-1.5 self-center text-[13px] text-muted-foreground hover:text-foreground">
            <PlayIcon className="size-3.5" /> Open a running campaign (sample data)
          </button>
        </>
      ) : (
        chats.length > 0 && (
          <>
            <div className="mt-8 text-[12px] font-semibold tracking-wide text-faint uppercase">Recent chats</div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {chats.slice(0, 4).map((chat) => (
                <Recent
                  key={chat.id}
                  icon={chat.campaign ? RocketIcon : FileTextIcon}
                  title={chat.title}
                  meta={`${chat.campaign ? "Campaign chat" : "Chat"} · ${chat.when}`}
                  onClick={() => {
                    selectChat(chat.id)
                    setView("workspace")
                  }}
                />
              ))}
            </div>
          </>
        )
      )}
    </HomeChat>
  )
}

type HomeChatProps = Pick<React.ComponentProps<typeof Composer>, "onSubmit" | "suggestions" | "busy" | "disabled"> & {
  project?: boolean
  error?: string | null
  children?: React.ReactNode
}

export function HomeChat({ project, error, children, ...composer }: HomeChatProps) {
  const hour = vnHour()
  const greet = hour < 12 ? "Morning" : hour < 18 ? "Afternoon" : "Evening"
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[720px] flex-col px-4 pt-[8vh] pb-16 sm:px-6 sm:pt-[12vh]">
        <h1 className="mb-7 flex items-center justify-center gap-3 font-serif text-[28px] sm:text-[34px] font-medium tracking-tight text-foreground">
          <Image src="/brand-kit/files/icon-light.svg" width={36} height={36} alt="" unoptimized />
          {IS_MOCK ? `${greet}, Sonny` : `Good ${greet.toLowerCase()}`}
        </h1>
        {project && !IS_MOCK && !IS_RELEASE ? (
          <LiveHomeComposer onSubmit={composer.onSubmit} />
        ) : (
          <Composer variant="home" autoFocus tools={!!project} mentions={!!project}
            suggestions={IS_MOCK ? EXAMPLES : LIVE_EXAMPLES} {...composer} />
        )}
        {error ? (
          <p role="alert" className="mt-2 text-center text-[12.5px] text-destructive">{error}</p>
        ) : (
          <p className="mt-2 text-center text-[12.5px] text-faint">Press Tab to use the suggestion, or type your own goal.</p>
        )}
        {children}
      </div>
    </div>
  )
}

function LiveHomeComposer({ onSubmit }: { onSubmit: HomeChatProps["onSubmit"] }) {
  const { saved } = useBrandKit()
  const name = saved?.identity.name?.trim()
  const audience = saved?.audience?.trim()
  const suggestions = React.useMemo(() => {
    if (!name && !audience) return LIVE_EXAMPLES
    const branded = name ? `${name}'s` : "my"
    const forBrand = name && audience ? `for ${name} aimed at ${audience}` : name ? `for ${name}` : `for ${audience}`
    return [
      `Plan a month of Facebook posts ${forBrand}`,
      `Grow ${branded} Facebook page's followers with daily posts${audience ? ` for ${audience}` : ""}`,
      `Turn this article into 5 Facebook posts ${forBrand}`,
    ]
  }, [name, audience])
  return <Composer variant="home" autoFocus suggestions={suggestions} onSubmit={onSubmit} />
}

function Recent({ icon: Icon, title, meta, onClick }: { icon: React.ElementType; title: string; meta: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex items-center gap-3 rounded-lg border bg-card p-3 text-left hover:border-border-strong">
      <span className="grid size-9 place-items-center rounded-md bg-muted text-muted-foreground"><Icon className="size-4" /></span>
      <span className="min-w-0">
        <span className="block truncate text-[13.5px] font-medium">{title}</span>
        <span className="text-[12px] text-faint">{meta}</span>
      </span>
    </button>
  )
}
