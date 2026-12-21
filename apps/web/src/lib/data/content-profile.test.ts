import { describe, expect, it } from "vitest"
import { contentPlatform as platformOf, parseProfile, PROFILE_LIMITS, profileFields } from "./content-items"
import { profileOf } from "./mappers"

describe("profile kits", () => {
  it("reads meta.profile and tolerates missing fields", () => {
    expect(parseProfile(null)).toBeUndefined()
    expect(parseProfile({}, "linkedin")).toEqual({ platform: "linkedin" })
    const kit = parseProfile({ platform: "facebook", name: "Work Optional", bio: "Invest calmly.", cta: { label: "Get the book", url: "https://a.co" }, featured: [{ title: "" }, { title: "Book" }], checklist: ["Upload the cover", 3] })
    expect(kit).toMatchObject({ platform: "facebook", name: "Work Optional", bio: "Invest calmly.", cta: { label: "Get the book", url: "https://a.co" }, featured: [{ title: "Book" }], checklist: ["Upload the cover"] })
  })

  it("lists the fields to copy with the platform limits", () => {
    const fb = profileFields({ platform: "facebook", bio: "x".repeat(120), about: "About us" })
    expect(fb.find((f) => f.key === "bio")?.limit).toBe(PROFILE_LIMITS.facebookIntro)
    expect(fb.find((f) => f.key === "about")?.limit).toBe(PROFILE_LIMITS.facebookAbout)
    const li = profileFields({ platform: "linkedin", headline: "Author", about: "Long" })
    expect(li.find((f) => f.key === "headline")?.limit).toBe(PROFILE_LIMITS.linkedinHeadline)
    expect(li.find((f) => f.key === "about")?.limit).toBe(PROFILE_LIMITS.linkedinAbout)
  })

  it("routes items to the platform chips", () => {
    expect(platformOf({ kind: "profile", channel: "facebook" })).toBe("profile")
    expect(platformOf({ kind: "post", channel: "facebook" })).toBe("facebook")
    expect(platformOf({ kind: "post", channel: "linkedin" })).toBe("linkedin")
    expect(platformOf({ kind: "email", channel: "email" })).toBe("other")
  })

  it("recognises a profile kit's Inbox card", () => {
    expect(profileOf({ profile: true, content_item_id: "c1", platform: "linkedin" })).toEqual({ contentItemId: "c1", platform: "linkedin" })
    expect(profileOf({ type: "post", content_item_id: "c1" })).toBeUndefined()
  })
})

describe("campaign file urls", () => {
  it("finds the object behind a signed or public storage url", async () => {
    const { campaignFileOf } = await import("./content-items")
    expect(campaignFileOf("http://x/storage/v1/object/sign/campaign-files/ws/c/post.png?token=abc")).toBe("ws/c/post.png")
    expect(campaignFileOf("https://x/storage/v1/object/public/campaign-files/a%20b.png")).toBe("a b.png")
    expect(campaignFileOf("https://example.com/a.png")).toBeNull()
  })
})

describe("channel display name", () => {
  it("shows who a channel speaks as before the account name", async () => {
    const { channelDisplayName } = await import("./content-items")
    expect(channelDisplayName({ name: "LinkedIn profile", handle: null, speaks_as: "San Eng, co-author of Work Optional" })).toBe("San Eng")
    expect(channelDisplayName({ name: "LinkedIn profile", handle: "sonny" })).toBe("sonny")
  })
})

describe("accounts by provider", () => {
  it("prefers the primary Facebook Page and the latest other connection", async () => {
    const { accountsByProvider } = await import("./content-items")
    const m = accountsByProvider([
      { provider: "facebook", display_name: "Shop", external_account_id: "1", status: "connected", meta: { primary: false }, updated_at: "2026-12-10" },
      { provider: "facebook", display_name: "Work Optional Lab", external_account_id: "2", status: "connected", meta: { primary: true }, updated_at: "2026-12-01" },
      { provider: "linkedin", display_name: "Ngọc Sơn Phạm", external_account_id: "x", status: "connected", meta: {}, updated_at: "2026-12-01" },
      { provider: "linkedin", display_name: "Old", external_account_id: "y", status: "revoked", meta: {}, updated_at: "2026-12-09" },
    ])
    expect(m.get("facebook")).toBe("Work Optional Lab")
    expect(m.get("linkedin")).toBe("Ngọc Sơn Phạm")
  })
})
