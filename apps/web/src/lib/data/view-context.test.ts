import { afterEach, describe, expect, it } from "vitest"
import { currentViewContext, setViewBase, setViewFocus, viewContextLabel } from "./view-context"

afterEach(() => {
  setViewBase(null)
  setViewFocus(null)
})

describe("view context", () => {
  it("is null off the campaign page", () => {
    setViewFocus({ kind: "task", id: "T4", title: "Week-1 posts" })
    expect(currentViewContext()).toBeNull()
  })
  it("joins the tab and the item in focus, and labels it", () => {
    setViewBase({ page: "campaign", campaign_id: "c1", campaign: "Book 2 launch", tab: "Plan · Tasks" })
    setViewFocus({ kind: "task", id: "T4", title: "Week-1 Facebook posts" })
    expect(currentViewContext()).toEqual({ page: "campaign", campaign_id: "c1", campaign: "Book 2 launch", tab: "Plan · Tasks", focus: { kind: "task", id: "T4", title: "Week-1 Facebook posts" } })
    expect(viewContextLabel(currentViewContext())).toBe("Plan · Tasks tab · task T4 “Week-1 Facebook posts”")
  })
  it("trims long text so the context stays small", () => {
    setViewBase({ page: "campaign", tab: "Website" })
    setViewFocus({ kind: "website issue", id: "3:x", title: "a".repeat(900), detail: "b".repeat(900) })
    const ctx = currentViewContext()!
    expect(ctx.focus!.title).toHaveLength(300)
    expect(ctx.focus!.detail).toHaveLength(600)
  })
})
