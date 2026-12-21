export type CanvasPoint = { x: number; y: number }
export type CanvasViewport = { x: number; y: number; zoom: number }
export type CanvasNodeBox = { id: string; x: number; y: number; width: number; height: number }
export type CanvasLayoutDirection = "horizontal" | "vertical"

export const CANVAS_MIN_ZOOM = 0.35
export const CANVAS_MAX_ZOOM = 1.8
export const CANVAS_DEFAULT_ZOOM = 0.92

export type CanvasMinimapNodeRect = CanvasNodeBox
export type CanvasMinimapRect = { x: number; y: number; width: number; height: number }

export type CanvasMinimapProjection = {
  scale: number
  offsetX: number
  offsetY: number
  nodes: CanvasMinimapNodeRect[]
  viewport: CanvasMinimapRect
}

function round(value: number, precision = 2): number {
  const factor = 10 ** precision
  return Math.round(value * factor) / factor
}

function formatNumber(value: number): string {
  const rounded = round(value)
  return Object.is(rounded, -0) ? "0" : String(rounded)
}

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return CANVAS_DEFAULT_ZOOM
  return Math.min(CANVAS_MAX_ZOOM, Math.max(CANVAS_MIN_ZOOM, zoom))
}

/**
 * Zoom while keeping the world point under the given screen anchor stationary.
 */
export function zoomAroundPoint(
  viewport: CanvasViewport,
  nextZoom: number,
  anchorScreenPoint: CanvasPoint,
): CanvasViewport {
  const currentZoom =
    Number.isFinite(viewport.zoom) && viewport.zoom > 0 ? viewport.zoom : 1
  const zoom = clampZoom(nextZoom)
  const worldX = (anchorScreenPoint.x - viewport.x) / currentZoom
  const worldY = (anchorScreenPoint.y - viewport.y) / currentZoom
  return {
    x: anchorScreenPoint.x - worldX * zoom,
    y: anchorScreenPoint.y - worldY * zoom,
    zoom,
  }
}

export function pinchDistance(p1: CanvasPoint, p2: CanvasPoint): number {
  return Math.hypot(p2.x - p1.x, p2.y - p1.y)
}

export function pinchMidpoint(p1: CanvasPoint, p2: CanvasPoint): CanvasPoint {
  return { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }
}

export type CanvasAutoLayoutOptions = {
  nodeWidth?: number
  nodeHeight?: number
  gapX?: number
  gapY?: number
}

export function computeAutoLayout(
  nodeIds: readonly string[],
  direction: CanvasLayoutDirection,
  options: CanvasAutoLayoutOptions = {},
): Record<string, CanvasPoint> {
  const nodeWidth = options.nodeWidth ?? 240
  const nodeHeight = options.nodeHeight ?? 112
  const gapX = options.gapX ?? 80
  const gapY = options.gapY ?? 56
  const positions: Record<string, CanvasPoint> = {}
  nodeIds.forEach((id, index) => {
    if (direction === "horizontal") {
      positions[id] = { x: index * (nodeWidth + gapX), y: 0 }
    } else {
      positions[id] = { x: 0, y: index * (nodeHeight + gapY) }
    }
  })
  return positions
}

export function computeFitViewport(
  nodes: readonly CanvasNodeBox[],
  containerWidth: number,
  containerHeight: number,
  padding = 48,
): CanvasViewport {
  const safePadding = Math.max(0, padding)
  if (
    nodes.length === 0 ||
    !Number.isFinite(containerWidth) ||
    !Number.isFinite(containerHeight) ||
    containerWidth <= 0 ||
    containerHeight <= 0
  ) {
    return { x: 0, y: 0, zoom: CANVAS_DEFAULT_ZOOM }
  }
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  for (const node of nodes) {
    minX = Math.min(minX, node.x)
    minY = Math.min(minY, node.y)
    maxX = Math.max(maxX, node.x + node.width)
    maxY = Math.max(maxY, node.y + node.height)
  }
  const contentWidth = Math.max(1, maxX - minX)
  const contentHeight = Math.max(1, maxY - minY)
  const availableWidth = Math.max(1, containerWidth - safePadding * 2)
  const availableHeight = Math.max(1, containerHeight - safePadding * 2)
  const zoom = clampZoom(Math.min(availableWidth / contentWidth, availableHeight / contentHeight))
  const renderedWidth = contentWidth * zoom
  const renderedHeight = contentHeight * zoom
  return {
    x: round((containerWidth - renderedWidth) / 2 - minX * zoom),
    y: round((containerHeight - renderedHeight) / 2 - minY * zoom),
    zoom,
  }
}

export function computeBezierEdgePath(
  from: CanvasPoint,
  to: CanvasPoint,
  direction: CanvasLayoutDirection,
): string {
  if (direction === "horizontal") {
    const handle = Math.max(40, Math.abs(to.x - from.x) * 0.5)
    return [
      `M ${formatNumber(from.x)} ${formatNumber(from.y)}`,
      `C ${formatNumber(from.x + handle)} ${formatNumber(from.y)},`,
      `${formatNumber(to.x - handle)} ${formatNumber(to.y)},`,
      `${formatNumber(to.x)} ${formatNumber(to.y)}`,
    ].join(" ")
  }
  const handle = Math.max(40, Math.abs(to.y - from.y) * 0.5)
  return [
    `M ${formatNumber(from.x)} ${formatNumber(from.y)}`,
    `C ${formatNumber(from.x)} ${formatNumber(from.y + handle)},`,
    `${formatNumber(to.x)} ${formatNumber(to.y - handle)},`,
    `${formatNumber(to.x)} ${formatNumber(to.y)}`,
  ].join(" ")
}

export function computeReworkLoopPath(
  from: CanvasPoint,
  to: CanvasPoint,
  direction: CanvasLayoutDirection,
): string {
  if (direction === "horizontal") {
    const lift = Math.max(72, Math.abs(from.x - to.x) * 0.12 + 48)
    return [
      `M ${formatNumber(from.x)} ${formatNumber(from.y)}`,
      `C ${formatNumber(from.x)} ${formatNumber(from.y + lift)},`,
      `${formatNumber(to.x)} ${formatNumber(to.y + lift)},`,
      `${formatNumber(to.x)} ${formatNumber(to.y)}`,
    ].join(" ")
  }
  const lift = Math.max(72, Math.abs(from.y - to.y) * 0.12 + 48)
  return [
    `M ${formatNumber(from.x)} ${formatNumber(from.y)}`,
    `C ${formatNumber(from.x + lift)} ${formatNumber(from.y)},`,
    `${formatNumber(to.x + lift)} ${formatNumber(to.y)},`,
    `${formatNumber(to.x)} ${formatNumber(to.y)}`,
  ].join(" ")
}

export function computeMinimapProjection(
  nodes: readonly CanvasNodeBox[],
  viewport: CanvasViewport,
  containerWidth: number,
  containerHeight: number,
  mapWidth: number,
  mapHeight: number,
): CanvasMinimapProjection {
  const zoom = Number.isFinite(viewport.zoom) && viewport.zoom > 0 ? viewport.zoom : 1
  const safeContainerWidth = Math.max(1, Number.isFinite(containerWidth) ? containerWidth : 1)
  const safeContainerHeight = Math.max(1, Number.isFinite(containerHeight) ? containerHeight : 1)
  const safeMapWidth = Math.max(1, Number.isFinite(mapWidth) ? mapWidth : 1)
  const safeMapHeight = Math.max(1, Number.isFinite(mapHeight) ? mapHeight : 1)
  const visibleWorld: CanvasMinimapRect = {
    x: -viewport.x / zoom,
    y: -viewport.y / zoom,
    width: safeContainerWidth / zoom,
    height: safeContainerHeight / zoom,
  }

  let minX = visibleWorld.x
  let minY = visibleWorld.y
  let maxX = visibleWorld.x + visibleWorld.width
  let maxY = visibleWorld.y + visibleWorld.height
  for (const node of nodes) {
    minX = Math.min(minX, node.x)
    minY = Math.min(minY, node.y)
    maxX = Math.max(maxX, node.x + node.width)
    maxY = Math.max(maxY, node.y + node.height)
  }
  const worldWidth = Math.max(1, maxX - minX)
  const worldHeight = Math.max(1, maxY - minY)
  const margin = 6
  const availableWidth = Math.max(1, safeMapWidth - margin * 2)
  const availableHeight = Math.max(1, safeMapHeight - margin * 2)
  const scale = Math.min(availableWidth / worldWidth, availableHeight / worldHeight)
  const renderedWidth = worldWidth * scale
  const renderedHeight = worldHeight * scale
  const offsetX = margin + (availableWidth - renderedWidth) / 2
  const offsetY = margin + (availableHeight - renderedHeight) / 2
  const project = (x: number, y: number, width: number, height: number): CanvasMinimapRect => ({
    x: round(offsetX + (x - minX) * scale),
    y: round(offsetY + (y - minY) * scale),
    width: round(width * scale),
    height: round(height * scale),
  })
  return {
    scale,
    offsetX: round(offsetX),
    offsetY: round(offsetY),
    nodes: nodes.map((node) => ({
      id: node.id,
      ...project(node.x, node.y, node.width, node.height),
    })),
    viewport: project(visibleWorld.x, visibleWorld.y, visibleWorld.width, visibleWorld.height),
  }
}
