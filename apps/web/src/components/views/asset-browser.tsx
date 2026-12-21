"use client"

import { createPortal } from "react-dom"
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react"
import { ContextMenu, DropdownMenu } from "radix-ui"
import {
  Download,
  Eye,
  FolderOpen,
  MoreHorizontal,
  type LucideIcon,
  ChevronRight,
  Folder,
  FolderInput,
  FolderPlus,
  Pencil,
  Trash2,
  Upload,
  X,
} from "lucide-react"
import type { Asset, Scope } from "@/lib/assets"
import { assetRequest } from "@/lib/data/assets"
import { cn } from "@/lib/utils"
import { Button } from "../ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../ui/dialog"
import { LoadingState } from "../ui/loading-state"

type Directory = { id: string; name: string }
export type FolderPage = { folders: Directory[]; trail: Directory[]; more: boolean }
type Action = "mkdir" | "renameFolder" | "removeFolder" | "move"
const labels = { mkdir: "New folder", renameFolder: "Rename folder", removeFolder: "Delete empty folder", move: "Move" }
const message = (e: unknown) => (e instanceof Error ? e.message : "Please try again.")
const dragType = "application/x-rr-assets"

function Destination({
  scope,
  current,
  exclude,
  move,
  pending,
}: {
  scope: Scope
  current: string | null
  exclude: string[]
  move: (to: string | null) => void
  pending: boolean
}) {
  const [folder, setFolder] = useState(current)
  const [page, setPage] = useState(0)
  const [data, setData] = useState<FolderPage>()
  const [error, setError] = useState("")
  const { user, project, company, library } = scope
  function open(id: string | null, index = 0) {
    setData(undefined)
    setError("")
    setFolder(id)
    setPage(index)
  }
  useEffect(() => {
    let live = true
    assetRequest<FolderPage>({ user, project, company, library }, "list", { folder, page, foldersOnly: true })
      .then((result) => {
        if (live) setData(result)
      })
      .catch((e) => {
        if (live) setError(message(e))
      })
    return () => {
      live = false
    }
  }, [folder, page, user, company, project, library])
  return (
    <>
      <div className="flex flex-wrap items-center gap-1 text-sm">
        <button className="font-medium hover:underline" onClick={() => open(null)}>
          {library === "company" ? "Company files" : "Project files"}
        </button>
        {data?.trail.map((f) => (
          <button key={f.id} className="flex max-w-full items-center" onClick={() => open(f.id)}>
            <ChevronRight className="size-4 shrink-0" />
            <span className="truncate">{f.name}</span>
          </button>
        ))}
      </div>
      <div className="max-h-[40dvh] min-h-24 overflow-auto rounded-xl border p-2">
        {error ? (
          <p role="alert">{error}</p>
        ) : !data ? (
          <LoadingState size="compact" label="Loading folders" />
        ) : !data.folders.length ? (
          <p className="p-3 text-sm text-muted-foreground">No subfolders</p>
        ) : (
          data.folders.map((f) => (
            <button
              key={f.id}
              disabled={pending || exclude.includes(f.id)}
              onClick={() => open(f.id)}
              className="flex w-full items-center gap-3 rounded-lg p-3 text-sm hover:bg-muted disabled:opacity-40"
            >
              <Folder className="size-5 shrink-0" />
              <span className="truncate">{f.name}</span>
              <ChevronRight className="ml-auto size-4 shrink-0" />
            </button>
          ))
        )}
      </div>
      <div className="flex gap-2">
        {page > 0 && (
          <Button variant="outline" onClick={() => open(folder, page - 1)}>
            Previous
          </Button>
        )}
        {data?.more && (
          <Button variant="outline" onClick={() => open(folder, page + 1)}>
            Next
          </Button>
        )}
        <Button className="ml-auto" disabled={!data || pending || folder === current} onClick={() => move(folder)}>
          Move here
        </Button>
      </div>
    </>
  )
}

export type FileAction = "preview" | "download" | "rename" | "remove"
type MenuAction = { label: string; icon: LucideIcon; run: () => void; danger?: boolean }

function menuItems(Menu: typeof ContextMenu | typeof DropdownMenu, actions: MenuAction[]) {
  return actions.map(({ label, icon: Icon, run, danger }) => (
    <Menu.Item
      key={label}
      onSelect={run}
      className={cn(
        "flex min-h-9 cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm outline-none data-highlighted:bg-muted",
        danger && "mt-1 border-t text-destructive data-highlighted:bg-destructive/5",
      )}
    >
      <Icon className="size-4" />
      {label}
    </Menu.Item>
  ))
}
const menuStyle = "z-50 min-w-48 rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-lg"

export function AssetBrowser({
  actions,
  scope,
  data,
  edit,
  manage,
  grid,
  open,
  refresh,
  upload,
  fileAction,
  children,
  empty,
}: {
  actions?: HTMLDivElement | null
  scope: Scope
  data: FolderPage & { items: Asset[] }
  edit: boolean
  manage: boolean
  grid: boolean
  open: (id: string | null) => void
  refresh: (notice: string) => void
  upload: (files: File[]) => void
  fileAction: (file: Asset, command: FileAction) => void
  children: (file: Asset) => ReactNode
  empty: ReactNode
}) {
  const { folders, items, trail } = data
  const current = trail.at(-1)?.id ?? null
  const list = [...folders, ...items]
  const [selected, setSelected] = useState<string[]>([])
  const [previousSelection, setPreviousSelection] = useState<string[]>([])
  const [action, setAction] = useState<Action>()
  const [title, setTitle] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const [drop, setDrop] = useState<string>()
  const [box, setBox] = useState<DOMRect>()
  const anchor = useRef("")
  const drag = useRef<string[]>([])
  const start = useRef<{ x: number; y: number; keep: string[] } | null>(null)
  const single = selected.length === 1 && folders.find((f) => f.id === selected[0])
  function show(next: Action, ids = selected, name = single ? single.name : "") {
    setPreviousSelection(selected)
    setSelected(ids)
    setError("")
    setTitle(next === "renameFolder" ? name : "")
    setAction(next)
  }
  async function submit(op: Action, folder = current, ids = selected) {
    if (pending) return
    setPending(true)
    setError("")
    try {
      const folderIds = folders.filter((f) => ids.includes(f.id)).map((f) => f.id)
      const fileIds = items.filter((f) => ids.includes(f.id)).map((f) => f.id)
      const result = await assetRequest<{ message: string }>(scope, op, { folder, name: title, folderIds, fileIds })
      const count = folderIds.length + fileIds.length
      refresh(op === "move" ? (count === 1 ? "1 item moved" : `${count} items moved`) : result.message)
    } catch (e) {
      setError(message(e))
    } finally {
      setPending(false)
    }
  }
  function toggle(id: string, shift: boolean) {
    const a = list.findIndex((f) => f.id === anchor.current)
    const b = list.findIndex((f) => f.id === id)
    if (shift && a >= 0) {
      setSelected(list.slice(Math.min(a, b), Math.max(a, b) + 1).map((f) => f.id))
    } else {
      anchor.current = id
      setSelected(selected.includes(id) ? selected.filter((key) => key !== id) : [...selected, id])
    }
  }
  function target(id: string | null) {
    const key = id ?? "root"
    const allowed = (e: DragEvent) =>
      !pending &&
      edit &&
      id !== current &&
      e.dataTransfer.types.includes(dragType) &&
      drag.current.length &&
      (!id || !drag.current.includes(id))
    return {
      onDragOver(e: DragEvent) {
        if (!allowed(e)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = "move"
        setDrop(key)
      },
      onDragLeave(e: DragEvent) {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrop(undefined)
      },
      onDrop(e: DragEvent) {
        if (!allowed(e)) return
        e.preventDefault()
        setDrop(undefined)
        void submit("move", id, drag.current)
      },
    }
  }
  function tile(row: Directory | Asset, content: ReactNode) {
    const folder = !("mime" in row)
    const checked = selected.includes(row.id)
    const ids = checked ? selected : [row.id]
    const multiple = ids.length > 1
    const actions: MenuAction[] = []
    function organize(next: Action) {
      show(next, ids, row.name)
    }
    if (!multiple) {
      if (folder) actions.push({ label: "Open folder", icon: FolderOpen, run: () => open(row.id) })
      else {
        actions.push(
          { label: "Preview", icon: Eye, run: () => fileAction(row, "preview") },
          { label: "Download", icon: Download, run: () => fileAction(row, "download") },
        )
      }
      if (edit && (folder || row.managed))
        actions.push({
          label: "Rename",
          icon: Pencil,
          run: () => (folder ? organize("renameFolder") : fileAction(row, "rename")),
        })
    }
    if (edit)
      actions.push({
        label: multiple ? "Move " + ids.length + " items" : "Move",
        icon: FolderInput,
        run: () => organize("move"),
      })
    if (multiple) actions.push({ label: "Clear selection", icon: X, run: () => setSelected([]) })
    else if (manage && (folder || (row.managed && !row.inBrandKit && !row.used)))
      actions.push({
        label: folder ? "Delete folder" : "Remove",
        icon: Trash2,
        danger: true,
        run: () => (folder ? organize("removeFolder") : fileAction(row, "remove")),
      })
    return (
      <ContextMenu.Root key={row.id} modal={false}>
        <ContextMenu.Trigger asChild disabled={pending}>
          <div
            data-asset-id={row.id}
            draggable={edit}
            onDragStart={(e) => {
              if (!edit) return
              drag.current = checked ? selected : [row.id]
              setSelected(drag.current)
              e.dataTransfer.setData(dragType, row.id)
              e.dataTransfer.effectAllowed = "move"
            }}
            onDragEnd={() => {
              drag.current = []
              setDrop(undefined)
            }}
            onClickCapture={(e) => {
              if (!e.currentTarget.contains(e.target as Node) || (e.target as Element).closest("[data-actions]")) return
              if (
                !edit ||
                !(
                  e.shiftKey ||
                  e.metaKey ||
                  e.ctrlKey ||
                  (selected.length && !folder) ||
                  (e.target as Element).closest("input")
                )
              )
                return
              e.stopPropagation()
              toggle(row.id, e.shiftKey)
            }}
            {...(folder ? target(row.id) : {})}
            className={cn(
              "group relative min-w-0 rounded-xl [&_img]:pointer-events-none",
              checked && "bg-primary/5 ring-2 ring-primary",
              drop === row.id && "bg-primary/10 ring-2 ring-primary",
              !grid && edit && "pl-9",
            )}
          >
            {edit && (
              <input
                aria-label={"Select " + row.name}
                type="checkbox"
                checked={checked}
                readOnly
                className={cn(
                  "absolute left-2 top-1/2 z-10 size-4 -translate-y-1/2 cursor-pointer accent-primary",
                  grid && !folder && "top-4",
                  grid &&
                    !checked &&
                    !selected.length &&
                    "pointer-fine:opacity-0 group-hover:opacity-100 focus:opacity-100",
                )}
              />
            )}
            {content}
            <DropdownMenu.Root modal={false}>
              <DropdownMenu.Trigger asChild>
                <button
                  type="button"
                  data-actions
                  aria-label={"Actions for " + row.name}
                  disabled={pending}
                  className={cn(
                    "absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground data-[state=open]:bg-muted",
                    grid && !folder && "top-6 bg-white/95 shadow-sm",
                  )}
                >
                  <MoreHorizontal className="size-4" />
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content align="end" collisionPadding={8} sideOffset={4} className={menuStyle}>
                  {menuItems(DropdownMenu, actions)}
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          </div>
        </ContextMenu.Trigger>
        <ContextMenu.Portal>
          <ContextMenu.Content collisionPadding={8} className={menuStyle}>
            {menuItems(ContextMenu, actions)}
          </ContextMenu.Content>
        </ContextMenu.Portal>
      </ContextMenu.Root>
    )
  }
  const root = scope.library === "company" ? "Company files" : "Project files"
  const controls = (selected.length ? (
            <div key="selection" className="ml-auto flex min-h-9 items-center gap-1 @max-[380px]:[&_button]:px-2">
              <Button variant="ghost" size="sm" aria-label="Clear selection" onClick={() => setSelected([])}>
                <X />
                {selected.length} <span className="@max-[380px]:sr-only">selected</span>
              </Button>
              {selected.length < list.length && (
                <Button size="sm" variant="ghost" onClick={() => setSelected(list.map((f) => f.id))}>
                  Select page
                </Button>
              )}
              {single && (
                <Button variant="ghost" size="icon" aria-label="Rename folder" onClick={() => show("renameFolder")}>
                  <Pencil />
                </Button>
              )}
              {single && manage && (
                <Button variant="ghost" size="icon" aria-label="Delete folder" onClick={() => show("removeFolder")}>
                  <Trash2 />
                </Button>
              )}
              <Button size="sm" disabled={pending} onClick={() => show("move")}>
                <FolderInput />
                <span className="@max-[380px]:sr-only">Move</span>
              </Button>
            </div>
          ) : (
            <div key="create" className="ml-auto flex min-h-9 shrink-0 items-center gap-2">
              <Button variant="outline" disabled={pending} onClick={() => show("mkdir")}>
                <FolderPlus />
                New folder
              </Button>
              <Button disabled={pending} onClick={() => upload([])}>
                <Upload />
                Upload
              </Button>
            </div>
          ))
  return (
    <div
      className="min-w-0"
      aria-busy={pending}
      onDragOver={(e) => {
        if (edit && e.dataTransfer.types.includes("Files")) {
          e.preventDefault()
          setDrop("upload")
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrop(undefined)
      }}
      onDrop={(e) => {
        if (!edit || !e.dataTransfer.files.length) return
        e.preventDefault()
        setDrop(undefined)
        upload(Array.from(e.dataTransfer.files))
      }}
    >
      {(trail.length > 0 || (!actions && edit)) && (
      <div className="@container sticky top-0 z-20 mb-3 flex min-h-12 flex-wrap items-center gap-2 border-b bg-white py-2 text-sm">
        {trail.length > 0 && (
        <nav
          aria-label="Asset folders"
          className="flex min-w-0 w-full items-center gap-1 overflow-x-auto sm:w-auto sm:flex-1"
        >
          {[{ id: null, name: root }, ...trail].map((f) => (
            <button
              key={f.id ?? "root"}
              {...target(f.id)}
              className={cn(
                "flex max-w-full shrink-0 items-center rounded-md px-2 py-1.5 hover:bg-muted",
                current === f.id && "font-semibold",
                drop === (f.id ?? "root") && "bg-primary/10 ring-2 ring-primary",
              )}
              disabled={pending}
              onClick={() => {
                if (current !== f.id) open(f.id)
              }}
            >
              {f.id && <ChevronRight className="mr-1 size-4 shrink-0" />}
              <span className="truncate">{f.name}</span>
            </button>
          ))}
        </nav>)}
        {!actions && edit && controls}
      </div>
      )}
      {actions && edit && createPortal(controls, actions)}
      {error && !action && (
        <p role="alert" className="my-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <div
        tabIndex={0}
        role="group"
        aria-label="Library contents"
        className={cn(
          "min-h-64 select-none px-2 py-3 outline-offset-2",
          drop === "upload" && "rounded-xl bg-primary/5 ring-2 ring-primary",
        )}
        onKeyDown={(e) => {
          if (!e.currentTarget.contains(e.target as Node)) return
          if (e.key === "Escape") setSelected([])
          if (edit && (e.ctrlKey || e.metaKey) && e.key === "a") {
            e.preventDefault()
            setSelected(list.map((f) => f.id))
          }
        }}
        onPointerDown={(e) => {
          if (!e.currentTarget.contains(e.target as Node)) return
          if (
            !edit ||
            e.pointerType !== "mouse" ||
            e.button !== 0 ||
            (e.target as Element).closest("button,input,[data-asset-id]")
          )
            return
          const keep = e.metaKey || e.ctrlKey ? selected : []
          start.current = { x: e.clientX, y: e.clientY, keep }
          setSelected(keep)
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          const from = start.current
          if (!from) return
          const rect = new DOMRect(
            Math.min(from.x, e.clientX),
            Math.min(from.y, e.clientY),
            Math.abs(e.clientX - from.x),
            Math.abs(e.clientY - from.y),
          )
          setBox(rect)
          const ids = new Set(from.keep)
          e.currentTarget.querySelectorAll<HTMLElement>("[data-asset-id]").forEach((node) => {
            const r = node.getBoundingClientRect()
            if (r.left < rect.right && r.right > rect.left && r.top < rect.bottom && r.bottom > rect.top)
              ids.add(node.dataset.assetId!)
          })
          setSelected([...ids])
        }}
        onLostPointerCapture={(e) => {
          if (e.target === e.currentTarget) {
            start.current = null
            setBox(undefined)
          }
        }}
      >
        {box && (
          <div
            className="pointer-events-none fixed z-40 border border-primary bg-primary/10"
            style={{ left: box.x, top: box.y, width: box.width, height: box.height }}
          />
        )}
        {!!folders.length && (
          <div className={cn("mb-5 grid gap-3", grid && "sm:grid-cols-[repeat(auto-fill,minmax(205px,1fr))]")}>
            {folders.map((f) =>
              tile(
                f,
                <button
                  disabled={pending}
                  onClick={() => open(f.id)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl border bg-muted/50 p-3 pr-12 text-sm font-medium hover:bg-muted",
                    grid && edit && "pl-9",
                  )}
                >
                  <Folder className="size-5 shrink-0 fill-muted-foreground/20" />
                  <span className="truncate">{f.name}</span>
                </button>,
              ),
            )}
          </div>
        )}
        {!items.length && !folders.length ? (
          empty
        ) : (
          <div
            className={
              grid
                ? "grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(205px,1fr))] sm:gap-5"
                : "divide-y border-y"
            }
          >
            {items.map((a) => tile(a, children(a)))}
          </div>
        )}
      </div>
      <Dialog
        open={!!action}
        onOpenChange={(v) => {
          if (!v && !pending) {
            setSelected(previousSelection)
            setAction(undefined)
            setError("")
          }
        }}
      >
        <DialogContent aria-describedby={undefined} className="max-h-[90dvh] grid-cols-[minmax(0,1fr)] overflow-auto">
          <DialogHeader>
            <DialogTitle>
              {action && labels[action]}
              {action === "move" && " · " + selected.length + " selected"}
            </DialogTitle>
          </DialogHeader>
          {action === "move" ? (
            <Destination
              scope={scope}
              current={current}
              exclude={selected}
              pending={pending}
              move={(id) => void submit("move", id)}
            />
          ) : (
            action && (
              <form
                className="grid gap-4"
                onSubmit={(e) => {
                  e.preventDefault()
                  void submit(action)
                }}
              >
                {action === "removeFolder" ? (
                  <p className="break-all text-sm">
                    Delete “{single && single.name}”? Only empty folders can be deleted.
                  </p>
                ) : (
                  <input
                    aria-label="Folder name"
                    className="min-w-0 rounded-lg border p-2 text-sm"
                    required
                    maxLength={120}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                )}
                <Button disabled={pending || (action !== "removeFolder" && !title.trim())}>
                  {action === "mkdir" ? "Create" : action === "renameFolder" ? "Save" : "Delete"}
                </Button>
              </form>
            )
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
