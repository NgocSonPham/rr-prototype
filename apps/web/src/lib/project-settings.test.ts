import { describe, expect, it } from "vitest"
import {
  ROLE_LABEL,
  canDeleteProject,
  canEditGeneral,
  canManageMembers,
  confirmMatches,
  expiresIn,
  generalDirty,
  generalErrors,
  inviteLink,
  leaveLock,
  memberLock,
  readInviteToken,
  timeZoneOptions,
  validateInviteEmail,
  type Member,
} from "./project-settings"

const m = (userId: string, role: Member["role"], isYou = false): Member => ({ userId, email: `${userId}@x.com`, role, joinedAt: "", isYou })

describe("roles", () => {
  it("labels member as Editor", () => {
    expect(ROLE_LABEL.member).toBe("Editor")
    expect(ROLE_LABEL.owner).toBe("Owner")
    expect(ROLE_LABEL.viewer).toBe("Viewer")
  })
  it("lets only owners manage members and delete; owners and admins edit General", () => {
    expect(canManageMembers("owner")).toBe(true)
    for (const r of ["admin", "member", "viewer", null] as const) expect(canManageMembers(r)).toBe(false)
    expect(canDeleteProject("owner")).toBe(true)
    expect(canDeleteProject("admin")).toBe(false)
    expect(canEditGeneral("admin")).toBe(true)
    expect(canEditGeneral("member")).toBe(false)
  })
})

describe("memberLock / leaveLock", () => {
  const owner = m("o", "owner", true)
  const editor = m("e", "member")
  it("keeps the only owner", () => {
    expect(memberLock(owner, [owner, editor], "owner")).toMatch(/only owner/)
    expect(memberLock(editor, [owner, editor], "owner")).toBeNull()
    expect(memberLock(owner, [owner, m("o2", "owner")], "owner")).toBeNull()
  })
  it("locks everything for non-owners", () => {
    expect(memberLock(editor, [owner, editor], "member")).toMatch(/Only an owner/)
  })
  it("lets anyone but the only owner leave", () => {
    expect(leaveLock([owner, editor], owner)).toMatch(/only owner/)
    expect(leaveLock([owner], owner)).toMatch(/Delete the project/)
    expect(leaveLock([owner, { ...editor, isYou: true }], { ...editor, isYou: true })).toBeNull()
    expect(leaveLock([owner, m("o2", "owner")], owner)).toBeNull()
  })
})

describe("typed confirmation", () => {
  it("needs the exact project name", () => {
    expect(confirmMatches("Sunrise Bakery", "Sunrise Bakery")).toBe(true)
    expect(confirmMatches("  Sunrise Bakery ", "Sunrise Bakery")).toBe(true)
    expect(confirmMatches("sunrise bakery", "Sunrise Bakery")).toBe(false)
    expect(confirmMatches("", "")).toBe(false)
  })
})

describe("invites", () => {
  const token = "a".repeat(64)
  it("validates the email", () => {
    expect(validateInviteEmail("")).toMatch(/Enter/)
    expect(validateInviteEmail("nope")).toMatch(/valid/)
    expect(validateInviteEmail(" Ann@Example.com ")).toBeNull()
  })
  it("puts the token in the fragment and reads it back", () => {
    const link = inviteLink("https://app.example/", token)
    expect(link).toBe(`https://app.example/invite#${token}`)
    expect(readInviteToken(new URL(link).hash)).toBe(token)
  })
  it("refuses tokens that are not 64 hex characters", () => {
    expect(readInviteToken("#abc")).toBeNull()
    expect(readInviteToken(`#${"g".repeat(64)}`)).toBeNull()
    expect(readInviteToken("")).toBeNull()
  })
  it("says when an invite expires", () => {
    const now = Date.parse("2026-12-13T00:00:00Z")
    expect(expiresIn("2026-12-20T00:00:00Z", now)).toBe("expires in 7 days")
    expect(expiresIn("2026-12-13T05:00:00Z", now)).toBe("expires within a day")
    expect(expiresIn("2026-12-12T00:00:00Z", now)).toBe("expired")
    // Created a moment after the page read the clock: still 7 days.
    expect(expiresIn("2026-12-20T00:00:05Z", now)).toBe("expires in 7 days")
    expect(expiresIn("2026-12-14T02:00:00Z", now)).toBe("expires in 1 day")
  })
})

describe("general form", () => {
  const saved = { name: "Bakery", website: "", timeZone: "", language: "en" as const }
  it("checks name and website", () => {
    expect(generalErrors({ ...saved, name: " " }).name).toBeDefined()
    expect(generalErrors({ ...saved, website: "bakery" }).website).toBeDefined()
    expect(generalErrors({ ...saved, website: "https://bakery.vn" })).toEqual({})
  })
  it("is dirty only when something changed", () => {
    expect(generalDirty(saved, { ...saved, name: " Bakery " })).toBe(false)
    expect(generalDirty(saved, { ...saved, timeZone: "Asia/Ho_Chi_Minh" })).toBe(true)
  })
  it("keeps the saved time zone in the list", () => {
    expect(timeZoneOptions("Mars/Base", ["UTC"])).toEqual(["Mars/Base", "UTC"])
    expect(timeZoneOptions(undefined, [])).toEqual(["UTC"])
  })
})
