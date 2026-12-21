import { describe, expect, it } from "vitest"
import { advanceWriteEpoch, readIsCurrent, scopedValue, signedAppsKeysState, withoutScope } from "./apps-keys-state"

describe("signed Apps & keys state", () => {
  it("loads while the signed agent read is pending", () => {
    expect(signedAppsKeysState({ agentLoading: true, hasScope: false, tokensLoaded: false }))
      .toEqual({ tokens: "loading", endpoint: "loading" })
  })

  it("is unavailable, not loading, in an empty signed workspace", () => {
    expect(signedAppsKeysState({ agentLoading: false, hasScope: false, tokensLoaded: false }))
      .toEqual({ tokens: "unavailable", endpoint: "unavailable" })
  })

  it("keeps the scoped MCP token lane working for an agent", () => {
    expect(signedAppsKeysState({ agentLoading: false, hasScope: true, tokensLoaded: false }))
      .toEqual({ tokens: "loading", endpoint: "ready" })
    expect(signedAppsKeysState({ agentLoading: false, hasScope: true, tokensLoaded: true }))
      .toEqual({ tokens: "ready", endpoint: "ready" })
  })

  it("reports a scoped token read error without hiding the endpoint", () => {
    expect(signedAppsKeysState({ agentLoading: false, hasScope: true, tokensLoaded: false, tokenError: "Access tokens could not be loaded." }))
      .toEqual({ tokens: "error", endpoint: "ready" })
  })
})

describe("scope-keyed Apps & keys state", () => {
  const work = "ws-work:agent-work"
  const other = "ws-other:agent-other"

  it("shows a read result, error or one-time token only under its own scope", () => {
    const entries = { [work]: "shown once" }
    expect(scopedValue(entries, work)).toBe("shown once")
    expect(scopedValue(entries, other)).toBeNull()
  })

  it("shows nothing before a result is recorded for the scope", () => {
    expect(scopedValue({}, work)).toBeNull()
  })

  it("keeps a completion with the scope that started it", () => {
    const completion = { [work]: ["row-from-work"] }
    expect(scopedValue(completion, work)).toEqual(["row-from-work"])
    expect(scopedValue(completion, other)).toBeNull()
  })

  it("clears one scope without dropping another scope's result", () => {
    const entries = { [work]: "shown once", [other]: "other result" }
    expect(withoutScope(entries, work)).toEqual({ [other]: "other result" })
    expect(withoutScope({}, work)).toEqual({})
  })
})

describe("write generations per signed scope", () => {
  const work = "ws-work:agent-work"
  const other = "ws-other:agent-other"

  it("bumps only the scope that writes, so another scope's read stays current", () => {
    let epochs = advanceWriteEpoch({}, work)
    epochs = advanceWriteEpoch(epochs, work)
    expect(epochs[work]).toBe(2)
    // A read for the other scope captured 0 and is still current.
    expect(readIsCurrent(epochs, other, 0)).toBe(true)
    // A work read captured before the writes is stale.
    expect(readIsCurrent(epochs, work, 1)).toBe(false)
    expect(readIsCurrent(epochs, work, 2)).toBe(true)
  })

  it("treats an unseen scope as generation zero", () => {
    expect(readIsCurrent({}, work, 0)).toBe(true)
    expect(readIsCurrent({}, work, 1)).toBe(false)
  })

  it("makes a refresh that started before a newer write stale", () => {
    const refreshStartedAt = 0
    const afterWrite = advanceWriteEpoch({}, work)
    expect(readIsCurrent(afterWrite, work, refreshStartedAt)).toBe(false)
    // A refresh issued after the write settles applies again.
    expect(readIsCurrent(afterWrite, work, afterWrite[work]!)).toBe(true)
  })
})