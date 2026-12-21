"use client"

import * as React from "react"
import { projectColor } from "../../lib/project-logo"
import { cn } from "../../lib/utils"

export type CompanyMarkSize = "xs" | "sm" | "md" | "lg"

const SIZE_CLASS: Record<CompanyMarkSize, string> = {
  xs: "size-5 rounded-[5px] text-[9.5px]",
  sm: "size-6 rounded-[6px] text-[10.5px]",
  md: "size-7 rounded-lg text-[11.5px]",
  lg: "size-9 rounded-xl text-[14px]",
}

/**
 * Smart 2-character company monogram:
 * - Multi-word: first letter of first 2 words ("Mộc Bakery" -> "MB")
 * - CamelCase single word: first 2 uppercase letters ("WorkOptional" -> "WO")
 * - Other single word: first 2 characters uppercased ("Alpha" -> "AL")
 */
export function companyInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return "C"
  if (words.length >= 2) {
    const first = [...words[0]][0] ?? ""
    const second = [...words[1]][0] ?? ""
    return (first + second).toUpperCase() || "C"
  }
  const single = words[0]
  const hasLower = /\p{Ll}/u.test(single)
  const uppers = single.match(/\p{Lu}/gu) ?? []
  if (hasLower && uppers.length >= 2) {
    return (uppers[0] + uppers[1]).toUpperCase()
  }
  const chars = [...single].slice(0, 2).join("")
  return chars.toUpperCase() || "C"
}

export type CompanyMarkProps = {
  name: string
  logoUrl?: string | null
  color?: string | null
  size?: CompanyMarkSize
  className?: string
}

export function CompanyMark({ name, logoUrl, color, size = "md", className }: CompanyMarkProps) {
  const [failedUrl, setFailedUrl] = React.useState<string | null>(null)
  const trimmedUrl = logoUrl?.trim() || ""
  const showLogo = Boolean(trimmedUrl && failedUrl !== trimmedUrl)

  if (showLogo) {
    return (
      <span
        data-testid="company-mark"
        className={cn(
          "relative inline-flex shrink-0 items-center justify-center overflow-hidden border border-border/80 bg-card",
          SIZE_CLASS[size],
          className,
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={trimmedUrl}
          alt={name}
          className="size-full object-contain p-0.5"
          onError={() => setFailedUrl(trimmedUrl)}
        />
      </span>
    )
  }

  const initials = companyInitials(name)
  const bg = color?.trim() || projectColor(name)

  return (
    <span
      data-testid="company-mark"
      aria-hidden="true"
      className={cn(
        "inline-flex shrink-0 items-center justify-center font-semibold tracking-tight text-white select-none",
        SIZE_CLASS[size],
        className,
      )}
      style={{ backgroundColor: bg }}
    >
      {initials}
    </span>
  )
}
