import { describe, expect, it } from "vitest"
import {
  analysisErrorMessage,
  imageFileRecord,
  readAnalysisResult,
  readImportResult,
} from "./entry-intake"

describe("analysis and import response validation", () => {
  it("keeps valid profile entries and reports malformed ones", () => {
    const result = readAnalysisResult({
      profile: {
        name: { value: "Acme", source: "https://acme.test", version: 2 },
        description: 42,
        color: { value: "#ffffff", accents: ["#000000", 7], edited: true, version: 1 },
      },
      failed: ["https://blocked.test", null, " "],
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(Object.keys(result.profile).sort()).toEqual(["color", "name"])
    expect(result.profile.name).toMatchObject({ value: "Acme", source: "https://acme.test", version: 2 })
    expect(result.profile.color).toMatchObject({ value: "#ffffff", accents: ["#000000"], edited: true })
    expect(result.profile.description).toBeUndefined()
    expect(result.failed).toEqual(["https://blocked.test"])
    expect(result.warning).toMatch(/skipped/i)
  })

  it("rejects malformed or empty analysis responses with actionable errors", () => {
    for (const bad of [null, [], "text", { profile: [] }, { profile: { name: { value: 1 } } }]) {
      const result = readAnalysisResult(bad)
      expect(result.ok).toBe(false)
      if (result.ok) continue
      expect(result.error).toMatch(/malformed|unreadable/i)
      expect(result.error).toMatch(/try|start from scratch/i)
    }
    const empty = readAnalysisResult({ profile: {} })
    expect(empty.ok).toBe(false)
    if (!empty.ok) expect(empty.error).toMatch(/No brand details found/)
  })

  it("drops whitespace-only values and invalid colors", () => {
    const result = readAnalysisResult({
      profile: {
        name: { value: "   " },
        color: { value: "#abc" },
        audience: { value: "Founders" },
      },
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.profile.name).toBeUndefined()
    expect(result.profile.color).toBeUndefined()
    expect(result.profile.audience?.value).toBe("Founders")
    expect(result.warning).toMatch(/skipped/i)
  })

  it("uses the server message only when it is a non-empty string", () => {
    expect(analysisErrorMessage({ error: "  Bad gateway  " })).toBe("Bad gateway")
    expect(analysisErrorMessage({ error: 5 })).toMatch(/try again/i)
    expect(analysisErrorMessage(null)).toMatch(/try again/i)
  })

  it("validates imported profiles and keeps the valid part", () => {
    const partial = readImportResult({
      name: { value: "Imported", source: "Brand kit", version: 1 },
      audience: { value: null },
    })
    expect(partial.ok).toBe(true)
    if (!partial.ok) return
    expect(partial.profile.name?.value).toBe("Imported")
    expect(partial.profile.audience).toBeUndefined()
    expect(partial.warning).toMatch(/skipped/i)

    for (const bad of ["text", [], { name: { value: 9 } }]) {
      const result = readImportResult(bad)
      expect(result.ok).toBe(false)
      if (!result.ok) expect(result.error).toMatch(/malformed/i)
    }
    const unavailable = readImportResult(null)
    expect(unavailable.ok).toBe(false)
    if (!unavailable.ok) expect(unavailable.error).toMatch(/no accessible onboarding Brand Kit/i)
    const empty = readImportResult({})
    expect(empty.ok).toBe(false)
    if (!empty.ok) expect(empty.error).toMatch(/no accessible onboarding Brand Kit/i)
  })
})

describe("image file rows", () => {
  it("uses the media item id directly with a stable path", () => {
    const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
    const row = imageFileRecord({
      workspaceId: "ws-1",
      imageId: id,
      name: "cover.png",
      mimeType: "image/png",
      size: 123,
    })
    expect(row).toEqual({
      id,
      workspace_id: "ws-1",
      name: "cover.png",
      path: `brand/images/${id}-cover.png`,
      kind: "image",
      mime_type: "image/png",
      size: 123,
      created_by: "you",
    })
  })
})
