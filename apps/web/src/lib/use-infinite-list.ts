"use client"

// Infinite lists (owner 12/2026: "infinite load-more applies to every place
// that loads data"). Two hooks with one result shape, `InfiniteControl`, that
// `<LoadMore>` (components/ui/load-more.tsx) renders at the end of the list:
//
// - `useInfiniteList` reads pages from the server, by cursor or offset:
//     const chats = useInfiniteList({
//       key: JSON.stringify([workspaceId, filters]),      // a new key starts again at page one
//       fetchPage: (cursor, signal) => readPage(cursor, signal), // → { items, next }; no `next`: the end
//     })
//     chats.items · chats.loading (first page) · chats.refresh() (re-read page one, keep the rest)
//     chats.reload() (start again) · <LoadMore list={chats.control} />
// - `useInfiniteSlice` shows a list you already hold, one page at a time:
//     const { count, control } = useInfiniteSlice(found.length, { key: query })
//     found.slice(0, count) · <LoadMore list={control} />
//
// The pure state changes below are unit-tested (use-infinite-list.test.ts).

import * as React from "react"

/** What `<LoadMore>` needs. `more`: another page can load; `end`: everything is shown. */
export type InfiniteControl = {
  status: "more" | "loading" | "error" | "end"
  error?: string
  /** Items shown so far (LoadMore stays out of the way of empty and first-load states). */
  count: number
  /** Pages shown so far. */
  pages: number
  loadMore: () => void
  retry: () => void
}

export type InfinitePage<T, C> = { items: T[]; next?: C | null }

type Mode = "first" | "more" | "refresh"

export type InfiniteState<T extends { id: string }, C, P extends InfinitePage<T, C>> = {
  key: string
  items: T[]
  next?: C
  /** The first page arrived (items may still be empty). */
  loaded: boolean
  done: boolean
  pages: number
  pending: Mode | null
  /** Which request failed, so Retry repeats it. */
  failed?: { mode: Mode; error: string }
  /** The most recent page, for anything else the server sends with it (totals, rights). */
  last?: P
}

export type InfiniteAction<T extends { id: string }, C, P extends InfinitePage<T, C>> =
  | { type: "start"; key: string; mode: Mode }
  | { type: "page"; key: string; mode: Mode; page: P }
  | { type: "fail"; key: string; mode: Mode; error: string }

export function initialInfinite<T extends { id: string }, C, P extends InfinitePage<T, C>>(key: string): InfiniteState<T, C, P> {
  return { key, items: [], loaded: false, done: false, pages: 0, pending: null }
}

/** Page one again: fresh items first, then what was loaded past them (without repeats). */
export function mergeRefresh<T extends { id: string }>(old: readonly T[], fresh: readonly T[]): T[] {
  const seen = new Set(fresh.map((item) => item.id))
  return [...fresh, ...old.slice(fresh.length).filter((item) => !seen.has(item.id))]
}

/** The next page after the loaded ones; an item that moved down a page shows once. */
export function appendPage<T extends { id: string }>(old: readonly T[], page: readonly T[]): T[] {
  const seen = new Set(old.map((item) => item.id))
  return [...old, ...page.filter((item) => !seen.has(item.id))]
}

export function infiniteReducer<T extends { id: string }, C, P extends InfinitePage<T, C>>(
  state: InfiniteState<T, C, P>, action: InfiniteAction<T, C, P>,
): InfiniteState<T, C, P> {
  // A new key starts from nothing; answers for an old key are dropped.
  const base = state.key === action.key ? state : initialInfinite<T, C, P>(action.key)
  if (action.type !== "start" && state.key !== action.key) return state
  switch (action.type) {
    case "start":
      if (action.mode === "first") return { ...initialInfinite<T, C, P>(action.key), pending: "first" }
      return { ...base, pending: action.mode, failed: action.mode === "more" ? undefined : base.failed }
    case "fail":
      return { ...base, pending: null, failed: { mode: action.mode, error: action.error } }
    case "page": {
      const { page, mode } = action
      const next = page.next ?? undefined
      if (mode === "more") {
        return { ...base, items: appendPage(base.items, page.items), next, done: next === undefined, pages: base.pages + 1, pending: null, failed: undefined, last: page }
      }
      if (mode === "refresh" && base.pages > 1) {
        // Keep the pages past the first and where they end.
        return { ...base, items: mergeRefresh(base.items, page.items), pending: null, failed: undefined, last: page }
      }
      return { ...base, items: [...page.items], next, done: next === undefined, loaded: true, pages: 1, pending: null, failed: undefined, last: page }
    }
  }
}

/** What the state means for `<LoadMore>`. */
export function infiniteStatus(state: Pick<InfiniteState<{ id: string }, unknown, InfinitePage<{ id: string }, unknown>>, "pending" | "failed" | "done">): InfiniteControl["status"] {
  if (state.pending === "first" || state.pending === "more") return "loading"
  if (state.failed && state.failed.mode !== "refresh") return "error"
  return state.done ? "end" : "more"
}

export function useInfiniteList<T extends { id: string }, C, P extends InfinitePage<T, C> = InfinitePage<T, C>>({ key, enabled = true, fetchPage, errorMessage = "This list could not be loaded." }: {
  /** Everything the pages depend on. When it changes the list starts again at page one. */
  key: string
  enabled?: boolean
  /** Reads one page: no cursor for page one. Reject (or throw) to show the error with Retry. */
  fetchPage: (cursor: C | undefined, signal: AbortSignal) => Promise<P>
  /** Shown when a page fails and the error has no message of its own. */
  errorMessage?: string
}) {
  const [stored, dispatch] = React.useReducer(infiniteReducer<T, C, P>, key, initialInfinite<T, C, P>)
  const state = stored.key === key ? stored : initialInfinite<T, C, P>(key)
  const fetchRef = React.useRef(fetchPage)
  const stateRef = React.useRef(state)
  const request = React.useRef<{ controller: AbortController; mode: Mode } | null>(null)
  React.useLayoutEffect(() => {
    fetchRef.current = fetchPage
    stateRef.current = state
  })

  const run = React.useCallback((mode: Mode) => {
    const current = stateRef.current
    request.current?.controller.abort()
    const controller = new AbortController()
    request.current = { controller, mode }
    dispatch({ type: "start", key, mode })
    void Promise.resolve()
      .then(() => fetchRef.current(mode === "more" ? current.next : undefined, controller.signal))
      .then(
        (page) => { if (!controller.signal.aborted) dispatch({ type: "page", key, mode, page }) },
        (failure: unknown) => {
          if (controller.signal.aborted) return
          const error = failure instanceof Error && failure.message ? failure.message : errorMessage
          dispatch({ type: "fail", key, mode, error })
        },
      )
      .finally(() => { if (request.current?.controller === controller) request.current = null })
  }, [key, errorMessage])

  React.useEffect(() => {
    if (!enabled) return
    run("first")
    return () => { request.current?.controller.abort(); request.current = null }
  }, [enabled, run])

  const loadMore = React.useCallback(() => {
    const current = stateRef.current
    if (!enabled || !current.loaded || current.done || current.failed?.mode === "more") return
    if (request.current && request.current.mode !== "refresh") return
    run("more")
  }, [enabled, run])

  const retry = React.useCallback(() => {
    const current = stateRef.current
    run(current.failed?.mode === "more" ? "more" : current.loaded ? "refresh" : "first")
  }, [run])

  /** Re-read page one (polling, after a change) and keep the pages past it. Skipped while another page loads. */
  const refresh = React.useCallback(() => {
    if (!enabled || request.current) return
    run(stateRef.current.loaded ? "refresh" : "first")
  }, [enabled, run])

  const reload = React.useCallback(() => { if (enabled) run("first") }, [enabled, run])

  const status = infiniteStatus(state)
  const control = React.useMemo<InfiniteControl>(() => ({
    status, error: state.failed?.error, count: state.items.length, pages: state.pages, loadMore, retry,
  }), [status, state.failed?.error, state.items.length, state.pages, loadMore, retry])

  return {
    items: state.items,
    /** The first page has not arrived yet. */
    loading: enabled && !state.loaded,
    /** The most recent page as the server sent it. */
    last: state.last,
    /** Page one or a refresh failed (a failed next page shows in `<LoadMore>`). */
    error: state.failed && state.failed.mode !== "more" ? state.failed.error : undefined,
    refresh,
    reload,
    control,
  }
}

export const SLICE_PAGE_SIZE = 30

/** How many of `total` to show after `pages` pages, at least `minimum` (e.g. to keep the open item in view). */
export function sliceCount(pages: number, pageSize: number, total: number, minimum = 0): number {
  return Math.min(total, Math.max(pages * pageSize, minimum))
}

/** Shows a list you hold one page at a time; a new `key` (search, filter) starts again at page one. */
export function useInfiniteSlice(total: number, { key = "", pageSize = SLICE_PAGE_SIZE, minimum = 0 }: { key?: string; pageSize?: number; minimum?: number } = {}) {
  const [paged, setPaged] = React.useState({ key, pages: 1 })
  const pages = paged.key === key ? paged.pages : 1
  const count = sliceCount(pages, pageSize, total, minimum)
  const done = count >= total
  const loadMore = React.useCallback(() => {
    setPaged((current) => ({ key, pages: (current.key === key ? current.pages : 1) + 1 }))
  }, [key])
  const control = React.useMemo<InfiniteControl>(() => ({
    status: done ? "end" : "more", count, pages: Math.ceil(count / pageSize), loadMore, retry: loadMore,
  }), [done, count, pageSize, loadMore])
  return { count, control }
}
