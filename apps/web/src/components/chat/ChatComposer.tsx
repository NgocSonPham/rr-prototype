"use client"

import {
  ArrowUp,
  AtSign,
  LoaderCircle,
  Save,
  Square,
  Upload,
} from "lucide-react"
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react"
import { createPortal } from "react-dom"
import { AgentArt } from "../agent-art"
import { findFixedAgent } from "../shell/agent-team"
import {
  detectMentionTrigger,
  filterMentionAgents,
  insertAtCursor,
  insertMentionToken,
  pruneMentionIds,
  splitMentionSegments,
  type MentionTrigger,
} from "./mention-utils"
import {
  ComposerVoiceBar,
  ComposerVoiceButton,
  useComposerVoiceDictation,
} from "../pin-widget/voice-waveform"
import type { ChatAgent, ChatComposerActionMode } from "./types"

export type ChatComposerProps = {
  value: string
  onChange: (nextText: string, nextMentions: string[]) => void
  mentions?: readonly string[]
  agents?: readonly ChatAgent[]
  placeholder?: string
  ariaLabel?: string
  textareaId?: string
  textareaRef?: RefObject<HTMLTextAreaElement | null>
  maxLength?: number
  minRows?: number
  maxHeight?: number
  disabled?: boolean
  readOnly?: boolean
  busy?: boolean
  actionMode?: ChatComposerActionMode
  canSubmit?: boolean
  onSubmit: () => void
  onStop?: () => void
  /** When true (default), Enter sends and Shift+Enter inserts newline. When false (Note mode), Cmd/Ctrl+Enter saves. */
  submitOnEnter?: boolean
  /** Shows the `@` quick-mention button in the toolbar when agents are available. */
  showMentionButton?: boolean
  /** Enables the inline voice dictation mic button (defaults to true). */
  enableVoice?: boolean
  /** Optional slots for clean extensibility */
  replyBanner?: ReactNode
  attachmentsTray?: ReactNode
  alerts?: ReactNode
  leftTools?: ReactNode
  rightTools?: ReactNode
  footerHint?: ReactNode
  /** Drag-and-drop and clipboard paste callbacks */
  onFilesDrop?: (files: File[]) => void
  onFilesPaste?: (files: File[]) => void
  dropLabel?: string
  className?: string
  /** Optional form id / wrapper behavior */
  id?: string
}

export type MentionMenuPosition = {
  placement: "above" | "below"
  left: number
  width: number
  top?: number
  bottom?: number
  maxHeight: number
}

const MENTION_MENU_GAP = 6
const MENTION_VIEWPORT_MARGIN = 12
const MENTION_VIEWPORT_GUTTER = 8
const MENTION_MIN_ABOVE_SPACE = 160
const MENTION_MAX_HEIGHT = 280
const MENTION_MIN_HEIGHT = 120
const MENTION_MAX_WIDTH = 320
const MENTION_MIN_WIDTH = 240
const MENTION_HEADER_HEIGHT = 36
const MENTION_ROW_HEIGHT = 42

export function computeMentionMenuPosition(
  anchorRect: { left: number; top: number; bottom: number },
  composerRect: { left: number; right: number; width: number },
  viewport: { width: number; height: number },
  matchCount = 8,
): MentionMenuPosition {
  const estimatedHeight = Math.min(
    MENTION_MAX_HEIGHT,
    MENTION_HEADER_HEIGHT + Math.max(1, matchCount) * MENTION_ROW_HEIGHT,
  )
  const spaceAbove = Math.max(0, anchorRect.top - MENTION_VIEWPORT_MARGIN)
  const spaceBelow = Math.max(0, viewport.height - anchorRect.bottom - MENTION_VIEWPORT_MARGIN)

  const maxViewportWidth = Math.max(0, viewport.width - MENTION_VIEWPORT_GUTTER * 2)
  const menuWidth = Math.min(
    MENTION_MAX_WIDTH,
    Math.max(MENTION_MIN_WIDTH, composerRect.width),
    maxViewportWidth,
  )
  const rawMaxLeft = Math.max(
    MENTION_VIEWPORT_GUTTER,
    Math.min(composerRect.right, viewport.width - MENTION_VIEWPORT_GUTTER) - menuWidth,
  )
  const minLeft = Math.min(Math.max(MENTION_VIEWPORT_GUTTER, composerRect.left), rawMaxLeft)
  const left = Math.max(minLeft, Math.min(anchorRect.left, rawMaxLeft))

  const preferAbove =
    spaceAbove >= Math.min(estimatedHeight, MENTION_MIN_ABOVE_SPACE) || spaceAbove >= spaceBelow

  if (preferAbove) {
    const bottom = Math.max(MENTION_VIEWPORT_GUTTER, viewport.height - anchorRect.top + MENTION_MENU_GAP)
    const maxHeight = Math.min(MENTION_MAX_HEIGHT, Math.max(MENTION_MIN_HEIGHT, spaceAbove - MENTION_MENU_GAP))
    return {
      placement: "above",
      left,
      width: menuWidth,
      bottom,
      maxHeight,
    }
  }

  const top = Math.max(MENTION_VIEWPORT_GUTTER, anchorRect.bottom + MENTION_MENU_GAP)
  const maxHeight = Math.min(MENTION_MAX_HEIGHT, Math.max(MENTION_MIN_HEIGHT, spaceBelow - MENTION_MENU_GAP))
  return {
    placement: "below",
    left,
    width: menuWidth,
    top,
    maxHeight,
  }
}

export function computeAutoGrow(scrollHeight: number, maxHeight: number): { height: number; overflowY: "auto" | "hidden" } {
  const safeMax = Math.max(0, maxHeight)
  const safeScroll = Math.max(0, scrollHeight)
  return {
    height: Math.min(safeScroll, safeMax),
    overflowY: safeScroll > safeMax ? "auto" : "hidden",
  }
}

export function isImeComposing(event: { isComposing?: boolean; keyCode?: number }): boolean {
  return Boolean(event.isComposing || event.keyCode === 229)
}

export function shouldSubmitComposerKey(
  event: {
    key: string
    shiftKey: boolean
    metaKey: boolean
    ctrlKey: boolean
    isComposing?: boolean
    keyCode?: number
  },
  opts: {
    submitOnEnter: boolean
    menuOpen: boolean
    canSubmit: boolean
    isStopMode: boolean
  },
): boolean {
  if (isImeComposing(event) || opts.menuOpen || opts.isStopMode || !opts.canSubmit) return false
  if (event.key !== "Enter" || event.shiftKey) return false
  return opts.submitOnEnter || event.metaKey || event.ctrlKey
}

export function ChatComposer({
  value,
  onChange,
  mentions = [],
  agents = [],
  placeholder = "Message…",
  ariaLabel = "Message",
  textareaId = "draft",
  textareaRef: externalRef,
  maxLength = 4000,
  minRows = 1,
  maxHeight = 200,
  disabled = false,
  readOnly = false,
  busy = false,
  actionMode,
  canSubmit,
  onSubmit,
  onStop,
  submitOnEnter = true,
  showMentionButton = true,
  enableVoice = true,
  replyBanner,
  attachmentsTray,
  alerts,
  leftTools,
  rightTools,
  footerHint,
  onFilesDrop,
  onFilesPaste,
  dropLabel = "Drop files to attach",
  className,
  id = "composer",
}: ChatComposerProps) {
  const internalRef = useRef<HTMLTextAreaElement>(null)
  const taRef = externalRef ?? internalRef
  const composerRef = useRef<HTMLDivElement>(null)
  const paintRef = useRef<HTMLDivElement>(null)
  const anchorRef = useRef<HTMLSpanElement>(null)
  const pendingCaret = useRef<number | null>(null)
  const dragDepth = useRef(0)

  const [trigger, setTrigger] = useState<MentionTrigger | null>(null)
  const [highlightIndex, setHighlightIndex] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [menuPos, setMenuPos] = useState<MentionMenuPosition | null>(null)

  const hasAgents = agents.length > 0
  const resolvedMode: ChatComposerActionMode = actionMode ?? (busy ? "stop" : "send")
  const resolvedCanSubmit = canSubmit ?? (value.trim().length > 0 && !busy && !disabled)

  const voice = useComposerVoiceDictation({
    value,
    onAppendText: (nextText) => {
      const nextMentions = hasAgents ? pruneMentionIds(nextText, mentions, agents) : []
      onChange(nextText, nextMentions)
    },
    disabled: disabled || readOnly || busy || !enableVoice,
  })

  const matches = useMemo(
    () => (trigger && hasAgents ? filterMentionAgents(agents, trigger.query) : []),
    [agents, hasAgents, trigger],
  )
  const menuOpen = !!trigger && matches.length > 0
  const activeIndex = menuOpen ? Math.min(highlightIndex, matches.length - 1) : 0

  const segments = useMemo(
    () => (hasAgents ? splitMentionSegments(value, agents, mentions) : [{ text: value }]),
    [agents, hasAgents, mentions, value],
  )

  const anchorStart = menuOpen && trigger ? trigger.start : null
  const paintSegments = useMemo(() => {
    const result: Array<(typeof segments)[number] & { splitAt: number | null }> = []
    let offset = 0
    for (const seg of segments) {
      const start = offset
      const end = start + seg.text.length
      offset = end
      const splitAt =
        anchorStart !== null && anchorStart >= start && anchorStart < end
          ? anchorStart - start
          : null
      result.push({ ...seg, splitAt })
    }
    return result
  }, [segments, anchorStart])

  const repositionMenu = useCallback(() => {
    const composerEl = composerRef.current
    if (!composerEl) return
    const composerRect = composerEl.getBoundingClientRect()
    const anchorEl = anchorRef.current
    const anchorRect = anchorEl ? anchorEl.getBoundingClientRect() : composerRect
    setMenuPos(
      computeMentionMenuPosition(
        { left: anchorRect.left, top: anchorRect.top, bottom: anchorRect.bottom },
        { left: composerRect.left, right: composerRect.right, width: composerRect.width },
        { width: window.innerWidth, height: window.innerHeight },
        matches.length,
      ),
    )
  }, [matches.length])

  const syncScroll = () => {
    const el = taRef.current
    const paint = paintRef.current
    if (el && paint) {
      paint.scrollTop = el.scrollTop
      paint.scrollLeft = el.scrollLeft
    }
    if (menuOpen) repositionMenu()
  }

  useLayoutEffect(() => {
    const el = taRef.current
    if (el) {
      el.style.height = "auto"
      const grown = computeAutoGrow(el.scrollHeight, maxHeight)
      el.style.height = `${grown.height}px`
      el.style.overflowY = grown.overflowY
    }
    const paint = paintRef.current
    if (el && paint) {
      paint.scrollTop = el.scrollTop
      paint.scrollLeft = el.scrollLeft
    }
  }, [value, minRows, maxHeight, replyBanner, hasAgents, resolvedMode, placeholder, taRef])

  useLayoutEffect(() => {
    if (!menuOpen) return
    repositionMenu()
    const onResizeOrScroll = () => repositionMenu()
    window.addEventListener("resize", onResizeOrScroll)
    window.addEventListener("scroll", onResizeOrScroll, true)
    return () => {
      window.removeEventListener("resize", onResizeOrScroll)
      window.removeEventListener("scroll", onResizeOrScroll, true)
    }
  }, [menuOpen, anchorStart, matches.length, value, repositionMenu])

  useEffect(() => {
    if (pendingCaret.current != null && taRef.current) {
      const pos = pendingCaret.current
      pendingCaret.current = null
      taRef.current.focus()
      taRef.current.setSelectionRange(pos, pos)
      const paint = paintRef.current
      if (paint) {
        paint.scrollTop = taRef.current.scrollTop
        paint.scrollLeft = taRef.current.scrollLeft
      }
    }
  }, [value, taRef])

  const updateTriggerFromCursor = useCallback(
    (nextText: string, pos: number) => {
      if (!hasAgents) {
        setTrigger(null)
        return
      }
      const next = detectMentionTrigger(nextText, pos)
      if (!next) {
        setTrigger(null)
        return
      }
      setHighlightIndex(0)
      setTrigger(next)
    },
    [hasAgents],
  )

  const handleChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    const nextText = e.target.value
    const nextMentions = hasAgents ? pruneMentionIds(nextText, mentions, agents) : []
    onChange(nextText, nextMentions)
    updateTriggerFromCursor(nextText, e.target.selectionStart ?? nextText.length)
  }

  const selectAgent = (agent: ChatAgent) => {
    if (!trigger) return
    const el = taRef.current
    const selectionEnd = el?.selectionEnd ?? value.length
    const result = insertMentionToken(value, trigger.start, selectionEnd, agent, mentions, agents)
    setTrigger(null)
    setHighlightIndex(0)
    onChange(result.text, result.mentions)
    if (result.text === value && el) {
      el.focus()
      el.setSelectionRange(result.cursor, result.cursor)
    } else {
      pendingCaret.current = result.cursor
    }
  }

  const handleMentionButtonClick = () => {
    if (disabled || readOnly || busy || !hasAgents) return
    const el = taRef.current
    const start = el?.selectionStart ?? value.length
    const end = el?.selectionEnd ?? value.length
    const result = insertAtCursor(value, start, end, "@")
    const nextMentions = pruneMentionIds(result.text, mentions, agents)
    pendingCaret.current = result.cursor
    onChange(result.text, nextMentions)
    updateTriggerFromCursor(result.text, result.cursor)
    if (el) {
      el.focus()
    }
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (isImeComposing({ isComposing: e.nativeEvent.isComposing, keyCode: e.keyCode })) return

    if (menuOpen) {
      if (e.key === "ArrowDown") {
        e.preventDefault()
        setHighlightIndex((activeIndex + 1) % matches.length)
        return
      }
      if (e.key === "ArrowUp") {
        e.preventDefault()
        setHighlightIndex((activeIndex - 1 + matches.length) % matches.length)
        return
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault()
        selectAgent(matches[activeIndex])
        return
      }
      if (e.key === "Escape") {
        e.preventDefault()
        setTrigger(null)
        return
      }
    }

    if (e.key === "Enter" && !e.shiftKey && (submitOnEnter || e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      if (
        shouldSubmitComposerKey(
          {
            key: e.key,
            shiftKey: e.shiftKey,
            metaKey: e.metaKey,
            ctrlKey: e.ctrlKey,
            isComposing: e.nativeEvent.isComposing,
            keyCode: e.keyCode,
          },
          {
            submitOnEnter,
            menuOpen,
            canSubmit: resolvedCanSubmit,
            isStopMode: resolvedMode === "stop",
          },
        )
      ) {
        onSubmit()
      }
    }
  }

  const handleDragEnter = (e: DragEvent<HTMLDivElement>) => {
    if (!onFilesDrop) return
    if (Array.from(e.dataTransfer?.types ?? []).includes("Files")) {
      e.preventDefault()
      dragDepth.current += 1
      setDragging(true)
    }
  }

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!onFilesDrop) return
    if (Array.from(e.dataTransfer?.types ?? []).includes("Files")) {
      e.preventDefault()
      e.dataTransfer.dropEffect = "copy"
    }
  }

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!onFilesDrop) return
    if (Array.from(e.dataTransfer?.types ?? []).includes("Files")) {
      e.preventDefault()
      dragDepth.current = Math.max(0, dragDepth.current - 1)
      if (dragDepth.current === 0) setDragging(false)
    }
  }

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    if (!onFilesDrop) return
    dragDepth.current = 0
    setDragging(false)
    const dropped = Array.from(e.dataTransfer?.files ?? [])
    if (dropped.length > 0) {
      e.preventDefault()
      onFilesDrop(dropped)
    }
  }

  const handlePaste = (e: ClipboardEvent<HTMLDivElement>) => {
    if (!onFilesPaste) return
    const pasted = Array.from(e.clipboardData?.files ?? [])
    if (pasted.length > 0) {
      e.preventDefault()
      onFilesPaste(pasted)
    }
  }

  const showCharCount = maxLength > 0 && value.length >= Math.floor(maxLength * 0.8)
  const charLevel = value.length >= maxLength ? "limit" : value.length >= Math.floor(maxLength * 0.92) ? "warn" : "near"

  return (
    <div className="w-full min-w-0">
      <div
        id={id}
        ref={composerRef}
        className={`rr-chat-composer${className ? ` ${className}` : ""}`}
        data-dragging={dragging ? "true" : undefined}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onPaste={handlePaste}
      >
        {dragging && onFilesDrop && (
          <div id="dropzone" className="rr-chat-dropzone" aria-live="polite">
            <Upload size={18} aria-hidden="true" />
            <span>{dropLabel}</span>
          </div>
        )}

        {replyBanner}
        {attachmentsTray}
        {alerts}
        {enableVoice && (
          <ComposerVoiceBar
            listening={voice.listening}
            lang={voice.lang}
            interimText={voice.interimText}
            notice={voice.notice}
            onLangChange={voice.switchLang}
            onDone={voice.done}
            onCancel={voice.cancel}
            onDismissNotice={voice.clearNotice}
          />
        )}

        {menuOpen &&
          menuPos &&
          typeof document !== "undefined" &&
          createPortal(
            <ul
              id="mentions"
              className="rr-chat-mentions-menu"
              data-placement={menuPos.placement}
              role="listbox"
              aria-label="Mention agents"
              style={{
                position: "fixed",
                zIndex: 70,
                left: `${menuPos.left}px`,
                width: `${menuPos.width}px`,
                maxHeight: `${menuPos.maxHeight}px`,
                ...(menuPos.top !== undefined ? { top: `${menuPos.top}px` } : {}),
                ...(menuPos.bottom !== undefined ? { bottom: `${menuPos.bottom}px` } : {}),
              }}
              onMouseDown={(e) => e.preventDefault()}
            >
              <li className="rr-chat-mentions-header" role="presentation">
                Mention an agent
              </li>
              {matches.map((agent, i) => {
                const fixed = findFixedAgent(agent.id)
                return (
                  <li
                    key={agent.id}
                    id={`mention-${agent.id}`}
                    role="option"
                    aria-selected={i === activeIndex}
                    className="rr-chat-mentions-item"
                    onMouseEnter={() => setHighlightIndex(i)}
                    onPointerDown={(e) => e.preventDefault()}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => selectAgent(agent)}
                  >
                    <span className="inline-flex min-w-0 items-center gap-2">
                      {fixed && (
                        <span className="shrink-0 overflow-hidden rounded-full">
                          <AgentArt id={fixed.id} size={20} />
                        </span>
                      )}
                      <span className="rr-chat-mentions-name">@{agent.name}</span>
                    </span>
                    {agent.role && <span className="rr-chat-mentions-role">{agent.role}</span>}
                  </li>
                )
              })}
            </ul>,
            document.body,
          )}

        <div id="writing" className="rr-chat-writing">
          {hasAgents && (
            <div id="paint" ref={paintRef} className="rr-chat-paint" aria-hidden="true">
              {!value ? (
                <span className="rr-chat-paint-placeholder">{placeholder}</span>
              ) : (
                <>
                  {paintSegments.map((seg, i) => {
                    if (seg.splitAt === null) {
                      return seg.agent ? <mark key={i}>{seg.text}</mark> : <span key={i}>{seg.text}</span>
                    }
                    const before = seg.text.slice(0, seg.splitAt)
                    const after = seg.text.slice(seg.splitAt)
                    const content = (
                      <>
                        {before}
                        <span ref={anchorRef} className="rr-chat-mention-anchor" />
                        {after}
                      </>
                    )
                    return seg.agent ? <mark key={i}>{content}</mark> : <span key={i}>{content}</span>
                  })}
                  {value.endsWith("\n") ? " " : ""}
                </>
              )}
            </div>
          )}
          <textarea
            id={textareaId}
            ref={taRef}
            rows={minRows}
            maxLength={maxLength}
            value={value}
            disabled={disabled}
            readOnly={readOnly || busy}
            placeholder={hasAgents ? undefined : placeholder}
            aria-label={ariaLabel}
            aria-autocomplete={hasAgents ? "list" : undefined}
            aria-controls={menuOpen ? "mentions" : undefined}
            aria-activedescendant={menuOpen ? `mention-${matches[activeIndex].id}` : undefined}
            className={`rr-chat-textarea${hasAgents ? "" : " rr-chat-textarea--plain"}`}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            onScroll={syncScroll}
            onClick={(e) => updateTriggerFromCursor(value, e.currentTarget.selectionStart ?? value.length)}
            onBlur={() => setTrigger(null)}
          />
        </div>

        <div id="tools" className="rr-chat-toolbar">
          <div className="rr-chat-toolbar-left">
            {leftTools}
            {showMentionButton && hasAgents && (
              <button
                type="button"
                className="rr-chat-tool-btn agent-picker"
                aria-label="Mention an agent"
                title="Mention an agent (@)"
                disabled={busy || disabled || readOnly}
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleMentionButtonClick}
              >
                <AtSign size={16} aria-hidden="true" />
              </button>
            )}
          </div>

          <span className="rr-chat-toolbar-spacer" />

          <div className="rr-chat-toolbar-right">
            {showCharCount && (
              <span
                id="count"
                className="rr-chat-char-count"
                data-level={charLevel}
                aria-live="polite"
              >
                {value.length.toLocaleString()}/{maxLength.toLocaleString()}
              </span>
            )}
            {rightTools}
            {enableVoice && (
              <ComposerVoiceButton
                listening={voice.listening}
                disabled={busy || disabled || readOnly}
                onClick={voice.toggle}
              />
            )}
            {resolvedMode === "stop" ? (
              <button
                type="button"
                className="rr-chat-submit-btn send"
                data-mode="stop"
                aria-label="Stop"
                aria-busy="true"
                title="Stop generating"
                onClick={onStop}
              >
                <svg className="rr-chat-submit-ring rr-chat-spin" viewBox="0 0 28 28" aria-hidden="true">
                  <circle cx="14" cy="14" r="11.5" fill="none" stroke="currentColor" strokeOpacity="0.24" strokeWidth="2" />
                  <path
                    d="M14 2.5 A11.5 11.5 0 0 1 25.5 14"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </svg>
                <Square size={10} fill="currentColor" aria-hidden="true" />
              </button>
            ) : resolvedMode === "save" ? (
              <button
                type="button"
                className="rr-chat-submit-btn primary save-note"
                data-mode="save"
                aria-label="Save note"
                aria-busy={busy || undefined}
                disabled={!resolvedCanSubmit}
                onClick={onSubmit}
              >
                {busy ? (
                  <LoaderCircle size={14} className="rr-chat-spin" aria-hidden="true" />
                ) : (
                  <Save size={14} aria-hidden="true" />
                )}
                <span>Save</span>
              </button>
            ) : (
              <button
                type="button"
                className="rr-chat-submit-btn send primary"
                data-mode="send"
                aria-label="Send"
                aria-busy={busy || undefined}
                title={resolvedCanSubmit ? "Send (Enter)" : "Type a message to send"}
                disabled={!resolvedCanSubmit}
                onClick={onSubmit}
              >
                {busy ? (
                  <LoaderCircle size={16} className="rr-chat-spin" aria-hidden="true" />
                ) : (
                  <ArrowUp size={16} aria-hidden="true" />
                )}
              </button>
            )}
          </div>
        </div>
      </div>
      {footerHint && <div className="rr-chat-footer-hint">{footerHint}</div>}
    </div>
  )
}
