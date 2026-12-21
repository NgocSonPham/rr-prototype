"use client"

import * as React from "react"
import {
  AlertTriangleIcon,
  ArrowDownIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  BotIcon,
  CalendarClockIcon,
  CheckCircle2Icon,
  Columns3Icon,
  GitBranchIcon,
  GlobeIcon,
  ImageIcon,
  LayersIcon,
  Maximize2Icon,
  MinusIcon,
  PlayIcon,
  PlugIcon,
  PlusIcon,
  RotateCcwIcon,
  Rows3Icon,
  ShieldCheckIcon,
  SlidersHorizontalIcon,
  SparklesIcon,
  Trash2Icon,
  Wand2Icon,
  XIcon,
  ZapIcon,
} from "lucide-react"
import {
  CANVAS_DEFAULT_ZOOM,
  CANVAS_MAX_ZOOM,
  CANVAS_MIN_ZOOM,
  clampZoom,
  computeAutoLayout,
  computeBezierEdgePath,
  computeFitViewport,
  computeMinimapProjection,
  computeReworkLoopPath,
  pinchDistance,
  pinchMidpoint,
  zoomAroundPoint,
  type CanvasLayoutDirection,
  type CanvasNodeBox,
  type CanvasPoint,
  type CanvasViewport,
  type WorkflowDefinition,
  type WorkflowDryRunResult,
  type WorkflowStepKind,
} from "../../lib/workflows/index"
import { cn } from "../../lib/utils"
import { AgentArt } from "../agent-art"
import { ConnectorBrandIcon } from "../connectors/connector-brand-icon"
import {
  connectorDisplayName,
  dryRunStepStatusMeta,
  formatDurationMs,
  getEffectiveWorkflowSteps,
  normalizeConnectorIconKey,
  resolveWorkflowAgentMeta,
} from "./workflows-helpers"

export type CanvasSelection =
  | { kind: "trigger"; triggerId: string }
  | { kind: "step"; stepId: string }

const TRIGGER_NODE_ID = "__trigger__"

function describeScheduleHuman(cronExpr?: string, timezone?: string): string {
  if (!cronExpr) return "Runs on a schedule"
  const parts = cronExpr.trim().split(/\s+/)
  if (parts.length !== 5) return `${cronExpr}${timezone ? ` · ${timezone}` : ""}`
  const [min, hour, dom, mon, dow] = parts
  const hh = /^\d+$/.test(hour ?? "") ? String(hour).padStart(2, "0") : null
  const mm = /^\d+$/.test(min ?? "") ? String(min).padStart(2, "0") : null
  const timeLabel = hh && mm ? `${hh}:${mm}` : null
  if (hour?.startsWith("*/") && dom === "*" && mon === "*" && dow === "*") {
    return `Every ${hour.slice(2)} hours`
  }
  if (timeLabel && dom === "*" && mon === "*") {
    if (dow === "*") return `Every day at ${timeLabel}`
    if (dow === "1-5") return `Weekdays at ${timeLabel}`
    if (dow === "1") return `Every Monday at ${timeLabel}`
    if (dow === "5") return `Every Friday at ${timeLabel}`
  }
  return `${cronExpr}${timezone ? ` · ${timezone}` : ""}`
}

const NON_TECH_STEP_OPTIONS: ReadonlyArray<{
  kind: WorkflowStepKind
  title: string
  hint: string
  tone: string
}> = [
  {
    kind: "agent",
    title: "AI Specialist",
    hint: "Scout, Ollie, Inky, or another agent researches or writes",
    tone: "bg-violet-500/12 text-violet-700",
  },
  {
    kind: "human_go",
    title: "Your Approval (GO)",
    hint: "Pause and send to Need you for your sign-off",
    tone: "bg-primary/12 text-primary",
  },
  {
    kind: "quality_gate",
    title: "Quality Check",
    hint: "Check against your Brand Kit and auto-rework if needed",
    tone: "bg-emerald-500/12 text-emerald-700",
  },
  {
    kind: "condition",
    title: "If / Else Branch",
    hint: "Split the flow into True and False paths",
    tone: "bg-amber-500/12 text-amber-800",
  },
  {
    kind: "connector_action",
    title: "App Action",
    hint: "Publish or send via Facebook, LinkedIn, Email, or Inbox",
    tone: "bg-slate-500/12 text-slate-700",
  },
]
const NODE_WIDTH = 278
const NODE_HEIGHT = 152
const GAP_X = 88
const GAP_Y = 68
const MINIMAP_WIDTH = 172
const MINIMAP_HEIGHT = 96
const DRAG_THRESHOLD_PX = 4

const STEP_PICKER_OPTIONS: Array<{
  kind: WorkflowStepKind
  label: string
  desc: string
  accent: string
}> = [
  {
    kind: "agent",
    label: "Agent Step",
    desc: "Run one of the company specialists with pinned version",
    accent: "text-violet-600 dark:text-violet-400",
  },
  {
    kind: "quality_gate",
    label: "Quality Gate",
    desc: "Automated reviewer check with rework bounce-back loop",
    accent: "text-emerald-600 dark:text-emerald-400",
  },
  {
    kind: "condition",
    label: "Condition (If / Else)",
    desc: "Branch execution across intent, priority, or escalation rules",
    accent: "text-amber-600 dark:text-amber-400",
  },
  {
    kind: "human_go",
    label: "Human GO Gate",
    desc: "Pause workflow at waiting_go until Org Admin or Owner approves",
    accent: "text-primary",
  },
  {
    kind: "connector_action",
    label: "Connector Action",
    desc: "Publish, reply, or notify via connected Company Vault channel",
    accent: "text-slate-600 dark:text-slate-300",
  },
]

function stepKindIcon(kind: WorkflowStepKind) {
  switch (kind) {
    case "agent":
      return BotIcon
    case "quality_gate":
      return SparklesIcon
    case "condition":
      return GitBranchIcon
    case "human_go":
      return ShieldCheckIcon
    case "connector_action":
      return PlugIcon
  }
}

function AddStepEdgeButton({
  canEdit,
  slotKey,
  x,
  y,
  openSlot,
  onToggleSlot,
  onAddStep,
}: {
  canEdit: boolean
  slotKey: string
  x: number
  y: number
  openSlot: string | null
  onToggleSlot: (key: string | null) => void
  onAddStep: (kind: WorkflowStepKind) => void
}) {
  if (!canEdit) return null
  const isOpen = openSlot === slotKey

  return (
    <div
      className="absolute z-20"
      style={{
        left: `${x}px`,
        top: `${y}px`,
        transform: "translate(-50%, -50%)",
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        data-testid={`add-step-slot-${slotKey}`}
        aria-label="Add step here"
        onClick={() => onToggleSlot(isOpen ? null : slotKey)}
        className={cn(
          "grid size-6 cursor-pointer place-items-center rounded-full border bg-card text-muted-foreground shadow-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary/35",
          isOpen
            ? "border-primary bg-primary text-primary-foreground"
            : "border-border-strong hover:border-foreground hover:text-foreground",
        )}
      >
        <PlusIcon className="size-3" strokeWidth={2.25} aria-hidden="true" />
      </button>

      {isOpen && (
        <div
          role="menu"
          data-testid="add-step-picker"
          className="absolute top-7 left-1/2 z-40 w-72 -translate-x-1/2 rounded-xl border border-border-strong bg-card p-1.5 shadow-xl"
        >
          <div className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
            Insert workflow node
          </div>
          {STEP_PICKER_OPTIONS.map((opt) => {
            const Icon = stepKindIcon(opt.kind)
            return (
              <button
                key={opt.kind}
                type="button"
                role="menuitem"
                data-testid={`add-step-kind-${opt.kind}`}
                onClick={() => {
                  onAddStep(opt.kind)
                  onToggleSlot(null)
                }}
                className="flex w-full cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-muted/70"
              >
                <Icon className={cn("mt-0.5 size-4 shrink-0", opt.accent)} strokeWidth={1.8} aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-[12.5px] font-semibold text-foreground">{opt.label}</div>
                  <div className="text-[11px] leading-snug text-muted-foreground">{opt.desc}</div>
                </div>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function WorkflowFlowCanvas({
  workflow,
  canEdit,
  selection,
  onSelect,
  inspectorOpen = false,
  onToggleInspector,
  onBackgroundClick,
  expiredConnectorIds,
  latestDryRun,
  runningStepId = null,
  simulateQualityRework,
  onToggleSimulateRework,
  onViewExecutiveReport,
  onAddStep,
  onMoveStep,
  onRemoveStep,
  onUpdateStepPosition,
}: {
  workflow: WorkflowDefinition
  canEdit: boolean
  selection: CanvasSelection
  onSelect: (next: CanvasSelection) => void
  inspectorOpen?: boolean
  onToggleInspector?: () => void
  onBackgroundClick?: () => void
  expiredConnectorIds: readonly string[]
  latestDryRun: WorkflowDryRunResult | null
  runningStepId?: string | null
  simulateQualityRework: boolean
  onToggleSimulateRework: (next: boolean) => void
  onViewExecutiveReport: () => void
  onAddStep: (kind: WorkflowStepKind, afterStepId?: string) => void
  onMoveStep: (stepId: string, direction: "up" | "down") => void
  onRemoveStep: (stepId: string) => void
  onUpdateStepPosition?: (stepId: string, position: CanvasPoint) => void
}) {
  const [direction, setDirection] = React.useState<CanvasLayoutDirection>("horizontal")
  const [dryRunDismissed, setDryRunDismissed] = React.useState(false)
  const [dockAddOpen, setDockAddOpen] = React.useState(false)
  const [viewport, setViewport] = React.useState<CanvasViewport>({
    x: 44,
    y: 120,
    zoom: CANVAS_DEFAULT_ZOOM,
  })
  const [containerSize, setContainerSize] = React.useState({ width: 820, height: 520 })
  const [dragOverrides, setDragOverrides] = React.useState<Record<string, CanvasPoint>>({})
  const [openAddSlot, setOpenAddSlot] = React.useState<string | null>(null)
  const [isPanning, setIsPanning] = React.useState(false)

  const surfaceRef = React.useRef<HTMLDivElement>(null)
  const panStateRef = React.useRef<{
    pointerId: number
    startX: number
    startY: number
    originX: number
    originY: number
  } | null>(null)
  const nodeDragRef = React.useRef<{
    nodeId: string
    isTrigger: boolean
    pointerId: number
    startClientX: number
    startClientY: number
    originPos: CanvasPoint
    moved: boolean
  } | null>(null)
  const pinchStateRef = React.useRef<{
    distance: number
    zoom: number
  } | null>(null)
  const suppressNextClickRef = React.useRef(false)
  const lastFitSignatureRef = React.useRef<string>("")

  const steps = getEffectiveWorkflowSteps(workflow)
  const expiredSet = React.useMemo(() => new Set(expiredConnectorIds), [expiredConnectorIds])
  const stepResultMap = React.useMemo(() => {
    const map = new Map<string, WorkflowDryRunResult["steps"][number]>()
    if (latestDryRun) {
      for (const s of latestDryRun.steps) map.set(s.stepId, s)
    }
    return map
  }, [latestDryRun])

  const primaryTrigger = workflow.triggers[0] ?? null
  const hasQualityGate = steps.some((s) => s.kind === "quality_gate")

  const orderedNodeIds = React.useMemo(() => {
    const ids: string[] = []
    if (primaryTrigger) ids.push(TRIGGER_NODE_ID)
    for (const step of steps) ids.push(step.id)
    return ids
  }, [primaryTrigger, steps])

  const autoPositions = React.useMemo(
    () =>
      computeAutoLayout(orderedNodeIds, direction, {
        nodeWidth: NODE_WIDTH,
        nodeHeight: NODE_HEIGHT,
        gapX: GAP_X,
        gapY: GAP_Y,
      }),
    [orderedNodeIds, direction],
  )

  const nodePositions = React.useMemo(() => {
    const positions: Record<string, CanvasPoint> = {}
    for (const id of orderedNodeIds) {
      const override = dragOverrides[`${workflow.id}:${id}`]
      if (override) {
        positions[id] = override
        continue
      }
      if (id !== TRIGGER_NODE_ID) {
        const step = steps.find((s) => s.id === id)
        if (step?.position) {
          positions[id] = step.position
          continue
        }
      }
      positions[id] = autoPositions[id] ?? { x: 0, y: 0 }
    }
    return positions
  }, [workflow.id, orderedNodeIds, dragOverrides, steps, autoPositions])

  const nodeBoxes: CanvasNodeBox[] = React.useMemo(
    () =>
      orderedNodeIds.map((id) => {
        const pos = nodePositions[id] ?? { x: 0, y: 0 }
        return {
          id,
          x: pos.x,
          y: pos.y,
          width: NODE_WIDTH,
          height: NODE_HEIGHT,
        }
      }),
    [orderedNodeIds, nodePositions],
  )

  const fitToScreen = React.useCallback(
    (boxes: readonly CanvasNodeBox[] = nodeBoxes, size = containerSize) => {
      const next = computeFitViewport(boxes, size.width, size.height, 44)
      setViewport(next)
    },
    [nodeBoxes, containerSize],
  )

  // Observe surface dimensions
  React.useEffect(() => {
    const el = surfaceRef.current
    if (!el) return
    const updateSize = () => {
      const rect = el.getBoundingClientRect()
      if (rect.width > 40 && rect.height > 40) {
        setContainerSize({ width: rect.width, height: rect.height })
      }
    }
    updateSize()
    if (typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(updateSize)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Smart auto-fit: show the whole workflow from Trigger to Publish immediately on open.
  React.useEffect(() => {
    const sig = `${workflow.id}:${direction}:${orderedNodeIds.length}:${Math.round(containerSize.width / 20)}:${Math.round(containerSize.height / 20)}`
    if (lastFitSignatureRef.current === sig) return
    lastFitSignatureRef.current = sig
    const raf = window.requestAnimationFrame(() => {
      const fit = computeFitViewport(nodeBoxes, containerSize.width, containerSize.height, 56)
      if (direction === "horizontal" && fit.zoom < 0.52 && nodeBoxes.length > 0) {
        const readableZoom = 0.62
        const first = nodeBoxes[0]!
        const centeredY = Math.round(
          (containerSize.height - NODE_HEIGHT * readableZoom) / 2 - first.y * readableZoom - 16,
        )
        setViewport({
          x: 32 - first.x * readableZoom,
          y: Math.max(48, centeredY),
          zoom: readableZoom,
        })
      } else {
        setViewport(fit)
      }
    })
    return () => window.cancelAnimationFrame(raf)
  }, [workflow.id, direction, orderedNodeIds.length, containerSize.width, containerSize.height, nodeBoxes])

  // Native wheel handler (non-passive so Ctrl/Cmd+wheel zoom does not trigger browser page zoom)
  React.useEffect(() => {
    const el = surfaceRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      if (e.ctrlKey || e.metaKey) {
        const anchor: CanvasPoint = {
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
        }
        const factor = Math.exp(-e.deltaY * 0.008)
        setViewport((prev) => zoomAroundPoint(prev, prev.zoom * factor, anchor))
      } else {
        setViewport((prev) => ({
          ...prev,
          x: prev.x - e.deltaX,
          y: prev.y - e.deltaY,
        }))
      }
    }
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => el.removeEventListener("wheel", onWheel)
  }, [])

  // Keyboard shortcuts when canvas has focus: +, -, 0
  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
    const center: CanvasPoint = { x: containerSize.width / 2, y: containerSize.height / 2 }
    if (e.key === "=" || e.key === "+") {
      e.preventDefault()
      setViewport((prev) => zoomAroundPoint(prev, prev.zoom + 0.14, center))
    } else if (e.key === "-" || e.key === "_") {
      e.preventDefault()
      setViewport((prev) => zoomAroundPoint(prev, prev.zoom - 0.14, center))
    } else if (e.key === "0") {
      e.preventDefault()
      fitToScreen()
    }
  }

  // Pointer pan on empty canvas surface
  const handleSurfacePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    setOpenAddSlot(null)
    setDockAddOpen(false)
    panStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: viewport.x,
      originY: viewport.y,
    }
    setIsPanning(true)
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }

  const handleSurfacePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (nodeDragRef.current && nodeDragRef.current.pointerId === e.pointerId) {
      const drag = nodeDragRef.current
      const dx = e.clientX - drag.startClientX
      const dy = e.clientY - drag.startClientY
      if (!drag.moved && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
        drag.moved = true
        surfaceRef.current?.setPointerCapture?.(e.pointerId)
      }
      if (drag.moved) {
        const nextPos: CanvasPoint = {
          x: Math.round(drag.originPos.x + dx / viewport.zoom),
          y: Math.round(drag.originPos.y + dy / viewport.zoom),
        }
        setDragOverrides((prev) => ({ ...prev, [`${workflow.id}:${drag.nodeId}`]: nextPos }))
      }
      return
    }

    if (panStateRef.current && panStateRef.current.pointerId === e.pointerId) {
      const pan = panStateRef.current
      const dx = e.clientX - pan.startX
      const dy = e.clientY - pan.startY
      setViewport((prev) => ({
        ...prev,
        x: pan.originX + dx,
        y: pan.originY + dy,
      }))
    }
  }

  const handleSurfacePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (nodeDragRef.current && nodeDragRef.current.pointerId === e.pointerId) {
      const drag = nodeDragRef.current
      nodeDragRef.current = null
      if (drag.moved) {
        suppressNextClickRef.current = true
        window.setTimeout(() => {
          suppressNextClickRef.current = false
        }, 0)
        const finalPos = dragOverrides[`${workflow.id}:${drag.nodeId}`]
        if (!drag.isTrigger && canEdit && finalPos && onUpdateStepPosition) {
          onUpdateStepPosition(drag.nodeId, finalPos)
        }
      }
    }

    if (panStateRef.current && panStateRef.current.pointerId === e.pointerId) {
      const moved = Math.hypot(
        e.clientX - panStateRef.current.startX,
        e.clientY - panStateRef.current.startY,
      )
      panStateRef.current = null
      setIsPanning(false)
      if (moved < DRAG_THRESHOLD_PX) {
        onBackgroundClick?.()
      }
    }
  }

  // Two-finger touch pinch zoom
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const p1 = { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY }
      const p2 = { x: e.touches[1]!.clientX, y: e.touches[1]!.clientY }
      pinchStateRef.current = {
        distance: Math.max(1, pinchDistance(p1, p2)),
        zoom: viewport.zoom,
      }
    }
  }

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStateRef.current && surfaceRef.current) {
      const rect = surfaceRef.current.getBoundingClientRect()
      const p1 = { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY }
      const p2 = { x: e.touches[1]!.clientX, y: e.touches[1]!.clientY }
      const dist = Math.max(1, pinchDistance(p1, p2))
      const midScreen = pinchMidpoint(p1, p2)
      const anchor = { x: midScreen.x - rect.left, y: midScreen.y - rect.top }
      const nextZoom = clampZoom(pinchStateRef.current.zoom * (dist / pinchStateRef.current.distance))
      setViewport((prev) => zoomAroundPoint(prev, nextZoom, anchor))
    }
  }

  const handleTouchEnd = () => {
    pinchStateRef.current = null
  }

  const startNodeDrag = (
    e: React.PointerEvent<HTMLElement>,
    nodeId: string,
    isTrigger: boolean,
  ) => {
    if (e.button !== 0) return
    e.stopPropagation()
    const originPos = nodePositions[nodeId] ?? { x: 0, y: 0 }
    nodeDragRef.current = {
      nodeId,
      isTrigger,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originPos,
      moved: false,
    }
  }

  // Sequential edges + midpoints for inline "+" buttons
  const edges = React.useMemo(() => {
    const list: Array<{
      key: string
      fromId: string
      toId: string
      path: string
      midX: number
      midY: number
      slotKey: string
      afterStepId?: string
      active: boolean
    }> = []

    for (let i = 0; i < orderedNodeIds.length - 1; i += 1) {
      const fromId = orderedNodeIds[i]!
      const toId = orderedNodeIds[i + 1]!
      const fromPos = nodePositions[fromId] ?? { x: 0, y: 0 }
      const toPos = nodePositions[toId] ?? { x: 0, y: 0 }

      const fromAnchor: CanvasPoint =
        direction === "horizontal"
          ? { x: fromPos.x + NODE_WIDTH, y: fromPos.y + NODE_HEIGHT / 2 }
          : { x: fromPos.x + NODE_WIDTH / 2, y: fromPos.y + NODE_HEIGHT }

      const toAnchor: CanvasPoint =
        direction === "horizontal"
          ? { x: toPos.x, y: toPos.y + NODE_HEIGHT / 2 }
          : { x: toPos.x + NODE_WIDTH / 2, y: toPos.y }

      const slotKey = fromId === TRIGGER_NODE_ID ? "start" : fromId
      list.push({
        key: `${fromId}->${toId}`,
        fromId,
        toId,
        path: computeBezierEdgePath(fromAnchor, toAnchor, direction),
        midX: (fromAnchor.x + toAnchor.x) / 2,
        midY: (fromAnchor.y + toAnchor.y) / 2,
        slotKey,
        afterStepId: fromId === TRIGGER_NODE_ID ? undefined : fromId,
        active: runningStepId === toId || runningStepId === fromId,
      })
    }

    return list
  }, [orderedNodeIds, nodePositions, direction, runningStepId])

  // Quality gate rework arcs
  const reworkEdges = React.useMemo(() => {
    const arcs: Array<{
      key: string
      path: string
      labelX: number
      labelY: number
      maxAttempts: number
    }> = []
    for (const step of steps) {
      if (step.kind !== "quality_gate" || !step.reworkTargetStepId) continue
      const fromPos = nodePositions[step.id]
      const toPos = nodePositions[step.reworkTargetStepId]
      if (!fromPos || !toPos) continue

      const fromAnchor: CanvasPoint =
        direction === "horizontal"
          ? { x: fromPos.x + NODE_WIDTH / 2, y: fromPos.y + NODE_HEIGHT }
          : { x: fromPos.x + NODE_WIDTH, y: fromPos.y + NODE_HEIGHT / 2 }

      const toAnchor: CanvasPoint =
        direction === "horizontal"
          ? { x: toPos.x + NODE_WIDTH / 2, y: toPos.y + NODE_HEIGHT }
          : { x: toPos.x + NODE_WIDTH, y: toPos.y + NODE_HEIGHT / 2 }

      const lift =
        direction === "horizontal"
          ? Math.max(72, Math.abs(fromAnchor.x - toAnchor.x) * 0.12 + 48)
          : Math.max(72, Math.abs(fromAnchor.y - toAnchor.y) * 0.12 + 48)

      arcs.push({
        key: `rework-${step.id}-${step.reworkTargetStepId}`,
        path: computeReworkLoopPath(fromAnchor, toAnchor, direction),
        labelX:
          direction === "horizontal"
            ? (fromAnchor.x + toAnchor.x) / 2
            : Math.max(fromAnchor.x, toAnchor.x) + lift * 0.78,
        labelY:
          direction === "horizontal"
            ? Math.max(fromAnchor.y, toAnchor.y) + lift * 0.78
            : (fromAnchor.y + toAnchor.y) / 2,
        maxAttempts: step.maxReworkAttempts,
      })
    }
    return arcs
  }, [steps, nodePositions, direction])

  // Condition True/False visual branch paths below each Condition node
  const conditionBranches = React.useMemo(() => {
    const items: Array<{
      key: string
      stepId: string
      branchIndex: number
      isTrue: boolean
      label: string
      targetSummary: string
      path: string
      cardX: number
      cardY: number
    }> = []
    for (const step of steps) {
      if (step.kind !== "condition" || step.branches.length === 0) continue
      const pos = nodePositions[step.id]
      if (!pos) continue
      const originX = pos.x + NODE_WIDTH / 2
      const originY = pos.y + NODE_HEIGHT
      const branches = step.branches.slice(0, 2)
      branches.forEach((b, idx) => {
        const isTrue = idx === 0
        const offsetX = branches.length === 1 ? 0 : idx === 0 ? -96 : 96
        const targetX = originX + offsetX
        const targetY = originY + 86
        const midY = originY + 42
        items.push({
          key: `cond-${step.id}-${b.id}`,
          stepId: step.id,
          branchIndex: idx,
          isTrue,
          label: b.label || (isTrue ? "True" : "False"),
          targetSummary: b.targetSummary || (isTrue ? "Continue flow" : "Alternate path"),
          path: `M ${originX} ${originY} C ${originX} ${midY}, ${targetX} ${midY}, ${targetX} ${targetY - 18}`,
          cardX: targetX,
          cardY: targetY,
        })
      })
    }
    return items
  }, [steps, nodePositions])

  // Trailing "+" button after the final step
  const trailingSlot = React.useMemo(() => {
    const lastId = orderedNodeIds[orderedNodeIds.length - 1]
    if (!lastId) return null
    const pos = nodePositions[lastId] ?? { x: 0, y: 0 }
    return {
      slotKey: lastId === TRIGGER_NODE_ID ? "start" : lastId,
      afterStepId: lastId === TRIGGER_NODE_ID ? undefined : lastId,
      x: direction === "horizontal" ? pos.x + NODE_WIDTH + 34 : pos.x + NODE_WIDTH / 2,
      y: direction === "horizontal" ? pos.y + NODE_HEIGHT / 2 : pos.y + NODE_HEIGHT + 34,
    }
  }, [orderedNodeIds, nodePositions, direction])

  // Minimap projection & click-to-pan
  const minimap = React.useMemo(
    () =>
      computeMinimapProjection(
        nodeBoxes,
        viewport,
        containerSize.width,
        containerSize.height,
        MINIMAP_WIDTH,
        MINIMAP_HEIGHT,
      ),
    [nodeBoxes, viewport, containerSize.width, containerSize.height],
  )

  const handleMinimapClick = (e: React.MouseEvent<SVGSVGElement>) => {
    e.stopPropagation()
    const rect = e.currentTarget.getBoundingClientRect()
    const clickX = e.clientX - rect.left
    const clickY = e.clientY - rect.top
    if (minimap.scale <= 0) return

    // Compute world origin used by minimap projection
    const visibleWorldX = -viewport.x / viewport.zoom
    const visibleWorldY = -viewport.y / viewport.zoom
    const visibleWorldW = containerSize.width / viewport.zoom
    const visibleWorldH = containerSize.height / viewport.zoom
    let minX = visibleWorldX
    let minY = visibleWorldY
    for (const n of nodeBoxes) {
      minX = Math.min(minX, n.x)
      minY = Math.min(minY, n.y)
    }
    // Also ensure bounds match computeMinimapProjection when visibleWorld extends right/bottom
    void visibleWorldW
    void visibleWorldH

    const worldX = minX + (clickX - minimap.offsetX) / minimap.scale
    const worldY = minY + (clickY - minimap.offsetY) / minimap.scale
    setViewport((prev) => ({
      ...prev,
      x: containerSize.width / 2 - worldX * prev.zoom,
      y: containerSize.height / 2 - worldY * prev.zoom,
    }))
  }

  const handleZoomBy = (delta: number) => {
    const center: CanvasPoint = { x: containerSize.width / 2, y: containerSize.height / 2 }
    setViewport((prev) => zoomAroundPoint(prev, prev.zoom + delta, center))
  }

  const handleResetZoom100 = () => {
    const center: CanvasPoint = { x: containerSize.width / 2, y: containerSize.height / 2 }
    setViewport((prev) => zoomAroundPoint(prev, 1, center))
  }

  const handleToggleDirection = () => {
    const nextDir: CanvasLayoutDirection = direction === "horizontal" ? "vertical" : "horizontal"
    setDragOverrides({})
    setDirection(nextDir)
  }

  const handleTidyLayout = () => {
    setDragOverrides({})
    const cleanAuto = computeAutoLayout(orderedNodeIds, direction, {
      nodeWidth: NODE_WIDTH,
      nodeHeight: NODE_HEIGHT,
      gapX: GAP_X,
      gapY: GAP_Y,
    })
    const cleanBoxes: CanvasNodeBox[] = orderedNodeIds.map((id) => ({
      id,
      x: cleanAuto[id]?.x ?? 0,
      y: cleanAuto[id]?.y ?? 0,
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
    }))
    fitToScreen(cleanBoxes, containerSize)
  }

  const zoomPercent = Math.round(viewport.zoom * 100)
  const gridGap = Math.max(10, Math.round(22 * viewport.zoom * 10) / 10)

  return (
    <div
      data-testid="workflow-flow-canvas"
      data-layout-direction={direction}
      className="flex h-full min-h-0 flex-col overflow-hidden bg-muted/25"
    >
      {/* Infinite Full-Bleed Pan / Zoom / Pinch Canvas Surface */}
      <div
        ref={surfaceRef}
        tabIndex={0}
        aria-label="Interactive workflow canvas"
        data-testid="workflow-canvas-viewport"
        onKeyDown={handleKeyDown}
        onPointerDown={handleSurfacePointerDown}
        onPointerMove={handleSurfacePointerMove}
        onPointerUp={handleSurfacePointerUp}
        onPointerCancel={handleSurfacePointerUp}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className={cn(
          "relative flex-1 min-h-0 overflow-hidden select-none outline-none touch-none",
          isPanning ? "cursor-grabbing" : "cursor-grab",
        )}
        style={{
          backgroundImage:
            "radial-gradient(color-mix(in srgb, var(--border-strong) 55%, transparent) 1.15px, transparent 1.15px)",
          backgroundSize: `${gridGap}px ${gridGap}px`,
          backgroundPosition: `${viewport.x}px ${viewport.y}px`,
        }}
      >
        {/* Top-Left Floating Canvas Info Pill */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="absolute top-3 left-3.5 z-30 flex flex-wrap items-center gap-2 rounded-full border border-border-strong/75 bg-card/92 px-3 py-1.5 text-[11px] text-muted-foreground shadow-xs backdrop-blur-sm"
        >
          <span className="font-semibold text-foreground">
            {steps.length} {steps.length === 1 ? "step" : "steps"}
          </span>
          <span aria-hidden="true">·</span>
          <span>{direction === "horizontal" ? "Horizontal (L -> R)" : "Vertical (T -> B)"}</span>
          <span className="hidden lg:inline" aria-hidden="true">·</span>
          <span className="hidden lg:inline">Click any node to edit</span>
          {hasQualityGate && (
            <>
              <span aria-hidden="true">·</span>
              <label className="flex cursor-pointer items-center gap-1.5 font-medium text-foreground/85">
                <input
                  type="checkbox"
                  data-testid="simulate-rework-toggle"
                  checked={simulateQualityRework}
                  onChange={(e) => onToggleSimulateRework(e.target.checked)}
                  className="size-3 rounded border-border-strong accent-primary"
                />
                <span>Simulate Rework</span>
              </label>
            </>
          )}
        </div>

        {/* Top-Right Floating Dry-Run Status Pill */}
        {latestDryRun && !dryRunDismissed && !inspectorOpen && (
          <div
            data-testid="workflow-dryrun-banner"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="absolute top-3 right-3.5 z-30 flex items-center gap-2 rounded-full border border-emerald-500/30 bg-card/95 py-1 pr-1.5 pl-3 text-[11.5px] shadow-xs backdrop-blur-sm"
          >
            <CheckCircle2Icon className="size-3.5 shrink-0 text-emerald-600" strokeWidth={2} aria-hidden="true" />
            <span className="hidden font-medium text-foreground sm:inline">Dry-run ready</span>
            <button
              type="button"
              data-testid="view-executive-report-btn"
              onClick={onViewExecutiveReport}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-foreground px-2.5 py-0.5 text-[11px] font-semibold text-background transition-opacity hover:opacity-90"
            >
              Report
              <ArrowRightIcon className="size-3" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Dismiss dry-run pill"
              onClick={() => setDryRunDismissed(true)}
              className="grid size-5 cursor-pointer place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <XIcon className="size-3" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Transformed World Layer */}
        <div
          data-testid="workflow-canvas-world"
          className="absolute top-0 left-0 will-change-transform"
          style={{
            transform: `translate3d(${viewport.x}px, ${viewport.y}px, 0) scale(${viewport.zoom})`,
            transformOrigin: "0 0",
          }}
        >
          {/* Curved SVG Bezier Connectors + Rework Arcs */}
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-0 overflow-visible"
            width={1}
            height={1}
          >
            <defs>
              <marker
                id="rr-arrow-default"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="currentColor" className="text-border-strong" />
              </marker>
              <marker
                id="rr-arrow-active"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="var(--primary)" />
              </marker>
              <marker
                id="rr-arrow-rework"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#10b981" />
              </marker>
            </defs>

            {edges.map((edge) => (
              <g key={edge.key}>
                <path
                  d={edge.path}
                  fill="none"
                  stroke={edge.active ? "var(--primary)" : "var(--border-strong)"}
                  strokeWidth={edge.active ? 2.4 : 1.75}
                  strokeLinecap="round"
                  markerEnd={edge.active ? "url(#rr-arrow-active)" : "url(#rr-arrow-default)"}
                />
                {edge.active && (
                  <path
                    d={edge.path}
                    fill="none"
                    stroke="var(--primary)"
                    strokeWidth={2.6}
                    strokeDasharray="6 6"
                    strokeLinecap="round"
                  >
                    <animate
                      attributeName="stroke-dashoffset"
                      from="24"
                      to="0"
                      dur="0.9s"
                      repeatCount="indefinite"
                    />
                  </path>
                )}
              </g>
            ))}

            {reworkEdges.map((arc) => (
              <g key={arc.key}>
                <path
                  d={arc.path}
                  fill="none"
                  stroke="#10b981"
                  strokeWidth={1.75}
                  strokeDasharray="5 4"
                  strokeLinecap="round"
                  markerEnd="url(#rr-arrow-rework)"
                />
              </g>
            ))}

            {conditionBranches.map((br) => (
              <path
                key={br.key}
                d={br.path}
                fill="none"
                stroke={br.isTrue ? "#10b981" : "#f59e0b"}
                strokeWidth={1.85}
                strokeLinecap="round"
              />
            ))}
          </svg>

          {/* Visual True / False Condition Branch Badges */}
          {conditionBranches.map((br) => (
            <button
              key={`${br.key}-card`}
              type="button"
              data-testid={`canvas-condition-branch-${br.isTrue ? "true" : "false"}`}
              onClick={(e) => {
                e.stopPropagation()
                onSelect({ kind: "step", stepId: br.stepId })
              }}
              style={{
                left: `${br.cardX}px`,
                top: `${br.cardY}px`,
                transform: "translate(-50%, -50%)",
              }}
              className={cn(
                "absolute z-10 w-[176px] cursor-pointer rounded-xl border bg-card px-2.5 py-2 text-left shadow-xs transition hover:shadow-sm",
                br.isTrue
                  ? "border-emerald-500/45 hover:border-emerald-500"
                  : "border-amber-500/45 hover:border-amber-500",
              )}
            >
              <span
                className={cn(
                  "inline-flex items-center rounded px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide",
                  br.isTrue ? "bg-emerald-500/12 text-emerald-700" : "bg-amber-500/12 text-amber-800",
                )}
              >
                {br.isTrue ? "If True" : "If False"} · {br.label}
              </span>
              <p className="mt-1 truncate text-[11px] text-muted-foreground">{br.targetSummary}</p>
            </button>
          ))}

          {/* Rework Arc Badges */}
          {reworkEdges.map((arc) => (
            <div
              key={`${arc.key}-label`}
              className="pointer-events-none absolute z-10 inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-card/95 px-2 py-0.5 text-[10px] font-medium text-emerald-700 shadow-2xs dark:text-emerald-400"
              style={{
                left: `${arc.labelX}px`,
                top: `${arc.labelY}px`,
                transform: "translate(-50%, -50%)",
              }}
            >
              <RotateCcwIcon className="size-2.5" aria-hidden="true" />
              Rework loop (max {arc.maxAttempts})
            </div>
          ))}

          {/* Inline "+" Edge Insertion Controls */}
          {edges.map((edge) => (
            <AddStepEdgeButton
              key={`slot-${edge.slotKey}`}
              canEdit={canEdit}
              slotKey={edge.slotKey}
              x={edge.midX}
              y={edge.midY}
              openSlot={openAddSlot}
              onToggleSlot={setOpenAddSlot}
              onAddStep={(kind) => onAddStep(kind, edge.afterStepId)}
            />
          ))}

          {trailingSlot && (
            <AddStepEdgeButton
              canEdit={canEdit}
              slotKey={trailingSlot.slotKey}
              x={trailingSlot.x}
              y={trailingSlot.y}
              openSlot={openAddSlot}
              onToggleSlot={setOpenAddSlot}
              onAddStep={(kind) => onAddStep(kind, trailingSlot.afterStepId)}
            />
          )}

          {/* Trigger Node */}
          {primaryTrigger && (
            <div
              role="button"
              tabIndex={0}
              data-testid={`canvas-trigger-${primaryTrigger.id}`}
              onPointerDown={(e) => startNodeDrag(e, TRIGGER_NODE_ID, true)}
              onClick={(e) => {
                e.stopPropagation()
                if (suppressNextClickRef.current) return
                onSelect({ kind: "trigger", triggerId: primaryTrigger.id })
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault()
                  onSelect({ kind: "trigger", triggerId: primaryTrigger.id })
                }
              }}
              style={{
                left: `${nodePositions[TRIGGER_NODE_ID]?.x ?? 0}px`,
                top: `${nodePositions[TRIGGER_NODE_ID]?.y ?? 0}px`,
                width: `${NODE_WIDTH}px`,
                minHeight: `${NODE_HEIGHT}px`,
              }}
              className={cn(
                "group absolute z-10 flex cursor-pointer flex-col justify-between rounded-xl border bg-card p-3.5 text-left shadow-xs transition-shadow outline-none focus-visible:ring-2 focus-visible:ring-primary/35",
                "border-l-[3px] border-l-blue-500",
                selection.kind === "trigger" && selection.triggerId === primaryTrigger.id
                  ? "border-blue-500/80 ring-2 ring-blue-500/15 shadow-sm"
                  : "border-border-strong/75 hover:border-blue-400/75 hover:shadow-sm",
              )}
            >
              <div>
                <div className="flex items-start gap-2.5">
                  {primaryTrigger.kind === "connector_event" && primaryTrigger.connectorId ? (
                    primaryTrigger.connectorId === "coco-website" ? (
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-blue-500/25 bg-blue-500/10 text-blue-600 dark:text-blue-400">
                        <GlobeIcon className="size-4" strokeWidth={1.8} aria-hidden="true" />
                      </span>
                    ) : (
                      <ConnectorBrandIcon
                        provider={normalizeConnectorIconKey(primaryTrigger.connectorId)}
                        size={32}
                      />
                    )
                  ) : (
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-blue-500/25 bg-blue-500/10 text-blue-600 dark:text-blue-400">
                      {primaryTrigger.kind === "schedule" ? (
                        <CalendarClockIcon className="size-4" strokeWidth={1.8} aria-hidden="true" />
                      ) : (
                        <PlayIcon className="size-4" strokeWidth={1.8} aria-hidden="true" />
                      )}
                    </span>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
                        Trigger ·{" "}
                        {primaryTrigger.kind === "schedule"
                          ? "Schedule"
                          : primaryTrigger.kind === "connector_event"
                            ? "Event"
                            : "Manual"}
                      </span>
                      <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-muted-foreground">
                        v{primaryTrigger.pinnedVersion}
                      </span>
                    </div>
                    <h3 className="mt-0.5 line-clamp-2 text-[13px] font-semibold leading-snug text-foreground">
                      {primaryTrigger.label}
                    </h3>
                  </div>
                </div>

                <p className="mt-2 line-clamp-2 text-[11.5px] text-muted-foreground">
                  {primaryTrigger.kind === "schedule"
                    ? describeScheduleHuman(primaryTrigger.cronExpr, primaryTrigger.timezone)
                    : primaryTrigger.kind === "connector_event" && primaryTrigger.eventType
                      ? `When ${connectorDisplayName(primaryTrigger.connectorId ?? "channel")} receives ${primaryTrigger.eventType}`
                      : "Starts when you click Run now or ask Ikigai"}
                </p>
              </div>

              <div className="mt-2.5 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 rounded-md border border-border-strong/75 bg-muted/40 px-2 py-0.5 text-[10px] font-medium text-foreground/80">
                  <ZapIcon className="size-2.5 text-blue-500" aria-hidden="true" />
                  Pin sample data
                </span>
                {primaryTrigger.connectorId && expiredSet.has(primaryTrigger.connectorId) && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-danger-soft/75 px-1.5 py-0.5 text-[10px] font-medium text-destructive">
                    <AlertTriangleIcon className="size-3" aria-hidden="true" />
                    Expired
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Workflow Step Nodes */}
          {steps.map((step, index) => {
            const pos = nodePositions[step.id] ?? { x: 0, y: 0 }
            const isSelected = selection.kind === "step" && selection.stepId === step.id
            const isRunning = runningStepId === step.id
            const runStep = stepResultMap.get(step.id)
            const runMeta = runStep ? dryRunStepStatusMeta(runStep.status) : null

            const borderAccent =
              step.kind === "agent"
                ? "border-l-violet-500"
                : step.kind === "quality_gate"
                  ? "border-l-emerald-500"
                  : step.kind === "condition"
                    ? "border-l-amber-500"
                    : step.kind === "human_go"
                      ? "border-l-primary"
                      : "border-l-slate-500"

            const selectedRing =
              step.kind === "agent"
                ? "border-violet-500/80 ring-2 ring-violet-500/15 shadow-sm"
                : step.kind === "quality_gate"
                  ? "border-emerald-500/80 ring-2 ring-emerald-500/15 shadow-sm"
                  : step.kind === "condition"
                    ? "border-amber-500/80 ring-2 ring-amber-500/15 shadow-sm"
                    : step.kind === "human_go"
                      ? "border-primary/80 ring-2 ring-primary/15 shadow-sm"
                      : "border-foreground/60 ring-2 ring-foreground/10 shadow-sm"

            const attachedSkillCount = step.attachedSkillIds?.length ?? 0

            return (
              <div
                key={step.id}
                role="button"
                tabIndex={0}
                data-testid={`canvas-step-${step.id}`}
                data-running={isRunning ? "true" : undefined}
                onPointerDown={(e) => startNodeDrag(e, step.id, false)}
                onClick={(e) => {
                  e.stopPropagation()
                  if (suppressNextClickRef.current) return
                  onSelect({ kind: "step", stepId: step.id })
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault()
                    onSelect({ kind: "step", stepId: step.id })
                  }
                }}
                style={{
                  left: `${pos.x}px`,
                  top: `${pos.y}px`,
                  width: `${NODE_WIDTH}px`,
                  minHeight: `${NODE_HEIGHT}px`,
                }}
                className={cn(
                  "group absolute z-10 flex cursor-pointer flex-col justify-between rounded-xl border bg-card p-3.5 text-left shadow-xs transition-shadow outline-none focus-visible:ring-2 focus-visible:ring-primary/35",
                  "border-l-[3px]",
                  borderAccent,
                  isRunning
                    ? "border-primary ring-2 ring-primary/30 shadow-md"
                    : isSelected
                      ? selectedRing
                      : "border-border-strong/75 hover:border-foreground/40 hover:shadow-sm",
                )}
              >
                {/* Hover/Focus Admin Step Actions */}
                {canEdit && (
                  <div
                    className={cn(
                      "absolute top-2 right-2 z-10 flex items-center gap-0.5 rounded-md border border-border-strong/75 bg-card/95 p-0.5 shadow-2xs transition-opacity",
                      isSelected
                        ? "opacity-100"
                        : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100",
                    )}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      aria-label={`Move ${step.name} up`}
                      disabled={index === 0}
                      onClick={() => onMoveStep(step.id, "up")}
                      className="grid size-5.5 cursor-pointer place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <ArrowUpIcon className="size-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Move ${step.name} down`}
                      disabled={index === steps.length - 1}
                      onClick={() => onMoveStep(step.id, "down")}
                      className="grid size-5.5 cursor-pointer place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <ArrowDownIcon className="size-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${step.name}`}
                      disabled={steps.length <= 1}
                      onClick={() => onRemoveStep(step.id)}
                      className="grid size-5.5 cursor-pointer place-items-center rounded text-muted-foreground hover:bg-danger-soft hover:text-destructive disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <Trash2Icon className="size-3" aria-hidden="true" />
                    </button>
                  </div>
                )}

                <div>
                  {/* Header Row */}
                  <div className="flex items-start gap-2.5 pr-16">
                    {step.kind === "agent" && (() => {
                      const meta = resolveWorkflowAgentMeta(step.agentId)
                      return (
                        <span className="shrink-0 overflow-hidden rounded-full ring-1 ring-border">
                          <AgentArt id={meta.artId} size={32} />
                        </span>
                      )
                    })()}
                    {step.kind === "quality_gate" && (() => {
                      const meta = resolveWorkflowAgentMeta(step.reviewerAgentId)
                      return (
                        <span className="shrink-0 overflow-hidden rounded-full ring-1 ring-emerald-500/40">
                          <AgentArt id={meta.artId} size={32} />
                        </span>
                      )
                    })()}
                    {step.kind === "condition" && (
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400">
                        <GitBranchIcon className="size-4" strokeWidth={1.85} aria-hidden="true" />
                      </span>
                    )}
                    {step.kind === "human_go" && (
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-primary/30 bg-primary/10 text-primary">
                        <ShieldCheckIcon className="size-4" strokeWidth={1.85} aria-hidden="true" />
                      </span>
                    )}
                    {step.kind === "connector_action" &&
                      (step.connectorId === "coco-website" ? (
                        <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-border-strong/75 bg-muted/50 text-foreground">
                          <GlobeIcon className="size-4" strokeWidth={1.8} aria-hidden="true" />
                        </span>
                      ) : (
                        <ConnectorBrandIcon
                          provider={normalizeConnectorIconKey(step.connectorId)}
                          size={32}
                        />
                      ))}

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          Step {index + 1}
                        </span>
                        {step.kind === "agent" && (
                          <span className="rounded bg-violet-500/10 px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-violet-700 dark:text-violet-300">
                            {resolveWorkflowAgentMeta(step.agentId).name} v{step.agentVersion}
                          </span>
                        )}
                        {step.kind === "quality_gate" && (
                          <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-emerald-700 dark:text-emerald-300">
                            {resolveWorkflowAgentMeta(step.reviewerAgentId).name} v{step.reviewerVersion}
                          </span>
                        )}
                        {isRunning && (
                          <span className="inline-flex items-center gap-1 rounded bg-primary/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-primary">
                            <span className="size-1.5 animate-pulse rounded-full bg-primary" />
                            Running
                          </span>
                        )}
                      </div>
                      <h3 className="mt-0.5 line-clamp-2 text-[12.5px] font-semibold leading-snug text-foreground">
                        {step.name}
                      </h3>
                    </div>
                  </div>

                  {/* Body Summary */}
                  <div className="mt-2">
                    {step.kind === "agent" && (
                      <p className="line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
                        {step.promptTemplate}
                      </p>
                    )}
                    {step.kind === "quality_gate" && (
                      <p className="line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
                        {step.checks.length} brand &amp; anti-slop quality checks · Max {step.maxReworkAttempts} reworks
                      </p>
                    )}
                    {step.kind === "condition" && (
                      <p className="line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
                        {step.expressionLabel} ({step.branches.length} branches)
                      </p>
                    )}
                    {step.kind === "human_go" && (
                      <p className="line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
                        Pauses at waiting_go · {step.artifactTitle}
                      </p>
                    )}
                    {step.kind === "connector_action" && (
                      <p className="line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
                        {step.description}
                      </p>
                    )}
                  </div>
                </div>

                {/* Compact Footer Meta Pills */}
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  {attachedSkillCount > 0 && (
                    <span className="inline-flex items-center gap-1 rounded border border-border-strong/70 bg-muted/45 px-1.5 py-0.5 text-[10px] font-medium text-foreground/85">
                      <LayersIcon className="size-2.5 text-muted-foreground" aria-hidden="true" />
                      {attachedSkillCount} {attachedSkillCount === 1 ? "skill" : "skills"}
                    </span>
                  )}

                  {step.mediaTool === "openai_image" && (
                    <span className="inline-flex items-center gap-1 rounded border border-border-strong/70 bg-muted/45 px-1.5 py-0.5 text-[10px] font-medium text-foreground/85">
                      <ImageIcon className="size-2.5 text-primary" aria-hidden="true" />
                      OpenAI Image
                    </span>
                  )}

                  {step.mediaTool === "openai_video_storyboard" && (
                    <span className="inline-flex items-center gap-1 rounded border border-border-strong/70 bg-muted/45 px-1.5 py-0.5 text-[10px] font-medium text-foreground/85">
                      <Wand2Icon className="size-2.5 text-primary" aria-hidden="true" />
                      9:16 Storyboard
                    </span>
                  )}

                  {step.kind === "human_go" && (
                    <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                      Human GO
                    </span>
                  )}

                  {step.kind === "connector_action" && expiredSet.has(step.connectorId) && (
                    <span className="inline-flex items-center gap-1 rounded bg-danger-soft/75 px-1.5 py-0.5 text-[10px] font-medium text-destructive">
                      <AlertTriangleIcon className="size-2.5" aria-hidden="true" />
                      {connectorDisplayName(step.connectorId)} expired
                    </span>
                  )}

                  {runMeta && runStep && (
                    <span
                      data-testid={`step-run-status-${step.id}`}
                      className={cn(
                        "ml-auto inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold",
                        runMeta.badge,
                      )}
                    >
                      {runMeta.label} · {formatDurationMs(runStep.durationMs)}
                    </span>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        {/* Floating Controls Dock (Bottom-Left) */}
        <div
          data-testid="canvas-controls-dock"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-3.5 left-3.5 z-30 flex flex-wrap items-center gap-1 rounded-xl border border-border-strong/85 bg-card/95 p-1 shadow-md backdrop-blur-sm"
        >
          <button
            type="button"
            data-testid="canvas-zoom-out"
            aria-label="Zoom out"
            title="Zoom out (-)"
            disabled={viewport.zoom <= CANVAS_MIN_ZOOM + 0.001}
            onClick={() => handleZoomBy(-0.14)}
            className="grid size-7 cursor-pointer place-items-center rounded-lg text-foreground/80 transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
          >
            <MinusIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
          </button>

          <button
            type="button"
            data-testid="canvas-zoom-reset"
            aria-label={`Zoom ${zoomPercent} percent. Click to reset to 100 percent`}
            title="Reset zoom to 100%"
            onClick={handleResetZoom100}
            className="h-7 min-w-12 cursor-pointer rounded-lg px-2 font-mono text-[11px] font-semibold text-foreground transition-colors hover:bg-muted"
          >
            {zoomPercent}%
          </button>

          <button
            type="button"
            data-testid="canvas-zoom-in"
            aria-label="Zoom in"
            title="Zoom in (+)"
            disabled={viewport.zoom >= CANVAS_MAX_ZOOM - 0.001}
            onClick={() => handleZoomBy(0.14)}
            className="grid size-7 cursor-pointer place-items-center rounded-lg text-foreground/80 transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
          >
            <PlusIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
          </button>

          <span className="mx-0.5 h-4 w-px bg-border" aria-hidden="true" />

          <button
            type="button"
            data-testid="canvas-fit-btn"
            aria-label="Fit to screen"
            title="Fit to screen (0)"
            onClick={() => fitToScreen()}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-foreground/85 transition-colors hover:bg-muted hover:text-foreground"
          >
            <Maximize2Icon className="size-3" strokeWidth={1.9} aria-hidden="true" />
            <span>Fit</span>
          </button>

          <button
            type="button"
            data-testid="canvas-layout-toggle"
            aria-label={`Switch layout to ${direction === "horizontal" ? "Vertical" : "Horizontal"}`}
            title="Toggle Horizontal / Vertical layout"
            onClick={handleToggleDirection}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-foreground/85 transition-colors hover:bg-muted hover:text-foreground"
          >
            {direction === "horizontal" ? (
              <>
                <Columns3Icon className="size-3" strokeWidth={1.9} aria-hidden="true" />
                <span>Horizontal</span>
              </>
            ) : (
              <>
                <Rows3Icon className="size-3" strokeWidth={1.9} aria-hidden="true" />
                <span>Vertical</span>
              </>
            )}
          </button>

          <button
            type="button"
            data-testid="canvas-tidy-btn"
            aria-label="Tidy layout"
            title="Reset node positions and fit"
            onClick={handleTidyLayout}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <RotateCcwIcon className="size-3" strokeWidth={1.9} aria-hidden="true" />
            <span className="hidden sm:inline">Tidy</span>
          </button>

          {canEdit && (
            <>
              <span className="mx-0.5 h-4 w-px bg-border" aria-hidden="true" />
              <div className="relative">
                <button
                  type="button"
                  data-testid="canvas-add-step-btn"
                  aria-expanded={dockAddOpen}
                  onClick={() => setDockAddOpen((o) => !o)}
                  className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg bg-primary px-2.5 text-[11px] font-semibold text-primary-foreground shadow-2xs transition-colors hover:bg-primary/90"
                >
                  <PlusIcon className="size-3.5" strokeWidth={2.2} aria-hidden="true" />
                  <span>Add step</span>
                </button>
                {dockAddOpen && (
                  <div
                    role="menu"
                    data-testid="canvas-add-step-menu"
                    className="absolute bottom-10 left-0 z-50 w-72 rounded-xl border border-border-strong bg-card p-1.5 shadow-xl"
                  >
                    <p className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Add a step to this flow
                    </p>
                    {NON_TECH_STEP_OPTIONS.map((opt) => (
                      <button
                        key={opt.kind}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setDockAddOpen(false)
                          const afterId =
                            selection.kind === "step"
                              ? selection.stepId
                              : steps[steps.length - 1]?.id
                          onAddStep(opt.kind, afterId)
                        }}
                        className="flex w-full cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-muted"
                      >
                        <span className={cn("mt-0.5 inline-flex shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold", opt.tone)}>
                          +
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[12.5px] font-semibold text-foreground">
                            {opt.title}
                          </span>
                          <span className="block text-[11px] leading-snug text-muted-foreground">
                            {opt.hint}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {onToggleInspector && (
            <>
              <span className="mx-0.5 h-4 w-px bg-border" aria-hidden="true" />
              <button
                type="button"
                data-testid="canvas-inspector-toggle"
                aria-pressed={inspectorOpen}
                onClick={onToggleInspector}
                className={cn(
                  "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold transition-colors",
                  inspectorOpen
                    ? "bg-foreground text-background"
                    : "text-foreground/85 hover:bg-muted hover:text-foreground",
                )}
              >
                <SlidersHorizontalIcon className="size-3" strokeWidth={2} aria-hidden="true" />
                <span>{inspectorOpen ? "Hide Inspector" : "Inspector"}</span>
              </button>
            </>
          )}
        </div>

        {/* Interactive Minimap (Bottom-Right, shifted clear of Ikigai bubble & hidden when Inspector open) */}
        <div
          data-testid="canvas-minimap"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className={cn(
            "absolute right-20 bottom-3.5 z-30 hidden overflow-hidden rounded-xl border border-border-strong/85 bg-card/95 p-1.5 shadow-md backdrop-blur-sm transition-opacity md:block",
            inspectorOpen && "pointer-events-none opacity-0",
          )}
        >
          <div className="mb-1 flex items-center justify-between px-1 text-[9.5px] font-semibold uppercase tracking-wide text-muted-foreground">
            <span>Minimap</span>
            <span className="font-mono">{orderedNodeIds.length} nodes</span>
          </div>
          <svg
            width={MINIMAP_WIDTH}
            height={MINIMAP_HEIGHT}
            viewBox={`0 0 ${MINIMAP_WIDTH} ${MINIMAP_HEIGHT}`}
            onClick={handleMinimapClick}
            role="img"
            aria-label="Workflow minimap. Click to pan canvas."
            className="block cursor-crosshair rounded-lg bg-muted/45"
          >
            {minimap.nodes.map((n) => {
              const isSelectedNode =
                (selection.kind === "trigger" && n.id === TRIGGER_NODE_ID) ||
                (selection.kind === "step" && selection.stepId === n.id)
              const isRunningNode = runningStepId === n.id
              return (
                <rect
                  key={n.id}
                  x={n.x}
                  y={n.y}
                  width={Math.max(4, n.width)}
                  height={Math.max(3, n.height)}
                  rx={2}
                  fill={
                    isRunningNode
                      ? "var(--primary)"
                      : isSelectedNode
                        ? "var(--foreground)"
                        : "color-mix(in srgb, var(--foreground) 32%, transparent)"
                  }
                />
              )
            })}
            <rect
              x={minimap.viewport.x}
              y={minimap.viewport.y}
              width={Math.max(8, minimap.viewport.width)}
              height={Math.max(8, minimap.viewport.height)}
              rx={3}
              fill="color-mix(in srgb, var(--primary) 10%, transparent)"
              stroke="var(--primary)"
              strokeWidth={1.25}
            />
          </svg>
        </div>
      </div>
    </div>
  )
}
