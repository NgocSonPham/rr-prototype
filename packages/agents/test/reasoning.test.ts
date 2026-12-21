import { describe, expect, it } from "vitest"
import { splitReasoning } from "../src/reasoning"

// Real shapes from the Moozie chat (10 Dec), shortened.
const REAL_CLOSED = `<think>The user gave answers to 6 interview questions. I need to write the next chat message as Chief of Staff.

Refine sentence 1 slightly, it's long but acceptable.</think>Here's the plan in short: audit the Page as it stands (empty, so the audit is quick), then build the profile kit.`
const REAL_DOUBLE_CLOSE = "<think>Done</think></think>Here's the plan in short: audit the Page as it stands — it's empty, so that's quick."

describe("splitReasoning", () => {
  it("the real closed block: reasoning out, reply clean", () => {
    const r = splitReasoning(REAL_CLOSED)
    expect(r.body).toBe("Here's the plan in short: audit the Page as it stands (empty, so the audit is quick), then build the profile kit.")
    expect(r.reasoning).toMatch(/^The user gave answers.*acceptable\.$/s)
  })

  it("the real duplicate closing tag: no stray </think> in the reply, and a bare 'Done' is not shown", () => {
    const r = splitReasoning(REAL_DOUBLE_CLOSE)
    expect(r.body).toBe("Here's the plan in short: audit the Page as it stands — it's empty, so that's quick.")
    expect(r.body).not.toMatch(/think>/i)
    expect(r.reasoning).toBeNull()
  })

  it("a closing tag with no opening one: everything before the last closing tag is reasoning", () => {
    expect(splitReasoning("The owner wants Facebook only.</think>Dạ, em làm ngay.")).toEqual({ body: "Dạ, em làm ngay.", reasoning: "The owner wants Facebook only." })
    expect(splitReasoning("First thought here.</THINK>  second thought here</think >Reply")).toEqual({ body: "Reply", reasoning: "First thought here.  second thought here" })
  })

  it("several blocks, <thinking>, case and spacing", () => {
    expect(splitReasoning("A <thinking>first long thought</thinking>B < THINK >second long thought</think>")).toEqual({ body: "A B", reasoning: "first long thought\n\nsecond long thought" })
  })

  it("an opening tag never closed (streaming) is all reasoning", () => {
    expect(splitReasoning("Reply.<think>still thinking about it")).toEqual({ body: "Reply.", reasoning: "still thinking about it" })
    expect(splitReasoning("<think>half way through the plan")).toEqual({ body: "", reasoning: "half way through the plan" })
  })

  it("leaves plain replies alone", () => {
    expect(splitReasoning("No tags here, 2 < 3.")).toEqual({ body: "No tags here, 2 < 3.", reasoning: null })
  })
})
