import { describe, expect, it } from "vitest"
import {
  HIDDEN_VIEWS,
  isViewVisible,
  landingView,
  parseSettingsTab,
  readReleaseScope,
  redirectHiddenHash,
  releaseView,
  settingsHash,
  settingsTabs,
  showsCrewTools,
  showsProjectWebsite,
} from "./release"

const VIEWS = ["home", "workspace", "chats", "campaigns", "campaign", "inbox", "leads", "conversations", "agents", "workflows", "connections", "brand", "knowledge", "widget", "browser", "website-agents", "project-settings"]

describe("readReleaseScope", () => {
  it("is the release unless explicitly turned off", () => {
    expect(readReleaseScope(undefined)).toBe("website-agents")
    expect(readReleaseScope("")).toBe("website-agents")
    expect(readReleaseScope("website-agents")).toBe("website-agents")
    expect(readReleaseScope("something-else")).toBe("website-agents")
    for (const off of ["all", "ALL", " off ", "0", "false", "full"]) expect(readReleaseScope(off)).toBe("all")
  })
})

describe("release views", () => {
  it("shows only website assistants, conversations, leads and project settings in the release", () => {
    const visible = VIEWS.filter((v) => isViewVisible(v as never, "website-agents"))
    expect(visible).toEqual(["leads", "conversations", "website-agents", "project-settings"])
  })

  it("keeps a view added later (e.g. account) visible", () => {
    expect(isViewVisible("account" as never, "website-agents")).toBe(true)
  })

  it("hides every crew, campaign and setup view", () => {
    for (const v of ["home", "inbox", "campaigns", "campaign", "chats", "workspace", "agents", "workflows", "widget", "knowledge", "brand", "connections", "browser"]) {
      expect(HIDDEN_VIEWS).toContain(v)
      expect(releaseView(v as never, "website-agents")).toBe("website-agents")
    }
  })

  it("shows everything with scope all and lands on New chat there", () => {
    expect(VIEWS.every((v) => isViewVisible(v as never, "all"))).toBe(true)
    expect(releaseView("inbox", "all")).toBe("inbox")
    expect(landingView("all")).toBe("home")
    expect(landingView("website-agents")).toBe("website-agents")
  })

  it("hides the crew tool rail only in the release", () => {
    expect(showsCrewTools("website-agents")).toBe(false)
    expect(showsCrewTools("all")).toBe(true)
  })
})

describe("redirectHiddenHash", () => {
  it("sends links to hidden views to Website assistants", () => {
    expect(redirectHiddenHash("#inbox", VIEWS, "website-agents")).toBe("#website-agents")
    expect(redirectHiddenHash("#campaign:plan", VIEWS, "website-agents")).toBe("#website-agents")
    expect(redirectHiddenHash("#home", VIEWS, "website-agents")).toBe("#website-agents")
    expect(redirectHiddenHash("#connections:apps", VIEWS, "website-agents")).toBe("#website-agents")
  })

  it("leaves released, unknown and empty hashes alone", () => {
    expect(redirectHiddenHash("#website-agents:knowledge", VIEWS, "website-agents")).toBeNull()
    expect(redirectHiddenHash("#project-settings:members", VIEWS, "website-agents")).toBeNull()
    expect(redirectHiddenHash("#account", VIEWS, "website-agents")).toBeNull()
    expect(redirectHiddenHash("#conversations:agent:a1", VIEWS, "website-agents")).toBeNull()
    expect(redirectHiddenHash("#leads", VIEWS, "website-agents")).toBeNull()
    expect(redirectHiddenHash("", VIEWS, "website-agents")).toBeNull()
    expect(redirectHiddenHash("#", VIEWS, "website-agents")).toBeNull()
  })

  it("never redirects with scope all", () => {
    expect(redirectHiddenHash("#inbox", VIEWS, "all")).toBeNull()
  })
})

describe("project settings tabs", () => {
  it("reads the tab from the hash, General by default", () => {
    expect(parseSettingsTab("#project-settings", "all")).toBe("general")
    expect(parseSettingsTab("#project-settings:members", "all")).toBe("members")
    expect(parseSettingsTab("#project-settings:usage", "all")).toBe("usage")
    expect(parseSettingsTab("#project-settings:danger", "all")).toBe("danger")
    expect(parseSettingsTab("#project-settings:nope", "all")).toBe("general")
    expect(parseSettingsTab("#website-agents:members", "all")).toBe("general")
  })

  it("writes the hash for a tab", () => {
    expect(settingsHash("general")).toBe("#project-settings")
    expect(settingsHash("danger")).toBe("#project-settings:danger")
    expect(parseSettingsTab(settingsHash("members"), "all")).toBe("members")
  })

  it("hides Members, Usage & limits and the project website in the release only", () => {
    expect(settingsTabs("website-agents")).toEqual(["general", "ai-tools", "danger"])
    expect(parseSettingsTab("#project-settings:members", "website-agents")).toBe("general")
    expect(parseSettingsTab("#project-settings:usage", "website-agents")).toBe("general")
    expect(parseSettingsTab("#project-settings:danger", "website-agents")).toBe("danger")
    expect(showsProjectWebsite("website-agents")).toBe(false)
    // With the flag off everything is back.
    expect(settingsTabs("all")).toEqual(["general", "members", "usage", "ai-tools", "danger"])
    expect(showsProjectWebsite("all")).toBe(true)
  })
})
