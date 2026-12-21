"use client"

import * as React from "react"
import { PlugIcon } from "lucide-react"
import { cn } from "../../lib/utils"

function normalizeProvider(provider: string): string {
  const raw = provider.trim().toLowerCase()
  if (raw === "facebook" || raw === "facebook_page" || raw === "fb") return "facebook_page"
  if (raw === "google_calendar" || raw === "gcal" || raw === "calendar") return "google_calendar"
  if (raw === "google_drive" || raw === "gdrive" || raw === "drive") return "google_drive"
  if (raw === "google" || raw === "gemini" || raw === "google_gemini") return "gemini"
  if (raw === "email" || raw === "company_email") return "gmail"
  if (raw === "managed" || raw === "opencode" || raw === "deepseek") return "deepseek"
  if (raw === "zalo" || raw === "zalo_oa") return "zalo_oa"
  if (raw === "muse" || raw === "muse_ai") return "muse"
  if (raw === "xai" || raw === "grok") return "xai"
  if (raw === "mistral") return "mistral"
  return raw
}

const OFFICIAL_BRAND_KEYS = new Set([
  "slack",
  "gmail",
  "google_calendar",
  "google_drive",
  "facebook_page",
  "instagram",
  "linkedin",
  "github",
  "telegram",
  "notion",
  "zalo_oa",
  "openai",
  "anthropic",
  "gemini",
  "deepseek",
  "openrouter",
  "muse",
  "xai",
  "mistral",
])

export function hasOfficialBrandLogo(provider: string): boolean {
  return OFFICIAL_BRAND_KEYS.has(normalizeProvider(provider))
}

export function ConnectorBrandIcon({
  provider,
  size = 34,
  className,
}: {
  provider: string
  size?: number
  className?: string
}) {
  const key = normalizeProvider(provider)
  const iconPx = Math.max(16, Math.round(size * 0.56))

  const svg = (() => {
    switch (key) {
      case "slack":
        return (
          <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M5.5 15a2 2 0 1 1-2-2h2v2zm1 0a2 2 0 1 1 4 0v5a2 2 0 1 1-4 0v-5z" fill="#E01E5A" />
            <path d="M9 5.5a2 2 0 1 1 2-2v2H9zm0 1a2 2 0 1 1 0 4H4a2 2 0 1 1 0-4h5z" fill="#36C5F0" />
            <path d="M18.5 9a2 2 0 1 1 2 2h-2V9zm-1 0a2 2 0 1 1-4 0V4a2 2 0 1 1 4 0v5z" fill="#2EB67D" />
            <path d="M15 18.5a2 2 0 1 1-2 2v-2h2zm0-1a2 2 0 1 1 0-4h5a2 2 0 1 1 0 4h-5z" fill="#ECB22E" />
          </svg>
        )
      case "gmail":
        return (
          <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M3 6.5V18a1.5 1.5 0 0 0 1.5 1.5H6V10l6 4.5L18 10v9.5h1.5A1.5 1.5 0 0 0 21 18V6.5l-9 6.75L3 6.5z" fill="#EA4335" />
            <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H6l6 4.5V13.25L3 6.5z" fill="#C5221F" />
            <path d="M21 6.5A1.5 1.5 0 0 0 19.5 5H18l-6 4.5v3.75L21 6.5z" fill="#FBBC04" />
            <path d="M3 10v8a1.5 1.5 0 0 0 1.5 1.5H6V10H3z" fill="#4285F4" />
            <path d="M18 10v9.5h1.5A1.5 1.5 0 0 0 21 18v-8h-3z" fill="#34A853" />
          </svg>
        )
      case "google_calendar":
        return (
          <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="3" y="3" width="18" height="18" rx="3" fill="#4285F4" />
            <rect x="6.5" y="6.5" width="11" height="11" rx="1" fill="#FFFFFF" />
            <path d="M17.5 3H21v3.5h-3.5V3z" fill="#1967D2" />
            <path d="M17.5 17.5H21V21h-3.5v-3.5z" fill="#EA4335" />
            <path d="M6.5 17.5h11V21h-11v-3.5z" fill="#34A853" />
            <path d="M17.5 6.5H21v11h-3.5v-11z" fill="#FBBC04" />
            <text x="12" y="14.5" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#1A73E8" fontFamily="ui-sans-serif, system-ui, sans-serif">
              31
            </text>
          </svg>
        )
      case "google_drive":
        return (
          <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M8.6 3.5h6.8l6.1 10.6h-6.8L8.6 3.5z" fill="#FBBC04" />
            <path d="M2.5 14.1L8.6 3.5l3.4 5.9-6.1 10.6L2.5 14.1z" fill="#34A853" />
            <path d="M5.9 20h12.2l3.4-5.9H9.3L5.9 20z" fill="#4285F4" />
          </svg>
        )
      case "facebook_page":
        return (
          <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="12" cy="12" r="10" fill="#1877F2" />
            <path
              d="M15.4 12.8l.4-2.7h-2.6V8.4c0-.8.4-1.5 1.5-1.5h1.2V4.6S14.8 4.4 13.7 4.4c-2.2 0-3.6 1.3-3.6 3.7v2H7.7v2.7h2.4v6.6a10 10 0 0 0 3.1 0v-6.6h2.2z"
              fill="#FFFFFF"
            />
          </svg>
        )
      case "instagram":
        return (
          <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <defs>
              <linearGradient id="rr-ig-grad" x1="3" y1="21" x2="21" y2="3" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#F58529" />
                <stop offset="45%" stopColor="#DD2A7B" />
                <stop offset="80%" stopColor="#8134AF" />
                <stop offset="100%" stopColor="#515BD4" />
              </linearGradient>
            </defs>
            <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" fill="url(#rr-ig-grad)" />
            <rect x="6.2" y="6.2" width="11.6" height="11.6" rx="3.4" stroke="#FFFFFF" strokeWidth="1.6" />
            <circle cx="12" cy="12" r="2.8" stroke="#FFFFFF" strokeWidth="1.6" />
            <circle cx="15.8" cy="8.2" r="0.9" fill="#FFFFFF" />
          </svg>
        )
      case "linkedin":
        return (
          <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="2.5" y="2.5" width="19" height="19" rx="3.5" fill="#0A66C2" />
            <circle cx="7.4" cy="7.8" r="1.4" fill="#FFFFFF" />
            <path d="M6.2 10.3h2.4v7.5H6.2v-7.5zm4.1 0h2.3v1.1h.03c.32-.6 1.1-1.25 2.27-1.25 2.43 0 2.88 1.6 2.88 3.68v3.97h-2.4v-3.52c0-.84-.02-1.92-1.17-1.92-1.17 0-1.35.91-1.35 1.86v3.58h-2.4v-7.5z" fill="#FFFFFF" />
          </svg>
        )
      case "github":
        return (
          <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M12 2.2a9.8 9.8 0 0 0-3.1 19.1c.5.1.68-.22.68-.48v-1.7c-2.73.6-3.3-1.31-3.3-1.31-.45-1.14-1.1-1.44-1.1-1.44-.9-.61.07-.6.07-.6 1 .07 1.52 1.02 1.52 1.02.88 1.52 2.32 1.08 2.88.83.09-.64.35-1.08.63-1.33-2.18-.25-4.47-1.09-4.47-4.85 0-1.07.38-1.95 1.01-2.64-.1-.25-.44-1.25.1-2.6 0 0 .83-.26 2.7 1a9.4 9.4 0 0 1 4.92 0c1.87-1.26 2.7-1 2.7-1 .54 1.35.2 2.35.1 2.6.63.69 1.01 1.57 1.01 2.64 0 3.77-2.3 4.6-4.49 4.84.36.31.67.91.67 1.84v2.72c0 .26.18.58.69.48A9.8 9.8 0 0 0 12 2.2z"
              fill="currentColor"
            />
          </svg>
        )
      case "telegram":
        return (
          <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="12" cy="12" r="10" fill="#26A5E4" />
            <path
              d="M16.9 7.6L6.4 11.7c-.7.3-.7.8-.1 1l2.7.8 6.2-3.9c.3-.2.6-.1.3.1l-5 4.5-.2 2.8c.3 0 .4-.1.6-.3l1.4-1.4 2.9 2.1c.5.3.9.1 1-.5l1.8-8.6c.2-.8-.3-1.1-1.1-.7z"
              fill="#FFFFFF"
            />
          </svg>
        )
      case "notion":
        return (
          <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M5.2 4.3L16 3.5c1-.1 1.3.1 2 .6l2.4 1.7c.4.3.5.5.5.9v12.8c0 .8-.3 1.3-1.2 1.4l-13.2.8c-.7 0-1.1-.1-1.5-.6l-2-2.6c-.4-.5-.5-.9-.5-1.5V5.7c0-.7.3-1.3 1.2-1.4h1.5z"
              fill="#FFFFFF"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <path d="M8.7 16.9V9.2l4.8 7.5h1.9V8.5h-1.6v5.9L9.4 8.5H7.2v8.4h1.5z" fill="currentColor" />
          </svg>
        )
      case "zalo_oa":
        return (
          <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="#0068FF" />
            <path d="M6.8 8.2h5.9v1.5l-3.9 4.8h4v1.7H6.6v-1.5l3.9-4.8H6.8V8.2z" fill="#FFFFFF" />
            <circle cx="16.4" cy="14.9" r="1.4" fill="#FFFFFF" />
          </svg>
        )
      case "openai":
        return (
          <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M12 3.2a4.3 4.3 0 0 1 3.7 2.1 4.3 4.3 0 0 1 4.6 4.8 4.3 4.3 0 0 1-1.2 5.9 4.3 4.3 0 0 1-5.8 4.8A4.3 4.3 0 0 1 8.3 18.7a4.3 4.3 0 0 1-4.6-4.8A4.3 4.3 0 0 1 4.9 8a4.3 4.3 0 0 1 5.8-4.8c.4 0 .9 0 1.3 0z"
              stroke="currentColor"
              strokeWidth="1.6"
            />
            <polygon points="12,8.5 15,10.2 15,13.8 12,15.5 9,13.8 9,10.2" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        )
      case "anthropic":
        return (
          <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M14.3 5h2.5l4.7 14h-2.6l-4.6-14zM8.3 5h2.6l4.6 14h-2.6l-.9-3H7.2l-.9 3H3.7L8.3 5zm-.4 8.7h3.3L9.6 8.3l-1.7 5.4z" fill="#D97757" />
          </svg>
        )
      case "gemini":
        return (
          <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <defs>
              <linearGradient id="rr-gem-grad" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#4285F4" />
                <stop offset="55%" stopColor="#9B72CB" />
                <stop offset="100%" stopColor="#D96570" />
              </linearGradient>
            </defs>
            <path d="M12 2.5C12.8 8.3 15.7 11.2 21.5 12c-5.8.8-8.7 3.7-9.5 9.5-.8-5.8-3.7-8.7-9.5-9.5 5.8-.8 8.7-3.7 9.5-9.5z" fill="url(#rr-gem-grad)" />
          </svg>
        )
      case "deepseek":
        return (
          <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="12" cy="12" r="9.5" fill="#4D6BFE" />
            <path
              d="M7.5 13.3c1.2-3.4 4.1-5.4 7.7-5.1-1.3 1.4-2.1 2.7-2.2 4.3 1.5-.3 2.7.2 3.7 1.3-1.4 2.1-3.6 3.2-6.4 3-1.4-.1-2.5-.7-2.8-1.8-.1-.5-.1-1.1 0-1.7z"
              fill="#FFFFFF"
            />
          </svg>
        )
      case "openrouter":
        return (
          <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="6" cy="12" r="2.3" stroke="currentColor" strokeWidth="1.7" />
            <circle cx="18" cy="6.5" r="2.3" stroke="currentColor" strokeWidth="1.7" />
            <circle cx="18" cy="17.5" r="2.3" stroke="currentColor" strokeWidth="1.7" />
            <path d="M8.2 11.2L15.8 7.3M8.2 12.8l7.6 3.9" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          </svg>
        )
      case "muse":
        return (
          <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <defs>
              <linearGradient id="rr-muse-grad" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#6366F1" />
                <stop offset="100%" stopColor="#EC4899" />
              </linearGradient>
            </defs>
            <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" fill="url(#rr-muse-grad)" />
            <path
              d="M6.8 16.6V7.8l5.2 5 5.2-5v8.8h-2.1v-4.5L12 15.1l-3.1-3v4.5H6.8z"
              fill="#FFFFFF"
            />
          </svg>
        )
      case "xai":
        return (
          <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="#111827" />
            <path d="M7.2 7.2l9.6 9.6M16.8 7.2l-9.6 9.6" stroke="#FFFFFF" strokeWidth="2.1" strokeLinecap="round" />
          </svg>
        )
      case "mistral":
        return (
          <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="4" y="5" width="4" height="3.2" fill="#F59E0B" />
            <rect x="16" y="5" width="4" height="3.2" fill="#F59E0B" />
            <rect x="4" y="8.6" width="7.2" height="3.2" fill="#F97316" />
            <rect x="12.8" y="8.6" width="7.2" height="3.2" fill="#F97316" />
            <rect x="4" y="12.2" width="16" height="3.2" fill="#EA580C" />
            <rect x="4" y="15.8" width="4" height="3.2" fill="#DC2626" />
            <rect x="10" y="15.8" width="4" height="3.2" fill="#DC2626" />
            <rect x="16" y="15.8" width="4" height="3.2" fill="#DC2626" />
          </svg>
        )
      default:
        return <PlugIcon style={{ width: iconPx, height: iconPx }} className="text-foreground/70" strokeWidth={1.75} aria-hidden="true" />
    }
  })()

  const isKnown = OFFICIAL_BRAND_KEYS.has(key)

  return (
    <span
      data-testid={isKnown ? `brand-icon-${key}` : "brand-icon-fallback"}
      style={{ width: size, height: size }}
      className={cn(
        "grid shrink-0 place-items-center rounded-lg border border-border-strong/75 bg-card text-foreground shadow-2xs",
        className,
      )}
    >
      {svg}
    </span>
  )
}
