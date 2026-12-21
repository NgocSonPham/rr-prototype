import { describe, expect, it } from "vitest"
import { normalizeAllowedDomain, validateAllowedDomain } from "./domains"

describe("allowed domains (#193)", () => {
  it("accepts the website's exact domains", () => {
    expect(validateAllowedDomain("landing.workoptional.ai")).toEqual({ ok: true, domain: "landing.workoptional.ai" })
    expect(validateAllowedDomain("  WWW.Landing.WorkOptional.ai.  ")).toEqual({ ok: true, domain: "www.landing.workoptional.ai" })
  })

  it("accepts a narrow wildcard inside a label", () => {
    expect(validateAllowedDomain("workoptional-*-team.vercel.app")).toEqual({
      ok: true,
      domain: "workoptional-*-team.vercel.app",
    })
  })

  it("rejects a bare wildcard over a shared host with a clear message", () => {
    const result = validateAllowedDomain("*.vercel.app")
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.message).toContain("*.vercel.app")
      expect(result.message).toContain("every vercel.app site")
    }
  })

  it("rejects empty, scheme+path and malformed entries", () => {
    expect(validateAllowedDomain("").ok).toBe(false)
    expect(validateAllowedDomain("https://landing.workoptional.ai").ok).toBe(false)
    expect(validateAllowedDomain("landing.workoptional.ai/bang-gia").ok).toBe(false)
    expect(validateAllowedDomain("localhost").ok).toBe(false)
    expect(validateAllowedDomain("a.*.b.*.c").ok).toBe(false)
    expect(validateAllowedDomain("landing..workoptional.ai").ok).toBe(false)
    expect(validateAllowedDomain("landing_.workoptional.ai").ok).toBe(false)
  })

  it("normalizes case and a trailing dot", () => {
    expect(normalizeAllowedDomain("  Landing.WorkOptional.ai. ")).toBe("landing.workoptional.ai")
  })
})