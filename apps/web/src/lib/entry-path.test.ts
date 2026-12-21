import { it, expect } from "vitest"
import { afterLogin, matchPath, slugify, validOrg } from "./entry-path"

it("validates slug ownership and route depth", () => {
  const a = {
    name: "A",
    id: "a",
    slug: "co-a",
    canCreate: false,
    projects: [{ id: "1", name: "One", slug: "one", active: true, role: "viewer" }],
  }
  const orgs = [a, { ...a, id: "b", slug: "co-b", projects: [] }]
  expect(matchPath(orgs, "/co-a/one")?.project?.id).toBe("1")
  expect(matchPath(orgs, "/co-b/one")).toBeNull()
  expect(matchPath(orgs, "/co-a/one/admin")).toBeNull()
  expect(matchPath(orgs, "/co-a")?.org).toBe(a)
})
it("normalizes Vietnamese names and avoids reserved URLs", () => {
  expect(slugify("Đội ngũ Việt Nam")).toBe("doi-ngu-viet-nam")
  for (const s of ["app", "auth", "sign-in", "brand-kit", "a--b", "api", "org-demo", "a/other"])
    expect(validOrg(s)).toBe(false)
  expect(validOrg("company-a")).toBe(true)
})
it("only returns safe internal destinations", () => {
  for (const path of [null, "/", "//host", "https://host", "/sign-in", "/auth/callback", "/a/../app"])
    expect(afterLogin(path)).toBe("/app")
  expect(afterLogin("/company-a/project-1")).toBe("/company-a/project-1")
  const link = "/company-a/project-a1#website-agents:home"
  expect(afterLogin(link)).toBe(link)
  expect(afterLogin("/#inbox")).toBe("/app#inbox")
})
