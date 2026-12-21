import { describe, expect, it } from "vitest"
import { stepIndex, taskMentions, taskRound, taskStateOf, workflowFor, workflowSteps } from "./tasks"

describe("taskStateOf", () => {
  it("maps the five board states straight through", () => {
    expect(taskStateOf("submitted")).toBe("submitted")
    expect(taskStateOf("working")).toBe("working")
    expect(taskStateOf("input-required")).toBe("input-required")
    expect(taskStateOf("completed")).toBe("completed")
  })

  it("folds the extra DB states into a column that exists", () => {
    expect(taskStateOf("in-review")).toBe("submitted")
    expect(taskStateOf("blocked")).toBe("blocked")
    expect(taskStateOf("failed")).toBe("blocked")
    expect(taskStateOf("canceled")).toBe("blocked")
  })

  it("falls back to submitted for an unknown value", () => {
    expect(taskStateOf("something-new")).toBe("submitted")
  })
})

describe("taskRound", () => {
  it("is 1 before any revision", () => {
    expect(taskRound(0, [])).toBe(1)
    expect(taskRound(0, [{ revision: 0 }])).toBe(1)
  })

  it("uses the highest revision count from the task or its runs", () => {
    expect(taskRound(2, [{ revision: 1 }])).toBe(3)
    expect(taskRound(0, [{ revision: 0 }, { revision: 3 }])).toBe(4)
  })
})

describe("taskMentions", () => {
  it("finds the task codes a message names, without repeats", () => {
    expect(taskMentions("#T3 tighten the intro")).toEqual(["T3"])
    expect(taskMentions("fix #t3 and also #T12, then #T3 again")).toEqual(["T3", "T12"])
    expect(taskMentions("#T3 #T7")).toEqual(["T3", "T7"])
  })

  it("ignores a hash that is not a task mention", () => {
    expect(taskMentions("see #3 and #T")).toEqual([])
    expect(taskMentions("no mention here")).toEqual([])
    expect(taskMentions("#T3x is not a task")).toEqual([])
  })
})

describe("stepIndex", () => {
  it("has nothing active when a task has not started", () => {
    expect(stepIndex("blocked", 4)).toBe(-1)
    expect(stepIndex("submitted", 4)).toBe(-1)
    expect(stepIndex("completed", 0)).toBe(-1)
  })

  it("finishes on the last step when completed", () => {
    expect(stepIndex("completed", 4)).toBe(3)
  })

  it("keeps working and paused tasks on the second step (the review step)", () => {
    expect(stepIndex("working", 4)).toBe(1)
    expect(stepIndex("input-required", 4)).toBe(1)
  })
})

describe("workflowFor", () => {
  it("matches a full workflow name", () => {
    expect(workflowFor("Social post")?.id).toBe("post")
  })

  it("matches the short names used in the seed", () => {
    expect(workflowFor("Brand")?.id).toBe("brand")
    expect(workflowFor("Research")?.id).toBe("research")
  })

  it("returns nothing for an unknown or empty name", () => {
    expect(workflowFor("Browser QA")).toBeUndefined()
    expect(workflowFor("")).toBeUndefined()
  })
})

describe("workflowSteps", () => {
  it("lists the workflow nodes in order", () => {
    expect(workflowSteps("Comment reply")).toEqual(["Read and classify", "Template reply", "Off-template", "Hide spam", "Capture lead", "Done"])
  })

  it("returns an empty list when the workflow is unknown", () => {
    expect(workflowSteps("Browser QA")).toEqual([])
  })
})
