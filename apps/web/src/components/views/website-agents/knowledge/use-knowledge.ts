"use client"

// The Knowledge tab's data: the draft's items with optimistic edits. Writes
// run one at a time, each with the revision the previous one returned, so
// quick edits never conflict with each other. A 409 replaces the list with
// the server's state and rethrows, so the editor can keep the person's text.

import * as React from "react"
import { refreshWebsiteAgent } from "@/lib/data/website-agents"
import type { KnowledgeInput, KnowledgeItem, KnowledgeState } from "@/lib/website-agent/knowledge/types"
import { KnowledgeRequestError, knowledgeApi, type KnowledgeScope, type WriteResult } from "./api"
import { categoriesApi } from "./categories"
import { deletedItem, editedItem, pendingItem, upsertItem } from "./logic"

export type KnowledgeData = {
  state: KnowledgeState | null
  loading: boolean
  error: string | null
  reload: () => Promise<void>
  create: (input: KnowledgeInput, pendingId: string) => Promise<KnowledgeItem>
  update: (id: string, input: KnowledgeInput) => Promise<WriteResult>
  remove: (id: string) => Promise<void>
  restore: (id: string) => Promise<void>
  /** File an item under a category (null: none). Organisation only: no draft change. */
  file: (id: string, categoryId: string | null) => Promise<void>
  /** A category was deleted: its items read as uncategorized. */
  uncategorize: (categoryId: string) => void
  /** Replace the list after an import was added. */
  replace: (state: KnowledgeState) => void
  revision: () => string | null
}

let refreshTimer: ReturnType<typeof setTimeout> | undefined
/** The header's "N unpublished changes" follows the draft, a moment after the last write. */
function refreshHeader() {
  clearTimeout(refreshTimer)
  refreshTimer = setTimeout(() => void refreshWebsiteAgent(), 1200)
}

/** `scope` must be stable for the hook's life (remount for another agent). */
export function useKnowledge(scope: KnowledgeScope): KnowledgeData {
  const [state, setState] = React.useState<KnowledgeState | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const revision = React.useRef<string | null>(null)
  const chain = React.useRef<Promise<unknown>>(Promise.resolve())

  const replace = React.useCallback((next: KnowledgeState) => {
    revision.current = next.revision
    setState(next)
  }, [])

  const load = React.useCallback(() => knowledgeApi.list(scope).then(
    (next) => { setError(null); replace(next) },
    (failure) => setError(failure instanceof Error ? failure.message : "The knowledge could not be loaded."),
  ).finally(() => setLoading(false)), [scope, replace])

  React.useEffect(() => { void load() }, [load])

  const patch = (fn: (items: KnowledgeItem[]) => KnowledgeItem[]) =>
    setState((current) => current && { ...current, items: fn(current.items) })

  /** Run writes one after another; each uses the latest revision. */
  const enqueue = React.useCallback(<T,>(write: (scope: KnowledgeScope, revision: string) => Promise<T>): Promise<T> => {
    const run = chain.current.then(async () => {
      if (!revision.current) throw new KnowledgeRequestError("knowledge_failed", "The knowledge is still loading.", 0)
      try {
        return await write(scope, revision.current)
      } catch (failure) {
        if (failure instanceof KnowledgeRequestError && failure.state) replace(failure.state)
        throw failure
      }
    })
    chain.current = run.catch(() => {})
    return run
  }, [scope, replace])

  const settle = (result: WriteResult, id: string, fallback?: KnowledgeItem | null) => {
    revision.current = result.revision
    setState((current) => current && {
      ...current, revision: result.revision, draft: result.draft, counts: result.counts,
      items: upsertItem(current.items, id, result.item ?? fallback ?? null),
    })
    if (result.changed) refreshHeader()
  }

  const find = (id: string) => state?.items.find((item) => item.id === id)

  return {
    state, loading, error, reload: load, replace,
    revision: () => revision.current,
    create: async (input, pendingId) => {
      patch((items) => upsertItem(items, pendingId, pendingItem(pendingId, input)))
      try {
        const result = await enqueue((s, r) => knowledgeApi.create(s, r, input))
        settle(result, pendingId)
        if (!result.item) throw new KnowledgeRequestError("knowledge_failed", "The item could not be added. Try again.", 0)
        return result.item
      } catch (failure) {
        patch((items) => upsertItem(items, pendingId, null))
        throw failure
      }
    },
    update: async (id, input) => {
      const before = find(id)
      if (before) patch((items) => upsertItem(items, id, editedItem(before, input)))
      const result = await enqueue((s, r) => knowledgeApi.update(s, r, id, input))
      settle(result, id)
      return result
    },
    remove: async (id) => {
      const before = find(id)
      if (!before) return
      patch((items) => upsertItem(items, id, deletedItem(before)))
      try {
        const result = await enqueue((s, r) => knowledgeApi.remove(s, r, id))
        settle(result, id)
      } catch (failure) {
        if (!(failure instanceof KnowledgeRequestError && failure.state)) patch((items) => upsertItem(items, id, before))
        throw failure
      }
    },
    restore: async (id) => {
      const result = await enqueue((s, r) => knowledgeApi.restore(s, r, id))
      settle(result, id)
    },
    file: async (id, categoryId) => {
      const before = find(id)?.category_id ?? null
      const move = (to: string | null) => patch((items) => items.map((item) => item.id === id ? { ...item, category_id: to } : item))
      move(categoryId)
      try {
        await categoriesApi.file(scope, id, categoryId)
      } catch (failure) {
        move(before)
        throw failure
      }
    },
    uncategorize: (categoryId) => patch((items) => items.map((item) => item.category_id === categoryId ? { ...item, category_id: null } : item)),
  }
}
