"use client"

import { brandSteps } from "@/lib/mock/demo-runner"

// Onboarding step 2: the company profile. Ollie drafts the brand kit from the
// website and notes (worker job brand_generate); this step shows what Ollie is
// doing (meta.brand_kit.stage) and waits for it. Owner rule: nobody gets into
// the app before the draft is done. Retry and "Continue anyway" appear only
// after the draft failed or stalled (no progress for 4 minutes); the server
// checks the same (update_onboarding refuses to leave this step otherwise).

import Image from "next/image"
import { rule, imagery } from "@/lib/mock/demo-onboarding"
import * as React from "react"
import { AlertTriangleIcon, ArrowRightIcon, CheckIcon, CircleIcon, Loader2Icon, RotateCwIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { IS_MOCK } from "@/lib/data/client"
import { regenerateBrandKit, useProjects, type Project } from "@/lib/data/projects"
import { MOCK_PROFILE, useBrandKit, type BrandProfile } from "@/lib/data/brand-kit"
import { profileGate, type BrandKitProgress, type ProfileGate } from "@/lib/onboarding/state"
import { shortUrl } from "@/lib/onboarding/recommend"
import { cn } from "@/lib/utils"
import type { MockProject } from "./onboarding-flow"

const POLL_MS = 3000
/** Mock mode: Ollie "drafts" in a few seconds. */
const MOCK_STAGES: BrandKitProgress["stage"][] = ["reading", "socials", "writing", "logos"]

/** The stages Ollie goes through, in order, for the checklist. */
const STAGES = [
  { id: "reading", label: "Read your website and links" },
  { id: "socials", label: "Find your social accounts" },
  { id: "writing", label: "Write audience, offer and voice" },
  { id: "logos", label: "Save your logos" },
] as const

/** A new brand (no website or links): Ollie builds it from zero. */
const ZERO_STAGES = [
  { id: "positioning", label: "Pick the positioning" },
  { id: "voice", label: "Write audience, offer and voice" },
  { id: "colours", label: "Choose colours and fonts" },
  { id: "logo", label: "Make a logo" },
] as const
/** Ollie writes a from-zero kit in one model call: the checklist moves on with the time spent (about 20 s a step). */
const ZERO_STEP_MS = 20_000

function useNow(ms: number) {
  const [now, setNow] = React.useState(() => Date.now())
  React.useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), ms)
    return () => window.clearInterval(t)
  }, [ms])
  return now
}

/** Mock mode: a fake project whose kit walks through the stages in ~4 s. */
function mockProjectAt(mock: MockProject | null, now: number): Project | undefined {
  if (!mock) return undefined
  const t = process.env.NODE_ENV === "test" ? MOCK_STAGES.length : Math.floor((now - mock.createdAt) / 650)
  const stage = MOCK_STAGES[Math.min(MOCK_STAGES.length - 1, Math.max(0, t))]
  const ready = t >= MOCK_STAGES.length
  return {
    id: "mock",
    name: mock.form.name,
    slug: "mock",
    active: true,
    references: [],
    channels: mock.form.channels,
    hasDriveDocs: mock.form.hasDriveDocs,
    goal: mock.form.goal,
    description: mock.form.description,
    ...(mock.form.website ? { website: mock.form.website } : {}),
    detectedSocials: t >= 2 ? [{ provider: "facebook", url: "https://www.facebook.com/workoptional" }, { provider: "linkedin", url: "https://www.linkedin.com/company/workoptional" }] : [],
    brandKit: ready
      ? { status: "ready", unreadable: [], at: new Date(now).toISOString() }
      : { status: "running", unreadable: [], at: new Date(now).toISOString(), stage, ...(stage === "reading" ? { detail: mock.form.website || "your notes", done: 0, total: 1 } : {}) },
  }
}

export function StepProfile({ mock, onContinue }: { mock: MockProject | null; onContinue: (anyway: boolean) => Promise<string | null> }) {
  // A 1 s tick: the elapsed time and the bar visibly move while Ollie works (owner 10 Dec: it looked frozen).
  const now = useNow(IS_MOCK ? 200 : 1000)
  const { projects, loading } = useProjects(IS_MOCK ? 0 : POLL_MS)
  const mockProject = mockProjectAt(mock, now)
  const project = IS_MOCK ? mockProject : projects.find((p) => p.active)
  const gate: ProfileGate = loading && !IS_MOCK ? { kind: "waiting", label: "Checking on Ollie…", percent: 2 } : profileGate(project?.brandKit, now)
  const [busy, setBusy] = React.useState<"continue" | "anyway" | "retry" | null>(null)
  const [error, setError] = React.useState("")
  const [retried, setRetried] = React.useState(0)

  const go = async (anyway: boolean) => {
    setBusy(anyway ? "anyway" : "continue")
    setError("")
    const e = await onContinue(anyway)
    if (e) {
      setBusy(null)
      setError(e)
    }
  }
  const retry = async () => {
    setBusy("retry")
    setError("")
    const r = IS_MOCK ? { ok: true } : await regenerateBrandKit()
    setBusy(null)
    if (!r.ok) setError("error" in r && r.error ? r.error : "Could not ask Ollie again.")
    else setRetried((n) => n + 1)
  }

  const canContinue = gate.kind === "ready" || gate.kind === "nothing"
  const trouble = gate.kind === "failed" || gate.kind === "stalled"
  const source = project?.website ? shortUrl(project.website) : project?.references[0] ? shortUrl(project.references[0]) : "your notes"
  const fromZero = !project?.website && (project?.references.length ?? 0) === 0

  return (
    <section data-testid="onboarding-profile" data-gate={gate.kind}>
      <h1 className="font-serif text-[26px] font-medium tracking-tight sm:text-[30px]">
        {canContinue ? "Your company profile is ready" : trouble ? "Ollie needs a hand" : fromZero ? "Ollie is building your brand" : `Ollie is reading ${source}`}
      </h1>
      <p className="mt-1 text-[14px] text-muted-foreground">
        {canContinue
          ? "Here is what the crew will write with. You can edit everything later in Brand kit."
          : IS_MOCK ? "Ollie is reviewing the launch brief and building your Brand Kit." : trouble
            ? "Ollie could not finish your company profile. Try again, or continue and finish it later in Brand kit."
            : fromZero
              ? "No website yet, so Ollie, your Brand Keeper, builds the brand kit from zero: positioning, voice, colours and a logo. This takes a minute or two; please stay on this page."
              : "Ollie, your Brand Keeper, drafts your company profile so every post sounds like you. This takes a minute or two; please stay on this page."}
      </p>

      <ProgressCard gate={gate} kit={project?.brandKit} retried={retried} fromZero={fromZero} now={now} />

      {fromZero ? (
        <div className="mt-4">
          <ProfileSummary ready={gate.kind === "ready"} />
        </div>
      ) : (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <SocialsCard project={project} className="md:order-2" />
          <ProfileSummary ready={gate.kind === "ready"} className="md:order-1" />
        </div>
      )}

      {error && <p className="mt-3 text-[13px] text-destructive" role="alert">{error}</p>}

      <div className="fixed inset-x-0 bottom-0 z-10 flex flex-wrap items-center gap-2 border-t bg-background/95 p-3 backdrop-blur md:static md:mt-6 md:justify-end md:border-0 md:bg-transparent md:p-0">
        {trouble && (
          <>
            <Button variant="outline" onClick={() => void retry()} disabled={busy !== null} data-testid="ob-retry">
              {busy === "retry" ? <Loader2Icon className="animate-spin" /> : <RotateCwIcon />} Try again
            </Button>
            <Button variant="outline" onClick={() => void go(true)} disabled={busy !== null} data-testid="ob-continue-anyway">
              {busy === "anyway" && <Loader2Icon className="animate-spin" />} Continue anyway
            </Button>
          </>
        )}
        {!trouble && (
          <Button onClick={() => void go(false)} disabled={!canContinue || busy !== null} className="flex-1 md:flex-none" data-testid="ob-profile-continue">
            {busy === "continue" ? <Loader2Icon className="animate-spin" /> : null}
            {canContinue ? "Continue to connections" : "Waiting for Ollie…"}
            {canContinue && busy === null && <ArrowRightIcon />}
          </Button>
        )}
      </div>
    </section>
  )
}

function ProgressCard({ gate, kit, retried, fromZero, now }: { gate: ProfileGate; kit?: BrandKitProgress; retried: number; fromZero: boolean; now: number }) {
  const zero = fromZero || kit?.from_zero === true
  const stages: readonly { id: string; label: string }[] = zero ? ZERO_STAGES : STAGES
  const at = kit?.at ? Date.parse(kit.at) : NaN
  const elapsed = Number.isFinite(at) ? Math.max(0, now - at) : 0
  const stageIdx =
    kit?.status === "ready"
      ? stages.length
      : zero
        ? kit?.status === "running"
          ? Math.min(stages.length - 1, Math.floor(elapsed / ZERO_STEP_MS))
          : -1
        : stages.findIndex((s) => s.id === kit?.stage)
  // From zero: the bar follows the checklist (the server only says queued / running / ready).
  // While queued the bar creeps from 5% to 12% so it never sits still; it never claims more than that.
  const queuedCreep = kit?.status === "queued" ? Math.min(7, Math.floor(elapsed / 4000)) : 0
  const percent = gate.kind === "waiting" && zero && kit?.status === "running" ? Math.min(92, 15 + Math.round((elapsed / (ZERO_STEP_MS * stages.length)) * 75)) : gate.kind === "waiting" ? gate.percent + queuedCreep : 100
  const seconds = Math.floor(elapsed / 1000)
  if (gate.kind === "nothing") {
    return <div className="mt-5 rounded-xl border bg-muted/40 px-4 py-3 text-[13.5px] text-muted-foreground">Nothing to draft from yet. Add your website or notes later in Brand kit.</div>
  }
  return (
    <div
      className={cn(
        "mt-5 rounded-xl border px-4 py-4",
        gate.kind === "ready" ? "border-success/40 bg-success-soft" : gate.kind === "waiting" ? "border-primary/30 bg-primary-soft" : "border-warning/40 bg-warning-soft",
      )}
      data-testid="brand-draft-progress"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 shrink-0">
          {gate.kind === "ready" ? <CheckIcon className="size-5 text-success" /> : gate.kind === "waiting" ? <Loader2Icon className="size-5 animate-spin text-primary" /> : <AlertTriangleIcon className="size-5 text-warning" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-medium">
            {gate.kind === "ready" ? "Ollie drafted your company profile." : gate.kind === "waiting" ? (IS_MOCK && kit?.stage ? brandSteps[MOCK_STAGES.indexOf(kit.stage)] : gate.label) : gate.reason}
            {gate.kind === "waiting" && seconds > 0 && <span className="ml-1.5 text-[12.5px] font-normal tabular-nums text-muted-foreground" data-testid="brand-draft-elapsed">· {seconds}s</span>}
          </p>
          {gate.kind === "waiting" && gate.detail && <p className="truncate text-[12.5px] text-muted-foreground">{gate.detail}</p>}
          {(gate.kind === "failed" || gate.kind === "stalled") && (
            <p className="mt-0.5 text-[12.5px] text-muted-foreground">
              Try again, or continue without it: the crew then writes from what you entered, and you can draft the profile later in Brand kit.
              {retried > 0 ? " Asked Ollie again." : ""}
            </p>
          )}
          {gate.kind === "ready" && kit?.unreadable?.length ? (
            <p className="mt-0.5 text-[12.5px] text-muted-foreground">Could not read: {kit.unreadable.map(shortUrl).join(", ")} (sign-in pages). Paste what matters from them into Brand kit later.</p>
          ) : null}
        </div>
      </div>
      {gate.kind === "waiting" && <Progress value={percent} className="mt-3 h-1.5" />}
      <ol className="mt-3 grid gap-1.5 text-[13px] sm:grid-cols-2">
        {stages.map((s, i) => {
          const done = gate.kind === "ready" || i < stageIdx
          const now = gate.kind === "waiting" && i === stageIdx
          return (
            <li key={s.id} className={cn("flex items-center gap-2", done ? "text-foreground" : now ? "font-medium text-foreground" : "text-faint")}>
              {done ? <CheckIcon className="size-3.5 text-success" /> : now ? <Loader2Icon className="size-3.5 animate-spin text-primary" /> : <CircleIcon className="size-3.5" />}
              {s.label}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

const PROVIDER_NAME: Record<string, string> = { facebook: "Facebook", linkedin: "LinkedIn", instagram: "Instagram", x: "X", youtube: "YouTube", tiktok: "TikTok" }

function SocialsCard({ project, className }: { project?: Project; className?: string }) {
  const kit = project?.brandKit
  const searching = !!kit && (kit.status === "queued" || (kit.status === "running" && (!kit.stage || kit.stage === "reading" || kit.stage === "socials")))
  const socials = project?.detectedSocials ?? []
  return (
    <div className={cn("rounded-xl border bg-card p-4", className)} data-testid="ob-socials">
      <h2 className="text-[13px] font-semibold">Found on your website</h2>
      {socials.length > 0 ? (
        <ul className="mt-2 flex flex-col gap-1.5 text-[13px]">
          {socials.map((s) => (
            <li key={s.url} className="flex min-w-0 items-center gap-2">
              <span className="w-[72px] shrink-0 text-faint">{PROVIDER_NAME[s.provider] ?? s.provider}</span>
              <span className="truncate">{shortUrl(s.url)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[13px] text-muted-foreground">{searching ? "Looking for your social accounts…" : "No social accounts found. You can still connect them in the next step."}</p>
      )}
    </div>
  )
}

function line(v: string | undefined, max = 220) {
  const t = (v ?? "").trim()
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t
}

/** A read-only summary of the drafted profile; full editing is in Brand kit. */
function ProfileSummary({ ready, className }: { ready: boolean; className?: string }) {
  if (IS_MOCK) return <SummaryCard className={className} profile={ready ? MOCK_PROFILE : null} />
  return <LiveSummary ready={ready} className={className} />
}

function LiveSummary({ ready, className }: { ready: boolean; className?: string }) {
  const { saved, reload } = useBrandKit()
  const seen = React.useRef(ready)
  React.useEffect(() => {
    // The draft just landed: read the new profile.
    if (ready && !seen.current) reload()
    seen.current = ready
  }, [ready, reload])
  return <SummaryCard className={className} profile={ready ? saved : null} />
}

function SummaryCard({ profile, className }: { profile: BrandProfile | null; className?: string }) {
  const rows: [string, string][] = profile
    ? [
        ["Name", line(profile.identity?.name)],
        ["Tagline", line(profile.identity?.tagline)],
        ["Audience", line(profile.audience)],
        ["Offer", line(profile.product?.offer)],
        ["Voice", line(profile.voice?.tone)],
        ...(IS_MOCK ? [["Book 2", line(profile.product?.title)], ["Rule", rule]] as [string, string][] : []),
      ]
    : []
  return (
    <div className={cn("rounded-xl border bg-card p-4", className)} data-testid="ob-profile-summary">
      <h2 className="text-[13px] font-semibold">Company profile</h2>
      {IS_MOCK && profile && <div className="mt-3 flex items-center gap-2">
        {["logo-wave.png", ...imagery].map(name => <Image key={name} src={`/demo/workoptional/${name}`} alt={name} width={44} height={44} unoptimized className="size-10 rounded object-cover" />)}
        <span className="text-xs font-medium text-[#E11D48]">#E11D48</span>
      </div>}
      {profile ? (
        <dl className="mt-2 grid grid-cols-[72px_1fr] gap-x-3 gap-y-1.5 text-[13px]">
          {rows.map(([k, v]) => (
            <React.Fragment key={k}>
              <dt className="text-faint">{k}</dt>
              <dd className={cn("min-w-0", !v && "text-faint")}>{v || "Not found yet"}</dd>
            </React.Fragment>
          ))}
        </dl>
      ) : (
        <div className="mt-3 flex flex-col gap-2" aria-hidden>
          {[70, 45, 85, 60, 50].map((w, i) => (
            <div key={i} className="h-3 animate-pulse rounded bg-muted" style={{ width: `${w}%` }} />
          ))}
        </div>
      )}
    </div>
  )
}
