// Release onboarding (website assistants only): the steps and where a person
// resumes. Pure, so it is tested on its own.
//
//   1 Project   name the project (business name) → create_project
//   2 Website   the website address (skippable)  → meta.website
//   3 Assistant the first website assistant     → the existing create API
//   4 Done      → the assistant's Website tab (install instructions)
//
// The release leaves out step 2 (releaseSteps): creating an assistant already
// asks for its site. NEXT_PUBLIC_RELEASE_SCOPE=all shows it again.
//
// Progress is derived from the data, so a refresh or another device resumes
// at the right step: a website (or "skip") ends step 2, an assistant (or
// "skip") ends step 3. finish_release_onboarding() marks the project set up.

import { RELEASE_SCOPE, type ReleaseScope } from "../release"
import type { OnboardingState } from "./state"

export const RELEASE_STEPS = ["project", "website", "assistant", "done"] as const
export type ReleaseStep = (typeof RELEASE_STEPS)[number]

export const RELEASE_STEP_LABEL: Record<ReleaseStep, string> = {
  project: "Your business",
  website: "Your website",
  assistant: "First assistant",
  done: "Done",
}

/** The steps shown: the release has no website step. */
export function releaseSteps(scope: ReleaseScope = RELEASE_SCOPE): readonly ReleaseStep[] {
  return scope === "all" ? RELEASE_STEPS : RELEASE_STEPS.filter((step) => step !== "website")
}

export const releaseStepIndex = (step: ReleaseStep, steps: readonly ReleaseStep[] = releaseSteps()): number => steps.indexOf(step)

/** What the active project already has (from list_projects and website_agents). */
export type ReleaseProgress = {
  website?: string
  websiteSkipped: boolean
  assistants: number
  assistantSkipped: boolean
}

/** meta.release_setup on the workspace: the skips (written with update_project_meta). */
export function readReleaseSetup(meta: unknown): { websiteSkipped: boolean; assistantSkipped: boolean } {
  const m = (meta && typeof meta === "object" ? meta : {}) as Record<string, unknown>
  const s = (m.release_setup && typeof m.release_setup === "object" ? m.release_setup : {}) as Record<string, unknown>
  return { websiteSkipped: s.website_skipped === true, assistantSkipped: s.assistant_skipped === true }
}

/** The step to resume at, for a person who has to finish setting up the active project. */
export function resumeStep(state: OnboardingState, progress: ReleaseProgress | null, isNewProject = false, steps: readonly ReleaseStep[] = releaseSteps()): ReleaseStep {
  if (isNewProject || state.state === "no_project" || !progress) return "project"
  if (steps.includes("website") && !progress.website && !progress.websiteSkipped) return "website"
  if (progress.assistants === 0 && !progress.assistantSkipped) return "assistant"
  return "done"
}

/**
 * The app guard in release mode: no project, or a project that its owner has
 * not finished setting up → onboarding; otherwise the app. Members who are not
 * owners or admins are never sent to set up (the server reports them "ready").
 */
export function releaseGuard(state: OnboardingState): "app" | "onboarding" {
  return state.state === "ready" ? "app" : "onboarding"
}

/** A typed website → a clean https URL, or an error sentence. Empty is not an address. */
export function normalizeWebsite(input: string): { url: string } | { error: string } {
  let text = input.trim()
  if (!text) return { error: "Enter your website address, or skip this step." }
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = `https://${text}`
  let url: URL
  try {
    url = new URL(text)
  } catch {
    return { error: "That doesn't look like a website address. Try something like yourbusiness.com" }
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return { error: "Use a web address that starts with http:// or https://" }
  if (url.username || url.password) return { error: "Leave out any user name or password." }
  const host = url.hostname
  if (!host.includes(".") || host.startsWith(".") || host.endsWith(".") || /\s/.test(host)) {
    return { error: "That doesn't look like a website address. Try something like yourbusiness.com" }
  }
  const path = url.pathname === "/" ? "" : url.pathname.replace(/\/+$/, "")
  return { url: `${url.protocol}//${host}${url.port ? `:${url.port}` : ""}${path}` }
}

export function validateProjectName(name: string): string | null {
  const clean = name.trim()
  if (!clean) return "Enter your business or project name."
  if (clean.length > 80) return "Keep the name under 80 characters."
  return null
}

/** A name for the first assistant from the business name ("Acme" → "Acme assistant"). */
export function suggestAssistantName(projectName: string | undefined): string {
  const clean = (projectName ?? "").trim()
  if (!clean) return "Website assistant"
  // Assistant names are at most 40 characters (agent-name.ts): " assistant" takes 10.
  const short = clean.length > 30 ? clean.slice(0, 30).trimEnd() : clean
  return `${short} assistant`
}

/** Where "Done" lands: the new assistant's install instructions, or the assistant list. */
export function doneTarget(progress: Pick<ReleaseProgress, "assistants">): string {
  return progress.assistants > 0 ? "/#website-agents:website" : "/#website-agents"
}
