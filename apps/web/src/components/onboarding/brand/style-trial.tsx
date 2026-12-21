import { useEffect, useRef, useState } from "react"
import { CustomerPreview } from "./customer-preview"
import type { Project } from "./adapter"
import { safeHex } from "./logo-engine"
import { BRAND_THEMES, themeByIndex, type BrandStudioState } from "./studio-engine"

type Props = {
  project: Project
  studio: BrandStudioState
  stack: string
  close: () => void
  apply: (patch: Partial<Project>, settings: Partial<BrandStudioState>) => void
}

function blend(hex: string, target: string, weight: number) {
  return (
    "#" +
    [1, 3, 5]
      .map((i) => {
        const from = parseInt(hex.slice(i, i + 2), 16)
        const to = parseInt(target.slice(i, i + 2), 16)
        return Math.round(from + (to - from) * weight)
          .toString(16)
          .padStart(2, "0")
      })
      .join("")
  )
}

export function StyleTrial({ project, studio, stack, close, apply }: Props) {
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    panel.current?.scrollIntoView({ block: "start" })
  }, [])
  const theme = themeByIndex(studio.themeIndex)
  const color = project.profile.color
  const base = safeHex(color?.value, theme.primary)
  const secondary = safeHex(color?.accents?.[0], theme.accent)
  const [hue, setHue] = useState(0)
  const [primary, setPrimary] = useState(base)
  const [accent, setAccent] = useState(secondary)
  const [keep, setKeep] = useState(true)
  const [face, setFace] = useState("")
  const [original, setOriginal] = useState(false)
  const font = BRAND_THEMES.find((t) => t.font === face)
  const nextPrimary = keep ? base : primary
  const changed = nextPrimary !== base || accent !== secondary
  const patch: Partial<Project> = {}
  if (changed)
    patch.profile = {
      ...project.profile,
      color: {
        value: nextPrimary,
        accents: [accent, ...(color?.accents?.slice(1) ?? [])],
        edited: true,
        source: "Edited by you",
        version: project.version + 1,
      },
    }
  if (font) patch.font = font.font
  function adjust(n: number) {
    setOriginal(false)
    setHue(n)
    setAccent(blend(secondary, n > 0 ? "#ff9654" : "#559ded", Math.abs(n) / 100))
    setPrimary(blend(base, n > 0 ? "#973a1e" : "#143486", Math.abs(n) / 100))
  }
  return (
    <div className="style-trial" ref={panel}>
      <div>
        <h2 className="book-h2">Fine-tune your look</h2>
        <p>Start with your current palette. Your logo, photos and writing stay the same.</p>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={keep}
            onChange={(e) => {
              setKeep(e.target.checked)
              setOriginal(false)
            }}
          />
          Keep my primary color
        </label>
        <label>
          <span className="flex justify-between">
            <span>Cooler</span>
            <span>Warmer</span>
          </span>
          <input
            className="w-full"
            type="range"
            min="-100"
            max="100"
            value={hue}
            aria-label="Color temperature"
            onChange={(e) => adjust(Number(e.target.value))}
          />
        </label>
        <div className="flex flex-wrap gap-4">
          <label>
            Primary
            <input
              type="color"
              disabled={keep}
              value={nextPrimary}
              onChange={(e) => {
                setOriginal(false)
                setPrimary(e.target.value)
              }}
            />
          </label>
          <label>
            Accent
            <input
              type="color"
              value={accent}
              onChange={(e) => {
                setOriginal(false)
                setAccent(e.target.value)
              }}
            />
          </label>
        </div>
        <label>
          Typeface
          <select
            value={face}
            onChange={(e) => {
              setOriginal(false)
              setFace(e.target.value)
            }}
          >
            <option value="">Keep {project.font || theme.font}</option>
            {BRAND_THEMES.filter((t) => t.font !== (project.font || theme.font)).map((t) => (
              <option key={t.font}>{t.font}</option>
            ))}
          </select>
        </label>
        <div className="flex gap-3 flex-wrap">
          <button
            type="button"
            className="studio-btn-primary"
            disabled={!changed && !font}
            onClick={() => apply(patch, font ? { typeface: undefined } : {})}
          >
            Apply to draft
          </button>
          <button type="button" className="studio-link" onClick={close}>
            Cancel
          </button>
        </div>
      </div>
      <div className="trial-sample">
        <div className="flex gap-2 justify-center">
          {["Current", "Preview"].map((text, i) => (
            <button
              type="button"
              key={text}
              className={"studio-chip " + (original === (i === 0) ? "is-selected" : "")}
              aria-pressed={original === (i === 0)}
              onClick={() => setOriginal(i === 0)}
            >
              {text}
            </button>
          ))}
        </div>
        <CustomerPreview
          studio={studio}
          project={original ? project : { ...project, ...patch }}
          artworkFont={original ? stack : font?.fontStack || stack}
        />
        <div className="book-palette-bar">
          <i style={{ background: original ? base : nextPrimary }} />
          <i style={{ background: original ? secondary : accent }} />
        </div>
        <small>
          Social post preview · {original ? project.font || theme.font : face || project.font || theme.font}
        </small>
      </div>
    </div>
  )
}
