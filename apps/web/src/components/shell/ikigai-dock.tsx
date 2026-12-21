"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { MessageSquareIcon, MicIcon, SquareIcon, XIcon } from "lucide-react"
import { Sheet, SheetContent, SheetTitle } from "../ui/sheet"
import { Portrait } from "../assistant/portrait"
import {
  createBrowserVoiceAdapter,
  isSpeechRecognitionSupported,
  sanitizeSpeechTranscript,
  type VoiceAdapter,
} from "../../lib/pin-widget"
import { VoiceWaveform } from "../pin-widget/voice-waveform"

const widthKey = "wo.ikigai.width"
const defaultWidth = 360
const clamp = (width: number) => Math.max(300, Math.min(560, width))

export const IKIGAI_VOICE_PROMPT_EVENT = "rr:ikigai-voice-prompt"

const DEMO_VOICE_SAMPLE = "Summarize what needs my approval right now and suggest the top priority."

export function IkigaiDock({desktop, panel, onOpen}: {
  desktop: boolean
  panel: (collapse:()=>void,open:boolean)=>ReactNode
  onOpen?: ()=>void
}) {
  const [open, setOpen] = useState(false)
  const [width, setWidth] = useState(defaultWidth)
  const [hovered, setHovered] = useState(false)
  const [listening, setListening] = useState(false)
  const [transcript, setTranscript] = useState("")
  const start = useRef<{x:number; width:number} | null>(null)
  const launcher = useRef<HTMLButtonElement>(null)
  const onOpenRef = useRef(onOpen)
  const voiceRef = useRef<VoiceAdapter | null>(null)
  const transcriptRef = useRef("")
  const fallbackTimerRef = useRef<number | null>(null)
  const hoverCloseTimerRef = useRef<number | null>(null)

  useEffect(() => {
    onOpenRef.current = onOpen
  }, [onOpen])

  const wasOpen=useRef(false)
  useEffect(()=>{
    if(!wasOpen.current && open)onOpenRef.current?.()
    if(wasOpen.current && !open)launcher.current?.focus({preventScroll:true})
    wasOpen.current=open
  },[open])

  const cleanupVoice = () => {
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current)
      fallbackTimerRef.current = null
    }
    voiceRef.current?.dispose()
    voiceRef.current = null
  }

  useEffect(()=>{
    const frame=requestAnimationFrame(()=>{
      try {
        const stored=Number(localStorage.getItem(widthKey))
        if(stored)setWidth(clamp(stored))
      } catch { /* Default width */ }
    })
    function shortcut(event:KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "j") return
      if (document.querySelector('[data-testid="post-editor"]')) return
      event.preventDefault()
      setOpen(value=>!value)
    }
    window.addEventListener("keydown", shortcut)
    return ()=>{
      cancelAnimationFrame(frame)
      window.removeEventListener("keydown", shortcut)
      if (hoverCloseTimerRef.current !== null) window.clearTimeout(hoverCloseTimerRef.current)
      cleanupVoice()
    }
  },[])

  const dispatchVoicePromptAndOpen = (rawText: string) => {
    const clean = sanitizeSpeechTranscript(rawText) || DEMO_VOICE_SAMPLE
    cleanupVoice()
    setListening(false)
    setTranscript("")
    transcriptRef.current = ""
    setHovered(false)
    setOpen(true)
    // Allow dock panel to mount/reveal before submitting the spoken prompt.
    window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent(IKIGAI_VOICE_PROMPT_EVENT, { detail: { text: clean } }))
    }, 120)
  }

  const startDemoVoiceFallback = () => {
    cleanupVoice()
    setListening(true)
    setTranscript("Listening…")
    transcriptRef.current = ""
    fallbackTimerRef.current = window.setTimeout(() => {
      setTranscript(DEMO_VOICE_SAMPLE)
      transcriptRef.current = DEMO_VOICE_SAMPLE
      fallbackTimerRef.current = window.setTimeout(() => {
        dispatchVoicePromptAndOpen(DEMO_VOICE_SAMPLE)
      }, 650)
    }, 1400)
  }

  const handleStartVoice = () => {
    if (listening) {
      const spoken = transcriptRef.current
      dispatchVoicePromptAndOpen(spoken || DEMO_VOICE_SAMPLE)
      return
    }
    setHovered(false)
    setTranscript("")
    transcriptRef.current = ""
    if (!isSpeechRecognitionSupported()) {
      startDemoVoiceFallback()
      return
    }
    setListening(true)
    const adapter = createBrowserVoiceAdapter({ lang: "en-US" })
    voiceRef.current = adapter
    adapter.startListening({
      onInterim: (text) => {
        const clean = sanitizeSpeechTranscript(text)
        if (clean) {
          transcriptRef.current = clean
          setTranscript(clean)
        }
      },
      onFinal: (text) => {
        const clean = sanitizeSpeechTranscript(text)
        if (clean) {
          transcriptRef.current = clean
          setTranscript(clean)
        }
        dispatchVoicePromptAndOpen(clean || transcriptRef.current || DEMO_VOICE_SAMPLE)
      },
      onEnd: () => {
        if (voiceRef.current === adapter) {
          if (transcriptRef.current) {
            dispatchVoicePromptAndOpen(transcriptRef.current)
          } else {
            // Mic ended without speech (e.g. sandboxed/headless) -> graceful demo handoff.
            startDemoVoiceFallback()
          }
        }
      },
      onError: () => {
        if (voiceRef.current === adapter) {
          startDemoVoiceFallback()
        }
      },
    })
  }

  const handleCancelVoice = () => {
    cleanupVoice()
    setListening(false)
    setTranscript("")
    transcriptRef.current = ""
  }

  function close() {
    setOpen(false)
  }
  function persist(next:number) {
    setWidth(clamp(next))
    try { localStorage.setItem(widthKey,String(clamp(next))) } catch { /* Keep the session width */ }
  }
  return <>
    {!open && (
      <div
        data-testid="ikigai-launcher-group"
        className="fixed right-4 bottom-4 z-30 flex flex-col items-end gap-2"
        onMouseEnter={() => {
          if (hoverCloseTimerRef.current !== null) {
            window.clearTimeout(hoverCloseTimerRef.current)
            hoverCloseTimerRef.current = null
          }
          setHovered(true)
        }}
        onMouseLeave={() => {
          hoverCloseTimerRef.current = window.setTimeout(() => setHovered(false), 140)
        }}
      >
        {listening ? (
          <div
            data-testid="ikigai-voice-pill"
            role="status"
            aria-live="polite"
            className="flex max-w-[300px] items-center gap-2.5 rounded-2xl border border-rose-200 bg-white px-3.5 py-2.5 shadow-xl"
          >
            <VoiceWaveform active />
            <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-foreground">
              {transcript || "Listening… speak to Ikigai"}
            </span>
            <button
              type="button"
              aria-label="Finish voice and open Ikigai"
              data-testid="ikigai-voice-finish"
              onClick={() => dispatchVoicePromptAndOpen(transcriptRef.current || DEMO_VOICE_SAMPLE)}
              className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-full bg-primary text-primary-foreground transition hover:bg-primary/90"
            >
              <SquareIcon className="size-3 fill-current" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Cancel voice"
              data-testid="ikigai-voice-cancel"
              onClick={handleCancelVoice}
              className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"
            >
              <XIcon className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div
            data-testid="ikigai-quick-actions"
            className={
              "flex flex-col items-end gap-1.5 transition-all duration-150 " +
              (hovered
                ? "pointer-events-auto translate-y-0 opacity-100"
                : "pointer-events-none translate-y-1.5 opacity-0")
            }
          >
            <button
              type="button"
              data-testid="ikigai-action-voice"
              aria-label="Voice with Ikigai"
              onClick={handleStartVoice}
              className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border border-border/90 bg-white pr-3.5 pl-2.5 text-[12.5px] font-medium text-foreground shadow-md transition hover:-translate-y-0.5 hover:border-rose-300 hover:text-primary hover:shadow-lg"
            >
              <span className="grid size-6 place-items-center rounded-full bg-rose-50 text-primary">
                <MicIcon className="size-3.5" aria-hidden="true" />
              </span>
              <span>Voice</span>
            </button>
            <button
              type="button"
              data-testid="ikigai-action-ask"
              aria-label="Ask Iki"
              onClick={() => {
                setHovered(false)
                setOpen(true)
              }}
              className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border border-border/90 bg-white pr-3.5 pl-2.5 text-[12.5px] font-medium text-foreground shadow-md transition hover:-translate-y-0.5 hover:border-zinc-300 hover:shadow-lg"
            >
              <span className="grid size-6 place-items-center rounded-full bg-zinc-100 text-foreground">
                <MessageSquareIcon className="size-3.5" aria-hidden="true" />
              </span>
              <span>Ask Iki</span>
            </button>
          </div>
        )}

        <button
          ref={launcher}
          type="button"
          aria-label="Open Ikigai"
          data-testid="ikigai-toggle"
          onClick={() => {
            if (listening) {
              dispatchVoicePromptAndOpen(transcriptRef.current || DEMO_VOICE_SAMPLE)
            } else {
              setHovered(false)
              setOpen(true)
            }
          }}
          className={
            "grid size-12 cursor-pointer place-items-center rounded-full border bg-white p-1 shadow-lg transition hover:-translate-y-0.5 hover:shadow-xl focus-visible:ring-2 focus-visible:ring-zinc-400 " +
            (listening ? "border-primary ring-4 ring-rose-100" : "border-rose-200")
          }
        >
          <Portrait />
        </button>
      </div>
    )}
    {desktop ? (
      <aside hidden={!open} data-testid="pin-floating-root" style={{width}} className="relative h-full min-h-0 shrink-0 border-l bg-background">
        <div role="separator" tabIndex={0} aria-label="Resize Ikigai" aria-orientation="vertical"
          aria-valuenow={width} aria-valuemin={300} aria-valuemax={560} title="Drag to resize · Double-click to reset"
          className="absolute inset-y-0 -left-1 z-10 w-2 cursor-col-resize touch-none select-none hover:bg-zinc-300/60 focus-visible:bg-zinc-300"
          onPointerDown={e=>{
            start.current={x:e.clientX,width}
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={e=>{
            if(start.current) setWidth(clamp(start.current.width+start.current.x-e.clientX))
          }}
          onLostPointerCapture={()=>{start.current=null;persist(width)}}
          onDoubleClick={()=>persist(defaultWidth)}
          onKeyDown={e=>{
            if(e.key==="ArrowLeft")persist(width+20)
            if(e.key==="ArrowRight")persist(width-20)
            if(e.key==="Home")persist(defaultWidth)
          }}
        />
        {panel(close,open)}
      </aside>
    ) : (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" showCloseButton={false} className="w-[min(93vw,360px)] gap-0 p-0">
          <SheetTitle className="sr-only">Ikigai</SheetTitle>
          {panel(close,open)}
        </SheetContent>
      </Sheet>
    )}
  </>
}
