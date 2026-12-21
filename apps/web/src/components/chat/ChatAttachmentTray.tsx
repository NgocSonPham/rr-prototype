"use client"

import { FileCode2, FileImage, FileText, MapPin, Quote, X } from "lucide-react"
import type { ChatAttachmentItem } from "./types"

function FileKindIcon({ mime, name }: { mime?: string; name: string }) {
  if (mime?.startsWith("image/")) return <FileImage size={14} aria-hidden="true" />
  if (mime === "text/html" || /\.(html?|json|csv)$/i.test(name)) return <FileCode2 size={14} aria-hidden="true" />
  return <FileText size={14} aria-hidden="true" />
}

export function ChatAttachmentTray({
  items,
  className,
}: {
  items: readonly ChatAttachmentItem[]
  className?: string
}) {
  if (items.length === 0) return null
  return (
    <div id="tray" className={`rr-chat-tray${className ? ` ${className}` : ""}`} aria-label="Attached files">
      {items.map((item) => {
        const displayLabel = item.version != null ? `${item.name} v${item.version}` : item.name
        const quoteText = item.quote && item.quote.length > 48 ? item.quote.slice(0, 48) + "…" : item.quote
        const hasSub = Boolean(quoteText || item.pin || item.metadataOnly)
        return (
          <div key={item.id} className="rr-chat-tray-chip">
            <span className="rr-chat-tray-icon">
              <FileKindIcon mime={item.mime} name={item.name} />
            </span>
            <div className="rr-chat-tray-meta">
              <div className="rr-chat-tray-title">
                <span className="rr-chat-tray-name" title={displayLabel}>
                  {item.name}
                </span>
                {item.version != null && <span className="rr-chat-tray-ver">v{item.version}</span>}
              </div>
              {hasSub && (
                <div className="rr-chat-tray-sub">
                  {quoteText && (
                    <span className="rr-chat-tray-tag" title={item.quote}>
                      <Quote size={10} aria-hidden="true" />
                      <span className="truncate">{quoteText}</span>
                    </span>
                  )}
                  {item.pin && (
                    <span className="rr-chat-tray-tag">
                      <MapPin size={10} aria-hidden="true" />
                      {Math.round(item.pin.x * 100)}%, {Math.round(item.pin.y * 100)}%
                    </span>
                  )}
                  {item.metadataOnly && <span className="rr-chat-tray-tag">Metadata only</span>}
                </div>
              )}
            </div>
            {item.onRemove && (
              <button
                type="button"
                className="rr-chat-tray-remove"
                aria-label={`Remove ${displayLabel}`}
                title={`Remove ${displayLabel}`}
                onClick={item.onRemove}
              >
                <X size={13} aria-hidden="true" />
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}
