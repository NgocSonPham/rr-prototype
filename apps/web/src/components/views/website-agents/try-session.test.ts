import { describe, expect, it } from "vitest"
import {
  TRY_CONTENT_MIN, TRY_PANEL, TRY_SEPARATOR_WIDTH, clampTryWidth, trySessionKey,
} from "./try-panel-width"
import { defaultTrySelection, sameTryVersion } from "./try-version"

describe("Try panel width", () => {
  it("keeps the panel within its bounds", () => {
    expect(clampTryWidth(120, 1440)).toBe(TRY_PANEL.min)
    expect(clampTryWidth(900, 1440)).toBe(TRY_PANEL.max)
    expect(clampTryWidth(372, 1440)).toBe(372)
  })

  it("leaves the actual content room beside the panel and its separator", () => {
    // 1144px of portal content still has room for the full 560px panel.
    expect(clampTryWidth(560, 1144)).toBe(TRY_PANEL.max)
    // Near the desktop breakpoint with the sidebar and rail open, 984px of
    // content only has 984 − 480 − 8 = 496px to spare.
    expect(clampTryWidth(560, 984)).toBe(984 - TRY_CONTENT_MIN - TRY_SEPARATOR_WIDTH)
    expect(clampTryWidth(560, 1000)).toBe(1000 - TRY_CONTENT_MIN - TRY_SEPARATOR_WIDTH)
  })

  it("keeps the panel usable when the content is very narrow", () => {
    expect(clampTryWidth(560, 700)).toBe(TRY_PANEL.min)
    expect(clampTryWidth(560, 760)).toBe(TRY_PANEL.min)
  })

  it("falls back to the default for unusable preferences", () => {
    expect(clampTryWidth(Number.NaN, 1440)).toBe(TRY_PANEL.default)
    expect(clampTryWidth(Number.POSITIVE_INFINITY, 1440)).toBe(TRY_PANEL.default)
    expect(clampTryWidth(0, 1440)).toBe(TRY_PANEL.min)
  })
})

describe("Try session scope", () => {
  const scope = { workspaceId: "w", agentId: "a", widgetId: "site" }

  it("separates people and agents", () => {
    expect(trySessionKey(scope, "u1")).not.toBe(trySessionKey(scope, "u2"))
    expect(trySessionKey(scope, "u1")).not.toBe(trySessionKey({ ...scope, agentId: "b" }, "u1"))
    expect(trySessionKey(scope, "u1")).toBe(trySessionKey({ ...scope }, "u1"))
  })

  it("has no private session until both the scope and the signed-in user resolve", () => {
    expect(trySessionKey(undefined, "u1")).toBe("")
    expect(trySessionKey(scope)).toBe("")
    expect(trySessionKey(scope, "")).toBe("")
  })
})

describe("Try version selection", () => {
  const live = { target: "live", id: "published", number: 1, revision: "original" } as const
  const draft = { target: "draft", id: "draft", number: 2, revision: "draft-one" } as const

  it("opens the sole signed candidate or prefers current live when both exist", () => {
    expect(defaultTrySelection({ live, draft: null })).toEqual({ version: live, reason: "only" })
    expect(defaultTrySelection({ live: null, draft })).toEqual({ version: draft, reason: "only" })
    expect(defaultTrySelection({ live, draft })).toEqual({ version: live, reason: "live" })
    expect(defaultTrySelection({ live: null, draft: null })).toBeUndefined()
  })

  it("treats edit, publish and removal as different from the original choice", () => {
    expect(sameTryVersion(draft, { ...draft })).toBe(true)
    expect(sameTryVersion(draft, { ...draft, revision: "draft-two" })).toBe(false)
    expect(sameTryVersion(draft, { ...draft, target: "live" })).toBe(false)
    expect(sameTryVersion(live, { ...live, id: "replacement" })).toBe(false)
    expect(sameTryVersion(live, null)).toBe(false)
  })
})
