"use client"

import * as React from "react"
import { cn } from "../../lib/utils"

export type SchedulePlatform =
  | "facebook"
  | "instagram"
  | "linkedin"
  | "x"
  | "youtube"
  | "email"
  | "website"

export type PlatformMeta = {
  id: SchedulePlatform
  label: string
  shortLabel: string
  handle: string
  brandHex: string
  tintBg: string
  tintBorder: string
}

export const ALL_SCHEDULE_PLATFORMS: readonly SchedulePlatform[] = [
  "facebook",
  "instagram",
  "linkedin",
  "x",
  "youtube",
  "email",
  "website",
] as const

export const PLATFORM_META: Record<SchedulePlatform, PlatformMeta> = {
  facebook: {
    id: "facebook",
    label: "Facebook",
    shortLabel: "Facebook",
    handle: "WorkOptional.ai Page",
    brandHex: "#1877F2",
    tintBg: "bg-[#1877F2]/10",
    tintBorder: "border-[#1877F2]/25",
  },
  instagram: {
    id: "instagram",
    label: "Instagram",
    shortLabel: "Instagram",
    handle: "@workoptional.ai",
    brandHex: "#E1306C",
    tintBg: "bg-[#E1306C]/10",
    tintBorder: "border-[#E1306C]/25",
  },
  linkedin: {
    id: "linkedin",
    label: "LinkedIn",
    shortLabel: "LinkedIn",
    handle: "WorkOptional.ai · Company",
    brandHex: "#0A66C2",
    tintBg: "bg-[#0A66C2]/10",
    tintBorder: "border-[#0A66C2]/25",
  },
  x: {
    id: "x",
    label: "X",
    shortLabel: "X",
    handle: "@WorkOptionalAI",
    brandHex: "#111827",
    tintBg: "bg-[#111827]/8 dark:bg-foreground/10",
    tintBorder: "border-[#111827]/20 dark:border-foreground/20",
  },
  youtube: {
    id: "youtube",
    label: "YouTube Shorts",
    shortLabel: "YouTube",
    handle: "WorkOptional Studio",
    brandHex: "#DC2626",
    tintBg: "bg-[#DC2626]/10",
    tintBorder: "border-[#DC2626]/25",
  },
  email: {
    id: "email",
    label: "Email Newsletter",
    shortLabel: "Email",
    handle: "WorkOptional Weekly",
    brandHex: "#0F766E",
    tintBg: "bg-[#0F766E]/10",
    tintBorder: "border-[#0F766E]/25",
  },
  website: {
    id: "website",
    label: "Website Blog",
    shortLabel: "Website",
    handle: "workoptional.ai",
    brandHex: "#1B2A4A",
    tintBg: "bg-[#1B2A4A]/10 dark:bg-slate-400/15",
    tintBorder: "border-[#1B2A4A]/25 dark:border-slate-400/25",
  },
}

export function PlatformIcon({
  platform,
  size = 14,
  inverted = false,
  className,
}: {
  platform: SchedulePlatform
  size?: number
  inverted?: boolean
  className?: string
}) {
  const color = inverted ? "currentColor" : PLATFORM_META[platform].brandHex

  if (platform === "facebook") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        data-testid={`platform-icon-${platform}`}
        className={cn("shrink-0", className)}
      >
        <rect x="2" y="2" width="20" height="20" rx="5" fill={color} />
        <path
          d="M15.4 12.8l.45-2.8h-2.7V8.2c0-.77.38-1.52 1.58-1.52H16V4.3S14.88 4.1 13.82 4.1c-2.22 0-3.67 1.35-3.67 3.79V10H7.7v2.8h2.45v7.1h3v-7.1h2.25z"
          fill={inverted ? "#111827" : "#FFFFFF"}
        />
      </svg>
    )
  }

  if (platform === "instagram") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        data-testid={`platform-icon-${platform}`}
        className={cn("shrink-0", className)}
      >
        <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" stroke={color} strokeWidth="2.2" />
        <circle cx="12" cy="12" r="4.2" stroke={color} strokeWidth="2.1" />
        <circle cx="17.2" cy="6.8" r="1.35" fill={color} />
      </svg>
    )
  }

  if (platform === "linkedin") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        data-testid={`platform-icon-${platform}`}
        className={cn("shrink-0", className)}
      >
        <rect x="2" y="2" width="20" height="20" rx="4.5" fill={color} />
        <circle cx="7.6" cy="7.8" r="1.45" fill={inverted ? "#111827" : "#FFFFFF"} />
        <rect x="6.35" y="10.4" width="2.5" height="7.4" rx="0.5" fill={inverted ? "#111827" : "#FFFFFF"} />
        <path
          d="M11.1 10.4h2.4v1.05h.04c.33-.63 1.15-1.3 2.38-1.3 2.54 0 3.01 1.67 3.01 3.85v3.8h-2.5v-3.36c0-.8-.02-1.83-1.12-1.83-1.12 0-1.29.87-1.29 1.77v3.42H11.1v-7.4z"
          fill={inverted ? "#111827" : "#FFFFFF"}
        />
      </svg>
    )
  }

  if (platform === "x") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        data-testid={`platform-icon-${platform}`}
        className={cn("shrink-0", className)}
      >
        <rect x="2" y="2" width="20" height="20" rx="4.5" fill={color} />
        <path
          d="M15.86 6.25h2.06l-4.5 5.14 5.29 6.36h-4.14l-3.25-4.24-3.71 4.24H5.55l4.81-5.5L5.3 6.25h4.24l2.93 3.87 3.39-3.87zm-.72 10.35h1.14L8.92 7.34H7.7l7.44 9.26z"
          fill={inverted ? "#111827" : "#FFFFFF"}
        />
      </svg>
    )
  }

  if (platform === "youtube") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        data-testid={`platform-icon-${platform}`}
        className={cn("shrink-0", className)}
      >
        <rect x="1.8" y="4.5" width="20.4" height="15" rx="4.2" fill={color} />
        <path d="M10.2 9.1l5.4 2.9-5.4 2.9V9.1z" fill={inverted ? "#111827" : "#FFFFFF"} />
      </svg>
    )
  }

  if (platform === "email") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        data-testid={`platform-icon-${platform}`}
        className={cn("shrink-0", className)}
      >
        <rect x="2.2" y="4.5" width="19.6" height="15" rx="3.2" stroke={color} strokeWidth="2.1" />
        <path
          d="M3.8 6.8L12 12.8l8.2-6"
          stroke={color}
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    )
  }

  // website
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      data-testid={`platform-icon-${platform}`}
      className={cn("shrink-0", className)}
    >
      <circle cx="12" cy="12" r="9.2" stroke={color} strokeWidth="2.1" />
      <ellipse cx="12" cy="12" rx="4.2" ry="9.2" stroke={color} strokeWidth="1.9" />
      <path d="M3.2 9.2h17.6M3.2 14.8h17.6" stroke={color} strokeWidth="1.8" />
    </svg>
  )
}

export function PlatformBadge({
  platform,
  showHandle = false,
  className,
}: {
  platform: SchedulePlatform
  showHandle?: boolean
  className?: string
}) {
  const meta = PLATFORM_META[platform]
  return (
    <span
      data-testid={`platform-badge-${platform}`}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium text-foreground",
        meta.tintBg,
        meta.tintBorder,
        className,
      )}
    >
      <PlatformIcon platform={platform} size={13} />
      <span>{meta.label}</span>
      {showHandle && (
        <span className="text-muted-foreground">· {meta.handle}</span>
      )}
    </span>
  )
}

export function ConnectedChannelsBar({
  counts,
  totalCount,
  activePlatform,
  onSelectPlatform,
  testId = "connected-channels-bar",
}: {
  counts: Record<SchedulePlatform, number>
  totalCount: number
  activePlatform: "all" | SchedulePlatform
  onSelectPlatform: (next: "all" | SchedulePlatform) => void
  testId?: string
}) {
  return (
    <div
      data-testid={testId}
      className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border/75 bg-muted/20 px-4 py-2.5"
    >
      <span className="mr-1 text-[10.5px] font-semibold tracking-wider text-muted-foreground uppercase">
        Connected channels
      </span>

      <button
        type="button"
        data-testid={`${testId}-all`}
        aria-pressed={activePlatform === "all"}
        onClick={() => onSelectPlatform("all")}
        className={cn(
          "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-medium transition-colors",
          activePlatform === "all"
            ? "border-foreground bg-foreground text-background"
            : "border-border-strong/75 bg-card text-foreground/85 hover:bg-muted",
        )}
      >
        <span>All channels</span>
        <span
          className={cn(
            "rounded-full px-1.5 py-px font-mono text-[10px] tabular-nums",
            activePlatform === "all" ? "bg-background/20 text-background" : "bg-muted text-muted-foreground",
          )}
        >
          {totalCount}
        </span>
      </button>

      {ALL_SCHEDULE_PLATFORMS.map((pid) => {
        const meta = PLATFORM_META[pid]
        const count = counts[pid] ?? 0
        const active = activePlatform === pid
        return (
          <button
            key={pid}
            type="button"
            data-testid={`${testId}-${pid}`}
            aria-pressed={active}
            title={`${meta.label} (${meta.handle}) · Connected · ${count} scheduled`}
            onClick={() => onSelectPlatform(active ? "all" : pid)}
            className={cn(
              "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-medium transition-colors",
              active
                ? "border-foreground bg-foreground text-background"
                : "border-border-strong/75 bg-card text-foreground/85 hover:border-border-strong hover:bg-muted/60",
            )}
          >
            <PlatformIcon platform={pid} size={13} inverted={active} />
            <span className="whitespace-nowrap">{meta.shortLabel}</span>
            <span
              className="size-1.5 shrink-0 rounded-full bg-emerald-500"
              aria-label="Connected"
            />
            <span
              className={cn(
                "rounded-full px-1.5 py-px font-mono text-[10px] tabular-nums",
                active ? "bg-background/20 text-background" : "bg-muted text-muted-foreground",
              )}
            >
              {count}
            </span>
          </button>
        )
      })}
    </div>
  )
}
