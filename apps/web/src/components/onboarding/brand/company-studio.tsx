"use client"

import { runDemo } from "@/lib/mock/demo-runner"
import { demoBrandDrafts, demoProject } from "@/lib/mock/demo-onboarding"

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { LoadingState } from "../../ui/loading-state"
import { OnboardingHeader } from "../onboarding-header"
import {
  ArrowRight,
  BookOpen,
  LoaderCircle,
  Check,
  ChevronRight,
  CircleCheck,
  Download,
  Pencil,
  Users,
  MessageCircle,
  Package,
  Languages,
  Ban,
  Eye,
  Plus,
  X,
} from "lucide-react"
import { Input } from "@/components/ui/input"
import { markDemoOnboarded } from "@/lib/auth"
import { getClient, IS_MOCK } from "@/lib/data/client"
import type { Company } from "@/lib/entry-path"
import { analysisErrorMessage, isRecord, readAnalysisResult } from "@/lib/entry-intake"
import {
  ensureCompanyAssistant,
  demoBrand,
  saveCompanyBrand,
  type CompanyBrand,
} from "../company-brand"
import { readSetup, writeSetup } from "../resume-entry"
import { Showcase } from "./artwork"
import { CancelAnalysis } from "../cancel-analysis"
import { PdfSources, PendingAnalysis } from "../source-controls"
import { createProject, normalize, type Profile, type Project } from "./adapter"
import { samplePalette } from "./image-palette"
import { AssetImage } from "./visual"
import { Assets } from "./assets"
import { AgentArt } from "../../agent-art"
import { ReadyTeam } from "../ready-team"
import { TREND_THREAD } from "@/lib/content-os/editorial"
import { BrandBook } from "./brand-book"
import { CustomerPreview } from "./customer-preview"
import {
  BrandEmblem,
  LOGO_SYMBOLS,
  LOGO_TREATMENTS,
  brandInitial,
  contextualSymbols,
  generateLogoTrial,
  logoConceptSignature,
  renderEmblemToPngFile,
  safeHex,
  serializeSafeEmblemSvg,
} from "./logo-engine"
import { deleteImage, gallery, writeImage } from "./media"
import { sourceGallery } from "./source-gallery"
import {
  BRAND_THEMES,
  MAX_LOGO_TRIALS,
  createInitialStudio,
  findUploadedLogo,
  formatAudienceList,
  generateBrandCopy,
  inferFromBrief,
  isConceptLogo,
  planInterview,
  questionOptions,
  restoreAudienceSelection,
  directionTheme,
  WORKOPTIONAL_THEMES,
  type BrandStudioState,
  type InterviewKey,
  type LogoSymbol,
  type LogoTreatment,
  type SourceSummary,
} from "./studio-engine"
import "./brand.css"

const designer = IS_MOCK ? "Ollie · Brand designer" : "Brand assistant"

type StudioStage = "source" | "review" | "ask" | "style" | "motif" | "show" | "book"
type StepId = "source" | "review" | InterviewKey | "style" | "motif" | "show"

type SavedStudioDraft = {
  p: Project
  studio: BrandStudioState
  stage: StudioStage
  failedSources: string[]
  sourceNotice: string
  question?: InterviewKey
  choice?: string
  selectedGroups?: string[]
  customAudience?: string
  reviewed?: boolean
  pdfs?: File[]
  dirty?: boolean
}

function mergeEditedProfile(next: Profile, current: Profile): Profile {
  const merged: Profile = { ...next }
  for (const field of Object.keys(current) as (keyof Profile)[]) {
    const entry = current[field]
    if (entry?.edited) merged[field] = entry
  }
  return merged
}

function buildInitialProject(org: Company, company: CompanyBrand): Project {
  const base = createProject(crypto.randomUUID(), org.id)
  if (!company.saved) {
    return {
      ...base,
      urls: IS_MOCK ? [demoProject.website] : base.urls,
      name: org.name,
      profile: {
        name: { value: org.name, source: "Company name", version: 1 },
        color: { value: BRAND_THEMES[0].primary, accents: [BRAND_THEMES[0].accent], source: "Suggested", version: 1 },
      },
      font: BRAND_THEMES[0].font,
    }
  }
  const saved = company.saved
  return {
    ...saved,
    name: org.name,
    profile: {
      ...saved.profile,
      name: saved.profile.name?.value?.trim()
        ? saved.profile.name
        : { value: org.name, source: "Company name", version: 1 },
    },
  }
}

function buildInitialStudio(company: CompanyBrand): BrandStudioState {
  if (company.saved?.studio) {
    return createInitialStudio(company.saved.studio)
  }
  const savedLogos = company.saved?.gallery?.logos ?? []
  return createInitialStudio({
    logoMode: savedLogos.length > 0 ? "uploaded" : "unset",
  })
}

function releaseDetachedImages(previous: Project, current: Project) {
  const before = gallery(previous)
  const after = gallery(current)
  const retained = new Set([...after.logos, ...after.images].map(file => file.id))
  for (const file of [...before.logos, ...before.images]) {
    if (!retained.has(file.id)) void deleteImage(previous, file).catch(() => {})
  }
}

export function CompanyStudio({
  org,
  uid,
  company,
  onBack,
  reopened = false,
}: {
  org: Company
  uid: string
  company: CompanyBrand
  onBack?:()=>void
  reopened?: boolean
}) {
  const [revision, setRevision] = useState(company.revision)
  // A skipped interview and an unsaved guideline can both exist at revision zero.
  const draftScope = reopened && !company.saved ? "brand-guidelines" : "brand-studio"
  const progressKey = `${revision === company.revision ? draftScope : "brand-studio"}:${org.id}:${revision}`
  const [p, setP] = useState<Project>(() => buildInitialProject(org, company))
  const [studio, setStudio] = useState<BrandStudioState>(() => buildInitialStudio(company))
  const [published, setPublished] = useState({project:p, studio})
  const [editing, setEditing] = useState(() => reopened && new URLSearchParams(location.search).get("edit") === "1")
  const [stage, setStage] = useState<StudioStage>(() => (reopened || company.saved ? "book" : "source"))
  const [revisiting, setRevisiting] = useState<InterviewKey | "">("")
  const [loaded, setLoaded] = useState(false)
  const [dirty, setDirty] = useState(!reopened && !company.saved)

  // Sources panel state
  const [reviewed, setReviewed] = useState(false)
  const [editingFindings, setEditingFindings] = useState(false)
  const firstField = useRef("")
  const [addingImages, setAddingImages] = useState(false)
  const [pdfs, setPdfs] = useState<File[]>([])
  const [analysis, setAnalysis] = useState<{ urls: string[]; files: File[] } | null>(null)
  const readingSources = analysis !== null
  const [failedSources, setFailedSources] = useState<string[]>([])
  const [sourceNotice, setSourceNotice] = useState("")
  const [sourceError, setSourceError] = useState("")

  // Interview question local state
  const [choice, setChoice] = useState("")
  const [selectedGroups, setSelectedGroups] = useState<string[]>([])
  const [customAudience, setCustomAudience] = useState("")

  // Save / transition state
  const [progress, report] = useState("")
  const [savingAction, setSavingAction] = useState<"view" | "enter" | "save" | null>(null)
  const saving = savingAction !== null
  const [saveError, setSaveError] = useState("")
  const [logoNotice, setLogoNotice] = useState("")

  const mainRef = useRef<HTMLElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const runSeqRef = useRef(0)
  const savingLockRef = useRef(false)
  const trialLockRef = useRef(false)
  const finishedRef = useRef(false)
  const focusStepRef = useRef(false)

  const hasSavedKit = !!company.saved || revision !== company.revision
  const [tryConcept, setTryConcept] = useState(false)
  const [meetTeam, setMeetTeam] = useState(false)
  const homeHref = "/" + org.slug
  const [brief,setBrief] = useState<string>()
  const direction = brief ?? studio.customDirection ?? ""
  const themes=IS_MOCK ? WORKOPTIONAL_THEMES : BRAND_THEMES
  const theme = themes[studio.themeIndex]
  const brandName = p.profile.name?.value?.trim() || p.name || org.name
  const primaryColor = safeHex(p.profile.color?.value, theme.primary)
  const { logos, images } = gallery(p)
  const uploadedLogo = findUploadedLogo(logos, studio)
  const hasUploadedLogo = Boolean(uploadedLogo)
  const sampleLogo = IS_MOCK && uploadedLogo?.id === "/demo/workoptional/logo-wave.png"
  const hasSourceData =
    hasUploadedLogo ||
    images.length > 0 ||
    (studio.sourceSummaries?.length ?? 0) > 0 ||
    Boolean(p.analyzedUrls?.length)

  const interviewValues = {
    offer: p.profile.description?.value || "",
    audience: p.profile.audience?.value || "",
    voice: p.profile.voice?.value || "",
    goal: studio.goal || p.direction?.action || "",
  }

  const remainingQuestions = planInterview({
    values: interviewValues,
    asked: studio.asked,
    skipped: studio.skipped,
    limit: 3,
    includeGoal: hasSourceData,
  })
  const currentQuestion: InterviewKey | undefined = revisiting || remainingQuestions[0]

  const patchProject = useCallback((patch: Partial<Project>) => {
    setP((prior) => ({ ...prior, ...patch }))
    setDirty(true)
    setSaveError("")
  }, [])

  const patchStudio = useCallback((patch: Partial<BrandStudioState>) => {
    setStudio((prior) => ({ ...prior, ...patch }))
    setDirty(true)
    setSaveError("")
  }, [])

  function applyDirection(item: typeof theme, note?:string) {
    setBrief(undefined)
    patchStudio({themeIndex:item.index, typeface:undefined, inkColor:item.ink, customDirection:note})
    patchProject({
      font:item.font,
      profile:{...p.profile, color:{value:item.primary, accents:[item.accent], source:"Suggested", version:p.version+1}},
    })
  }

  const syncQuestionState = useCallback((key: InterviewKey, nextProject: Project, nextStudio: BrandStudioState) => {
    if (key === "audience") {
      const restored = restoreAudienceSelection(
        nextProject.profile.audience?.value || "",
        nextStudio.audienceGroups,
        nextStudio.audienceCustom,
        nextProject.profile.description?.value || "",
      )
      setSelectedGroups(restored.selectedPresets)
      setCustomAudience(restored.custom)
      setChoice(
        formatAudienceList(restored.selectedPresets, restored.custom, nextProject.profile.description?.value || "")
          .label,
      )
    } else if (key === "offer") {
      setChoice(nextProject.profile.description?.value || "")
    } else if (key === "voice") {
      setChoice(nextProject.profile.voice?.value || "")
    } else {
      setChoice(nextStudio.goal || nextProject.direction?.action || (IS_MOCK ? "Join the Book 2 launch list at workoptional.ai/book" : ""))
    }
  }, [])

  // Restore any local in-progress draft for the initial opened revision
  useEffect(() => {
    let cancelled = false
    const initialKey = `${draftScope}:${org.id}:${company.revision}`
    void (async () => {
      try {
        // A saved preview must never read or clear a separate company editing draft.
        if (company.saved && !reopened) return
        if (IS_MOCK && !reopened) {
          await writeSetup(uid, initialKey, null)
          return
        }
        const cached = await readSetup<SavedStudioDraft>(uid, initialKey)
        if (cancelled || !isRecord(cached)) return
        const restoredDirty = typeof cached.dirty === "boolean" ? cached.dirty : true
        if (reopened && !restoredDirty) return
        if (isRecord(cached.p)) {
          setP(cached.p as Project)
        }
        if (isRecord(cached.studio)) {
          setStudio(createInitialStudio(cached.studio as Partial<BrandStudioState>))
        }
        if (
          !reopened && typeof cached.stage === "string" &&
          ["source", "review", "ask", "style", "motif", "show", "book"].includes(cached.stage)
        ) {
          const requested = new URLSearchParams(location.search).get("step")
          const questions: InterviewKey[] = ["offer", "audience", "voice", "goal"]
          const question = questions.find((key) => key === cached.question)
          // Only revisit a question present in this revision's draft.
          const previous = questions.find((key) => key === requested &&
            (cached.studio?.asked?.includes(key) || cached.studio?.skipped?.includes(key)))
          if (previous && previous !== question) {
            setStage("ask")
            setRevisiting(previous)
            syncQuestionState(previous, cached.p, cached.studio)
          } else {
            setStage(cached.stage === "book" && !company.saved ? "show" : cached.stage as StudioStage)
            if (cached.stage === "ask") {
              setRevisiting(question ?? "")
              setChoice(cached.choice ?? "")
              setSelectedGroups(cached.selectedGroups ?? [])
              setCustomAudience(cached.customAudience ?? "")
            }
            setReviewed(Boolean(cached.reviewed))
          }
          setPdfs(cached.pdfs ?? [])
        }
        if (Array.isArray(cached.failedSources)) {
          setFailedSources(cached.failedSources.filter((x): x is string => typeof x === "string"))
        }
        if (typeof cached.sourceNotice === "string") {
          setSourceNotice(cached.sourceNotice)
        }
        if (restoredDirty) {
          setDirty(true)
        }
      } catch {
        // IndexedDB optional
      } finally {
        if (!cancelled) setLoaded(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [uid, org.id, company.revision, reopened, company.saved, syncQuestionState, draftScope])

  // Persist local draft automatically only when there are unsaved changes (or a brand-new draft)
  useEffect(() => {
    if (!loaded || finishedRef.current || (IS_MOCK && !reopened)) return
    if (!dirty && stage === "book" && (reopened || company.saved || revision !== company.revision)) {
      if (reopened) void writeSetup(uid, progressKey, null).catch(() => {})
      return
    }
    void writeSetup<SavedStudioDraft>(uid, progressKey, {
      p,
      studio,
      stage,
      failedSources,
      sourceNotice,
      dirty,
      question: stage === "ask" ? currentQuestion : undefined,
      choice, selectedGroups, customAudience, reviewed, pdfs,
    }).catch(() => {})
  }, [loaded, uid, progressKey, reopened, p, studio, stage, failedSources, sourceNotice, dirty, company.saved, revision, company.revision, currentQuestion, choice, selectedGroups, customAudience, reviewed, pdfs])

  // Clean up any in-flight source analysis on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  // Move focus cleanly to the stage heading on step transitions
  useLayoutEffect(() => {
    if (!focusStepRef.current) return
    focusStepRef.current = false
    const heading = mainRef.current?.querySelector<HTMLElement>("h1")
    if (heading) {
      heading.tabIndex = -1
      heading.focus({ preventScroll: true })
    }
    window.scrollTo(0, 0)
  }, [stage, currentQuestion, readingSources])

  const transitionTo = (nextStage: StudioStage, nextRevisit: InterviewKey | "" = "") => {
    focusStepRef.current = true
    setRevisiting(nextRevisit)
    setStage(nextStage)
    setSaveError("")
  }

  const activeStepId: StepId =
    stage === "ask"
      ? currentQuestion || "style"
      : stage === "book"
        ? "show"
        : stage

  const step = stage === "book" ? "kit" : activeStepId === "source" ? "start"
    : activeStepId === "motif" ? "logo" : activeStepId === "show" ? "preview" : activeStepId
  useLayoutEffect(() => {
    if (!loaded || finishedRef.current) return
    const url = new URL(location.href)
    if (IS_MOCK && reopened && url.hash === "#brand") return
    if (reopened) {
      url.searchParams.delete("step")
      url.searchParams.set("section", "brand")
    } else url.searchParams.set("step", step)
    if (!reopened && stage !== "book") {
      url.searchParams.delete("chapter")
      url.searchParams.delete("edit")
    }
    url.searchParams.delete("brand")
    if (url.href !== location.href) window.history.replaceState(null, "", url.href)
  }, [loaded, stage, step, reopened])

  // Commit current interview answer into Project + Studio
  const commitAnswer = (key: InterviewKey, rawValue: string): { nextP: Project; nextStudio: BrandStudioState } => {
    let nextP = p
    let nextStudio = studio
    if (key === "audience") {
      const formatted = formatAudienceList(selectedGroups, customAudience, p.profile.description?.value || "")
      const nextAsked: InterviewKey[] = studio.asked.includes("audience")
        ? studio.asked
        : [...studio.asked, "audience"]
      const nextSkipped = studio.skipped.filter((x) => x !== "audience")
      nextStudio = {
        ...studio,
        audienceGroups: selectedGroups,
        audienceCustom: customAudience.trim(),
        asked: formatted.label ? nextAsked : studio.asked,
        skipped: nextSkipped,
      }
      if (formatted.label) {
        nextP = {
          ...p,
          profile: {
            ...p.profile,
            audience: {
              value: formatted.label,
              source: "Edited by you",
              edited: true,
              version: p.version + 1,
            },
          },
        }
      } else {
        const restProfile = { ...p.profile }
        delete restProfile.audience
        nextP = { ...p, profile: restProfile }
      }
      setP(nextP)
      setStudio(nextStudio)
      setDirty(true)
      return { nextP, nextStudio }
    }

    const clean = rawValue.trim()
    if (!clean) return { nextP, nextStudio }

    const nextAsked = studio.asked.includes(key) ? studio.asked : [...studio.asked, key]
    const nextSkipped = studio.skipped.filter((x) => x !== key)
    const nextInferred = [...(studio.inferred ?? [])]
    const nextProfile: Profile = { ...p.profile }
    const nextDirection = { ...(p.direction ?? {}) }
    let nextGoal = studio.goal

    if (key === "offer") {
      nextProfile.description = {
        value: clean,
        source: "Edited by you",
        edited: true,
        version: p.version + 1,
      }
      const hints = inferFromBrief(clean)
      if (hints.audience && !nextProfile.audience?.value && !nextProfile.audience?.edited) {
        nextProfile.audience = { value: hints.audience, source: "Suggested", version: p.version + 1 }
        if (!nextInferred.includes("audience")) nextInferred.push("audience")
      }
      if (hints.voice && !nextProfile.voice?.value && !nextProfile.voice?.edited) {
        nextProfile.voice = { value: hints.voice, source: "Suggested", version: p.version + 1 }
        if (!nextInferred.includes("voice")) nextInferred.push("voice")
      }
    } else if (key === "voice") {
      nextProfile.voice = {
        value: clean,
        source: "Edited by you",
        edited: true,
        version: p.version + 1,
      }
    } else if (key === "goal") {
      nextGoal = clean
      nextDirection.action = clean
    }

    nextP = { ...p, profile: nextProfile, direction: nextDirection }
    nextStudio = {
      ...studio,
      asked: nextAsked,
      skipped: nextSkipped,
      inferred: nextInferred,
      goal: nextGoal,
    }
    setP(nextP)
    setStudio(nextStudio)
    setDirty(true)
    return { nextP, nextStudio }
  }

  const advanceAfterQuestion = (nextP: Project, nextStudio: BrandStudioState) => {
    const nextList = planInterview({
      values: {
        offer: nextP.profile.description?.value || "",
        audience: nextP.profile.audience?.value || "",
        voice: nextP.profile.voice?.value || "",
        goal: nextStudio.goal || nextP.direction?.action || "",
      },
      asked: nextStudio.asked,
      skipped: nextStudio.skipped,
      limit: 3,
      includeGoal: hasSourceData,
    })
    if (nextList.length > 0) {
      syncQuestionState(nextList[0], nextP, nextStudio)
      transitionTo("ask", "")
    } else {
      transitionTo("style", "")
    }
  }

  const handleStartJourney = () => {
    if (remainingQuestions.length > 0) {
      syncQuestionState(remainingQuestions[0], p, studio)
      transitionTo("ask", "")
    } else {
      transitionTo("style", "")
    }
  }

  const handleNextQuestion = () => {
    if (!currentQuestion) {
      transitionTo("style", "")
      return
    }
    const effectiveChoice =
      currentQuestion === "audience"
        ? formatAudienceList(selectedGroups, customAudience, p.profile.description?.value || "").label
        : choice.trim()

    if (!effectiveChoice) {
      const nextSkipped = studio.skipped.includes(currentQuestion)
        ? studio.skipped
        : [...studio.skipped, currentQuestion]
      const nextStudio = {
        ...studio,
        skipped: nextSkipped,
        ...(currentQuestion === "audience" ? { audienceGroups: [], audienceCustom: "" } : {}),
      }
      setStudio(nextStudio)
      setDirty(true)
      if (revisiting) {
        transitionTo("style", "")
      } else {
        advanceAfterQuestion(p, nextStudio)
      }
      return
    }

    const { nextP, nextStudio } = commitAnswer(currentQuestion, effectiveChoice)
    if (revisiting) {
      advanceAfterQuestion(nextP, nextStudio)
    } else {
      advanceAfterQuestion(nextP, nextStudio)
    }
  }

  const handleSkipOneQuestion = () => {
    if (!currentQuestion) {
      transitionTo("style", "")
      return
    }
    const nextSkipped = studio.skipped.includes(currentQuestion)
      ? studio.skipped
      : [...studio.skipped, currentQuestion]
    const nextStudio = { ...studio, skipped: nextSkipped }
    setStudio(nextStudio)
    setDirty(true)
    advanceAfterQuestion(p, nextStudio)
  }

  const handleJumpStep = (target: StepId) => {
    if (stage === "ask" && currentQuestion === "audience") {
      commitAnswer("audience", choice)
    }
    if (target === "offer" || target === "audience" || target === "voice" || target === "goal") {
      syncQuestionState(target, p, studio)
      transitionTo("ask", target)
      return
    }
    if (target === "motif") {
      const sym = studio.logoSymbol ?? contextualSymbols(p.profile.description?.value)[0]
      const tr = studio.logoTreatment ?? theme.defaultTreatment
      patchStudio({ logoSymbol: sym, logoTreatment: tr })
      transitionTo("motif", "")
      return
    }
    transitionTo(target, "")
  }

  const back = !reopened && (stage !== "source" || onBack) && (
    <button
      type="button"
      className="inline-flex h-6 cursor-pointer items-center text-[13px] leading-none font-medium text-zinc-500 transition-colors hover:text-zinc-950 disabled:opacity-45"
      disabled={saving || readingSources}
      onClick={() => {
        setEditingFindings(false)
        if (stage === "source") return onBack?.()
        if (stage === "review") return transitionTo("source")
        if (stage === "ask") return transitionTo(hasSourceData ? "review" : "source")
        if (stage === "style") return handleJumpStep(studio.asked.at(-1) ?? (hasSourceData ? "goal" : "voice"))
        handleJumpStep(stage === "motif" ? "style" : "motif")
      }}
    >
      ← Back
    </button>
  )

  const studioTopBar = (
    <div className="mb-2 flex min-h-6 flex-wrap items-center gap-3 text-[13px]">
      {back}
      {back && <span className="h-3.5 w-px shrink-0 bg-zinc-200" aria-hidden="true" />}
      <span className="inline-flex h-6 items-center gap-2 font-semibold text-zinc-700">
        <AgentArt id="ollie" size={22} />
        <span className="leading-none">{designer}</span>
      </span>
    </div>
  )

  // Real source extraction via /api/entry with abort & race protection
  const handleReadSources = async () => {
    if (readingSources) return
    setSourceError("")
    if (reviewed) {
      transitionTo("review")
      return
    }
    const rawLinks = p.urls.filter((url) => url.trim()).map(normalize)
    if (rawLinks.some((url) => !url)) {
      setSourceError("Check the website address or remove it to continue.")
      return
    }
    const uniqueLinks = [...new Set(rawLinks)]
    const targetPdfs = pdfs
    const visual = uploadedLogo ?? images[0]
    const visualOnly = !uniqueLinks.length && !targetPdfs.length
    if (visualOnly && !visual) return handleStartJourney()
    if (uniqueLinks.length > 5) {
      setSourceError("Add up to five website links at a time.")
      return
    }

    setFailedSources([])
    setSourceNotice("")
    focusStepRef.current = true
    setAnalysis({ urls: uniqueLinks, files: targetPdfs })
    const seq = ++runSeqRef.current
    const controller = new AbortController()
    abortRef.current = controller

    try {
      if (IS_MOCK) {
        await runDemo([
          `Reading ${uniqueLinks[0] ? new URL(uniqueLinks[0]).hostname : "your materials"}…`,
          "Extracting brand voice & colors…",
          `Drafting ${brandName} Brand Kit…`,
        ], report, controller.signal)
        if (runSeqRef.current !== seq) return
        const kit = demoBrand(org.id)
        const profile = mergeEditedProfile(kit.profile, p.profile)
        profile.name = { value: brandName, source: "Company name", version: 1 }
        const nextLogos = logos.length ? logos : gallery(kit).logos
        patchProject({
          profile, font: kit.font, analyzedUrls: uniqueLinks, version: 1,
          gallery: { logos: nextLogos, images: images.length ? images : gallery(kit).images },
        })
        patchStudio({
          themeIndex:0, customDirection:undefined,
          logoMode: "uploaded",
          tagline: profile.tagline?.value,
          sourceSummaries: uniqueLinks.map(label => ({ kind: "url", label, detail: "Brand voice, colors and visuals" })),
          ...demoBrandDrafts,
          inkColor: "#0F172A",
        })
        setReviewed(true)
        transitionTo("review")
        return
      }
      if (visualOnly && visual) {
        const [value, ...accents] = await samplePalette(p, visual).catch(() => [])
        if (runSeqRef.current !== seq) return
        if (value && !p.profile.color?.edited) {
          patchProject({ profile: { ...p.profile, color: { value, accents, source: visual.name, version: p.version + 1 } } })
        }
        setReviewed(true)
        transitionTo("review")
        return
      }
      const token = (await getClient()?.auth.getSession())?.data.session?.access_token
      if (!token) throw Error("Sign in again to continue.")
      const form = new FormData()
      uniqueLinks.forEach((u) => form.append("url", u))
      targetPdfs.forEach((f) => form.append("pdf", f))

      const timeout = AbortSignal.timeout(60000)
      const signal = AbortSignal.any([controller.signal, timeout])
      const response = await fetch("/api/entry", {
        method: "POST",
        body: form,
        headers: { Authorization: "Bearer " + token, "X-Company": org.id },
        signal,
      })
      signal.throwIfAborted()
      const result: unknown = await response.json().catch(() => null)
      if (runSeqRef.current !== seq) return
      if (!response.ok) {
        const message = analysisErrorMessage(result)
        throw Error(
          /analysis|server|service|malformed|response|credentials|token|URL/i.test(message)
            ? "We couldn’t read those sources right now. You can still continue with your brand name and any uploaded files."
            : message,
        )
      }
      const parsed = readAnalysisResult(result)
      if (!parsed.ok) throw Error(parsed.error)
      if (runSeqRef.current !== seq) return

      let nextGallery = p.gallery
      let nextFont = p.font
      const summaries: SourceSummary[] = []
      const notices: string[] = []

      if (isRecord(result)) {
        if (Array.isArray(result.assets) && result.assets.length > 0 && !p.galleryEdited) {
          const importedGallery = await sourceGallery(p, result.assets, signal)
          if (runSeqRef.current !== seq) return
          const existingLogos = gallery(p).logos
          const existingImages = gallery(p).images
          nextGallery = {
            logos: existingLogos.length > 0 ? existingLogos : (importedGallery?.logos ?? []),
            images: existingImages.length > 0 ? existingImages : (importedGallery?.images ?? []),
          }
        }
        if (typeof result.font === "string" && result.font.trim()) {
          nextFont = result.font.trim()
        }
        if (typeof result.assetFailures === "number" && result.assetFailures > 0) {
          notices.push("Some website images couldn’t be imported. You can add your own anytime.")
        }
      }

      const mergedProfile = mergeEditedProfile(parsed.profile, p.profile)
      if (!mergedProfile.name?.value?.trim()) {
        mergedProfile.name = { value: brandName, source: "Company name", version: 1 }
      }

      const failedSet = new Set(parsed.failed)
      for (const link of uniqueLinks) {
        if (!failedSet.has(link) && !summaries.some((s) => s.label === link)) {
          summaries.push({ kind: "url", label: link.replace(/^https?:\/\//, ""), detail: "Website details read" })
        }
      }
      for (const file of targetPdfs) {
        if (!failedSet.has(file.name) && !summaries.some((s) => s.label === file.name)) {
          summaries.push({ kind: "pdf", label: file.name, detail: "Brand document read" })
        }
      }

      const hasLogosNow = (nextGallery?.logos.length ?? 0) > 0
      setFailedSources(parsed.failed)

      if (parsed.warning) notices.push(parsed.warning)
      setSourceNotice(notices.join(" "))
      patchProject({
        profile: mergedProfile,
        gallery: nextGallery,
        font: nextFont,
        analyzedUrls: uniqueLinks,
      })
      patchStudio({
        ...(!studio.tagline && mergedProfile.tagline ? { tagline: mergedProfile.tagline.value.slice(0, 200) } : {}),
        sourceSummaries: summaries,
        ...(hasLogosNow ? { logoMode: "uploaded" as const } : {}),
      })
      setReviewed(true)
      transitionTo("review")
    } catch (err) {
      if (controller.signal.aborted || runSeqRef.current !== seq) return
      setSourceError(
        err instanceof Error
          ? err.message
          : "We couldn’t read those sources. You can retry or continue right away.",
      )
    } finally {
      if (runSeqRef.current === seq) {
        abortRef.current = null
        setAnalysis(null)
      }
    }
  }

  const handleCancelSources = () => {
    runSeqRef.current += 1
    abortRef.current?.abort()
    abortRef.current = null
    focusStepRef.current = true
    setAnalysis(null)
  }

  // Logo workshop actions
  const currentSymbol: LogoSymbol =
    studio.activeTrialIndex != null && studio.logoTrials?.[studio.activeTrialIndex]
      ? studio.logoTrials[studio.activeTrialIndex].symbol
      : studio.logoSymbol ?? contextualSymbols(p.profile.description?.value)[0]

  const currentTreatment: LogoTreatment =
    studio.activeTrialIndex != null && studio.logoTrials?.[studio.activeTrialIndex]
      ? studio.logoTrials[studio.activeTrialIndex].treatment
      : studio.logoTreatment ?? theme.defaultTreatment

  const currentFrame: 0 | 1 | 2 =
    studio.activeTrialIndex != null && studio.logoTrials?.[studio.activeTrialIndex]
      ? studio.logoTrials[studio.activeTrialIndex].frame
      : 0

  const handleGenerateLogoTrial = () => {
    if (trialLockRef.current) return
    const existing = studio.logoTrials ?? []
    if (existing.length >= MAX_LOGO_TRIALS) return
    trialLockRef.current = true
    setLogoNotice("")
    try {
      const trial = generateLogoTrial({
        brief: studio.logoBrief || "",
        currentSymbol,
        currentTreatment,
        existingTrials: existing,
      })
      if (!trial) {
        setLogoNotice("You’ve used both concept trials for this company draft.")
        return
      }
      const nextTrials = [...existing, trial]
      patchStudio({
        logoTrials: nextTrials,
        activeTrialIndex: nextTrials.length - 1,
        logoSymbol: trial.symbol,
        logoTreatment: trial.treatment,
        logoMode: "concept",
      })
    } catch {
      setLogoNotice("Couldn’t build that variation. No trial was used — please try again.")
    } finally {
      trialLockRef.current = false
    }
  }

  const handleDownloadSvg = () => {
    const svg = serializeSafeEmblemSvg({
      symbol: currentSymbol,
      treatment: currentTreatment,
      color: primaryColor,
      name: brandName,
      frame: currentFrame,
    })
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `${brandName.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "brand"}-logo.svg`
    link.click()
    URL.revokeObjectURL(url)
  }

  // Persist Brand Kit to Postgres + Company Assets (with PNG export for selected concept logos)
  const persistBrandKit = async (action: "view" | "enter" | "save" = "save"): Promise<boolean> => {
    if (savingLockRef.current) return false
    savingLockRef.current = true
    setSavingAction(action)
    setSaveError("")
    try {
      const effectiveProfile: Profile = {
        ...p.profile,
        name: p.profile.name?.value?.trim()
          ? p.profile.name
          : { value: brandName, source: "Company name", version: p.version + 1 },
        color: p.profile.color?.value
          ? p.profile.color
          : { value: primaryColor, accents: [theme.accent], source: "Suggested", version: p.version + 1 },
      }
      const baseGallery = gallery(p)
      const originalLogos = baseGallery.logos.filter((img) => !isConceptLogo(img, studio))
      const existingConcept = baseGallery.logos.find((img) => isConceptLogo(img, studio))
      let nextGallery = baseGallery
      let nextStudio: BrandStudioState = studio

      if (originalLogos.length > 0) {
        // Keep original uploaded logo assets intact; never overwrite them with a generated concept.
        nextGallery = { ...baseGallery, logos: originalLogos }
        nextStudio = {
          ...studio,
          logoMode: "uploaded",
          conceptAssetId: undefined,
          conceptSignature: undefined,
        }
      } else if (studio.logoMode === "concept" && studio.logoSymbol) {
        const nextSig = logoConceptSignature({
          symbol: currentSymbol,
          treatment: currentTreatment,
          color: primaryColor,
          name: brandName,
          frame: currentFrame,
        })
        if (existingConcept?.assetId && studio.conceptSignature === nextSig) {
          // Unchanged concept: reuse persisted PNG asset without uploading a duplicate.
          nextGallery = {
            ...baseGallery,
            logos: [{ ...existingConcept, source: "Logo concept" }],
          }
          nextStudio = {
            ...studio,
            conceptAssetId: existingConcept.assetId,
            conceptSignature: nextSig,
          }
        } else {
          // New or updated concept: rasterize to validated 512x512 PNG and upload fresh asset.
          const pngFile = await renderEmblemToPngFile({
            symbol: currentSymbol,
            treatment: currentTreatment,
            color: primaryColor,
            name: brandName,
            frame: currentFrame,
          })
          const stored = await writeImage(p, pngFile)
          nextGallery = {
            ...baseGallery,
            logos: [{ ...stored, source: "Logo concept" }],
          }
          nextStudio = {
            ...studio,
            conceptAssetId: undefined,
            conceptSignature: nextSig,
          }
        }
      } else if (studio.logoMode === "deferred") {
        // Deferring logo must NEVER store a trial concept as an official logo.
        nextGallery = { ...baseGallery, logos: [] }
        nextStudio = {
          ...studio,
          conceptAssetId: undefined,
          conceptSignature: undefined,
        }
      }

      const toSave: Project = {
        ...p,
        profile: effectiveProfile,
        font: p.font || theme.font,
        gallery: nextGallery,
        studio: nextStudio,
      }

      const savedResult = await saveCompanyBrand(uid, org.id, revision, toSave, report)
      const nextRevision = savedResult.revision
      const updatedStudio = savedResult.studio ?? nextStudio
      const updatedProject: Project = {
        ...toSave,
        studio: updatedStudio,
        gallery: savedResult.gallery ?? nextGallery,
      }
      await writeSetup(uid, progressKey, null).catch(() => {})
      setRevision(nextRevision)
      setStudio(updatedStudio)
      setP(updatedProject)
      releaseDetachedImages(published.project, updatedProject)
      setPublished({ project: updatedProject, studio: updatedStudio })
      setEditing(false)
      setDirty(false)
      return true
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : "We couldn’t save your Brand Kit right now. Your draft is safe — please try again.",
      )
      return false
    } finally {
      savingLockRef.current = false
      setSavingAction(null)
    }
  }

  const prepareWorkspace = () => IS_MOCK
    ? runDemo(["Preparing Ikigai and your specialist crew…", "Opening WorkOptional.ai…"], report)
    : ensureCompanyAssistant(org.id)

  // Skipping setup leaves the saved kit alone.
  const handleFinishLater = async () => {
    if (savingLockRef.current) return
    savingLockRef.current = true
    setSavingAction("enter")
    setSaveError("")
    try {
      if (!IS_MOCK) await writeSetup<SavedStudioDraft>(uid, progressKey, {
        p,
        studio,
        stage,
        failedSources,
        sourceNotice,
      }).catch(() => {})
      if (!IS_MOCK) await saveCompanyBrand(uid, org.id, revision)
      await prepareWorkspace()
      finishedRef.current = true
      location.replace(homeHref)
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : "We couldn’t open your company right now. Please try again.",
      )
      setSavingAction(null)
      savingLockRef.current = false
    }
  }

  const viewing = savingAction === "view"
  const opening = savingAction === "enter"
  const viewIcon = viewing ? <LoaderCircle size={16} className="motion-safe:animate-spin" aria-hidden="true"/> : <BookOpen size={16} aria-hidden="true"/>
  const viewKit = async () => {
    if ((dirty || !hasSavedKit) && !(await persistBrandKit("view"))) return
    transitionTo("book")
  }

  // Enter Company Chat Home (saves Brand Kit first if dirty or unsaved)
  const handleEnterCompany = async (chapter?: number) => {
    if (dirty || !hasSavedKit) {
      const ok = await persistBrandKit("enter")
      if (!ok) return
    }
    if (IS_MOCK && !reopened && chapter === undefined && !meetTeam) {
      setMeetTeam(true)
      return
    }
    if (savingLockRef.current) return
    savingLockRef.current = true
    setSavingAction("enter")
    try {
      await prepareWorkspace()
      if (meetTeam) {
        markDemoOnboarded()
        sessionStorage.removeItem("rr:demo:trend-played")
        sessionStorage.setItem("rr:demo:proposal","1")
        location.replace(homeHref + "?thread=" + TREND_THREAD)
        return
      }
      if (IS_MOCK) markDemoOnboarded()
      finishedRef.current = true
      location.replace(chapter === undefined ? homeHref : homeHref + "?brand=1&edit=1&chapter=" + chapter)
    } catch {
      setSaveError("We couldn’t open your company. Please try again.")
    } finally {
      savingLockRef.current = false
      setSavingAction(null)
    }
  }

  const draftOverride = (() => {
    if (stage !== "ask" || !currentQuestion) return undefined
    if (currentQuestion === "audience") {
      return { audience: formatAudienceList(selectedGroups, customAudience, p.profile.description?.value || "").label }
    }
    if (!choice.trim()) return undefined
    return { [currentQuestion]: choice.trim() }
  })()

  const nextActionLabel = (() => {
    if (!currentQuestion) return "Explore visual styles"
    if (revisiting) return "Continue"
    const effectiveVal =
      currentQuestion === "audience"
        ? formatAudienceList(selectedGroups, customAudience, p.profile.description?.value || "").label
        : choice.trim()
    if (!effectiveVal) return "Suggest a style for me"
    const simulated = { ...interviewValues, [currentQuestion]: effectiveVal }
    if (currentQuestion === "offer") {
      const hints = inferFromBrief(effectiveVal)
      simulated.audience ||= hints.audience || ""
      simulated.voice ||= hints.voice || ""
    }
    const next = planInterview({
      values: simulated,
      asked: [...studio.asked, currentQuestion],
      skipped: studio.skipped,
      limit: 3,
      includeGoal: hasSourceData,
    })[0]
    if (next === "audience") return "Choose audience"
    if (next === "voice") return "Try brand voice"
    if (next === "goal") return "Choose next step"
    return "Explore visual styles"
  })()

  const nextQuestion = remainingQuestions[0]
  const resetAnalysis = () => {
    if (p.analyzedUrls?.length || studio.sourceSummaries?.length) {
      patchStudio({ sourceSummaries: [] })
      const original = buildInitialProject(org, company)
      patchProject({
        analyzedUrls: [],
        profile: mergeEditedProfile(original.profile, p.profile),
        gallery: {
          logos: logos.filter(item => !item.source || item.assetId),
          images: images.filter(item => !item.source || item.assetId),
        },
      })
    }
    setEditingFindings(false)
    setReviewed(false)
    setFailedSources([])
    setSourceError("")
    setSourceNotice("")
  }


  function inlineFinding(key: "name" | "description" | "audience" | "voice" | "avoid" | "language" | "contact" | "hours", label: string) {
    const entry = p.profile[key]
    const raw = entry?.value ?? (key === "name" ? brandName : "")
    const display = key === "language" && /^[a-z]{2}$/i.test(raw)
      ? new Intl.DisplayNames(["en"], {type:"language"}).of(raw) : raw
    if (!editingFindings) return (
      <button type="button" className="finding-value" aria-label={"Edit " + label} onClick={() => {
        firstField.current = key
        setEditingFindings(true)
      }}>{display || "Add " + label.toLowerCase()}</button>
    )
    return (
      <div className="finding-edit" data-copy={raw}>
        <textarea ref={field => {
          if (field && firstField.current === key) {
            field.focus({preventScroll:true})
            firstField.current = ""
          }
        }} aria-label={label} rows={1} value={raw} maxLength={key === "name" ? 90 : undefined}
          onChange={event => {
            patchProject({ profile: { ...p.profile, [key]: {
              ...entry, value:event.target.value, source:"Edited by you", edited:true, version:p.version+1,
            } } })
            if (key === "audience") patchStudio({ audienceGroups: [], audienceCustom: "" })
          }} />
      </div>
    )
  }

  if (!loaded) return <LoadingState label="Loading Brand Kit" size="page" />

  return (
    <div
      className={reopened ? "rr-studio studio-in-company" : "rr-studio"}
      style={
        {
          "--studio-main": primaryColor,
          "--studio-ink": safeHex(studio.inkColor, theme.ink),
          "--studio-face": theme.fontStack,
          "--studio-paper": theme.paper,
          "--studio-accent": theme.accent,
        } as React.CSSProperties
      }
    >
      {!reopened && <OnboardingHeader step={meetTeam?4:stage==="book" || stage==="show"?3:2} company={org.name} href={homeHref}/>}
      <main ref={mainRef} className="studio-main" inert={saving}>
        {meetTeam ? <ReadyTeam companyName={org.name} onBack={()=>setMeetTeam(false)} progress={saving ? progress : ""} onStart={() => void handleEnterCompany()} /> : analysis ? (
          <div className="rr-intake studio-analysis">
            <div className="mx-auto w-full max-w-[1160px] px-5 md:px-9">
              <PendingAnalysis
                progress={IS_MOCK ? progress : undefined}
                name={org.name}
                urls={analysis.urls}
                files={analysis.files}
                imageNames={[...logos, ...images].map(item => item.name)}
                action={<CancelAnalysis onCancel={handleCancelSources} />}
              />
            </div>
          </div>
        ) : stage === "book" ? (
          <BrandBook
            onBack={!reopened ? ()=>handleJumpStep("motif"):undefined}
            libraryUser={uid}
            project={reopened && !editing ? published.project : p}
            studio={reopened && !editing ? published.studio : studio}
            editing={editing}
            onEdit={() => setEditing(true)}
            onCancel={() => {
              releaseDetachedImages(p, published.project)
              setP(published.project)
              setStudio(published.studio)
              setDirty(false)
              setSaveError("")
              setLogoNotice("")
              setEditing(false)
            }}
            dirty={dirty}
            saving={saving}
            reopened={reopened}
            draft={reopened && !hasSavedKit}
            error={saveError}
            onEditCompany={(chapter) => void handleEnterCompany(chapter)}
            onUpdateProject={patchProject}
            onUpdateStudio={patchStudio}
            onOpenLogoWorkshop={() => {
              const sym = studio.logoSymbol ?? contextualSymbols(p.profile.description?.value)[0]
              const tr = studio.logoTreatment ?? theme.defaultTreatment
              patchStudio({ logoSymbol: sym, logoTreatment: tr })
              transitionTo("motif", "")
            }}
            onSave={async () => {
              await persistBrandKit()
            }}
            onEnterCompany={handleEnterCompany}
          />
        ) : (
          <div className={`studio-split stage-${stage}`}>
            {stage === "source" && (
              <section className="studio-col studio-arrival">
                {studioTopBar}
                <h1 className={org.name.length > 32 ? "studio-long-name" : undefined}>
                  {org.name.length <= 32 && "Let’s build a "}Brand&nbsp;Kit <span className="studio-for">for <bdi className="studio-company-name">{org.name}</bdi></span>
                </h1>
                <p className="studio-lede">
                  Share what you have, or continue with just your company name. I’ll help fill in the gaps.
                </p>

                <div className="studio-sources-panel studio-inline">
                  <div className="flex items-center justify-between">
                    <p className="studio-materials-label">Website or social pages <span>Optional</span></p>
                    {p.urls.length < 5 && (
                      <button type="button" className="studio-link text-xs" onClick={() => patchProject({ urls: [...p.urls, ""] })}>
                        <Plus size={14} /> Add link
                      </button>
                    )}
                  </div>
                  {p.urls.map((url, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <Input aria-label={`Website link ${index + 1}`} placeholder="example.com" value={url}
                        onChange={(e) => {
                          resetAnalysis()
                          patchProject({ urls: p.urls.map((item, i) => i === index ? e.target.value : item) })
                        }} />
                      {(p.urls.length > 1 || url) && (
                        <button type="button" className="p-1" aria-label={`Remove link ${index + 1}`} onClick={() => {
                          resetAnalysis()
                          patchProject({ urls: p.urls.length > 1 ? p.urls.filter((_, i) => i !== index) : [""] })
                        }}><X size={16} /></button>
                      )}
                    </div>
                  ))}
                  <div className="rr-intake studio-pdfs">
                    <PdfSources files={pdfs} onChange={(files) => { resetAnalysis(); setPdfs(files); setDirty(true) }} onError={setSourceError} />
                  </div>
                  <Assets
                    company compact onBusy={setAddingImages}
                    p={p}
                    update={(patch) => {
                      if (patch.gallery) {
                        if (!p.analyzedUrls?.length && !pdfs.length) setReviewed(false)
                        const uploaded = patch.gallery.logos.filter((img) => !isConceptLogo(img, studio))
                        if (uploaded.length > 0) {
                          patchProject({ ...patch, gallery: { ...patch.gallery, logos: uploaded } })
                          patchStudio({
                            logoMode: "uploaded",
                            conceptAssetId: undefined,
                            conceptSignature: undefined,
                          })
                          return
                        }
                        patchProject(patch)
                        if (patch.gallery.logos.length === 0 && studio.logoMode === "uploaded") {
                          patchStudio({ logoMode: "unset", conceptAssetId: undefined, conceptSignature: undefined })
                        }
                        return
                      }
                      patchProject(patch)
                    }}
                  />
                </div>
                {sourceError && <div role="alert" className="studio-alert">{sourceError}</div>}

                {saveError && (
                  <div role="alert" className="studio-alert">
                    {saveError}
                  </div>
                )}

                <div className="studio-action-row">
                  <button
                    type="button"
                    className="studio-btn-primary"
                    disabled={saving || addingImages || readingSources || !brandName.trim()}
                    onClick={() => void handleReadSources()}
                  >
                    Continue
                    <ArrowRight size={16} />
                  </button>
                  <button
                    type="button"
                    className="studio-link"
                    disabled={saving || addingImages || readingSources}
                    onClick={() => void handleFinishLater()}
                  >
                    {saving ? "Opening company…" : "Finish later"}
                  </button>
                  {sourceError && <button type="button" className="studio-link" disabled={saving} onClick={handleStartJourney}>Continue without reading</button>}
                </div>
              </section>
            )}

            {stage === "review" && (
              <div className="review-stage-shell studio-arrival">
                {/* Compact 2-row header spanning full width above both equal cards */}
                <header className="review-stage-header">
                  {studioTopBar}
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <h1>Your brand at a glance</h1>
                    {sourceNotice && <p role="status" className="text-sm text-zinc-500">{sourceNotice}</p>}
                  </div>
                  {failedSources.length > 0 && (
                    <p className="studio-alert mt-2">
                      I couldn’t read {failedSources.join(", ")}.{" "}
                      <button
                        type="button"
                        className="underline"
                        onClick={() => {
                          resetAnalysis()
                          transitionTo("source")
                        }}
                      >
                        Review links and files
                      </button>
                    </p>
                  )}
                </header>

                {/* Equal 50/50 side-by-side cards locked to the exact same top & bottom height */}
                <div className="review-cards-grid">
                  <section
                    className="studio-profile review-brief-card"
                    aria-label="Brand profile"
                  >
                    <div className="studio-summary-heading">
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                        <h2 className="truncate text-[18px] font-semibold tracking-tight text-zinc-950">
                          {brandName}
                        </h2>
                        {p.profile.language && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11.5px] font-medium text-zinc-600">
                            <Languages size={12} aria-hidden="true" />
                            {editingFindings
                              ? inlineFinding("language", "Language")
                              : /^[a-z]{2}$/i.test(p.profile.language.value)
                                ? new Intl.DisplayNames(["en"], { type: "language" }).of(p.profile.language.value)
                                : p.profile.language.value}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12.5px] font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950"
                        onClick={() => setEditingFindings(!editingFindings)}
                      >
                        {editingFindings ? <Check size={14} /> : <Pencil size={13} />}
                        {editingFindings ? "Done" : "Edit"}
                      </button>
                    </div>

                    <div className="review-brief-body">
                      {p.profile.description && (
                        <div className="review-field">
                          <span className="review-field-label">
                            <Package size={13} aria-hidden="true" />
                            Offer
                          </span>
                          {inlineFinding("description", "What you offer")}
                        </div>
                      )}

                      {(p.profile.audience || p.profile.voice) && (
                        <div className="review-field-grid">
                          {p.profile.audience && (
                            <div className="review-field">
                              <span className="review-field-label">
                                <Users size={13} aria-hidden="true" />
                                Audience
                              </span>
                              {inlineFinding("audience", "Audience")}
                            </div>
                          )}
                          {p.profile.voice && (
                            <div className="review-field">
                              <span className="review-field-label">
                                <MessageCircle size={13} aria-hidden="true" />
                                Voice
                              </span>
                              {inlineFinding("voice", "Voice")}
                            </div>
                          )}
                        </div>
                      )}

                      {p.profile.avoid && (
                        <div className="review-guardrail">
                          <span className="review-field-label">
                            <Ban size={13} aria-hidden="true" />
                            Guardrails
                          </span>
                          {inlineFinding("avoid", "What to avoid")}
                        </div>
                      )}
                    </div>
                  </section>

                  <aside className="studio-results review-identity-card" aria-label="Brand preview">
                    <div
                      className="review-banner"
                      style={{
                        background: `linear-gradient(135deg, ${safeHex(studio.inkColor, theme.ink)} 0%, ${primaryColor} 145%)`,
                      }}
                    >
                      <div className="review-banner-inner">
                        {uploadedLogo && (
                          <span className="review-banner-logo">
                            <AssetImage project={p} file={uploadedLogo} contain />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <strong className="block truncate text-[22px] font-semibold tracking-tight text-white">
                            {brandName}
                          </strong>
                          {studio.sourceSummaries?.[0] && (
                            <span className="mt-0.5 inline-flex items-center gap-1.5 text-[12px] text-white/80">
                              <CircleCheck size={13} className="shrink-0 text-emerald-300" aria-hidden="true" />
                              <span className="truncate">{studio.sourceSummaries[0].label}</span>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="review-identity-body">
                      {p.profile.color && (
                        <div className="space-y-2.5">
                          <span className="block text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                            {p.profile.color.source === "Suggested" ? "Suggested Palette" : "Brand Palette"}
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            {[primaryColor, ...(p.profile.color.accents ?? [])].slice(0, 4).map((color, i) => (
                              <span
                                key={i}
                                className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200/80 bg-zinc-50/70 py-1 pr-2.5 pl-1.5 text-[11.5px] font-medium text-zinc-700"
                              >
                                <i
                                  className="size-4 rounded-full ring-1 ring-black/10"
                                  style={{ backgroundColor: color }}
                                />
                                <span className="font-mono text-[11px] uppercase">{color}</span>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="space-y-2.5 border-t border-zinc-100 pt-4">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                              Brand Assets
                            </span>
                            <span className="text-[11.5px] text-zinc-500">
                              {logos.length} {logos.length === 1 ? "logo" : "logos"} · {images.length}{" "}
                              {images.length === 1 ? "photo" : "photos"}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="cursor-pointer text-[12px] font-medium text-zinc-600 transition-colors hover:text-zinc-950"
                            onClick={() => transitionTo("source")}
                          >
                            Edit
                          </button>
                        </div>
                        <div className="grid grid-cols-4 gap-2.5">
                          {[...logos, ...images].slice(0, 4).map((file) => (
                            <span
                              key={file.id}
                              className="grid aspect-square place-items-center overflow-hidden rounded-xl border border-zinc-200/80 bg-zinc-50/80 p-1.5"
                            >
                              <AssetImage project={p} file={file} contain />
                            </span>
                          ))}
                        </div>
                      </div>

                      {studio.sourceSummaries && studio.sourceSummaries.length > 1 && (
                        <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-zinc-100 pt-3 text-[12px] text-zinc-500">
                          {studio.sourceSummaries.slice(1).map((item) => (
                            <span key={item.kind + item.label} className="inline-flex items-center gap-1.5">
                              <CircleCheck size={13} className="text-emerald-600" aria-hidden="true" />
                              {item.label}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </aside>
                </div>

                {saveError && <div className="studio-alert" role="alert">{saveError}</div>}

                <div className="studio-action-row review-stage-actions">
                  <button
                    type="button"
                    className="studio-btn-primary"
                    disabled={saving}
                    onClick={handleStartJourney}
                  >
                    {nextQuestion
                      ? {
                          offer: "Describe your offer",
                          audience: "Choose your audience",
                          voice: "Choose your voice",
                          goal: "Choose a call to action",
                        }[nextQuestion]
                      : "Review your style"}{" "}
                    <ArrowRight size={16} />
                  </button>
                  <button
                    type="button"
                    className="studio-link"
                    disabled={saving}
                    aria-busy={viewing}
                    onClick={() => void viewKit()}
                  >
                    {viewing && viewIcon}View Brand Kit
                  </button>
                </div>
              </div>
            )}

            {stage === "ask" && currentQuestion && (
              <section key={currentQuestion} className="studio-col studio-arrival">
                {studioTopBar}
                <h1>
                  {currentQuestion === "offer"
                    ? "What would you like to introduce first?"
                    : currentQuestion === "audience"
                      ? "Who do you want to reach?"
                      : currentQuestion === "voice"
                        ? "Which opening sounds most like you?"
                        : "What should readers do next?"}
                </h1>
                <p className="studio-lede">
                  {currentQuestion === "offer"
                    ? "One sentence is enough — describe it like you’re telling a friend. I’ll weave it straight into your first post."
                    : currentQuestion === "audience"
                      ? "Choose as many groups as fit and add your own. Your sample posts update right away."
                      : currentQuestion === "voice"
                        ? p.profile.audience?.value
                          ? `You picked “${p.profile.audience.value}”. Try three ways to greet them and pick what feels most natural.`
                          : "Pick the tone that feels closest to how you speak with customers."
                        : "Try a gentle invitation at the end of your first post. Skip if you’re not ready yet."}
                </p>

                {currentQuestion === "audience" ? (
                  <div className="studio-groups" role="group" aria-label="Target audiences">
                    {questionOptions("audience", p.profile.description?.value || "").map((group) => {
                      const checked = selectedGroups.includes(group)
                      return (
                        <label key={group} className={checked ? "is-checked" : ""}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...selectedGroups, group]
                                : selectedGroups.filter((item) => item !== group)
                              setSelectedGroups(next)
                              setChoice(formatAudienceList(next, customAudience, p.profile.description?.value || "").label)
                            }}
                          />
                          <span>{group}</span>
                        </label>
                      )
                    })}
                    <Input
                      aria-label="Add another audience group"
                      maxLength={250}
                      placeholder="Add another group, e.g. wholesale partners"
                      value={customAudience}
                      onChange={(e) => {
                        setCustomAudience(e.target.value)
                        setChoice(
                          formatAudienceList(selectedGroups, e.target.value, p.profile.description?.value || "").label,
                        )
                      }}
                    />
                  </div>
                ) : currentQuestion === "offer" ? (
                  <>
                    <Input
                      aria-label="Describe what you offer"
                      maxLength={250}
                      placeholder="e.g. We run a small-batch sourdough bakery for neighborhood families"
                      value={questionOptions("offer").includes(choice) ? "" : choice}
                      onChange={(e) => setChoice(e.target.value)}
                    />
                    <div className="studio-chips">
                      {questionOptions("offer").map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          className={choice === opt ? "is-selected" : ""}
                          aria-pressed={choice === opt}
                          onClick={() => setChoice(opt)}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="studio-opts">
                      {questionOptions(currentQuestion, p.profile.description?.value || "").map((opt) => {
                        const selected = choice === opt
                        const voicePreview =
                          currentQuestion === "voice"
                            ? generateBrandCopy({
                                name: brandName,
                                offer: p.profile.description?.value,
                                audience: p.profile.audience?.value,
                                voice: opt,
                                themeIndex: studio.themeIndex,
                              }).social.split("\n\n")[0]
                            : ""
                        return (
                          <button
                            key={opt}
                            type="button"
                            className={selected ? "is-selected" : ""}
                            aria-pressed={selected}
                            onClick={() => setChoice(opt)}
                          >
                            <div>
                              {opt}
                              {voicePreview && <small>“{voicePreview}”</small>}
                            </div>
                            {selected ? <CircleCheck size={17} /> : <ChevronRight size={17} />}
                          </button>
                        )
                      })}
                    </div>
                    <Input
                      aria-label="Write in your own words"
                      maxLength={250}
                      placeholder="Or write in your own words…"
                      value={
                        questionOptions(currentQuestion, p.profile.description?.value || "").includes(choice)
                          ? ""
                          : choice
                      }
                      onChange={(e) => setChoice(e.target.value)}
                    />
                  </>
                )}

                <div className="studio-action-row">
                  <button type="button" className="studio-btn-primary" onClick={handleNextQuestion}>
                    {nextActionLabel} <ArrowRight size={16} />
                  </button>
                  <button type="button" className="studio-link" onClick={handleSkipOneQuestion}>
                    Skip this question
                  </button>
                </div>
              </section>
            )}

            {stage === "style" && (
              <section className="studio-col studio-arrival">
                {studioTopBar}
                <h1>Which direction feels right?</h1>
                <p className="studio-lede">
                  {!p.profile.description?.value
                    ? "No product description needed yet. Pick a visual mood to see how color and typography change your brand immediately."
                    : (studio.inferred?.length ?? 0) > 0
                      ? `I picked up ${studio.inferred!
                          .map((k) => (k === "audience" ? p.profile.audience?.value : p.profile.voice?.value))
                          .filter(Boolean)
                          .join(" · ")} as editable suggestions. Try three visual moods below.`
                      : "I’ve drafted your first post. Try a direction below to see how colors and type shift the feel right away."}
                </p>

                <div className="studio-opts">
                  {!IS_MOCK && p.profile.color && p.profile.color.source !== "Suggested" && (
                    <p className="flex items-center gap-2 text-sm">
                      <span className="size-5 rounded-full" style={{ backgroundColor: p.profile.color.value }} />
                      Current palette · {p.profile.color.value} · Continue to keep it
                    </p>
                  )}
                  {themes.map((item) => {
                    const selected = !studio.customDirection && studio.themeIndex === item.index && (!p.profile.color || p.profile.color.value.toLowerCase() === item.primary.toLowerCase())
                    return (
                      <button
                        key={item.name}
                        type="button"
                        className={selected ? "is-selected" : ""}
                        aria-pressed={selected}
                        onClick={() => applyDirection(item)}
                      >
                        <b
                          className="studio-swatch-badge"
                          style={{ background: item.primary, fontFamily: item.fontStack }}
                          aria-hidden="true"
                        >
                          Aa
                        </b>
                        <div>
                          {item.name}
                          {IS_MOCK && !item.index && <span className="ml-2 inline-block rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-zinc-600 ring-1 ring-zinc-200">Recommended</span>}
                          <small>{item.hint}</small>
                        </div>
                        {IS_MOCK && <span className="ml-auto flex shrink-0 -space-x-0.5">
                          {[item.ink, item.index===1?item.paper:item.primary,item.accent].map(color=><i key={color} title={color} style={{backgroundColor:color}} className="size-3 rounded-full ring-1 ring-white"/>)}
                        </span>}
                        {selected ? <CircleCheck size={17} /> : <ChevronRight size={17} />}
                      </button>
                    )
                  })}
                </div>

                <form className="space-y-1.5" onSubmit={event=>{
                  event.preventDefault()
                  if (direction.trim()) applyDirection(directionTheme(direction,themes),direction.trim())
                }}>
                  <label htmlFor="visual-direction" className="text-sm font-medium">Or describe your own direction</label>
                  <div className="flex gap-2">
                    <input id="visual-direction" maxLength={240} className="direction-input min-w-0 flex-1 rounded-lg border bg-white px-2.5 py-2 text-sm"
                      value={direction} onChange={event=>setBrief(event.target.value)}
                      placeholder="Executive navy & crimson, clean Swiss editorial…"/>
                    <button className="rounded-lg border bg-white px-3 text-sm font-medium hover:bg-zinc-50" type="submit" disabled={!direction.trim()}>Apply</button>
                  </div>
                  {studio.customDirection && <div role="status" className="flex items-center gap-2 text-xs text-zinc-600">
                    <span className="size-3 rounded-full" style={{backgroundColor:primaryColor}}/>
                    Applied · {primaryColor} · {p.font}
                  </div>}
                </form>

                <div className="studio-action-row">
                  {reopened ? (
                    <button type="button" className="studio-btn-primary" onClick={() => transitionTo("book")}>
                      Back to guidelines <ArrowRight size={16} />
                    </button>
                  ) : sampleLogo ? (
                    <button type="button" className="studio-btn-primary" onClick={() => handleJumpStep("motif")}>
                      Review logo <ArrowRight size={16} />
                    </button>
                  ) : hasUploadedLogo ? (
                    <button
                      type="button"
                      className="studio-btn-primary"
                      onClick={() => transitionTo("show", "")}
                    >
                      Continue to preview <ArrowRight size={16} />
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="studio-btn-primary"
                        onClick={() => {
                          const sym = studio.logoSymbol ?? contextualSymbols(p.profile.description?.value)[0]
                          const tr = studio.logoTreatment ?? theme.defaultTreatment
                          patchStudio({ logoSymbol: sym, logoTreatment: tr, logoMode: "concept" })
                          transitionTo("motif", "")
                        }}
                      >
                        Create a logo <ArrowRight size={16} />
                      </button>
                      <button
                        type="button"
                        className="studio-link"
                        onClick={() => {
                          patchStudio({ logoMode: "deferred" })
                          transitionTo("show", "")
                        }}
                      >
                        Add logo later
                      </button>
                    </>
                  )}
                </div>
              </section>
            )}

            {stage === "motif" && (sampleLogo && !tryConcept ? <>
              <section className="studio-col studio-motif studio-arrival">
                {studioTopBar}
                <h1>What should your logo look like?</h1>
                <p className="studio-lede">I found the WorkOptional wave on your website. Keep it consistent across your posts, email and launch page.</p>
                <div className="studio-quickmark">
                  <span className="size-12"><AssetImage project={p} file={uploadedLogo} contain /></span>
                  <strong>{brandName}</strong>
                </div>
                <div className="studio-action-row">
                  <button type="button" className="studio-btn-primary" onClick={()=>{
                    patchStudio({logoMode:"uploaded"})
                    transitionTo(reopened ? "book" : "show", "")
                  }}>Keep WorkOptional logo <ArrowRight size={16}/></button>
                  <button type="button" className="studio-link" onClick={()=>setTryConcept(true)}>Try alternate concept</button>
                </div>
              </section>
              <aside className="studio-markboard" aria-label="Logo preview board">
                <div className="studio-stationery bg-white">
                  <div><span className="block size-28"><AssetImage project={p} file={uploadedLogo} contain/></span><strong>{brandName}</strong></div>
                </div>
                <div className="studio-board-swatches">
                  <div className="is-dark"><span className="block size-16 rounded-full bg-white p-1"><AssetImage project={p} file={uploadedLogo} contain/></span><small>On dark surface</small></div>
                  <div><div className="flex items-center gap-3">{[44,24].map(size=><span key={size} style={{width:size,height:size}}><AssetImage project={p} file={uploadedLogo} contain/></span>)}</div><small>Small avatar sizes</small></div>
                </div>
              </aside>
            </> :
              <>
                <section className="studio-col studio-motif studio-arrival">
                  {studioTopBar}
                  <h1>What should your logo look like?</h1>
                  <p className="studio-lede">
                    Pick a motif and style, or describe an idea in your own words. You can try up to two local vector concepts and switch back anytime.
                  </p>

                  <div className="studio-quickmark" style={{ background: theme.paper, color: primaryColor }}>
                    <BrandEmblem
                      symbol={currentSymbol}
                      treatment={currentTreatment}
                      color={primaryColor}
                      name={brandName}
                      frame={currentFrame}
                      className="w-10 h-10 shrink-0"
                    />
                    <span className="truncate font-bold" style={{ fontFamily: theme.fontStack }}>
                      {brandName}
                    </span>
                  </div>

                  <fieldset className="studio-fieldset">
                    <legend>Which symbol should customers remember?</legend>
                    <div className="studio-pictos">
                      {contextualSymbols(p.profile.description?.value, studio.logoSymbol).map((sym) => {
                        const active = currentSymbol === sym && studio.activeTrialIndex == null
                        return (
                          <button
                            key={sym}
                            type="button"
                            aria-pressed={active}
                            onClick={() =>
                              patchStudio({
                                logoSymbol: sym,
                                activeTrialIndex: null,
                                logoMode: "concept",
                              })
                            }
                          >
                            <BrandEmblem
                              symbol={sym}
                              treatment={currentTreatment}
                              color={primaryColor}
                              name={brandName}
                              frame={0}
                              className="w-9 h-9"
                              ariaHidden
                            />
                            <span>{sym === "letter" ? `Letter ${brandInitial(brandName)}` : LOGO_SYMBOLS[sym].label}</span>
                          </button>
                        )
                      })}
                    </div>
                  </fieldset>

                  <fieldset className="studio-fieldset">
                    <legend>What feeling should it convey?</legend>
                    <div className="studio-finishes">
                      {LOGO_TREATMENTS.map((tr) => {
                        const active = currentTreatment === tr.index && studio.activeTrialIndex == null
                        return (
                          <button
                            key={tr.title}
                            type="button"
                            aria-pressed={active}
                            onClick={() =>
                              patchStudio({
                                logoTreatment: tr.index,
                                activeTrialIndex: null,
                                logoMode: "concept",
                              })
                            }
                          >
                            {tr.title}
                          </button>
                        )
                      })}
                    </div>
                  </fieldset>

                  <div className="studio-brief-head">
                    <label htmlFor="logo-brief-input">Describe your idea</label>
                    <small>
                      {MAX_LOGO_TRIALS - (studio.logoTrials?.length ?? 0)}/{MAX_LOGO_TRIALS} trials left
                    </small>
                  </div>
                  <div className="studio-briefbox">
                    <textarea
                      id="logo-brief-input"
                      rows={2}
                      maxLength={240}
                      readOnly={(studio.logoTrials?.length ?? 0) >= MAX_LOGO_TRIALS}
                      placeholder="e.g. A delicate leaf mark, refined lines and calm feel"
                      value={studio.logoBrief || ""}
                      onChange={(e) => patchStudio({ logoBrief: e.target.value })}
                    />
                    <button
                      type="button"
                      disabled={(studio.logoTrials?.length ?? 0) >= MAX_LOGO_TRIALS}
                      onClick={handleGenerateLogoTrial}
                    >
                      {(studio.logoTrials?.length ?? 0) >= MAX_LOGO_TRIALS
                        ? "2/2 trials used"
                        : (studio.logoTrials?.length ?? 0) === 1
                          ? "Try another"
                          : "Try concept"}
                    </button>
                  </div>

                  {logoNotice && (
                    <p role="alert" className="text-xs text-red-700 mt-1">
                      {logoNotice}
                    </p>
                  )}

                  <div className="studio-versions" role="status">
                    {(studio.logoTrials?.length ?? 0) > 0 ? (
                      studio.logoTrials!.map((trial, idx) => (
                        <button
                          key={trial.id}
                          type="button"
                          aria-pressed={studio.activeTrialIndex === idx}
                          onClick={() =>
                            patchStudio({
                              activeTrialIndex: idx,
                              logoSymbol: trial.symbol,
                              logoTreatment: trial.treatment,
                              logoMode: "concept",
                            })
                          }
                        >
                          <BrandEmblem
                            symbol={trial.symbol}
                            treatment={trial.treatment}
                            color={primaryColor}
                            name={brandName}
                            frame={trial.frame}
                            className="w-6 h-6 shrink-0"
                            ariaHidden
                          />
                          <span>Concept {idx + 1}</span>
                        </button>
                      ))
                    ) : (
                      <small>
                        Local vector preview (not AI-generated artwork). Try keywords like leaf, sunrise, spark, wheat, book or letter.
                      </small>
                    )}
                  </div>

                  <div className="studio-action-row">
                    <button
                      type="button"
                      className="studio-btn-primary"
                      onClick={() => {
                        patchStudio({
                          logoMode: "concept",
                          logoSymbol: currentSymbol,
                          logoTreatment: currentTreatment,
                        })
                        if (sampleLogo) patchProject({ gallery: { logos: [], images } })
                        transitionTo(reopened ? "book" : "show", "")
                      }}
                    >
                      {sampleLogo ? "Use alternate concept" : "Use this logo"} <ArrowRight size={16} />
                    </button>
                    <button
                      type="button"
                      className="studio-link"
                      onClick={() => {
                        patchStudio({ logoMode: sampleLogo ? "uploaded" : "deferred" })
                        transitionTo(reopened ? "book" : "show", "")
                      }}
                    >
                      {sampleLogo ? "Keep WorkOptional logo" : "Add logo later"}
                    </button>
                  </div>
                </section>

                <aside className="studio-markboard" aria-label="Logo preview board">
                  <div className="studio-board-top">
                    <small>
                      <Eye size={14} aria-hidden="true" />{" "}
                      {studio.activeTrialIndex != null
                        ? `Concept ${studio.activeTrialIndex + 1} · local vector`
                        : "Suggested local vector concept"}
                    </small>
                    <button type="button" className="studio-link text-xs" onClick={handleDownloadSvg}>
                      <Download size={14} /> Download SVG
                    </button>
                  </div>

                  <div className="studio-stationery" style={{ background: theme.paper }}>
                    <div>
                      <BrandEmblem
                        symbol={currentSymbol}
                        treatment={currentTreatment}
                        color={primaryColor}
                        name={brandName}
                        frame={currentFrame}
                        className="studio-emblem-hero"
                      />
                      <strong style={{ fontFamily: theme.fontStack, color: primaryColor }}>{brandName}</strong>
                    </div>
                  </div>

                  <div className="studio-board-swatches">
                    <div className="is-dark">
                      <BrandEmblem
                        symbol={currentSymbol}
                        treatment={currentTreatment}
                        color={currentTreatment === 1 ? "#ffffff" : primaryColor}
                        name={brandName}
                        frame={currentFrame}
                        className="w-14 h-14"
                      />
                      <small>On dark surface</small>
                    </div>
                    <div>
                      <div className="flex items-center gap-3">
                        <BrandEmblem
                          symbol={currentSymbol}
                          treatment={currentTreatment}
                          color={primaryColor}
                          name={brandName}
                          frame={currentFrame}
                          className="w-11 h-11"
                        />
                        <BrandEmblem
                          symbol={currentSymbol}
                          treatment={currentTreatment}
                          color={primaryColor}
                          name={brandName}
                          frame={currentFrame}
                          className="w-6 h-6"
                        />
                      </div>
                      <small>Small avatar sizes</small>
                    </div>
                  </div>

                  <div className="studio-spacing-card">
                    <div
                      className="studio-clearspace-diagram"
                      style={{
                        color: primaryColor,
                        padding: studio.clearSpace === "W" ? "0.85em" : "0.5em",
                        fontFamily: theme.fontStack,
                      }}
                    >
                      <BrandEmblem
                        symbol={currentSymbol}
                        treatment={currentTreatment}
                        color={primaryColor}
                        name={brandName}
                        frame={currentFrame}
                        className="w-7 h-7"
                        ariaHidden
                      />
                      <b>A</b>
                    </div>
                    <div>
                      <strong>Clear space around logo</strong>
                      <small>
                        Leave at least {studio.clearSpace === "W" ? "one full" : "half the"} height of letter A on every side so your logo stays crisp and legible.
                      </small>
                    </div>
                  </div>
                </aside>
              </>
            )}

            {stage === "show" && (
              <section className="studio-col studio-ready studio-arrival">
                {studioTopBar}
                <h1>Your Brand Kit for {brandName} is ready!</h1>
                {saveError && (
                  <div role="alert" className="studio-alert mb-4">
                    <span>{saveError}</span>
                    {saveError.includes("teammate") && (
                      <button type="button" className="underline font-medium ml-2" onClick={() => location.reload()}>
                        Reopen latest
                      </button>
                    )}
                  </div>
                )}
                <div className="studio-ready-actions">
                  <button
                    type="button"
                    className="studio-btn-border"
                    disabled={saving}
                    aria-busy={viewing}
                    onClick={() => void viewKit()}
                  >
                    {viewIcon}
                    View Brand Kit
                  </button>
                  <button
                    type="button"
                    className="studio-btn-primary"
                    disabled={saving}
                    aria-busy={opening}
                    onClick={() => void handleEnterCompany()}
                  >
                    Go to company
                    {opening ? <LoaderCircle size={16} className="motion-safe:animate-spin" aria-hidden="true"/> : <ArrowRight size={16} aria-hidden="true"/>}
                  </button>
                </div>
              </section>
            )}

            {stage === "source" ? (
              <div className="rr-intake studio-kit-intro">
                <Showcase />
              </div>
            ) : stage !== "review" && stage !== "motif" && (
              <CustomerPreview
                project={p}
                studio={studio}
                draftOverride={draftOverride}
                compactHeading={stage === "show"}
              />
            )}
          </div>
        )}
      </main>
    </div>
  )
}
