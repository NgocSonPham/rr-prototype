"use client"

import { LoadingState } from "../../ui/loading-state"
import * as React from "react"
import { PanelRightCloseIcon, XIcon } from "lucide-react"
import { ResizeHandle } from "@/components/ui/resizable"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import type { QaScope, QaVersion } from "@/lib/website-agent/qa/types"
import { PracticeChat } from "./practice-chat"
import { websiteHash } from "./routes"
import { TRY_PANEL, clampTryWidth, type TrySession } from "./try-session"

const wideScreen = "(min-width: 1280px)"

function subscribeWide(listener: () => void) {
  const query = window.matchMedia(wideScreen)
  query.addEventListener("change", listener)
  return () => query.removeEventListener("change", listener)
}

export function useWideTryPanel() {
  return React.useSyncExternalStore(subscribeWide, () => window.matchMedia(wideScreen).matches, () => false)
}

function subscribeViewport(listener: () => void) {
  window.addEventListener("resize", listener)
  return () => window.removeEventListener("resize", listener)
}

export function useViewportWidth() {
  return React.useSyncExternalStore(subscribeViewport, () => window.innerWidth, () => 1440)
}

export type TryLocale = "en" | "vi"

/** The practice chat's name, and what its opener (tab-row button or rail) says. */
export const TRY_CHAT = { label: "Practice chat", open: "Open practice chat", hide: "Hide chat" } as const

const extras = {
  en: {
    testing: "Testing:",
    draft: "Draft (unpublished changes)",
    draftShort: "Draft",
    live: "Live",
    noVersions: "No versions are available to test yet.",
    loadingVersions: "Loading versions…",
    language: "Preview language",
  },
  vi: {
    testing: "Đang thử:",
    draft: "Bản nháp (chưa xuất bản)",
    draftShort: "Bản nháp",
    live: "Đang chạy",
    noVersions: "Chưa có phiên bản để thử.",
    loadingVersions: "Đang tải phiên bản…",
    language: "Ngôn ngữ xem trước",
  },
} as const

/** The version in plain words: "Draft (unpublished changes)" or "Live v3". */
export function tryVersionName(version: Pick<QaVersion, "target" | "number">, locale: TryLocale = "en") {
  return version.target === "draft" ? extras[locale].draft : `${extras[locale].live} v${version.number}`
}

/** The same in a word or two, for the compact version picker: "Draft" or "Live v3". */
function shortVersionName(version: Pick<QaVersion, "target" | "number">, locale: TryLocale) {
  return version.target === "draft" ? extras[locale].draftShort : `${extras[locale].live} v${version.number}`
}

export function LiveTryPanel({ session, scope, name, wide, open, width, focusOnOpen, onHide, onSaved, locale, onLocale }: {
  session: TrySession
  scope?: QaScope
  name: string
  wide: boolean
  open: boolean
  width: number
  focusOnOpen: boolean
  onHide: () => void
  onSaved: (id: string) => void
  locale: TryLocale
  onLocale: (locale: TryLocale) => void
}) {
  const { catalog, selection, lookupError } = session
  const versionControl = React.useRef<HTMLSelectElement>(null)
  const hideControl = React.useRef<HTMLButtonElement>(null)
  const x = extras[locale]
  const noVersions = !!catalog && !catalog.versions.live && !catalog.versions.draft
  const loading = !!scope && !noVersions && !lookupError && (!catalog || !selection)
  const target = selection?.target
  const current = target ? catalog?.versions[target] : undefined
  const ready = !!scope && !!target && !!current && !lookupError && !!catalog?.canWrite

  if (!open) return null

  const panel = (
    <aside id="try-panel" aria-label="Try the agent" style={wide ? { width } : undefined}
      className="flex h-full min-h-0 w-full min-w-0 shrink-0 flex-col bg-card xl:border-l"
      onKeyDown={(event) => {
        if (wide && event.key === "Escape" && !event.defaultPrevented) {
          event.preventDefault()
          onHide()
        }
      }}>
      {/* One compact row: the name, which version answers, the language and the hide button. */}
      <div className="flex h-12 shrink-0 items-center gap-1.5 border-b pr-1.5 pl-3.5">
        <h2 title={`${TRY_CHAT.label}: ${name}`} className="m-0 min-w-0 flex-1 truncate text-[14px] font-semibold">{TRY_CHAT.label}</h2>
        <select id="try-version" ref={versionControl} aria-label="Version to test"
          title={current ? `${x.testing} ${tryVersionName(current, locale)}` : undefined} value={target ?? ""}
          disabled={!!lookupError || !catalog || noVersions}
          onChange={(event) => {
            const value = event.target.value
            const candidate = value === "live" || value === "draft" ? catalog?.versions[value] : null
            if (candidate) session.requestSelection(candidate)
          }}
          className="h-8 max-w-[140px] min-w-0 shrink truncate rounded-lg border bg-card pr-1 pl-2 text-[12.5px] font-medium hover:border-border-strong disabled:opacity-60">
          {!selection && <option value="" disabled>{loading ? x.loadingVersions : x.noVersions}</option>}
          {catalog?.versions.draft && <option value="draft">{shortVersionName(catalog.versions.draft, locale)}</option>}
          {catalog?.versions.live && <option value="live">{shortVersionName(catalog.versions.live, locale)}</option>}
        </select>
        <select aria-label={x.language} title={x.language} value={locale} onChange={(event) => onLocale(event.target.value === "vi" ? "vi" : "en")}
          className="h-8 shrink-0 rounded-lg border bg-card pr-0.5 pl-1.5 text-[12.5px] font-medium hover:border-border-strong">
          <option value="en">EN</option>
          <option value="vi">VI</option>
        </select>
        <button ref={hideControl} type="button" onClick={onHide} title={TRY_CHAT.hide} aria-label={TRY_CHAT.hide} aria-controls="try-panel"
          className="grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary">
          {wide ? <PanelRightCloseIcon className="size-4" aria-hidden /> : <XIcon className="size-4" aria-hidden />}
        </button>
      </div>

      {ready && scope && target ? (
        <PracticeChat scope={scope} version={target} locale={locale} autoFocus={focusOnOpen}
          onSaved={(id) => { onHide(); onSaved(id) }} className="flex-1" />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto bg-background p-3.5">
          {!scope && <p className="text-[13px] text-muted-foreground">Add your website address to try the assistant. <a className="text-primary underline" href={websiteHash("sites")} onClick={onHide}>Add website</a></p>}
          {loading && <LoadingState label={x.loadingVersions} size="compact" />}
          {noVersions && !lookupError && <p role="status" className="text-[13px] text-muted-foreground">{x.noVersions}</p>}
          {catalog && !catalog.canWrite && <p role="status" className="text-[13px] text-muted-foreground">Your project role can view saved QA runs. Try is read-only.</p>}
          {lookupError && <p role="alert" className="text-[13px] text-destructive">{lookupError} <button type="button" className="underline" onClick={session.retryVersions}>Retry</button></p>}
        </div>
      )}
    </aside>
  )

  if (wide) return panel
  return (
    <Sheet open={open} onOpenChange={(value) => { if (!value) onHide() }}>
      <SheetContent showCloseButton={false} className="w-full gap-0 sm:max-w-[372px] motion-reduce:animate-none" onOpenAutoFocus={(event) => {
        event.preventDefault()
        hideControl.current?.focus()
      }}>
        <SheetTitle className="sr-only">Try the agent</SheetTitle>
        <SheetDescription className="sr-only">Select a version and test it in a private chat. Nothing here reaches the visitor inbox.</SheetDescription>
        {panel}
      </SheetContent>
    </Sheet>
  )
}

/** The handle between the page and the practice chat: the shared resize handle, desktop only. */
export function TrySeparator({ width, available, onChange, onReset, label }: {
  width: number
  available: number
  onChange: (width: number, persist: boolean) => void
  onReset: () => void
  label: string
}) {
  return (
    <ResizeHandle value={width} min={TRY_PANEL.min} max={clampTryWidth(TRY_PANEL.max, available)} direction={-1}
      onChange={onChange} onReset={onReset} label={label} className="hidden xl:flex" />
  )
}
