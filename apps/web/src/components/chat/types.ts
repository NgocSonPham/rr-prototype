import type { ReactNode } from "react"

export type ChatAgent = {
  id: string
  name: string
  role: string
}

export type ChatDraft = {
  text: string
  mentions: string[]
  reply?: string
  id?: string
}

export type ChatAttachmentItem = {
  id: string
  name: string
  version?: number
  mime?: string
  size?: number
  quote?: string
  pin?: { x: number; y: number }
  metadataOnly?: boolean
  onRemove?: () => void
  onOpen?: () => void
}

export type ChatComposerActionMode = "send" | "stop" | "save"

export type ChatReplyQuote = {
  text: string
  label?: string
  onClear: () => void
}

export type ChatContextMeterProps = {
  /** Normalized usage ratio in [0, 1] (values > 1 are clamped). */
  ratio: number
  /** Accessible + tooltip label describing current usage. */
  usageLabel: string
  /** Optional model display name shown next to the meter. */
  modelLabel?: string
  /** Called when user clicks the meter to inspect or compact context. */
  onInspect: () => void
  /** Whether the context modal/panel is currently open. */
  expanded?: boolean
  className?: string
}

export type ChatTabItem = {
  id: string
  label: string
  icon?: ReactNode
}

export const CHAT_REACTIONS = ["👍", "❤️", "🎉", "👀"] as const
export type ChatReaction = (typeof CHAT_REACTIONS)[number]
