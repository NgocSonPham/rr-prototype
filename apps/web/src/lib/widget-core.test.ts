import { describe, expect, it } from "vitest"
import { cleanEmail, cleanMessage, embedSnippet, isVisitorId, parseOrigins, publicMessage, widgetOriginAllowed } from "./widget-core"

describe("widgetOriginAllowed", () => {
  const allowed = ["https://workoptional.ai"]
  it("allows the widget's sites, localhost and the app itself only", () => {
    expect(widgetOriginAllowed("https://workoptional.ai", allowed, "https://app.rr")).toBe(true)
    expect(widgetOriginAllowed("https://WorkOptional.ai", allowed, "https://app.rr")).toBe(true)
    expect(widgetOriginAllowed("http://localhost:5173", allowed, "https://app.rr")).toBe(true)
    expect(widgetOriginAllowed("https://app.rr", allowed, "https://app.rr")).toBe(true)
    expect(widgetOriginAllowed("https://evil.example", allowed, "https://app.rr")).toBe(false)
    expect(widgetOriginAllowed("https://workoptional.ai.evil.example", allowed, "https://app.rr")).toBe(false)
    expect(widgetOriginAllowed(null, allowed, "https://app.rr")).toBe(false)
  })
})

describe("parseOrigins", () => {
  it("normalises origins and reports what is not a web address", () => {
    expect(parseOrigins("https://WorkOptional.ai/book\nhttps://workoptional.ai, http://shop.test:8080/x\nftp://x nope")).toEqual({
      origins: ["https://workoptional.ai", "http://shop.test:8080"],
      invalid: ["ftp://x", "nope"],
    })
  })
})

describe("visitor input", () => {
  it("trims and caps messages, rejects empty ones", () => {
    expect(cleanMessage("  hi  ")).toBe("hi")
    expect(cleanMessage("   ")).toBeNull()
    expect(cleanMessage(42)).toBeNull()
    expect(cleanMessage("x".repeat(2000))?.length).toBe(1000)
  })
  it("accepts only plausible visitor ids and emails", () => {
    expect(isVisitorId("a1b2c3d4e5f6")).toBe(true)
    expect(isVisitorId("short")).toBe(false)
    expect(isVisitorId("bad id with spaces!!")).toBe(false)
    expect(cleanEmail(" Minh@Example.com ")).toBe("minh@example.com")
    expect(cleanEmail("nope")).toBeNull()
  })
})

describe("publicMessage", () => {
  it("shows a person's reply as the team and hides internal fields", () => {
    expect(publicMessage({ id: "1", sender: "you", body: "Hi", created_at: "t", status: "answered", note: "x" } as never)).toEqual({ id: "1", from: "team", text: "Hi", at: "t" })
  })
})

describe("embedSnippet", () => {
  it("points at the app's widget.js with the site key", () => {
    expect(embedSnippet("https://app.rr", "abc")).toBe('<script src="https://app.rr/widget.js" data-rr-widget="abc" async></script>')
  })
})
