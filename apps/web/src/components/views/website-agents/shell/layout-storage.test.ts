import { describe, expect, it } from "vitest"
import { layoutKey, readLayout, writeLayout, type LayoutStore } from "./layout-storage"

function memory(initial: Record<string, string> = {}): LayoutStore & { data: Record<string, string> } {
  const data = { ...initial }
  return { data, getItem: (key) => data[key] ?? null, setItem: (key, value) => { data[key] = value } }
}

const columns = ["list", "editor", "chat"]

describe("WorkspaceLayout persistence", () => {
  it("saves per screen and reads the same layout back", () => {
    const store = memory()
    writeLayout("knowledge", { sizes: { list: 25, editor: 45, chat: 30 }, collapsed: ["chat"] }, store)
    expect(Object.keys(store.data)).toEqual([layoutKey("knowledge")])
    expect(readLayout("knowledge", columns, store)).toEqual({ sizes: { list: 25, editor: 45, chat: 30 }, collapsed: ["chat"] })
    expect(readLayout("inbox", columns, store)).toBeNull()
  })

  it("ignores a layout saved for other columns", () => {
    const store = memory()
    writeLayout("knowledge", { sizes: { list: 40, editor: 60 }, collapsed: [] }, store)
    expect(readLayout("knowledge", columns, store)).toBeNull()
  })

  it("ignores broken or out-of-range entries", () => {
    expect(readLayout("x", columns, memory({ [layoutKey("x")]: "{not json" }))).toBeNull()
    expect(readLayout("x", columns, memory({ [layoutKey("x")]: JSON.stringify({ sizes: { list: 90, editor: 90, chat: 20 } }) }))).toBeNull()
    expect(readLayout("x", columns, memory({ [layoutKey("x")]: JSON.stringify({ sizes: { list: "a", editor: 50, chat: 50 } }) }))).toBeNull()
    expect(readLayout("x", columns, null)).toBeNull()
  })

  it("drops folded ids that are not columns", () => {
    const store = memory({ [layoutKey("x")]: JSON.stringify({ sizes: { list: 30, editor: 40, chat: 30 }, collapsed: ["chat", "gone", 3] }) })
    expect(readLayout("x", columns, store)?.collapsed).toEqual(["chat"])
  })

  it("survives storage that throws", () => {
    const broken: LayoutStore = { getItem: () => { throw new Error("denied") }, setItem: () => { throw new Error("quota") } }
    expect(() => writeLayout("x", { sizes: { a: 100 }, collapsed: [] }, broken)).not.toThrow()
    expect(readLayout("x", ["a"], broken)).toBeNull()
  })

})
