import { describe, expect, it } from "vitest"
import { DEFAULT_BEHAVIOUR } from "./behaviour/types"
import { ASSISTANT_LANGUAGES, isReplyLanguage, isSetupLocale, setupLocaleFor, setupLocaleLabel, templateById, templateSnapshot, WEBSITE_TEMPLATES } from "./templates"

describe("templates", () => {
  it("has the three templates with a persona and a plain description", () => {
    expect(WEBSITE_TEMPLATES.map((template) => template.id)).toEqual(["sales", "support", "booking"])
    for (const template of WEBSITE_TEMPLATES) {
      expect(template.persona.trim().length).toBeGreaterThan(0)
      // Plain words only: no tool names, and no claim that hand-off or leads are missing.
      expect(template.description).not.toMatch(/persona|skill|not connected|capture-lead|hand-off/i)
      expect(template.persona).not.toMatch(/not connected|not set up|Setup ›/i)
    }
  })

  it("looks a template up by id", () => {
    expect(templateById("support")?.name).toBe("Support FAQ")
    expect(templateById("nope")).toBeNull()
  })

  it("starts a draft with the persona and reply language, and no rules or knowledge", () => {
    const template = templateById("booking")!
    const snapshot = templateSnapshot(template, "vi")
    expect(snapshot.persona).toBe(template.persona)
    expect(snapshot.skills).toEqual([])
    expect(snapshot.brain_item_ids).toEqual([])
    expect(snapshot.behaviour).toEqual({ ...DEFAULT_BEHAVIOUR, language: "vi" })
    expect(templateSnapshot(template).behaviour?.language).toBe("match")
  })

  it("offers the Behaviour reply languages and stores a greeting language", () => {
    expect(ASSISTANT_LANGUAGES.map((option) => option.id)).toEqual(["match", "en", "vi"])
    expect(isReplyLanguage("match")).toBe(true)
    expect(isReplyLanguage("fr")).toBe(false)
    expect(setupLocaleFor("vi")).toBe("vi")
    expect(setupLocaleFor("match")).toBe("en")
    expect(isSetupLocale("en")).toBe(true)
    expect(isSetupLocale("fr")).toBe(false)
    expect(setupLocaleLabel("vi")).toBe("Tiếng Việt")
  })
})
