import { describe, expect, it } from "vitest"
import {
  BRAND_KIT_STALL_MS,
  EMPTY_FORM,
  formMeta,
  guardTarget,
  initialStep,
  onboardingRedirect,
  parseOnboardingState,
  profileGate,
  safeAfterHash,
  safeNext,
  suggestPrompts,
  validateProjectForm,
  isNewBrand,
  type OnboardingState,
} from "./state"

const state = (s: Partial<OnboardingState> & Pick<OnboardingState, "state">): OnboardingState => ({ step: "chief", connectSkipped: false, checklistDismissed: false, ...s })

describe("onboarding_state() reply", () => {
  it("reads every state and falls back to ready (never locks anyone out)", () => {
    expect(parseOnboardingState({ state: "no_project" })).toMatchObject({ state: "no_project", step: "project" })
    expect(parseOnboardingState({ state: "profile_pending", step: "profile", workspace_id: "w", workspace_name: "Work Optional", role: "owner" })).toMatchObject({
      state: "profile_pending",
      step: "profile",
      workspaceId: "w",
      workspaceName: "Work Optional",
    })
    expect(parseOnboardingState({ state: "connect_pending", step: "connect", connect_skipped: true })).toMatchObject({ step: "connect", connectSkipped: true })
    expect(parseOnboardingState(null).state).toBe("ready")
    expect(parseOnboardingState({ state: "weird", step: "nope" })).toMatchObject({ state: "ready", step: "chief" })
  })
})

describe("the app guard", () => {
  it("sends a user with no project to step 1", () => {
    expect(guardTarget(state({ state: "no_project", step: "project" }))).toEqual({ kind: "onboarding", step: "project" })
  })
  it("keeps the app closed while the company profile is not done, even after Finish later", () => {
    expect(guardTarget(state({ state: "profile_pending", step: "profile" }), true)).toEqual({ kind: "onboarding", step: "profile" })
  })
  it("resumes the connect or chief step, unless the person chose Finish later", () => {
    expect(guardTarget(state({ state: "connect_pending", step: "connect" }))).toEqual({ kind: "onboarding", step: "connect" })
    expect(guardTarget(state({ state: "connect_pending", step: "chief" }))).toEqual({ kind: "onboarding", step: "chief" })
    expect(guardTarget(state({ state: "connect_pending", step: "connect" }), true)).toEqual({ kind: "app" })
  })
  it("opens the app for a set-up project (and for members, who get 'ready' from the server)", () => {
    expect(guardTarget(state({ state: "ready" }))).toEqual({ kind: "app" })
  })
})

describe("/onboarding", () => {
  it("sends a set-up user to the app unless they start a new project", () => {
    expect(onboardingRedirect(state({ state: "ready" }), false)).toBe("app")
    expect(onboardingRedirect(state({ state: "ready" }), true)).toBeNull()
    expect(onboardingRedirect(state({ state: "profile_pending", step: "profile" }), false)).toBeNull()
  })
  it("opens at the server's step; the URL can go back but never skip ahead", () => {
    const s = state({ state: "connect_pending", step: "connect" })
    expect(initialStep(s, false, null)).toBe("connect")
    expect(initialStep(s, false, "profile")).toBe("profile")
    expect(initialStep(s, false, "chief")).toBe("connect")
    expect(initialStep(s, false, "project")).toBe("connect")
    expect(initialStep(s, true, null)).toBe("project")
    expect(initialStep(state({ state: "no_project", step: "project" }), false, "chief")).toBe("project")
  })
})

describe("step 1: the project form", () => {
  const valid = { ...EMPTY_FORM, name: "Work Optional", website: "https://workoptional.ai", description: "A book on financial independence" }
  it("needs a name, what you sell, and a website or notes", () => {
    expect(validateProjectForm(valid)).toEqual({})
    expect(validateProjectForm(EMPTY_FORM)).toEqual({ name: expect.any(String) })
    // A brand new project with nothing yet is fine: Ollie builds the kit from zero.
    expect(validateProjectForm({ ...EMPTY_FORM, name: "Nhìn ra thế giới" })).toEqual({})
    expect(isNewBrand({ website: "", references: "" })).toBe(true)
    expect(isNewBrand({ website: "https://a.com", references: "" })).toBe(false)
    expect(validateProjectForm({ ...valid, website: "workoptional.ai" }).website).toBeTruthy()
    expect(validateProjectForm({ ...valid, website: "", brandText: "Bio and blurb" })).toEqual({})
    expect(validateProjectForm({ ...valid, website: "", references: "https://a.com/1 https://a.com/2 https://a.com/3 https://a.com/4 https://a.com/5 https://a.com/6" }).sources).toMatch(/Up to 5/)
  })
  it("stores what the crew reads first, never onboarding progress", () => {
    const meta = formMeta({ ...valid, channels: ["facebook"], hasDriveDocs: true })
    expect(meta).toMatchObject({ website: "https://workoptional.ai", channels_used: ["facebook"], has_drive_docs: true, language: "en" })
    expect(meta).not.toHaveProperty("goal")
    // Brand new: no website or links go out, the picked styles do (with the brief Ollie reads).
    const scratch = formMeta({ ...valid, fromScratch: true, styles: ["editorial", "young"] })
    expect(scratch).not.toHaveProperty("website")
    expect(scratch).toMatchObject({ from_scratch: true, references: [], brand_styles: [{ id: "editorial", name: "Expert & editorial" }, { id: "young", name: "Young & trendy" }] })
    expect(meta).not.toHaveProperty("onboarding")
  })
})

describe("step 2: waiting for Ollie", () => {
  const now = Date.parse("2026-12-10T10:00:00Z")
  const ago = (ms: number) => new Date(now - ms).toISOString()
  it("waits while Ollie drafts and says what Ollie is doing", () => {
    expect(profileGate({ status: "queued", at: ago(10_000) }, now)).toMatchObject({ kind: "waiting", label: expect.stringMatching(/Waiting for Ollie/) })
    expect(profileGate({ status: "running", at: ago(1000), stage: "reading", detail: "https://www.workoptional.ai/", done: 0, total: 2 }, now)).toMatchObject({
      kind: "waiting",
      label: "Reading workoptional.ai (1 of 2)",
    })
    expect(profileGate({ status: "running", at: ago(1000), stage: "writing" }, now).kind).toBe("waiting")
  })
  it("lets the person on once the draft is ready or there was nothing to draft", () => {
    expect(profileGate({ status: "ready", at: ago(1000) }, now)).toEqual({ kind: "ready" })
    expect(profileGate({ status: "skipped" }, now)).toEqual({ kind: "ready" })
    expect(profileGate(undefined, now)).toEqual({ kind: "nothing" })
  })
  it("offers Retry / Continue anyway only after a failure or a stall", () => {
    expect(profileGate({ status: "failed", error: "model timeout" }, now)).toMatchObject({ kind: "failed", reason: expect.stringMatching(/model timeout/) })
    expect(profileGate({ status: "running", stage: "writing", at: ago(BRAND_KIT_STALL_MS + 1000) }, now).kind).toBe("stalled")
    // Not picked up within a minute: Retry instead of waiting forever.
    expect(profileGate({ status: "queued", at: ago(61_000) }, now)).toMatchObject({ kind: "stalled", reason: expect.stringMatching(/hasn't started/) })
    expect(profileGate({ status: "running", stage: "writing", at: ago(61_000) }, now).kind).toBe("waiting")
    expect(profileGate({ status: "queued", at: ago(BRAND_KIT_STALL_MS + 1000) }, now)).toMatchObject({ kind: "stalled", reason: expect.stringMatching(/hasn.t started/) })
    expect(profileGate({ status: "running", stage: "writing", at: ago(BRAND_KIT_STALL_MS - 1000) }, now).kind).toBe("waiting")
  })
})

describe("step 4 and redirects", () => {
  it("suggests a first goal from the goal and what is sold", () => {
    expect(suggestPrompts("launch", "A book on reaching financial independence")[0]).toBe("Plan a 30-day launch for a book on reaching financial independence")
    expect(suggestPrompts("leads", "", "https://w.ai")).toEqual(["Get 50 leads for my offer", "Write a lead magnet and the posts that promote it", "Audit my website and fix what loses sign-ups"])
  })
  it("keeps only app hashes and same-site paths", () => {
    expect(safeAfterHash("#campaign:overview")).toBe("#campaign:overview")
    expect(safeAfterHash("#website-agents:home")).toBe("#website-agents:home")
    expect(safeAfterHash("#home")).toBeNull()
    expect(safeAfterHash("#x/../../evil")).toBeNull()
    expect(safeNext("/onboarding")).toBe("/onboarding")
    expect(safeNext("//evil.example")).toBe("/")
    expect(safeNext("https://evil.example")).toBe("/")
    expect(safeNext("/\\evil.example")).toBe("/")
    expect(safeNext(null)).toBe("/")
  })
})
