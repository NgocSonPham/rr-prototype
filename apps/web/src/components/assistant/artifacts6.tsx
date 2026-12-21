"use client"

import { LoadingState } from "../ui/loading-state"
import {
  ArrowLeft,
  BookOpen,
  Check,
  Download,
  Eye,
  FileCode2,
  FileImage,
  FileText,
  Maximize2,
  MessageSquareQuote,
  Paperclip,
  Pencil,
  Save,
  SunMedium,
  Trash2,
} from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"
import { ChatImageViewer, ChatInlineConfirm } from "../chat"
import { CompanyMark } from "../shell/company-mark"
import { SelectMenu } from "@/components/ui/select-menu"
import { demoBlob } from "@/lib/rr06-files/demo-files"
import { DEMO_PAGE } from "@/lib/mock/demo-assistant"
import { IS_MOCK } from "@/lib/data/client"
import { assistantFiles } from "@/lib/rr06-files/client"
import type { FileList, FileRef, FileVersion } from "@/lib/rr06-files/types"
import { upsertExternalContentOutput } from "../../lib/content-os"
import { RichText } from "./rich6"

type Load = { rev: string; loading: boolean; error?: string; url?: string; text?: string }

const TEXT = (v: FileVersion) => v.mime.startsWith("text/") || /\.(md|markdown|txt|html?|csv|json)$/i.test(v.name)
const MD = (v: FileVersion) => v.mime.includes("markdown") || /\.(md|markdown)$/i.test(v.name)
const HTML = (v: FileVersion) => v.mime === "text/html" || /\.html?$/i.test(v.name)
const IMAGE = (v: FileVersion) => v.mime.startsWith("image/")

function human(n: number) {
  const u = ["B", "KB", "MB", "GB"]
  let i = 0
  let x = Number.isFinite(n) && n > 0 ? n : 0
  while (x >= 1024 && i < u.length - 1) {
    x /= 1024
    i += 1
  }
  return `${x < 10 && i > 0 ? x.toFixed(1) : Math.round(x)} ${u[i]}`
}

function safeUrl(raw: string) {
  const s = raw.trim()
  if (!s || s !== raw || /^[a-z][a-z0-9+.-]*:/i.test(s) || s.startsWith("//") || s.includes("\\")) {
    throw new Error("The file link is not a safe same-origin relative URL.")
  }
  const u = new URL(s, window.location.href)
  if (u.origin !== window.location.origin) throw new Error("The file link leaves this site.")
  return u.href
}

const OK = new Set(
  "P DIV SPAN BR HR H1 H2 H3 H4 H5 H6 UL OL LI BLOCKQUOTE PRE CODE STRONG EM B I U S DEL INS SUB SUP MARK SMALL TABLE THEAD TBODY TFOOT TR TH TD CAPTION DL DT DD FIGURE FIGCAPTION SECTION ARTICLE HEADER FOOTER MAIN ASIDE".split(
    " ",
  ),
)
const SELF = new Set(["BR", "HR"])
const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c] ?? c)

function clean(n: ChildNode): string {
  if (n.nodeType === 3) return esc(n.nodeValue ?? "")
  if (n.nodeType !== 1) return ""
  const el = n as Element
  const tag = el.tagName.toUpperCase()
  if (!OK.has(tag)) return ""
  const inner = Array.from(el.childNodes).map(clean).join("")
  return SELF.has(tag) ? `<${tag}>` : `<${tag}>${inner}</${tag}>`
}

function sanitizeRawHtml(raw: string): string {
  const inertDoc = document.implementation.createHTMLDocument("")
  const template = inertDoc.createElement("template")
  template.innerHTML = raw
  return Array.from(template.content.childNodes).map(clean).join("")
}

export type ArtifactBrandContext = {
  name?: string
  logoUrl?: string | null
  color?: string | null
  coverUrl?: string | null
  eyebrow?: string
}

function artifactDocLabel(filename: string): string {
  const base = filename
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/[-_]+/g, " ")
    .trim()
  return base || "Document"
}

function htmlDoc(raw: string, brandColor?: string | null) {
  // Only the immutable, bundled landing page gets its original stylesheet.
  if (IS_MOCK && raw === DEMO_PAGE) return raw.replace("<head>", `<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src ${window.location.origin}">`)
  const body = sanitizeRawHtml(raw)
  const accent =
    brandColor && /^#[0-9a-f]{3,8}$/i.test(brandColor.trim()) ? brandColor.trim() : "#1b2a4a"
  const csp =
    "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src 'none'; font-src 'none'; connect-src 'none'; media-src 'none'; object-src 'none'; frame-src 'none'; worker-src 'none'; form-action 'none'; base-uri 'none'"
  const css = [
    "*{box-sizing:border-box}",
    "body{margin:0;font:15px/1.62 -apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,sans-serif;color:#172c47;background:#fff;overflow-wrap:anywhere}",
    "header,section,article,main,footer{padding:28px 32px}",
    `header{color:#fff;background:linear-gradient(145deg,${accent},#306b90)}`,
    "header p{color:rgba(255,255,255,.88);font-size:16px;margin:0}",
    "h1{font-size:clamp(26px,5vw,42px);line-height:1.1;letter-spacing:-.04em;margin:12px 0 10px}",
    "h2{font-size:20px;line-height:1.25;letter-spacing:-.025em;color:#1b2a4a;margin:20px 0 8px}",
    "h3{font-size:16px;color:#1b2a4a;margin:16px 0 6px}",
    "small{display:inline-block;font-size:11px;font-weight:600;letter-spacing:.15em;text-transform:uppercase;opacity:.85}",
    "strong{color:#276486}",
    "header strong{color:#fff}",
    "p{margin:0 0 12px}",
    "hr{border:0;border-top:1px solid #e6e8ed;margin:20px 0}",
    "table{width:100%;border-collapse:collapse;margin:14px 0;font-size:13.5px}",
    "th,td{text-align:left;padding:10px 12px 10px 0;border-bottom:1px solid #eceff4}",
    "th{font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#5b6b82}",
    "pre{white-space:pre-wrap;background:#f6f8fb;padding:12px 14px;border-radius:8px;font-size:12.5px}",
  ].join("")
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><style>${css}</style></head><body>${body}</body></html>`
}

function ArtifactIcon({ file }: { file: FileVersion }) {
  if (IMAGE(file)) return <FileImage size={15} className="shrink-0 text-[var(--chat-accent)]" aria-hidden="true" />
  if (HTML(file)) return <FileCode2 size={15} className="shrink-0 text-[var(--chat-accent)]" aria-hidden="true" />
  return <FileText size={15} className="shrink-0 text-[var(--chat-accent)]" aria-hidden="true" />
}

export const artifactHeaderClass = "flex h-11 shrink-0 items-center justify-between gap-2 border-b border-[var(--chat-border)] bg-[var(--chat-surface-subtle)]/50 px-2.5"

export function Artifacts({
  api,
  files,
  select,
  refresh,
  initial,
  selected: controlledSelected,
  onSelectRevision,
  brand,
}: {
  api: ReturnType<typeof assistantFiles>
  files: FileList
  select: (ref: FileRef) => void
  refresh: () => void
  initial?: string
  selected?: string
  onSelectRevision?: (revision: string) => void
  brand?: ArtifactBrandContext
}) {
  const [uncontrolledRev, setUncontrolledRev] = useState(() => initial ?? "")
  const rev = onSelectRevision ? (controlledSelected ?? "") : uncontrolledRev
  const setRev = (next: string) => {
    if (onSelectRevision) onSelectRevision(next)
    else setUncontrolledRev(next)
  }

  const v = rev ? (files.versions.find((x) => x.revision === rev) ?? null) : null

  const live = useRef<FileVersion | null>(null)
  useEffect(() => {
    live.current = v
  }, [v])

  const [load, setLoad] = useState<Load>({ rev: "", loading: false })
  const [attempt, setAttempt] = useState(0)
  const [draft, setDraft] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState("")
  const [canRetry, setCanRetry] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [viewerMode, setViewerMode] = useState<"view" | "annotate" | null>(null)
  const [attachedFlash, setAttachedFlash] = useState(false)
  const [libraryFlash, setLibraryFlash] = useState(false)
  const [bright, setBright] = useState(100)
  const [failedCoverUrl, setFailedCoverUrl] = useState<string | null>(null)
  const seq = useRef(0)
  const savingRef = useRef(false)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const retry = useRef<(() => void) | null>(null)
  const revision = v?.revision ?? ""

  useEffect(() => {
    let activeFlag = true
    queueMicrotask(() => {
      if (!activeFlag) return
      setDraft(null)
      setBright(100)
      setSaveError("")
      setCanRetry(false)
      setConfirmRemove(false)
      setViewerMode(null)
      setAttachedFlash(false)
      setLibraryFlash(false)
      retry.current = null
    })
    return () => {
      activeFlag = false
    }
  }, [revision])

  type Mode = "preview" | "edit"
  const [mode, setMode] = useState<Mode>("preview")

  useEffect(() => {
    if (!v) return
    const id = ++seq.current
    const ac = new AbortController()
    let made = ""
    queueMicrotask(() => {
      if (!ac.signal.aborted) setLoad({ rev: revision, loading: true })
    })
    ;(async () => {
      try {
        const raw = await api.link(revision)
        if (id !== seq.current || ac.signal.aborted) return
        const local = IS_MOCK && demoBlob(raw.url)
        const res = local ? new Response(local) : await fetch(safeUrl(raw.url), {
          signal: ac.signal,
          credentials: "omit",
          mode: "same-origin",
          redirect: "error",
          referrerPolicy: "no-referrer",
        })
        if (!res.ok) throw new Error(`Could not load file (HTTP ${res.status}).`)
        const blob = await res.blob()
        if (id !== seq.current || ac.signal.aborted) return
        made = URL.createObjectURL(blob)
        if (TEXT(v)) {
          const text = await blob.text()
          if (id !== seq.current || ac.signal.aborted) return
          setLoad({ rev: revision, loading: false, url: made, text })
        } else {
          setLoad({ rev: revision, loading: false, url: made })
        }
      } catch (e) {
        if (id !== seq.current || ac.signal.aborted) return
        setLoad({
          rev: revision,
          loading: false,
          error: e instanceof Error && e.message ? e.message : "Could not load file. Try again.",
        })
      }
    })()
    return () => {
      ac.abort()
      if (made) URL.revokeObjectURL(made)
    }
  }, [api, revision, attempt, v])

  const active = !!v && load.rev === revision
  const loading = !!v && (!active || load.loading)
  const textValue = active && load.text != null ? (draft ?? load.text) : ""
  const changed = active && load.text != null && draft !== null && draft !== load.text
  const unchanged = active && load.text != null && (draft ?? load.text) === load.text
  const safeHtml = useMemo(
    () => (v && HTML(v) && active && load.text != null ? htmlDoc(textValue, brand?.color) : ""),
    [v, active, load.text, textValue, brand?.color],
  )

  const save = async (
    target: FileVersion,
    make: () => Promise<File> | File,
    id: string = crypto.randomUUID(),
  ): Promise<void> => {
    if (target.source !== "output" || savingRef.current) return
    savingRef.current = true
    setSaving(true)
    setSaveError("")
    setCanRetry(false)
    retry.current = null
    try {
      const saved = await api.save(await make(), id, target.message!, target.revision)
      refresh()
      setRev(saved.revision)
      if (live.current?.revision === target.revision) {
        setDraft(null)
        setBright(100)
      }
    } catch (e) {
      if (live.current?.revision === target.revision) {
        retry.current = () => {
          void save(target, make, id)
        }
        setCanRetry(true)
        setSaveError(e instanceof Error && e.message ? e.message : "Could not save a new version. Try again.")
      }
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const saveText = (target: FileVersion) => {
    if (draft === null || draft === load.text) return
    const text = draft
    void save(target, () => new File([text], target.name, { type: target.mime }))
  }

  const saveImage = (target: FileVersion) => {
    const src = load.url
    if (!src) return
    void save(target, async () => {
      const img = new Image()
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve()
        img.onerror = () => reject(new Error("Could not read this image."))
        img.src = src
      })
      const canvas = document.createElement("canvas")
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      const ctx = canvas.getContext("2d")
      if (!ctx || !canvas.width || !canvas.height) throw new Error("Could not prepare the image for editing.")
      ctx.filter = `brightness(${bright}%)`
      ctx.drawImage(img, 0, 0)
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("Could not encode the edited image."))),
          target.mime || "image/png",
        ),
      )
      return new File([blob], target.name, { type: target.mime })
    })
  }

  const comment = () => {
    const t = taRef.current
    if (!v || !t || !unchanged || load.text == null) return
    const start = t.selectionStart
    const end = t.selectionEnd
    if (end <= start) return
    const text = load.text.slice(start, end)
    if (!text || t.value.slice(start, end) !== text) return
    select({ revision: v.revision, quote: { start, end, text } })
  }

  const saveToLibrary = (target: FileVersion) => {
    const seg =
      typeof window !== "undefined"
        ? window.location.pathname.split("/").filter(Boolean)[0] || "workoptional"
        : "workoptional"
    const orgSlug = seg === "app" || seg === "sign-in" ? "workoptional" : seg
    const now = new Date().toISOString()
    const rawCopy = (draft ?? load.text ?? "").trim()
    upsertExternalContentOutput(orgSlug, {
      id: `cnt-chat-${target.revision}`,
      orgSlug,
      projectId: null,
      projectName: brand?.name || "WorkOptional",
      campaignId: null,
      campaignName: null,
      platform: "linkedin",
      format: IMAGE(target) ? "Visual Post" : "Chat Artifact",
      title: artifactDocLabel(target.name),
      copy: rawCopy || `Saved from Ikigai artifact ${target.name}.`,
      mediaUrl: IMAGE(target) ? (load.url ?? null) : null,
      originType: "chat",
      originLabel: "Ikigai Chat",
      originHref: typeof window !== "undefined" ? window.location.pathname + window.location.search : null,
      author: "Ikigai",
      approvalStatus: "draft",
      releaseStatus: "unscheduled",
      scheduledDate: null,
      scheduledTime: null,
      liveUrl: null,
      metrics: null,
      createdAt: now,
      updatedAt: now,
    })
    setLibraryFlash(true)
    window.setTimeout(() => setLibraryFlash(false), 1800)
  }

  const attachOriginal = (target: FileVersion) => {
    select({ revision: target.revision })
    setAttachedFlash(true)
    window.setTimeout(() => setAttachedFlash(false), 1400)
  }

  const versionOptions = v
    ? files.versions
        .filter((x) => x.file === v.file)
        .map((x) => ({ value: x.revision, label: `v${x.version}` }))
    : []

  const hasFiles = files.outputs.length > 0 || files.inputs.length > 0
  const sourceLabel = v ? (v.source === "input" ? "Uploaded" : "Artifact") : ""
  const isImage = Boolean(v && IMAGE(v) && load.url)
  const iconBtnClass =
    "inline-flex size-[30px] items-center justify-center rounded-lg border-0 bg-transparent text-[var(--chat-muted)] transition hover:bg-[var(--chat-surface-subtle)] hover:text-[var(--chat-ink)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-accent)]"

  if (!v) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3.5" data-view="list">
        {!hasFiles ? (
          <p className="m-0 rounded-xl border border-dashed border-[var(--chat-border)] px-4 py-8 text-center text-[13px] text-[var(--chat-muted)]">
            No files in this thread yet.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {files.outputs.length > 0 && (
              <section aria-label="Artifacts" className="flex flex-col gap-1">
                <h3 className="m-0 px-1 text-[11px] font-semibold tracking-wide text-[var(--chat-faint)] uppercase">
                  Artifacts
                </h3>
                <ul className="m-0 flex list-none flex-col gap-1 p-0">
                  {files.outputs.map((o) => (
                    <li key={o.revision}>
                      <button
                        type="button"
                        onClick={() => setRev(o.revision)}
                        className="flex w-full items-center gap-2 rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)] px-3 py-2 text-left text-[13px] text-[var(--chat-ink)] transition hover:border-[var(--chat-border-strong)] hover:bg-[var(--chat-surface-subtle)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-accent)]"
                      >
                        <ArtifactIcon file={o} />
                        <span className="min-w-0 flex-1 truncate font-medium">{o.name}</span>
                        {o.version > 1 && (
                          <span className="shrink-0 rounded bg-[var(--chat-surface-subtle)] px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--chat-muted)]">
                            v{o.version}
                          </span>
                        )}
                        <span className="shrink-0 text-[11px] text-[var(--chat-muted)] tabular-nums">
                          {human(o.size)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {files.inputs.length > 0 && (
              <section aria-label="Uploads" className="flex flex-col gap-1">
                <h3 className="m-0 px-1 text-[11px] font-semibold tracking-wide text-[var(--chat-faint)] uppercase">
                  Uploads
                </h3>
                <ul className="m-0 flex list-none flex-col gap-1 p-0">
                  {files.inputs.map((item) => (
                    <li key={item.revision}>
                      <button
                        type="button"
                        onClick={() => setRev(item.revision)}
                        className="flex w-full items-center gap-2 rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)] px-3 py-2 text-left text-[13px] text-[var(--chat-ink)] transition hover:border-[var(--chat-border-strong)] hover:bg-[var(--chat-surface-subtle)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-accent)]"
                      >
                        <ArtifactIcon file={item} />
                        <span className="min-w-0 flex-1 truncate font-medium">{item.name}</span>
                        <span className="shrink-0 text-[11px] text-[var(--chat-muted)] tabular-nums">
                          {human(item.size)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>
    )
  }

  return (
    <section
      aria-label="File preview"
      data-view="focused"
      className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[var(--chat-surface)]"
    >
      <header className={artifactHeaderClass}>
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <button
            type="button"
            aria-label="All files"
            title="All files"
            onClick={() => setRev("")}
            className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-md text-[var(--chat-muted)] transition hover:bg-[var(--chat-surface)] hover:text-[var(--chat-ink)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-accent)]"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span className="sr-only">All files</span>
          </button>
          <h3 className="m-0 min-w-0 truncate text-[13px] font-semibold text-[var(--chat-ink)]" title={v.name}>
            {v.name}
          </h3>
          <span
            data-testid="artifact-meta-pill"
            className="shrink-0 rounded-full bg-[var(--chat-surface)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--chat-muted)] tabular-nums ring-1 ring-[var(--chat-border)]"
          >
            {versionOptions.length <= 1 && v.source === "output" ? `v${v.version} · ` : ""}
            {human(v.size)}
            {` · ${sourceLabel}`}
          </span>
        </div>

        {confirmRemove ? (
          <ChatInlineConfirm
            label="Remove?"
            confirmLabel="Remove"
            cancelLabel="Cancel"
            onCancel={() => setConfirmRemove(false)}
            onConfirm={async () => {
              setConfirmRemove(false)
              try {
                await api.remove(v.file)
                setRev("")
                refresh()
              } catch (e) {
                setSaveError(e instanceof Error ? e.message : "Remove failed")
              }
            }}
          />
        ) : (
          <div className="flex shrink-0 items-center gap-0.5" role="toolbar" aria-label="File actions">
            {versionOptions.length > 1 && (
              <SelectMenu
                label="Version"
                value={v.revision}
                options={versionOptions}
                onChange={(nextRev) => setRev(nextRev)}
                search={false}
                className="mr-1 w-auto min-w-[64px]"
              />
            )}
            {isImage && (
              <>
                <button
                  type="button"
                  className={iconBtnClass}
                  aria-label="Annotate image"
                  title="Annotate & attach to chat"
                  onClick={() => setViewerMode("annotate")}
                >
                  <Pencil size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={iconBtnClass}
                  aria-label="View fullscreen"
                  title="View fullscreen"
                  onClick={() => setViewerMode("view")}
                >
                  <Maximize2 size={14} aria-hidden="true" />
                </button>
              </>
            )}
            <button
              type="button"
              className={iconBtnClass}
              data-testid="artifact-save-to-library-btn"
              aria-label="Save to Content Library"
              title={libraryFlash ? "Saved to Content Library" : "Save to Content Library"}
              onClick={() => saveToLibrary(v)}
            >
              {libraryFlash ? (
                <Check size={14} className="text-emerald-600" aria-hidden="true" />
              ) : (
                <BookOpen size={14} aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              className={iconBtnClass}
              aria-label="Attach to chat"
              title={attachedFlash ? "Attached to composer" : "Attach to chat"}
              onClick={() => attachOriginal(v)}
            >
              {attachedFlash ? (
                <Check size={14} className="text-[var(--chat-accent)]" aria-hidden="true" />
              ) : (
                <Paperclip size={14} aria-hidden="true" />
              )}
            </button>
            {load.url && (
              <a
                href={load.url}
                download={v.name}
                className={`${iconBtnClass} no-underline`}
                aria-label="Download file"
                title="Download"
              >
                <Download size={14} aria-hidden="true" />
              </a>
            )}
            <button
              type="button"
              className={`${iconBtnClass} hover:bg-[var(--chat-danger-soft)] hover:text-[var(--chat-danger)]`}
              aria-label="Remove file"
              title="Remove file"
              onClick={() => setConfirmRemove(true)}
            >
              <Trash2 size={14} aria-hidden="true" />
            </button>
          </div>
        )}
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {loading ? (
          <LoadingState label="Loading file" size="compact" />
        ) : !active || load.error ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 rounded-xl bg-[var(--chat-danger-soft)] px-3 py-2.5 text-[12.5px] text-[var(--chat-danger)]"
          >
            <span>{active && load.error ? load.error : "Could not load file."}</span>
            <button
              type="button"
              onClick={() => setAttempt((n) => n + 1)}
              className="rounded-lg bg-[var(--chat-surface)] px-2.5 py-1 text-[12px] font-semibold text-[var(--chat-danger)]"
            >
              Retry
            </button>
          </div>
        ) : (
          <>
            {saveError && (
              <div
                role="alert"
                className="flex items-center justify-between gap-2 rounded-xl bg-[var(--chat-danger-soft)] px-3 py-2 text-[12.5px] text-[var(--chat-danger)]"
              >
                <span>{saveError}</span>
                {canRetry && (
                  <button
                    type="button"
                    onClick={() => retry.current?.()}
                    disabled={saving}
                    className="rounded-lg bg-[var(--chat-surface)] px-2.5 py-1 text-[12px] font-semibold text-[var(--chat-danger)] disabled:opacity-50"
                  >
                    Retry
                  </button>
                )}
              </div>
            )}

            {isImage && load.url ? (
              <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-3">
                <button
                  type="button"
                  id="imagePreview"
                  aria-label={`View ${v.name} fullscreen`}
                  title="Click to view fullscreen"
                  onClick={() => setViewerMode("view")}
                  className="group relative block w-full cursor-zoom-in overflow-hidden rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface-subtle)] p-0 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-accent)]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={load.url}
                    alt={v.name}
                    className="block max-h-[60vh] w-full object-contain transition-transform duration-200 group-hover:scale-[1.01]"
                    style={{
                      filter: v.source === "output" ? `brightness(${bright}%)` : undefined,
                    }}
                  />
                  <span className="pointer-events-none absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-lg border border-[var(--chat-border)] bg-[var(--chat-surface)]/92 px-2 py-1 text-[11.5px] font-medium text-[var(--chat-ink)] opacity-0 shadow-xs backdrop-blur-xs transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                    <Maximize2 size={12} aria-hidden="true" />
                    <span>Fullscreen</span>
                  </span>
                </button>

                {viewerMode && (
                  <ChatImageViewer
                    key={`${v.revision}:${viewerMode}`}
                    open
                    initialMode={viewerMode}
                    src={load.url}
                    filename={v.name}
                    meta={`${human(v.size)} · ${sourceLabel}`}
                    imageFilter={v.source === "output" ? `brightness(${bright}%)` : undefined}
                    onClose={() => setViewerMode(null)}
                    onAttachOriginal={() => attachOriginal(v)}
                    onAttachPin={(pin) => {
                      select({ revision: v.revision, pin })
                    }}
                    onAttachAnnotatedFile={async (file) => {
                      const uploaded = await api.upload(file, crypto.randomUUID())
                      select({ revision: uploaded.revision })
                      refresh()
                    }}
                  />
                )}

                {v.source === "output" && (
                  <div className="flex flex-wrap items-center gap-2.5 rounded-xl bg-[var(--chat-surface-subtle)] px-3 py-2">
                    <label className="flex min-w-[160px] flex-1 items-center gap-2 text-[12px] font-medium text-[var(--chat-ink)]">
                      <SunMedium size={14} className="shrink-0 text-[var(--chat-muted)]" aria-hidden="true" />
                      <span>Brightness</span>
                      <input
                        type="range"
                        min={50}
                        max={150}
                        step={5}
                        value={bright}
                        onChange={(e) => {
                          setBright(Number(e.target.value))
                          setSaveError("")
                        }}
                        disabled={saving}
                        className="min-w-0 flex-1 accent-[var(--chat-accent)]"
                      />
                    </label>
                    <span className="text-[12px] font-semibold text-[var(--chat-muted)] tabular-nums">
                      {bright}%
                    </span>
                    <button
                      type="button"
                      onClick={() => saveImage(v)}
                      disabled={saving || bright === 100}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--chat-accent)] px-3 text-[12px] font-semibold text-white transition hover:bg-[var(--chat-accent-hover)] disabled:cursor-default disabled:opacity-45"
                    >
                      <Save size={13} aria-hidden="true" />
                      <span>{saving ? "Saving…" : "Save new version"}</span>
                    </button>
                  </div>
                )}
              </div>
            ) : TEXT(v) ? (
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="flex min-h-9 shrink-0 items-center justify-between gap-2 border-b border-[var(--chat-border)] bg-[var(--chat-surface-subtle)]/30 px-2.5 py-1">
                  <div
                    className="inline-flex shrink-0 rounded-lg bg-[var(--chat-surface-subtle)] p-0.5"
                    role="group"
                    aria-label="Artifact view mode"
                  >
                    <button
                      type="button"
                      aria-pressed={mode === "preview"}
                      onClick={() => setMode("preview")}
                      className={`inline-flex h-6 items-center gap-1 rounded-[6px] px-2 text-[11.5px] font-medium transition ${
                        mode === "preview"
                          ? "bg-[var(--chat-surface)] font-semibold text-[var(--chat-ink)] shadow-xs"
                          : "text-[var(--chat-muted)] hover:text-[var(--chat-ink)]"
                      }`}
                    >
                      <Eye size={12} aria-hidden="true" />
                      <span>Preview</span>
                    </button>
                    <button
                      type="button"
                      aria-pressed={mode === "edit"}
                      onClick={() => setMode("edit")}
                      className={`inline-flex h-6 items-center gap-1 rounded-[6px] px-2 text-[11.5px] font-medium transition ${
                        mode === "edit"
                          ? "bg-[var(--chat-surface)] font-semibold text-[var(--chat-ink)] shadow-xs"
                          : "text-[var(--chat-muted)] hover:text-[var(--chat-ink)]"
                      }`}
                    >
                      <Pencil size={12} aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={comment}
                      disabled={!unchanged}
                      title="Select text in Edit view, then click Comment to quote into composer"
                      className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--chat-border-strong)] bg-[var(--chat-surface)] px-2 text-[11.5px] font-medium whitespace-nowrap text-[var(--chat-ink)] transition hover:bg-[var(--chat-surface-subtle)] disabled:cursor-default disabled:opacity-45"
                    >
                      <MessageSquareQuote size={12} aria-hidden="true" />
                      <span>Comment</span>
                    </button>
                    {v.source === "output" && (mode === "edit" || changed) && (
                      <button
                        type="button"
                        onClick={() => saveText(v)}
                        disabled={saving || !changed}
                        className="inline-flex h-7 items-center gap-1 rounded-md bg-[var(--chat-accent)] px-2.5 text-[11.5px] font-semibold whitespace-nowrap text-white transition hover:bg-[var(--chat-accent-hover)] disabled:cursor-default disabled:opacity-45"
                      >
                        <Save size={12} aria-hidden="true" />
                        <span>{saving ? "Saving…" : `Save v${v.version + 1}`}</span>
                      </button>
                    )}
                  </div>
                </div>

                <textarea
                  hidden={mode === "preview" && (HTML(v) || MD(v))}
                  ref={taRef}
                  value={textValue}
                  readOnly={v.source !== "output"}
                  onChange={(e) => {
                    if (v.source === "output") {
                      setDraft(e.target.value)
                      setSaveError("")
                    }
                  }}
                  rows={16}
                  aria-label={`Source editor for ${v.name}`}
                  className="min-h-0 w-full flex-1 resize-none border-0 bg-[var(--chat-surface-subtle)]/35 p-3.5 font-mono text-[12.5px] leading-relaxed text-[var(--chat-ink)] outline-none focus:bg-[var(--chat-surface)]"
                />

                {mode === "preview" && MD(v) && (
                  <div className="rr-artifact-canvas min-h-0 flex-1 overflow-y-auto">
                    <article
                      data-testid="artifact-editorial-paper"
                      className="rr-artifact-paper"
                      style={
                        brand?.color
                          ? ({ "--artifact-brand": brand.color } as React.CSSProperties)
                          : undefined
                      }
                    >
                      {brand?.name && (
                        <div className="rr-artifact-cover">
                          {brand.coverUrl && failedCoverUrl !== brand.coverUrl ? (
                            <>
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={brand.coverUrl}
                                alt=""
                                className="rr-artifact-cover-img"
                                onError={() => setFailedCoverUrl(brand.coverUrl ?? null)}
                              />
                              <div className="rr-artifact-cover-veil" aria-hidden="true" />
                            </>
                          ) : (
                            <div className="rr-artifact-cover-fallback" aria-hidden="true" />
                          )}
                          <div className="rr-artifact-wordmark">
                            <CompanyMark
                              name={brand.name}
                              logoUrl={brand.logoUrl}
                              color={brand.color}
                              size="xs"
                            />
                            <span>{brand.name}</span>
                          </div>
                        </div>
                      )}
                      <div className="rr-artifact-content">
                        <div className="rr-artifact-micro">
                          {[brand?.eyebrow || "Editorial brief", artifactDocLabel(v.name)]
                            .filter(Boolean)
                            .join("  /  ")}
                        </div>
                        <RichText text={textValue} />
                        <footer className="rr-artifact-footer">
                          <span>{brand?.name ? `${brand.name} · Brand-aligned draft` : "Brand-aligned draft"}</span>
                          <span className="tabular-nums">
                            v{v.version} · {human(v.size)}
                          </span>
                        </footer>
                      </div>
                    </article>
                  </div>
                )}

                {mode === "preview" && HTML(v) && (
                  <div className="rr-artifact-canvas flex min-h-0 flex-1 flex-col overflow-y-auto">
                    <iframe
                      title={`Preview of ${v.name}`}
                      sandbox=""
                      srcDoc={safeHtml}
                      referrerPolicy="no-referrer"
                      className="min-h-[420px] w-full flex-1 border-0 bg-white"
                    />
                  </div>
                )}
              </div>
            ) : (
              <p className="m-0 py-4 text-center text-[13px] text-[var(--chat-muted)]">
                No preview available for this file type.
              </p>
            )}
          </>
        )}
      </div>
    </section>
  )
}
