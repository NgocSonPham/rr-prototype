"use client"

import * as React from "react"
import { CheckIcon, ImageIcon, LayersIcon, ShieldCheckIcon } from "lucide-react"
import { cn } from "../../lib/utils"

export type ReferenceAssetRole = "logo" | "product" | "character"

export type ReferenceAssetItem = {
  id: string
  name: string
  role: ReferenceAssetRole
  sourceLabel: string
  svgMarkup?: string
  imageUrl?: string
}

const WORKOPTIONAL_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="64" fill="#0F172A"/>
  <rect x="44" y="44" width="424" height="424" rx="40" fill="none" stroke="#F8FAFC" stroke-opacity="0.16" stroke-width="4"/>
  <path d="M118 168 L174 344 L224 226 L274 344 L330 168" fill="none" stroke="#F8FAFC" stroke-width="28" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="378" cy="186" r="24" fill="#DC2626"/>
  <rect x="118" y="382" width="276" height="10" rx="5" fill="#DC2626"/>
</svg>`

const BOOK2_COVER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="640" viewBox="0 0 512 640">
  <rect width="512" height="640" fill="#F8FAFC"/>
  <rect x="56" y="36" width="400" height="568" rx="18" fill="#0F172A"/>
  <rect x="56" y="36" width="24" height="568" rx="6" fill="#1E293B"/>
  <rect x="108" y="88" width="64" height="10" rx="5" fill="#DC2626"/>
  <text x="108" y="152" fill="#F8FAFC" font-family="system-ui, -apple-system, sans-serif" font-size="22" font-weight="700" letter-spacing="2">WORKOPTIONAL</text>
  <text x="108" y="240" fill="#F8FAFC" font-family="Georgia, serif" font-size="40" font-weight="700">The Ten</text>
  <text x="108" y="290" fill="#F8FAFC" font-family="Georgia, serif" font-size="40" font-weight="700">Commandments</text>
  <text x="108" y="340" fill="#F8FAFC" font-family="Georgia, serif" font-size="36" font-weight="400">for the AI Age</text>
  <rect x="108" y="384" width="296" height="2" fill="#F8FAFC" fill-opacity="0.22"/>
  <text x="108" y="428" fill="#CBD5E1" font-family="system-ui, sans-serif" font-size="16" font-weight="500">San Eng · Dr. Felix Arndt · Alvin Foo</text>
  <rect x="108" y="514" width="144" height="34" rx="17" fill="#DC2626"/>
  <text x="128" y="536" fill="#F8FAFC" font-family="system-ui, sans-serif" font-size="14" font-weight="700">FEB 23, 2027</text>
</svg>`

const AUTHOR_KEYNOTE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#0F172A"/>
  <circle cx="256" cy="196" r="78" fill="#E2E8F0"/>
  <path d="M120 448 C128 342 184 298 256 298 C328 298 384 342 392 448 Z" fill="#334155"/>
  <path d="M232 298 L256 368 L280 298 Z" fill="#F8FAFC"/>
  <rect x="249" y="328" width="14" height="44" rx="4" fill="#DC2626"/>
  <rect x="36" y="36" width="170" height="32" rx="8" fill="#1E293B"/>
  <text x="52" y="57" fill="#F8FAFC" font-family="system-ui, sans-serif" font-size="13" font-weight="600">AUTHOR STUDIO REF</text>
</svg>`

export const DEFAULT_REFERENCE_ASSETS: readonly ReferenceAssetItem[] = [
  {
    id: "ref-wo-logo",
    name: "WorkOptional Wave Logo",
    role: "logo",
    sourceLabel: "Company Brand Kit",
    imageUrl: "/demo/workoptional/logo-wave.png",
    svgMarkup: WORKOPTIONAL_LOGO_SVG,
  },
  {
    id: "ref-book2-cover",
    name: "Book 2 Hardcover Cover",
    role: "product",
    sourceLabel: "Project Assets",
    imageUrl: "/demo/workoptional/book2-cover.jpg",
    svgMarkup: BOOK2_COVER_SVG,
  },
  {
    id: "ref-author-keynote",
    name: "San Eng · CEO 500 Keynote",
    role: "character",
    sourceLabel: "Brand Kit · People",
    imageUrl: "/demo/workoptional/san-keynote-aef.jpg",
    svgMarkup: AUTHOR_KEYNOTE_SVG,
  },
  {
    id: "ref-authors-meet",
    name: "Meet the Authors",
    role: "character",
    sourceLabel: "Brand Kit · Authors",
    imageUrl: "/demo/workoptional/authors-meet.jpg",
  },
]

const ROLE_LABELS: Record<ReferenceAssetRole, string> = {
  logo: "Logo",
  product: "Product",
  character: "Character",
}

export function svgToDataUri(svgMarkup: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`
}

/**
 * Rasterizes an SVG or remote image reference into a base64 PNG data URL
 * suitable for OpenAI /v1/images/edits multipart upload.
 */
export async function referenceAssetToPngDataUrl(
  asset: ReferenceAssetItem,
): Promise<string | null> {
  if (asset.imageUrl && asset.imageUrl.startsWith("data:image/")) {
    return asset.imageUrl
  }
  if (typeof window === "undefined" || typeof document === "undefined") {
    return null
  }
  const src = asset.imageUrl || (asset.svgMarkup ? svgToDataUri(asset.svgMarkup) : null)
  if (!src) return null

  return new Promise((resolve) => {
    const img = new window.Image()
    img.crossOrigin = "anonymous"
    img.onload = () => {
      try {
        const w = Math.min(1024, img.naturalWidth || 512)
        const h = Math.min(1024, img.naturalHeight || 512)
        const canvas = document.createElement("canvas")
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext("2d")
        if (!ctx) {
          resolve(null)
          return
        }
        ctx.drawImage(img, 0, 0, w, h)
        resolve(canvas.toDataURL("image/png"))
      } catch {
        resolve(null)
      }
    }
    img.onerror = () => resolve(null)
    img.src = src
  })
}

export function ReferenceAssetPicker({
  selectedIds,
  onChange,
  maxSelections = 3,
}: {
  selectedIds: readonly string[]
  onChange: (nextIds: string[]) => void
  maxSelections?: number
}) {
  const selectedSet = React.useMemo(() => new Set(selectedIds), [selectedIds])

  const toggleAsset = (id: string) => {
    if (selectedSet.has(id)) {
      onChange(selectedIds.filter((item) => item !== id))
      return
    }
    if (selectedIds.length >= maxSelections) {
      onChange([...selectedIds.slice(1), id])
      return
    }
    onChange([...selectedIds, id])
  }

  return (
    <div
      data-testid="reference-asset-picker"
      className="space-y-2 rounded-xl border border-border-strong/75 bg-card p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <LayersIcon className="size-3.5 text-foreground/80" aria-hidden="true" />
          <span className="text-[12px] font-semibold text-foreground">
            Reference Objects (Brand Kit &amp; Assets)
          </span>
        </div>
        <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground">
          <ShieldCheckIcon className="size-3 text-emerald-600" aria-hidden="true" />
          {selectedIds.length}/{maxSelections} attached
        </span>
      </div>

      <p className="text-[11px] leading-snug text-muted-foreground">
        Attach real Company Brand Kit or Project Assets so OpenAI edits and Hybrid Overlays preserve exact logo, Book 2 cover, and character fidelity.
      </p>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {DEFAULT_REFERENCE_ASSETS.map((asset) => {
          const active = selectedSet.has(asset.id)
          const thumbSrc = asset.imageUrl ?? (asset.svgMarkup ? svgToDataUri(asset.svgMarkup) : null)
          return (
            <button
              key={asset.id}
              type="button"
              data-testid={`ref-asset-${asset.id}`}
              aria-pressed={active}
              onClick={() => toggleAsset(asset.id)}
              className={cn(
                "flex cursor-pointer items-center gap-2.5 rounded-lg border p-2 text-left transition-all outline-none focus-visible:ring-2 focus-visible:ring-primary/35",
                active
                  ? "border-primary bg-primary-soft/30 ring-1 ring-primary/20"
                  : "border-border-strong/70 bg-muted/20 hover:border-foreground/40 hover:bg-card",
              )}
            >
              <div className="relative size-10 shrink-0 overflow-hidden rounded-md border border-border bg-background">
                {thumbSrc ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={thumbSrc}
                    alt={asset.name}
                    className="size-full object-cover"
                  />
                ) : (
                  <div className="grid size-full place-items-center text-muted-foreground">
                    <ImageIcon className="size-4" aria-hidden="true" />
                  </div>
                )}
                {active && (
                  <span className="absolute top-0.5 right-0.5 grid size-4 place-items-center rounded-full bg-primary text-primary-foreground">
                    <CheckIcon className="size-2.5" strokeWidth={2.5} aria-hidden="true" />
                  </span>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="truncate text-[11.5px] font-semibold text-foreground">
                  {asset.name}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                  <span className="rounded bg-muted px-1 py-0.5 font-medium text-foreground/80">
                    {ROLE_LABELS[asset.role]}
                  </span>
                  <span className="truncate">{asset.sourceLabel}</span>
                </div>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
