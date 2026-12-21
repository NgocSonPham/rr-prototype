"use client"

// The private Try session lives outside the page component. The app shell
// remounts its content when the viewport crosses 1280 px, and a lane also
// collapses the panel or moves between agent screens. None of those may lose
// the selected revision, transcript, draft, reading position or open state.

import * as React from "react"
import { IS_MOCK } from "@/lib/data/client"
import { demoVersion } from "@/lib/mock/website-portal"
import { qaRequest } from "@/lib/data/website-agent-qa"
import { QA_CHECKS, type QaCatalog, type QaCheck, type QaRun, type QaScope, type QaVersion } from "@/lib/website-agent/qa/types"

import { trySessionKey } from "./try-panel-width"
import { defaultTrySelection, readTryBookmark, sameTryVersion, writeTryBookmark, type TrySelection } from "./try-version"
export { TRY_PANEL, TRY_WIDTH_KEY, clampTryWidth, readTryWidth, trySessionKey, writeTryWidth } from "./try-panel-width"

export const TRY_CHECKS = Object.keys(QA_CHECKS) as QaCheck[]

type PendingTurn = { runId: string; turnId: string; question: string }

type Store = {
  catalog?: Pick<QaCatalog, "versions" | "canWrite">
  selection?: QaVersion
  run?: QaRun
  selectionReason?: TrySelection["reason"]
  pendingSelection?: QaVersion
  text: string
  error: string
  lookupError: string
  resumeError?: boolean
  revisionRejected?: boolean
  busy?: "send" | "save"
  checks: QaCheck[]
  /** null means "follow the latest turn"; a number is the reader's position. */
  scrollTop: number | null
  lastRequest: PendingTurn | null
  /** null follows the screen default; true/false is the person's explicit choice. */
  panel: boolean | null
}

function fresh(): Store {
  return {
    text: "", error: "", lookupError: "", checks: [...TRY_CHECKS],
    scrollTop: null, lastRequest: null, panel: null,
  }
}

const EMPTY = fresh()
const stores = new Map<string, Store>()
const listeners = new Map<string, Set<() => void>>()

function storeFor(key: string) {
  if (!key) return EMPTY
  let store = stores.get(key)
  if (!store) {
    store = fresh()
    stores.set(key, store)
  }
  return store
}

function patch(key: string, next: Partial<Store> | ((current: Store) => Partial<Store>)) {
  if (!key) return
  const current = storeFor(key)
  const values = typeof next === "function" ? next(current) : next
  stores.set(key, { ...current, ...values })
  listeners.get(key)?.forEach((listener) => listener())
}

function subscribe(key: string, listener: () => void) {
  let set = listeners.get(key)
  if (!set) {
    set = new Set()
    listeners.set(key, set)
  }
  set.add(listener)
  return () => {
    set.delete(listener)
    if (!set.size) listeners.delete(key)
  }
}

function stale(store: Store) {
  const version = store.selection
  return !!(version && store.catalog && (store.revisionRejected || !sameTryVersion(version, store.catalog.versions[version.target])))
}

function canCompose(store: Store) {
  return !!(store.catalog?.canWrite && store.selection && !store.lookupError && !store.resumeError
    && !store.pendingSelection && !stale(store) && (store.run?.turns.length ?? 0) < 20 && !store.run?.savedAt)
}

export function useTrySession(scope: QaScope | undefined, active: boolean, defaultOpen: boolean, userId?: string, signingIn = false) {
  const key = trySessionKey(scope, userId)
  const { workspaceId, agentId, widgetId } = scope ?? {}
  const [refresh, setRefresh] = React.useState(0)
  const subscribeKey = React.useCallback((listener: () => void) => subscribe(key, listener), [key])
  const read = React.useCallback(() => storeFor(key), [key])
  const store = React.useSyncExternalStore(subscribeKey, read, () => EMPTY)
  const open = store.panel ?? defaultOpen

  React.useEffect(() => {
    // A sample uses a separate local session. Live reads require a signed user.
    if (!active || !userId || !workspaceId || !agentId || !widgetId) return
    let stopped = false
    let pending = false
    const controller = new AbortController()
    const lookup = async () => {
      if (pending || stopped) return
      pending = true
      const before = storeFor(key)
      const bookmark = !before.catalog || before.resumeError ? readTryBookmark(key) : undefined
      const signal = IS_MOCK ? undefined : AbortSignal.any([controller.signal, AbortSignal.timeout(15000)])
      const reopen = !IS_MOCK && bookmark?.runId
        ? qaRequest<QaRun>({ workspaceId, agentId, widgetId }, "open", { runId: bookmark.runId }, signal).catch(() => null)
        : undefined
      try {
        const next = IS_MOCK
          ? { versions: { draft: demoVersion("draft"), live: demoVersion("live") }, canWrite: true }
          : await qaRequest<Pick<QaCatalog, "versions" | "canWrite">>({ workspaceId, agentId, widgetId }, "versions", {}, signal)
        if (stopped) return
        const restored = await reopen
        if (stopped) return
        const state = storeFor(key)
        const valid = bookmark && (!IS_MOCK || sameTryVersion(bookmark.version, next.versions[bookmark.version.target]))
        if (valid && state.selection === before.selection && state.selectionReason === before.selectionReason) {
          const run = restored && restored.id === bookmark.runId && sameTryVersion(restored.version, bookmark.version)
            ? restored : undefined
          patch(key, { catalog: next, lookupError: "", selection: bookmark.version, selectionReason: bookmark.reason,
            run, resumeError: !!bookmark.runId && !run })
        } else {
          patch(key, { catalog: next, lookupError: "" })
        }
      } catch (error) {
        if (!stopped) {
          patch(key, { lookupError: error instanceof Error ? error.message : "Versions unavailable." })
        }
      } finally {
        pending = false
      }
    }
    // Skip the discarded Strict Mode mount. Static fixtures never poll.
    queueMicrotask(() => void lookup())
    if (IS_MOCK) return () => { stopped = true }
    window.addEventListener("focus", lookup)
    const timer = window.setInterval(() => { if (!document.hidden) void lookup() }, 10_000)
    return () => {
      stopped = true
      controller.abort()
      window.removeEventListener("focus", lookup)
      window.clearInterval(timer)
    }
  }, [active, userId, workspaceId, agentId, widgetId, key, refresh])

  // Reopening a panel reuses its current catalog, even during a slow lookup.
  React.useEffect(() => {
    if (!active || !open || !key || !store.catalog || store.selection || store.lookupError) return
    const chosen = defaultTrySelection(store.catalog.versions)
    if (!chosen) return
    writeTryBookmark(key, chosen)
    patch(key, { selection: chosen.version, selectionReason: chosen.reason })
  }, [active, open, key, store.catalog, store.selection, store.lookupError])

  function start(version: QaVersion) {
    const chosen: TrySelection = { version, reason: "explicit" }
    writeTryBookmark(key, chosen)
    patch(key, {
      selection: version, selectionReason: chosen.reason, pendingSelection: undefined, run: undefined, error: "", text: "",
      panel: true, revisionRejected: false, resumeError: false,
      checks: [...TRY_CHECKS], lastRequest: null, scrollTop: null,
    })
  }

  function requestSelection(version: QaVersion, newRun = false) {
    const state = storeFor(key)
    if (!key || state.busy || state.lookupError || !sameTryVersion(version, state.catalog?.versions[version.target])) return
    if (!newRun && sameTryVersion(state.selection, version)) {
      if (state.resumeError) return
      const chosen: TrySelection = { version, reason: "explicit" }
      writeTryBookmark(key, { ...chosen, runId: state.run?.id })
      patch(key, { selection: version, selectionReason: chosen.reason, panel: true, pendingSelection: undefined })
    } else if ((!state.run?.savedAt && state.run) || state.text || state.lastRequest) {
      patch(key, { panel: true, pendingSelection: version })
    } else {
      start(version)
    }
  }

  function confirmSelection() {
    const state = storeFor(key)
    const version = state.pendingSelection
    if (version && !state.busy && !state.lookupError && sameTryVersion(version, state.catalog?.versions[version.target])) start(version)
  }

  const { selection } = store
  const compose = canCompose(store)

  return {
    ...store,
    lookupError: scope && !userId && !signingIn ? "Sign in again to use Practice chat." : store.lookupError,
    current: selection && store.catalog?.versions[selection.target],
    stale: stale(store),
    full: (store.run?.turns.length ?? 0) >= 20,
    canCompose: compose,
    canSend: compose && !store.busy,
    setPanel: (panel: boolean | null) => patch(key, { panel }),
    requestSelection, confirmSelection,
    cancelSelection: () => patch(key, { pendingSelection: undefined }),
    retryVersions: () => setRefresh((value) => value + 1),
  }
}

export type TrySession = ReturnType<typeof useTrySession>
