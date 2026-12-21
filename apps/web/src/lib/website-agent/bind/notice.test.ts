import { beforeEach, describe, expect, it } from "vitest"
import {
  bindConflictFor, clearBindConflict, raiseBindConflict, readBindConflict, subscribeBindConflict, type BindConflictNotice,
} from "./notice"

const notice: BindConflictNotice = {
  userId: "u1",
  workspaceId: "w1",
  agentId: "a1",
  retainedSiteId: "s1",
  retainedName: "winner.example",
  retainedOrigin: "https://winner.example",
  rejectedLabel: "loser.example",
}

describe("bindConflictFor", () => {
  it("returns the notice for the exact signed person, project and agent", () => {
    expect(bindConflictFor(notice, { userId: "u1", workspaceId: "w1", agentId: "a1" })).toBe(notice)
  })

  it("hides it on an ordinary agent selection or project change", () => {
    expect(bindConflictFor(notice, { userId: "u1", workspaceId: "w1", agentId: "a2" })).toBeNull()
    expect(bindConflictFor(notice, { userId: "u1", workspaceId: "w2", agentId: "a1" })).toBeNull()
  })

  it("hides it for another signed person on the same project and agent", () => {
    expect(bindConflictFor(notice, { userId: "u2", workspaceId: "w1", agentId: "a1" })).toBeNull()
  })

  it("shows nothing before the session or agent scope has resolved", () => {
    expect(bindConflictFor(notice, { userId: null, workspaceId: "w1", agentId: "a1" })).toBeNull()
    expect(bindConflictFor(notice, { userId: "u1", workspaceId: undefined, agentId: "a1" })).toBeNull()
    expect(bindConflictFor(null, { userId: "u1", workspaceId: "w1", agentId: "a1" })).toBeNull()
  })
})

describe("bind conflict store", () => {
  beforeEach(() => clearBindConflict())

  it("keeps the raised notice until it is cleared", () => {
    raiseBindConflict(
      { retainedSiteId: "s1", retainedName: "winner.example", retainedOrigin: "https://winner.example", rejectedLabel: "loser.example" },
      { userId: "u1", workspaceId: "w1", agentId: "a1" },
    )
    expect(readBindConflict()).toEqual(notice)
    clearBindConflict()
    expect(readBindConflict()).toBeNull()
  })

  it("notifies subscribers on raise and clear", () => {
    let calls = 0
    const unsubscribe = subscribeBindConflict(() => { calls++ })
    raiseBindConflict(
      { retainedSiteId: "s1", retainedName: "winner.example", retainedOrigin: "https://winner.example", rejectedLabel: "loser.example" },
      { userId: "u1", workspaceId: "w1", agentId: "a1" },
    )
    clearBindConflict()
    unsubscribe()
    clearBindConflict()
    expect(calls).toBe(2)
  })
})