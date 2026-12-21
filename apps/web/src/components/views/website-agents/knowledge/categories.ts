"use client"

// Knowledge categories: read and changed with the signed-in member's client
// (RLS: members read; owner, admin and Editor write). Filing an item runs
// set_knowledge_category(), which files every revision of the item at once.
// Organisation only: nothing here touches the draft or needs publishing.

import * as React from "react"
import { getClient, IS_MOCK } from "@/lib/data/client"
import type { KnowledgeScope } from "./api"
import { cleanCategoryName, sortCategories, type KnowledgeCategory } from "./logic"

function client() {
  const value = getClient()
  if (!value) throw new Error("Sign in again to change categories.")
  return value
}

function failure(error: { code?: string } | null, fallback: string): Error {
  if (error?.code === "23505") return new Error("There is already a category with that name.")
  if (error?.code === "42501") return new Error("Your project role can read knowledge but not change it.")
  return new Error(fallback)
}

export const categoriesApi = {
  async list({ workspaceId, agentId }: KnowledgeScope): Promise<KnowledgeCategory[]> {
    if (IS_MOCK) return []
    const { data, error } = await client().from("knowledge_categories").select("id, name, position")
      .eq("workspace_id", workspaceId).eq("agent_id", agentId).order("position").order("created_at")
    if (error) throw failure(error, "The categories could not be loaded.")
    return data
  },
  async create({ workspaceId, agentId }: KnowledgeScope, name: string, position: number): Promise<KnowledgeCategory> {
    const { data, error } = await client().from("knowledge_categories")
      .insert({ workspace_id: workspaceId, agent_id: agentId, name: cleanCategoryName(name), position })
      .select("id, name, position").single()
    if (error || !data) throw failure(error, "The category could not be added.")
    return data
  },
  async rename(id: string, name: string) {
    const { error, count } = await client().from("knowledge_categories").update({ name: cleanCategoryName(name) }, { count: "exact" }).eq("id", id)
    if (error || !count) throw failure(error ?? { code: "42501" }, "The category could not be renamed.")
  },
  async reorder(categories: readonly KnowledgeCategory[]) {
    const results = await Promise.all(categories.map((category) =>
      client().from("knowledge_categories").update({ position: category.position }).eq("id", category.id)))
    const bad = results.find((result) => result.error)
    if (bad) throw failure(bad.error, "The new order could not be saved.")
  },
  async remove(id: string) {
    const { error, count } = await client().from("knowledge_categories").delete({ count: "exact" }).eq("id", id)
    if (error || !count) throw failure(error ?? { code: "42501" }, "The category could not be deleted.")
  },
  async file({ workspaceId, agentId }: KnowledgeScope, itemId: string, categoryId: string | null) {
    const { error } = await client().rpc("set_knowledge_category", {
      p_workspace_id: workspaceId, p_agent_id: agentId, p_item_id: itemId, p_category_id: categoryId,
    })
    if (error) throw failure(error, "The item could not be moved to that category.")
  },
}

export type CategoriesData = {
  categories: KnowledgeCategory[]
  /** Ids that exist (an item of a deleted category reads as uncategorized). */
  known: ReadonlySet<string>
  error: string | null
  reload: () => Promise<void>
  create: (name: string) => Promise<KnowledgeCategory>
  rename: (id: string, name: string) => Promise<void>
  reorder: (next: KnowledgeCategory[]) => Promise<void>
  remove: (id: string) => Promise<void>
}

/** The assistant's categories, in order, with optimistic changes. `scope` must be stable. */
export function useCategories(scope: KnowledgeScope): CategoriesData {
  const [categories, setCategories] = React.useState<KnowledgeCategory[]>([])
  const [error, setError] = React.useState<string | null>(null)
  const reload = React.useCallback(() => categoriesApi.list(scope).then(
    (next) => { setError(null); setCategories(sortCategories(next)) },
    (failed: Error) => setError(failed.message),
  ), [scope])
  React.useEffect(() => { void reload() }, [reload])
  const known = React.useMemo(() => new Set(categories.map((category) => category.id)), [categories])
  return {
    categories, known, error, reload,
    create: async (name) => {
      const created = await categoriesApi.create(scope, name, categories.length ? Math.max(...categories.map((c) => c.position)) + 1 : 0)
      setCategories((current) => sortCategories([...current, created]))
      return created
    },
    rename: async (id, name) => {
      await categoriesApi.rename(id, name)
      setCategories((current) => current.map((category) => category.id === id ? { ...category, name: cleanCategoryName(name) } : category))
    },
    reorder: async (next) => {
      const before = categories
      setCategories(next)
      try {
        await categoriesApi.reorder(next)
      } catch (failed) {
        setCategories(before)
        throw failed
      }
    },
    remove: async (id) => {
      await categoriesApi.remove(id)
      setCategories((current) => current.filter((category) => category.id !== id))
    },
  }
}
