"use client"

import { GripVertical, Maximize2, Minimize2, X } from "lucide-react"
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react"
import type { ChatTabItem } from "./types"

const MIN_WIDTH = 330
const MAX_WIDTH = 800
const DEFAULT_WIDTH = 380

const clampWidth = (n: number) => Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, n))

export function ChatSplitPanel({
  title = "Assistant",
  tabs,
  activeTab,
  onTabChange,
  onClose,
  flushBody = false,
  storageKey = "rr.chat.width",
  children,
}: {
  title?: string
  tabs: readonly ChatTabItem[]
  activeTab: string
  onTabChange: (tabId: string) => void
  onClose: () => void
  flushBody?: boolean
  storageKey?: string
  children: ReactNode
}) {
  const [maximized, setMaximized] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [width, setWidth] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(storageKey))
      return Number.isFinite(saved) && saved > 0 ? clampWidth(saved) : DEFAULT_WIDTH
    } catch {
      return DEFAULT_WIDTH
    }
  })

  const prevWidth = useRef(DEFAULT_WIDTH)
  const dragState = useRef<{ x: number; w: number; id: number } | null>(null)

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, String(Math.round(width)))
    } catch {
      /* ignore */
    }
  }, [storageKey, width])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) {
        onClose()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  const onGripDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (maximized) return
    e.currentTarget.setPointerCapture(e.pointerId)
    dragState.current = { x: e.clientX, w: width, id: e.pointerId }
    setDragging(true)
  }

  const onGripMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragState.current
    if (d) setWidth(clampWidth(d.w + d.x - e.clientX))
  }

  const onGripUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragState.current
    if (d) {
      try {
        e.currentTarget.releasePointerCapture(d.id)
      } catch {
        /* ignore */
      }
      dragState.current = null
      setDragging(false)
    }
  }

  const onGripKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return
    e.preventDefault()
    const step = e.shiftKey ? 30 : 10
    setMaximized(false)
    setWidth((w) => clampWidth(w + (e.key === "ArrowLeft" ? step : -step)))
  }

  const toggleMaximize = () => {
    if (maximized) {
      setWidth(clampWidth(prevWidth.current))
      setMaximized(false)
    } else {
      prevWidth.current = width
      setWidth(MAX_WIDTH)
      setMaximized(true)
    }
  }

  return (
    <aside
      id="pane"
      className="rr-chat-panel"
      aria-label={title}
      style={{ "--chat-panel-w": `${maximized ? MAX_WIDTH : width}px` } as CSSProperties}
      data-dragging={dragging ? "true" : undefined}
    >
      <div
        id="grip"
        className="rr-chat-grip"
        data-dragging={dragging ? "true" : undefined}
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize assistant panel"
        aria-valuemin={MIN_WIDTH}
        aria-valuemax={MAX_WIDTH}
        aria-valuenow={Math.round(width)}
        tabIndex={0}
        onPointerDown={onGripDown}
        onPointerMove={onGripMove}
        onPointerUp={onGripUp}
        onPointerCancel={onGripUp}
        onDoubleClick={() => {
          setMaximized(false)
          setWidth(DEFAULT_WIDTH)
        }}
        onKeyDown={onGripKey}
      >
        <span className="rr-chat-grip-pill" aria-hidden="true">
          <GripVertical size={12} />
        </span>
      </div>

      <div className="rr-chat-panel-inner">
        <header className="rr-chat-panel-header">
          <div id="tabs" className="rr-chat-panel-tabs" role="tablist">
            {tabs.map((t) => (
              <button
                key={t.id}
                role="tab"
                type="button"
                className="rr-chat-panel-tab"
                aria-selected={activeTab === t.id}
                onClick={() => onTabChange(t.id)}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </div>
          <div className="rr-chat-panel-controls">
            <button
              type="button"
              className="rr-chat-action-btn rr-chat-panel-max-btn"
              aria-label={maximized ? "Restore panel" : "Maximize panel"}
              title={maximized ? "Restore panel" : "Maximize panel"}
              onClick={toggleMaximize}
            >
              {maximized ? <Minimize2 size={15} aria-hidden="true" /> : <Maximize2 size={15} aria-hidden="true" />}
            </button>
            <button
              type="button"
              className="rr-chat-action-btn"
              aria-label="Close panel"
              title="Close panel (Esc)"
              onClick={onClose}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div
          id="body"
          className="rr-chat-panel-body"
          data-flush={flushBody ? "true" : undefined}
          role="tabpanel"
        >
          {children}
        </div>
      </div>
    </aside>
  )
}
