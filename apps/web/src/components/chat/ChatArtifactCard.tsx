"use client"

import { useState } from "react"
import { ArrowUpRight, Code2, FileText, LoaderCircle } from "lucide-react"

export type ChatArtifactCardProps = {
  title: string
  kind: "md" | "html" | "file"
  subtitle?: string
  coverUrl?: string | null
  version?: number
  sizeLabel?: string
  opening?: boolean
  disabled?: boolean
  onOpen: () => void
  className?: string
}

export function ChatArtifactCard({
  title,
  kind,
  subtitle,
  coverUrl,
  version,
  sizeLabel,
  opening = false,
  disabled = false,
  onOpen,
  className,
}: ChatArtifactCardProps) {
  const [failedThumb, setFailedThumb] = useState<string | null>(null)
  const trimmedCover = coverUrl?.trim() || ""
  const showThumb = Boolean(trimmedCover && failedThumb !== trimmedCover)
  const kindLabel = kind === "html" ? "HTML" : kind === "md" ? "Markdown" : "File"
  const metaParts = [
    kindLabel,
    sizeLabel,
    version !== undefined ? `v${version}` : undefined,
  ].filter(Boolean)
  const resolvedSubtitle = subtitle ?? (metaParts.length ? metaParts.join(" · ") : "Click to open in panel")

  return (
    <button
      type="button"
      className={`rr-chat-artifact-card${className ? ` ${className}` : ""}`}
      disabled={disabled || opening}
      aria-busy={opening || undefined}
      onClick={onOpen}
    >
      {showThumb ? (
        <span className="rr-chat-artifact-thumb" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={trimmedCover}
            alt=""
            className="h-full w-full object-cover"
            onError={() => setFailedThumb(trimmedCover)}
          />
        </span>
      ) : (
        <span className="rr-chat-artifact-icon" aria-hidden="true">
          {kind === "html" ? <Code2 size={17} /> : <FileText size={17} />}
        </span>
      )}
      <span className="rr-chat-artifact-body">
        <span className="rr-chat-artifact-title">{title}</span>
        <span className="rr-chat-artifact-meta">{resolvedSubtitle}</span>
      </span>
      <span className="rr-chat-artifact-cta">
        {opening ? (
          <>
            <LoaderCircle size={13} className="rr-chat-spin" aria-hidden="true" />
            <span>Opening…</span>
          </>
        ) : (
          <>
            <span>Open</span>
            <ArrowUpRight size={13} aria-hidden="true" />
          </>
        )}
      </span>
    </button>
  )
}
