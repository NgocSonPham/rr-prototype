"use client"

import { CornerDownRight, X } from "lucide-react"
import type { ChatReplyQuote } from "./types"

export function ChatReplyBanner({ text, label = "Replying to", onClear }: ChatReplyQuote) {
  return (
    <div id="quote" className="rr-chat-reply-banner" role="note" aria-label={`${label}: ${text}`}>
      <CornerDownRight size={14} className="rr-chat-reply-banner-icon" aria-hidden="true" />
      <div className="rr-chat-reply-banner-body">
        <span className="rr-chat-reply-banner-label">{label}</span>
        <span className="rr-chat-reply-banner-text">{text}</span>
      </div>
      <button
        type="button"
        className="rr-chat-reply-banner-close"
        aria-label="Cancel reply"
        title="Cancel reply"
        onClick={onClear}
      >
        <X size={14} aria-hidden="true" />
      </button>
    </div>
  )
}
