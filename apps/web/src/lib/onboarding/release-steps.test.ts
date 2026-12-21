import { describe, expect, it } from "vitest"
import { doneTarget, normalizeWebsite, readReleaseSetup, releaseGuard, releaseStepIndex, releaseSteps, resumeStep, suggestAssistantName, validateProjectName, type ReleaseProgress } from "./release-steps"
import type { OnboardingState } from "./state"

const state = (s: OnboardingState["state"], role = "owner"): OnboardingState => ({ state: s, step: s === "no_project" ? "project" : "profile", role, connectSkipped: false, checklistDismissed: false })
const progress = (p: Partial<ReleaseProgress> = {}): ReleaseProgress => ({ websiteSkipped: false, assistants: 0, assistantSkipped: false, ...p })

describe("releaseGuard", () => {
  it("sends a person with no project, or a project not set up, to onboarding", () => {
    expect(releaseGuard(state("no_project"))).toBe("onboarding")
    expect(releaseGuard(state("profile_pending"))).toBe("onboarding")
    expect(releaseGuard(state("connect_pending"))).toBe("onboarding")
  })
  it("opens the app for a project that is set up", () => {
    expect(releaseGuard(state("ready"))).toBe("app")
  })
})

describe("resumeStep", () => {
  it("starts at the name when there is no project, or a new one is asked for", () => {
    expect(resumeStep(state("no_project"), null)).toBe("project")
    expect(resumeStep(state("ready"), progress({ website: "https://a.com", assistants: 2 }), true)).toBe("project")
  })
  it("with the flag off, resumes at the website until it is given or skipped", () => {
    const all = releaseSteps("all")
    expect(all).toEqual(["project", "website", "assistant", "done"])
    expect(resumeStep(state("profile_pending"), progress(), false, all)).toBe("website")
    expect(resumeStep(state("profile_pending"), progress({ websiteSkipped: true }), false, all)).toBe("assistant")
    expect(resumeStep(state("profile_pending"), progress({ website: "https://a.com" }), false, all)).toBe("assistant")
    expect(releaseStepIndex("assistant", all)).toBe(2)
  })
  it("in the release, has no website step and goes from the name to the assistant", () => {
    const release = releaseSteps("website-agents")
    expect(release).toEqual(["project", "assistant", "done"])
    expect(resumeStep(state("profile_pending"), progress(), false, release)).toBe("assistant")
    expect(releaseStepIndex("assistant", release)).toBe(1)
  })
  it("resumes at the assistant until one exists or it is skipped", () => {
    expect(resumeStep(state("profile_pending"), progress({ website: "https://a.com", assistants: 1 }))).toBe("done")
    expect(resumeStep(state("profile_pending"), progress({ website: "https://a.com", assistantSkipped: true }))).toBe("done")
  })
  it("never resumes before a step that is done (an assistant made elsewhere counts)", () => {
    expect(resumeStep(state("connect_pending"), progress({ websiteSkipped: true, assistants: 3 }))).toBe("done")
  })
})

describe("readReleaseSetup", () => {
  it("reads the skips from meta.release_setup and ignores anything else", () => {
    expect(readReleaseSetup({ release_setup: { website_skipped: true, assistant_skipped: false } })).toEqual({ websiteSkipped: true, assistantSkipped: false })
    expect(readReleaseSetup({ release_setup: { website_skipped: "yes" } })).toEqual({ websiteSkipped: false, assistantSkipped: false })
    expect(readReleaseSetup(null)).toEqual({ websiteSkipped: false, assistantSkipped: false })
    expect(readReleaseSetup({ release_setup: [] })).toEqual({ websiteSkipped: false, assistantSkipped: false })
  })
})

describe("normalizeWebsite", () => {
  it("adds https and trims slashes", () => {
    expect(normalizeWebsite("sunrise-bakery.com")).toEqual({ url: "https://sunrise-bakery.com" })
    expect(normalizeWebsite("  https://www.example.com/  ")).toEqual({ url: "https://www.example.com" })
    expect(normalizeWebsite("http://shop.example.vn/vi/")).toEqual({ url: "http://shop.example.vn/vi" })
    expect(normalizeWebsite("example.com:8080/a")).toEqual({ url: "https://example.com:8080/a" })
  })
  it("refuses what is not a web address", () => {
    expect(normalizeWebsite("")).toHaveProperty("error")
    expect(normalizeWebsite("bakery")).toHaveProperty("error")
    expect(normalizeWebsite("ftp://example.com")).toHaveProperty("error")
    expect(normalizeWebsite("javascript://alert(1)")).toHaveProperty("error")
    expect(normalizeWebsite("https://user:pw@example.com")).toHaveProperty("error")
    expect(normalizeWebsite("not a site.com")).toHaveProperty("error")
  })
})

describe("names and targets", () => {
  it("validates the project name", () => {
    expect(validateProjectName("  ")).toMatch(/Enter/)
    expect(validateProjectName("x".repeat(81))).toMatch(/80/)
    expect(validateProjectName("Sunrise Bakery")).toBeNull()
  })
  it("suggests an assistant name from the business", () => {
    expect(suggestAssistantName("Sunrise Bakery")).toBe("Sunrise Bakery assistant")
    expect(suggestAssistantName(undefined)).toBe("Website assistant")
    expect(suggestAssistantName("x".repeat(100)).length).toBeLessThanOrEqual(40)
  })
  it("lands on the install tab when an assistant exists", () => {
    expect(doneTarget({ assistants: 1 })).toBe("/#website-agents:website")
    expect(doneTarget({ assistants: 0 })).toBe("/#website-agents")
  })
})
