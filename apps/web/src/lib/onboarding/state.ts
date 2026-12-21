// First-run onboarding: the states, the guard and the rules of each step.
// Pure (no React, no Supabase) so it is tested on its own. The server is the
// source of truth: onboarding_state() says where the signed-in user is and
// update_onboarding() only moves forward (supabase/migrations/*_onboarding.sql).
// Design: tasks/evidence/connections/onboarding-flow.md.

export const ONBOARDING_STEPS = ["project", "profile", "connect", "chief"] as const
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number]

export const STEP_LABEL: Record<OnboardingStep, string> = {
  project: "Project",
  profile: "Company profile",
  connect: "Connect",
  chief: "Chief",
}

export type OnboardingStateName = "no_project" | "profile_pending" | "connect_pending" | "ready"

export type OnboardingState = {
  state: OnboardingStateName
  workspaceId?: string
  workspaceName?: string
  step: OnboardingStep
  role?: string
  connectSkipped: boolean
  checklistDismissed: boolean
}

export function isStep(value: unknown): value is OnboardingStep {
  return typeof value === "string" && (ONBOARDING_STEPS as readonly string[]).includes(value)
}

export const stepIndex = (step: OnboardingStep): number => ONBOARDING_STEPS.indexOf(step)

/** The onboarding_state() reply → OnboardingState; anything unexpected reads as "ready" (never lock someone out). */
export function parseOnboardingState(raw: unknown): OnboardingState {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  const names: OnboardingStateName[] = ["no_project", "profile_pending", "connect_pending", "ready"]
  const state = names.includes(r.state as OnboardingStateName) ? (r.state as OnboardingStateName) : "ready"
  const step: OnboardingStep = state === "no_project" ? "project" : isStep(r.step) ? r.step : "chief"
  return {
    state,
    step,
    ...(typeof r.workspace_id === "string" ? { workspaceId: r.workspace_id } : {}),
    ...(typeof r.workspace_name === "string" ? { workspaceName: r.workspace_name } : {}),
    ...(typeof r.role === "string" ? { role: r.role } : {}),
    connectSkipped: r.connect_skipped === true,
    checklistDismissed: r.checklist_dismissed === true,
  }
}

/** Where the app guard sends a signed-in user (`/` renders the app). */
export type GuardTarget = { kind: "app" } | { kind: "onboarding"; step: OnboardingStep }

/**
 * The app guard (app/page.tsx):
 * - no project, or the company profile not done → onboarding, always;
 * - connect / chief step left → onboarding, unless the person chose "Finish later"
 *   in this browser session (the app is not blocked, Home shows "Finish setup");
 * - set up → the app.
 */
export function guardTarget(state: OnboardingState, finishLater = false): GuardTarget {
  switch (state.state) {
    case "no_project":
      return { kind: "onboarding", step: "project" }
    case "profile_pending":
      return { kind: "onboarding", step: "profile" }
    case "connect_pending":
      return finishLater ? { kind: "app" } : { kind: "onboarding", step: state.step === "chief" ? "chief" : "connect" }
    case "ready":
      return { kind: "app" }
  }
}

/** /onboarding opened by someone who is already set up goes to the app, unless it is a new project (?new=1). */
export function onboardingRedirect(state: OnboardingState, isNewProject: boolean): "app" | null {
  return state.state === "ready" && !isNewProject ? "app" : null
}

/** The step /onboarding shows: the server's step; a later step asked for in the URL is never honoured (no skipping ahead). */
export function initialStep(state: OnboardingState, isNewProject: boolean, asked?: string | null): OnboardingStep {
  if (isNewProject || state.state === "no_project") return "project"
  const server = state.step === "project" ? "profile" : state.step
  if (isStep(asked) && asked !== "project" && stepIndex(asked) <= stepIndex(server)) return asked
  return server
}

// --- step 1: the project form ----------------------------------------------------------

export const GOALS = [
  { id: "launch", label: "Launch something new" },
  { id: "sell", label: "Sell more" },
  { id: "audience", label: "Grow an audience" },
  { id: "leads", label: "Get leads" },
] as const
export type Goal = (typeof GOALS)[number]["id"]

export const CHANNELS = [
  { id: "facebook", label: "Facebook" },
  { id: "linkedin", label: "LinkedIn" },
  { id: "instagram", label: "Instagram" },
  { id: "x", label: "X" },
  // No publishing API yet: the crew writes scripts, captions and images as a share kit and the owner posts them.
  { id: "youtube", label: "YouTube Shorts" },
  { id: "tiktok", label: "TikTok" },
  { id: "email", label: "Email list" },
] as const
export type Channel = (typeof CHANNELS)[number]["id"]

export const MAX_LINKS = 5

/**
 * Brand styles a brand new project can start from (owner 10 Dec: "nothing yet?
 * show me styles to pick"). `brief` is what Ollie's brand.create reads.
 */
export const BRAND_STYLES = [
  { id: "editorial", name: "Expert & editorial", line: "Authoritative, headline-led, explains what matters.", sample: "3 things that moved the world this week.", colours: ["#0B0B0B", "#B91C1C", "#F5F5F0"], brief: "Expert and editorial: authoritative news/analysis voice, strong headlines, facts first, clear takeaways, no hype." },
  { id: "bold", name: "Bold & energetic", line: "High contrast, short punchy lines, big energy.", sample: "Stop scrolling. This changes everything today.", colours: ["#E8412C", "#111111", "#FFD23F"], brief: "Bold and energetic: high-contrast visuals, short punchy lines, confident calls to action." },
  { id: "trusted", name: "Calm & trustworthy", line: "Measured, clear, evidence first.", sample: "Here's what we know, and what it means for you.", colours: ["#1E3A5F", "#4A90A4", "#F4F1EA"], brief: "Calm and trustworthy: measured tone, plain explanations, sources and evidence, reassuring colours." },
  { id: "friendly", name: "Friendly & playful", line: "Warm, casual, a little humour.", sample: "Coffee in hand? Let's talk about it 👋", colours: ["#FF8A5B", "#FFD166", "#2EC4B6"], brief: "Friendly and playful: warm casual voice, light humour, a few emoji, bright cheerful colours." },
  { id: "young", name: "Young & trendy", line: "Fast, trend-aware, speaks Gen Z.", sample: "POV: you finally get the news in 30 seconds.", colours: ["#7C3AED", "#F472B6", "#22D3EE"], brief: "Young and trendy: fast short-form, trend and meme aware, Gen Z language, vivid gradients." },
  { id: "minimal", name: "Minimal & modern", line: "Clean, lots of space, plain words.", sample: "Less noise. More signal.", colours: ["#111827", "#6B7280", "#FFFFFF"], brief: "Minimal and modern: clean layouts, lots of white space, plain few words, monochrome with one accent." },
  { id: "premium", name: "Premium & elegant", line: "Refined, few words, quietly confident.", sample: "Crafted slowly. Made to last.", colours: ["#1A1A1A", "#C9A96E", "#F7F3EE"], brief: "Premium and elegant: refined, few words, quietly confident, dark neutrals with gold." },
  { id: "community", name: "Warm & community", line: "Personal stories, local, close to people.", sample: "Every story here starts with someone like you.", colours: ["#8B5E34", "#E9C46A", "#2A9D8F"], brief: "Warm and community-led: personal storytelling, close to the audience, earthy friendly colours." },
] as const
export type BrandStyleId = (typeof BRAND_STYLES)[number]["id"]
export const MAX_STYLES = 2

export type ProjectForm = {
  name: string
  website: string
  /** "No website?": links and notes instead. */
  useNotes: boolean
  references: string
  brandText: string
  description: string
  goal: Goal
  channels: Channel[]
  hasDriveDocs: boolean
  /** Brand new, nothing yet: pick styles instead of giving a website. */
  fromScratch: boolean
  styles: BrandStyleId[]
}

export const EMPTY_FORM: ProjectForm = {
  name: "",
  website: "",
  useNotes: false,
  references: "",
  brandText: "",
  description: "",
  goal: "sell",
  channels: [],
  hasDriveDocs: false,
  fromScratch: false,
  styles: [],
}

/** Links typed one per line or separated by spaces/commas → clean http(s) URLs (same rule as projects.ts). */
export function parseLinkList(text: string): string[] {
  return [...new Set(text.split(/[\s,]+/).map((s) => s.trim()).filter((s) => /^https?:\/\/\S+\.\S+/.test(s)))]
}

export type FormErrors = Partial<Record<"name" | "website" | "description" | "sources", string>>

export function validateProjectForm(form: ProjectForm): FormErrors {
  const errors: FormErrors = {}
  const website = form.website.trim()
  const links = parseLinkList(form.references)
  if (!form.name.trim()) errors.name = "Give the project a name."
  if (website && !/^https?:\/\/\S+\.\S+/.test(website)) errors.website = "Start the website with http:// or https://"
  // Nothing yet is fine (owner 10 Dec): a brand new project gets its kit built from zero.
  if (links.length > MAX_LINKS) errors.sources = `Up to ${MAX_LINKS} links: keep the ones that matter most.`
  return errors
}

/** The meta create_project stores: what the crew reads first. The server adds the onboarding progress. */
export function formMeta(form: ProjectForm): Record<string, unknown> {
  const s = (v: string) => v.trim()
  // The 90-day goal is no longer asked (owner 10 Dec); the Chief asks it in chat.
  const styles = BRAND_STYLES.filter((st) => form.styles.includes(st.id)).map(({ id, name, brief }) => ({ id, name, brief }))
  return {
    ...(s(form.website) && !form.fromScratch ? { website: s(form.website) } : {}),
    description: s(form.description),
    channels_used: form.channels,
    has_drive_docs: form.hasDriveDocs,
    references: form.fromScratch ? [] : parseLinkList(form.references).slice(0, MAX_LINKS),
    ...(form.fromScratch ? { from_scratch: true, brand_styles: styles } : {}),
    ...(s(form.brandText) ? { brand_text: s(form.brandText).slice(0, 8000) } : {}),
    language: "en",
    created_from: "onboarding",
  }
}

// --- step 2: waiting for Ollie -----------------------------------------------------------

export type BrandKitStatus = "queued" | "running" | "ready" | "failed" | "skipped"

export type BrandKitProgress = {
  status: BrandKitStatus
  /** Last update by the worker (ISO). */
  at?: string
  stage?: "reading" | "socials" | "writing" | "logos"
  detail?: string
  done?: number
  total?: number
  error?: string
  unreadable?: string[]
  /** No website or links: Ollie builds the brand from zero (brand.create). */
  from_zero?: boolean
}

/** A new brand with nothing to read: the kit is built from zero. */
export function isNewBrand(form: Pick<ProjectForm, "website" | "references">): boolean {
  return form.website.trim() === "" && parseLinkList(form.references).length === 0
}

/** No word from Ollie for this long: the draft has stalled (worker down, model slow). The server allows "Continue anyway" after 3.5 minutes. */
export const BRAND_KIT_STALL_MS = 4 * 60_000
/** Queued this long and Ollie has not picked it up: the worker is probably down, offer Retry (owner 10 Dec). */
export const BRAND_KIT_START_MS = 60_000

export type ProfileGate =
  | { kind: "waiting"; label: string; detail?: string; percent: number }
  | { kind: "ready" }
  | { kind: "failed"; reason: string }
  | { kind: "stalled"; reason: string }
  | { kind: "nothing" }

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "")
  } catch {
    return url
  }
}

/**
 * Whether the person may leave the company-profile step, and what Ollie is
 * doing meanwhile. Owner rule: wait for the draft; Retry / Continue anyway
 * only after it failed or stalled.
 */
export function profileGate(kit: BrandKitProgress | undefined, now: number): ProfileGate {
  if (!kit) return { kind: "nothing" }
  if (kit.status === "ready" || kit.status === "skipped") return { kind: "ready" }
  if (kit.status === "failed") return { kind: "failed", reason: kit.error ? `The draft failed: ${kit.error}` : "The draft failed." }
  const at = kit.at ? Date.parse(kit.at) : NaN
  if (kit.status === "queued" && Number.isFinite(at) && now - at > BRAND_KIT_START_MS)
    return { kind: "stalled", reason: "Ollie hasn't started. The crew's worker may be offline: retry, or continue and finish the kit later in Brand kit." }
  if (Number.isFinite(at) && now - at > BRAND_KIT_STALL_MS)
    return {
      kind: "stalled",
      reason: kit.status === "queued" ? "Ollie has not started the draft yet. The crew's worker may be offline." : "Ollie has not made progress for a few minutes.",
    }
  if (kit.status === "queued") return { kind: "waiting", label: "Waiting for Ollie to start…", percent: 5 }
  switch (kit.stage) {
    case "reading": {
      const total = Math.max(1, kit.total ?? 1)
      const done = Math.min(total, kit.done ?? 0)
      return { kind: "waiting", label: `Reading ${kit.detail ? host(kit.detail) : "your links"} (${done + 1} of ${total})`, detail: kit.detail, percent: 10 + Math.round((done / total) * 30) }
    }
    case "socials":
      return { kind: "waiting", label: "Looking for your social accounts…", percent: 45 }
    case "writing":
      return kit.from_zero
        ? { kind: "waiting", label: "Building your brand from zero: positioning, voice, colours, logo…", percent: 50 }
        : { kind: "waiting", label: "Writing your company profile: audience, offer, voice…", percent: 60 }
    case "logos":
      return { kind: "waiting", label: "Saving logos from your site…", percent: 90 }
    default:
      return { kind: "waiting", label: "Ollie is starting…", percent: 8 }
  }
}

// --- step 4: the first prompt ------------------------------------------------------------

/** Prompt ideas for the Chief from the goal and what the project sells (a template, no AI call). */
export function suggestPrompts(goal: string | undefined, description: string | undefined, website?: string): string[] {
  const what = (description ?? "").trim().replace(/[.\s]+$/, "")
  const short = what.length > 60 ? `${what.slice(0, 57).trimEnd()}…` : what
  const it = short ? short.charAt(0).toLowerCase() + short.slice(1) : "my offer"
  const first =
    goal === "launch"
      ? `Plan a 30-day launch for ${it}`
      : goal === "audience"
        ? `Grow an audience for ${it} with a month of posts`
        : goal === "leads"
          ? `Get 50 leads for ${it}`
          : `Plan a month of posts that sell ${it}`
  return [first, goal === "leads" ? "Write a lead magnet and the posts that promote it" : "Get 50 leads this month", ...(website ? ["Audit my website and fix what loses sign-ups"] : [])]
}

/** sessionStorage keys (only text the person typed or a hash: no secrets). */
export const AFTER_ONBOARDING_KEY = "rr_after_onboarding"
export const FINISH_LATER_KEY = "rr_onboarding_later"
export const DRAFT_KEY = "rr_onboarding_draft"
export const PROMPT_KEY = "rr_onboarding_prompt"

/** Only app hashes are kept as the deep link to open after onboarding. */
export function safeAfterHash(hash: string): string | null {
  return /^#[a-z-]+(:[a-z0-9_-]+)?$/i.test(hash) && hash !== "#home" ? hash : null
}

/** Sign-in ?next=: only a same-site path (no protocol, no "//host", no backslash) is followed. */
export function safeNext(next: string | null | undefined): string {
  return next && /^\/(?!\/)[a-zA-Z0-9/_?=&#.-]*$/.test(next) && !next.includes("\\") ? next : "/"
}
