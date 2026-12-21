"use client"

import * as React from "react"
import { MicIcon, SquareIcon, XIcon } from "lucide-react"
import {
  createBrowserVoiceAdapter,
  isSpeechRecognitionSupported,
  sanitizeSpeechTranscript,
  type VoiceAdapter,
  type VoiceLanguage,
} from "../../lib/pin-widget"
import { cn } from "../../lib/utils"

const BAR_HEIGHTS = [40, 85, 60, 100, 50] as const

export function VoiceWaveform({
  active = true,
  className,
}: {
  active?: boolean
  className?: string
}) {
  return (
    <span
      data-testid="voice-waveform"
      aria-hidden="true"
      className={cn("inline-flex h-4 items-center gap-[2.5px]", className)}
    >
      {BAR_HEIGHTS.map((pct, idx) => (
        <span
          key={idx}
          style={{
            height: `${pct}%`,
            animationDelay: `${idx * 110}ms`,
          }}
          className={cn(
            "w-[2.5px] rounded-full bg-primary transition-transform",
            active && "motion-safe:animate-pulse",
          )}
        />
      ))}
    </span>
  )
}

export function VoiceLangToggle({
  lang,
  onChange,
}: {
  lang: VoiceLanguage
  onChange: (next: VoiceLanguage) => void
}) {
  return (
    <div
      role="group"
      aria-label="Voice language"
      className="inline-flex rounded-md border border-border-strong/75 bg-muted/40 p-0.5 text-[10.5px] font-semibold"
    >
      {(
        [
          { id: "en-US", label: "EN" },
          { id: "vi-VN", label: "VI" },
        ] as const
      ).map((opt) => (
        <button
          key={opt.id}
          type="button"
          data-testid={`voice-lang-${opt.label.toLowerCase()}`}
          onClick={() => onChange(opt.id)}
          className={cn(
            "h-5 cursor-pointer rounded px-1.5 transition-colors",
            lang === opt.id ? "bg-card text-foreground shadow-2xs" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  )
}

/**
 * Reusable Voice Dictation hook for ChatComposer (Home + Conversation)
 * appending live speech transcript cleanly into the composer textarea.
 */
export function useComposerVoiceDictation({
  value,
  onAppendText,
  disabled = false,
}: {
  value: string
  onAppendText: (nextText: string) => void
  disabled?: boolean
}) {
  const [listening, setListening] = React.useState(false)
  const [lang, setLang] = React.useState<VoiceLanguage>("en-US")
  const [interimText, setInterimText] = React.useState("")
  const [notice, setNotice] = React.useState<string | null>(null)
  const adapterRef = React.useRef<VoiceAdapter | null>(null)
  const baseValueRef = React.useRef("")
  const sessionTranscriptRef = React.useRef("")
  const onAppendRef = React.useRef(onAppendText)

  const joinBaseAndTranscript = (base: string, spoken: string): string => {
    const cleanSpoken = sanitizeSpeechTranscript(spoken)
    if (!cleanSpoken) return base
    return base ? `${base} ${cleanSpoken}`.trim() : cleanSpoken
  }

  React.useEffect(() => {
    onAppendRef.current = onAppendText
  }, [onAppendText])

  React.useEffect(() => {
    return () => {
      adapterRef.current?.dispose()
      adapterRef.current = null
    }
  }, [])

  const start = React.useCallback(() => {
    if (disabled) return
    setNotice(null)
    if (!isSpeechRecognitionSupported()) {
      setNotice("Browser voice input is unavailable here — you can type directly in the box below.")
      return
    }
    adapterRef.current?.dispose()
    const adapter = createBrowserVoiceAdapter({ lang })
    adapterRef.current = adapter
    baseValueRef.current = value.trimEnd()
    sessionTranscriptRef.current = ""
    setInterimText("")
    const started = adapter.startListening({
      onInterim: (text) => {
        const clean = sanitizeSpeechTranscript(text)
        sessionTranscriptRef.current = clean
        setInterimText(clean)
      },
      onFinal: (finalText) => {
        const clean = sanitizeSpeechTranscript(finalText)
        if (!clean) return
        sessionTranscriptRef.current = clean
        setInterimText("")
        onAppendRef.current(joinBaseAndTranscript(baseValueRef.current, clean))
      },
      onEnd: () => {
        setListening(false)
        setInterimText("")
        sessionTranscriptRef.current = ""
      },
      onError: (msg) => {
        setListening(false)
        setInterimText("")
        sessionTranscriptRef.current = ""
        setNotice(msg)
      },
    })
    setListening(started)
  }, [disabled, lang, value])

  const done = React.useCallback(() => {
    const spoken = sanitizeSpeechTranscript(sessionTranscriptRef.current || interimText)
    if (spoken) {
      onAppendRef.current(joinBaseAndTranscript(baseValueRef.current, spoken))
    }
    adapterRef.current?.stopListening()
    setListening(false)
    setInterimText("")
    sessionTranscriptRef.current = ""
  }, [interimText])

  const cancel = React.useCallback(() => {
    adapterRef.current?.cancelListening()
    setListening(false)
    setInterimText("")
    sessionTranscriptRef.current = ""
  }, [])

  const switchLang = React.useCallback(
    (next: VoiceLanguage) => {
      setLang(next)
      adapterRef.current?.setLang(next)
    },
    [],
  )

  return {
    listening,
    lang,
    interimText,
    notice,
    clearNotice: () => setNotice(null),
    start,
    done,
    cancel,
    switchLang,
    toggle: () => (listening ? done() : start()),
  }
}

export function ComposerVoiceBar({
  listening,
  lang,
  interimText,
  notice,
  onLangChange,
  onDone,
  onCancel,
  onDismissNotice,
}: {
  listening: boolean
  lang: VoiceLanguage
  interimText: string
  notice: string | null
  onLangChange: (lang: VoiceLanguage) => void
  onDone: () => void
  onCancel: () => void
  onDismissNotice: () => void
}) {
  if (!listening && !notice) return null

  if (!listening && notice) {
    return (
      <div
        role="status"
        data-testid="composer-voice-notice"
        className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-border-strong/75 bg-muted/40 px-3 py-1.5 text-[12px] text-foreground/85"
      >
        <span>{notice}</span>
        <button
          type="button"
          aria-label="Dismiss voice notice"
          onClick={onDismissNotice}
          className="cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <XIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
    )
  }

  return (
    <div
      role="status"
      data-testid="composer-voice-bar"
      className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/35 bg-primary-soft/35 px-3 py-2 text-[12px]"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <span className="relative grid size-6 shrink-0 place-items-center rounded-full bg-primary/15">
          <VoiceWaveform active />
        </span>
        <span className="shrink-0 font-semibold text-foreground">
          Listening ({lang === "en-US" ? "EN" : "VI"})…
        </span>
        {interimText && (
          <span className="min-w-0 truncate text-foreground/75 italic">{interimText}</span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <VoiceLangToggle lang={lang} onChange={onLangChange} />
        <button
          type="button"
          data-testid="composer-voice-done"
          onClick={onDone}
          className="inline-flex h-6.5 cursor-pointer items-center gap-1 rounded-md bg-primary px-2.5 text-[11.5px] font-semibold text-primary-foreground hover:bg-primary-hover"
        >
          <SquareIcon className="size-2.5 fill-current" aria-hidden="true" />
          Done
        </button>
        <button
          type="button"
          data-testid="composer-voice-cancel"
          onClick={onCancel}
          className="inline-flex h-6.5 cursor-pointer items-center rounded-md border border-border-strong/80 bg-card px-2 text-[11.5px] font-medium text-foreground hover:bg-muted"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}

export function ComposerVoiceButton({
  listening,
  disabled,
  onClick,
}: {
  listening: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      data-testid="composer-voice-btn"
      aria-label={listening ? "Finish voice dictation" : "Ask by voice (EN)"}
      title={listening ? "Finish voice dictation" : "Voice input (EN)"}
      aria-pressed={listening}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg border transition-colors",
        "outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/35",
        listening
          ? "border-primary/50 bg-primary-soft text-primary"
          : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground",
        disabled && "cursor-not-allowed opacity-50",
      )}
    >
      <MicIcon className="size-4" strokeWidth={1.85} aria-hidden="true" />
    </button>
  )
}
