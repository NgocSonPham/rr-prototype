import { describe, expect, it } from "vitest"
import { addLogo, logoPath, logoProblem, makePrimary, MOCK_PROFILE, nextVersion, removeLogo } from "./brand-kit"
import type { BrandLogo } from "./brand-kit"

const logo = (id: string): BrandLogo => ({
  id,
  path: `brand/logos/${id}.png`,
  name: `${id}.png`,
  variant: "other",
  mimeType: "image/png",
  size: 100,
  isPrimary: false,
  uploadedAt: "2026-12-09T00:00:00Z",
})

describe("logoPath", () => {
  it("keeps logos under brand/logos with a safe name", () => {
    expect(logoPath("My Logo (dark).PNG", 42)).toBe("brand/logos/42-My-Logo-dark-.png")
    expect(logoPath("../../evil.svg", 1)).toBe("brand/logos/1-evil.svg")
  })
})

describe("logoProblem", () => {
  it("accepts images up to 5 MB only", () => {
    expect(logoProblem({ name: "a.png", type: "image/png", size: 10 })).toBeNull()
    expect(logoProblem({ name: "a.pdf", type: "application/pdf", size: 10 })).toMatch(/not a PNG/)
    expect(logoProblem({ name: "a.png", type: "image/png", size: 6 * 1024 * 1024 })).toMatch(/5 MB/)
  })
})

describe("logos on the profile", () => {
  it("makes the first logo the main one and keeps one main", () => {
    let p = addLogo(MOCK_PROFILE, logo("a"))
    p = addLogo(p, logo("b"))
    expect(p.identity.logos.map((l) => l.isPrimary)).toEqual([true, false])
    p = makePrimary(p, "b")
    expect(p.identity.logos.map((l) => l.isPrimary)).toEqual([false, true])
    p = removeLogo(p, "b")
    expect(p.identity.logos.map((l) => [l.id, l.isPrimary])).toEqual([["a", true]])
  })
})

describe("nextVersion", () => {
  it("bumps the version and marks the edit as yours", () => {
    const next = nextVersion({ ...MOCK_PROFILE, audience: "  New readers  " }, MOCK_PROFILE.version, "2026-12-09T12:00:00Z")
    expect(next.version).toBe(MOCK_PROFILE.version + 1)
    expect(next.updatedBy).toBe("you")
    expect(next.audience).toBe("New readers")
  })
})
