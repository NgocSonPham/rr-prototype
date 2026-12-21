import { describe, expect, it } from "vitest"
import { FALLBACK_BRAND, NEW_BRAND, identityFrom, initialsOf } from "./brand-identity"

describe("brand identity in the chrome and previews", () => {
  it("uses the brand kit's name, initials, tagline and a handle; falls back to the demo brand", () => {
    expect(identityFrom({ identity: { name: "AI Thật", tagline: "Sự thật về AI", website: "" } })).toEqual({ name: "AI Thật", initials: "AT", tagline: "Sự thật về AI", handle: "aithat" })
    expect(identityFrom({ identity: { name: "Đời Tech", tagline: "", website: "https://doitech.vn/" } }).handle).toBe("doitech.vn")
    expect(identityFrom({ identity: { name: " ", tagline: "", website: "" } })).toEqual(NEW_BRAND)
    expect(identityFrom(null)).toEqual(FALLBACK_BRAND)
    expect(initialsOf("one")).toBe("O")
  })
})
