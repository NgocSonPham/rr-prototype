import { describe, expect, it } from "vitest"
import { panelPreviewFont, panelStyleOf } from "./widget-panel-style"

describe("panelStyleOf", () => {
  it("omits legacy fonts from widget configuration while preserving other settings", () => {
    const saved = { font: "Old Family", shadow: false }
    expect(panelStyleOf(saved)).toEqual({ shadow: false })
    expect(panelStyleOf(saved, "settings")).toEqual(saved)
  })
  it("keeps valid keys only, and null for the standard look", () => {
    expect(panelStyleOf({ background: "#F9F8F5", border: "#D9D4C7", font: " Lora ", shadow: false }))
      .toEqual({ background: "#F9F8F5", border: "#D9D4C7", font: "Lora", shadow: false })
    expect(panelStyleOf({ background: "red", font: "Lora;}", shadow: true })).toBeNull()
    expect(panelStyleOf(null)).toBeNull()
    expect(panelStyleOf(["#fff"])).toBeNull()
  })
})

describe("panelPreviewFont", () => {
  it.each(["Lora", "Inter", "Roboto", "Open Sans", "Noto Sans"])("loads the widget family for %s", (name) => {
    const font = panelPreviewFont(name)
    expect(font?.family).toBe(`"${name}", "Be Vietnam Pro", Inter, system-ui, sans-serif`)
    expect(new URL(font!.href).searchParams.get("family")).toBe(`${name}:ital,wght@0,400;0,600;1,400`)
  })
  it.each(["", "Old Family", "Lora; color:red"])("leaves the widget fallback in place for %j", (name) => {
    expect(panelPreviewFont(name)).toBeNull()
  })
})
