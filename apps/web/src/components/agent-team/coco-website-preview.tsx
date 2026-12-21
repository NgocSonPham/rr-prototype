"use client"

import * as React from "react"
import {
  ChevronDownIcon,
  ChevronUpIcon,
  GlobeIcon,
  MessageSquareIcon,
  RotateCcwIcon,
  SendIcon,
  ShieldCheckIcon,
} from "lucide-react"
import { recallCompanyBrain } from "../../lib/company-brain"
import { cn } from "../../lib/utils"
import { AgentArt } from "../agent-art"
import { useLiveCompanyBrain } from "../company-brain/company-brain-graph"
import {
  matchPageGreeting,
  panelFontFamily,
  PERSONALITY_PRESETS,
  type CocoWebsiteProfile,
} from "./coco-websites-store"

type PracticeMessage = {
  id: string
  role: "visitor" | "coco"
  text: string
  sources?: Array<{ id: string; title: string; visibility: string }>
  blockedInternalCount?: number
  toneLabel?: string
}

function buildGroundedPreviewReply(
  orgSlug: string,
  profile: CocoWebsiteProfile,
  prompt: string,
  brainState: ReturnType<typeof useLiveCompanyBrain>,
): Omit<PracticeMessage, "id" | "role"> {
  const recall = recallCompanyBrain(brainState, prompt, {
    audience: "public",
    channel: "website",
    agentId: "coco",
  })

  const toneLabel =
    profile.personality.mode === "override"
      ? `Custom · ${
          profile.personality.preset === "custom"
            ? `Warmth ${profile.personality.sliders.warmth}`
            : PERSONALITY_PRESETS[profile.personality.preset].label
        }`
      : "Coco default"

  const hits = recall.hits.slice(0, 2)
  const highWarmth = profile.personality.mode === "override" && profile.personality.sliders.warmth >= 70
  const formal = profile.personality.mode === "override" && profile.personality.sliders.formality >= 70

  let replyText: string
  if (hits.length > 0) {
    const lead = hits[0]!
    const opener = highWarmth
      ? "Happy to help with that. "
      : formal
        ? "Here is the verified summary: "
        : ""
    const cta =
      profile.advanced.handoffToCleo && /book|team|company|bulk|walkthrough|workshop|demo/i.test(prompt)
        ? " If you share your email or team size, I can hand this directly to Cleo for follow-up."
        : ""
    replyText = `${opener}${lead.snippet}${cta}`
  } else {
    replyText =
      profile.advanced.replyMode === "ask_go"
        ? `I drafted a reply for "${prompt}" grounded in ${profile.name} public knowledge and queued it for human GO review before sending.`
        : `I checked ${profile.name}'s Public & Website knowledge and did not find an exact match for "${prompt}". Share your email if you would like our team to follow up directly.`
  }

  return {
    text: replyText,
    sources: hits.map((h) => ({ id: h.sourceId, title: h.title, visibility: h.visibility })),
    blockedInternalCount: recall.blockedInternalCount,
    toneLabel,
  }
}

export function CocoWebsitePreview({
  orgSlug,
  draftProfile,
  savedProfile,
  previewMode,
  onPreviewModeChange,
  simulatedPath,
}: {
  orgSlug: string
  draftProfile: CocoWebsiteProfile
  savedProfile: CocoWebsiteProfile
  previewMode: "live_preview" | "practice_chat"
  onPreviewModeChange: (mode: "live_preview" | "practice_chat") => void
  simulatedPath: string
}) {
  const brainState = useLiveCompanyBrain(orgSlug)
  const [sourceVariant, setSourceVariant] = React.useState<"draft" | "live">("draft")
  const [messages, setMessages] = React.useState<PracticeMessage[]>([])
  const [input, setInput] = React.useState("")
  const [expandedSourcesId, setExpandedSourcesId] = React.useState<string | null>(null)
  const msgSeqRef = React.useRef(0)

  const activeProfile = sourceVariant === "live" ? savedProfile : draftProfile
  const { look } = activeProfile
  const matchedGreeting = matchPageGreeting(look, simulatedPath)
  const activeQuestions = look.starterQuestions.map((q) => q.trim()).filter(Boolean).slice(0, 3)
  const primaryDomain = activeProfile.domains[0] ?? `${activeProfile.slug}.example`

  const sendPracticePrompt = (text: string) => {
    const trimmed = text.trim()
    if (!trimmed) return
    onPreviewModeChange("practice_chat")
    const reply = buildGroundedPreviewReply(orgSlug, activeProfile, trimmed, brainState)
    msgSeqRef.current += 1
    const seq = msgSeqRef.current
    setMessages((prev) => [
      ...prev,
      { id: `v-${seq}`, role: "visitor", text: trimmed },
      { id: `c-${seq}`, role: "coco", ...reply },
    ])
    setInput("")
  }

  return (
    <section
      data-testid="coco-website-preview"
      className="flex min-h-[460px] flex-col overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs lg:h-full lg:min-h-0"
    >
      {/* Top Preview Switcher Bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/80 bg-muted/20 px-4 py-2.5">
        <div
          role="tablist"
          aria-label="Preview mode"
          className="inline-flex rounded-lg border border-border-strong/70 bg-muted/40 p-0.5"
        >
          {(
            [
              { id: "live_preview", label: "Live preview" },
              { id: "practice_chat", label: "Practice chat" },
            ] as const
          ).map((tab) => {
            const active = previewMode === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`preview-mode-${tab.id}`}
                onClick={() => onPreviewModeChange(tab.id)}
                className={cn(
                  "h-7 cursor-pointer rounded-md px-2.5 text-[12px] font-medium transition-colors outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/35",
                  active ? "bg-card text-foreground shadow-2xs" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
              </button>
            )
          })}
        </div>

        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label="Preview state"
            className="inline-flex rounded-lg border border-border-strong/70 bg-muted/40 p-0.5 text-[11.5px]"
          >
            {(["draft", "live"] as const).map((variant) => {
              const active = sourceVariant === variant
              return (
                <button
                  key={variant}
                  type="button"
                  data-testid={`preview-variant-${variant}`}
                  onClick={() => setSourceVariant(variant)}
                  className={cn(
                    "h-6 cursor-pointer rounded-md px-2 font-medium capitalize transition-colors",
                    active ? "bg-card text-foreground shadow-2xs" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {variant}
                </button>
              )
            })}
          </div>

          {previewMode === "practice_chat" && messages.length > 0 && (
            <button
              type="button"
              data-testid="practice-chat-reset"
              onClick={() => {
                setMessages([])
                setExpandedSourcesId(null)
              }}
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border-strong/75 bg-card px-2 text-[11.5px] font-medium text-foreground hover:bg-muted"
            >
              <RotateCcwIcon className="size-3 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Simulated Website Backdrop + Embedded Chat Widget */}
      <div className="relative flex min-h-0 flex-1 flex-col justify-between overflow-y-auto overscroll-contain bg-muted/35 p-4 sm:p-5">
        {/* Simulated Address Pill */}
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card/90 px-2.5 py-1 font-mono text-[11px] text-muted-foreground">
            <GlobeIcon className="size-3 text-foreground/55" strokeWidth={1.75} aria-hidden="true" />
            {primaryDomain}
            {simulatedPath}
          </span>
          {matchedGreeting.matchedPattern && (
            <span className="rounded-md bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
              Page rule: {matchedGreeting.matchedPattern}
            </span>
          )}
        </div>

        {/* Realistic Embedded Widget Frame */}
        <div
          data-testid="coco-widget-frame"
          style={{
            fontFamily: panelFontFamily(look.font),
            backgroundColor: look.panelBackground || "#ffffff",
            borderColor: look.panelBorder || "#e2e8f0",
          }}
          className={cn(
            "mx-auto flex min-h-0 w-full max-w-[390px] flex-1 flex-col overflow-hidden rounded-2xl border transition-shadow",
            look.shadow ? "shadow-lg" : "shadow-none",
          )}
        >
          {/* Widget Header */}
          <div
            data-testid="coco-widget-header"
            style={{ backgroundColor: look.accentColor }}
            className="flex shrink-0 items-center justify-between gap-3 px-4 py-3 text-white"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="size-8 shrink-0 overflow-hidden rounded-full bg-white/95 p-0.5 ring-1 ring-white/40">
                <AgentArt id="coco" size={28} />
              </div>
              <div className="min-w-0">
                <div className="truncate text-[13.5px] font-semibold leading-tight">
                  {look.displayName || "Coco"}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-white/80">
                  <span className="size-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                  <span>
                    {activeProfile.status === "paused"
                      ? "Paused on site"
                      : previewMode === "practice_chat"
                        ? "Practice chat · Public Brain"
                        : "Online now"}
                  </span>
                </div>
              </div>
            </div>
            <span className="rounded-md bg-white/15 px-1.5 py-0.5 text-[10.5px] font-medium text-white/90">
              {activeProfile.personality.mode === "override" ? "Custom tone" : "Coco default"}
            </span>
          </div>

          {/* Widget Body */}
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-3.5">
            {/* Welcome / Active Page Greeting Bubble */}
            <div className="flex items-start gap-2">
              <div className="mt-0.5 size-6 shrink-0 overflow-hidden rounded-full border border-border bg-card">
                <AgentArt id="coco" size={22} />
              </div>
              <div
                data-testid="coco-widget-greeting"
                className="max-w-[85%] rounded-2xl rounded-tl-sm border border-border/80 bg-muted/45 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-foreground"
              >
                {matchedGreeting.message}
              </div>
            </div>

            {/* Starter Questions (clickable in both Live preview & Practice chat) */}
            {(previewMode === "live_preview" || messages.length === 0) && activeQuestions.length > 0 && (
              <div className="flex flex-col items-end gap-1.5 pt-1" data-testid="coco-widget-starters">
                {activeQuestions.map((q, idx) => (
                  <button
                    key={`${idx}-${q}`}
                    type="button"
                    data-testid={`preview-starter-${idx}`}
                    onClick={() => sendPracticePrompt(q)}
                    style={{ borderColor: `${look.accentColor}40`, color: look.accentColor }}
                    className="max-w-[88%] cursor-pointer rounded-xl border bg-card px-3 py-1.5 text-left text-[12px] font-medium transition-colors hover:bg-muted/50"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            {/* Practice Chat Transcript */}
            {previewMode === "practice_chat" &&
              messages.map((msg) =>
                msg.role === "visitor" ? (
                  <div key={msg.id} className="flex justify-end">
                    <div
                      style={{ backgroundColor: look.accentColor }}
                      className="max-w-[85%] rounded-2xl rounded-tr-sm px-3.5 py-2 text-[12.5px] leading-relaxed text-white"
                    >
                      {msg.text}
                    </div>
                  </div>
                ) : (
                  <div key={msg.id} className="flex flex-col gap-1.5">
                    <div className="flex items-start gap-2">
                      <div className="mt-0.5 size-6 shrink-0 overflow-hidden rounded-full border border-border bg-card">
                        <AgentArt id="coco" size={22} />
                      </div>
                      <div
                        data-testid="practice-chat-reply"
                        className="max-w-[86%] rounded-2xl rounded-tl-sm border border-border/80 bg-muted/45 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-foreground"
                      >
                        {msg.text}
                      </div>
                    </div>

                    {/* Collapsible Sources Used + Blocked Internal Trace */}
                    <div className="pl-8">
                      <button
                        type="button"
                        data-testid="practice-sources-toggle"
                        onClick={() =>
                          setExpandedSourcesId((cur) => (cur === msg.id ? null : msg.id))
                        }
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                      >
                        <ShieldCheckIcon
                          className="size-3 text-emerald-600"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span>
                          Sources used ({msg.sources?.length ?? 0} Public · {msg.blockedInternalCount ?? 0} internal
                          blocked)
                        </span>
                        {expandedSourcesId === msg.id ? (
                          <ChevronUpIcon className="size-3" strokeWidth={1.75} aria-hidden="true" />
                        ) : (
                          <ChevronDownIcon className="size-3" strokeWidth={1.75} aria-hidden="true" />
                        )}
                      </button>

                      {expandedSourcesId === msg.id && (
                        <div className="mt-1.5 space-y-1 rounded-lg border border-border bg-card p-2.5 text-[11.5px]">
                          <div className="text-[11px] text-muted-foreground">
                            Tone: <strong className="font-medium text-foreground">{msg.toneLabel}</strong>
                          </div>
                          {msg.sources && msg.sources.length > 0 ? (
                            msg.sources.map((src) => (
                              <div key={src.id} className="flex items-center justify-between gap-2 text-foreground/85">
                                <span className="truncate">{src.title}</span>
                                <span className="shrink-0 rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 capitalize dark:text-emerald-400">
                                  {src.visibility}
                                </span>
                              </div>
                            ))
                          ) : (
                            <p className="text-muted-foreground">No matching public sources; fallback response used.</p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ),
              )}
          </div>

          {/* Widget Composer + AI Notice Footer */}
          <div className="shrink-0 border-t border-border/80 bg-card/90 p-3">
            <form
              onSubmit={(e) => {
                e.preventDefault()
                sendPracticePrompt(input)
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                aria-label="Practice chat message"
                data-testid="practice-chat-input"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Type a visitor question…"
                className="h-8.5 min-w-0 flex-1 rounded-lg border border-border-strong/75 bg-background/70 px-3 text-[12.5px] text-foreground placeholder:text-faint focus:border-primary/50 focus:bg-card focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Send practice message"
                data-testid="practice-chat-send"
                style={{ backgroundColor: look.accentColor }}
                className="grid size-8.5 shrink-0 cursor-pointer place-items-center rounded-lg text-white transition-opacity hover:opacity-90"
              >
                <SendIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </form>
            {look.aiNoticeEnabled && look.aiNoticeText.trim() && (
              <p
                data-testid="coco-widget-ai-notice"
                className="mt-2 text-center text-[10.5px] leading-snug text-muted-foreground"
              >
                {look.aiNoticeText}
              </p>
            )}
          </div>
        </div>

        {/* Bottom-Right Floating Launcher Preview */}
        <div className="mt-3 flex items-center justify-end">
          <div
            data-testid="coco-widget-launcher"
            style={{ backgroundColor: look.accentColor }}
            className="inline-flex h-10 items-center gap-2 rounded-full px-3.5 text-[12.5px] font-semibold text-white shadow-md"
          >
            <MessageSquareIcon className="size-4" strokeWidth={1.85} aria-hidden="true" />
            {look.showLauncherLabel && look.launcherLabel.trim() && (
              <span>{look.launcherLabel}</span>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
