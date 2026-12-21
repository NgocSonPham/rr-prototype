"use client"

import * as React from "react"
import { PanelLeftCloseIcon, PanelLeftOpenIcon, PanelRightCloseIcon, PanelRightOpenIcon } from "lucide-react"
import { useGroupRef, type Layout, type PanelImperativeHandle } from "react-resizable-panels"
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable"
import { cn } from "@/lib/utils"
import { readLayout, writeLayout, type SavedLayout } from "./layout-storage"

/** One column of a WorkspaceLayout. */
export type WorkspaceColumn = {
  /** Stable id: the panel id and the key its size is saved under. */
  id: string
  /** Short name: the expand rail, the toggle's label and the tab when stacked. */
  label: string
  children: React.ReactNode
  /** Starting width as a percentage of the layout. Columns without one share what is left. */
  defaultSize?: number
  /** Smallest width while open. A number is pixels, "25%" a percentage. Default 240 px. */
  minSize?: number | string
  /** Largest width. Same units as minSize. */
  maxSize?: number | string
  /** The person can fold it away. Default: every column except the main one. */
  collapsible?: boolean
  /** Start folded when nothing is saved yet. */
  defaultCollapsed?: boolean
}

export type WorkspaceLayoutProps = {
  /** The screen's name, e.g. "knowledge". Sizes are saved per screen in this browser. */
  id: string
  /** One to three columns, left to right. */
  columns: WorkspaceColumn[]
  /** The column that never collapses and opens first when stacked. Default: the second of three, else the first. */
  main?: string
  /** Under this viewport width (px) the columns stack and show one at a time. Default 820. */
  stackBelow?: number
  /** Accessible name of the column switcher when stacked. */
  label?: string
  className?: string
}

const RAIL = 44
const DEFAULT_MIN = 240

type ColumnState = {
  id: string
  label: string
  collapsible: boolean
  collapsed: boolean
  /** Which edge the column sits on, so the icon points the right way. */
  side: "left" | "right"
  toggle: () => void
}

type WorkspaceState = {
  stacked: boolean
  /** Open a column: expands it when folded, or switches to its tab when stacked. */
  show: (id: string) => void
}

const ColumnContext = React.createContext<ColumnState | null>(null)
const WorkspaceContext = React.createContext<WorkspaceState | null>(null)

/** The column this component sits in (null outside a WorkspaceLayout). */
export function useWorkspaceColumn() {
  return React.useContext(ColumnContext)
}

/** The layout this component sits in (null outside a WorkspaceLayout). */
export function useWorkspace() {
  return React.useContext(WorkspaceContext)
}

function subscribeResize(listener: () => void) {
  window.addEventListener("resize", listener)
  return () => window.removeEventListener("resize", listener)
}

function useNarrow(below: number) {
  return React.useSyncExternalStore(subscribeResize, () => window.innerWidth < below, () => false)
}

/**
 * One to three resizable columns that fill their parent. Each column scrolls
 * inside itself (put a PanelSection in it), side columns fold to a slim rail,
 * and sizes and folds are remembered per screen. Under `stackBelow` px the
 * columns stack: one shows at a time, with a switcher on top.
 */
export function WorkspaceLayout(props: WorkspaceLayoutProps) {
  const narrow = useNarrow(props.stackBelow ?? 820)
  const main = props.main ?? props.columns[props.columns.length === 3 ? 1 : 0]?.id
  return narrow || props.columns.length === 1
    ? <StackedLayout {...props} main={main} />
    : <ColumnsLayout {...props} main={main} />
}

function StackedLayout({ columns, main, label = "Columns", className }: WorkspaceLayoutProps) {
  const [active, setActive] = React.useState(main ?? columns[0]?.id)
  const baseId = React.useId()
  const workspace = React.useMemo<WorkspaceState>(() => ({ stacked: true, show: setActive }), [])
  const current = columns.some((column) => column.id === active) ? active : columns[0]?.id
  return (
    <WorkspaceContext.Provider value={workspace}>
      <div className={cn("flex h-full min-h-0 flex-col", className)}>
        {columns.length > 1 && (
          <div role="tablist" aria-label={label} className="mx-3 mt-3 flex shrink-0 gap-1 rounded-[10px] bg-muted p-1">
            {columns.map((column) => {
              const on = column.id === current
              return (
                <button
                  key={column.id}
                  type="button"
                  role="tab"
                  id={`${baseId}-tab-${column.id}`}
                  aria-selected={on}
                  aria-controls={`${baseId}-panel-${column.id}`}
                  onClick={() => setActive(column.id)}
                  className={cn(
                    "h-9 min-w-0 flex-1 truncate rounded-lg px-2 text-[13px] font-medium focus-visible:outline-2 focus-visible:outline-primary",
                    on ? "bg-card text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {column.label}
                </button>
              )
            })}
          </div>
        )}
        {columns.map((column) => (
          <div
            key={column.id}
            role={columns.length > 1 ? "tabpanel" : undefined}
            id={`${baseId}-panel-${column.id}`}
            aria-labelledby={columns.length > 1 ? `${baseId}-tab-${column.id}` : undefined}
            hidden={column.id !== current}
            className="min-h-0 flex-1"
          >
            <ColumnContext.Provider value={{ id: column.id, label: column.label, collapsible: false, collapsed: false, side: "left", toggle: () => {} }}>
              {column.children}
            </ColumnContext.Provider>
          </div>
        ))}
      </div>
    </WorkspaceContext.Provider>
  )
}

function ColumnsLayout({ id, columns, main, className }: WorkspaceLayoutProps) {
  const ids = columns.map((column) => column.id)
  const key = ids.join("|")
  const groupRef = useGroupRef()
  const panels = React.useRef<Record<string, PanelImperativeHandle | null>>({})
  const [saved] = React.useState<SavedLayout | null>(() => readLayout(id, ids))
  const isCollapsible = (column: WorkspaceColumn) => column.id !== main && (column.collapsible ?? true)
  const [collapsed, setCollapsed] = React.useState<string[]>(() =>
    saved?.collapsed ?? columns.filter((column) => isCollapsible(column) && column.defaultCollapsed).map((column) => column.id))
  // Kept in step by sync(), the only place that changes `collapsed`.
  const collapsedRef = React.useRef(collapsed)

  const save = React.useCallback((sizes: Layout, folded: string[]) => {
    writeLayout(id, { sizes, collapsed: folded })
  }, [id])

  // Folds come back from the saved layout's sizes; make sure each one is
  // really folded (a different window width can round it open).
  React.useEffect(() => {
    for (const column of collapsedRef.current) {
      const panel = panels.current[column]
      if (panel && !panel.isCollapsed()) panel.collapse()
    }
  }, [key])

  const sync = React.useCallback(() => {
    const next = ids.filter((column) => panels.current[column]?.isCollapsed())
    if (next.join("|") !== collapsedRef.current.join("|")) {
      collapsedRef.current = next
      setCollapsed(next)
    }
    return next
  // ids is derived from key.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const toggle = React.useCallback((column: string) => {
    const panel = panels.current[column]
    if (!panel) return
    const folding = !panel.isCollapsed()
    if (folding) panel.collapse()
    else {
      panel.expand()
      // No room at its smallest width: fold the other side columns to make room.
      if (panel.isCollapsed()) {
        for (const [other, handle] of Object.entries(panels.current)) {
          if (other !== column && other !== main && handle && !handle.isCollapsed()) handle.collapse()
        }
        panel.expand()
      }
    }
    const folded = sync()
    const layout = groupRef.current?.getLayout()
    if (layout) save(layout, folded)
  }, [groupRef, main, save, sync])

  const workspace = React.useMemo<WorkspaceState>(() => ({
    stacked: false,
    show: (column) => {
      if (panels.current[column]?.isCollapsed()) toggle(column)
    },
  }), [toggle])

  const evenShare = (() => {
    const fixed = columns.reduce((sum, column) => sum + (column.defaultSize ?? 0), 0)
    const open = columns.filter((column) => column.defaultSize === undefined).length
    return open ? Math.max(0, (100 - fixed) / open) : 0
  })()

  return (
    <WorkspaceContext.Provider value={workspace}>
      <ResizablePanelGroup
        key={key}
        id={`wa-${id}`}
        groupRef={groupRef}
        orientation="horizontal"
        defaultLayout={saved?.sizes}
        onLayoutChanged={(layout, meta) => {
          const folded = sync()
          if (meta.isUserInteraction) save(meta.requestedLayout ?? layout, folded)
        }}
        className={cn("min-h-0", className)}
      >
        {columns.map((column, index) => {
          const collapsible = isCollapsible(column)
          const folded = collapsible && collapsed.includes(column.id)
          const side = index === 0 ? "left" : "right"
          const state: ColumnState = {
            id: column.id, label: column.label, collapsible, collapsed: folded, side,
            toggle: () => toggle(column.id),
          }
          return (
            <React.Fragment key={column.id}>
              {index > 0 && <ResizableHandle aria-label={`Resize ${column.label}`} />}
              <ResizablePanel
                id={column.id}
                panelRef={(handle) => { panels.current[column.id] = handle }}
                defaultSize={`${column.defaultSize ?? evenShare}%`}
                minSize={column.minSize ?? DEFAULT_MIN}
                maxSize={column.maxSize}
                collapsible={collapsible}
                collapsedSize={collapsible ? RAIL : undefined}
                onResize={() => { sync() }}
                className="h-full min-w-0"
              >
                <ColumnContext.Provider value={state}>
                  {/* A folded column stays mounted, so a draft or scroll position survives. */}
                  <div id={`wa-col-${column.id}`} hidden={folded} className="h-full min-h-0">{column.children}</div>
                  {folded && <ColumnRail />}
                </ColumnContext.Provider>
              </ResizablePanel>
            </React.Fragment>
          )
        })}
      </ResizablePanelGroup>
    </WorkspaceContext.Provider>
  )
}

/** What a folded column shows: a slim rail that opens it again. */
function ColumnRail() {
  const column = useWorkspaceColumn()
  if (!column) return null
  return <RailButton side={column.side} label={column.label} onOpen={column.toggle} controls={`wa-col-${column.id}`} />
}

/**
 * A folded panel's slim rail: the open icon and the panel's name, read
 * top to bottom. Also used by panels outside a WorkspaceLayout (the test chat).
 */
export function RailButton({ side, label, onOpen, controls, action = `Show ${label}`, className, ref }: {
  side: "left" | "right"
  label: string
  onOpen: (opener: HTMLButtonElement) => void
  controls?: string
  /** Accessible name and tooltip. Default "Show <label>". */
  action?: string
  className?: string
  ref?: React.Ref<HTMLButtonElement>
}) {
  const Icon = side === "left" ? PanelLeftOpenIcon : PanelRightOpenIcon
  return (
    <div className={cn("flex h-full justify-center bg-card py-2", className)}>
      <button
        ref={ref}
        type="button"
        onClick={(event) => onOpen(event.currentTarget)}
        aria-expanded={false}
        aria-controls={controls}
        aria-label={action}
        title={action}
        className="flex h-fit flex-col items-center gap-2 rounded-lg px-1.5 py-2 text-[12.5px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
      >
        <Icon className="size-4 shrink-0" aria-hidden />
        <span className="[writing-mode:vertical-rl]">{label}</span>
      </button>
    </div>
  )
}

/**
 * The fold button for the column it sits in. PanelSection puts one in its
 * header; use it directly when a column draws its own header. Renders nothing
 * for a column that cannot fold (the main column, or any column when stacked).
 */
export function ColumnToggle({ className }: { className?: string }) {
  const column = useWorkspaceColumn()
  if (!column?.collapsible || column.collapsed) return null
  const Icon = column.side === "left" ? PanelLeftCloseIcon : PanelRightCloseIcon
  return (
    <button
      type="button"
      onClick={column.toggle}
      aria-expanded
      aria-controls={`wa-col-${column.id}`}
      aria-label={`Hide ${column.label}`}
      title={`Hide ${column.label}`}
      className={cn("inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary", className)}
    >
      <Icon className="size-4" aria-hidden />
    </button>
  )
}
