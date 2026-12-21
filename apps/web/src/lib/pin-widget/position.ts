import type { FloatingPoint, ViewportSize } from "./types"

export const ORB_SIZE = 52
export const EDGE_MARGIN = 16
export const DRAG_THRESHOLD_PX = 5

const DEFAULT_ORB_OFFSET = 24
const POPOVER_GAP = 12
const POSITION_STORAGE_PREFIX = "rr.pinWidget.pos."

export function getDefaultFloatingPosition(viewport: ViewportSize): FloatingPoint {
  return {
    x: viewport.width - ORB_SIZE - DEFAULT_ORB_OFFSET,
    y: viewport.height - ORB_SIZE - DEFAULT_ORB_OFFSET,
  }
}

export function clampFloatingPosition(
  pos: FloatingPoint,
  viewport: ViewportSize,
  orbSize: number = ORB_SIZE,
  margin: number = EDGE_MARGIN,
): FloatingPoint {
  const safeMargin = Math.max(0, margin)
  const minX = safeMargin
  const maxX = viewport.width - orbSize - safeMargin
  const minY = safeMargin
  const maxY = viewport.height - orbSize - safeMargin
  const x = Number.isFinite(pos.x) ? pos.x : minX
  const y = Number.isFinite(pos.y) ? pos.y : minY

  if (maxX < minX || maxY < minY) {
    // Viewport is smaller than the orb + margins; keep the orb inside the viewport.
    const hardMaxX = Math.max(0, viewport.width - orbSize)
    const hardMaxY = Math.max(0, viewport.height - orbSize)
    return {
      x: Math.min(Math.max(x, 0), hardMaxX),
      y: Math.min(Math.max(y, 0), hardMaxY),
    }
  }

  return {
    x: Math.min(Math.max(x, minX), maxX),
    y: Math.min(Math.max(y, minY), maxY),
  }
}

export function isDragGesture(
  start: FloatingPoint,
  current: FloatingPoint,
  threshold: number = DRAG_THRESHOLD_PX,
): boolean {
  const distance = Math.hypot(current.x - start.x, current.y - start.y)
  return distance >= threshold
}

export function getHoverFanDirection(
  orbPos: FloatingPoint,
  viewport: ViewportSize,
): { horizontal: "left" | "right"; vertical: "up" | "down" } {
  const centerX = orbPos.x + ORB_SIZE / 2
  const centerY = orbPos.y + ORB_SIZE / 2
  return {
    horizontal: centerX > viewport.width / 2 ? "left" : "right",
    vertical: centerY > viewport.height / 2 ? "up" : "down",
  }
}

function clampWithinViewport(
  value: number,
  viewportSize: number,
  itemSize: number,
  margin: number = EDGE_MARGIN,
): number {
  const min = Math.max(0, margin)
  const max = viewportSize - itemSize - min
  if (max < min) {
    const hardMax = Math.max(0, viewportSize - itemSize)
    return Math.min(Math.max(value, 0), hardMax)
  }
  return Math.min(Math.max(value, min), max)
}

export function getPopoverPosition(
  orbPos: FloatingPoint,
  viewport: ViewportSize,
  popoverSize: { width: number; height: number },
): FloatingPoint {
  const { width: popoverWidth, height: popoverHeight } = popoverSize
  const rightCandidate = orbPos.x + ORB_SIZE + POPOVER_GAP
  const leftCandidate = orbPos.x - popoverWidth - POPOVER_GAP
  const maxRight = viewport.width - EDGE_MARGIN

  let x: number
  if (rightCandidate + popoverWidth <= maxRight) {
    x = rightCandidate
  } else if (leftCandidate >= EDGE_MARGIN) {
    x = leftCandidate
  } else {
    x = orbPos.x + ORB_SIZE - popoverWidth
  }

  const aboveCandidate = orbPos.y - popoverHeight - POPOVER_GAP
  const belowCandidate = orbPos.y + ORB_SIZE + POPOVER_GAP
  const maxBottom = viewport.height - EDGE_MARGIN

  let y: number
  if (aboveCandidate >= EDGE_MARGIN) {
    y = aboveCandidate
  } else if (belowCandidate + popoverHeight <= maxBottom) {
    y = belowCandidate
  } else {
    y = aboveCandidate
  }

  return {
    x: clampWithinViewport(x, viewport.width, popoverWidth, EDGE_MARGIN),
    y: clampWithinViewport(y, viewport.height, popoverHeight, EDGE_MARGIN),
  }
}

function safeLocalStorage(): Storage | null {
  if (typeof window === "undefined") return null
  try {
    return window.localStorage ?? null
  } catch {
    return null
  }
}

export function loadFloatingPosition(orgSlug: string, viewport: ViewportSize): FloatingPoint {
  const fallback = clampFloatingPosition(getDefaultFloatingPosition(viewport), viewport)
  const storage = safeLocalStorage()
  if (!storage) return fallback
  try {
    const raw = storage.getItem(`${POSITION_STORAGE_PREFIX}${orgSlug}`)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as { x?: unknown; y?: unknown }
    if (
      !parsed ||
      typeof parsed.x !== "number" ||
      typeof parsed.y !== "number" ||
      !Number.isFinite(parsed.x) ||
      !Number.isFinite(parsed.y)
    ) {
      return fallback
    }
    return clampFloatingPosition({ x: parsed.x, y: parsed.y }, viewport)
  } catch {
    return fallback
  }
}

export function saveFloatingPosition(orgSlug: string, pos: FloatingPoint): void {
  const storage = safeLocalStorage()
  if (!storage) return
  if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return
  try {
    storage.setItem(
      `${POSITION_STORAGE_PREFIX}${orgSlug}`,
      JSON.stringify({ x: pos.x, y: pos.y }),
    )
  } catch {
    // Ignore quota/privacy errors.
  }
}
