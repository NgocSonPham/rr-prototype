import { describe, expect, it } from "vitest"
import { GENERIC_REASON, recommendConnections } from "./recommend"

describe("recommendConnections", () => {
  it("suggests all three with a general line when nothing is known", () => {
    const r = recommendConnections({})
    expect(r.generic).toBe(true)
    expect(r.recommended.map((x) => x.provider)).toEqual(["facebook", "linkedin", "google"])
    expect(r.recommended.every((x) => x.reasons.includes(GENERIC_REASON))).toBe(true)
    expect(r.other).toEqual([])
  })

  it("recommends what Ollie found on the website, with the reason", () => {
    const r = recommendConnections({
      detectedSocials: [
        { provider: "facebook", url: "https://www.facebook.com/workoptional" },
        { provider: "linkedin", url: "https://www.linkedin.com/company/workoptional/" },
      ],
    })
    expect(r.generic).toBe(false)
    expect(r.recommended).toEqual([
      { provider: "facebook", reasons: ["Found facebook.com/workoptional on your site"] },
      { provider: "linkedin", reasons: ["Found linkedin.com/company/workoptional on your site"] },
    ])
    expect(r.other).toEqual(["google"])
  })

  it("uses the ticked channels, the goal, Drive docs and the links given", () => {
    const r = recommendConnections({ channels: ["facebook"], goal: "leads", hasDriveDocs: true, references: ["https://docs.google.com/document/d/1"] })
    expect(r.recommended).toEqual([
      { provider: "facebook", reasons: ["You said you use Facebook"] },
      { provider: "linkedin", reasons: ["Good for leads"] },
      { provider: "google", reasons: ["You keep brand docs in Drive", "Your links include Google Docs"] },
    ])
    expect(recommendConnections({ pageUrl: "https://facebook.com/mypage" }).recommended).toEqual([{ provider: "facebook", reasons: ["Found facebook.com/mypage on your site"] }])
  })

  it("treats 'good for leads' alone as a hint, not a signal", () => {
    const r = recommendConnections({ goal: "leads" })
    expect(r.generic).toBe(true)
    expect(r.recommended.find((x) => x.provider === "linkedin")?.reasons).toEqual(["Good for leads"])
  })

  it("lists Instagram and X as coming soon when found or ticked", () => {
    const r = recommendConnections({ detectedSocials: [{ provider: "instagram", url: "https://instagram.com/workoptional" }], channels: ["x"] })
    expect(r.comingSoon).toEqual([
      { id: "instagram", name: "Instagram", reason: "Found instagram.com/workoptional on your site" },
      { id: "x", name: "X", reason: "You said you use X" },
    ])
    // YouTube Shorts and TikTok: no publishing API, the crew hands over a share kit.
    const v = recommendConnections({ channels: ["youtube", "tiktok"] })
    expect(v.comingSoon.map((c) => [c.id, c.shareKit])).toEqual([["youtube", true], ["tiktok", true]])
    expect(v.comingSoon[0]?.reason).toMatch(/share kit; you post them/)
    // Instagram / X are not connectable: they do not count as a signal for the three providers.
    expect(r.generic).toBe(true)
  })
})
