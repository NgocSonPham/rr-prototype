import type {
  VoiceAdapter,
  VoiceAdapterMode,
  VoiceLanguage,
  VoiceListenCallbacks,
  VoiceReplyAnalysis,
  VoiceReplyReason,
  VoiceSpeakCallbacks,
} from "./types"

const SPEECH_CUE = " I opened the details on screen for you."
const MAX_SPEECH_CHARS = 280
const LONG_REPLY_CHARS = 480

const ARTIFACT_RE =
  /<rr_artifact\b|<!--\s*rr:artifact|rr-artifact\b|"(?:type|kind)"\s*:\s*"artifact"|"rr_artifact"\s*:/i
const MULTI_AGENT_RE = /<!--\s*rr:multi-agent|<!--rr:multi-agent|rr_multi_agent|<!--\s*rr:agents:v1:/i
const CODE_FENCE_RE = /```/
const TABLE_RE = /(?:^|\n)\s*\|?(?:[^\n|]*\|)+[^\n]*\n\s*\|?\s*:?-{3,}:?\s*\|/
const IMAGE_RE = /!\[[^\]]*\]\([^)]+\)/g
const IMAGE_TEST_RE = /!\[[^\]]*\]\([^)]+\)/
const MARKDOWN_LINK_RE = /\[[^\]]+\]\([^)]+\)/
const BARE_URL_RE = /https?:\/\/\S+/i
const LIST_ITEM_RE = /^\s*(?:[-*+•]|\d+[.)])\s+\S+/gm

const ASR_CONTROL_TOKEN_RE = /<\/?s>|\[(?:blank_audio|inaudible|silence)\]/gi

/** Remove stray ASR control tokens (e.g. `</S>`, `<s>`) and normalize spacing. */
export function sanitizeSpeechTranscript(text: string): string {
  if (typeof text !== "string") return ""
  return text.replace(ASR_CONTROL_TOKEN_RE, " ").replace(/\s+/g, " ").trim()
}

function normalizeWordForOverlap(word: string): string {
  return word.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")
}

/**
 * Merge speech recognition result segments into a single clean transcript without
 * duplicating cumulative chunks or overlapping phrase boundaries emitted by
 * continuous-mode browser ASR engines.
 */
export function mergeSpeechSegments(segments: readonly string[]): string {
  let mergedWords: string[] = []

  for (const raw of segments) {
    const clean = sanitizeSpeechTranscript(raw)
    if (!clean) continue
    const nextWords = clean.split(" ")
    if (mergedWords.length === 0) {
      mergedWords = nextWords
      continue
    }

    const mergedNorm = mergedWords.map(normalizeWordForOverlap)
    const nextNorm = nextWords.map(normalizeWordForOverlap)

    // Cumulative segment that already starts with the entire accumulated transcript.
    if (
      nextNorm.length >= mergedNorm.length &&
      mergedNorm.every((w, idx) => w === nextNorm[idx])
    ) {
      mergedWords = nextWords
      continue
    }

    // Exact trailing duplicate of a multi-word phrase (common in Safari/macOS continuous ASR).
    if (
      nextNorm.length >= 2 &&
      mergedNorm.length >= nextNorm.length &&
      nextNorm.every((w, idx) => w === mergedNorm[mergedNorm.length - nextNorm.length + idx])
    ) {
      continue
    }

    // Check suffix-prefix overlap (>= 2 words) so boundary revisions don't double phrases.
    const maxOverlap = Math.min(mergedNorm.length, nextNorm.length)
    let overlap = 0
    for (let len = maxOverlap; len >= 2; len--) {
      let matches = true
      for (let i = 0; i < len; i++) {
        if (mergedNorm[mergedNorm.length - len + i] !== nextNorm[i]) {
          matches = false
          break
        }
      }
      if (matches) {
        overlap = len
        break
      }
    }

    if (overlap > 0) {
      mergedWords = [...mergedWords, ...nextWords.slice(overlap)]
    } else {
      mergedWords = [...mergedWords, ...nextWords]
    }
  }

  return mergedWords.join(" ").trim()
}

/** Strip markdown/visual content down to plain speakable text. */
export function stripForSpeech(replyText: string): string {
  if (typeof replyText !== "string") return ""
  let clean = replyText
  // Remove artifact blocks and internal envelopes/markers.
  clean = clean.replace(/<rr_artifact\b[\s\S]*?(?:<\/rr_artifact>|$)/gi, " ")
  clean = clean.replace(/<!--\s*rr:[\s\S]*?-->/gi, " ")
  clean = clean.replace(/^.*\brr_multi_agent\b.*$/gm, " ")
  // Remove fenced code blocks (closed or unclosed).
  clean = clean.replace(/(?:```|~~~)[\s\S]*?(?:(?:```|~~~)|$)/g, " ")
  // Remove markdown table rows and separator lines.
  clean = clean.replace(/^\s*\|.*\|\s*$/gm, " ")
  clean = clean.replace(/^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/gm, " ")
  // Images and links.
  clean = clean.replace(IMAGE_RE, " ")
  clean = clean.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
  clean = clean.replace(/https?:\/\/\S+/gi, " ")
  // HTML comments and tags.
  clean = clean.replace(/<!--[\s\S]*?-->/g, " ")
  clean = clean.replace(/<[^>]+>/g, " ")
  // Markdown formatting.
  clean = clean.replace(/^\s{0,3}#{1,6}\s+/gm, "")
  clean = clean.replace(/\s+#+\s*$/gm, "")
  clean = clean.replace(/^\s*>\s?/gm, "")
  clean = clean.replace(/`([^`]+)`/g, "$1")
  clean = clean.replace(/[*_~]+/g, "")
  clean = clean.replace(/^\s*(?:[-*+•]|\d+[.)])\s+/gm, "")
  clean = clean.replace(/^\s*[-*_]{3,}\s*$/gm, "")
  clean = clean.replace(/\s+/g, " ").trim()
  clean = clean.replace(/\s+([.,!?;:])/g, "$1")
  return clean
}

function capSpokenText(text: string, maxLength: number): string {
  const clean = text.trim()
  if (clean.length <= maxLength) return clean
  const slice = clean.slice(0, maxLength)
  const boundaries = [...slice.matchAll(/[.!?](?=\s|$)/g)]
  let cut = -1
  for (const match of boundaries) {
    const end = (match.index ?? 0) + 1
    if (end >= Math.floor(maxLength * 0.5) && end <= maxLength) cut = end
  }
  if (cut > 0) return slice.slice(0, cut).trim()
  const lastSpace = slice.lastIndexOf(" ")
  const base =
    lastSpace > Math.floor(maxLength * 0.4) ? slice.slice(0, lastSpace) : slice.slice(0, maxLength - 1)
  return `${base.trimEnd()}…`
}

/** Pure, deterministic reply analyzer for Voice Tier 1 (no browser APIs). */
export function analyzeReplyForVoice(replyText: string): VoiceReplyAnalysis {
  const raw = typeof replyText === "string" ? replyText : ""
  const withoutCode = raw.replace(/(?:```|~~~)[\s\S]*?(?:(?:```|~~~)|$)/g, " ")
  const withoutImages = withoutCode.replace(IMAGE_RE, " ")
  const plainText = stripForSpeech(raw)

  const hasArtifact = ARTIFACT_RE.test(raw)
  const hasMultiAgent = MULTI_AGENT_RE.test(raw)
  const hasCode = CODE_FENCE_RE.test(raw)
  const hasTable = TABLE_RE.test(withoutCode)
  const hasImage = IMAGE_TEST_RE.test(raw)
  const hasLinks =
    BARE_URL_RE.test(withoutImages) || MARKDOWN_LINK_RE.test(withoutImages)
  const listItems = withoutCode.match(LIST_ITEM_RE) ?? []
  const hasList = listItems.length >= 4

  const reasons: VoiceReplyReason[] = []
  if (hasArtifact) reasons.push("artifact")
  if (hasTable) reasons.push("table")
  if (hasCode) reasons.push("code")
  if (hasList) reasons.push("list")
  if (hasLinks) reasons.push("links")
  if (hasImage) reasons.push("image")
  if (hasMultiAgent) reasons.push("multi_agent")
  if (plainText.length > LONG_REPLY_CHARS) reasons.push("long_reply")

  const visualStripped =
    hasArtifact || hasTable || hasCode || hasImage || hasLinks || hasMultiAgent
  let spokenSummary: string
  if (visualStripped) {
    const bodyBudget = Math.max(40, MAX_SPEECH_CHARS - SPEECH_CUE.length)
    const body = capSpokenText(plainText, bodyBudget)
    spokenSummary = body ? `${body}${SPEECH_CUE}` : SPEECH_CUE.trim()
  } else {
    spokenSummary = capSpokenText(plainText, MAX_SPEECH_CHARS)
  }

  return {
    shouldAutoOpenWidget: reasons.length > 0,
    reasons,
    spokenSummary,
    hasArtifact,
    hasTable,
    hasCode,
    hasList,
    hasLinks,
    hasImage,
  }
}

/* -------------------------------------------------------------------------- */
/* Browser capability detection (SSR-safe)                                    */
/* -------------------------------------------------------------------------- */

type SpeechRecognitionResultLike = {
  isFinal: boolean
  0: { transcript: string }
}

type SpeechRecognitionEventLike = {
  resultIndex?: number
  results: ArrayLike<SpeechRecognitionResultLike>
}

type SpeechRecognitionErrorEventLike = {
  error?: string
  message?: string
}

type SpeechRecognitionLike = {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives?: number
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null
  onend: (() => void) | null
  onstart?: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike

type SpeechSynthesisVoiceLike = {
  name: string
  lang: string
  default?: boolean
}

type SpeechSynthesisUtteranceLike = {
  text: string
  lang: string
  rate: number
  pitch: number
  voice: SpeechSynthesisVoiceLike | null
  onstart: (() => void) | null
  onend: (() => void) | null
  onerror: ((event?: { error?: string }) => void) | null
}

type SpeechSynthesisUtteranceCtor = new (text?: string) => SpeechSynthesisUtteranceLike

type SpeechSynthesisLike = {
  getVoices: () => SpeechSynthesisVoiceLike[]
  speak: (utterance: SpeechSynthesisUtteranceLike) => void
  cancel: () => void
}

type SpeechWindow = {
  SpeechRecognition?: SpeechRecognitionCtor
  webkitSpeechRecognition?: SpeechRecognitionCtor
  speechSynthesis?: SpeechSynthesisLike
  SpeechSynthesisUtterance?: SpeechSynthesisUtteranceCtor
}

function speechWindow(): SpeechWindow | null {
  if (typeof window === "undefined") return null
  return window as unknown as SpeechWindow
}

export function isSpeechRecognitionSupported(): boolean {
  const win = speechWindow()
  if (!win) return false
  return (
    typeof win.SpeechRecognition === "function" ||
    typeof win.webkitSpeechRecognition === "function"
  )
}

export function isSpeechSynthesisSupported(): boolean {
  const win = speechWindow()
  if (!win) return false
  return Boolean(win.speechSynthesis) && typeof win.SpeechSynthesisUtterance === "function"
}

function friendlyRecognitionError(code: string): string {
  const key = code.toLowerCase()
  if (key.includes("not-allowed") || key.includes("permission")) {
    return "Microphone permission was denied. Enable microphone access and try again."
  }
  if (key.includes("no-speech")) return "No speech was detected. Please try again."
  if (key.includes("audio-capture")) return "No microphone was found on this device."
  if (key.includes("network")) {
    return "Voice input needs a network connection. Check your connection and try again."
  }
  if (key.includes("aborted")) return "Voice input was stopped."
  return "Voice input is not available right now. Please try again."
}

function friendlySpeechError(code?: string): string {
  if (code && code.toLowerCase().includes("not-allowed")) {
    return "Voice playback was blocked by the browser."
  }
  return "Voice playback is not available right now."
}

function normalizeLang(lang: string): string {
  return (lang || "").toLowerCase().replace("_", "-")
}

function selectPreferredVoice(
  voices: readonly SpeechSynthesisVoiceLike[],
  lang: VoiceLanguage,
): SpeechSynthesisVoiceLike | null {
  if (voices.length === 0) return null
  const target = normalizeLang(lang)
  const primary = target.split("-")[0]
  const exact = voices.filter((voice) => normalizeLang(voice.lang) === target)

  if (target === "en-us") {
    for (const preferred of ["samantha", "google us english", "aria", "jenny"]) {
      const hit =
        exact.find((voice) => voice.name.toLowerCase().includes(preferred)) ??
        voices.find(
          (voice) =>
            normalizeLang(voice.lang).startsWith("en") &&
            voice.name.toLowerCase().includes(preferred),
        )
      if (hit) return hit
    }
  }
  if (exact.length > 0) return exact[0]
  const prefixMatch = voices.find((voice) => normalizeLang(voice.lang).startsWith(primary))
  if (prefixMatch) return prefixMatch
  return voices[0] ?? null
}

function safeGetVoices(synth: SpeechSynthesisLike): SpeechSynthesisVoiceLike[] {
  try {
    const voices = synth.getVoices()
    return Array.isArray(voices) ? voices : []
  } catch {
    return []
  }
}

export type BrowserVoiceAdapterOptions = {
  lang?: VoiceLanguage
  rate?: number
  pitch?: number
  ttsEndpoint?: string
  getAuthToken?: () => Promise<string | null>
}

/** Voice Tier 1 adapter: browser Web Speech API STT + Azure Neural TTS (with browser speechSynthesis fallback), default en-US. */
export function createBrowserVoiceAdapter(options: BrowserVoiceAdapterOptions = {}): VoiceAdapter {
  let currentLang: VoiceLanguage = options.lang ?? "en-US"
  const rate = options.rate ?? 1
  const pitch = options.pitch ?? 1
  const ttsEndpoint = options.ttsEndpoint?.trim() || ""
  const getAuthToken = options.getAuthToken
  let recognition: SpeechRecognitionLike | null = null
  let cancelled = false
  let finalTranscript = ""
  let disposed = false
  let activeUtterance: SpeechSynthesisUtteranceLike | null = null
  let activeTtsAbort: AbortController | null = null
  let activeAudio: HTMLAudioElement | null = null
  let activeAudioUrl: string | null = null
  let speakGeneration = 0

  const cleanupRecognition = (rec: SpeechRecognitionLike): void => {
    try {
      rec.onresult = null
      rec.onerror = null
      rec.onend = null
    } catch {
      // Ignore cleanup failures.
    }
  }

  const cancelListening = (): void => {
    cancelled = true
    const rec = recognition
    recognition = null
    finalTranscript = ""
    if (rec) {
      cleanupRecognition(rec)
      try {
        rec.abort()
      } catch {
        // Ignore abort failures.
      }
    }
  }

  const stopListening = (): void => {
    const rec = recognition
    if (!rec) return
    try {
      rec.stop()
    } catch {
      recognition = null
      }
  }

  const startListening = (callbacks: VoiceListenCallbacks): boolean => {
    if (disposed) {
      callbacks.onError?.("Voice input is unavailable.")
      return false
    }
    const win = speechWindow()
    const Ctor = win ? (win.SpeechRecognition ?? win.webkitSpeechRecognition) : undefined
    if (!win || typeof Ctor !== "function") {
      callbacks.onError?.("Voice input is not supported in this browser.")
      return false
    }

    if (recognition) cancelListening()

    let rec: SpeechRecognitionLike
    try {
      rec = new Ctor()
    } catch {
      callbacks.onError?.("Voice input could not start.")
      return false
    }

    recognition = rec
    cancelled = false
    finalTranscript = ""
    let lastEmittedFinal = ""
    let lastEmittedInterim = ""
    let ended = false
    rec.lang = currentLang
    rec.continuous = true
    rec.interimResults = true
    rec.maxAlternatives = 1

    rec.onresult = (event: SpeechRecognitionEventLike) => {
      if (cancelled || recognition !== rec) return
      const finals: string[] = []
      const interims: string[] = []
      const results = event?.results
      if (!results) return
      for (let i = 0; i < results.length; i++) {
        const result = results[i]
        if (!result) continue
        const text = sanitizeSpeechTranscript(result[0]?.transcript ?? "")
        if (!text) continue
        if (result.isFinal) finals.push(text)
        else interims.push(text)
      }
      const finalText = mergeSpeechSegments(finals)
      const interimText = mergeSpeechSegments(interims)
      const finalChanged = Boolean(finalText && finalText !== lastEmittedFinal)
      if (finalChanged) {
        finalTranscript = finalText
        lastEmittedFinal = finalText
        callbacks.onFinal?.(finalText)
      }
      if (interimText) {
        const combined = mergeSpeechSegments(
          finalText ? [finalText, interimText] : [interimText],
        )
        if (combined && combined !== lastEmittedInterim) {
          lastEmittedInterim = combined
          callbacks.onInterim?.(combined)
        }
      } else if (lastEmittedInterim) {
        lastEmittedInterim = ""
        if (!finalChanged && finalText) {
          callbacks.onInterim?.(finalText)
        }
      }
    }

    rec.onerror = (event: SpeechRecognitionErrorEventLike) => {
      if (cancelled || recognition !== rec) return
      callbacks.onError?.(friendlyRecognitionError(event?.error ?? event?.message ?? ""))
    }

    rec.onend = () => {
      if (ended) return
      ended = true
      if (recognition === rec) recognition = null
        if (cancelled) return
      callbacks.onEnd?.(finalTranscript.trim())
    }

    try {
      rec.start()
    } catch {
      ended = true
      cleanupRecognition(rec)
      if (recognition === rec) recognition = null
        callbacks.onError?.("Voice input could not start.")
      return false
    }
    return true
  }

  const cleanupCloudAudio = (): void => {
    const audio = activeAudio
    const objectUrl = activeAudioUrl
    activeAudio = null
    activeAudioUrl = null
    if (audio) {
      try {
        audio.onended = null
        audio.onerror = null
        audio.pause()
        audio.currentTime = 0
      } catch {
        // Ignore media element cleanup failures.
      }
    }
    if (objectUrl && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
      try {
        URL.revokeObjectURL(objectUrl)
      } catch {
        // Ignore URL revoke failures.
      }
    }
  }

  const stopSpeaking = (): void => {
    speakGeneration += 1
    if (activeTtsAbort) {
      try {
        activeTtsAbort.abort()
      } catch {
        // Ignore abort failures.
      }
      activeTtsAbort = null
    }
    cleanupCloudAudio()
    const win = speechWindow()
    try {
      win?.speechSynthesis?.cancel()
    } catch {
      // Ignore cancel failures.
    }
    activeUtterance = null
  }

  const speakWithBrowser = (clean: string, callbacks?: VoiceSpeakCallbacks): boolean => {
    const win = speechWindow()
    const synth = win?.speechSynthesis
    const UtteranceCtor = win?.SpeechSynthesisUtterance
    if (!win || !synth || typeof UtteranceCtor !== "function") {
      callbacks?.onError?.("Voice playback is not supported in this browser.")
      return false
    }

    try {
      synth.cancel()
    } catch {
      // Ignore cancel failures before speaking.
    }

    let utterance: SpeechSynthesisUtteranceLike
    try {
      utterance = new UtteranceCtor(clean)
    } catch {
      callbacks?.onError?.("Voice playback could not start.")
      return false
    }
    utterance.lang = currentLang
    utterance.rate = rate
    utterance.pitch = pitch
    const voice = selectPreferredVoice(safeGetVoices(synth), currentLang)
    if (voice) utterance.voice = voice

    activeUtterance = utterance
    utterance.onstart = () => {
      if (activeUtterance === utterance) {
        callbacks?.onEngineChange?.("browser")
        callbacks?.onStart?.()
      }
    }
    utterance.onend = () => {
      if (activeUtterance !== utterance) return
      activeUtterance = null
      callbacks?.onEnd?.()
    }
    utterance.onerror = (event?: { error?: string }) => {
      if (activeUtterance !== utterance) return
      activeUtterance = null
      callbacks?.onError?.(friendlySpeechError(event?.error))
    }

    try {
      synth.speak(utterance)
    } catch {
      activeUtterance = null
      callbacks?.onError?.("Voice playback could not start.")
      return false
    }
    return true
  }

  const speak = (text: string, callbacks?: VoiceSpeakCallbacks): boolean => {
    if (disposed) {
      callbacks?.onError?.("Voice playback is unavailable.")
      return false
    }
    const clean = (text ?? "").trim()
    if (!clean) {
      callbacks?.onError?.("There is nothing to read aloud.")
      return false
    }

    stopSpeaking()

    if (ttsEndpoint && typeof fetch === "function" && typeof Audio !== "undefined") {
      const gen = speakGeneration
      const controller = new AbortController()
      activeTtsAbort = controller

      void (async () => {
        try {
          const token = getAuthToken ? await getAuthToken().catch(() => null) : null
          if (disposed || gen !== speakGeneration) return

          const headers: Record<string, string> = { "Content-Type": "application/json" }
          if (token) headers.Authorization = `Bearer ${token}`

          const res = await fetch(ttsEndpoint, {
            method: "POST",
            headers,
            body: JSON.stringify({ text: clean, lang: currentLang }),
            signal: controller.signal,
          })

          if (disposed || gen !== speakGeneration) return
          if (activeTtsAbort === controller) activeTtsAbort = null

          const contentType = res.headers.get("content-type")?.toLowerCase() ?? ""
          if (!res.ok || !contentType.includes("audio")) {
            speakWithBrowser(clean, callbacks)
            return
          }

          const blob = await res.blob()
          if (disposed || gen !== speakGeneration) return

          const objectUrl = URL.createObjectURL(blob)
          const audio = new Audio(objectUrl)
          activeAudio = audio
          activeAudioUrl = objectUrl

          audio.onended = () => {
            if (activeAudio !== audio) return
            cleanupCloudAudio()
            callbacks?.onEnd?.()
          }
          audio.onerror = () => {
            if (activeAudio !== audio) return
            cleanupCloudAudio()
            speakWithBrowser(clean, callbacks)
          }

          callbacks?.onEngineChange?.("azure-neural")
          callbacks?.onStart?.()
          await audio.play()
        } catch (err) {
          if (activeTtsAbort === controller) activeTtsAbort = null
          if (disposed || gen !== speakGeneration) return
          if (err instanceof Error && err.name === "AbortError") return
          cleanupCloudAudio()
          speakWithBrowser(clean, callbacks)
        }
      })()

      return true
    }

    return speakWithBrowser(clean, callbacks)
  }

  const dispose = (): void => {
    cancelListening()
    stopSpeaking()
    disposed = true
  }

  const adapter: VoiceAdapter = {
    mode: "browser-stt-tts" satisfies VoiceAdapterMode,
    get lang() {
      return currentLang
    },
    setLang(lang: VoiceLanguage) {
      currentLang = lang
      if (recognition) {
        try {
          recognition.lang = lang
        } catch {
          // Ignore language update failures.
        }
      }
    },
    startListening,
    stopListening,
    cancelListening,
    speak,
    stopSpeaking,
    dispose,
  }
  return adapter
}
