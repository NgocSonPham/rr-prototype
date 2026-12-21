import { afterEach, describe, expect, it } from "vitest"
import { readSelectedAgentId, rememberSelectedAgent } from "./website-agent-selection"

const target = globalThis as typeof globalThis & { window?: unknown }
const originalWindow = target.window

function useWindow(value: unknown) {
  Object.defineProperty(target, "window", { configurable: true, writable: true, value })
}

function clientFor(userId: string | null) {
  return {
    auth: {
      getSession: async () => ({ data: { session: userId ? { user: { id: userId } } : null } }),
    },
  }
}

afterEach(() => {
  if (originalWindow === undefined) Reflect.deleteProperty(target, "window")
  else useWindow(originalWindow)
})

describe("signed-user website agent selection (#245 R3)", () => {
  it("carries the chosen agent in memory when localStorage throws", async () => {
    useWindow({
      localStorage: {
        getItem() { throw new Error("storage blocked") },
        setItem() { throw new Error("storage blocked") },
      },
    })
    await rememberSelectedAgent(clientFor("user-a"), "ws-blocked", "agent-1")
    expect(readSelectedAgentId("ws-blocked", "user-a")).toBe("agent-1")
  })

  it("does not share a selection between two signed users of one workspace", async () => {
    useWindow({ localStorage: { getItem: () => null, setItem: () => {} } })
    await rememberSelectedAgent(clientFor("user-a"), "ws-shared", "agent-a")
    expect(readSelectedAgentId("ws-shared", "user-a")).toBe("agent-a")
    expect(readSelectedAgentId("ws-shared", "user-b")).toBeNull()
  })

  it("persists under a user-scoped key when storage works", async () => {
    const store = new Map<string, string>()
    useWindow({
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => void store.set(key, value),
      },
    })
    await rememberSelectedAgent(clientFor("user-a"), "ws-stored", "agent-2")
    expect([...store.entries()]).toEqual([["rr:website-agent:user-a:ws-stored", "agent-2"]])
  })

  it("keeps a workspace-only handoff when no signed user is available", async () => {
    useWindow({ localStorage: { getItem: () => null, setItem: () => {} } })
    await rememberSelectedAgent(clientFor(null), "ws-anon", "agent-3")
    expect(readSelectedAgentId("ws-anon", null)).toBe("agent-3")
  })
})