import { describe, expect, it } from "vitest"
import { exactWidgetOrigins, installationOriginForUrl } from "../widget-security/origins"
import { installationObservation } from "./installation"

describe("website installation observation", () => {
  it("recognizes exact HTTPS patterns without letting wildcards or shadowed legacy settings count", () => {
    expect(exactWidgetOrigins(
      ["workoptional.example", "iki-*-preview.vercel.app", "workoptional.example"],
      ["http://localhost:8080"],
    )).toEqual(["https://workoptional.example"])
    expect(exactWidgetOrigins(["iki-*-preview.vercel.app"], ["https://workoptional.example"])).toEqual([])
    expect(exactWidgetOrigins([], ["HTTP://LOCALHOST:8080", "https://other.example", "https://other.example/path"]))
      .toEqual(["http://localhost:8080", "https://other.example"])
  })

  it("takes only the exact origin from a page URL", () => {
    expect(installationOriginForUrl("workoptional.example/book-two?campaign=launch")).toBe("https://workoptional.example")
    expect(installationOriginForUrl("http://localhost:8080/book-two")).toBe("http://localhost:8080")
    expect(installationOriginForUrl("https://visitor:secret@workoptional.example")).toBeNull()
    expect(installationOriginForUrl("/book-two")).toBeNull()
    expect(installationOriginForUrl("ftp://workoptional.example")).toBeNull()
  })

  it("retains the timestamp when the observation ages out of the recent window", () => {
    const seenAt = "2026-12-12T01:15:00.000Z"
    expect(installationObservation(null)).toEqual({ status: "never" })
    expect(installationObservation(seenAt, Date.parse("2026-12-13T01:14:59.999Z"))).toEqual({ status: "observed", seenAt })
    expect(installationObservation(seenAt, Date.parse("2026-12-13T01:15:00.000Z"))).toEqual({ status: "stale", seenAt })
  })
})
