"use client"

import * as React from "react"
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  CheckCircle2Icon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CopyIcon,
  CopyPlusIcon,
  EyeIcon,
  GlobeIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
  SlidersHorizontalIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react"
import { recallCompanyBrain } from "../../lib/company-brain"
import { cn } from "../../lib/utils"
import { useLiveCompanyBrain } from "../company-brain/company-brain-graph"
import { ListSearchInput, ListSelect } from "../shell/list-controls"
import { ResizableSplitPane } from "../shell/resizable-split-pane"
import { CocoWebsitePreview } from "./coco-website-preview"
import {
  areWebsiteProfilesEqual,
  BRAND_COLOR_SWATCHES,
  buildProfileEmbedSnippet,
  cloneWebsiteProfile,
  createCocoWebsite,
  deleteCocoWebsite,
  DISMISSAL_MEMORY_OPTIONS,
  duplicateCocoWebsite,
  GREETING_STAY_OPTIONS,
  matchPageGreeting,
  MAX_CHAT_LINKS,
  MAX_STARTER_QUESTIONS,
  normalizeDomain,
  PANEL_FONT_OPTIONS,
  PERSONALITY_PRESETS,
  PERSONALITY_SLIDER_META,
  REPLY_LANGUAGE_OPTIONS,
  saveCocoWebsite,
  toggleCocoWebsiteStatus,
  useCocoWebsites,
  validateWebsiteProfile,
  verifyCocoWebsiteDomain,
  type CocoPanelFont,
  type CocoPersonalityPreset,
  type CocoReplyLanguage,
  type CocoWebsiteProfile,
  type CocoWebsiteStatus,
} from "./coco-websites-store"

export type WebsiteStudioSubTab =
  | "look"
  | "domains"
  | "personality"
  | "install"
  | "test"
  | "advanced"

function statusMeta(status: CocoWebsiteStatus): { label: string; dot: string; badge: string } {
  switch (status) {
    case "live":
      return {
        label: "Live",
        dot: "bg-emerald-500",
        badge: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
      }
    case "paused":
      return {
        label: "Paused",
        dot: "bg-muted-foreground",
        badge: "bg-muted text-muted-foreground",
      }
    default:
      return {
        label: "Draft",
        dot: "bg-amber-500",
        badge: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
      }
  }
}

function StudioSwitch({
  label,
  description,
  checked,
  disabled,
  onToggle,
}: {
  label: string
  description?: string
  checked: boolean
  disabled?: boolean
  onToggle: () => void
}) {
  return (
    <div className="flex items-start justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <div className="text-[13px] font-medium text-foreground">{label}</div>
        {description && <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">{description}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-label={label}
        aria-checked={checked}
        disabled={disabled}
        onClick={onToggle}
        className={cn(
          "relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors",
          disabled ? "cursor-not-allowed opacity-55" : "cursor-pointer",
          checked ? "border-foreground bg-foreground" : "border-border-strong bg-muted",
        )}
      >
        <span
          className={cn(
            "block size-3.5 rounded-full bg-card transition-transform",
            checked ? "translate-x-4" : "translate-x-0.5",
          )}
        />
      </button>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* New Website Modal                                                          */
/* -------------------------------------------------------------------------- */

function NewWebsiteModal({
  onClose,
  onCreate,
}: {
  onClose: () => void
  onCreate: (input: { name: string; domain?: string; accentColor: string }) => void
}) {
  const [name, setName] = React.useState("")
  const [domain, setDomain] = React.useState("")
  const [accentColor, setAccentColor] = React.useState<string>(BRAND_COLOR_SWATCHES[0].hex)
  const [error, setError] = React.useState<string | null>(null)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmedName = name.trim()
    if (!trimmedName) {
      setError("Enter a website name (for example, Book2.WorkOptional.ai).")
      return
    }
    const rawDomain = domain.trim()
    if (rawDomain && !normalizeDomain(rawDomain)) {
      setError("Enter a valid domain such as workoptional.ai or *.workoptional.ai.")
      return
    }
    onCreate({ name: trimmedName, domain: rawDomain || undefined, accentColor })
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-website-title"
      data-testid="new-website-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/25 p-4 backdrop-blur-[1px]"
    >
      <div className="w-full max-w-md rounded-xl border border-border-strong bg-card shadow-lg">
        <div className="flex items-center justify-between border-b border-border/80 px-5 py-3.5">
          <h2 id="new-website-title" className="text-[15px] font-semibold text-foreground">
            New website deployment
          </h2>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="grid size-7 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {error && (
            <div role="alert" className="rounded-lg border border-destructive/30 bg-danger-soft px-3 py-2 text-[12px] font-medium text-destructive">
              {error}
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="new-site-name" className="text-[12.5px] font-semibold text-foreground">
              Website profile name
            </label>
            <input
              id="new-site-name"
              data-testid="new-site-name-input"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                setError(null)
              }}
              placeholder="e.g. Academy.WorkOptional.ai"
              className="h-9 rounded-lg border border-border-strong/80 bg-background/60 px-3 text-[13px] text-foreground focus:border-primary/50 focus:bg-card focus:outline-none"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="new-site-domain" className="text-[12.5px] font-semibold text-foreground">
              Primary domain (optional)
            </label>
            <input
              id="new-site-domain"
              data-testid="new-site-domain-input"
              type="text"
              value={domain}
              onChange={(e) => {
                setDomain(e.target.value)
                setError(null)
              }}
              placeholder="e.g. academy.workoptional.ai"
              className="h-9 rounded-lg border border-border-strong/80 bg-background/60 px-3 font-mono text-[12.5px] text-foreground focus:border-primary/50 focus:bg-card focus:outline-none"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-semibold text-foreground">Brand accent</span>
            <div className="flex flex-wrap items-center gap-2">
              {BRAND_COLOR_SWATCHES.map((swatch) => (
                <button
                  key={swatch.hex}
                  type="button"
                  title={swatch.label}
                  aria-label={swatch.label}
                  onClick={() => setAccentColor(swatch.hex)}
                  style={{ backgroundColor: swatch.hex }}
                  className={cn(
                    "size-7 cursor-pointer rounded-full border-2 transition-transform",
                    accentColor === swatch.hex ? "scale-110 border-foreground ring-2 ring-primary/30" : "border-white",
                  )}
                />
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-border/70 pt-3.5">
            <button
              type="button"
              onClick={onClose}
              className="h-8.5 cursor-pointer rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] font-medium text-foreground hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="confirm-new-site-btn"
              className="h-8.5 cursor-pointer rounded-lg bg-primary px-4 text-[12.5px] font-semibold text-primary-foreground hover:bg-primary-hover"
            >
              Create website
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* View B: Inside a Website Profile (CocoWebsiteStudio)                       */
/* -------------------------------------------------------------------------- */

const STUDIO_SUB_TABS: readonly { id: WebsiteStudioSubTab; label: string }[] = [
  { id: "look", label: "Look" },
  { id: "domains", label: "Domains" },
  { id: "personality", label: "Personality" },
  { id: "install", label: "Install" },
  { id: "test", label: "Test" },
  { id: "advanced", label: "Advanced" },
]

export function CocoWebsiteStudio({
  orgSlug,
  profile,
  canAdmin,
  initialSubTab = "look",
  onBack,
  onDuplicate,
}: {
  orgSlug: string
  profile: CocoWebsiteProfile
  canAdmin: boolean
  initialSubTab?: WebsiteStudioSubTab
  onBack: () => void
  onDuplicate: (profileId: string) => void
}) {
  const brainState = useLiveCompanyBrain(orgSlug)
  const [draft, setDraft] = React.useState<CocoWebsiteProfile>(() => cloneWebsiteProfile(profile))
  const [subTab, setSubTab] = React.useState<WebsiteStudioSubTab>(initialSubTab)
  const [previewMode, setPreviewMode] = React.useState<"live_preview" | "practice_chat">(
    initialSubTab === "personality" || initialSubTab === "test" ? "practice_chat" : "live_preview",
  )
  const [pageGreetingsOpen, setPageGreetingsOpen] = React.useState(true)
  const [examplesOpen, setExamplesOpen] = React.useState(false)
  const [newDomain, setNewDomain] = React.useState("")
  const [domainError, setDomainError] = React.useState<string | null>(null)
  const [copiedSnippet, setCopiedSnippet] = React.useState(false)
  const [simulatedPath, setSimulatedPath] = React.useState("/")
  const [testQuery, setTestQuery] = React.useState("refund policy")
  const [notice, setNotice] = React.useState<string | null>(null)
  const [leaveGuardOpen, setLeaveGuardOpen] = React.useState(false)

  // Keep draft synced if external status/domain check mutates the profile while clean
  const isDirty = !areWebsiteProfilesEqual(draft, profile)
  const validationError = isDirty ? validateWebsiteProfile(draft) : null
  const meta = statusMeta(draft.status)

  const handleTabSelect = (next: WebsiteStudioSubTab) => {
    setSubTab(next)
    if (next === "personality" || next === "test") {
      setPreviewMode("practice_chat")
    } else if (next === "look") {
      setPreviewMode("live_preview")
    }
  }

  const handleSave = (): boolean => {
    if (!canAdmin) return false
    const err = validateWebsiteProfile(draft)
    if (err) {
      setNotice(err)
      return false
    }
    const saved = saveCocoWebsite(orgSlug, draft)
    setDraft(cloneWebsiteProfile(saved))
    setNotice(
      `Saved changes to ${saved.name} — applied to this website immediately without modifying Coco's core version.`,
    )
    return true
  }

  const handleDiscard = () => {
    setDraft(cloneWebsiteProfile(profile))
    setNotice("Discarded unsaved edits.")
  }

  const handleBackClick = () => {
    if (isDirty && canAdmin) {
      setLeaveGuardOpen(true)
      return
    }
    onBack()
  }

  const handleAddDomain = (e: React.FormEvent) => {
    e.preventDefault()
    if (!canAdmin) return
    const normalized = normalizeDomain(newDomain)
    if (!normalized) {
      setDomainError("Enter a valid domain like workoptional.ai or *.workoptional.ai.")
      return
    }
    if (draft.domains.includes(normalized)) {
      setDomainError(`${normalized} is already in the allowlist.`)
      return
    }
    setDraft((prev) => ({
      ...prev,
      domains: [...prev.domains, normalized],
    }))
    setNewDomain("")
    setDomainError(null)
  }

  const snippet = buildProfileEmbedSnippet(draft)
  const handleCopySnippet = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(snippet).catch(() => {})
    }
    setCopiedSnippet(true)
    setTimeout(() => setCopiedSnippet(false), 1800)
  }

  const testRecall = React.useMemo(
    () =>
      recallCompanyBrain(brainState, testQuery, {
        audience: "public",
        channel: "website",
        agentId: "coco",
      }),
    [brainState, testQuery],
  )
  const simulatedGreeting = matchPageGreeting(draft.look, simulatedPath)

  const leftEditorPane = (
    <div className="flex flex-col gap-4 pb-4">
      {/* 6 Sub-tabs */}
      <div
        role="tablist"
        aria-label="Website configuration sections"
        className="flex items-center gap-4 overflow-x-auto border-b border-border/80 bg-card px-4 rounded-t-xl border-x border-t border-border-strong/75"
      >
        {STUDIO_SUB_TABS.map((t) => {
          const active = subTab === t.id
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`website-subtab-${t.id}`}
              onClick={() => handleTabSelect(t.id)}
              className={cn(
                "relative shrink-0 cursor-pointer whitespace-nowrap px-0.5 py-2.5 text-[12.5px] font-medium outline-none focus:outline-none focus-visible:bg-muted/70",
                "after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-[2px]",
                active ? "text-foreground after:bg-primary" : "text-muted-foreground hover:text-foreground after:bg-transparent",
              )}
            >
              {t.label}
              {t.id === "domains" && ` (${draft.domains.length})`}
            </button>
          )
        })}
      </div>

      {/* Sub-tab Form Surface */}
      <div className="-mt-4 rounded-b-xl border-x border-b border-border-strong/75 bg-card p-5 shadow-xs space-y-5">
        {validationError && (
          <div role="alert" className="rounded-lg border border-destructive/30 bg-danger-soft px-3.5 py-2.5 text-[12.5px] font-medium text-destructive">
            {validationError}
          </div>
        )}

        {/* TAB 1: LOOK */}
        {subTab === "look" && (
          <div className="space-y-5" data-testid="website-panel-look">
            {/* Identity & Colors */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="ws-display-name" className="text-[12.5px] font-semibold text-foreground">
                  Widget display name
                </label>
                <input
                  id="ws-display-name"
                  data-testid="ws-display-name-input"
                  type="text"
                  disabled={!canAdmin}
                  value={draft.look.displayName}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, look: { ...prev.look, displayName: e.target.value } }))
                  }
                  className="h-9 rounded-lg border border-border-strong/80 bg-background/60 px-3 text-[13px] text-foreground focus:border-primary/50 focus:bg-card focus:outline-none disabled:opacity-60"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="ws-accent-hex" className="text-[12.5px] font-semibold text-foreground">
                  Brand accent color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Pick brand accent color"
                    disabled={!canAdmin}
                    value={/^#[0-9a-f]{6}$/i.test(draft.look.accentColor) ? draft.look.accentColor : "#1b2640"}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, look: { ...prev.look, accentColor: e.target.value } }))
                    }
                    className="h-9 w-10 shrink-0 cursor-pointer rounded-lg border border-border-strong/80 bg-card p-0.5 disabled:cursor-not-allowed"
                  />
                  <input
                    id="ws-accent-hex"
                    data-testid="ws-accent-hex-input"
                    type="text"
                    disabled={!canAdmin}
                    value={draft.look.accentColor}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, look: { ...prev.look, accentColor: e.target.value } }))
                    }
                    className="h-9 min-w-0 flex-1 rounded-lg border border-border-strong/80 bg-background/60 px-3 font-mono text-[12.5px] text-foreground focus:border-primary/50 focus:bg-card focus:outline-none disabled:opacity-60"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {BRAND_COLOR_SWATCHES.map((sw) => (
                <button
                  key={sw.hex}
                  type="button"
                  disabled={!canAdmin}
                  title={sw.label}
                  aria-label={`Use ${sw.label}`}
                  onClick={() =>
                    setDraft((prev) => ({ ...prev, look: { ...prev.look, accentColor: sw.hex } }))
                  }
                  style={{ backgroundColor: sw.hex }}
                  className={cn(
                    "size-6 rounded-full border-2 transition-transform",
                    canAdmin ? "cursor-pointer hover:scale-110" : "cursor-not-allowed opacity-60",
                    draft.look.accentColor.toLowerCase() === sw.hex
                      ? "border-foreground ring-2 ring-primary/35"
                      : "border-white",
                  )}
                />
              ))}
            </div>

            {/* Panel Surface & Typography */}
            <div className="grid grid-cols-1 gap-4 border-t border-border/70 pt-4 sm:grid-cols-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="ws-panel-bg" className="text-[12px] font-semibold text-foreground">
                  Panel background
                </label>
                <input
                  id="ws-panel-bg"
                  type="text"
                  disabled={!canAdmin}
                  value={draft.look.panelBackground}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, look: { ...prev.look, panelBackground: e.target.value } }))
                  }
                  placeholder="#ffffff"
                  className="h-8.5 rounded-lg border border-border-strong/80 bg-background/60 px-2.5 font-mono text-[12px] text-foreground focus:border-primary/50 focus:bg-card focus:outline-none disabled:opacity-60"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="ws-panel-border" className="text-[12px] font-semibold text-foreground">
                  Panel border
                </label>
                <input
                  id="ws-panel-border"
                  type="text"
                  disabled={!canAdmin}
                  value={draft.look.panelBorder}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, look: { ...prev.look, panelBorder: e.target.value } }))
                  }
                  placeholder="#e2e8f0"
                  className="h-8.5 rounded-lg border border-border-strong/80 bg-background/60 px-2.5 font-mono text-[12px] text-foreground focus:border-primary/50 focus:bg-card focus:outline-none disabled:opacity-60"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-foreground">Font family</span>
                <ListSelect
                  ariaLabel="Widget font family"
                  testId="ws-font-select"
                  value={draft.look.font}
                  onChange={(val) => {
                    if (!canAdmin) return
                    setDraft((prev) => ({ ...prev, look: { ...prev.look, font: val as CocoPanelFont } }))
                  }}
                  options={PANEL_FONT_OPTIONS.map((f) => ({ value: f.value, label: f.label }))}
                  className="w-full"
                />
              </div>
            </div>

            {/* Panel & Launcher Toggles */}
            <div className="divide-y divide-border/70 border-t border-border/70 pt-1">
              <StudioSwitch
                label="Shadow around chat"
                description="Apply subtle elevation around the embedded chat panel."
                checked={draft.look.shadow}
                disabled={!canAdmin}
                onToggle={() =>
                  setDraft((prev) => ({ ...prev, look: { ...prev.look, shadow: !prev.look.shadow } }))
                }
              />
              <div className="py-2.5 space-y-2">
                <StudioSwitch
                  label="Show text beside chat icon"
                  description="Display a compact pill label next to the bottom-right launcher icon."
                  checked={draft.look.showLauncherLabel}
                  disabled={!canAdmin}
                  onToggle={() =>
                    setDraft((prev) => ({
                      ...prev,
                      look: { ...prev.look, showLauncherLabel: !prev.look.showLauncherLabel },
                    }))
                  }
                />
                {draft.look.showLauncherLabel && (
                  <input
                    type="text"
                    aria-label="Launcher label"
                    disabled={!canAdmin}
                    value={draft.look.launcherLabel}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, look: { ...prev.look, launcherLabel: e.target.value } }))
                    }
                    placeholder="Ask Coco"
                    className="h-8.5 w-full max-w-xs rounded-lg border border-border-strong/80 bg-background/60 px-3 text-[12.5px] text-foreground focus:border-primary/50 focus:bg-card focus:outline-none disabled:opacity-60"
                  />
                )}
              </div>
              <div className="py-2.5 space-y-2">
                <StudioSwitch
                  label="AI disclosure notice"
                  description="Show a quiet transparency notice under the chat input bar."
                  checked={draft.look.aiNoticeEnabled}
                  disabled={!canAdmin}
                  onToggle={() =>
                    setDraft((prev) => ({
                      ...prev,
                      look: { ...prev.look, aiNoticeEnabled: !prev.look.aiNoticeEnabled },
                    }))
                  }
                />
                {draft.look.aiNoticeEnabled && (
                  <input
                    type="text"
                    aria-label="AI disclosure notice text"
                    disabled={!canAdmin}
                    value={draft.look.aiNoticeText}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, look: { ...prev.look, aiNoticeText: e.target.value } }))
                    }
                    className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/60 px-3 text-[12.5px] text-foreground focus:border-primary/50 focus:bg-card focus:outline-none disabled:opacity-60"
                  />
                )}
              </div>
            </div>

            {/* Welcome Message & Page Greetings */}
            <div className="space-y-3 border-t border-border/70 pt-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="ws-default-greeting" className="text-[12.5px] font-semibold text-foreground">
                  Default welcome message
                </label>
                <textarea
                  id="ws-default-greeting"
                  data-testid="ws-greeting-input"
                  rows={2}
                  disabled={!canAdmin}
                  value={draft.look.greeting}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, look: { ...prev.look, greeting: e.target.value } }))
                  }
                  className="w-full resize-y rounded-lg border border-border-strong/80 bg-background/60 px-3 py-2 text-[13px] leading-relaxed text-foreground focus:border-primary/50 focus:bg-card focus:outline-none disabled:opacity-60"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-semibold text-foreground">Greeting bubble stays</span>
                  <ListSelect
                    ariaLabel="Greeting bubble duration"
                    value={String(draft.look.greetingSeconds)}
                    onChange={(val) => {
                      if (!canAdmin) return
                      setDraft((prev) => ({
                        ...prev,
                        look: { ...prev.look, greetingSeconds: Number(val) },
                      }))
                    }}
                    options={GREETING_STAY_OPTIONS}
                    className="w-full"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-semibold text-foreground">Remember dismissal</span>
                  <ListSelect
                    ariaLabel="Remember greeting dismissal"
                    value={String(draft.look.rememberDismissalMinutes)}
                    onChange={(val) => {
                      if (!canAdmin) return
                      setDraft((prev) => ({
                        ...prev,
                        look: { ...prev.look, rememberDismissalMinutes: Number(val) },
                      }))
                    }}
                    options={DISMISSAL_MEMORY_OPTIONS}
                    className="w-full"
                  />
                </div>
              </div>

              {/* Collapsible Page Greetings */}
              <div className="rounded-lg border border-border bg-muted/20">
                <button
                  type="button"
                  onClick={() => setPageGreetingsOpen((o) => !o)}
                  className="flex w-full cursor-pointer items-center justify-between px-3.5 py-2.5 text-left text-[12.5px] font-semibold text-foreground"
                >
                  <span>Page-specific greetings ({draft.look.pageGreetings.length})</span>
                  {pageGreetingsOpen ? (
                    <ChevronDownIcon className="size-4 text-muted-foreground" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <ChevronRightIcon className="size-4 text-muted-foreground" strokeWidth={1.75} aria-hidden="true" />
                  )}
                </button>
                {pageGreetingsOpen && (
                  <div className="space-y-2.5 border-t border-border/70 p-3.5">
                    {draft.look.pageGreetings.map((rule) => (
                      <div key={rule.id} className="flex flex-col gap-1.5 rounded-lg border border-border bg-card p-2.5">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            aria-label="Page path pattern"
                            disabled={!canAdmin}
                            value={rule.pathPattern}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                look: {
                                  ...prev.look,
                                  pageGreetings: prev.look.pageGreetings.map((g) =>
                                    g.id === rule.id ? { ...g, pathPattern: e.target.value } : g,
                                  ),
                                },
                              }))
                            }
                            placeholder="/book"
                            className="h-7.5 w-36 rounded-md border border-border-strong/75 bg-background/60 px-2 font-mono text-[12px] text-foreground focus:border-primary/50 focus:outline-none disabled:opacity-60"
                          />
                          <button
                            type="button"
                            onClick={() => setSimulatedPath(rule.pathPattern.replace(/\*$/, "") || "/")}
                            className="h-7 cursor-pointer rounded-md border border-border bg-muted/40 px-2 text-[11px] font-medium text-foreground hover:bg-muted"
                          >
                            Preview path
                          </button>
                          {canAdmin && (
                            <button
                              type="button"
                              aria-label="Remove page greeting"
                              onClick={() =>
                                setDraft((prev) => ({
                                  ...prev,
                                  look: {
                                    ...prev.look,
                                    pageGreetings: prev.look.pageGreetings.filter((g) => g.id !== rule.id),
                                  },
                                }))
                              }
                              className="ml-auto grid size-7 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-danger-soft hover:text-destructive"
                            >
                              <Trash2Icon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                          )}
                        </div>
                        <input
                          type="text"
                          aria-label="Page greeting message"
                          disabled={!canAdmin}
                          value={rule.message}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              look: {
                                ...prev.look,
                                pageGreetings: prev.look.pageGreetings.map((g) =>
                                  g.id === rule.id ? { ...g, message: e.target.value } : g,
                                ),
                              },
                            }))
                          }
                          placeholder="Custom welcome copy for this URL…"
                          className="h-8 w-full rounded-md border border-border-strong/75 bg-background/60 px-2.5 text-[12.5px] text-foreground focus:border-primary/50 focus:outline-none disabled:opacity-60"
                        />
                      </div>
                    ))}
                    {canAdmin && (
                      <button
                        type="button"
                        data-testid="add-page-greeting-btn"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            look: {
                              ...prev.look,
                              pageGreetings: [
                                ...prev.look.pageGreetings,
                                { id: `pg-${Date.now()}`, pathPattern: "/consulting", message: "" },
                              ],
                            },
                          }))
                        }
                        className="inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-md border border-border-strong/80 bg-card px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
                      >
                        <PlusIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                        Add page greeting
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Starter Questions (up to 3) */}
            <div className="space-y-2.5 border-t border-border/70 pt-4">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-foreground">
                  Starter questions ({draft.look.starterQuestions.length}/{MAX_STARTER_QUESTIONS})
                </span>
                {canAdmin && draft.look.starterQuestions.length < MAX_STARTER_QUESTIONS && (
                  <button
                    type="button"
                    data-testid="add-starter-question-btn"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        look: {
                          ...prev.look,
                          starterQuestions: [...prev.look.starterQuestions, ""],
                        },
                      }))
                    }
                    className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border-strong/80 bg-card px-2 text-[11.5px] font-medium text-foreground hover:bg-muted"
                  >
                    <PlusIcon className="size-3" strokeWidth={1.75} aria-hidden="true" />
                    Add question
                  </button>
                )}
              </div>
              <div className="space-y-2">
                {draft.look.starterQuestions.map((q, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      aria-label={`Starter question ${idx + 1}`}
                      data-testid={`ws-starter-input-${idx}`}
                      disabled={!canAdmin}
                      value={q}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          look: {
                            ...prev.look,
                            starterQuestions: prev.look.starterQuestions.map((cur, i) =>
                              i === idx ? e.target.value : cur,
                            ),
                          },
                        }))
                      }
                      placeholder="Enter a clickable visitor starter prompt…"
                      className="h-8.5 min-w-0 flex-1 rounded-lg border border-border-strong/80 bg-background/60 px-3 text-[12.5px] text-foreground focus:border-primary/50 focus:bg-card focus:outline-none disabled:opacity-60"
                    />
                    {canAdmin && (
                      <button
                        type="button"
                        aria-label={`Remove starter question ${idx + 1}`}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            look: {
                              ...prev.look,
                              starterQuestions: prev.look.starterQuestions.filter((_, i) => i !== idx),
                            },
                          }))
                        }
                        className="grid size-8 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-danger-soft hover:text-destructive"
                      >
                        <Trash2Icon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Chat Links (up to 5 #hash triggers) */}
            <div className="space-y-2.5 border-t border-border/70 pt-4">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[12.5px] font-semibold text-foreground">
                    Chat anchor links ({draft.look.chatLinks.length}/{MAX_CHAT_LINKS})
                  </span>
                  <p className="text-[11.5px] text-muted-foreground">
                    Website buttons linking to #hash open Coco with an optional prompt.
                  </p>
                </div>
                {canAdmin && draft.look.chatLinks.length < MAX_CHAT_LINKS && (
                  <button
                    type="button"
                    data-testid="add-chat-link-btn"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        look: {
                          ...prev.look,
                          chatLinks: [...prev.look.chatLinks, { hash: `ask-${prev.look.chatLinks.length + 1}`, ask: "" }],
                        },
                      }))
                    }
                    className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-border-strong/80 bg-card px-2 text-[11.5px] font-medium text-foreground hover:bg-muted"
                  >
                    <PlusIcon className="size-3" strokeWidth={1.75} aria-hidden="true" />
                    Add link
                  </button>
                )}
              </div>
              <div className="space-y-2">
                {draft.look.chatLinks.map((link, idx) => (
                  <div key={idx} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                    <div className="flex items-center rounded-lg border border-border-strong/80 bg-background/60 pl-2.5">
                      <span className="font-mono text-[12px] text-muted-foreground">#</span>
                      <input
                        type="text"
                        aria-label={`Chat link hash ${idx + 1}`}
                        disabled={!canAdmin}
                        value={link.hash}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            look: {
                              ...prev.look,
                              chatLinks: prev.look.chatLinks.map((cur, i) =>
                                i === idx ? { ...cur, hash: e.target.value.replace(/^#/, "") } : cur,
                              ),
                            },
                          }))
                        }
                        className="h-8 w-28 bg-transparent px-1.5 font-mono text-[12px] text-foreground focus:outline-none disabled:opacity-60"
                      />
                    </div>
                    <input
                      type="text"
                      aria-label={`Chat link prompt ${idx + 1}`}
                      disabled={!canAdmin}
                      value={link.ask}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          look: {
                            ...prev.look,
                            chatLinks: prev.look.chatLinks.map((cur, i) =>
                              i === idx ? { ...cur, ask: e.target.value } : cur,
                            ),
                          },
                        }))
                      }
                      placeholder="Optional opening prompt when clicked…"
                      className="h-8 min-w-0 flex-1 rounded-lg border border-border-strong/80 bg-background/60 px-2.5 text-[12px] text-foreground focus:border-primary/50 focus:bg-card focus:outline-none disabled:opacity-60"
                    />
                    {canAdmin && (
                      <button
                        type="button"
                        aria-label={`Remove chat link ${idx + 1}`}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            look: {
                              ...prev.look,
                              chatLinks: prev.look.chatLinks.filter((_, i) => i !== idx),
                            },
                          }))
                        }
                        className="grid size-8 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-danger-soft hover:text-destructive"
                      >
                        <Trash2Icon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: DOMAINS */}
        {subTab === "domains" && (
          <div className="space-y-4" data-testid="website-panel-domains">
            <div className="rounded-lg border border-border bg-muted/20 px-3.5">
              <StudioSwitch
                label="Widget enabled on allowed domains"
                description="Turn off to temporarily pause Coco on all domains belonging to this website profile."
                checked={draft.status === "live"}
                disabled={!canAdmin}
                onToggle={() =>
                  setDraft((prev) => ({
                    ...prev,
                    status: prev.status === "live" ? "paused" : "live",
                  }))
                }
              />
            </div>

            {canAdmin && (
              <form onSubmit={handleAddDomain} className="space-y-2">
                <label htmlFor="ws-add-domain" className="block text-[12.5px] font-semibold text-foreground">
                  Allowed domains &amp; wildcards
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="ws-add-domain"
                    data-testid="ws-add-domain-input"
                    type="text"
                    value={newDomain}
                    onChange={(e) => {
                      setNewDomain(e.target.value)
                      setDomainError(null)
                    }}
                    placeholder="e.g. docs.workoptional.ai or *.workoptional.ai"
                    className="h-9 min-w-0 flex-1 rounded-lg border border-border-strong/80 bg-background/60 px-3 font-mono text-[12.5px] text-foreground focus:border-primary/50 focus:bg-card focus:outline-none"
                  />
                  <button
                    type="submit"
                    data-testid="ws-add-domain-btn"
                    className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-foreground px-3.5 text-[12.5px] font-semibold text-background hover:bg-foreground/90"
                  >
                    <PlusIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
                    Add domain
                  </button>
                </div>
                {domainError && <p className="text-[12px] font-medium text-destructive">{domainError}</p>}
              </form>
            )}

            <ul className="divide-y divide-border/70 rounded-xl border border-border bg-background/40" data-testid="ws-domain-list">
              {draft.domains.length === 0 ? (
                <li className="px-4 py-6 text-center text-[12.5px] text-muted-foreground">
                  No allowed domains yet. Add at least one domain so the widget loader authorizes requests.
                </li>
              ) : (
                draft.domains.map((dom) => {
                  const verified = draft.verifiedDomains.includes(dom)
                  return (
                    <li
                      key={dom}
                      data-testid={`ws-domain-row-${dom}`}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={cn(
                            "size-2 shrink-0 rounded-full",
                            verified ? "bg-emerald-500" : "bg-amber-500",
                          )}
                          aria-hidden="true"
                        />
                        <span className="truncate font-mono text-[12.5px] font-medium text-foreground">{dom}</span>
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground">
                          {verified ? "Verified" : "Pending check"}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {canAdmin && !verified && (
                          <button
                            type="button"
                            onClick={() => {
                              setDraft((prev) => ({
                                ...prev,
                                verifiedDomains: [...prev.verifiedDomains, dom],
                              }))
                              verifyCocoWebsiteDomain(orgSlug, profile.id, dom)
                            }}
                            className="h-7 cursor-pointer rounded-md border border-border-strong/75 bg-card px-2.5 text-[11.5px] font-medium text-foreground hover:bg-muted"
                          >
                            Mark verified
                          </button>
                        )}
                        {canAdmin && (
                          <button
                            type="button"
                            aria-label={`Remove domain ${dom}`}
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                domains: prev.domains.filter((d) => d !== dom),
                                verifiedDomains: prev.verifiedDomains.filter((d) => d !== dom),
                              }))
                            }
                            className="grid size-7 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-danger-soft hover:text-destructive"
                          >
                            <Trash2Icon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </li>
                  )
                })
              )}
            </ul>
          </div>
        )}

        {/* TAB 3: PERSONALITY */}
        {subTab === "personality" && (
          <div className="space-y-5" data-testid="website-panel-personality">
            <div className="flex flex-col gap-2">
              <span className="text-[12.5px] font-semibold text-foreground">Tone inheritance</span>
              <div
                role="radiogroup"
                aria-label="Website personality mode"
                className="grid grid-cols-1 gap-2 sm:grid-cols-2"
              >
                {(
                  [
                    {
                      id: "inherit_coco",
                      label: "Use Coco default",
                      desc: "Inherits Coco's shared core voice & guardrails.",
                    },
                    {
                      id: "override",
                      label: "Override for this website",
                      desc: "Tailor preset, sliders, and examples specifically for this site.",
                    },
                  ] as const
                ).map((opt) => {
                  const active = draft.personality.mode === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={!canAdmin}
                      data-testid={`personality-mode-${opt.id}`}
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          personality: { ...prev.personality, mode: opt.id },
                        }))
                      }
                      className={cn(
                        "rounded-xl border p-3 text-left transition-colors",
                        canAdmin ? "cursor-pointer" : "cursor-not-allowed opacity-65",
                        active
                          ? "border-primary/50 bg-primary-soft/35"
                          : "border-border-strong/75 bg-background/50 hover:bg-muted/30",
                      )}
                    >
                      <div className="text-[13px] font-semibold text-foreground">{opt.label}</div>
                      <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">{opt.desc}</p>
                    </button>
                  )
                })}
              </div>
            </div>

            {draft.personality.mode === "override" && (
              <>
                {/* 6 Voice Presets */}
                <div className="space-y-2 border-t border-border/70 pt-4">
                  <span className="text-[12.5px] font-semibold text-foreground">Voice preset</span>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {(Object.keys(PERSONALITY_PRESETS) as Array<Exclude<CocoPersonalityPreset, "custom">>).map((key) => {
                      const preset = PERSONALITY_PRESETS[key]
                      const active = draft.personality.preset === key
                      return (
                        <button
                          key={key}
                          type="button"
                          disabled={!canAdmin}
                          data-testid={`personality-preset-${key}`}
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              personality: {
                                ...prev.personality,
                                preset: key,
                                sliders: { ...preset.sliders },
                              },
                            }))
                          }
                          className={cn(
                            "rounded-lg border px-3 py-2 text-left transition-colors",
                            canAdmin ? "cursor-pointer" : "cursor-not-allowed opacity-65",
                            active
                              ? "border-foreground bg-muted/65 text-foreground"
                              : "border-border bg-background/50 text-foreground/85 hover:bg-muted/30",
                          )}
                        >
                          <div className="text-[12.5px] font-semibold">{preset.label}</div>
                          <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                            {preset.summary}
                          </p>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* 6 Fine-tune Sliders */}
                <div className="space-y-3 border-t border-border/70 pt-4">
                  <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-foreground">
                    <SlidersHorizontalIcon className="size-3.5 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                    Fine-tune traits
                  </div>
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    {PERSONALITY_SLIDER_META.map((item) => {
                      const val = draft.personality.sliders[item.key]
                      return (
                        <div key={item.key} className="space-y-1">
                          <div className="flex items-center justify-between text-[12px]">
                            <label htmlFor={`slider-${item.key}`} className="font-medium text-foreground">
                              {item.label}
                            </label>
                            <span className="font-mono text-[11.5px] text-muted-foreground tabular-nums">{val}</span>
                          </div>
                          <input
                            id={`slider-${item.key}`}
                            data-testid={`personality-slider-${item.key}`}
                            type="range"
                            min={0}
                            max={100}
                            disabled={!canAdmin}
                            value={val}
                            onChange={(e) => {
                              const nextVal = Number(e.target.value)
                              setDraft((prev) => ({
                                ...prev,
                                personality: {
                                  ...prev.personality,
                                  preset: "custom",
                                  sliders: { ...prev.personality.sliders, [item.key]: nextVal },
                                },
                              }))
                            }}
                            className="h-1.5 w-full cursor-pointer accent-primary disabled:cursor-not-allowed"
                          />
                          <div className="flex justify-between text-[10.5px] text-muted-foreground">
                            <span>{item.low}</span>
                            <span>{item.high}</span>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </>
            )}

            {/* Reply Language */}
            <div className="flex flex-col gap-1.5 border-t border-border/70 pt-4">
              <span className="text-[12.5px] font-semibold text-foreground">Reply language</span>
              <ListSelect
                ariaLabel="Reply language"
                testId="ws-reply-language"
                value={draft.personality.replyLanguage}
                onChange={(val) => {
                  if (!canAdmin) return
                  setDraft((prev) => ({
                    ...prev,
                    personality: { ...prev.personality, replyLanguage: val as CocoReplyLanguage },
                  }))
                }}
                options={REPLY_LANGUAGE_OPTIONS}
                className="w-full max-w-xs"
              />
            </div>

            {/* Collapsible Conversation Examples */}
            <div className="rounded-lg border border-border bg-muted/20">
              <button
                type="button"
                onClick={() => setExamplesOpen((o) => !o)}
                className="flex w-full cursor-pointer items-center justify-between px-3.5 py-2.5 text-left text-[12.5px] font-semibold text-foreground"
              >
                <span>Conversation examples ({draft.personality.examples.length})</span>
                {examplesOpen ? (
                  <ChevronDownIcon className="size-4 text-muted-foreground" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <ChevronRightIcon className="size-4 text-muted-foreground" strokeWidth={1.75} aria-hidden="true" />
                )}
              </button>
              {examplesOpen && (
                <div className="space-y-2.5 border-t border-border/70 p-3.5">
                  {draft.personality.examples.map((ex) => (
                    <div key={ex.id} className="space-y-1.5 rounded-lg border border-border bg-card p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-muted-foreground uppercase">Visitor asks</span>
                        {canAdmin && (
                          <button
                            type="button"
                            aria-label="Remove conversation example"
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                personality: {
                                  ...prev.personality,
                                  examples: prev.personality.examples.filter((item) => item.id !== ex.id),
                                },
                              }))
                            }
                            className="grid size-6 cursor-pointer place-items-center rounded text-muted-foreground hover:bg-danger-soft hover:text-destructive"
                          >
                            <Trash2Icon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        disabled={!canAdmin}
                        value={ex.visitor}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            personality: {
                              ...prev.personality,
                              examples: prev.personality.examples.map((item) =>
                                item.id === ex.id ? { ...item, visitor: e.target.value } : item,
                              ),
                            },
                          }))
                        }
                        placeholder="Visitor question…"
                        className="h-8 w-full rounded-md border border-border-strong/75 bg-background/60 px-2.5 text-[12.5px] text-foreground focus:border-primary/50 focus:outline-none"
                      />
                      <span className="block text-[11px] font-semibold text-muted-foreground uppercase">Ideal Coco reply</span>
                      <textarea
                        rows={2}
                        disabled={!canAdmin}
                        value={ex.reply}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            personality: {
                              ...prev.personality,
                              examples: prev.personality.examples.map((item) =>
                                item.id === ex.id ? { ...item, reply: e.target.value } : item,
                              ),
                            },
                          }))
                        }
                        placeholder="How Coco should answer on this site…"
                        className="w-full rounded-md border border-border-strong/75 bg-background/60 px-2.5 py-1.5 text-[12.5px] text-foreground focus:border-primary/50 focus:outline-none"
                      />
                    </div>
                  ))}
                  {canAdmin && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          personality: {
                            ...prev.personality,
                            examples: [
                              ...prev.personality.examples,
                              { id: `ex-${Date.now()}`, visitor: "", reply: "" },
                            ],
                          },
                        }))
                      }
                      className="inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-md border border-border-strong/80 bg-card px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
                    >
                      <PlusIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                      Add example
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: INSTALL */}
        {subTab === "install" && (
          <div className="space-y-4" data-testid="website-panel-install">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-[12.5px] font-semibold text-foreground">Embed snippet</span>
                  <p className="text-[11.5px] text-muted-foreground">
                    Paste right before <code className="font-mono">&lt;/body&gt;</code> on {draft.name}. Bound to{" "}
                    <code className="font-mono">{draft.slug}</code>.
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="copy-embed-snippet-btn"
                  onClick={handleCopySnippet}
                  className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-3 text-[12px] font-medium text-foreground hover:bg-muted"
                >
                  {copiedSnippet ? (
                    <>
                      <CheckIcon className="size-3.5 text-emerald-600" strokeWidth={2} aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <CopyIcon className="size-3.5 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                      Copy snippet
                    </>
                  )}
                </button>
              </div>
              <pre
                data-testid="website-embed-snippet"
                className="overflow-x-auto rounded-lg border border-border bg-muted/35 p-3.5 font-mono text-[11.5px] leading-relaxed text-foreground/90"
              >
                {snippet}
              </pre>
            </div>

            <div className="space-y-2 border-t border-border/70 pt-4">
              <span className="text-[12.5px] font-semibold text-foreground">Per-domain installation check</span>
              <ul className="divide-y divide-border/70 rounded-xl border border-border bg-background/40">
                {draft.domains.length === 0 ? (
                  <li className="px-4 py-5 text-center text-[12.5px] text-muted-foreground">
                    Add a domain in the Domains tab to verify installation.
                  </li>
                ) : (
                  draft.domains.map((dom) => {
                    const verified = draft.verifiedDomains.includes(dom)
                    return (
                      <li key={dom} className="flex items-center justify-between gap-3 px-4 py-3">
                        <div className="flex min-w-0 items-center gap-2">
                          {verified ? (
                            <CheckCircle2Icon className="size-4 shrink-0 text-emerald-600" strokeWidth={1.75} aria-hidden="true" />
                          ) : (
                            <AlertTriangleIcon className="size-4 shrink-0 text-amber-500" strokeWidth={1.75} aria-hidden="true" />
                          )}
                          <div className="min-w-0">
                            <div className="truncate font-mono text-[12.5px] font-medium text-foreground">{dom}</div>
                            <div className="text-[11.5px] text-muted-foreground">
                              {verified ? "Loader script detected and responding" : "Waiting for first loader check"}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!canAdmin}
                          onClick={() => {
                            if (!canAdmin) return
                            setDraft((prev) => ({
                              ...prev,
                              verifiedDomains: prev.verifiedDomains.includes(dom)
                                ? prev.verifiedDomains
                                : [...prev.verifiedDomains, dom],
                            }))
                            verifyCocoWebsiteDomain(orgSlug, profile.id, dom)
                            setNotice(`Verified widget loader on ${dom}.`)
                          }}
                          className="inline-flex h-7.5 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-border-strong/80 bg-card px-2.5 text-[11.5px] font-medium text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-55"
                        >
                          <RefreshCwIcon className="size-3 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                          Check install
                        </button>
                      </li>
                    )
                  })
                )}
              </ul>
            </div>
          </div>
        )}

        {/* TAB 5: TEST (Page Greeting Simulator + Public-Only Recall Trace) */}
        {subTab === "test" && (
          <div className="space-y-5" data-testid="website-panel-test">
            <div className="space-y-2.5">
              <label htmlFor="ws-sim-path" className="block text-[12.5px] font-semibold text-foreground">
                Simulate visitor URL path
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                {["/", "/book", "/speaking", "/pricing"].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setSimulatedPath(p)}
                    className={cn(
                      "h-7 cursor-pointer rounded-md border px-2.5 font-mono text-[11.5px] transition-colors",
                      simulatedPath === p
                        ? "border-foreground bg-foreground text-background"
                        : "border-border bg-background/60 text-foreground hover:bg-muted",
                    )}
                  >
                    {p}
                  </button>
                ))}
              </div>
              <input
                id="ws-sim-path"
                data-testid="ws-sim-path-input"
                type="text"
                value={simulatedPath}
                onChange={(e) => setSimulatedPath(e.target.value)}
                className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/60 px-3 font-mono text-[12.5px] text-foreground focus:border-primary/50 focus:bg-card focus:outline-none"
              />
              <div className="rounded-lg border border-border bg-muted/25 p-3 text-[12.5px]">
                <div className="text-[11px] font-semibold text-muted-foreground uppercase">
                  Active greeting ({simulatedGreeting.matchedPattern ? `Matched ${simulatedGreeting.matchedPattern}` : "Default fallback"})
                </div>
                <p className="mt-1 leading-relaxed text-foreground/90">{simulatedGreeting.message}</p>
              </div>
            </div>

            <div className="space-y-3 border-t border-border/70 pt-4">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="ws-recall-query" className="text-[12.5px] font-semibold text-foreground">
                  Public Company Brain recall trace
                </label>
                <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10.5px] text-muted-foreground">
                  matchMode: {testRecall.matchMode}
                </span>
              </div>
              <input
                id="ws-recall-query"
                data-testid="ws-recall-query-input"
                type="text"
                value={testQuery}
                onChange={(e) => setTestQuery(e.target.value)}
                placeholder="Test a visitor question against Public/Website Brain…"
                className="h-9 w-full rounded-lg border border-border-strong/80 bg-background/60 px-3 text-[13px] text-foreground focus:border-primary/50 focus:bg-card focus:outline-none"
              />

              <div
                data-testid="ws-recall-security-banner"
                className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[12px] font-medium text-emerald-700 dark:text-emerald-400"
              >
                <ShieldCheckIcon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>
                  Blocked {testRecall.blockedInternalCount} internal items · Only Public &amp; Website items exposed.
                </span>
              </div>

              <div className="space-y-2">
                {testRecall.hits.length === 0 ? (
                  <p className="rounded-lg border border-border bg-muted/20 px-3.5 py-4 text-center text-[12.5px] text-muted-foreground">
                    No Public or Website Brain entries matched &ldquo;{testQuery}&rdquo;.
                  </p>
                ) : (
                  testRecall.hits.map((hit) => (
                    <div
                      key={hit.sourceId}
                      data-testid="ws-recall-hit"
                      className="rounded-lg border border-border bg-background/50 p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12.5px] font-semibold text-foreground">{hit.title}</span>
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground capitalize">
                          {hit.visibility}
                        </span>
                      </div>
                      <p className="mt-1 text-[12px] leading-relaxed text-foreground/80">{hit.snippet}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: ADVANCED */}
        {subTab === "advanced" && (
          <div className="space-y-4" data-testid="website-panel-advanced">
            <div className="flex flex-col gap-1.5">
              <span className="text-[12.5px] font-semibold text-foreground">Reply mode</span>
              <div role="radiogroup" aria-label="Website reply mode" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {(
                  [
                    {
                      id: "auto_faq",
                      label: "Auto-reply FAQ",
                      desc: "Instant replies grounded in Public & Website Brain sources.",
                    },
                    {
                      id: "ask_go",
                      label: "Ask (GO) first",
                      desc: "Queue every drafted reply for human approval before sending.",
                    },
                  ] as const
                ).map((opt) => {
                  const active = draft.advanced.replyMode === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={!canAdmin}
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          advanced: { ...prev.advanced, replyMode: opt.id },
                        }))
                      }
                      className={cn(
                        "rounded-xl border p-3 text-left transition-colors",
                        canAdmin ? "cursor-pointer" : "cursor-not-allowed opacity-65",
                        active
                          ? "border-primary/50 bg-primary-soft/35"
                          : "border-border-strong/75 bg-background/50 hover:bg-muted/30",
                      )}
                    >
                      <div className="text-[12.5px] font-semibold text-foreground">{opt.label}</div>
                      <p className="mt-0.5 text-[11.5px] text-muted-foreground">{opt.desc}</p>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="divide-y divide-border/70 border-t border-border/70 pt-1">
              <StudioSwitch
                label="Capture leads"
                description="Collect visitor name & email with explicit consent_at timestamp before saving to CRM."
                checked={draft.advanced.captureLeads}
                disabled={!canAdmin}
                onToggle={() =>
                  setDraft((prev) => ({
                    ...prev,
                    advanced: { ...prev.advanced, captureLeads: !prev.advanced.captureLeads },
                  }))
                }
              />
              <StudioSwitch
                label="Visitor memory"
                description="Remember returning visitors across sessions within this website domain."
                checked={draft.advanced.visitorMemory}
                disabled={!canAdmin}
                onToggle={() =>
                  setDraft((prev) => ({
                    ...prev,
                    advanced: { ...prev.advanced, visitorMemory: !prev.advanced.visitorMemory },
                  }))
                }
              />
              <StudioSwitch
                label="Hand off high-intent buyers to Cleo"
                description="Automatically escalate bulk orders, speaking inquiries, and enterprise leads to Cleo."
                checked={draft.advanced.handoffToCleo}
                disabled={!canAdmin}
                onToggle={() =>
                  setDraft((prev) => ({
                    ...prev,
                    advanced: { ...prev.advanced, handoffToCleo: !prev.advanced.handoffToCleo },
                  }))
                }
              />
            </div>

            <div className="flex flex-col gap-1.5 border-t border-border/70 pt-4">
              <label htmlFor="ws-daily-limit" className="text-[12.5px] font-semibold text-foreground">
                Daily message limit
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="ws-daily-limit"
                  data-testid="ws-daily-limit-input"
                  type="number"
                  min={10}
                  max={50000}
                  disabled={!canAdmin}
                  value={draft.advanced.dailyMessageLimit}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      advanced: { ...prev.advanced, dailyMessageLimit: Number(e.target.value) || 0 },
                    }))
                  }
                  className="h-9 w-36 rounded-lg border border-border-strong/80 bg-background/60 px-3 text-[13px] text-foreground tabular-nums focus:border-primary/50 focus:bg-card focus:outline-none disabled:opacity-60"
                />
                <span className="text-[12.5px] text-muted-foreground">messages/day</span>
              </div>
              <p className="text-[11.5px] text-muted-foreground">
                Protects this website from sudden traffic spikes without affecting other deployed websites.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  )

  return (
    <div
      data-testid="coco-website-studio"
      className="flex flex-1 flex-col gap-3 lg:h-full lg:min-h-0 lg:overflow-hidden"
    >
      {/* Sticky Compact Website Profile Sub-Header */}
      <div
        data-testid="website-studio-header"
        className="flex shrink-0 flex-col items-stretch justify-between gap-2.5 rounded-xl border border-border-strong/75 bg-card px-4 py-3 shadow-xs sm:flex-row sm:flex-wrap sm:items-center"
      >
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="website-studio-back-btn"
            onClick={handleBackClick}
            className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/75 bg-background/70 px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
          >
            <ArrowLeftIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
            All websites
          </button>

          <span
            style={{ backgroundColor: draft.look.accentColor }}
            className="size-3 shrink-0 rounded-full ring-1 ring-border"
            aria-hidden="true"
          />

          {canAdmin ? (
            <input
              type="text"
              aria-label="Website profile name"
              data-testid="website-profile-name-input"
              value={draft.name}
              onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
              className="h-8 min-w-[120px] max-w-[220px] flex-1 rounded-md border border-transparent bg-transparent px-1.5 text-[14.5px] font-semibold text-foreground hover:border-border-strong/70 focus:border-primary/50 focus:bg-background focus:outline-none sm:flex-none"
            />
          ) : (
            <span className="truncate text-[14.5px] font-semibold text-foreground">{draft.name}</span>
          )}

          <span
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-[11.5px] font-medium",
              meta.badge,
            )}
          >
            <span className={cn("size-1.5 rounded-full", meta.dot)} aria-hidden="true" />
            {draft.status === "live" ? `Live · rev ${draft.publishedRevision}` : meta.label}
          </span>

          <span
            data-testid="independent-from-core-badge"
            className="hidden rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground sm:inline-block"
          >
            Independent from Coco core
          </span>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {!canAdmin && (
            <span className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong/80 bg-background px-2.5 text-[12px] font-medium text-muted-foreground">
              <EyeIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
              View only
            </span>
          )}

          {canAdmin && (
            <>
              <button
                type="button"
                data-testid="website-studio-duplicate-btn"
                onClick={() => onDuplicate(profile.id)}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
              >
                <CopyPlusIcon className="size-3.5 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                Duplicate
              </button>

              {isDirty && (
                <button
                  type="button"
                  data-testid="website-studio-discard-btn"
                  onClick={handleDiscard}
                  className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-border-strong/80 bg-card px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
                >
                  Discard
                </button>
              )}

              <button
                type="button"
                data-testid="website-studio-save-btn"
                disabled={!isDirty || Boolean(validationError)}
                onClick={handleSave}
                className="inline-flex h-8 cursor-pointer items-center rounded-lg bg-primary px-3.5 text-[12px] font-semibold text-primary-foreground shadow-2xs transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-45"
              >
                Save changes
              </button>
            </>
          )}
        </div>
      </div>

      {notice && (
        <div
          role="status"
          data-testid="website-studio-notice"
          className="flex shrink-0 items-center justify-between gap-2 rounded-lg border border-border-strong/75 bg-card px-3.5 py-2 text-[12px] font-medium text-foreground/90"
        >
          <span>{notice}</span>
          <button
            type="button"
            aria-label="Dismiss message"
            onClick={() => setNotice(null)}
            className="grid size-6 cursor-pointer place-items-center rounded text-muted-foreground hover:bg-muted"
          >
            <XIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Resizable 2-Column Studio Split (54% Editor / 46% Live Preview & Practice Chat) */}
      <ResizableSplitPane
        storageKey="coco-website-studio"
        defaultLeftPercent={54}
        minLeftPx={360}
        minRightPx={320}
        disableRightInnerScroll
        left={leftEditorPane}
        right={
          <div className="flex h-full min-h-0 flex-1 flex-col pb-4 lg:pb-0">
            <CocoWebsitePreview
              orgSlug={orgSlug}
              draftProfile={draft}
              savedProfile={profile}
              previewMode={previewMode}
              onPreviewModeChange={setPreviewMode}
              simulatedPath={simulatedPath}
            />
          </div>
        }
      />

      {leaveGuardOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ws-leave-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/25 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-md rounded-xl border border-border-strong bg-card p-5 shadow-lg">
            <h2 id="ws-leave-title" className="text-[15px] font-semibold text-foreground">
              Unsaved website changes
            </h2>
            <p className="mt-1.5 text-[13px] text-foreground/80">
              Save your changes to {draft.name} before returning to All websites, or discard them.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLeaveGuardOpen(false)}
                className="h-8 cursor-pointer rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] font-medium text-foreground hover:bg-muted"
              >
                Stay
              </button>
              <button
                type="button"
                onClick={() => {
                  setLeaveGuardOpen(false)
                  onBack()
                }}
                className="h-8 cursor-pointer rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] font-medium text-destructive hover:bg-danger-soft"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={() => {
                  if (handleSave()) {
                    setLeaveGuardOpen(false)
                    onBack()
                  }
                }}
                className="h-8 cursor-pointer rounded-lg bg-primary px-3.5 text-[12.5px] font-semibold text-primary-foreground hover:bg-primary-hover"
              >
                Save &amp; leave
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* View A + Controller: CocoWebsitesManager                                   */
/* -------------------------------------------------------------------------- */

export function CocoWebsitesManager({
  orgSlug,
  canAdmin = true,
  selectedProfileId,
  onSelectProfile,
  initialSubTab = "look",
}: {
  orgSlug: string
  canAdmin?: boolean
  selectedProfileId: string | null
  onSelectProfile: (profileId: string | null) => void
  initialSubTab?: WebsiteStudioSubTab
}) {
  const websites = useCocoWebsites(orgSlug)
  const [query, setQuery] = React.useState("")
  const [newModalOpen, setNewModalOpen] = React.useState(false)
  const [confirmDelete, setConfirmDelete] = React.useState<CocoWebsiteProfile | null>(null)
  const [listNotice, setListNotice] = React.useState<string | null>(null)

  const activeProfile = selectedProfileId
    ? websites.find((w) => w.id === selectedProfileId) ?? null
    : null

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return websites
    return websites.filter((w) =>
      `${w.name} ${w.slug} ${w.domains.join(" ")} ${w.look.displayName}`.toLowerCase().includes(q),
    )
  }, [websites, query])

  const handleCreate = (input: { name: string; domain?: string; accentColor: string }) => {
    const created = createCocoWebsite(orgSlug, input)
    setNewModalOpen(false)
    setListNotice(`Created website profile "${created.name}".`)
    onSelectProfile(created.id)
  }

  const handleDuplicate = (profileId: string) => {
    const dup = duplicateCocoWebsite(orgSlug, profileId)
    if (!dup) return
    setListNotice(`Duplicated into "${dup.name}".`)
    onSelectProfile(dup.id)
  }

  if (activeProfile) {
    return (
      <CocoWebsiteStudio
        key={activeProfile.id}
        orgSlug={orgSlug}
        profile={activeProfile}
        canAdmin={canAdmin}
        initialSubTab={initialSubTab}
        onBack={() => onSelectProfile(null)}
        onDuplicate={handleDuplicate}
      />
    )
  }

  return (
    <div data-testid="channel-form-website" className="space-y-4">
      <div className="rounded-xl border border-border-strong/75 bg-card p-5 shadow-xs space-y-4">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/80 pb-4">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-foreground">
              Website deployments ({websites.length})
            </h2>
            <p className="mt-0.5 text-[12.5px] text-muted-foreground">
              Each website keeps its own look, domains, and optional tone without changing Coco&apos;s core agent version.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <ListSearchInput
              ariaLabel="Search website deployments"
              testId="websites-search-input"
              value={query}
              onChange={setQuery}
              placeholder="Search websites…"
              className="w-52"
            />
            {canAdmin ? (
              <button
                type="button"
                data-testid="new-website-btn"
                onClick={() => setNewModalOpen(true)}
                className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3.5 text-[12.5px] font-semibold text-primary-foreground shadow-2xs hover:bg-primary-hover"
              >
                <PlusIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
                New website
              </button>
            ) : (
              <span className="inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-border-strong/80 bg-background px-2.5 text-[12px] font-medium text-muted-foreground">
                <EyeIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                View only
              </span>
            )}
          </div>
        </div>

        {listNotice && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-[12px] font-medium text-foreground/85"
          >
            <span>{listNotice}</span>
            <button
              type="button"
              aria-label="Dismiss notice"
              onClick={() => setListNotice(null)}
              className="cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-muted"
            >
              <XIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Website Profile Cards */}
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border-strong py-10 text-center">
            <GlobeIcon className="mx-auto size-5 text-foreground/50" strokeWidth={1.75} aria-hidden="true" />
            <p className="mt-2 text-[13.5px] font-medium text-foreground">
              {websites.length === 0 ? "No website deployments yet" : "No websites match your search"}
            </p>
            <p className="mt-1 text-[12px] text-muted-foreground">
              Create a named website profile to customize Coco&apos;s embed look, domains, and starter questions.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3" data-testid="websites-profile-list">
            {filtered.map((site) => {
              const meta = statusMeta(site.status)
              const toneLabel =
                site.personality.mode === "override"
                  ? `Custom tone · ${
                      site.personality.preset === "custom"
                        ? "Custom"
                        : PERSONALITY_PRESETS[site.personality.preset].label
                    }`
                  : "Coco default"

              return (
                <article
                  key={site.id}
                  data-testid={`website-card-${site.id}`}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-border-strong/75 bg-background/45 p-4 transition-colors hover:border-border-strong hover:bg-card sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      style={{ backgroundColor: site.look.accentColor }}
                      className="mt-1 size-4 shrink-0 rounded-full ring-2 ring-background shadow-2xs"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-[14px] font-semibold text-foreground">{site.name}</h3>
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium",
                            meta.badge,
                          )}
                        >
                          <span className={cn("size-1.5 rounded-full", meta.dot)} aria-hidden="true" />
                          {meta.label}
                        </span>
                      </div>
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[12px] text-muted-foreground">
                        <span className="tabular-nums">
                          {site.domains.length} {site.domains.length === 1 ? "domain" : "domains"}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{toneLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>{site.advanced.dailyMessageLimit.toLocaleString()} messages/day</span>
                      </p>
                      {site.domains.length > 0 && (
                        <p className="mt-1 truncate font-mono text-[11.5px] text-foreground/70">
                          {site.domains.join(", ")}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      data-testid={`configure-website-${site.id}`}
                      onClick={() => onSelectProfile(site.id)}
                      className="inline-flex h-8 cursor-pointer items-center rounded-lg bg-foreground px-3 text-[12px] font-semibold text-background hover:bg-foreground/90"
                    >
                      Configure
                    </button>

                    {canAdmin && (
                      <>
                        <button
                          type="button"
                          data-testid={`duplicate-website-${site.id}`}
                          onClick={() => handleDuplicate(site.id)}
                          title="Duplicate website profile"
                          className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border-strong/75 bg-card px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
                        >
                          <CopyPlusIcon className="size-3.5 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                          Duplicate
                        </button>
                        <button
                          type="button"
                          data-testid={`toggle-website-${site.id}`}
                          onClick={() => {
                            const updated = toggleCocoWebsiteStatus(orgSlug, site.id)
                            if (updated) {
                              setListNotice(
                                updated.status === "live"
                                  ? `${updated.name} is now Live.`
                                  : `Paused ${updated.name}.`,
                              )
                            }
                          }}
                          className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border-strong/75 bg-card px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
                        >
                          {site.status === "live" ? (
                            <>
                              <PauseIcon className="size-3 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                              Pause
                            </>
                          ) : (
                            <>
                              <PlayIcon className="size-3 text-emerald-600" strokeWidth={1.75} aria-hidden="true" />
                              {site.status === "draft" ? "Publish" : "Resume"}
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${site.name}`}
                          data-testid={`delete-website-${site.id}`}
                          onClick={() => setConfirmDelete(site)}
                          className="grid size-8 cursor-pointer place-items-center rounded-lg border border-border-strong/75 bg-card text-muted-foreground hover:border-destructive/40 hover:bg-danger-soft hover:text-destructive"
                        >
                          <Trash2Icon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>

      {newModalOpen && (
        <NewWebsiteModal onClose={() => setNewModalOpen(false)} onCreate={handleCreate} />
      )}

      {confirmDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-site-title"
          data-testid="delete-website-dialog"
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/25 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-md rounded-xl border border-border-strong bg-card p-5 shadow-lg">
            <h2 id="delete-site-title" className="text-[15px] font-semibold text-foreground">
              Delete {confirmDelete.name}?
            </h2>
            <p className="mt-1.5 text-[13px] text-foreground/80">
              This removes the website profile and disables its embed snippet across {confirmDelete.domains.length}{" "}
              configured {confirmDelete.domains.length === 1 ? "domain" : "domains"}. Coco&apos;s core Brain and other
              websites are not affected.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="h-8 cursor-pointer rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] font-medium text-foreground hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="confirm-delete-website-btn"
                onClick={() => {
                  deleteCocoWebsite(orgSlug, confirmDelete.id)
                  setListNotice(`Deleted "${confirmDelete.name}".`)
                  setConfirmDelete(null)
                }}
                className="h-8 cursor-pointer rounded-lg bg-destructive px-3.5 text-[12.5px] font-semibold text-white hover:opacity-90"
              >
                Delete website
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
