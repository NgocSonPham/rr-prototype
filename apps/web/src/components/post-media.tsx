"use client"

import { ImageIcon } from "lucide-react"
import { cn } from "../lib/utils"

/**
 * The empty frame a post's image will fill, in the platform's shape: a light
 * box with "No image yet" and the visual the author planned. Never the post's
 * text drawn on a background, which reads as if it were the image.
 */
export function MediaPlaceholder({ ratio, note, className, dark = false, label = "No image yet" }: { ratio: number; note?: string; className?: string; dark?: boolean; label?: string }) {
  return (
    <div
      className={cn("flex w-full flex-col items-center justify-center gap-1 px-6 text-center", dark ? "bg-[#1c1c1c] text-white/70" : "bg-[#f0f2f5] text-[#65686c]", className)}
      style={{ aspectRatio: String(ratio) }}
      data-testid="media-placeholder"
    >
      <ImageIcon className="size-6 opacity-70" aria-hidden />
      <span className="text-[13px] font-semibold">{label}</span>
      {note && <span className="line-clamp-2 max-w-[90%] text-[11.5px] leading-4 opacity-80">{note}</span>}
    </div>
  )
}
