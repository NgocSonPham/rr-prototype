"use client"

import { runDemo } from "@/lib/mock/demo-runner"

// Onboarding step 4: meet the Chief. A summary of what is set up, then the
// first goal for the crew. Sending it completes onboarding and opens the chat
// with the Chief (live: createChat; mock: the prototype's interview).

import * as React from "react"
import { useRouter } from "next/navigation"
import { ArrowLeftIcon, ArrowRightIcon, CheckCircle2Icon, CircleIcon, Loader2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { AgentArt } from "../agent-art"
import { demoConnections } from "@/lib/mock/demo-onboarding"
import { getClient, IS_MOCK } from "@/lib/data/client"
import { completeOnboarding } from "@/lib/data/onboarding"
import { createChat } from "@/lib/data/chats"
import { useProjects } from "@/lib/data/projects"
import { PROVIDERS_INFO, type ConnectProvider } from "@/lib/connect/catalog"
import { AFTER_ONBOARDING_KEY, FINISH_LATER_KEY, PROMPT_KEY, safeAfterHash, suggestPrompts } from "@/lib/onboarding/state"
import type { AgentId } from "@/lib/mock"
import type { MockProject } from "./onboarding-flow"

const CREW: { id: AgentId; name: string }[] = [
  { id: "chief", name: IS_MOCK ? "Ikigai" : "Chief" },
  { id: "ollie", name: "Ollie" },
  { id: "inky", name: "Inky" },
  { id: "bea", name: "Bea" },
  { id: "zip", name: "Zip" },
  { id: "coco", name: "Coco" },
  { id: "closer", name: "Closer" },
  { id: "scout", name: "Scout" },
]

function useConnectedProviders(): ConnectProvider[] | null {
  const client = getClient()
  const [providers, setProviders] = React.useState<ConnectProvider[] | null>(IS_MOCK ? demoConnections().filter((p): p is ConnectProvider => p in PROVIDERS_INFO) : null)
  React.useEffect(() => {
    if (!client) return
    let live = true
    void (async () => {
      const { data } = await client.from("connections").select("provider, status")
      if (!live) return
      const rows = (data ?? []) as { provider: string; status: string }[]
      setProviders([...new Set(rows.filter((r) => r.status !== "revoked" && r.status !== "expired").map((r) => r.provider))].filter((p): p is ConnectProvider => p in PROVIDERS_INFO))
    })()
    return () => {
      live = false
    }
  }, [client])
  return providers
}

export function StepChief({ mock, onBack }: { mock: MockProject | null; onBack: () => void }) {
  const router = useRouter()
  const { projects } = useProjects()
  const project = projects.find((p) => p.active)
  const goal = IS_MOCK ? mock?.form.goal : project?.goal
  const description = IS_MOCK ? mock?.form.description : project?.description
  const website = IS_MOCK ? mock?.form.website : project?.website
  const suggestions = IS_MOCK ? ["Plan our 14-day Book 2 launch sprint", "Draft San’s LinkedIn launch post", "Review the opt-in page with Coco"] : suggestPrompts(goal, description, website)
  const [text, setText] = React.useState(IS_MOCK ? suggestions[0] : "")
  const [progress, report] = React.useState("")
  const [busy, setBusy] = React.useState<"send" | "dashboard" | null>(null)
  const [error, setError] = React.useState("")
  const connected = useConnectedProviders()
  const websiteConnected = IS_MOCK && demoConnections().includes("website")
  const kitStatus = IS_MOCK ? "ready" : project?.brandKit?.status

  const finish = async (): Promise<boolean> => {
    if (IS_MOCK) await runDemo(["Setting up Ikigai & your specialist crew…", "Loading the Book 2 launch calendar…", "Opening WorkOptional.ai…"], report)
    const r = await completeOnboarding()
    if (!r.ok) {
      setError(r.error ?? "Could not finish the setup.")
      return false
    }
    window.sessionStorage.removeItem(FINISH_LATER_KEY)
    return true
  }

  const send = async (prompt: string) => {
    const goalText = prompt.trim()
    if (!goalText || busy) return
    setBusy("send")
    setError("")
    if (!(await finish())) return setBusy(null)
    window.sessionStorage.removeItem(AFTER_ONBOARDING_KEY)
    if (IS_MOCK) {
      // The app's store runs the prototype's Chief interview with it.
      window.sessionStorage.setItem(PROMPT_KEY, goalText)
      router.push("/app#workspace")
      return
    }
    const { error: chatError } = await createChat(goalText)
    if (chatError) {
      // Onboarding is done; the chat can be started again from Home.
      setError(`Setup is done, but the chat did not start: ${chatError}`)
      setBusy(null)
      return
    }
    router.push("/app#workspace")
  }

  const dashboard = async () => {
    setBusy("dashboard")
    setError("")
    if (!(await finish())) return setBusy(null)
    const after = safeAfterHash(window.sessionStorage.getItem(AFTER_ONBOARDING_KEY) ?? "")
    window.sessionStorage.removeItem(AFTER_ONBOARDING_KEY)
    router.push(`/app${after ?? ""}`)
  }

  const checklist: { ok: boolean; label: string; hint?: string }[] = [
    {
      ok: kitStatus === "ready",
      label: kitStatus === "ready" ? "Company profile drafted" : "Company profile not drafted",
      hint: kitStatus === "ready" ? "Review it any time in Brand kit." : "Draft it again later in Brand kit.",
    },
    ...(IS_MOCK ? [{ ok: websiteConnected, label: `Website Assistant · Coco ${websiteConnected ? "connected" : "not connected"}` }] : []),
    ...(["facebook", "linkedin", "google"] as const).filter(p => !IS_MOCK || p !== "google" || connected?.includes(p)).map((p) => {
      const on = connected?.includes(p) ?? false
      return { ok: on, label: `${PROVIDERS_INFO[p].name} ${on ? "connected" : "not connected"}`, hint: on ? undefined : "Connect later in Connections." }
    }),
  ]

  return (
    <section data-testid="onboarding-chief">
      <h1 className="font-serif text-[26px] font-medium tracking-tight sm:text-[30px]">{IS_MOCK ? "Meet Ikigai" : "Your crew is ready"}</h1>
      {IS_MOCK && <p className="mt-2 text-sm">Welcome, San. I’m Ikigai, your Chief of Staff. I’ll coordinate the crew for our 14-day sprint toward 100 confirmed Book 2 signups. You approve every post before it goes live.</p>}
      <div className="mt-4 flex flex-wrap gap-3">
        {CREW.map((a) => (
          <span key={a.id} className="flex flex-col items-center gap-1 text-[11.5px] text-muted-foreground">
            <AgentArt id={a.id} size={40} />
            {a.name}
          </span>
        ))}
      </div>

      <ul className="mt-6 flex flex-col gap-2 rounded-xl border bg-card p-4 text-[13.5px]" data-testid="ob-checklist">
        {checklist.map((c) => (
          <li key={c.label} className="flex items-start gap-2">
            {c.ok ? <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-success" /> : <CircleIcon className="mt-0.5 size-4 shrink-0 text-faint" />}
            <span className="min-w-0">
              <span className={c.ok ? "" : "text-muted-foreground"}>{c.label}</span>
              {c.hint && <span className="text-[12.5px] text-faint"> · {c.hint}</span>}
            </span>
          </li>
        ))}
        {connected === null && <li className="text-[12.5px] text-faint">Checking connections…</li>}
      </ul>

      <form
        className="mt-6"
        onSubmit={(e) => {
          e.preventDefault()
          void send(text)
        }}
      >
        <label htmlFor="ob-first-goal" className="text-[14px] font-medium">What should the crew do first?</label>
        <div className="mt-2 flex gap-2">
          <Input id="ob-first-goal" value={text} onChange={(e) => setText(e.target.value)} placeholder={suggestions[0]} className="h-10 flex-1" data-testid="ob-first-goal" />
          <Button type="submit" size="icon-lg" disabled={!text.trim() || busy !== null} aria-label={IS_MOCK ? "Send to Ikigai" : "Send to the Chief"}>
            {busy === "send" ? <Loader2Icon className="animate-spin" /> : <ArrowRightIcon />}
          </Button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <span className="self-center text-[12.5px] text-faint">Suggestions:</span>
          {suggestions.map((s) => (
            <button key={s} type="button" disabled={busy !== null} onClick={() => void send(s)} className="rounded-full border bg-card px-3 py-1 text-left text-[12.5px] hover:border-border-strong disabled:opacity-60" data-testid="ob-suggestion">
              {s}
            </button>
          ))}
        </div>
      </form>

      {progress && <p role="status">{progress}</p>}
      {error && <p className="mt-3 text-[13px] text-destructive" role="alert">{error}</p>}

      <div className="mt-8 flex flex-col-reverse items-stretch gap-2 sm:flex-row sm:items-center">
        <Button variant="ghost" onClick={onBack} disabled={busy !== null}>
          <ArrowLeftIcon /> Back
        </Button>
        <span className="flex-1" />
        <Button variant="outline" onClick={() => void dashboard()} disabled={busy !== null} data-testid="ob-dashboard">
          {busy === "dashboard" && <Loader2Icon className="animate-spin" />} Go to dashboard instead
        </Button>
      </div>
    </section>
  )
}
