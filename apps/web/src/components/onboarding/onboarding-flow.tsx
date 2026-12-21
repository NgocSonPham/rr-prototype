"use client"

// /onboarding: the first-run setup, full page, no app shell.
// [1 Project] → [2 Company profile] → [3 Connect accounts] → [4 Meet your Chief]
// The server holds the step (meta.onboarding.step); this page only shows it.
// Every Continue writes the next step first, then moves. Design:
// tasks/evidence/connections/onboarding-flow.md.

import { LoadingState } from "../ui/loading-state"
import Image from "next/image"
import * as React from "react"
import { useRouter } from "next/navigation"
import { CheckIcon, LogOutIcon } from "lucide-react"
import { signOut, useSession } from "@/lib/auth"
import { IS_MOCK } from "@/lib/data/client"
import { updateOnboarding, useOnboardingState } from "@/lib/data/onboarding"
import { PROVIDERS_INFO, connectErrorText, isConnectProvider } from "@/lib/connect/catalog"
import {
  FINISH_LATER_KEY,
  ONBOARDING_STEPS,
  STEP_LABEL,
  initialStep,
  onboardingRedirect,
  stepIndex,
  type OnboardingStep,
  type ProjectForm,
} from "@/lib/onboarding/state"
import { cn } from "@/lib/utils"
import { StepProject } from "./step-project"
import { StepProfile } from "./step-profile"
import { StepConnect } from "./step-connect"
import { StepChief } from "./step-chief"

export type Notice = { ok: boolean; text: string }

/** Mock mode: the project the demo flow "created" (no server). */
export type MockProject = { form: ProjectForm; createdAt: number }

/** `?connected=` / `?connect_error=` from an OAuth round trip, read once. */
function readConnectResult(q: URLSearchParams): Notice | null {
  const connected = q.get("connected")
  const failed = q.get("connect_error")
  if (!connected && !failed) return null
  const provider = q.get("provider") ?? connected
  const name = isConnectProvider(provider) ? PROVIDERS_INFO[provider].name : "The platform"
  return connected
    ? { ok: true, text: `${name} is connected. The crew can use it now; publishing still waits for your approval.` }
    : { ok: false, text: `${name}: ${connectErrorText(failed)}` }
}

export function OnboardingFlow() {
  const router = useRouter()
  const session = useSession()
  const signedIn = IS_MOCK || session.signedIn
  const ob = useOnboardingState(!IS_MOCK && session.signedIn)
  const [url, setUrl] = React.useState<{ isNew: boolean; asked: string | null; result: Notice | null } | null>(null)
  const [step, setStep] = React.useState<OnboardingStep | null>(null)
  const [notice, setNotice] = React.useState<Notice | null>(null)
  const [mock, setMock] = React.useState<MockProject | null>(() => {
    if (!IS_MOCK || typeof window === "undefined" || !new URLSearchParams(location.search).has("step")) return null
    try { return JSON.parse(sessionStorage.getItem("rr:demo:project") || "null") } catch { return null }
  })

  // Read the URL once (client only), then drop the OAuth result params from it.
  // The ref keeps a second effect run (React dev StrictMode) from re-reading the
  // already-cleaned URL and losing the result.
  const urlRead = React.useRef(false)
  React.useEffect(() => {
    if (urlRead.current) return
    urlRead.current = true
    const q = new URLSearchParams(window.location.search)
    const result = readConnectResult(q)
    setUrl({ isNew: q.get("new") === "1", asked: q.get("step"), result })
    if (result) {
      q.delete("connected")
      q.delete("connect_error")
      q.delete("provider")
      const rest = q.toString()
      window.history.replaceState(null, "", `${window.location.pathname}${rest ? `?${rest}` : ""}`)
    }
  }, [])

  React.useEffect(() => {
    if (!IS_MOCK && !session.loading && !session.signedIn) router.replace("/sign-in?next=/onboarding")
  }, [session.loading, session.signedIn, router])

  // Pick the first step once the server state and the URL are known.
  React.useEffect(() => {
    if (!url || step) return
    if (IS_MOCK) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the first step comes from the URL and the server
      setStep(mock && (url.asked === "profile" || url.asked === "connect" || url.asked === "chief") ? url.asked : "project")
      return
    }
    if (!ob.state) {
      // The state could not be read (RPC missing on an old database): never trap anyone here.
      if (ob.error) router.replace("/app")
      return
    }
    if (onboardingRedirect(ob.state, url.isNew) === "app") {
      router.replace("/app")
      return
    }
    const first = initialStep(ob.state, url.isNew, url.asked)
    setStep(first)
    if (url.result && first === "connect") setNotice(url.result)
  }, [url, ob.state, ob.error, step, router, mock])

  // Keep the URL on the step shown, so a refresh stays here (never ahead of the server).
  React.useEffect(() => {
    if (!step || step === "project") return
    const q = new URLSearchParams(window.location.search)
    if (q.get("step") === step && !q.has("new")) return
    window.history.replaceState(null, "", `/onboarding?${IS_MOCK ? "legacy=1&" : ""}step=${step}`)
  }, [step])

  /** Write the next step on the server, then show it (or the newer step another owner reached). */
  const advance = React.useCallback(
    async (next: OnboardingStep, flags: Parameters<typeof updateOnboarding>[1] = {}): Promise<string | null> => {
      const r = await updateOnboarding(next, flags)
      if (!r.ok) return r.error
      const reached = stepIndex(r.record.step) > stepIndex(next) ? r.record.step : next
      if (reached !== next) setNotice({ ok: true, text: "Someone else on the project already finished this step." })
      else setNotice(null)
      setStep(reached)
      window.scrollTo({ top: 0 })
      return null
    },
    [],
  )

  const back = (to: OnboardingStep) => {
    setNotice(null)
    setStep(to)
    window.scrollTo({ top: 0 })
  }

  const finishLater = () => {
    window.sessionStorage.setItem(FINISH_LATER_KEY, "1")
    router.push("/app")
  }

  if (!signedIn || !step || !url) {
    return (
      <div className="grid min-h-dvh place-items-center bg-background text-[13.5px] text-muted-foreground" data-testid="onboarding-loading">
        <LoadingState label="Loading your setup" size="page" />
      </div>
    )
  }

  const current = stepIndex(step)
  const projectName = IS_MOCK ? mock?.form.name || "WorkOptional" : ob.state?.workspaceName

  return (
    <div className="min-h-dvh bg-background" data-testid="onboarding" data-step={step}>
      <header className="sticky top-0 z-20 border-b bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1040px] items-center gap-3 px-4 sm:px-6">
          <a href="/app" className="mr-auto min-w-0"><Image src="/brand-kit/files/horizontal-light.svg" alt="RevenuesRocket.ai" width={178} height={26} unoptimized /></a>
          {current >= 2 && (
            <button onClick={finishLater} className="hidden text-[12.5px] text-muted-foreground hover:text-foreground sm:inline" data-testid="onboarding-later">
              Finish later
            </button>
          )}
          {session.email && <span className="hidden max-w-[200px] truncate text-[12.5px] text-faint md:inline">{session.email}</span>}
          {!IS_MOCK && (
            <button
              onClick={() => void signOut().then(() => router.replace("/sign-in"))}
              className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[12.5px] text-muted-foreground hover:bg-accent hover:text-foreground"
              data-testid="onboarding-sign-out"
            >
              <LogOutIcon className="size-3.5" /> Sign out
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-[1040px] px-4 pt-6 pb-32 sm:px-6 sm:pt-8 md:pb-16">
        <Stepper step={step} />
        {notice && (
          <div role="status" className={cn("mx-auto mt-5 max-w-[760px] rounded-lg border px-3 py-2.5 text-[13px]", notice.ok ? "border-success/40 bg-success-soft" : "border-destructive/30 bg-danger-soft")} data-testid="onboarding-notice">
            {notice.text}
          </div>
        )}
        <div className="mx-auto mt-6 max-w-[760px]">
          {step === "project" && (
            <StepProject
              isNew={url.isNew}
              onCancel={url.isNew ? () => router.push("/app") : undefined}
              onCreated={(form) => {
                if (IS_MOCK) {
                  const project = { form, createdAt: Date.now() }
                  sessionStorage.setItem("rr:demo:project", JSON.stringify(project))
                  sessionStorage.removeItem("rr:demo:connections")
                  setMock(project)
                }
                // A refresh now resumes the new project, not a second "new" one.
                window.history.replaceState(null, "", IS_MOCK ? "/onboarding?legacy=1" : "/onboarding")
                setNotice(null)
                setStep("profile")
                ob.reload()
                window.scrollTo({ top: 0 })
              }}
            />
          )}
          {step === "profile" && <StepProfile mock={mock} onContinue={(anyway) => advance("connect", anyway ? { continue_anyway: true } : {})} />}
          {step === "connect" && (
            <StepConnect
              mock={mock}
              projectName={projectName}
              onBack={() => back("profile")}
              onContinue={(skipped) => advance("chief", skipped ? { connect_skipped: true } : {})}
              onLater={finishLater}
            />
          )}
          {step === "chief" && <StepChief mock={mock} onBack={() => back("connect")} />}
        </div>
      </main>
    </div>
  )
}

function Stepper({ step }: { step: OnboardingStep }) {
  const current = stepIndex(step)
  return (
    <nav aria-label="Setup steps" data-testid="onboarding-steps">
      <p className="text-center text-[12.5px] font-medium text-muted-foreground sm:hidden">
        Step {current + 1} of {ONBOARDING_STEPS.length} · {IS_MOCK && step === "chief" ? "Meet Ikigai" : STEP_LABEL[step]}
      </p>
      <ol className="hidden items-center justify-center gap-2 text-[13px] sm:flex">
        {ONBOARDING_STEPS.map((s, i) => (
          <li key={s} className="flex items-center gap-2" aria-current={i === current ? "step" : undefined}>
            <span
              className={cn(
                "grid size-6 place-items-center rounded-full text-[11.5px] font-semibold",
                i < current ? "bg-success text-white" : i === current ? "bg-primary text-white" : "bg-muted text-faint",
              )}
            >
              {i < current ? <CheckIcon className="size-3.5" /> : i + 1}
            </span>
            <span className={cn(i === current ? "font-medium text-foreground" : "text-muted-foreground")}>{IS_MOCK && s === "chief" ? "Meet Ikigai" : STEP_LABEL[s]}</span>
            {i < ONBOARDING_STEPS.length - 1 && <span className="h-px w-6 bg-border lg:w-10" />}
          </li>
        ))}
      </ol>
      <div className="mx-auto mt-3 h-1 max-w-[240px] overflow-hidden rounded-full bg-muted sm:hidden">
        <div className="h-full bg-primary transition-all" style={{ width: `${((current + 1) / ONBOARDING_STEPS.length) * 100}%` }} />
      </div>
    </nav>
  )
}
