"use client"

import type { LogoSymbol, LogoTreatment, LogoTrial } from "./studio-engine"
import { MAX_LOGO_TRIALS } from "./studio-engine"

export const LOGO_SYMBOLS: Record<LogoSymbol, { label: string; hint: string }> = {
  letter: { label: "Initial", hint: "Helps customers recognize your name at avatar size." },
  grain: { label: "Wheat", hint: "Evokes craft, ingredients and handmade warmth." },
  book: { label: "Book", hint: "Evokes learning, clarity and discovery." },
  leaf: { label: "Sprout", hint: "Evokes care, nature and steady growth." },
  sun: { label: "Sunrise", hint: "Evokes fresh starts and welcoming energy." },
  spark: { label: "Spark", hint: "Evokes focus, creativity and new ideas." },
}

export const LOGO_TREATMENTS: readonly { index: LogoTreatment; title: string; hint: string }[] = [
  { index: 0, title: "Friendly", hint: "Soft rounded seal with approachable curves." },
  { index: 1, title: "Refined", hint: "Fine framed outline with open breathing room." },
  { index: 2, title: "Bold", hint: "Solid color block with crisp geometric edges." },
] as const

export function contextualSymbols(offer = "", current?: LogoSymbol): LogoSymbol[] {
  const lead: LogoSymbol = /bakery|bread|cake|farm|food|grain|bánh|nông sản|gạo/i.test(offer)
    ? "grain"
    : /course|workshop|teach|train|book|learn|school|học|dạy|đào tạo|sách/i.test(offer)
      ? "book"
      : /flower|plant|garden|eco|wellness|spa|hoa|cây|lá|thảo mộc/i.test(offer)
        ? "leaf"
        : "spark"
  const list = Array.from(new Set<LogoSymbol>([lead, "letter", "leaf", "sun", ...(current ? [current] : [])]))
  return list.slice(0, 4)
}

export function brandInitial(name: string): string {
  const first = Array.from(name.trim())[0]
  return first ? first.toUpperCase() : "B"
}

export function safeHex(color?: string, fallback = "#245347"): string {
  return color && /^#[0-9a-f]{6}$/i.test(color.trim()) ? color.trim() : fallback
}

export function logoConceptSignature(input: {
  symbol: LogoSymbol
  treatment: LogoTreatment
  color: string
  name: string
  frame?: 0 | 1 | 2
}): string {
  return [
    input.symbol,
    input.treatment,
    safeHex(input.color).toLowerCase(),
    input.frame ?? 0,
    input.name.trim(),
  ].join("|")
}

export function generateLogoTrial(input: {
  brief: string
  currentSymbol: LogoSymbol
  currentTreatment: LogoTreatment
  existingTrials: LogoTrial[]
}): LogoTrial | null {
  if (input.existingTrials.length >= MAX_LOGO_TRIALS) return null
  const text = input.brief.trim()
  const symbolHints: [LogoSymbol, RegExp][] = [
    ["leaf", /\b(?:leaf|sprout|plant|botanical|eco|tree|flower)\b|lá|mầm|cây|hoa/i],
    ["sun", /\b(?:sun|sunrise|dawn|warmth|light|horizon)\b|mặt trời|bình minh|nắng/i],
    ["grain", /\b(?:wheat|grain|bakery|bread|craft|harvest)\b|lúa|bánh|ngũ cốc/i],
    ["book", /\b(?:book|page|learn|study|guide|academy)\b|sách|trang|học/i],
    ["spark", /\b(?:star|spark|shine|idea|modern|tech|ai)\b|sao|lấp lánh|tia/i],
    ["letter", /\b(?:letter|initial|monogram|wordmark|type)\b|chữ/i],
  ]
  const matchedSymbol = symbolHints.find(([, re]) => re.test(text))?.[0] ?? input.currentSymbol
  const treatmentIndex = [
    /\b(?:round|soft|friendly|warm|playful|gentle)\b|tròn|mềm|gần gũi/i,
    /\b(?:refined|thin|elegant|minimal|clean|light|editorial)\b|thanh lịch|mảnh|tinh tế/i,
    /\b(?:bold|strong|sharp|geometric|solid|modern)\b|đậm|mạnh|góc|sắc nét/i,
  ].findIndex((re) => re.test(text))
  const matchedTreatment = (treatmentIndex >= 0 ? treatmentIndex : input.currentTreatment) as LogoTreatment
  const frame: 1 | 2 = input.existingTrials.length === 0 ? 1 : 2
  return {
    id: `trial-${frame}-${Date.now().toString(36)}`,
    brief: text,
    symbol: matchedSymbol,
    treatment: matchedTreatment,
    frame,
  }
}

export type EmblemProps = {
  symbol: LogoSymbol
  treatment: LogoTreatment
  color: string
  name: string
  frame?: 0 | 1 | 2
  className?: string
  ariaHidden?: boolean
}

function emblemStrokeWidth(treatment: LogoTreatment): number {
  return treatment === 0 ? 4 : treatment === 1 ? 2.8 : 5
}

/**
 * Safe React vector emblem rendered strictly from validated structured enums.
 * Never executes arbitrary SVG strings or user-supplied markup.
 */
export function BrandEmblem({
  symbol,
  treatment,
  color,
  name,
  frame = 0,
  className = "studio-emblem",
  ariaHidden = false,
}: EmblemProps) {
  const safeColor = safeHex(color)
  const initial = brandInitial(name)
  const outlineOnly = treatment === 1
  const fgColor = outlineOnly ? safeColor : "#ffffff"
  const strokeWidth = emblemStrokeWidth(treatment)
  const lineJoin = treatment === 2 ? "miter" : "round"
  const lineCap = treatment === 2 ? "square" : "round"

  return (
    <svg
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 100 100"
      role={ariaHidden ? undefined : "img"}
      aria-hidden={ariaHidden || undefined}
      aria-label={ariaHidden ? undefined : `${name || "Brand"} — ${LOGO_SYMBOLS[symbol].label} concept`}
      style={{ color: safeColor }}
      fill="currentColor"
    >
      {frame === 1 ? (
        <rect
          x="5"
          y="5"
          width="90"
          height="90"
          rx={treatment === 0 ? 33 : treatment === 1 ? 17 : 6}
          fill={outlineOnly ? "none" : "currentColor"}
          stroke={outlineOnly ? "currentColor" : "none"}
          strokeWidth={outlineOnly ? 2.5 : undefined}
        />
      ) : frame === 2 ? (
        <path
          d="M50 3Q94 3 94 48V78Q50 108 6 78V48Q6 3 50 3Z"
          fill={outlineOnly ? "none" : "currentColor"}
          stroke={outlineOnly ? "currentColor" : "none"}
          strokeWidth={outlineOnly ? 2.5 : undefined}
        />
      ) : treatment === 0 ? (
        <circle cx="50" cy="50" r="47" />
      ) : treatment === 1 ? (
        <rect x="7" y="4" width="86" height="92" rx="43" fill="none" stroke="currentColor" strokeWidth="2.5" />
      ) : (
        <path d="M4 4H96V69L69 96H4Z" />
      )}
      <g
        style={{ color: fgColor }}
        stroke="currentColor"
        fill="none"
        strokeLinejoin={lineJoin}
        strokeLinecap={lineCap}
        strokeWidth={strokeWidth}
      >
        {symbol === "letter" && (
          <text
            x="50"
            y="70"
            textAnchor="middle"
            fontFamily={treatment === 1 ? "Georgia, serif" : "Arial, sans-serif"}
            fontSize="58"
            fontWeight={treatment === 1 ? 400 : 700}
            fill="currentColor"
            stroke="none"
          >
            {initial}
          </text>
        )}
        {symbol === "spark" && (
          <path
            fill="currentColor"
            stroke="none"
            d="M50 16Q53 47 83 50Q53 53 50 84Q47 53 17 50Q47 47 50 16"
          />
        )}
        {symbol === "grain" && (
          <path d="M50 80V38M50 40Q36 29 50 17Q64 29 50 40ZM50 71Q28 70 28 52Q47 52 50 71ZM50 71Q72 70 72 52Q53 52 50 71ZM50 52Q31 50 31 34Q47 35 50 52ZM50 52Q69 50 69 34Q53 35 50 52Z" />
        )}
        {symbol === "book" && (
          <path d="M50 73Q39 63 22 64V31Q39 30 50 40Q61 30 78 31V64Q61 63 50 73V40M30 43L40 46M60 46L70 43" />
        )}
        {symbol === "leaf" && (
          <path d="M49 77Q50 61 41 51M46 60Q21 59 23 34Q48 34 46 60ZM49 68L64 42M55 55Q46 26 78 22Q82 52 55 55Z" />
        )}
        {symbol === "sun" && (
          <path d="M21 60H79M31 70H69M31 60A19 19 0 0 1 69 60M50 22V30M24 33L30 39M76 33L70 39" />
        )}
      </g>
    </svg>
  )
}

function escapeXml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;")
}

/** Builds a clean, standalone SVG string from validated enum choices for local file download. */
export function serializeSafeEmblemSvg(input: {
  symbol: LogoSymbol
  treatment: LogoTreatment
  color: string
  name: string
  frame?: 0 | 1 | 2
}): string {
  const safeColor = safeHex(input.color)
  const initial = escapeXml(brandInitial(input.name))
  const frame = input.frame ?? 0
  const t = input.treatment
  const outline = t === 1
  const frameMarkup =
    frame === 1
      ? `<rect x="5" y="5" width="90" height="90" rx="${t === 0 ? 33 : t === 1 ? 17 : 6}" ${outline ? 'fill="none" stroke="currentColor" stroke-width="2.5"' : 'fill="currentColor"'}/>`
      : frame === 2
        ? `<path d="M50 3Q94 3 94 48V78Q50 108 6 78V48Q6 3 50 3Z" ${outline ? 'fill="none" stroke="currentColor" stroke-width="2.5"' : 'fill="currentColor"'}/>`
        : t === 0
          ? '<circle cx="50" cy="50" r="47" fill="currentColor"/>'
          : t === 1
            ? '<rect x="7" y="4" width="86" height="92" rx="43" fill="none" stroke="currentColor" stroke-width="2.5"/>'
            : '<path d="M4 4H96V69L69 96H4Z" fill="currentColor"/>'

  const innerMap: Record<LogoSymbol, string> = {
    letter: `<text x="50" y="70" text-anchor="middle" font-family="${t === 1 ? "Georgia,serif" : "Arial,sans-serif"}" font-size="58" font-weight="${t === 1 ? 400 : 700}" fill="currentColor" stroke="none">${initial}</text>`,
    spark: '<path fill="currentColor" stroke="none" d="M50 16Q53 47 83 50Q53 53 50 84Q47 53 17 50Q47 47 50 16"/>',
    grain:
      '<path d="M50 80V38M50 40Q36 29 50 17Q64 29 50 40ZM50 71Q28 70 28 52Q47 52 50 71ZM50 71Q72 70 72 52Q53 52 50 71ZM50 52Q31 50 31 34Q47 35 50 52ZM50 52Q69 50 69 34Q53 35 50 52Z"/>',
    book: '<path d="M50 73Q39 63 22 64V31Q39 30 50 40Q61 30 78 31V64Q61 63 50 73V40M30 43L40 46M60 46L70 43"/>',
    leaf: '<path d="M49 77Q50 61 41 51M46 60Q21 59 23 34Q48 34 46 60ZM49 68L64 42M55 55Q46 26 78 22Q82 52 55 55Z"/>',
    sun: '<path d="M21 60H79M31 70H69M31 60A19 19 0 0 1 69 60M50 22V30M24 33L30 39M76 33L70 39"/>',
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" color="${safeColor}">${frameMarkup}<g color="${outline ? safeColor : "#ffffff"}" stroke="currentColor" fill="none" stroke-linejoin="${t === 2 ? "miter" : "round"}" stroke-linecap="${t === 2 ? "square" : "round"}" stroke-width="${emblemStrokeWidth(t)}">${innerMap[input.symbol]}</g></svg>`
}

/**
 * Renders the validated structured emblem directly onto a 512×512 PNG File using Canvas 2D
 * primitives (no SVG script execution) so persisted assets pass strict raster image checks
 * across media.ts, Company Assets API, and Brand Kit reopen.
 */
export async function renderEmblemToPngFile(input: {
  symbol: LogoSymbol
  treatment: LogoTreatment
  color: string
  name: string
  frame?: 0 | 1 | 2
}): Promise<File> {
  const size = 512
  const canvas = document.createElement("canvas")
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Could not prepare logo image.")

  const scale = size / 100
  ctx.scale(scale, scale)
  const color = safeHex(input.color)
  const t = input.treatment
  const frame = input.frame ?? 0
  const outline = t === 1

  ctx.fillStyle = color
  ctx.strokeStyle = color
  ctx.lineWidth = 2.5

  const drawFrame = () => {
    if (frame === 1) {
      const r = t === 0 ? 33 : t === 1 ? 17 : 6
      const p = new Path2D()
      p.roundRect(5, 5, 90, 90, r)
      if (outline) ctx.stroke(p)
      else ctx.fill(p)
      return
    }
    if (frame === 2) {
      const p = new Path2D("M50 3Q94 3 94 48V78Q50 108 6 78V48Q6 3 50 3Z")
      if (outline) ctx.stroke(p)
      else ctx.fill(p)
      return
    }
    if (t === 0) {
      ctx.beginPath()
      ctx.arc(50, 50, 47, 0, Math.PI * 2)
      ctx.fill()
      return
    }
    if (t === 1) {
      const p = new Path2D()
      p.roundRect(7, 4, 86, 92, 43)
      ctx.stroke(p)
      return
    }
    const p = new Path2D("M4 4H96V69L69 96H4Z")
    ctx.fill(p)
  }

  drawFrame()

  const fg = outline ? color : "#ffffff"
  ctx.strokeStyle = fg
  ctx.fillStyle = fg
  ctx.lineWidth = emblemStrokeWidth(t)
  ctx.lineJoin = t === 2 ? "miter" : "round"
  ctx.lineCap = t === 2 ? "square" : "round"

  if (input.symbol === "letter") {
    ctx.font = `${t === 1 ? "400" : "700"} 58px ${t === 1 ? "Georgia, serif" : "Arial, sans-serif"}`
    ctx.textAlign = "center"
    ctx.textBaseline = "alphabetic"
    ctx.fillText(brandInitial(input.name), 50, 70)
  } else if (input.symbol === "spark") {
    ctx.fill(new Path2D("M50 16Q53 47 83 50Q53 53 50 84Q47 53 17 50Q47 47 50 16"))
  } else {
    const paths: Record<Exclude<LogoSymbol, "letter" | "spark">, string> = {
      grain:
        "M50 80V38M50 40Q36 29 50 17Q64 29 50 40ZM50 71Q28 70 28 52Q47 52 50 71ZM50 71Q72 70 72 52Q53 52 50 71ZM50 52Q31 50 31 34Q47 35 50 52ZM50 52Q69 50 69 34Q53 35 50 52Z",
      book: "M50 73Q39 63 22 64V31Q39 30 50 40Q61 30 78 31V64Q61 63 50 73V40M30 43L40 46M60 46L70 43",
      leaf: "M49 77Q50 61 41 51M46 60Q21 59 23 34Q48 34 46 60ZM49 68L64 42M55 55Q46 26 78 22Q82 52 55 55Z",
      sun: "M21 60H79M31 70H69M31 60A19 19 0 0 1 69 60M50 22V30M24 33L30 39M76 33L70 39",
    }
    ctx.stroke(new Path2D(paths[input.symbol]))
  }

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"))
  if (!blob) throw new Error("Could not export logo image.")
  const slug =
    input.name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 32) || "brand"
  return new File([blob], `${slug}-logo-concept.png`, { type: "image/png" })
}
