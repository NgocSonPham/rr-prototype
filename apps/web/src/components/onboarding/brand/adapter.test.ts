import { describe, expect, it } from "vitest"
import { createProject, labels, normalize, palette } from "./adapter"

describe("project", () => {
  it("creates an empty source project for its organization", () => {
    const p = createProject("req-1", "org-1")
    expect(p).toEqual({
      id: "req-1",
      organizationId: "org-1",
      requestId: "req-1",
      name: "",
      notes: "",
      urls: [""],
      profile: {},
      version: 0,
      step: "source",
    })
  })

  it("keeps labels for all profile fields", () => {
    expect(Object.keys(labels)).toEqual([
      "name",
      "tagline", "title", "subtitle", "authors", "offer", "price", "launchDate", "ctaLink",
      "description",
      "audience",
      "voice",
      "color",
      "language",
      "hours",
      "contact",
      "avoid",
    ])
  })
})

describe("normalize", () => {
  it("preserves full public https urls including www, path and query, stripping fragments", () => {
    expect(normalize("https://www.example.com/shop/items?sort=new&page=2#reviews")).toBe(
      "https://www.example.com/shop/items?sort=new&page=2",
    )
    expect(normalize("http://example.com/a?x=1")).toBe("https://example.com/a?x=1")
    expect(normalize("www.example.com/path?x=1")).toBe("https://www.example.com/path?x=1")
    expect(normalize("https://rr-demo-rho.vercel.app/#knowledge")).toBe(
      "https://rr-demo-rho.vercel.app/",
    )
  })

  it("rejects credentials, ports, whitespace and non-http schemes", () => {
    expect(normalize("https://user:pass@example.com/path")).toBe("")
    expect(normalize("https://user@example.com")).toBe("")
    expect(normalize("https://example.com:8443/path")).toBe("")
    expect(normalize("mailto:hello@example.com")).toBe("")
    expect(normalize("not a link")).toBe("")
    expect(normalize("localhost")).toBe("")
  })
})

describe("palette", () => {
  it("dedupes and validates primary and accent colors, capped at five", () => {
    expect(palette({})).toEqual(["#8c273c"])
    expect(
      palette({
        color: {
          value: "#ABCDEF",
          accents: ["#abcdef", "bad", "#123456", "#000000", "#ffffff", "#987654", "#111111"],
          source: "Edited by you",
          version: 1,
        },
      }),
    ).toEqual(["#abcdef", "#123456", "#000000", "#ffffff", "#987654"])
  })
})
