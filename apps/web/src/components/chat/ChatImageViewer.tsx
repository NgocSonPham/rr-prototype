"use client"

import {
  Download,
  LoaderCircle,
  MapPin,
  Minus,
  Paperclip,
  Pencil,
  Plus,
  Square,
  Trash2,
  Undo2,
  X,
} from "lucide-react"
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react"
import { createPortal } from "react-dom"

export type ImagePoint = { x: number; y: number }
export type AnnotateTool = "brush" | "box" | "pin"
export type ImageZoomMode = "fit" | 1 | 1.5

export type ImageAnnotation =
  | { kind: "brush"; color: string; width: number; points: ImagePoint[] }
  | { kind: "box"; color: string; width: number; start: ImagePoint; end: ImagePoint }
  | { kind: "pin"; color: string; point: ImagePoint }

export const ANNOTATION_COLORS = [
  { id: "crimson", label: "Crimson", hex: "#d51027" },
  { id: "amber", label: "Amber", hex: "#f59e0b" },
  { id: "cobalt", label: "Cobalt", hex: "#2563eb" },
] as const

const ZOOM_STEPS: readonly ImageZoomMode[] = ["fit", 1, 1.5]
const MAX_EXPORT_DIM = 2048

export function clampNormalized(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(1, Math.max(0, value))
}

export function toNormalizedPoint(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
): ImagePoint {
  if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 }
  return {
    x: clampNormalized((clientX - rect.left) / rect.width),
    y: clampNormalized((clientY - rect.top) / rect.height),
  }
}

export function makeAnnotatedFilename(originalName: string): string {
  const trimmed = originalName.trim() || "image"
  const lastDot = trimmed.lastIndexOf(".")
  const base = lastDot > 0 ? trimmed.slice(0, lastDot) : trimmed
  const cleanBase = base.replace(/-annotated$/i, "") || "image"
  return `${cleanBase}-annotated.png`
}

export function pushAnnotation(
  stack: readonly ImageAnnotation[],
  item: ImageAnnotation,
): ImageAnnotation[] {
  return [...stack, item]
}

export function undoAnnotation(stack: readonly ImageAnnotation[]): ImageAnnotation[] {
  return stack.length > 0 ? stack.slice(0, -1) : []
}

export function clearAnnotations(): ImageAnnotation[] {
  return []
}

export function classifyAttachmentStrategy(
  annotations: readonly ImageAnnotation[],
): { kind: "original" } | { kind: "pin"; point: ImagePoint } | { kind: "composite" } {
  if (annotations.length === 0) return { kind: "original" }
  if (annotations.length === 1 && annotations[0].kind === "pin") {
    return { kind: "pin", point: annotations[0].point }
  }
  return { kind: "composite" }
}

export function computeExportDimensions(
  naturalWidth: number,
  naturalHeight: number,
  maxDim = MAX_EXPORT_DIM,
): { width: number; height: number } {
  const w = Math.max(1, Math.round(naturalWidth))
  const h = Math.max(1, Math.round(naturalHeight))
  const largest = Math.max(w, h)
  if (largest <= maxDim) return { width: w, height: h }
  const ratio = maxDim / largest
  return {
    width: Math.max(1, Math.round(w * ratio)),
    height: Math.max(1, Math.round(h * ratio)),
  }
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
) {
  const r = Math.min(radius, Math.abs(w) / 2, Math.abs(h) / 2)
  const x0 = Math.min(x, x + w)
  const y0 = Math.min(y, y + h)
  const aw = Math.abs(w)
  const ah = Math.abs(h)
  ctx.beginPath()
  ctx.moveTo(x0 + r, y0)
  ctx.arcTo(x0 + aw, y0, x0 + aw, y0 + ah, r)
  ctx.arcTo(x0 + aw, y0 + ah, x0, y0 + ah, r)
  ctx.arcTo(x0, y0 + ah, x0, y0, r)
  ctx.arcTo(x0, y0, x0 + aw, y0, r)
  ctx.closePath()
}

export function drawAnnotationsOnContext(
  ctx: CanvasRenderingContext2D,
  annotations: readonly ImageAnnotation[],
  width: number,
  height: number,
) {
  const scale = Math.max(0.75, Math.max(width, height) / 640)
  let pinNumber = 0

  for (const item of annotations) {
    ctx.save()
    if (item.kind === "brush") {
      if (item.points.length === 0) {
        ctx.restore()
        continue
      }
      ctx.strokeStyle = item.color
      ctx.fillStyle = item.color
      ctx.lineWidth = item.width * scale
      ctx.lineCap = "round"
      ctx.lineJoin = "round"

      if (item.points.length === 1) {
        const p = item.points[0]
        ctx.beginPath()
        ctx.arc(p.x * width, p.y * height, (item.width * scale) / 2, 0, Math.PI * 2)
        ctx.fill()
      } else {
        ctx.beginPath()
        const first = item.points[0]
        ctx.moveTo(first.x * width, first.y * height)
        for (let i = 1; i < item.points.length - 1; i++) {
          const cur = item.points[i]
          const next = item.points[i + 1]
          const midX = ((cur.x + next.x) / 2) * width
          const midY = ((cur.y + next.y) / 2) * height
          ctx.quadraticCurveTo(cur.x * width, cur.y * height, midX, midY)
        }
        const last = item.points[item.points.length - 1]
        ctx.lineTo(last.x * width, last.y * height)
        ctx.stroke()
      }
    } else if (item.kind === "box") {
      const sx = item.start.x * width
      const sy = item.start.y * height
      const ex = item.end.x * width
      const ey = item.end.y * height
      const strokeW = item.width * scale
      drawRoundedRectPath(ctx, sx, sy, ex - sx, ey - sy, 8 * scale)
      ctx.globalAlpha = 0.12
      ctx.fillStyle = item.color
      ctx.fill()
      ctx.globalAlpha = 1
      ctx.strokeStyle = item.color
      ctx.lineWidth = strokeW
      ctx.stroke()
    } else if (item.kind === "pin") {
      pinNumber += 1
      const px = item.point.x * width
      const py = item.point.y * height
      const radius = 12 * scale

      // Soft outer halo
      ctx.beginPath()
      ctx.arc(px, py, radius + 4 * scale, 0, Math.PI * 2)
      ctx.fillStyle = item.color
      ctx.globalAlpha = 0.22
      ctx.fill()
      ctx.globalAlpha = 1

      // Crisp pin body with white ring
      ctx.beginPath()
      ctx.arc(px, py, radius, 0, Math.PI * 2)
      ctx.fillStyle = item.color
      ctx.fill()
      ctx.lineWidth = 2.5 * scale
      ctx.strokeStyle = "#ffffff"
      ctx.stroke()

      // Pin number
      ctx.fillStyle = "#ffffff"
      ctx.font = `700 ${Math.round(11 * scale)}px system-ui, -apple-system, sans-serif`
      ctx.textAlign = "center"
      ctx.textBaseline = "middle"
      ctx.fillText(String(pinNumber), px, py + 0.5 * scale)
    }
    ctx.restore()
  }
}

export type ChatImageViewerProps = {
  open: boolean
  initialMode?: "view" | "annotate"
  src: string
  filename: string
  meta?: string
  imageFilter?: string
  onClose: () => void
  onAttachOriginal?: () => void
  onAttachPin?: (point: ImagePoint) => void | Promise<void>
  onAttachAnnotatedFile?: (file: File) => void | Promise<void>
}

export function ChatImageViewer({
  open,
  initialMode = "view",
  src,
  filename,
  meta,
  imageFilter,
  onClose,
  onAttachOriginal,
  onAttachPin,
  onAttachAnnotatedFile,
}: ChatImageViewerProps) {
  const [mode, setMode] = useState<"view" | "annotate">(initialMode)
  const [zoom, setZoom] = useState<ImageZoomMode>("fit")
  const [tool, setTool] = useState<AnnotateTool>("brush")
  const [color, setColor] = useState<string>(ANNOTATION_COLORS[0].hex)
  const [annotations, setAnnotations] = useState<ImageAnnotation[]>([])
  const [activeDraft, setActiveDraft] = useState<ImageAnnotation | null>(null)
  const [attaching, setAttaching] = useState(false)
  const [attachError, setAttachError] = useState("")
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 })
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 })
  const [confirmDiscard, setConfirmDiscard] = useState(false)

  const imgRef = useRef<HTMLImageElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const activePointerId = useRef<number | null>(null)
  const prevFocusRef = useRef<HTMLElement | null>(null)

  // Reset state whenever opened
  useEffect(() => {
    if (!open) return
    prevFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.body.style.overflow = prevOverflow
      prevFocusRef.current?.focus()
    }
  }, [open])

  const syncCanvasMetrics = useCallback(() => {
    const img = imgRef.current
    if (!img) return
    const w = img.clientWidth
    const h = img.clientHeight
    if (w > 0 && h > 0) {
      setStageSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }))
    }
  }, [])

  useLayoutEffect(() => {
    if (!open || mode !== "annotate") return
    const img = imgRef.current
    if (!img) return
    syncCanvasMetrics()
    if (typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(() => syncCanvasMetrics())
    observer.observe(img)
    return () => observer.disconnect()
  }, [open, mode, syncCanvasMetrics])

  // Render vector annotations onto the live overlay canvas
  useLayoutEffect(() => {
    if (!open || mode !== "annotate") return
    const canvas = canvasRef.current
    if (!canvas || stageSize.w <= 0 || stageSize.h <= 0) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const pixelW = Math.round(stageSize.w * dpr)
    const pixelH = Math.round(stageSize.h * dpr)
    if (canvas.width !== pixelW || canvas.height !== pixelH) {
      canvas.width = pixelW
      canvas.height = pixelH
    }
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, stageSize.w, stageSize.h)
    const list = activeDraft ? [...annotations, activeDraft] : annotations
    drawAnnotationsOnContext(ctx, list, stageSize.w, stageSize.h)
  }, [open, mode, stageSize, annotations, activeDraft])

  const handleExitAnnotate = useCallback(() => {
    setAttachError("")
    setActiveDraft(null)
    setConfirmDiscard(false)
    if (initialMode === "annotate") {
      onClose()
    } else {
      setAnnotations([])
      setMode("view")
    }
  }, [initialMode, onClose])

  const requestCancelAnnotate = useCallback(() => {
    if (attaching) return
    if (annotations.length > 0 && !confirmDiscard) {
      setConfirmDiscard(true)
      return
    }
    handleExitAnnotate()
  }, [attaching, annotations.length, confirmDiscard, handleExitAnnotate])

  // Keyboard shortcuts: Escape + Undo (Cmd/Ctrl+Z)
  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault()
        e.stopPropagation()
        if (mode === "annotate") {
          requestCancelAnnotate()
        } else {
          onClose()
        }
        return
      }
      if (mode === "annotate" && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault()
        setConfirmDiscard(false)
        setAnnotations((prev) => undoAnnotation(prev))
      }
    }
    window.addEventListener("keydown", onKeyDown, true)
    return () => window.removeEventListener("keydown", onKeyDown, true)
  }, [open, mode, onClose, requestCancelAnnotate])

  const onCanvasPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (attaching || e.button > 0) return
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const pt = toNormalizedPoint(e.clientX, e.clientY, rect)
    setConfirmDiscard(false)
    setAttachError("")

    if (tool === "pin") {
      setAnnotations((prev) => pushAnnotation(prev, { kind: "pin", color, point: pt }))
      return
    }

    canvas.setPointerCapture(e.pointerId)
    activePointerId.current = e.pointerId
    if (tool === "brush") {
      setActiveDraft({ kind: "brush", color, width: 3.5, points: [pt] })
    } else {
      setActiveDraft({ kind: "box", color, width: 3, start: pt, end: pt })
    }
  }

  const onCanvasPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (activePointerId.current !== e.pointerId || !activeDraft) return
    const canvas = canvasRef.current
    if (!canvas) return
    const pt = toNormalizedPoint(e.clientX, e.clientY, canvas.getBoundingClientRect())
    if (activeDraft.kind === "brush") {
      const last = activeDraft.points[activeDraft.points.length - 1]
      if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 0.002) return
      setActiveDraft({ ...activeDraft, points: [...activeDraft.points, pt] })
    } else if (activeDraft.kind === "box") {
      setActiveDraft({ ...activeDraft, end: pt })
    }
  }

  const finishStroke = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (activePointerId.current !== e.pointerId) return
    activePointerId.current = null
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
    if (!activeDraft) return
    const draft = activeDraft
    setActiveDraft(null)
    if (
      draft.kind === "box" &&
      Math.abs(draft.end.x - draft.start.x) < 0.008 &&
      Math.abs(draft.end.y - draft.start.y) < 0.008
    ) {
      return
    }
    setAnnotations((prev) => pushAnnotation(prev, draft))
  }

  const handleAttach = async () => {
    if (attaching) return
    setAttachError("")
    const strategy = classifyAttachmentStrategy(annotations)

    if (strategy.kind === "original") {
      onAttachOriginal?.()
      onClose()
      return
    }

    if (strategy.kind === "pin" && onAttachPin) {
      setAttaching(true)
      try {
        await onAttachPin(strategy.point)
        onClose()
      } catch (e) {
        setAttachError(e instanceof Error && e.message ? e.message : "Could not attach pin.")
      } finally {
        setAttaching(false)
      }
      return
    }

    if (!onAttachAnnotatedFile) return
    setAttaching(true)
    try {
      const sourceImg = imgRef.current
      if (!sourceImg || !sourceImg.naturalWidth || !sourceImg.naturalHeight) {
        throw new Error("Image is still loading. Please try again.")
      }
      const dims = computeExportDimensions(sourceImg.naturalWidth, sourceImg.naturalHeight)
      const exportCanvas = document.createElement("canvas")
      exportCanvas.width = dims.width
      exportCanvas.height = dims.height
      const ctx = exportCanvas.getContext("2d")
      if (!ctx) throw new Error("Could not prepare image export.")
      if (imageFilter) ctx.filter = imageFilter
      ctx.drawImage(sourceImg, 0, 0, dims.width, dims.height)
      ctx.filter = "none"
      drawAnnotationsOnContext(ctx, annotations, dims.width, dims.height)

      const blob = await new Promise<Blob>((resolve, reject) =>
        exportCanvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("Could not encode annotated PNG."))),
          "image/png",
        ),
      )
      const file = new File([blob], makeAnnotatedFilename(filename), { type: "image/png" })
      await onAttachAnnotatedFile(file)
      onClose()
    } catch (e) {
      setAttachError(e instanceof Error && e.message ? e.message : "Could not attach annotated image.")
    } finally {
      setAttaching(false)
    }
  }

  const cycleZoom = () => {
    const idx = ZOOM_STEPS.indexOf(zoom)
    setZoom(ZOOM_STEPS[(idx + 1) % ZOOM_STEPS.length])
  }

  const stepZoom = (delta: -1 | 1) => {
    const idx = ZOOM_STEPS.indexOf(zoom)
    const next = Math.min(ZOOM_STEPS.length - 1, Math.max(0, idx + delta))
    setZoom(ZOOM_STEPS[next])
  }

  if (!open || typeof document === "undefined") return null

  const zoomLabel = zoom === "fit" ? "Fit" : `${Math.round(zoom * 100)}%`
  const canZoomOut = ZOOM_STEPS.indexOf(zoom) > 0
  const canZoomIn = ZOOM_STEPS.indexOf(zoom) < ZOOM_STEPS.length - 1

  const zoomedStyle =
    mode === "view" && zoom !== "fit" && naturalSize.w > 0 && naturalSize.h > 0
      ? {
          width: `${Math.round(naturalSize.w * zoom)}px`,
          height: `${Math.round(naturalSize.h * zoom)}px`,
          maxWidth: "none",
          maxHeight: "none",
          filter: imageFilter,
        }
      : { filter: imageFilter }

  return createPortal(
    <div
      className="rr-img-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={filename}
      data-mode={mode}
      onClick={(e) => {
        if (mode === "view" && e.target === e.currentTarget) onClose()
      }}
    >
      <header className="rr-img-lightbox-bar">
        {mode === "annotate" ? (
          <>
            <div className="rr-img-pill-group" role="toolbar" aria-label="Annotation tools">
              {(
                [
                  ["brush", Pencil, "Brush"],
                  ["box", Square, "Box"],
                  ["pin", MapPin, "Pin"],
                ] as const
              ).map(([id, Icon, label]) => (
                <button
                  key={id}
                  type="button"
                  className="rr-img-pill-btn"
                  aria-pressed={tool === id}
                  title={label}
                  onClick={() => setTool(id)}
                >
                  <Icon size={15} aria-hidden="true" />
                  <span className="rr-img-pill-label">{label}</span>
                </button>
              ))}

              <span className="rr-img-pill-sep" aria-hidden="true" />

              <div className="rr-img-swatches" role="radiogroup" aria-label="Ink color">
                {ANNOTATION_COLORS.map((swatch) => (
                  <button
                    key={swatch.id}
                    type="button"
                    role="radio"
                    aria-checked={color === swatch.hex}
                    aria-label={swatch.label}
                    title={swatch.label}
                    className="rr-img-swatch"
                    style={{ background: swatch.hex }}
                    onClick={() => setColor(swatch.hex)}
                  />
                ))}
              </div>

              <span className="rr-img-pill-sep" aria-hidden="true" />

              <button
                type="button"
                className="rr-img-pill-btn"
                aria-label="Undo"
                title="Undo (⌘Z)"
                disabled={annotations.length === 0 || attaching}
                onClick={() => {
                  setConfirmDiscard(false)
                  setAnnotations((prev) => undoAnnotation(prev))
                }}
              >
                <Undo2 size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="rr-img-pill-btn"
                aria-label="Clear annotations"
                title="Clear all"
                disabled={annotations.length === 0 || attaching}
                onClick={() => {
                  setConfirmDiscard(false)
                  setAnnotations(clearAnnotations())
                }}
              >
                <Trash2 size={15} aria-hidden="true" />
              </button>
            </div>

            <div className="rr-img-pill-actions">
              {confirmDiscard ? (
                <div className="rr-img-discard-pill" role="group" aria-label="Discard annotations?">
                  <span>Discard drawing?</span>
                  <button type="button" className="rr-img-discard-yes" onClick={handleExitAnnotate}>
                    Discard
                  </button>
                  <button type="button" className="rr-img-discard-no" onClick={() => setConfirmDiscard(false)}>
                    Keep editing
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="rr-img-pill-btn rr-img-pill-btn--surface"
                  disabled={attaching}
                  onClick={requestCancelAnnotate}
                >
                  Cancel
                </button>
              )}
              <button
                type="button"
                className="rr-img-attach-btn"
                disabled={attaching}
                aria-busy={attaching || undefined}
                onClick={() => void handleAttach()}
              >
                {attaching ? (
                  <LoaderCircle size={15} className="rr-chat-spin" aria-hidden="true" />
                ) : (
                  <Paperclip size={15} aria-hidden="true" />
                )}
                <span>{attaching ? "Attaching…" : "Attach to chat"}</span>
              </button>
            </div>
          </>
        ) : (
          <div className="rr-img-pill-actions ml-auto">
            <div className="rr-img-pill-group" role="group" aria-label="Zoom controls">
              <button
                type="button"
                className="rr-img-pill-btn"
                aria-label="Zoom out"
                title="Zoom out"
                disabled={!canZoomOut}
                onClick={() => stepZoom(-1)}
              >
                <Minus size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="rr-img-pill-btn rr-img-zoom-label"
                aria-label={`Zoom: ${zoomLabel}. Click to toggle`}
                title="Toggle zoom (Fit / 100% / 150%)"
                onClick={cycleZoom}
              >
                {zoomLabel}
              </button>
              <button
                type="button"
                className="rr-img-pill-btn"
                aria-label="Zoom in"
                title="Zoom in"
                disabled={!canZoomIn}
                onClick={() => stepZoom(1)}
              >
                <Plus size={14} aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              className="rr-img-pill-btn rr-img-pill-btn--surface"
              aria-label="Annotate image"
              title="Annotate & attach to chat"
              onClick={() => {
                setZoom("fit")
                setMode("annotate")
              }}
            >
              <Pencil size={14} aria-hidden="true" />
              <span>Annotate</span>
            </button>

            <a
              href={src}
              download={filename}
              className="rr-img-pill-btn rr-img-pill-btn--surface"
              aria-label="Download image"
              title="Download"
            >
              <Download size={15} aria-hidden="true" />
            </a>

            <button
              type="button"
              className="rr-img-pill-btn rr-img-pill-btn--surface"
              aria-label="Close viewer"
              title="Close (Esc)"
              onClick={onClose}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )}
      </header>

      {attachError && (
        <div role="alert" className="rr-img-error-banner">
          <span>{attachError}</span>
          <button type="button" onClick={() => setAttachError("")}>
            Dismiss
          </button>
        </div>
      )}

      <div
        className={`rr-img-stage${mode === "view" && zoom !== "fit" ? " rr-img-stage--zoomed" : ""}`}
        onClick={(e) => {
          if (mode === "view" && e.target === e.currentTarget) onClose()
        }}
      >
        <div className="rr-img-frame">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={imgRef}
            src={src}
            alt={filename}
            draggable={false}
            className={mode === "annotate" ? "rr-img-el rr-img-el--annotate" : "rr-img-el"}
            style={zoomedStyle}
            onLoad={(e) => {
              const el = e.currentTarget
              setNaturalSize({ w: el.naturalWidth, h: el.naturalHeight })
              syncCanvasMetrics()
            }}
          />
          {mode === "annotate" && (
            <canvas
              ref={canvasRef}
              className="rr-img-annotate-canvas"
              data-tool={tool}
              aria-label="Image annotation canvas"
              onPointerDown={onCanvasPointerDown}
              onPointerMove={onCanvasPointerMove}
              onPointerUp={finishStroke}
              onPointerCancel={finishStroke}
            />
          )}
        </div>
      </div>

      <footer className="rr-img-caption">
        <span className="rr-img-caption-name">{filename}</span>
        {meta && <span className="rr-img-caption-meta">· {meta}</span>}
        {mode === "annotate" && (
          <span className="rr-img-caption-hint">
            ·{" "}
            {tool === "brush"
              ? "Drag to draw"
              : tool === "box"
                ? "Drag to highlight an area"
                : "Click to place a pin"}
          </span>
        )}
      </footer>
    </div>,
    document.body,
  )
}
