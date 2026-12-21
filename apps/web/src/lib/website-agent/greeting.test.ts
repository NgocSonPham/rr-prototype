import { describe, expect, it } from "vitest"
import { defaultGreeting, greetingFor, LEGACY_DEFAULT_GREETING } from "./greeting"

describe("greetingFor", () => {
  it("greets with the assistant's own name when no greeting was written", () => {
    expect(greetingFor(LEGACY_DEFAULT_GREETING, "Mia", "en")).toBe("Hi! I'm Mia. How can I help?")
    expect(greetingFor("  ", "Mia", "en")).toBe("Hi! I'm Mia. How can I help?")
    expect(greetingFor(null, "Mia", "vi")).toBe("Xin chào! Mình là Mia. Mình có thể giúp gì cho bạn?")
  })

  it("keeps a greeting the owner wrote", () => {
    expect(greetingFor(" Welcome to Sunrise Bakery! ", "Mia", "en")).toBe("Welcome to Sunrise Bakery!")
  })

  it("never names Coco for another assistant and works without a name", () => {
    expect(greetingFor(LEGACY_DEFAULT_GREETING, "Sales helper", "en")).not.toMatch(/Coco/)
    expect(defaultGreeting("", "en")).toBe("Hi! How can I help?")
  })
})
