import { describe, expect, it } from "vitest"
import { activeAgentTab, AGENT_TABS, canonicalRoute, hashSection, isAgentRoute, parseWebsiteRoute, redirectWebsiteHash, websiteHash } from "./routes"

describe("Website agents routes (redesign shell)", () => {
  it("uses the released assistant tabs in both shells", () => {
    expect(AGENT_TABS.map((tab) => tab.label)).toEqual(["Home", "Knowledge", "Test", "Settings"])
    expect(AGENT_TABS.map((tab) => websiteHash(tab.route))).toEqual([
      "#website-agents:home", "#website-agents:knowledge",
      "#website-agents:test", "#website-agents:website",
    ])
  })

  it("shows Rules and Handing off under Knowledge, and reads the section from the hash", () => {
    expect(activeAgentTab("behaviour")).toBe("knowledge")
    expect(activeAgentTab("website")).toBe("website")
    expect(activeAgentTab("versions")).toBeNull()
    expect(isAgentRoute("behaviour")).toBe(true)
    expect(hashSection("#website-agents:behaviour:handoff")).toBe("handoff")
    expect(hashSection("#website-agents:website:personality")).toBe("personality")
    expect(hashSection("#website-agents:behaviour")).toBe("")
  })

  it("keeps legacy Inbox links scoped to an agent", () => {
    expect(isAgentRoute("inbox")).toBe(true)
  })

  it.each([
    ["#website-agents:overview", "home"],
    ["#website-agents:conversations", "inbox"],
    ["#website-agents:brain", "knowledge"],
    ["#website-agents:skills", "behaviour"],
    ["#website-agents:tests", "test"],
    ["#website-agents:sites", "website"],
  ] as const)("opens %s on the %s tab", (hash, screen) => {
    expect(parseWebsiteRoute(hash)).toBe(screen)
    expect(redirectWebsiteHash(hash)).toBe(`#website-agents:${screen}`)
  })

  it("keeps old deep links working without rewriting their suffix", () => {
    const linked = "#website-agents:conversations:3f1e0f8a-8c55-4a43-9d4e-2a1f6a0f5f11:9d2c4b0e-8f0a-4b58-9c51-0e6c1c4a7b22"
    expect(parseWebsiteRoute(linked)).toBe("inbox")
    expect(redirectWebsiteHash(linked)).toBeNull()
    expect(parseWebsiteRoute("#website-agents:conversations:needs-person")).toBe("inbox")
    expect(parseWebsiteRoute("#website-agents:sites:look")).toBe("website")
    expect(redirectWebsiteHash("#website-agents:sites:look")).toBeNull()
  })

  it("sends the unreleased Settings tab to Home", () => {
    expect(parseWebsiteRoute("#website-agents:settings")).toBe("home")
    expect(redirectWebsiteHash("#website-agents:settings")).toBe("#website-agents:home")
    expect(websiteHash("settings")).toBe("#website-agents:home")
  })

  it("leaves new names, flows and other sections alone", () => {
    for (const hash of ["#website-agents:home", "#website-agents:versions", "#website-agents:lessons", "#website-agents", "#inbox", ""]) {
      expect(redirectWebsiteHash(hash)).toBeNull()
    }
    expect(parseWebsiteRoute("#website-agents:create")).toBe("create")
    expect(parseWebsiteRoute("#website-agents:nope")).toBe("agents")
    expect(parseWebsiteRoute("#inbox")).toBe("agents")
  })

  it("builds hashes from either name", () => {
    expect(websiteHash("brain")).toBe("#website-agents:knowledge")
    expect(websiteHash("agents")).toBe("#website-agents")
    expect(canonicalRoute("tests")).toBe("test")
  })

  it("draws the shell for tabs and the version flow, not for directory or create", () => {
    expect(isAgentRoute("inbox")).toBe(true)
    expect(isAgentRoute("conversations")).toBe(true)
    expect(isAgentRoute("website")).toBe(true)
    expect(isAgentRoute("versions")).toBe(true)
    expect(isAgentRoute("agents")).toBe(false)
    expect(isAgentRoute("create")).toBe(false)
  })
})
