"use client"

// /onboarding in release scope (website assistants only), full page:
// [1 Your business] → [2 Your website] → [3 First assistant] → [4 Done → Install]
// The release leaves out "Your website" (releaseSteps).
// Progress comes from the data (lib/onboarding/release-steps.ts), so a refresh
// or another device resumes at the right step.

import { LoadingState } from "../ui/loading-state"
import Image from "next/image"
import * as React from "react"
import { useRouter } from "next/navigation"
import { ArrowRightIcon, CheckIcon, GlobeIcon, LogOutIcon, SparklesIcon } from "lucide-react"
import { signOut, useSession } from "@/lib/auth"
import { getClient, IS_MOCK } from "@/lib/data/client"
import { fetchOnboardingState } from "@/lib/data/onboarding"
import { createProject, mapProject } from "@/lib/data/projects"
import { countAssistants, finishReleaseOnboarding, patchProjectMeta } from "@/lib/data/project-settings"
import { rememberWebsiteAgent } from "@/lib/data/website-agents"
import { ProjectLogo } from "@/components/shell/project-logo"
import { AGENT_NAME_MAX, agentNameError, normalizeAgentName } from "@/lib/website-agent/agent-name"
import { createWebsiteAgent, readActiveWorkspaceId } from "@/lib/data/website-create"
import {
  RELEASE_STEP_LABEL,
  doneTarget,
  normalizeWebsite,
  readReleaseSetup,
  releaseStepIndex,
  releaseSteps,
  resumeStep,
  suggestAssistantName,
  validateProjectName,
  type ReleaseProgress,
  type ReleaseStep,
} from "@/lib/onboarding/release-steps"
import { ASSISTANT_LANGUAGES, WEBSITE_TEMPLATES, type SetupLocale, type TemplateId } from "@/lib/website-agent/templates"
import type { ReplyLanguageSetting } from "@/lib/website-agent/behaviour/types"
import { TemplateOptions } from "@/components/views/website-agents/template-options"
import { cn } from "@/lib/utils"

const STEPS = releaseSteps()

type Loaded = { step: ReleaseStep; projectName?: string; language: SetupLocale; progress: ReleaseProgress }

async function loadProgress(isNew: boolean): Promise<{ redirect: string } | Loaded> {
  const client = getClient()
  if (IS_MOCK || !client) return { step: "project", language: "en", progress: { websiteSkipped: false, assistantSkipped: false, assistants: 0 } }
  const ob = await fetchOnboardingState()
  if (!ob.state) throw new Error(ob.error ?? "Your setup could not be loaded.")
  if (ob.state.state === "ready" && !isNew) return { redirect: "/app?resume=1" }
  if (ob.state.state === "no_project" || isNew) {
    return { step: "project", language: "en", progress: { websiteSkipped: false, assistantSkipped: false, assistants: 0 } }
  }
  const { data, error } = await client.rpc("list_projects")
  if (error) throw new Error("Your project could not be loaded.")
  const rows = (Array.isArray(data) ? data : []) as (Parameters<typeof mapProject>[0] & { meta: unknown })[]
  const row = rows.find((r) => r.active) ?? rows[0]
  if (!row) return { step: "project", language: "en", progress: { websiteSkipped: false, assistantSkipped: false, assistants: 0 } }
  const project = mapProject(row)
  const setup = readReleaseSetup(row.meta)
  const progress: ReleaseProgress = { website: project.website, ...setup, assistants: await countAssistants(project.id) }
  return { step: resumeStep(ob.state, progress), projectName: project.name, language: project.language === "vi" ? "vi" : "en", progress }
}

export function ReleaseOnboarding() {
  const router = useRouter()
  const session = useSession()
  const signedIn = IS_MOCK || session.signedIn
  const [isNew, setIsNew] = React.useState<boolean | null>(null)
  const [loaded, setLoaded] = React.useState<Loaded | null>(null)
  const [loadError, setLoadError] = React.useState<string | null>(null)
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the URL is only readable after mount
    setIsNew(new URLSearchParams(window.location.search).get("new") === "1")
  }, [])

  React.useEffect(() => {
    if (!IS_MOCK && !session.loading && !session.signedIn) router.replace("/sign-in?next=/onboarding")
  }, [session.loading, session.signedIn, router])

  React.useEffect(() => {
    if (!signedIn || isNew === null) return
    let live = true
    loadProgress(isNew).then(
      (r) => {
        if (!live) return
        if ("redirect" in r) return router.replace(r.redirect)
        setLoaded(r)
        setLoadError(null)
      },
      (e: unknown) => {
        if (live) setLoadError(e instanceof Error ? e.message : "Your setup could not be loaded.")
      },
    )
    return () => {
      live = false
    }
  }, [signedIn, isNew, attempt, router])

  const go = (patch: Partial<Loaded>) => {
    setLoaded((l) => (l ? { ...l, ...patch, progress: { ...l.progress, ...(patch.progress ?? {}) } } : l))
    window.scrollTo({ top: 0 })
  }

  return (
    <div className="flex min-h-dvh flex-col bg-background" data-testid="release-onboarding" data-step={loaded?.step}>
      <header className="border-b bg-card">
        <div className="mx-auto flex h-14 max-w-[1040px] items-center gap-3 px-4 sm:px-6">
          <a href="/app" className="mr-auto min-w-0"><Image src="/brand-kit/files/horizontal-light.svg" alt="RevenuesRocket.ai" width={178} height={26} unoptimized /></a>
          {session.email && <span className="hidden max-w-[220px] truncate text-[12.5px] text-faint md:inline">{session.email}</span>}
          {isNew && loaded?.step === "project" && (
            <button onClick={() => router.push("/app")} className="h-10 rounded-md px-3 text-[13px] text-muted-foreground hover:bg-accent hover:text-foreground">Cancel</button>
          )}
          {!IS_MOCK && (
            <button onClick={() => void signOut().then(() => router.replace("/sign-in"))} className="flex h-10 items-center gap-1.5 rounded-md px-3 text-[13px] text-muted-foreground hover:bg-accent hover:text-foreground" data-testid="onboarding-sign-out">
              <LogOutIcon className="size-4" /> Sign out
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-[640px] flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-10">
        <Stepper step={loaded?.step ?? "project"} />
        <div className="mt-6 rounded-xl border bg-card p-5 sm:p-7">
          {loadError ? (
            <div className="flex flex-col items-start gap-3" role="alert">
              <h1 className="m-0 text-[20px] font-semibold">We couldn&apos;t load your setup</h1>
              <p className="m-0 text-[14px] text-muted-foreground">{loadError} Check your connection and try again.</p>
              <PrimaryButton onClick={() => setAttempt((a) => a + 1)}>Try again</PrimaryButton>
            </div>
          ) : !loaded ? (
            <LoadingState label="Loading your setup" />
          ) : loaded.step === "project" ? (
            <StepProjectName onDone={(name) => go({ step: STEPS.includes("website") ? "website" : "assistant", projectName: name, progress: { website: undefined, websiteSkipped: false, assistantSkipped: false, assistants: 0 } })} />
          ) : loaded.step === "website" ? (
            <StepWebsite
              projectName={loaded.projectName}
              onDone={(website) => go({ step: loaded.progress.assistants > 0 ? "done" : "assistant", progress: { ...loaded.progress, website } })}
              onSkip={() => go({ step: loaded.progress.assistants > 0 ? "done" : "assistant", progress: { ...loaded.progress, websiteSkipped: true } })}
              progress={loaded.progress}
            />
          ) : loaded.step === "assistant" ? (
            <StepAssistant
              projectName={loaded.projectName}
              progress={loaded.progress}
              onDone={() => go({ step: "done", progress: { ...loaded.progress, assistants: loaded.progress.assistants + 1 } })}
              onSkip={() => go({ step: "done", progress: { ...loaded.progress, assistantSkipped: true } })}
            />
          ) : (
            <StepDone progress={loaded.progress} />
          )}
        </div>
      </main>
    </div>
  )
}

function Stepper({ step }: { step: ReleaseStep }) {
  const current = releaseStepIndex(step)
  return (
    <nav aria-label="Setup steps" data-testid="onboarding-steps">
      <p className="m-0 text-center text-[13px] font-medium text-muted-foreground sm:hidden">
        Step {current + 1} of {STEPS.length} · {RELEASE_STEP_LABEL[step]}
      </p>
      <div className="mx-auto mt-2.5 h-1.5 max-w-[240px] overflow-hidden rounded-full bg-muted sm:hidden">
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${((current + 1) / STEPS.length) * 100}%` }} />
      </div>
      <ol className="m-0 hidden list-none items-center justify-center gap-2 p-0 text-[13px] sm:flex">
        {STEPS.map((s, i) => (
          <li key={s} className="flex items-center gap-2" aria-current={i === current ? "step" : undefined}>
            <span className={cn("grid size-6 place-items-center rounded-full text-[11.5px] font-semibold", i < current ? "bg-success text-white" : i === current ? "bg-primary text-white" : "bg-muted text-faint")}>
              {i < current ? <CheckIcon className="size-3.5" /> : i + 1}
            </span>
            <span className={cn(i === current ? "font-medium text-foreground" : "text-muted-foreground")}>{RELEASE_STEP_LABEL[s]}</span>
            {i < STEPS.length - 1 && <span className="h-px w-6 bg-border md:w-10" />}
          </li>
        ))}
      </ol>
    </nav>
  )
}

function StepHeading({ title, lead }: { title: string; lead: string }) {
  return (
    <div className="mb-5">
      <h1 className="m-0 text-[22px] leading-tight font-semibold">{title}</h1>
      <p className="m-0 mt-1.5 text-[14px] text-muted-foreground">{lead}</p>
    </div>
  )
}

const input = "h-12 w-full rounded-[10px] border border-border-strong bg-card px-3.5 text-[15px] text-foreground outline-none placeholder:text-faint focus:border-primary aria-[invalid=true]:border-destructive"

function PrimaryButton({ className, ...props }: React.ComponentPropsWithRef<"button">) {
  return <button type="button" className={cn("inline-flex h-12 items-center justify-center gap-2 rounded-[10px] bg-primary px-5 text-[14.5px] font-medium text-white hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50", className)} {...props} />
}

function SecondaryButton({ className, ...props }: React.ComponentPropsWithRef<"button">) {
  return <button type="button" className={cn("inline-flex h-12 items-center justify-center rounded-[10px] px-4 text-[14px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50", className)} {...props} />
}

function ErrorLine({ id, text }: { id: string; text: string | null }) {
  return <p id={id} role={text ? "alert" : undefined} className="m-0 mt-1.5 min-h-5 text-[13px] text-destructive">{text ?? ""}</p>
}

// --- 1 Your business ---------------------------------------------------------------------

function StepProjectName({ onDone }: { onDone: (name: string) => void }) {
  const [name, setName] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [requestId] = React.useState(() => crypto.randomUUID())
  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    const problem = validateProjectName(name)
    if (problem) return setError(problem)
    setBusy(true)
    setError(null)
    const r = IS_MOCK ? { ok: true as const } : await createProject(name, { language: "en", created_from: "release-onboarding" }, requestId)
    setBusy(false)
    if (!r.ok) return setError(r.error ?? "The project could not be created. Try again.")
    // A refresh now resumes this project instead of starting another one.
    window.history.replaceState(null, "", "/onboarding")
    onDone(name.trim())
  }
  return (
    <form onSubmit={submit} noValidate>
      <StepHeading title="What's your business called?" lead="This is the name of your project. You can change it later in Project settings." />
      <label htmlFor="ob-name" className="text-[13.5px] font-medium">Business or project name</label>
      {/* The project's mark as it will show in the app until it gets a logo (Project settings). */}
      <div className="mt-1.5 flex items-center gap-2.5">
        <ProjectLogo name={name.trim() || "Sunrise Bakery"} size="md" className={cn(!name.trim() && "opacity-40")} />
        <input id="ob-name" autoFocus value={name} maxLength={80} onChange={(e) => { setName(e.target.value); setError(null) }} placeholder="Sunrise Bakery" aria-invalid={!!error} aria-describedby="ob-name-error" className={cn(input, "min-w-0 flex-1")} />
      </div>
      <ErrorLine id="ob-name-error" text={error} />
      <div className="mt-4 flex flex-wrap gap-2">
        <PrimaryButton type="submit" disabled={busy} className="w-full sm:w-auto">{busy ? "Creating…" : <>Continue <ArrowRightIcon className="size-4" /></>}</PrimaryButton>
      </div>
    </form>
  )
}

// --- 2 Your website ----------------------------------------------------------------------

function StepWebsite({ projectName, progress, onDone, onSkip }: { projectName?: string; progress: ReleaseProgress; onDone: (url: string) => void; onSkip: () => void }) {
  const [site, setSite] = React.useState(progress.website ?? "")
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState<"save" | "skip" | null>(null)
  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    const r = normalizeWebsite(site)
    if ("error" in r) return setError(r.error)
    setBusy("save")
    setError(null)
    const saved = await patchProjectMeta({ website: r.url })
    setBusy(null)
    if (!saved.ok) return setError(saved.error)
    onDone(r.url)
  }
  const skip = async () => {
    setBusy("skip")
    setError(null)
    const saved = await patchProjectMeta({ release_setup: { website_skipped: true, assistant_skipped: progress.assistantSkipped } })
    setBusy(null)
    if (!saved.ok) return setError(saved.error)
    onSkip()
  }
  return (
    <form onSubmit={submit} noValidate>
      <StepHeading title="Where is your website?" lead={`Your assistant will answer visitors on this site${projectName ? ` for ${projectName}` : ""}. We only use the address to show you where to install it.`} />
      <label htmlFor="ob-site" className="text-[13.5px] font-medium">Website address</label>
      <div className="relative mt-1.5">
        <GlobeIcon aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-faint" />
        <input id="ob-site" autoFocus inputMode="url" autoComplete="url" value={site} onChange={(e) => { setSite(e.target.value); setError(null) }} placeholder="yourbusiness.com" aria-invalid={!!error} aria-describedby="ob-site-error" className={cn(input, "pl-10")} />
      </div>
      <ErrorLine id="ob-site-error" text={error} />
      <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
        <SecondaryButton onClick={() => void skip()} disabled={busy !== null}>{busy === "skip" ? "Skipping…" : "I don't have a website yet"}</SecondaryButton>
        <PrimaryButton type="submit" disabled={busy !== null} className="sm:ml-auto">{busy === "save" ? "Saving…" : <>Continue <ArrowRightIcon className="size-4" /></>}</PrimaryButton>
      </div>
    </form>
  )
}

// --- 3 First assistant (the Create API) ---------------------------------------------------

function StepAssistant({ projectName, progress, onDone, onSkip }: { projectName?: string; progress: ReleaseProgress; onDone: () => void; onSkip: () => void }) {
  const [templateId, setTemplateId] = React.useState<TemplateId>(WEBSITE_TEMPLATES[0]!.id)
  const [name, setName] = React.useState(() => suggestAssistantName(projectName))
  const [language, setLanguage] = React.useState<ReplyLanguageSetting>("match")
  const [requestId] = React.useState(() => crypto.randomUUID())
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState<"create" | "skip" | null>(null)
  const inFlight = React.useRef(false)

  const create = async (event: React.FormEvent) => {
    event.preventDefault()
    if (inFlight.current) return
    const problem = agentNameError(name)
    if (problem) return setError(problem)
    const clean = normalizeAgentName(name)
    const client = getClient()
    if (IS_MOCK || !client) return onDone()
    inFlight.current = true
    setBusy("create")
    setError(null)
    try {
      const ws = await readActiveWorkspaceId(client)
      if (!ws) throw new Error("There is no active project.")
      // Same request id on a retry: the server returns the first assistant.
      const result = await createWebsiteAgent(client, { workspaceId: ws, requestId, name: clean, template: templateId, language })
      await rememberWebsiteAgent(ws, result.agentId)
      onDone()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The assistant could not be created. Try again.")
    } finally {
      inFlight.current = false
      setBusy(null)
    }
  }
  const skip = async () => {
    setBusy("skip")
    setError(null)
    const saved = await patchProjectMeta({ release_setup: { website_skipped: progress.websiteSkipped, assistant_skipped: true } })
    setBusy(null)
    if (!saved.ok) return setError(saved.error)
    onSkip()
  }

  return (
    <form onSubmit={create} noValidate>
      <StepHeading title="Create your first assistant" lead="Pick what it should mainly do. You'll teach it about your business next, and nothing goes live until you publish." />
      <TemplateOptions value={templateId} onChange={setTemplateId} />
      <div className="mt-5 grid gap-4 sm:grid-cols-[1fr_200px]">
        <div>
          <label htmlFor="ob-agent" className="text-[13.5px] font-medium">Assistant name</label>
          <input id="ob-agent" value={name} maxLength={AGENT_NAME_MAX} onChange={(e) => { setName(e.target.value); setError(null) }} aria-invalid={!!error && !!agentNameError(name)} className={cn(input, "mt-1.5")} />
        </div>
        <div>
          <label htmlFor="ob-lang" className="text-[13.5px] font-medium">Replies in</label>
          <select id="ob-lang" value={language} onChange={(e) => setLanguage(e.target.value as ReplyLanguageSetting)} className={cn(input, "mt-1.5")}>
            {ASSISTANT_LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select>
        </div>
      </div>
      <ErrorLine id="ob-agent-error" text={error} />
      <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
        <SecondaryButton onClick={() => void skip()} disabled={busy !== null}>{busy === "skip" ? "Skipping…" : "Skip for now"}</SecondaryButton>
        <PrimaryButton type="submit" disabled={busy !== null} className="sm:ml-auto">{busy === "create" ? "Creating…" : <>Create assistant <ArrowRightIcon className="size-4" /></>}</PrimaryButton>
      </div>
    </form>
  )
}

// --- 4 Done ------------------------------------------------------------------------------

function StepDone({ progress }: { progress: ReleaseProgress }) {
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const has = progress.assistants > 0
  const finish = async () => {
    setBusy(true)
    setError(null)
    const r = await finishReleaseOnboarding()
    if (!r.ok) {
      setBusy(false)
      return setError(r.error)
    }
    window.location.assign("/app"+doneTarget(progress).slice(1))
  }
  return (
    <div>
      <span className="mb-4 grid size-12 place-items-center rounded-full bg-success-soft text-success"><SparklesIcon className="size-6" /></span>
      <StepHeading
        title={has ? "Your assistant is ready" : "You're all set"}
        lead={has
          ? "Next, add your website address. Then try it in a practice chat, teach it about your business and publish when you're happy. Nothing shows on your site until you turn it on."
          : "Create a website assistant whenever you're ready. It only takes a minute."}
      />
      <ul className="m-0 mb-5 flex list-none flex-col gap-2 p-0 text-[14px]">
        <Done label="Project created" />
        {STEPS.includes("website") && <Done label={progress.website ? `Website: ${progress.website.replace(/^https?:\/\//, "")}` : "Website: add it later in Project settings"} muted={!progress.website} />}
        <Done label={has ? "First assistant created" : "Assistant: create one from Website assistants"} muted={!has} />
      </ul>
      <ErrorLine id="ob-done-error" text={error} />
      <PrimaryButton onClick={() => void finish()} disabled={busy} className="mt-2 w-full sm:w-auto" data-testid="onboarding-finish">
        {busy ? "Opening…" : has ? <>Add your website <ArrowRightIcon className="size-4" /></> : <>Go to Website assistants <ArrowRightIcon className="size-4" /></>}
      </PrimaryButton>
    </div>
  )
}

function Done({ label, muted }: { label: string; muted?: boolean }) {
  return (
    <li className="flex items-center gap-2.5">
      <span className={cn("grid size-5 shrink-0 place-items-center rounded-full", muted ? "bg-muted text-faint" : "bg-success text-white")}><CheckIcon className="size-3" /></span>
      <span className={cn("min-w-0 truncate", muted && "text-muted-foreground")}>{label}</span>
    </li>
  )
}
