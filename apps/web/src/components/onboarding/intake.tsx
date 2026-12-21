"use client"

import { runDemo, brandSteps } from "@/lib/mock/demo-runner"

import { useCallback, useLayoutEffect, useEffect, useRef, useState } from "react"
import Image from "next/image"
import { ArrowRight, Plus, X, Check, Palette, ChevronRight } from "lucide-react"
import { emptyProfile } from "@rr/tools/brand-profile"
import { Button } from "@/components/ui/button"
import { CancelAnalysis } from "./cancel-analysis"
import { AgentAvatar } from "@/components/agent"
import { Input } from "@/components/ui/input"
import { audience, demoProject, voice } from "@/lib/mock/demo-onboarding"
import { markDemoOnboarded } from "@/lib/auth"
import { getClient, IS_MOCK } from "@/lib/data/client"
import { demoBrand, saveCompanyBrand, type CompanyBrand } from "./company-brand"
import { briefFields, readBrief } from "@/lib/project-brief"
import { entryMeta } from "@/lib/data/entry"
import { saveBrandKit, uploadLogo } from "@/lib/data/brand-kit"
import type { Company } from "@/lib/entry-path"
import {
  analysisErrorMessage,
  imageFileRecord,
  isRecord,
  readProfile,
  readAnalysisResult,
  readImportResult,
} from "@/lib/entry-intake"
import { labels, createProject, normalize, type Project, type Profile } from "./brand/adapter"
import { Showcase } from "./brand/artwork"
import { AccountDropdown } from "../shell/dashboard-frame"
import { CompanyStudio } from "./brand/company-studio"
import { Review } from "./brand/review"
import { readImage } from "./brand/media"
import { sourceGallery } from "./brand/source-gallery"
import { readSetup, writeSetup } from "./resume-entry"
import { PdfSources, PendingAnalysis } from "./source-controls"
import "./brand/brand.css"

const modes = ["Sources", "From scratch", "Import from project"] as const

type Mode = (typeof modes)[number]

type Conflict = { value: string; source: string }

type SavedProgress = {
  withBrand?: boolean
  resumeId?: string
  p: Project
  mode: Mode
  pdfs: File[]
  source: string
  failed: string[]
  conflicts: Conflict[]
  notice?: string
  workspace: string
  created: boolean
}

function readConflicts(value: unknown): Conflict[] {
  if (!Array.isArray(value)) return []
  const conflicts: Conflict[] = []
  for (const item of value) {
    if (!isRecord(item) || typeof item.value !== "string" || typeof item.source !== "string") continue
    const source = item.source.trim()
    const text = item.value.trim()
    if (!text || !source) continue
    conflicts.push({ value: text, source })
  }
  return conflicts
}

function keepEdited(next: Profile, current: Profile): Profile {
  const merged: Profile = { ...next }
  for (const field of Object.keys(current) as (keyof Profile)[]) {
    const entry = current[field]
    if (entry?.edited) merged[field] = entry
  }
  return merged
}

async function saveReview(p: Project, ws: string) {
  const profile = emptyProfile()
  const fields = p.profile
  profile.identity.name = fields.name?.value ?? p.name
  profile.identity.tagline = fields.tagline?.value ?? ""
  profile.product = {
    title: fields.title?.value ?? "",
    price: fields.price?.value ?? "",
    launchDate: fields.launchDate?.value ?? "",
    offer: fields.offer?.value ?? "",
    ctaLink: fields.ctaLink?.value.trim() ?? "",
  }
  profile.identity.description = fields.description?.value ?? ""
  profile.identity.website = p.urls[0] ?? ""
  profile.source = { url: p.urls[0] || null, hasText: true }
  profile.voice.tone = fields.voice?.value ?? ""
  profile.audience = fields.audience?.value ?? ""
  profile.voice.wordsToAvoid =
    fields.avoid?.value
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean) ?? []
  profile.visualStyle.colours = [fields.color?.value ?? "", ...(fields.color?.accents ?? [])].filter(Boolean)
  if (p.font) profile.visualStyle.fonts = [p.font]
  profile.custom = [
    {
      id: "business",
      title: "Business details",
      fields: (["subtitle", "authors", "language", "contact", "hours"] as const)
        .map((id) => ({ id, label: labels[id], value: fields[id]?.value ?? "" }))
        .filter((f) => f.value),
    },
  ]
  for (const item of p.gallery?.logos ?? []) {
    const blob = await readImage(p, item)
    if (!blob) throw Error("Please reselect the logo.")
    const result = await uploadLogo(
      new File([blob], item.name, { type: blob.type }),
      profile.identity.logos.length ? "secondary" : "primary",
      ws,
      item.id,
    )
    if (!result.logo) throw Error(result.error)
    profile.identity.logos.push({ ...result.logo, isPrimary: profile.identity.logos.length === 0 })
  }
  const db = getClient()
  if (!db) throw Error("Could not save images.")
  for (const item of p.gallery?.images ?? []) {
    const blob = await readImage(p, item)
    if (!blob) throw Error("Please reselect the image.")
    const record = imageFileRecord({
      workspaceId: ws,
      imageId: item.id,
      name: item.name,
      mimeType: blob.type,
      size: blob.size,
    })
    const upload = await db.storage.from("campaign-files").upload(ws + "/" + record.path, blob, { upsert: true })
    if (upload.error) throw Error("Image upload failed. Please retry.")
    const { error } = await db.from("files").upsert(record, { onConflict: "id" })
    if (error) throw Error("Could not save image details. Please retry.")
  }
  await saveBrandKit(profile, 0, ws)
}

export default function Intake({
  org,
  uid,
  resumeId,
  company,
  onBack,
}: {
  onBack?:()=>void
  company?: CompanyBrand
  org: Company
  uid: string
  resumeId?: string
}) {
  if (company) {
    return <CompanyStudio onBack={onBack} org={org} uid={uid} company={company} />
  }
  return <ProjectIntake org={org} uid={uid} resumeId={resumeId} />
}

function ProjectIntake({
  org,
  uid,
  resumeId,
  company,
}: {
  company?: CompanyBrand
  org: Company
  uid: string
  resumeId?: string
}) {
  const progressKey = company ? "brand:"+org.id+":"+company.revision : org.id
  const resume = resumeId
    ? org.projects.find((item) => {
        const role = item.role.trim().toLowerCase()
        return item.id === resumeId && (role === "owner" || role === "admin")
      })
    : undefined
  const resumeKey = resume?.id ?? ""
  const resumeName = resume?.name ?? ""
  const accessDenied = !!resumeId && !resumeKey
  const [p, setP] = useState(() => {
    const initial = createProject(crypto.randomUUID(), org.id)
    if(company) return {...(company.saved ?? initial), name:org.name}
    if (IS_MOCK) return {
      ...initial, name: resumeName || demoProject.name, urls: [demoProject.website], notes: demoProject.description,
      brief: {
        product: demoProject.name, description: demoProject.description, audience, voice,
        goal: "100 confirmed opt-ins at workoptional.ai/book in 14 days.",
        timeline: "Launch on 23 February 2027", channels: "LinkedIn, Facebook and Coco",
        references: demoProject.references,
      },
    }
    return resumeName ? { ...initial, name: resumeName } : initial
  })
  const [withBrand, setWithBrand] = useState(IS_MOCK || Boolean(company))
  const [mode, setMode] = useState<Mode>("Sources")
  const [pdfs, setPdfs] = useState<File[]>([])
  const [source, setSource] = useState("")
  const [pending, setPending] = useState<"reading" | "exit" | "reveal" | null>(null)
  const reveal = useCallback(() => setPending((phase) => phase === "exit" ? "reveal" : phase), [])
  const complete = useCallback(() => setPending(null), [])
  const main = useRef<HTMLElement>(null)
  const active = useRef<AbortController | null>(null)
  const nameInput = useRef<HTMLInputElement>(null)
  const alertRef = useRef<HTMLParagraphElement>(null)
  const focusName = useRef(false)
  useLayoutEffect(() => {
    return () => {
      const controller = active.current
      active.current = null
      controller?.abort()
    }
  }, [])
  const [operation, setBusy] = useState("")
  const busy = operation || (pending !== "reveal" && pending)
  const focusReview = useRef(false)
  useLayoutEffect(() => {
    if (!focusReview.current || (pending && pending !== "reveal")) return
    focusReview.current = false
    const heading = main.current?.querySelector<HTMLElement>(".compact-review h1")
    if (heading) {
      heading.tabIndex = -1
      heading.focus({ preventScroll: true })
    }
    scrollTo(0, 0)
  }, [pending])
  const [error, setError] = useState("")
  useLayoutEffect(() => {
    if (error && mode === "Sources") alertRef.current?.focus()
  }, [error, mode])
  const [notice, setNotice] = useState("")
  const [failed, setFailed] = useState<string[]>([])
  const [conflicts, setConflicts] = useState<Conflict[]>([])
  const [crew, setCrew] = useState<string[]>([])
  const [failedFinish, setFailedFinish] = useState<{ skip: boolean } | null>(null)
  const [target, setTarget] = useState("")
  const [created, setCreated] = useState(false)
  const [workspace, setWorkspace] = useState(resumeKey)
  const [loaded, setLoaded] = useState(false)
  const finished = useRef(false)
  const db = IS_MOCK ? null : getClient()
  const step = p.step === "source" ? 0 : p.step === "review" ? 1 : 2
  const activeStep = company ? step + 1 : step
  useLayoutEffect(() => {
    if (!focusName.current || pending || step !== 0) return
    focusName.current = false
    nameInput.current?.focus()
  }, [pending, step])
  const patch = (v: Partial<Project>) => setP((prior) => ({ ...prior, ...v }))
  const links = p.urls
    .map((s) => s.trim())
    .filter(Boolean)
    .map(normalize)
  const urls = Array.from(new Set(links))
  const title = p.name.trim()
  const titleLocked = created || !!workspace || !!resumeKey
  const home = "/" + org.slug
  function cancelAnalysis() {
    if (!active.current || pending !== "reading") return
    const controller = active.current
    active.current = null
    controller?.abort()
    setBusy("")
    setPending(null)
    patch({ step: "source", urls: p.urls.length ? p.urls : [""] })
    focusName.current = true
  }

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const saved = await readSetup<SavedProgress>(uid, progressKey)
        if (cancelled || !isRecord(saved)) return
        const savedResume = typeof saved.resumeId === "string" ? saved.resumeId : ""
        const savedWorkspace = typeof saved.workspace === "string" ? saved.workspace : ""
        if (savedResume !== resumeKey && !(resumeKey && savedWorkspace === resumeKey)) return
        if (isRecord(saved.p)) {
          const restored = saved.p
          const restoredName = typeof restored.name === "string" ? restored.name : ""
          setP(
            resumeKey && (!restoredName.trim() || restoredName === resumeKey)
              ? { ...restored, name: resumeName }
              : restored,
          )
        }
        setWithBrand(saved.withBrand ?? Boolean(company || saved.p?.step === "review" ||
          saved.p?.notes || saved.p?.urls?.some((url) => url.trim()) || saved.pdfs?.length || saved.source))
        if (typeof saved.mode === "string" && (modes as readonly string[]).includes(saved.mode))
          setMode(saved.mode as Mode)
        if (Array.isArray(saved.pdfs)) setPdfs(saved.pdfs)
        if (typeof saved.source === "string") setSource(saved.source)
        if (Array.isArray(saved.failed))
          setFailed(saved.failed.filter((item): item is string => typeof item === "string"))
        if (Array.isArray(saved.conflicts)) setConflicts(readConflicts(saved.conflicts))
        if (typeof saved.notice === "string") setNotice(saved.notice)
        if (typeof saved.workspace === "string") setWorkspace(saved.workspace)
        if (typeof saved.created === "boolean") setCreated(saved.created)
      } catch {
        // Browser storage is optional; continue without saved progress.
      } finally {
        if (!cancelled) setLoaded(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [uid, progressKey, resumeKey, resumeName, company])

  useEffect(() => {
    if (!loaded || finished.current || p.step === "crew" || accessDenied) return
    void writeSetup<SavedProgress>(uid, progressKey, {
      resumeId: resumeKey || undefined,
      withBrand,
      p,
      mode,
      pdfs,
      source,
      failed,
      conflicts,
      notice,
      workspace,
      created,
    }).catch(() => {})
  }, [loaded, uid, progressKey, resumeKey, accessDenied, withBrand, p, mode, pdfs, source, failed, conflicts, notice, workspace, created])

  async function review(retrySources = false) {
    if (busy || active.current) return
    setError("")
    setFailedFinish(null)
    if (!title) return setError("Enter a project name.")
    let success = false
    let profile: Profile = {}
    let nextFailed: string[] = []
    let nextConflicts: Conflict[] = []
    let nextNotice = ""
    let gallery = p.gallery
    let font = p.font
    let run: AbortController | null = null
    let stopTimeout: (() => void) | null = null
    const current = () => !run || active.current === run
    try {
      if (IS_MOCK) {
        if (mode === "Sources") {
          run = new AbortController()
          active.current = run
          setPending("reading")
        }
        await runDemo(brandSteps, setBusy, run?.signal)
        if (!current()) return
        const brand = demoBrand(org.id)
        profile = { ...brand.profile, name: { value: title, source: "Project", version: 1 } }
        gallery = p.gallery ?? brand.gallery
        font = brand.font
      } else if (!db) throw Error("Sign in again to continue.")
      else if (mode === "Sources") {
        if (links.includes("") || urls.length > 5)
          throw Error("Check your links. You can add up to five different pages.")
        if (!urls.length && !pdfs.length) throw Error("Add a link or a PDF, or start from scratch.")
        scrollTo(0, 0)
        run = new AbortController()
        active.current = run
        const timeout = AbortSignal.timeout(60000)
        const signal = AbortSignal.any([run.signal, timeout])
        const onTimeout = () => {
          if (active.current !== run) return
          active.current = null
          run?.abort()
          setPending(null)
          setError(
            "This is taking longer than expected. Try again or write a short brief.",
          )
        }
        timeout.addEventListener("abort", onTimeout, { once: true, signal: run.signal })
        stopTimeout = () => timeout.removeEventListener("abort", onTimeout)
        setPending("reading")
        const form = new FormData()
        form.append("scope", "project")
        form.append("projectName", title)
        urls.forEach((u) => form.append("url", u))
        pdfs.forEach((f) => form.append("pdf", f))
        const token = (await db.auth.getSession()).data.session?.access_token
        signal.throwIfAborted()
        let r: Response
        try {
          r = await fetch("/api/entry", {
            method: "POST",
            body: form,
            headers: { Authorization: "Bearer " + token, "X-Company": org.id },
            signal,
          })
        } catch {
          signal.throwIfAborted()
          throw Error(
            "We couldn’t read your materials. Try again or write a short brief.",
          )
        }
        signal.throwIfAborted()
        let result: unknown
        try {
          result = await r.json()
        } catch {
          signal.throwIfAborted()
          throw Error(
            "We couldn’t read those materials. Try another link or write a short brief.",
          )
        }
        signal.throwIfAborted()
        if (!r.ok) throw Error(analysisErrorMessage(result))
        const parsed = readAnalysisResult(result)
        if (!parsed.ok) throw Error(parsed.error)
        profile = parsed.profile
        if (isRecord(result)) {
          if (result.checkPrice === true) {
            nextNotice = "Multiple prices found. Check Product and enter a price only if it applies throughout the campaign."
          }
          if (result.partial === true) nextNotice = "AI analysis failed. Only publication details from the PDF were recovered. " + nextNotice
          const assets = Array.isArray(result.assets) ? result.assets : []
          const currentSources = [...(gallery?.logos ?? []), ...(gallery?.images ?? [])]
            .map((image) => image.source)
            .filter(Boolean)
          const returnedUrls = assets.map((asset) =>
            isRecord(asset) && typeof asset.url === "string" ? asset.url : "",
          )
          const urlsChanged = JSON.stringify(urls) !== JSON.stringify(p.analyzedUrls)
          const sourcesDiffer =
            returnedUrls.length !== currentSources.length ||
            returnedUrls.some((url, index) => url !== currentSources[index])
          let saved = assets.length
          const missingSourceOnFailure =
            typeof result.assetFailures === "number" &&
            result.assetFailures > 0 &&
            currentSources.some((u) => typeof u === "string" && !returnedUrls.includes(u))
          const preserveGallery = !urlsChanged && (p.galleryEdited || missingSourceOnFailure)
          if (Array.isArray(result.assets) && !preserveGallery && (urlsChanged || sourcesDiffer)) {
            gallery = await sourceGallery(p, assets, signal)
            signal.throwIfAborted()
            saved = (gallery?.logos.length ?? 0) + (gallery?.images.length ?? 0)
          }
          font = typeof result.font === "string" ? result.font : undefined
          nextNotice = [
            nextNotice,
            saved < assets.length
              ? "Some images could not be saved in this browser. Check Assets before confirming."
              : undefined,
            typeof result.assetFailures === "number" && result.assetFailures > 0
              ? "Some website images could not be loaded. Check Assets before confirming."
              : undefined,
          ]
            .filter(Boolean)
            .join(" ")
        }
        nextConflicts = readConflicts(isRecord(result) ? result.conflicts : undefined)
        nextFailed = parsed.failed
        nextNotice = [nextNotice, parsed.warning].filter(Boolean).join(" ")
      } else if (mode === "Import from project") {
        if (!source) throw Error("Select a project to import.")
        setBusy("Preparing your copy…")
        let data: unknown
        let error: unknown
        try {
          const result = await db.rpc(
            "entry_import" as never,
            { org: org.id, source_project: source } as never,
          )
          data = result.data
          error = result.error
        } catch {
          throw Error("Couldn’t reach the server to import this Brand Kit. Check your connection and retry.")
        }
        if (error || data == null)
          throw Error("This project has no accessible onboarding Brand Kit. Choose another project.")
        const parsed = readImportResult(data)
        if (!parsed.ok) throw Error(parsed.error)
        profile = parsed.profile
        if (parsed.warning) nextNotice = parsed.warning
      } else {
        profile.description = { value: p.notes.trim(), source: "Your brief", version: 1 }
      }
      if (db && !company && mode !== "Import from project") {
        const { data } = await db.rpc("company_brand_state" as never, { company: org.id, editing: true } as never)
        if (!current() || run?.signal.aborted) return
        const snapshot: unknown = data
        const kit = isRecord(snapshot) && isRecord(snapshot.kit) ? snapshot.kit : null
        const parent = readProfile(kit?.profile)?.profile
        for (const key of ["name", "voice", "avoid", "color", "language", "audience"] as const) {
          const entry = parent?.[key]
          if (entry?.value && !profile[key]) profile[key] = { ...entry, edited: false, source: "Company Brand Kit" }
        }
        if (!font && typeof kit?.font === "string") font = kit.font
        if (!profile.description && profile.title) profile.description = { ...profile.title }
        if (!profile.ctaLink && profile.title && urls.length === 1 && !nextFailed.includes(urls[0]) && mode === "Sources")
          profile.ctaLink = { value: urls[0], source: "Suggested · check link", version: 1 }
      }
      const prior = retrySources ? p.profile : {}
      profile = keepEdited({ ...prior, ...profile }, p.profile)
      profile.name ??= { value: title, source: company ? "Company name" : "Project name", version: 1 }
      if (mode !== "Sources") profile.color ??= { value: "#d51027", source: "Suggested", version: 1 }
      setFailed(nextFailed)
      setConflicts(nextConflicts)
      setNotice(nextNotice)
      patch({
        step: "review",
        profile,
        version: 1,
        gallery,
        font,
        urls: mode === "Sources" ? urls : [""],
        analyzedUrls: mode === "Sources" ? urls : undefined,
        galleryEdited: JSON.stringify(p.analyzedUrls) === JSON.stringify(urls) ? p.galleryEdited : false,
      })
      success = true
      if (mode !== "Sources") scrollTo(0, 0)
    } catch (e) {
      if (current()) {
        const reason = (e as Error).message
        setError(company && /analysis|server|service|malformed|response|credentials|query strings|fragment|token|URL/i.test(reason)
          ? "We couldn’t read those materials. Try a public page, a PDF or a short brief." : reason)
      }
    } finally {
      stopTimeout?.()
      const wasCurrent = current()
      if (run && wasCurrent) active.current = null
      if (wasCurrent) {
        if (mode === "Sources") {
          focusReview.current = success
          setPending(success ? "exit" : null)
        }
        setBusy("")
      }
    }
  }

  const suggestions = mode === "Sources" ? readBrief({
    description: p.profile.description?.value,
    product: p.profile.title?.value,
    audience: p.profile.audience?.source === "Company Brand Kit" ? undefined : p.profile.audience?.value,
    timeline: p.profile.launchDate?.value,
    references: p.analyzedUrls?.filter(url => !failed.includes(url)).join("\n"),
  }) : {}
  const briefInputs = (reviewing = false) => (Object.keys(briefFields) as (keyof typeof briefFields)[])
    .filter(key => key === "description" || key === "goal" || (reviewing && (suggestions[key] || p.brief?.[key] !== undefined)))
    .map(key => (
    <label key={key} className="source-field">
      <span>{briefFields[key]} <span className="ml-1 text-xs font-normal text-muted-foreground">Optional</span></span>
      <Input className="h-11" disabled={!!busy} maxLength={1000}
        placeholder={key === "description" ? "e.g. Launch our second book" : key === "goal" ? "e.g. Get 500 preorders by September" : ""}
        value={p.brief?.[key] ?? ""}
        onChange={e => patch({ brief: { ...p.brief, [key]: e.target.value } })} />
    </label>
  ))

  async function finish(skip = false) {
    if (busy || finished.current) return
    if (!title) return setError("Enter a project name before continuing.")
    const cta = p.profile.ctaLink?.value.trim()
    if (!skip && cta && (!cta.startsWith("https://") || !normalize(cta))) return setError("Check the CTA link in Product. Use an HTTPS address.")
    if (!skip && (!p.profile.name?.value.trim() || !p.profile.description?.value.trim()))
      return setError("Add your name and description.")
    setError("")
    setNotice("")
    setFailedFinish(null)
    if(company){
      setBusy(skip ? "Opening your company…" : "Saving your Brand Kit…")
      try {
        await saveCompanyBrand(uid,org.id,company.revision,skip ? undefined : p)
        if (IS_MOCK) markDemoOnboarded()
        finished.current=true
        if(!skip) await writeSetup(uid,progressKey,null).catch(()=>{})
        location.replace(home)
      } catch(e) {
        setBusy("")
        setError(e instanceof Error && e.message.startsWith("A teammate") ? e.message : "We couldn’t save your changes. Check your images and try again.")
      }
      return
    }
    setBusy("Setting up your project and team…")
    try {
      if (IS_MOCK) {
        await runDemo(["Saving launch brief…", "Setting up Ikigai & your specialist crew…"], setBusy)
        if (!skip) localStorage.setItem(`rr:demo:intake:${org.id}`, JSON.stringify(p))
        finished.current = true
        await writeSetup(uid, progressKey, null).catch(() => {})
        const project = org.projects.find(item => item.active) ?? org.projects[0]
        const href = project ? home + "/" + project.slug : home
        if (skip) location.replace(href)
        else {
          setTarget(href)
          setCrew(["Ikigai", "Ollie", "Inky", "Coco"])
          patch({ step: "crew" })
          scrollTo(0, 0)
        }
        return
      }
      if (!db) throw Error("Sign in again to continue.")
      let ws = resumeKey || workspace
      const fresh = !ws
      if (!ws) {
        const { data, error } = await db.rpc(
          "create_org_project" as never,
          {
            org: org.id,
            project_name: title,
            request_id: p.requestId,
            project_meta: { created_from: "rr-entry" },
          } as never,
        )
        if (error || !data)
          throw Error("We couldn’t set up your project. Try again or ask your team for help.")
        ws = String(data)
        setWorkspace(ws)
        setCreated(true)
      }
      let completed = false
      if (!fresh) {
        const meta = await entryMeta(ws)
        const onboarding = meta && isRecord(meta.onboarding) ? meta.onboarding : null
        if (!meta || meta.created_from !== "rr-entry" || !onboarding)
          throw Error("Couldn’t resume this project. Check your permissions and try again.")
        completed = onboarding.completed_at != null
        if (!completed) {
          const active = await db.rpc("set_active_project" as never, { ws } as never)
          if (active.error)
            throw Error("Couldn’t resume this project. Check your permissions and try again.")
        }
      }
      localStorage.setItem("rr:project-switch", ws)
      if (!completed) {
        if (!skip) await saveReview(p, ws)
        const brief = readBrief(p.brief)
        const entry = { ws, reviewed: skip ? null : p.profile }
        const done = Object.keys(brief).length
          ? await db.rpc("finish_project_entry" as never, { ...entry, brief } as never)
          : await db.rpc("finish_entry" as never, entry as never)
        if (done.error) throw Error("Couldn’t finish setup. Please retry.")
      }
      const { data: row, error: slugError } = await db
        .from("workspaces")
        .select("slug")
        .eq("id", ws)
        .single()
      const slug = typeof row?.slug === "string" ? row.slug.trim() : ""
      if (slugError || !slug) throw Error("Couldn’t finish setup. Please retry.")
      if (skip) {
        finished.current = true
        await writeSetup(uid, progressKey, null).catch(() => {})
        location.replace(home + "/" + slug)
        return
      }
      const { data: agents, error: agentsError } = await db
        .from("agents")
        .select("name")
        .eq("workspace_id", ws)
      const names =
        agentsError || !Array.isArray(agents)
          ? []
          : agents
              .map((agent) => (typeof agent?.name === "string" ? agent.name.trim() : ""))
              .filter(Boolean)
      const crewNames = Array.from(new Set(names))
      if (!crewNames.length) throw Error("Couldn’t finish setup. Please retry.")
      finished.current = true
      await writeSetup<SavedProgress>(uid, progressKey, null).catch(() => {})
      // The completed project replaces the wizard in history, even if the user leaves via the header.
      window.history.replaceState(window.history.state, "", home + "/" + slug)
      setTarget(home + "/" + slug)
      setCrew(crewNames)
      setFailedFinish(null)
      patch({ step: "crew" })
      scrollTo(0, 0)
    } catch (e) {
      setError((e as Error).message)
      setFailedFinish({ skip })
    } finally {
      if (!skip || !finished.current) setBusy("")
    }
  }
  async function finishLater() {
    if (busy) return
    if(company) {
      try {
        await writeSetup<SavedProgress>(uid,progressKey,{p,mode,pdfs,source,failed,conflicts,notice,workspace,created})
      } catch {
        setError("We couldn’t keep your draft. Save your Brand Kit to keep your changes.")
        return
      }
      return finish(true)
    }
    setError("")
    try {
      await writeSetup<SavedProgress>(uid, progressKey, {
        resumeId: resumeKey || undefined,
        withBrand,
        p,
        mode,
        pdfs,
        source,
        failed,
        conflicts,
        workspace,
        created,
      })
    } catch {
      setError("Couldn’t save your progress in this browser. Check that browser storage is available and try again.")
      return
    }
    location.replace(home)
  }
  function update(value: Partial<Project>) {
    if (value.step === "crew") {
      void finish()
      return
    }
    patch(value.gallery ? { ...value, galleryEdited: true } : value)
  }
  const alert = error ? (
    <p ref={alertRef} className="warning my-5" role="alert" tabIndex={-1}>
      {error}
      {failedFinish && !busy && (
        <>
          {" "}
          <button type="button" className="underline" onClick={() => void finish(failedFinish.skip)}>
            Retry setup
          </button>
        </>
      )}
    </p>
  ) : null
  return (
    <div className="rr-intake">
      <header className="topline">
        <a href={home}>
          <Image
            src="/brand-kit/files/horizontal-light.svg"
            alt="RevenuesRocket.ai"
            width={180}
            height={27}
            unoptimized
          />
        </a>
        <div className="flex min-w-0 items-center gap-3">
          <a className="truncate text-sm" href={home}>{org.name}</a>
          <AccountDropdown />
        </div>
      </header>
      <main ref={main} className="mx-auto w-full max-w-[1160px] px-5 md:px-9">
        <div className="steps">
          {pending === "reading" ? (
            <CancelAnalysis onCancel={cancelAnalysis} />
          ) : !pending && step !== 2 && (!company || step === 1) ? (
            <button
              type="button"
              onClick={() => {
                if (step === 1 && !created) {
                  patch({ step: "source", urls: p.urls.length ? p.urls : [""] })
                  setError("")
                } else if (step === 0 && withBrand && !company && !created) {
                  setWithBrand(false)
                  setError("")
                } else location.replace(home)
              }}
              disabled={!!busy}
            >
              ← Back
            </button>
          ) : null}
          {(withBrand || step !== 0) && <ol className="flex items-center gap-3">
            {(company ? ["Company","Brand Kit","Review"] : ["Sources", "Review", "Ready"]).map((s, i) => (
              <li key={s} aria-current={activeStep === i ? "step" : undefined} className={i < activeStep ? "done" : ""}>
                <span>{i < activeStep ? <Check size={14} /> : i + 1}</span>
                {s}
              </li>
            ))}
          </ol>}
          {step < 2 && withBrand && loaded && !accessDenied && !pending && (
            <button
              type="button"
              className="finish-later"
              disabled={!!busy}
              onClick={() => void finishLater()}
            >
              Finish later
            </button>
          )}
        </div>
        {step !== 0 && alert}
        {pending && (
          <PendingAnalysis progress={IS_MOCK ? operation : undefined} name={title} urls={urls} files={pdfs}
            brand={pending === "reading" ? undefined : p}
            onReveal={reveal} onComplete={pending === "reading" ? undefined : complete} />
        )}
        {!loaded ? (
          <div className="grid min-h-[52vh] place-content-center justify-items-center" role="status">
            <Image src="/brand-kit/files/loading-light.svg" alt="" width={80} height={80} unoptimized />
          </div>
        ) : accessDenied ? (
          <section className="arrival mx-auto flex max-w-2xl flex-col items-center gap-7 py-14 text-center">
            <h1>Access denied</h1>
            <p className="lede">You don’t have access to this project.</p>
            <Button asChild className="primary">
              <a href={home}>Back to projects</a>
            </Button>
          </section>
        ) : pending && pending !== "reveal" ? null : operation && (withBrand || step !== 0) ? (
          <div
            className="grid min-h-[52vh] place-content-center justify-items-center gap-6 text-center"
            role="status"
          >
            <Image src="/brand-kit/files/loading-light.svg" alt="" width={80} height={80} unoptimized />
            <h2>{operation}</h2>
          </div>
        ) : step === 2 ? (
          crew.length > 0 && target ? (
            <section className="completion arrival" data-motion={process.env.NEXT_PUBLIC_RR_ANALYSIS_MOTION === "full" ? "full" : undefined}>
              <div className="chief-portrait">
                <AgentAvatar id="chief" size={82} />
              </div>
              <h1>Ready to set your goal?</h1>
              <p>
                <strong>{company ? p.profile.name?.value?.trim() || title : title}</strong> is ready. {IS_MOCK ? "Ikigai" : "Your Chief"} will help you
                turn a goal into a plan for your team.
              </p>
              <Button asChild className="primary">
                <a href={target} data-rr-open="project">
                  {IS_MOCK ? "Meet Ikigai" : "Meet your Chief"} <ArrowRight />
                </a>
              </Button>
            </section>
          ) : null
        ) : step === 1 ? (
          <Review
            p={p}
            update={update}
            conflicts={conflicts}
            company={!!company}
            kicker={company ? org.name : `${org.name} · ${title}`}
            notices={
              <>
                {!company && <details className="my-3 rounded-xl border bg-card p-4">
                  <summary className="cursor-pointer font-medium">Review project brief</summary>
                  {Object.keys(suggestions).length > 0 && <Button type="button" className="my-2" variant="outline"
                    onClick={() => patch({ brief: { ...suggestions, ...p.brief } })}>
                    Fill missing fields from sources
                  </Button>}
                  {briefInputs(true)}
                </details>}
                {!!failed.length && (
                  <p className="warning" role="alert">
                    Couldn’t read {failed.join(", ")}. Check your sources or continue with the available information.{" "}
                    <button
                      type="button"
                      className="underline"
                      disabled={!!busy}
                      onClick={() => void review(true)}
                    >
                      Retry sources
                    </button>
                  </p>
                )}
                {!!notice && (
                  <p className="warning" role="alert">
                    {notice}
                  </p>
                )}
              </>
            }
          />
        ) : (
          <section className={withBrand ? "split source-split" : "project-quick-start"}>
            <form
              className="copy source-form arrival"
              onSubmit={(e) => {
                e.preventDefault()
                if (withBrand) void review()
                else void finish(true)
              }}
            >
              {withBrand ? <>
                <span className="intake-kicker truncate">{company ? org.name : "New project"}</span>
                <h1>
                  {mode === "Sources"
                    ? company ? "Let’s get to know your brand." : "Start with a link."
                    : mode === "From scratch"
                      ? "Tell us about your brand."
                      : "Let’s set up your brand."}
                </h1>
                <p className="lede">
                  {mode === "Sources"
                    ? "Share your website, social page or brand guide. We’ll pull together your colours, voice and imagery for you to review."
                    : mode === "From scratch"
                      ? "One sentence about what you offer and who it’s for is enough to start."
                      : "Give your team a starting point. Review the Brand Kit before anyone uses it."}
                </p>
              </> : <>
                <h1>{resumeKey ? "Continue your project" : "New project"}</h1>
                <p className="lede">Start with a name. Add context now or update your Project Overview later.</p>
              </>}
              {!company && <label className="source-field">
                Project name
                <Input
                  ref={nameInput}
                  className="h-11"
                  required
                  placeholder="e.g. Book launch"
                  maxLength={90}
                  disabled={titleLocked || !!busy}
                  value={p.name}
                  onChange={(e) => {
                    if (!titleLocked) patch({ name: e.target.value })
                  }}
                />
              </label>}
              {!company && (!withBrand ? briefInputs() : <details className="my-3">
                <summary className="cursor-pointer text-sm font-medium">Project brief</summary>{briefInputs()}
              </details>)}
              {withBrand && <>
                <div className="mode-tabs">
                  {modes.filter(m=>!company || m!=="Import from project").map((m) => (
                    <Button
                      key={m}
                      type="button"
                      size="sm"
                      variant={m === mode ? "default" : "outline"}
                      aria-pressed={m === mode}
                      onClick={() => {
                        if (m !== mode) patch({ profile: {}, gallery: undefined, font: undefined, analyzedUrls: undefined })
                        setMode(m)
                        setError("")
                      }}
                    >
                      {m === "From scratch" ? "Write a brief" : m === "Sources" ? "Link or PDF" : m}
                    </Button>
                  ))}
                </div>
                {mode === "Sources" ? (
                  <>
                    <div className="source-group">
                      <div className="source-group-head">
                        <span>Website or social page</span>
                      </div>
                      {p.urls.map((u, i) => (
                        <div className="url-row" key={i}>
                          <Input
                            className="h-11"
                            aria-label={"URL " + (i + 1)}
                            value={u}
                            placeholder="example.com"
                            onChange={(e) => patch({ urls: p.urls.map((s, j) => (j === i ? e.target.value : s)) })}
                          />
                          {p.urls.length > 1 && (
                            <button
                              type="button"
                              aria-label="Remove link"
                              onClick={() => patch({ urls: p.urls.filter((_, j) => j !== i) })}
                            >
                              <X size={17} />
                            </button>
                          )}
                        </div>
                      ))}
                      {p.urls.length < 5 && (
                        <button
                          type="button"
                          className="add-link"
                          onClick={() => patch({ urls: [...p.urls, ""] })}
                        >
                          <Plus size={15} /> Add link
                        </button>
                      )}
                    </div>
                    <PdfSources files={pdfs} onChange={setPdfs} onError={setError} />
                  </>
                ) : mode === "From scratch" ? (
                  <label className="source-field">
                    What do you offer?
                    <textarea
                      rows={4}
                      maxLength={2500}
                      value={p.notes}
                      onChange={(e) => patch({ notes: e.target.value })}
                      placeholder="Describe your products and customers"
                    />
                  </label>
                ) : (
                  <label className="source-field">
                    Copy a Brand Kit to edit
                    <select
                      value={source}
                      onChange={(e) => {
                        if (e.target.value !== source) patch({ profile: {} })
                        setSource(e.target.value)
                      }}
                    >
                      <option value="">Choose a project</option>
                      {org.projects.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </>}
              {alert}
              <Button className="primary source-submit" type="submit" disabled={!title || !!busy}>
                {!withBrand ? operation || "Start fresh" : company ? "Preview my Brand Kit" : "Review Brand Kit"} <ArrowRight />
              </Button>
              {!withBrand ? (
                <button type="button" className="project-add-brand" disabled={!!busy} onClick={() => {
                  setWithBrand(true)
                  setError("")
                  setFailedFinish(null)
                }}>
                  <Palette size={19} />
                  <span>Set up a Brand Kit</span>
                  <ChevronRight size={16} />
                </button>
              ) : company ? <p className="text-sm text-stone-600">Working on a client brand? Choose “Finish later” and create a project for them.</p> : <button
                type="button"
                className="skip-link"
                disabled={!title || !!busy}
                onClick={() => void finish(true)}
              >
                Skip Brand Kit for now
              </button>}
            </form>
            {withBrand && <Showcase />}
          </section>
        )}
      </main>
    </div>
  )
}
