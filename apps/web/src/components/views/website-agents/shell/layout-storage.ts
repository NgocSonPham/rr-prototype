/**
 * Saved column sizes for a WorkspaceLayout, one entry per screen. Sizes are
 * percentages of the layout (what react-resizable-panels reports); collapsed
 * lists the side columns the person folded away. Reads are defensive: a bad or
 * stale entry (other columns, broken JSON, no storage) is ignored.
 */
export type SavedLayout = {
  sizes: Record<string, number>
  collapsed: string[]
}

export type LayoutStore = Pick<Storage, "getItem" | "setItem">

export const LAYOUT_KEY_PREFIX = "rr.wa.layout."

export function layoutKey(screen: string) {
  return `${LAYOUT_KEY_PREFIX}${screen}`
}

function storage(): LayoutStore | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage
  } catch {
    return null
  }
}

/** The saved layout for these columns, or null when there is none to trust. */
export function readLayout(screen: string, columnIds: string[], store = storage()): SavedLayout | null {
  if (!store) return null
  let value: unknown
  try {
    // Reading can throw too (storage disabled), as can bad JSON.
    value = JSON.parse(store.getItem(layoutKey(screen)) ?? "null")
  } catch {
    return null
  }
  if (!value || typeof value !== "object") return null
  const { sizes, collapsed } = value as Partial<SavedLayout>
  if (!sizes || typeof sizes !== "object") return null
  const ids = Object.keys(sizes)
  // A layout saved for another set of columns would put sizes on the wrong panels.
  if (ids.length !== columnIds.length || !columnIds.every((id) => ids.includes(id))) return null
  const values = columnIds.map((id) => sizes[id])
  if (!values.every((size) => typeof size === "number" && Number.isFinite(size) && size >= 0 && size <= 100)) return null
  const total = values.reduce((sum, size) => sum + size, 0)
  if (Math.abs(total - 100) > 1) return null
  return {
    sizes: Object.fromEntries(columnIds.map((id) => [id, sizes[id]])),
    collapsed: Array.isArray(collapsed) ? collapsed.filter((id): id is string => columnIds.includes(id)) : [],
  }
}

export function writeLayout(screen: string, layout: SavedLayout, store = storage()) {
  try {
    store?.setItem(layoutKey(screen), JSON.stringify(layout))
  } catch {
    // Private mode or a full quota: the layout holds for this page only.
  }
}

