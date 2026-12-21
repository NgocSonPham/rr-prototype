"use client"

import { IS_MOCK } from "@/lib/data/client"

import { useEffect, useLayoutEffect, useRef, useState } from "react"
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Download,
  FileText,
  Globe,
  Grid,
  Images,
  Layers,
  LoaderCircle,
  MessageSquare,
  Pencil,
  RotateCcw,
  Save,
  ScanEye,
  Users,
} from "lucide-react"
import { StyleTrial } from "./style-trial"
import { Textarea } from "@/components/ui/textarea"
import { palette, type Project } from "./adapter"
import { Assets } from "./assets"
import { Palette } from "./palette"
import { gallery } from "./media"
import { AssetImage } from "./visual"
import { BrandEmblem, brandInitial, safeHex, serializeSafeEmblemSvg } from "./logo-engine"
import { TypefacePicker, useTypeface } from "./typeface"
import {
  BRAND_THEMES,
  DEFAULT_AVOID,
  DEFAULT_BG_RULE,
  DEFAULT_GRID_RULE,
  DEFAULT_ICON_RULE,
  VOICE_OPTIONS,
  findUploadedLogo,
  generateBrandCopy,
  isConceptLogo,
  WORKOPTIONAL_THEMES,
  themeByIndex,
  validateGuideFields,
  type BrandStudioState,
  type LogoSymbol,
  type LogoTreatment,
} from "./studio-engine"

const CHAPTERS = [
  "Cover",
  "Foundation",
  "Logo",
  "Colors",
  "Logo on backgrounds",
  "Typography",
  "Brand voice",
  "Icons",
  "Layout & grid",
  "Applications",
] as const

type AppTab = "fb" | "li" | "ig" | "email" | "hero"

const APP_TABS: { id: AppTab; label: string }[] = [
  { id: "fb", label: "Facebook" },
  { id: "li", label: "LinkedIn" },
  { id: "ig", label: "Instagram" },
  { id: "email", label: "Email" },
  { id: "hero", label: "Website" },
]

export type BrandBookProps = {
  libraryUser?: string
  project: Project
  studio: BrandStudioState
  dirty: boolean
  saving: boolean
  editing: boolean
  onEdit: () => void
  onBack?:()=>void
  onCancel: () => void
  reopened: boolean
  draft: boolean
  error: string
  onEditCompany: (chapter: number) => void
  onUpdateProject: (patch: Partial<Project>) => void
  onUpdateStudio: (patch: Partial<BrandStudioState>) => void
  onOpenLogoWorkshop: () => void
  onSave: () => Promise<void>
  onEnterCompany: () => Promise<void>
}

export function BrandBook({
  libraryUser,
  project,
  studio,
  dirty,
  saving,
  editing,
  onEdit,
  onBack,
  onCancel,
  reopened,
  draft,
  error,
  onEditCompany,
  onUpdateProject,
  onUpdateStudio,
  onOpenLogoWorkshop,
  onSave,
  onEnterCompany,
}: BrandBookProps) {
  const [chapter, setChapter] = useState(() => {
    const requested = Number(new URLSearchParams(location.search).get("chapter"))
    return Number.isInteger(requested) && CHAPTERS[requested] ? requested : 0
  })
  const [trying, setTrying] = useState(false)
  const pages = useRef<HTMLDivElement>(null)
  const resume = useRef(chapter)
  function goToChapter(index: number) {
    const page = pages.current?.children[index]
    if (!page) return
    page.scrollIntoView({ block:"start", behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" })
  }
  useLayoutEffect(() => {
    const pane = pages.current
    if (!pane || trying) return
    const page = pane.children[resume.current]
    if (page) pane.scrollTop += page.getBoundingClientRect().top - pane.getBoundingClientRect().top
  }, [trying])

  function trackChapter() {
    const pane = pages.current
    if (!pane || trying) return
    const threshold = pane.getBoundingClientRect().top + Math.min(120,pane.clientHeight/3)
    let index = 0
    for (const page of pane.children) {
      if (page.getBoundingClientRect().top > threshold) break
      index = Number(page.getAttribute("data-chapter"))
    }
    if (pane.scrollHeight - pane.scrollTop - pane.clientHeight < 2) index = CHAPTERS.length - 1
    resume.current = index
    setChapter(index)
  }
  const [imageBusy, setImageBusy] = useState(false)
  const [appTab, setAppTab] = useState<AppTab>("fb")
  const [showGrid, setShowGrid] = useState(true)
  const [gridPreset, setGridPreset] = useState<"web" | "social">("web")
  const theme = IS_MOCK ? WORKOPTIONAL_THEMES[studio.themeIndex] : themeByIndex(studio.themeIndex)
  const name = project.profile.name?.value?.trim() || project.name || "Your brand"
  const primary = safeHex(project.profile.color?.value, theme.primary)
  const ink = safeHex(studio.inkColor, theme.ink)
  const fontName = project.font?.trim() || theme.font
  const { stack: fontStack, failed: fontFailed } = useTypeface(
    { user: libraryUser, company: project.organizationId },
    fontName,
    studio.typeface,
  )
  const [fontBusy, setFontBusy] = useState(false)
  const colors = palette(project.profile)
  const displayColors: [string, string][] = [
    ["Primary", primary],
    ["Ink", ink],
    ...colors.slice(1).filter(c => c.toLowerCase() !== ink.toLowerCase()).map((c, idx): [string, string] => [`Accent ${idx + 1}`, c]),
    ...(colors.length < 2
      ? [["Accent", theme.accent] as [string, string], ["Surface", theme.paper] as [string, string]]
      : []),
  ]
  const { logos, images } = gallery(project)
  const unavailable = [...logos, ...images].filter((image) => image.unavailable)
  const uploadedLogo = findUploadedLogo(logos, studio)
  const activeTrial =
    studio.activeTrialIndex != null && studio.logoTrials?.[studio.activeTrialIndex]
      ? studio.logoTrials[studio.activeTrialIndex]
      : null
  const showConcept = !uploadedLogo && studio.logoMode === "concept" && !!studio.logoSymbol
  const emblemSymbol: LogoSymbol = activeTrial?.symbol ?? studio.logoSymbol ?? "spark"
  const emblemTreatment: LogoTreatment =
    activeTrial?.treatment ?? studio.logoTreatment ?? theme.defaultTreatment
  const emblemFrame: 0 | 1 | 2 = activeTrial?.frame ?? 0

  const copy = generateBrandCopy({
    name,
    offer: project.profile.description?.value,
    audience: project.profile.audience?.value,
    voice: project.profile.voice?.value,
    goal: studio.goal || project.direction?.action,
    tagline: studio.tagline || project.direction?.promise,
    themeIndex: studio.themeIndex,
    customDrafts: studio.socialDrafts,
    emailDraft: studio.emailDraft,
    heroDraft: studio.heroDraft,
  })

  const currentTabText =
    appTab === "email" ? copy.email : appTab === "hero" ? copy.hero : copy.channels[appTab]

  const currentTabIsEdited =
    appTab === "email"
      ? studio.emailDraft !== undefined
      : appTab === "hero"
        ? studio.heroDraft !== undefined
        : studio.socialDrafts?.[appTab] !== undefined

  const badgeFor = (fieldKey: keyof Project["profile"]) => {
    const entry = project.profile[fieldKey]
    if (!entry?.value?.trim()) return "Suggested"
    if (entry.edited) return "Edited by you"
    if (entry.source && entry.source !== "Suggested") return entry.source
    return "Suggested"
  }

  const renderMark = (white = false, size: "sm" | "lg" = "sm") => {
    if (uploadedLogo) {
      return (
        <span className={`book-mark-img ${size === "lg" ? "is-lg" : ""}`}>
          <AssetImage project={project} file={uploadedLogo} contain />
        </span>
      )
    }
    if (showConcept) {
      return (
        <BrandEmblem
          symbol={emblemSymbol}
          treatment={emblemTreatment}
          color={white && emblemTreatment === 1 ? "#ffffff" : primary}
          name={name}
          frame={emblemFrame}
          className={`studio-emblem ${size === "lg" ? "is-lg" : ""}`}
        />
      )
    }
    return (
      <b
        className="book-monogram"
        style={{ background: white ? "rgba(255,255,255,0.18)" : primary, fontFamily: fontStack }}
      >
        {brandInitial(name)}
      </b>
    )
  }

  const renderLockup = (white = false) => (
    <div className="book-lockup" style={{ color: white ? "#ffffff" : ink, fontFamily: fontStack }}>
      {renderMark(white)}
      <span>{name}</span>
    </div>
  )

  const downloadConceptSvg = () => {
    const svg = serializeSafeEmblemSvg({
      symbol: emblemSymbol,
      treatment: emblemTreatment,
      color: primary,
      name,
      frame: emblemFrame,
    })
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "brand"}-logo-concept.svg`
    link.click()
    URL.revokeObjectURL(url)
  }

  function editProfile(field: "voice" | "avoid" | "name" | "description" | "audience", value: string) {
    onUpdateProject({
      profile: {
        ...project.profile,
        [field]: { value, source: "Edited by you", edited: true, version: project.version + 1 },
      },
    })
  }

  useEffect(() => {
    const url = new URL(location.href)
    url.searchParams.set("chapter", String(chapter))
    if (editing) url.searchParams.set("edit", "1")
    else url.searchParams.delete("edit")
    if (url.href !== location.href) history.replaceState(null, "", url.href)
  }, [chapter, editing])

  const issues = validateGuideFields({
    name: project.profile.name?.edited ? project.profile.name.value : "Existing company",
    minPx: studio.minPx,
    minMm: studio.minMm,
  })
  function readValue(label: string, value: string) {
    return (
      <div className="book-line">
        <small>{label}</small>
        <div className="whitespace-pre-wrap break-words">{value || "Not set"}</div>
      </div>
    )
  }

  function line(
    label: string,
    value: string,
    change: (text: string) => void,
    limit: number,
    hint = "",
    status = "",
  ) {
    if (!editing) return readValue(label, value || (hint.includes("suggested") ? hint : ""))
    return (
      <label className="guide-field">
        <span>
          {label}
          {status && <small> · {status}</small>}
          <Pencil size={13} aria-hidden />
        </span>
        <textarea
          rows={1}
          aria-label={label}
          placeholder={hint}
          value={value}
          disabled={saving}
          maxLength={limit}
          onChange={(event) => change(event.target.value)}
        />
      </label>
    )
  }
  const brandField = line(
    "Brand display name",
    project.profile.name?.value ?? name,
    (v) => editProfile("name", v),
    65,
    name,
  )
  const promiseField = line(
    "Tagline or promise",
    studio.tagline || project.direction?.promise || "",
    (v) => {
      onUpdateStudio({ tagline: v })
      onUpdateProject({ direction: { ...project.direction, promise: v } })
    },
    180,
    "What promise do you make to customers?",
  )
  const accent = safeHex(project.profile.color?.accents?.[0], theme.accent)
  const setColor = (value: string) =>
    onUpdateProject({
      profile: {
        ...project.profile,
        color: {
          ...project.profile.color,
          value,
          edited: true,
          source: "Edited by you",
          version: project.version + 1,
        },
      },
    })

  const chapterOrigin = (chapter: number) =>
    chapter === 2
      ? uploadedLogo
        ? "Original asset"
        : studio.clearSpace
          ? "Edited by you"
          : showConcept
            ? "Vector concept · suggested"
            : "Optional · add anytime"
      : chapter === 9
        ? currentTabIsEdited
          ? "Edited by you · not published"
          : "Draft suggestion · not published"
        : chapter === 1
          ? badgeFor("description")
          : chapter === 3
            ? badgeFor("color")
            : chapter === 6
              ? badgeFor("voice")
              : "Working Brand Kit"

  const gapEm = studio.clearSpace === "W" ? 1 : 0.5

  return (
    <div
      className="studio-book"
      data-active-chapter={chapter}
      data-mode={editing ? "edit" : "view"}
      style={
        {
          "--studio-main": primary,
          "--studio-ink": ink,
          "--studio-face": fontStack,
          "--studio-paper": theme.paper,
          "--studio-accent": accent,
        } as React.CSSProperties
      }
    >
      <nav aria-label="Brand guide chapters" className="book-toc">
        <small>CONTENTS</small>
        {CHAPTERS.map((label, i) => (
          <button
            key={label}
            type="button"
            className={chapter === i ? "is-active" : ""}
            aria-current={chapter === i ? "page" : undefined}
            disabled={imageBusy || trying || fontBusy}
            onClick={() => goToChapter(i)}
          >
            <span>{String(i).padStart(2, "0")}</span>
            {label}
          </button>
        ))}
      </nav>

      <article className="book-main">
        <div className="book-bar">
          {onBack && !editing && <button type="button" className="mr-auto shrink-0 text-sm text-zinc-600" onClick={onBack}>← Back</button>}
          <select
            aria-label="Brand guide chapter"
            className="book-chapter-select"
            value={chapter}
            disabled={imageBusy || trying || fontBusy}
            onChange={(e) => goToChapter(Number(e.target.value))}
          >
            {CHAPTERS.map((label, i) => (
              <option key={label} value={i}>
                {String(i).padStart(2, "0")} · {label}
              </option>
            ))}
          </select>
          <small
            className="book-status"
            role="status"
            data-state={
              trying || (!editing && dirty)
                ? "draft"
                : error
                  ? "error"
                  : dirty
                    ? "dirty"
                    : draft
                      ? "draft"
                      : "saved"
            }
          >
            {trying
              ? "Preview only"
              : dirty
                ? editing
                  ? "Unsaved changes"
                  : "Draft available"
                : editing
                  ? "Editing"
                  : draft
                    ? "Suggested draft"
                    : "Saved to company"}
          </small>
          {!editing && (
            <button
              type="button"
              className="studio-btn-border"
              onClick={reopened ? onEdit : () => onEditCompany(chapter)}
              disabled={saving || imageBusy}
            >
              <Pencil size={15} /> Edit
            </button>
          )}
          {editing && !trying && (
            <>
              <button
                type="button"
                className="studio-btn-border"
                disabled={saving || imageBusy || fontBusy}
                onClick={onCancel}
              >
                Cancel
              </button>
              <button
                type="button"
                className="studio-btn-primary"
                disabled={
                  saving ||
                  imageBusy ||
                  !!unavailable.length ||
                  fontBusy ||
                  !!Object.keys(issues).length ||
                  !dirty
                }
                aria-busy={saving}
                onClick={() => void onSave()}
              >
                {saving ? <LoaderCircle size={15} className="motion-safe:animate-spin"/> : <Save size={15}/>} Save
              </button>
            </>
          )}
          {!reopened && (
            <button
              type="button"
              className="studio-btn-primary"
              disabled={saving || imageBusy}
              aria-busy={saving}
              onClick={() => void onEnterCompany()}
            >
              Go to company
              {saving ? <LoaderCircle size={15} className="motion-safe:animate-spin"/> : <ArrowRight size={15}/>}
            </button>
          )}
        </div>

        {unavailable.length > 0 && (
          <div className="studio-alert mb-4" role="alert">
            Couldn’t load {unavailable.map((file) => file.name).join(", ")}. Reload to retry, or replace or
            remove the missing file under Logo before saving.
            {chapter !== 2 && (
              <button type="button" className="studio-link" onClick={() => goToChapter(2)}>
                Review files
              </button>
            )}
          </div>
        )}
        {error && (
          <div role="alert" className="studio-alert mb-4">
            <span>{error}</span>
            {error.includes("teammate") && (
              <button type="button" className="underline font-medium ml-2" onClick={() => location.reload()}>
                Reopen latest
              </button>
            )}
          </div>
        )}

        {editing && Object.keys(issues).length > 0 && (
          <div role="alert" className="studio-alert">
            {Object.values(issues).join(" ")} Check Foundation or Logo before saving.
          </div>
        )}
        <div className="book-pages" ref={pages} onScroll={trackChapter} tabIndex={0} aria-label="Brand Guidelines">
          {trying ? (
            <StyleTrial
              project={project}
              studio={studio}
              stack={fontStack}
              close={() => setTrying(false)}
              apply={(patch, settings) => {
                onUpdateProject(patch)
                onUpdateStudio(settings)
                setTrying(false)
              }}
            />
          ) : CHAPTERS.map((label, chapter) => (
            <section key={label} aria-label={label} className="book-sheet" data-chapter={chapter}>
              {chapter === 0 ? (
                <>
                  <div className={`book-cover theme-${studio.themeIndex} ${images[0] ? "has-photo" : ""}`}>
                    {images[0] && (
                      <div className="book-cover-photo" aria-hidden="true">
                        <AssetImage project={project} file={images[0]} />
                        <div className="book-cover-scrim" />
                      </div>
                    )}
                    {renderLockup(false)}
                    <h1>
                      Brand
                      <br />
                      <span>Guidelines</span>
                    </h1>
                    <p>{studio.tagline || project.direction?.promise || name}</p>
                    <div className="book-edition">
                      01 &nbsp; / &nbsp; {name.toUpperCase()} &nbsp; · &nbsp; WORKING KIT
                    </div>
                  </div>
                  <div className="book-pad">
                    <div className="book-row">
                      {editing ? brandField : renderLockup(false)}
                      <button type="button" className="studio-link" onClick={() => goToChapter(1)}>
                        Read from start <ArrowRight size={15} />
                      </button>
                    </div>
                    {editing && promiseField}
                    <p className="mt-3">{project.profile.description?.value || copy.social}</p>
                    <div className="book-palette-bar" aria-label="Brand palette">
                      {displayColors.map(([label, hex]) => (
                        <i key={label + hex} title={`${label} ${hex}`} style={{ background: hex }} />
                      ))}
                    </div>
                    <div className="book-row flex-wrap gap-3">
                      {editing && (
                        <button
                          type="button"
                          className="studio-link"
                          disabled={saving}
                          onClick={() => setTrying(true)}
                        >
                          <Pencil size={14} /> Try colors &amp; fonts
                        </button>
                      )}
                      <button type="button" className="studio-link" onClick={() => goToChapter(2)}>
                        <ScanEye size={14} /> Logo rules
                      </button>
                      <button type="button" className="studio-link" onClick={() => goToChapter(9)}>
                        <FileText size={14} /> Sample posts
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="book-pad">
                  <div className="book-row">
                    {renderLockup(false)}
                    <small className="book-kicker">
                      BRAND GUIDELINES &nbsp; / &nbsp; {String(chapter).padStart(2, "0")}
                    </small>
                  </div>
                  <hr className="book-hr" />
                  <small className="book-origin">{chapterOrigin(chapter)}</small>
                  <h1 className="book-chapter-title">{CHAPTERS[chapter]}</h1>

                  {chapter === 1 && (
                    <div className="guide-foundation">
                      {brandField}
                      {promiseField}
                      {line(
                        "What you offer",
                        project.profile.description?.value ?? "",
                        (v) => editProfile("description", v),
                        400,
                        "What do you do for your customers?",
                        badgeFor("description"),
                      )}
                      {line(
                        "Primary audiences",
                        project.profile.audience?.value ?? "",
                        (v) => {
                          editProfile("audience", v)
                          onUpdateStudio({ audienceGroups: [], audienceCustom: v })
                        },
                        250,
                        "Who do you want to reach?",
                        badgeFor("audience"),
                      )}
                      {line(
                        "Next step / Call to action",
                        studio.goal || project.direction?.action || "",
                        (v) => {
                          onUpdateStudio({ goal: v })
                          onUpdateProject({ direction: { ...project.direction, action: v } })
                        },
                        200,
                        "What should someone do next?",
                      )}
                    </div>
                  )}

                  {chapter === 2 && (
                    <div className="space-y-5">
                      {uploadedLogo ? (
                        <div className="book-logo-hero">
                          <div className="h-28 w-44">
                            <AssetImage project={project} file={uploadedLogo} contain />
                          </div>
                          <small>Original logo preserved</small>
                        </div>
                      ) : showConcept ? (
                        <div className="book-logo-hero">
                          <div className="flex items-center gap-4">
                            <BrandEmblem
                              symbol={emblemSymbol}
                              treatment={emblemTreatment}
                              color={primary}
                              name={name}
                              frame={emblemFrame}
                              className="w-20 h-20"
                            />
                            <div>
                              <strong
                                className="block text-xl"
                                style={{ fontFamily: fontStack, color: primary }}
                              >
                                {name}
                              </strong>
                              <small>Local vector concept · ready to download or replace anytime</small>
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-3 mt-3">
                            <button type="button" className="studio-link" onClick={downloadConceptSvg}>
                              <Download size={14} /> Download SVG
                            </button>
                            {editing && (
                              <button type="button" className="studio-link" onClick={onOpenLogoWorkshop}>
                                <Pencil size={14} /> Adjust concept
                              </button>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="book-logo-hero">
                          <p className="text-sm">
                            No official logo yet. Your brand uses an initial badge temporarily until you
                            upload a logo or create a concept.
                          </p>
                          {editing && (
                            <button type="button" className="studio-link mt-2" onClick={onOpenLogoWorkshop}>
                              <Pencil size={14} /> Open logo workshop
                            </button>
                          )}
                        </div>
                      )}

                      <div className="border-t pt-4">
                        <h3 className="book-h3 !mt-0 mb-3">Brand files</h3>
                        <Assets
                          libraryUser={editing ? libraryUser : undefined}
                          onBusy={setImageBusy}
                          readOnly={!editing || saving}
                          company
                          p={project}
                          update={(patch) => {
                            if (patch.gallery) {
                              const uploaded = patch.gallery.logos.filter(
                                (img) => !isConceptLogo(img, studio),
                              )
                              if (uploaded.length > 0) {
                                onUpdateProject({ ...patch, gallery: { ...patch.gallery, logos: uploaded } })
                                onUpdateStudio({
                                  logoMode: "uploaded",
                                  conceptAssetId: undefined,
                                  conceptSignature: undefined,
                                })
                                return
                              }
                              onUpdateProject(patch)
                              if (patch.gallery.logos.length === 0) {
                                onUpdateStudio({
                                  logoMode: studio.logoSymbol ? "concept" : "deferred",
                                  conceptAssetId: undefined,
                                  conceptSignature: undefined,
                                })
                              }
                              return
                            }
                            onUpdateProject(patch)
                          }}
                        />
                      </div>

                      <div>
                        <h3 className="book-h3">Clear space</h3>
                        <p className="text-sm mb-3">
                          Leave at least {gapEm === 1 ? "one full letter height" : "half a letter height"}{" "}
                          around your logo so it stays clean and legible.
                        </p>
                        <div className="book-duo">
                          {(
                            [
                              ["half", "x = ½ letter height"],
                              ["W", "x = full W height"],
                            ] as const
                          ).map(([rule, title], idx) =>
                            editing || rule === (studio.clearSpace || "half") ? (
                              <button
                                key={rule}
                                disabled={!editing || saving}
                                type="button"
                                className={`book-zone ${studio.clearSpace === rule ? "is-selected" : ""}`}
                                aria-pressed={studio.clearSpace === rule}
                                onClick={() => onUpdateStudio({ clearSpace: rule })}
                              >
                                <div className="book-gridbox">
                                  <div className={`book-safe ${idx === 1 ? "is-wide" : ""}`}>
                                    <span>x</span>
                                    {renderLockup(false)}
                                  </div>
                                </div>
                                <strong>
                                  {title} {studio.clearSpace === rule ? "✓" : ""}
                                </strong>
                              </button>
                            ) : null,
                          )}
                        </div>
                        <div className="book-row mt-2">
                          <small>
                            {studio.clearSpace
                              ? "Selected clear-space rule · you can change this anytime"
                              : "Suggested default · dashed box shows minimum breathing room"}
                          </small>
                          {editing && studio.clearSpace && (
                            <button
                              type="button"
                              className="studio-link"
                              onClick={() => onUpdateStudio({ clearSpace: "" })}
                            >
                              Reset
                            </button>
                          )}
                        </div>
                      </div>

                      <div>
                        <h3 className="book-h3">Minimum sizes</h3>
                        <div className="book-duo">
                          <div className="book-stat">
                            <small>DIGITAL / SCREEN</small>
                            {line(
                              "Minimum size (px)",
                              studio.minPx ?? "",
                              (v) => onUpdateStudio({ minPx: v }),
                              12,
                              "120 · suggested",
                            )}
                          </div>
                          <div className="book-stat">
                            <small>PRINT</small>
                            {line(
                              "Minimum size (mm)",
                              studio.minMm ?? "",
                              (v) => onUpdateStudio({ minMm: v }),
                              12,
                              "30 · suggested",
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {chapter === 3 && (
                    <div className="space-y-6">
                      <div className="book-colors">
                        {displayColors.map(([label, hex]) => (
                          <div key={label + hex}>
                            {editing && (label === "Primary" || label === "Ink") ? (
                              <input
                                className="book-swatch"
                                type="color"
                                aria-label={label + " color"}
                                value={hex}
                                disabled={saving}
                                onChange={(e) =>
                                  label === "Primary"
                                    ? setColor(e.target.value)
                                    : onUpdateStudio({ inkColor: e.target.value })
                                }
                              />
                            ) : (
                              <div className="book-swatch" style={{ background: hex }} />
                            )}
                            <b>{label}</b>
                            <small>{hex.toUpperCase()}</small>
                          </div>
                        ))}
                      </div>
                      {editing && (
                        <div className="border-t pt-4">
                          <Palette p={project} update={onUpdateProject} />
                        </div>
                      )}
                      <div>
                        <h3 className="book-h3">Usage balance · suggested</h3>
                        <div className="book-palette-bar is-tall">
                          <i style={{ background: "#ffffff", flex: 60 }} title="60% Light surface" />
                          <i style={{ background: ink, flex: 22 }} title="22% Text / Ink" />
                          <i style={{ background: accent, flex: 10 }} title="10% Accent" />
                          <i style={{ background: primary, flex: 8 }} title="8% Primary brand" />
                        </div>
                        <small>60% light surfaces · 22% text · 10% accent · 8% primary brand color</small>
                      </div>
                    </div>
                  )}

                  {chapter === 4 && (
                    <div className="space-y-5">
                      {line(
                        "Background rule",
                        studio.bgRule ?? DEFAULT_BG_RULE,
                        (v) => onUpdateStudio({ bgRule: v }),
                        400,
                        DEFAULT_BG_RULE,
                      )}
                      <div className="book-duo">
                        <div className="book-logo-bg" style={{ background: "#f4f5f7", color: ink }}>
                          {renderLockup(false)}
                          <small>Light surface</small>
                        </div>
                        <div className="book-logo-bg" style={{ background: "#1b1f25", color: "#ffffff" }}>
                          {renderLockup(true)}
                          <small style={{ color: "#d5dae2" }}>Dark surface</small>
                        </div>
                        <div className="book-logo-bg" style={{ background: primary, color: "#ffffff" }}>
                          {renderLockup(true)}
                          <small style={{ color: "rgba(255,255,255,0.86)" }}>Primary color</small>
                        </div>
                        <div className="book-logo-bg" style={{ background: theme.paper, color: ink }}>
                          {renderLockup(false)}
                          <small>Tinted surface</small>
                        </div>
                      </div>
                      {images[0] && (
                        <div className="book-photo-bg">
                          <AssetImage project={project} file={images[0]} />
                          <div className="book-photo-overlay">{renderLockup(false)}</div>
                        </div>
                      )}
                    </div>
                  )}

                  {chapter === 5 && (
                    <div className="type-layout">
                      <div className="type-preview" style={{ fontFamily: fontStack }}>
                        <div className="book-type-specimen" style={{ color: primary }}>
                          Aa 01
                        </div>
                        <h2 className="book-h2" style={{ fontFamily: fontStack }}>
                          {fontName}
                        </h2>
                        {fontFailed && (
                          <p role="alert">
                            Font unavailable. Showing a fallback. Check your connection or choose another
                            font.
                          </p>
                        )}
                        <hr className="book-hr" />
                        <strong className="block text-xl">{studio.tagline || name}</strong>
                        <p className="my-2">
                          {project.profile.description?.value || copy.social.split("\n")[0]}
                        </p>
                        <small>Aa Bb Cc Dd Ee Ff Gg · 0123456789</small>
                      </div>
                      <div className="grid min-w-0 gap-4 content-start" hidden={!editing}>
                        {editing && (
                          <div className="flex flex-wrap gap-2">
                            {(IS_MOCK ? WORKOPTIONAL_THEMES : BRAND_THEMES).map((t) => (
                              <button
                                key={t.font}
                                disabled={!editing || fontBusy || saving}
                                type="button"
                                className={`studio-chip ${!studio.typeface && fontName === t.font ? "is-selected" : ""}`}
                                aria-pressed={!studio.typeface && fontName === t.font}
                                onClick={() => {
                                  onUpdateProject({ font: t.font })
                                  onUpdateStudio({ typeface: undefined })
                                }}
                              >
                                {t.font}
                              </button>
                            ))}
                          </div>
                        )}
                        {editing && (
                          <TypefacePicker
                            user={libraryUser}
                            company={project.organizationId}
                            busy={fontBusy || saving}
                            onBusy={setFontBusy}
                            select={(font, typeface) => {
                              onUpdateProject({ font })
                              onUpdateStudio({ typeface })
                            }}
                          />
                        )}
                      </div>
                    </div>
                  )}

                  {chapter === 6 &&
                    (!editing ? (
                      <div className="guide-foundation">
                        {readValue(
                          "How we sound",
                          project.profile.voice?.value ?? VOICE_OPTIONS[theme.voiceIndex],
                        )}
                        {readValue("What to avoid", project.profile.avoid?.value ?? DEFAULT_AVOID)}
                        {studio.voiceExample && readValue("Writing sample", studio.voiceExample)}
                      </div>
                    ) : (
                      <fieldset className="voice-fields grid min-w-0 gap-4" disabled={!editing || saving}>
                        <p className="text-sm text-neutral-600">
                          Show your team how to write for {name}. Existing posts stay unchanged.
                        </p>

                        <label className="grid gap-1.5 text-sm font-medium">
                          How we sound
                          <Textarea
                            rows={3}
                            placeholder="Write like a trusted teammate. Address the reader directly and explain technical terms."
                            maxLength={1000}
                            value={project.profile.voice?.value ?? VOICE_OPTIONS[theme.voiceIndex]}
                            onChange={(e) => editProfile("voice", e.target.value)}
                          />
                        </label>
                        <label className="grid gap-1.5 text-sm font-medium">
                          What to avoid
                          <Textarea
                            rows={2}
                            maxLength={600}
                            placeholder="Avoid jargon, guarantees and pressure to buy."
                            value={project.profile.avoid?.value ?? DEFAULT_AVOID}
                            onChange={(e) => editProfile("avoid", e.target.value)}
                          />
                        </label>
                        <label className="grid gap-1.5 text-sm font-medium">
                          Writing sample (optional)
                          <Textarea
                            rows={3}
                            maxLength={600}
                            value={studio.voiceExample ?? ""}
                            placeholder="Paste a sentence or short post that captures your voice."
                            onChange={(e) => onUpdateStudio({ voiceExample: e.target.value })}
                          />
                        </label>
                      </fieldset>
                    ))}

                  {chapter === 7 && (
                    <div className="space-y-5">
                      {line(
                        "Icon style rule",
                        studio.iconRule ?? DEFAULT_ICON_RULE,
                        (v) => onUpdateStudio({ iconRule: v }),
                        240,
                        DEFAULT_ICON_RULE,
                      )}
                      <div className="book-icons">
                        {[Globe, BookOpen, Pencil, Users, Images, Layers, MessageSquare, Activity].map(
                          (Icon, idx) => (
                            <div key={idx}>
                              <Icon
                                size={28}
                                strokeWidth={studio.iconRule?.includes("2 px stroke") ? 2 : 1.5}
                                style={{ color: primary }}
                              />
                            </div>
                          ),
                        )}
                      </div>
                      <p className="text-sm">
                        Use consistent stroke weights and balanced padding next to labels. Lucide icon set
                        shown as working reference.
                      </p>
                      {editing && (
                        <div className="flex flex-wrap gap-2">
                          {[
                            "24 px frame · 1.5 px stroke · rounded caps",
                            "24 px frame · 2 px stroke · crisp geometry",
                          ].map((preset) => (
                            <button
                              key={preset}
                              disabled={!editing || saving}
                              type="button"
                              className={`studio-chip ${(studio.iconRule || DEFAULT_ICON_RULE) === preset ? "is-selected" : ""}`}
                              aria-pressed={(studio.iconRule || DEFAULT_ICON_RULE) === preset}
                              onClick={() => onUpdateStudio({ iconRule: preset })}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {chapter === 8 && (
                    <div className="space-y-5">
                      {line(
                        "Layout & grid rule",
                        studio.gridRule ?? DEFAULT_GRID_RULE,
                        (v) => onUpdateStudio({ gridRule: v }),
                        240,
                        DEFAULT_GRID_RULE,
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          className={`studio-chip ${gridPreset === "web" ? "is-selected" : ""}`}
                          aria-pressed={gridPreset === "web"}
                          onClick={() => setGridPreset("web")}
                        >
                          Web 1440 px · 12 columns
                        </button>
                        <button
                          type="button"
                          className={`studio-chip ${gridPreset === "social" ? "is-selected" : ""}`}
                          aria-pressed={gridPreset === "social"}
                          onClick={() => setGridPreset("social")}
                        >
                          Square post 1080 px · 6 columns
                        </button>
                        <button
                          type="button"
                          className="studio-chip"
                          aria-pressed={showGrid}
                          onClick={() => setShowGrid((g) => !g)}
                        >
                          <Grid size={14} /> {showGrid ? "Hide grid overlay" : "Show grid overlay"}
                        </button>
                      </div>
                      <div className={`book-gridpic ${gridPreset === "social" ? "is-square" : ""}`}>
                        {showGrid &&
                          Array.from({ length: gridPreset === "social" ? 6 : 12 }, (_, idx) => (
                            <i key={idx} />
                          ))}
                      </div>
                      <p className="text-sm">
                        Web layouts align to 12 columns with generous outer margins. Square social posts use 6
                        columns with safe breathing room on all sides.
                      </p>
                    </div>
                  )}

                  {chapter === 9 && (
                    <div className="space-y-4">
                      <div className="book-sample-box">
                        <div className="book-app-tabs" role="tablist" aria-label="Application channels">
                          {APP_TABS.map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              role="tab"
                              aria-selected={appTab === t.id}
                              className={appTab === t.id ? "is-on" : ""}
                              onClick={() => setAppTab(t.id)}
                            >
                              {t.label}
                            </button>
                          ))}
                        </div>
                        {line(
                          "Copy for " + APP_TABS.find((t) => t.id === appTab)?.label,
                          appTab === "email"
                            ? (studio.emailDraft ?? currentTabText)
                            : appTab === "hero"
                              ? (studio.heroDraft ?? currentTabText)
                              : (studio.socialDrafts?.[appTab] ?? currentTabText),
                          (v) => {
                            if (appTab === "email") onUpdateStudio({ emailDraft: v })
                            else if (appTab === "hero") onUpdateStudio({ heroDraft: v })
                            else onUpdateStudio({ socialDrafts: { ...studio.socialDrafts, [appTab]: v } })
                          },
                          appTab === "hero" ? 1200 : 2000,
                        )}
                      </div>
                      <div className="book-row flex-wrap gap-3">
                        <small>
                          {currentTabIsEdited ? "Edited by you" : "Suggested draft"} · Preview only, nothing
                          is sent or published
                        </small>
                        <div className="flex items-center gap-3">
                          {editing && currentTabIsEdited && (
                            <button
                              type="button"
                              className="studio-link"
                              onClick={() => {
                                if (appTab === "email") onUpdateStudio({ emailDraft: undefined })
                                else if (appTab === "hero") onUpdateStudio({ heroDraft: undefined })
                                else {
                                  const next = { ...(studio.socialDrafts ?? {}) }
                                  delete next[appTab]
                                  onUpdateStudio({ socialDrafts: next })
                                }
                              }}
                            >
                              <RotateCcw size={13} /> Reset to suggestion
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          ))}
        </div>

        <div className="book-foot">
          {chapter > 0 && (
            <button
              type="button"
              className="studio-link"
              disabled={imageBusy || trying || fontBusy}
              onClick={() => goToChapter(chapter - 1)}
            >
              <ArrowLeft size={14} /> {CHAPTERS[chapter - 1]}
            </button>
          )}
          <button
            type="button"
            className="studio-link"
            disabled={imageBusy || trying || fontBusy}
            onClick={() =>
              chapter < CHAPTERS.length - 1
                ? goToChapter(chapter + 1)
                : reopened
                  ? goToChapter(0)
                  : void onEnterCompany()
            }
          >
            {chapter < CHAPTERS.length - 1 ? CHAPTERS[chapter + 1] : reopened ? "Cover" : "Go to company"}{" "}
            <ArrowRight size={14} />
          </button>
        </div>
      </article>
    </div>
  )
}
