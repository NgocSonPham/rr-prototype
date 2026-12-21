// The plan as a flow (Sonny 12/2026): where each node of the Plan & tasks
// canvas goes. One-time steps hang under a "Campaign starts" trigger in layers
// by their dependencies (a step sits one row under the lowest step it waits
// for, so steps that can run together sit side by side). Scheduled and
// event-woken jobs get their own small flow to the right: their trigger, then
// the job, with a dashed line from any step it also waits for.
import type { CrewTask } from "../mock"
import { taskKind, type TaskKind } from "./task-kinds"

export const NODE_W = 272
export const NODE_H = 128
export const TRIGGER_H = 64
const GAP_X = 40
const GAP_Y = 64
const LANE_GAP = 140

export type FlowNode =
  | { id: string; type: "start"; x: number; y: number; w: number; h: number; label: string; detail: string }
  | { id: string; type: "trigger"; x: number; y: number; w: number; h: number; label: string; detail: string; kind: TaskKind }
  | { id: string; type: "task"; x: number; y: number; w: number; h: number; task: CrewTask; kind: TaskKind; event?: string }

export type FlowEdge = { from: string; to: string; dashed?: boolean }

export type Flow = { nodes: FlowNode[]; edges: FlowEdge[]; width: number; height: number }

export function layoutFlow(tasks: CrewTask[]): Flow {
  const kinds = new Map(tasks.map((t) => [t.id, taskKind(t)]))
  const once = tasks.filter((t) => kinds.get(t.id)?.kind === "once")
  const onceIds = new Set(once.map((t) => t.id))
  const depth = new Map<string, number>()
  const depthOf = (t: CrewTask, seen: Set<string> = new Set()): number => {
    const known = depth.get(t.id)
    if (known !== undefined) return known
    if (seen.has(t.id)) return 0
    seen.add(t.id)
    const parents = t.deps.filter((d) => onceIds.has(d)).map((d) => once.find((x) => x.id === d)!)
    const d = parents.length === 0 ? 0 : 1 + Math.max(...parents.map((p) => depthOf(p, seen)))
    depth.set(t.id, d)
    return d
  }
  once.forEach((t) => depthOf(t))
  const layers: CrewTask[][] = []
  for (const t of once) (layers[depth.get(t.id)!] ??= []).push(t)

  const nodes: FlowNode[] = []
  const edges: FlowEdge[] = []
  const widest = Math.max(1, ...layers.map((l) => l.length))
  const mainW = widest * NODE_W + (widest - 1) * GAP_X
  nodes.push({ id: "start", type: "start", x: (mainW - NODE_W) / 2, y: 0, w: NODE_W, h: TRIGGER_H, label: "Campaign starts", detail: "Runs the plan below, each step once" })
  let y = TRIGGER_H + GAP_Y
  layers.forEach((layer) => {
    const w = layer.length * NODE_W + (layer.length - 1) * GAP_X
    layer.forEach((t, i) => {
      nodes.push({ id: t.id, type: "task", x: (mainW - w) / 2 + i * (NODE_W + GAP_X), y, w: NODE_W, h: NODE_H, task: t, kind: "once" })
      const parents = t.deps.filter((d) => onceIds.has(d))
      if (parents.length === 0) edges.push({ from: "start", to: t.id })
      for (const d of parents) edges.push({ from: d, to: t.id })
    })
    y += NODE_H + GAP_Y
  })
  let height = y - GAP_Y

  const others = tasks.filter((t) => kinds.get(t.id)?.kind !== "once")
  const laneX = mainW + LANE_GAP
  let ly = 0
  for (const t of others) {
    const k = kinds.get(t.id)!
    const trig = `trigger:${t.id}`
    nodes.push({ id: trig, type: "trigger", x: laneX, y: ly, w: NODE_W, h: TRIGGER_H, label: k.kind === "recurring" ? "On a schedule" : "When something happens", detail: k.event ?? "At a fixed rhythm", kind: k.kind })
    nodes.push({ id: t.id, type: "task", x: laneX, y: ly + TRIGGER_H + GAP_Y / 2, w: NODE_W, h: NODE_H, task: t, kind: k.kind, ...(k.event ? { event: k.event } : {}) })
    edges.push({ from: trig, to: t.id })
    for (const d of t.deps) if (tasks.some((x) => x.id === d)) edges.push({ from: d, to: t.id, dashed: true })
    ly += TRIGGER_H + GAP_Y / 2 + NODE_H + GAP_Y
  }
  height = Math.max(height, ly - GAP_Y)
  return { nodes, edges, width: others.length > 0 ? laneX + NODE_W : mainW, height }
}
