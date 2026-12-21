import { describe, expect, it } from "vitest"
import { createErrorMessage, parseCreateAgent } from "./service"

const requestId = "11111111-1111-4111-8111-111111111111"

function body(overrides: Record<string, unknown> = {}) {
  return { request_id: requestId, name: "  Consultant  ", template: "sales", setup_locale: "vi", ...overrides }
}

describe("parseCreateAgent", () => {
  it("trims the name and accepts English or Vietnamese", () => {
    expect(parseCreateAgent(body())).toEqual({
      requestId,
      name: "Consultant",
      template: "sales",
      setupLocale: "vi",
      language: "match",
    })
    expect(parseCreateAgent(body({ setup_locale: "en" })).setupLocale).toBe("en")
  })

  it("takes the reply language and derives the greeting language from it", () => {
    const { setup_locale: _, ...plain } = body()
    expect(parseCreateAgent({ ...plain, language: "vi" })).toMatchObject({ language: "vi", setupLocale: "vi" })
    expect(parseCreateAgent({ ...plain, language: "en" })).toMatchObject({ language: "en", setupLocale: "en" })
    expect(parseCreateAgent(plain)).toMatchObject({ language: "match", setupLocale: "en" })
    expect(() => parseCreateAgent({ ...plain, language: "fr" })).toThrowError("invalid_language")
  })

  it("rejects an unknown template, an unknown locale and an empty name", () => {
    expect(() => parseCreateAgent(body({ template: "made-up" }))).toThrowError("invalid_template")
    expect(() => parseCreateAgent(body({ setup_locale: "fr" }))).toThrowError("invalid_setup_locale")
    expect(() => parseCreateAgent(body({ name: "   " }))).toThrowError("invalid_name")
  })

  it("requires a UUID request id so a retry has a stable key", () => {
    expect(() => parseCreateAgent(body({ request_id: "not-a-uuid" }))).toThrowError("invalid_request_id")
  })
})

describe("createErrorMessage", () => {
  it("gives a person-readable message for a forbidden role", () => {
    expect(createErrorMessage("create_forbidden")).toMatch(/role/i)
    expect(createErrorMessage("name_taken")).toMatch(/already have an assistant with this name/)
  })
})