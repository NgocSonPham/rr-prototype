"use client"

// Home: what is left of the first-run setup.
// - The person chose "Finish later" at the Connect or Chief step: a card back to /onboarding.
// - They skipped Connect: the recommended accounts still not connected, until dismissed.

import * as React from "react"
import { useRouter } from "next/navigation"
import { ArrowRightIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { getClient, IS_MOCK } from "@/lib/data/client"
import { updateOnboarding, useOnboardingState } from "@/lib/data/onboarding"
import { useProjects } from "@/lib/data/projects"
import { PROVIDERS_INFO, type ConnectProvider } from "@/lib/connect/catalog"
import { recommendConnections } from "@/lib/onboarding/recommend"
import { FINISH_LATER_KEY } from "@/lib/onboarding/state"
import { useStore } from "@/lib/store"

export function FinishSetupCard() {
  const { state } = useOnboardingState(!IS_MOCK)
  const { projects } = useProjects()
  const { setView } = useStore()
  const router = useRouter()
  const [connected, setConnected] = React.useState<string[] | null>(null)
  const [hidden, setHidden] = React.useState(false)
  const project = projects.find((p) => p.active)
  const skipped = state?.state === "ready" && state.connectSkipped && !state.checklistDismissed

  React.useEffect(() => {
    const client = getClient()
    if (!client || !skipped) return
    let live = true
    void (async () => {
      const { data } = await client.from("connections").select("provider, status")
      if (live) setConnected(((data ?? []) as { provider: string; status: string }[]).filter((r) => r.status !== "revoked").map((r) => r.provider))
    })()
    return () => {
      live = false
    }
  }, [skipped])

  if (IS_MOCK || !state || hidden) return null

  if (state.state === "connect_pending") {
    return (
      <div className="mt-8 flex flex-col gap-3 rounded-xl border border-primary/30 bg-primary-soft p-4 sm:flex-row sm:items-center" data-testid="finish-setup">
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-medium">Finish setting up {state.workspaceName ?? "your project"}</p>
          <p className="text-[12.5px] text-muted-foreground">{state.step === "chief" ? "1 step left: give the crew its first goal." : "2 steps left: connect your accounts and meet your Chief."}</p>
        </div>
        <Button
          size="sm"
          onClick={() => {
            window.sessionStorage.removeItem(FINISH_LATER_KEY)
            router.push(`/onboarding?step=${state.step === "chief" ? "chief" : "connect"}`)
          }}
        >
          Continue setup <ArrowRightIcon />
        </Button>
      </div>
    )
  }

  if (!skipped || connected === null || !project) return null
  const missing = recommendConnections(project).recommended.map((r) => r.provider).filter((p: ConnectProvider) => !connected.includes(p))
  if (missing.length === 0) return null

  return (
    <div className="mt-8 flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-center" data-testid="finish-setup-connect">
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-medium">Connect your accounts</p>
        <p className="text-[12.5px] text-muted-foreground">{missing.map((p) => PROVIDERS_INFO[p].name).join(" · ")}: the crew can post and read stats once they are connected.</p>
      </div>
      <div className="flex items-center gap-2">
        <Button size="sm" onClick={() => setView("connections")}>
          Open Connections <ArrowRightIcon />
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Dismiss"
          onClick={() => {
            setHidden(true)
            void updateOnboarding(null, { checklist_dismissed: true })
          }}
        >
          <XIcon />
        </Button>
      </div>
    </div>
  )
}
