import { describe, expect, it } from "vitest"
import { normalizeOrigin, originPatterns, readOriginList } from "./origins"

describe("normalizeOrigin", () => {
  it("keeps an exact https origin and reads a bare domain as https", () => {
    expect(normalizeOrigin("https://workoptional.ai")).toBe("https://workoptional.ai")
    expect(normalizeOrigin("workoptional.ai")).toBe("https://workoptional.ai")
    expect(normalizeOrigin("  WWW.WorkOptional.ai.  ")).toBe("https://www.workoptional.ai")
  })

  it("refuses wildcards, paths, credentials and ports", () => {
    expect(normalizeOrigin("https://*.workoptional.ai")).toBeNull()
    expect(normalizeOrigin("https://workoptional.ai/book")).toBeNull()
    expect(normalizeOrigin("https://user:pass@workoptional.ai")).toBeNull()
    expect(normalizeOrigin("https://workoptional.ai:8443")).toBeNull()
  })

  it("only allows plain http for local development", () => {
    expect(normalizeOrigin("http://localhost")).toBe("http://localhost")
    expect(normalizeOrigin("http://workoptional.ai")).toBeNull()
  })

  it("refuses a non-http scheme and a single-label domain written bare", () => {
    expect(normalizeOrigin("ftp://workoptional.ai")).toBeNull()
    expect(normalizeOrigin("localhost")).toBeNull()
  })
})

describe("readOriginList", () => {
  it("keeps the order and drops duplicates", () => {
    expect(readOriginList(["https://b.example", "a.example", "https://b.example"])).toEqual({
      origins: ["https://b.example", "https://a.example"],
    })
  })

  it("marks an empty list, a non-string entry and too many entries invalid", () => {
    expect(readOriginList([])).toEqual({ invalid: true })
    expect(readOriginList(["ok.example", 42])).toEqual({ invalid: true })
    const many = Array.from({ length: 11 }, (_, index) => `site${index}.example`)
    expect(readOriginList(many)).toEqual({ invalid: true })
  })
})

describe("originPatterns", () => {
  it("returns the unique hostnames in order", () => {
    expect(originPatterns(["https://workoptional.ai", "https://www.workoptional.ai", "https://workoptional.ai/"]))
      .toEqual(["workoptional.ai", "www.workoptional.ai"])
  })
})