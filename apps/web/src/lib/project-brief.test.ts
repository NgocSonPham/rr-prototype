import { expect, it } from "vitest"
import { readBrief, workspaceBrief } from "./project-brief"

it("only includes project fields, never unrelated metadata", () => {
  expect(readBrief({ goal: "  Sell books ", voice: 3, secret: "private", metrics: " " })).toEqual({ goal: "Sell books" })
})

it("uses old project details only until the user saves a brief", () => {
  expect(workspaceBrief({ goal: "Publish", description: "Book 2" })).toEqual({ goal: "Publish", description: "Book 2" })
  expect(workspaceBrief({ goal: "Publish", project_brief: {} })).toEqual({})
})
