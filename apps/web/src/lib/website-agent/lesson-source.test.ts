import { describe, expect, it } from "vitest"
import { lessonSourceHash, parseLessonSource } from "./lesson-source"

const source = {
  widgetId: "8f9cc75a-b45d-4bac-ad27-7ab06f7c6d44",
  conversationId: "d88e17ab-81fd-4027-94a3-bf13407e088a",
}

describe("lesson source links", () => {
  it("round-trips the widget and conversation through both portal routes", () => {
    expect(parseLessonSource(lessonSourceHash("conversations", source), "conversations")).toEqual(source)
    expect(parseLessonSource(lessonSourceHash("lessons", source), "lessons")).toEqual(source)
  })

  it("rejects unscoped, malformed and external links", () => {
    const link = lessonSourceHash("conversations", source)
    expect(parseLessonSource(link, "lessons")).toBeUndefined()
    expect(parseLessonSource(`${link}:extra`, "conversations")).toBeUndefined()
    expect(parseLessonSource(`https://example.com/${link}`, "conversations")).toBeUndefined()
    expect(parseLessonSource(`#website-agents:conversations:${source.conversationId}`, "conversations")).toBeUndefined()
  })
})
