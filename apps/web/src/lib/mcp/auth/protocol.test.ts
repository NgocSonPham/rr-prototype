import { describe, expect, it } from "vitest"
import {
  callbackUrl, matchesRedirect, parameter, requestResource, validRedirect, verifierChallenge,
} from "./protocol"

describe("MCP OAuth validation", () => {
  it("applies the RFC 7636 S256 test vector", () => {
    expect(verifierChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"))
      .toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")
  })

  it("requires exact HTTPS callbacks and permits an ephemeral native loopback port", () => {
    const redirects = ["https://app.example/callback", "http://127.0.0.1:3000/callback"]
    expect(matchesRedirect("https://app.example/callback", redirects)).toBe(true)
    expect(matchesRedirect("http://127.0.0.1:49152/callback", redirects)).toBe(true)
    expect(matchesRedirect("http://127.0.0.1:49152/other", redirects)).toBe(false)
    expect(matchesRedirect("https://app.example/callback?to=other", redirects)).toBe(false)
    expect(validRedirect("https://app.example/callback#")).toBe(false)
    expect(validRedirect("https://user@app.example/callback")).toBe(false)
    expect(validRedirect("http://localhost.example/callback")).toBe(false)
  })

  it("binds requests to the MCP resource and rejects ambiguous parameters", () => {
    const origin = "https://app.example"
    expect(requestResource(new URLSearchParams({ resource: origin + "/api/mcp" }), origin))
      .toBe(origin + "/api/mcp")
    expect(() => requestResource(new URLSearchParams({ resource: origin + "/other" }), origin))
      .toThrow("The resource must be this MCP endpoint.")
    expect(() => parameter(new URLSearchParams("state=a&state=b"), "state")).toThrow("Invalid state.")
  })

  it("preserves the callback's own parameters and returns the authoritative result", () => {
    const callback = new URL(callbackUrl(
      "https://app.example/callback?integration=rr&state=stale&code=stale",
      "https://rr.example",
      "request-state",
      { error: "access_denied", error_description: "The user cancelled authorization." },
    ))
    expect(Object.fromEntries(callback.searchParams)).toEqual({
      integration: "rr",
      error: "access_denied",
      error_description: "The user cancelled authorization.",
      iss: "https://rr.example",
      state: "request-state",
    })
  })
})
