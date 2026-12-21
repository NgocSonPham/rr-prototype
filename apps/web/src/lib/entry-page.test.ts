import { describe, expect, it } from "vitest"
import { isBfcacheRestore, planAppRoute } from "./entry-page"
import type { Company } from "./entry-path"

const company: Company = {
  id: "a",
  name: "Alpha",
  slug: "co-a",
  canCreate: true,
  projects: [
    { id: "p1", name: "One", slug: "one", role: "owner", active: true },
    { id: "p2", name: "Two", slug: "two", role: "editor", active: false },
  ],
}

describe("planAppRoute", () => {
  it("honors companies=1 before release auto-resume and the single-company shortcut", () => {
    const route = planAppRoute({
      orgs: [company],
      search: "?companies=1",
      hash: "#inbox",
      release: true,
      mock: false,
    })
    expect(route.kind).toBe("view")
    if (route.kind !== "view") return
    expect(route.view.orgs).toEqual([company])
    expect(route.view.org).toBeUndefined()
    expect(route.view.project).toBeUndefined()
  })

  it("auto-resumes the active project in the release and keeps the query", () => {
    expect(
      planAppRoute({ orgs: [company], search: "?x=1", hash: "", release: true, mock: false }),
    ).toEqual({ kind: "redirect", href: "/co-a/one?x=1" })
  })

  it("resume strips the query but keeps the hash", () => {
    expect(
      planAppRoute({ orgs: [company], search: "?resume=1&x=1", hash: "#h", release: false, mock: false }),
    ).toEqual({ kind: "redirect", href: "/co-a/one#h" })
  })

  it("rewrites a single company URL when not listing companies", () => {
    expect(
      planAppRoute({ orgs: [company], search: "", hash: "", release: false, mock: false }),
    ).toEqual({ kind: "replace", href: "/co-a", view: { orgs: [company], org: company } })
  })

  it("sends an empty release directory to onboarding and offers creation otherwise", () => {
    expect(
      planAppRoute({ orgs: [], search: "", hash: "", release: true, mock: false }),
    ).toEqual({ kind: "redirect", href: "/onboarding" })
    expect(
      planAppRoute({ orgs: [], search: "", hash: "", release: false, mock: false }),
    ).toEqual({ kind: "view", view: { orgs: [], create: true } })
  })
})

describe("bfcache guard", () => {
  it("recognizes only persisted pageshow events as bfcache restores", () => {
    expect(isBfcacheRestore({ persisted: true })).toBe(true)
    expect(isBfcacheRestore({ persisted: false })).toBe(false)
    expect(isBfcacheRestore({})).toBe(false)
  })
})

describe("Full onboarding entry", () => {
  const open = (orgs: Company[], release = false) =>
    planAppRoute({ orgs, search: "?new=1", hash: "", release, mock: false })
  const empty = { ...company, id: "b", slug: "co-b", projects: [] }
  it("routes to the active eligible company and never selects a read-only one", () => {
    expect(open([empty, company])).toEqual({ kind: "redirect", href: "/co-a?new=1" })
    expect(open([empty, { ...company, canCreate: false }])).toEqual({ kind: "redirect", href: "/co-b?new=1" })
  })
  it("keeps the chooser for ambiguous organizations and preserves release onboarding", () => {
    const orgs = [empty, { ...company, projects: [] }]
    expect(open(orgs)).toEqual({ kind: "view", view: { orgs } })
    expect(open([], true)).toEqual({ kind: "redirect", href: "/onboarding" })
  })
})
