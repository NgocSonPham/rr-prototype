"use client"

import * as React from "react"
import { PlusIcon } from "lucide-react"
import { cn } from "../../lib/utils"

export type KanbanColumnDef = {
  id: string
  label: string
  count?: number
  dotClassName?: string
  onAdd?: () => void
  addLabel?: string
  footer?: React.ReactNode
}

export type KanbanCard = {
  id: string
  columnId: string
  content: React.ReactNode
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  return Boolean(
    target.closest('button, a, input, select, textarea, [data-kanban-no-open="true"]'),
  )
}

export function KanbanBoard({
  columns,
  cards,
  onMoveCard,
  onCardClick,
  onCardDoubleClick,
  cardTitleHint,
  className,
  testId = "kanban-board",
}: {
  columns: readonly KanbanColumnDef[]
  cards: readonly KanbanCard[]
  onMoveCard?: (cardId: string, toColumnId: string) => void
  onCardClick?: (cardId: string) => void
  onCardDoubleClick?: (cardId: string) => void
  cardTitleHint?: string
  className?: string
  testId?: string
}) {
  const [draggingId, setDraggingId] = React.useState<string | null>(null)
  const [dragOverColumn, setDragOverColumn] = React.useState<string | null>(null)
  const justDraggedRef = React.useRef(false)
  const openable = Boolean(onCardClick || onCardDoubleClick)

  return (
    <div
      data-testid={testId}
      className={cn("flex items-start gap-3 overflow-x-auto pb-2", className)}
    >
      {columns.map((column) => {
        const columnCards = cards.filter((card) => card.columnId === column.id)
        const isOver = dragOverColumn === column.id && draggingId !== null
        const count = column.count ?? columnCards.length
        return (
          <section
            key={column.id}
            data-testid={`kanban-column-${column.id}`}
            aria-label={column.label}
            onDragOver={(event) => {
              if (!onMoveCard) return
              event.preventDefault()
              event.dataTransfer.dropEffect = "move"
              setDragOverColumn(column.id)
            }}
            onDragLeave={(event) => {
              if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
              setDragOverColumn((prev) => (prev === column.id ? null : prev))
            }}
            onDrop={(event) => {
              event.preventDefault()
              const transferred = event.dataTransfer.getData("text/plain")
              if (!draggingId && transferred) setDraggingId(transferred)
              if (onMoveCard) {
                const cardId = draggingId || transferred
                if (cardId) onMoveCard(cardId, column.id)
              }
              setDraggingId(null)
              setDragOverColumn(null)
            }}
            className={cn(
              "flex w-[248px] shrink-0 flex-col rounded-xl border bg-muted/25 transition-colors",
              isOver
                ? "border-primary/50 bg-primary-soft/30"
                : "border-border/75",
            )}
          >
            <div className="flex h-9 items-center justify-between gap-1.5 px-2.5">
              <div className="flex min-w-0 items-center gap-1.5">
                <span
                  className={cn("size-1.5 shrink-0 rounded-full bg-muted-foreground/60", column.dotClassName)}
                  aria-hidden="true"
                />
                <span className="truncate text-[12px] font-semibold text-foreground">
                  {column.label}
                </span>
                <span className="rounded-full bg-background px-1.5 py-px text-[10.5px] font-medium text-muted-foreground tabular-nums">
                  {count}
                </span>
              </div>
              {column.onAdd ? (
                <button
                  type="button"
                  data-testid={`kanban-add-${column.id}`}
                  aria-label={column.addLabel ?? `Add to ${column.label}`}
                  onClick={column.onAdd}
                  className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
                >
                  <PlusIcon className="size-3.5" strokeWidth={1.9} aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <div className="flex flex-1 flex-col gap-2 px-2 pb-2">
              {columnCards.length === 0 ? (
                <div
                  data-testid={`kanban-empty-${column.id}`}
                  className={cn(
                    "grid min-h-[92px] place-items-center rounded-lg border border-dashed px-3 text-center text-[11.5px] text-muted-foreground transition-colors",
                    isOver ? "border-primary/45 bg-background/60" : "border-border-strong/55",
                  )}
                >
                  Drop here
                </div>
              ) : (
                columnCards.map((card) => (
                  <div
                    key={card.id}
                    data-testid={`kanban-card-${card.id}`}
                    title={cardTitleHint}
                    tabIndex={openable ? 0 : undefined}
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.effectAllowed = "move"
                      event.dataTransfer.setData("text/plain", card.id)
                      setDraggingId(card.id)
                    }}
                    onDragEnd={() => {
                      justDraggedRef.current = true
                      setDraggingId(null)
                      setDragOverColumn(null)
                      window.setTimeout(() => {
                        justDraggedRef.current = false
                      }, 80)
                    }}
                    onClick={(event) => {
                      if (!onCardClick || justDraggedRef.current) return
                      if (isInteractiveTarget(event.target)) return
                      onCardClick(card.id)
                    }}
                    onDoubleClick={(event) => {
                      if (!onCardDoubleClick || justDraggedRef.current) return
                      if (isInteractiveTarget(event.target)) return
                      onCardDoubleClick(card.id)
                    }}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter" || event.target !== event.currentTarget) return
                      const handler = onCardDoubleClick ?? onCardClick
                      if (!handler) return
                      event.preventDefault()
                      handler(card.id)
                    }}
                    className={cn(
                      "cursor-grab rounded-lg transition-opacity outline-none focus-visible:ring-2 focus-visible:ring-primary/40 active:cursor-grabbing",
                      draggingId === card.id && "opacity-45",
                    )}
                  >
                    {card.content}
                  </div>
                ))
              )}
              {column.footer ? <div className="pt-0.5">{column.footer}</div> : null}
            </div>
          </section>
        )
      })}
    </div>
  )
}
