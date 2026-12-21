import { describe, expect, it } from "vitest"
import { backToConnections, returnToOf } from "./server"

describe("returnToOf", () => {
  it("accepts only the two known pages", () => {
    expect(returnToOf("onboarding")).toBe("onboarding")
    expect(returnToOf("connections")).toBe("connections")
    expect(returnToOf(null)).toBe("connections")
    expect(returnToOf(undefined)).toBe("connections")
    expect(returnToOf("")).toBe("connections")
    expect(returnToOf(1)).toBe("connections")
  })

  it("never accepts a raw URL", () => {
    expect(returnToOf("https://evil.example/")).toBe("connections")
    expect(returnToOf("//evil.example")).toBe("connections")
    expect(returnToOf("/onboarding")).toBe("connections")
  })
})

describe("backToConnections redirect target", () => {
  const base = "https://app.test"

  it("goes to Connections by default", () => {
    const r = backToConnections(base, { connect_error: "denied", provider: "google" })
    expect(r.status).toBe(303)
    expect(r.headers.get("location")).toBe("https://app.test/?connect_error=denied&provider=google#connections")
  })

  it("goes to Connections when asked", () => {
    const r = backToConnections(base, { connected: "linkedin" }, "connections")
    expect(r.headers.get("location")).toBe("https://app.test/?connected=linkedin#connections")
  })

  it("goes back to onboarding's connect step", () => {
    const r = backToConnections(base, { connect_error: "server", provider: "facebook" }, "onboarding")
    expect(r.status).toBe(303)
    expect(r.headers.get("location")).toBe("https://app.test/onboarding?connect_error=server&provider=facebook&step=connect")
  })
})
