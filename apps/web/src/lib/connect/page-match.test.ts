import { describe, expect, it } from "vitest"
import { normalizeName, pageMatchingBrand, pickFacebookPage } from "./page-match"

const pg = (id: string, name: string, primary = false) => ({ id, display_name: name, meta: { primary } })
// The Moozie project's real Page list on 11 Dec (Mozzie Toons came first).
const PAGES = [pg("a", "Mozzie Toons"), pg("b", "Moozie"), pg("c", "Work Optional Lab"), pg("d", "Ngẫm để hiểu")]

describe("which Facebook Page a project posts to (11 Dec: never the first one)", () => {
  it("normalizes accents and spaces", () => {
    expect(normalizeName("Ngẫm để hiểu")).toBe("ngamdehieu")
    expect(normalizeName(" Work Optional Lab ")).toBe("workoptionallab")
  })

  it("takes the owner's pick first", () => {
    expect(pickFacebookPage([...PAGES.slice(0, 3), pg("e", "Other", true)], "Moozie")).toMatchObject({ how: "primary", page: { id: "e" } })
  })

  it("else the only Page", () => {
    expect(pickFacebookPage([pg("a", "Mozzie Toons")], "Moozie")).toMatchObject({ how: "only", page: { id: "a" } })
  })

  it("else the Page named like the brand, not the similar one listed first", () => {
    expect(pickFacebookPage(PAGES, "Moozie")).toMatchObject({ how: "name", page: { id: "b" } })
    expect(pageMatchingBrand(PAGES, "ngam de hieu")?.id).toBe("d")
  })

  it("else nobody: the owner picks", () => {
    expect(pickFacebookPage(PAGES, "QA Test Page")).toEqual({ page: null, how: "pick" })
    expect(pickFacebookPage([], "Moozie")).toEqual({ page: null, how: "none" })
    expect(pageMatchingBrand([pg("a", "Moozie"), pg("b", "moozie")], "Moozie")).toBeNull()
  })
})
