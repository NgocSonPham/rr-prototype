import { describe, expect, it } from "vitest"
import {
  appendPage, infiniteReducer, infiniteStatus, initialInfinite, mergeRefresh, sliceCount,
  type InfinitePage, type InfiniteState,
} from "./use-infinite-list"

type Item = { id: string }
type State = InfiniteState<Item, number, InfinitePage<Item, number>>
const items = (...ids: string[]) => ids.map((id) => ({ id }))
const ids = (state: State) => state.items.map((item) => item.id)
const reduce = (state: State, ...actions: Parameters<typeof infiniteReducer<Item, number, InfinitePage<Item, number>>>[1][]) =>
  actions.reduce((current, action) => infiniteReducer(current, action), state)

describe("infinite list state", () => {
  const start = initialInfinite<Item, number, InfinitePage<Item, number>>("k")

  it("loads page one, then more, then reaches the end", () => {
    let state = reduce(start, { type: "start", key: "k", mode: "first" })
    expect(infiniteStatus(state)).toBe("loading")
    state = reduce(state, { type: "page", key: "k", mode: "first", page: { items: items("a", "b"), next: 2 } })
    expect(ids(state)).toEqual(["a", "b"])
    expect(state).toMatchObject({ loaded: true, pages: 1, next: 2, done: false })
    expect(infiniteStatus(state)).toBe("more")
    state = reduce(state, { type: "start", key: "k", mode: "more" }, { type: "page", key: "k", mode: "more", page: { items: items("b", "c") } })
    expect(ids(state)).toEqual(["a", "b", "c"])
    expect(state).toMatchObject({ pages: 2, done: true })
    expect(infiniteStatus(state)).toBe("end")
  })

  it("keeps the loaded rows when a page fails, and retries that page", () => {
    let state = reduce(start, { type: "page", key: "k", mode: "first", page: { items: items("a"), next: 1 } })
    state = reduce(state, { type: "start", key: "k", mode: "more" }, { type: "fail", key: "k", mode: "more", error: "Offline" })
    expect(ids(state)).toEqual(["a"])
    expect(infiniteStatus(state)).toBe("error")
    expect(state.failed).toEqual({ mode: "more", error: "Offline" })
    state = reduce(state, { type: "start", key: "k", mode: "more" })
    expect(state.failed).toBeUndefined()
    expect(infiniteStatus(state)).toBe("loading")
  })

  it("a failed background refresh does not block loading more", () => {
    let state = reduce(start, { type: "page", key: "k", mode: "first", page: { items: items("a"), next: 1 } })
    state = reduce(state, { type: "start", key: "k", mode: "refresh" }, { type: "fail", key: "k", mode: "refresh", error: "x" })
    expect(infiniteStatus(state)).toBe("more")
  })

  it("drops answers for an old key and starts over for a new one", () => {
    const state = reduce(start, { type: "page", key: "k", mode: "first", page: { items: items("a"), next: 1 } })
    expect(reduce(state, { type: "page", key: "old", mode: "more", page: { items: items("z") } })).toBe(state)
    const fresh = reduce(state, { type: "start", key: "new", mode: "first" })
    expect(fresh).toMatchObject({ key: "new", items: [], loaded: false, pending: "first" })
  })

  it("refreshing page one keeps the pages past it", () => {
    let state = reduce(start,
      { type: "page", key: "k", mode: "first", page: { items: items("a", "b"), next: 2 } },
      { type: "page", key: "k", mode: "more", page: { items: items("c", "d"), next: 4 } })
    // "d" got a new message and moved to the top; "a" left the filter.
    state = reduce(state, { type: "page", key: "k", mode: "refresh", page: { items: items("d", "b"), next: 2 } })
    expect(ids(state)).toEqual(["d", "b", "c"])
    expect(state).toMatchObject({ pages: 2, next: 4, done: false })
  })

  it("refreshing a single page replaces it, its cursor and the end", () => {
    let state = reduce(start, { type: "page", key: "k", mode: "first", page: { items: items("a") } })
    state = reduce(state, { type: "page", key: "k", mode: "refresh", page: { items: items("n", "a"), next: 9 } })
    expect(ids(state)).toEqual(["n", "a"])
    expect(state).toMatchObject({ next: 9, done: false, pages: 1 })
  })
})

describe("merging pages", () => {
  it("appendPage skips rows already shown", () => {
    expect(appendPage(items("a", "b"), items("b", "c")).map((i) => i.id)).toEqual(["a", "b", "c"])
  })
  it("mergeRefresh puts fresh rows first and keeps older rows past them once", () => {
    expect(mergeRefresh(items("a", "b", "c"), items("c", "a")).map((i) => i.id)).toEqual(["c", "a"])
    expect(mergeRefresh(items("a", "b", "c", "d"), items("x", "a")).map((i) => i.id)).toEqual(["x", "a", "c", "d"])
  })
})

describe("sliceCount", () => {
  it("shows whole pages, never more than there are, and at least the minimum", () => {
    expect(sliceCount(1, 30, 100)).toBe(30)
    expect(sliceCount(4, 30, 100)).toBe(100)
    expect(sliceCount(1, 30, 10)).toBe(10)
    expect(sliceCount(1, 30, 100, 57)).toBe(57)
  })
})
