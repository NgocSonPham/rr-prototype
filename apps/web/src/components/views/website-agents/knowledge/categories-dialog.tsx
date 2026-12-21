"use client"

// "Manage categories" (from the list's header menu): add, rename, reorder
// (up/down) and delete. Deleting asks first and says how many items move to
// Uncategorized. Categories only organise the list: changes apply at once and
// never touch the draft or need publishing.

import * as React from "react"
import { ArrowDownIcon, ArrowUpIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { cn } from "@/lib/utils"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import type { CategoriesData } from "./categories"
import { CATEGORY_NAME_MAX, categoryNameProblem, moveCategory } from "./logic"

const ICON_BTN = "grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary disabled:pointer-events-none disabled:opacity-30"
const INPUT = "h-9 min-w-0 flex-1 rounded-lg border bg-card px-2.5 text-[13.5px] outline-none focus:border-primary"
const SMALL_BTN = "h-9 shrink-0 rounded-lg px-3 text-[13px] font-medium focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50"

export function CategoriesDialog({ data, counts, canWrite, onClose, onDeleted }: {
  data: CategoriesData
  /** Items per category id, for "N items move to Uncategorized". */
  counts: ReadonlyMap<string, number>
  canWrite: boolean
  onClose: () => void
  onDeleted: (id: string) => void
}) {
  const [editing, setEditing] = React.useState<{ id: string; name: string } | null>(null)
  const [confirming, setConfirming] = React.useState<string | null>(null)
  const [draft, setDraft] = React.useState("")
  const [error, setError] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const list = data.categories

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError("")
    try {
      await action()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "That did not work. Try again.")
    } finally {
      setBusy(false)
    }
  }

  const add = () => {
    const problem = categoryNameProblem(draft, list)
    if (problem) { setError(problem); return }
    void run(async () => { await data.create(draft); setDraft("") })
  }
  const rename = () => {
    if (!editing) return
    const problem = categoryNameProblem(editing.name, list, editing.id)
    if (problem) { setError(problem); return }
    void run(async () => { await data.rename(editing.id, editing.name); setEditing(null) })
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="flex max-h-[min(640px,calc(100dvh-2rem))] flex-col gap-0 overflow-hidden rounded-2xl bg-card p-0 sm:max-w-[460px]">
        <div className="shrink-0 border-b px-5 pt-5 pb-4 pr-12">
          <DialogTitle className="text-[17px] font-semibold">Categories</DialogTitle>
          <DialogDescription className="mt-1 text-[13px] text-muted-foreground">
            Categories only organise this list. Changes apply right away; they don&apos;t change the assistant&apos;s answers and don&apos;t need publishing.
          </DialogDescription>
        </div>

        <ul className="m-0 min-h-0 flex-1 list-none overflow-y-auto p-2 [scrollbar-width:thin]" aria-label="Categories">
          {list.length === 0 && <li className="px-3 py-4 text-[13.5px] text-muted-foreground">No categories yet. Add the first one below.</li>}
          {list.map((category, index) => {
            const items = counts.get(category.id) ?? 0
            if (confirming === category.id) {
              return (
                <li key={category.id} role="alert" className="m-1 flex flex-col gap-2 rounded-xl border border-[#F1C9C9] bg-danger-soft/40 px-3 py-2.5 text-[13.5px]">
                  <span>Delete “{category.name}”? {items ? `${items} ${items === 1 ? "item moves" : "items move"} to Uncategorized.` : "No items are in it."}</span>
                  <span className="flex gap-2">
                    <button type="button" disabled={busy} className={cn(SMALL_BTN, "bg-destructive text-white hover:bg-destructive/90")}
                      onClick={() => void run(async () => { await data.remove(category.id); onDeleted(category.id); setConfirming(null) })}>Delete</button>
                    <button type="button" className={cn(SMALL_BTN, "border bg-card hover:bg-accent")} onClick={() => setConfirming(null)}>Cancel</button>
                  </span>
                </li>
              )
            }
            return (
              <li key={category.id} className="flex min-h-11 items-center gap-1 rounded-lg px-2 hover:bg-accent/40">
                {editing?.id === category.id ? (
                  <form className="flex min-w-0 flex-1 items-center gap-1.5" onSubmit={(event) => { event.preventDefault(); rename() }}>
                    <input autoFocus value={editing.name} maxLength={CATEGORY_NAME_MAX} aria-label={`New name for ${category.name}`}
                      onChange={(event) => { setEditing({ id: category.id, name: event.target.value }); setError("") }}
                      onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setEditing(null) } }}
                      className={INPUT} />
                    <button type="submit" disabled={busy} className={cn(SMALL_BTN, "bg-primary text-white hover:bg-primary-hover")}>Save</button>
                    <button type="button" onClick={() => setEditing(null)} className={cn(SMALL_BTN, "hover:bg-accent")}>Cancel</button>
                  </form>
                ) : (
                  <>
                    <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{category.name}</span>
                    <span className="shrink-0 pr-1 text-[12px] text-muted-foreground tabular-nums">{items} {items === 1 ? "item" : "items"}</span>
                    {canWrite && (
                      <>
                        <button type="button" className={ICON_BTN} aria-label={`Move ${category.name} up`} title="Move up" disabled={busy || index === 0}
                          onClick={() => void run(() => data.reorder(moveCategory(list, category.id, -1)))}><ArrowUpIcon className="size-4" aria-hidden /></button>
                        <button type="button" className={ICON_BTN} aria-label={`Move ${category.name} down`} title="Move down" disabled={busy || index === list.length - 1}
                          onClick={() => void run(() => data.reorder(moveCategory(list, category.id, 1)))}><ArrowDownIcon className="size-4" aria-hidden /></button>
                        <button type="button" className={ICON_BTN} aria-label={`Rename ${category.name}`} title="Rename" disabled={busy}
                          onClick={() => { setEditing({ id: category.id, name: category.name }); setConfirming(null); setError("") }}><PencilIcon className="size-4" aria-hidden /></button>
                        <button type="button" className={cn(ICON_BTN, "hover:text-destructive")} aria-label={`Delete ${category.name}`} title="Delete" disabled={busy}
                          onClick={() => { setConfirming(category.id); setEditing(null); setError("") }}><Trash2Icon className="size-4" aria-hidden /></button>
                      </>
                    )}
                  </>
                )}
              </li>
            )
          })}
        </ul>

        <div className="shrink-0 border-t px-5 py-4">
          {canWrite ? (
            <form className="flex items-center gap-2" onSubmit={(event) => { event.preventDefault(); add() }}>
              <input value={draft} maxLength={CATEGORY_NAME_MAX} placeholder="New category name" aria-label="New category name"
                onChange={(event) => { setDraft(event.target.value); setError("") }} className={INPUT} />
              <button type="submit" disabled={busy || !draft.trim()} className={cn(SMALL_BTN, "inline-flex items-center gap-1.5 bg-primary text-white hover:bg-primary-hover")}>
                <PlusIcon className="size-4" aria-hidden />Add
              </button>
            </form>
          ) : <p className="m-0 text-[13px] text-muted-foreground">Your project role can see categories but not change them.</p>}
          {error && <p role="alert" className="m-0 mt-2 text-[12.5px] text-destructive">{error}</p>}
        </div>
      </DialogContent>
    </Dialog>
  )
}
