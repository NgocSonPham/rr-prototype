export type PinScreenContext = {
  section: string
  route?: string
  tab?: string
  entityId?: string
  entityTitle?: string
  summary?: string
  highlights?: string[]
  updatedAt: string
}

export type PinScreenContextInput = Omit<PinScreenContext, "updatedAt">

export type PinWidgetHandoff = {
  threadId?: string | null
  artifactId?: string | null
  draftPrompt?: string
  contextLabel?: string
  requestedAt: number
}

export type PinWidgetHandoffInput = Omit<PinWidgetHandoff, "requestedAt"> & {
  requestedAt?: number
}

export type VoiceStatus = "idle" | "listening" | "processing" | "speaking" | "error"

export type VoiceLanguage = "en-US" | "vi-VN"

export type VoiceAdapterMode = "browser-stt-tts" | "realtime-byok"

export type VoiceReplyReason =
  | "artifact"
  | "table"
  | "code"
  | "list"
  | "links"
  | "image"
  | "multi_agent"
  | "long_reply"

export type VoiceReplyAnalysis = {
  shouldAutoOpenWidget: boolean
  reasons: VoiceReplyReason[]
  spokenSummary: string
  hasArtifact: boolean
  hasTable: boolean
  hasCode: boolean
  hasList: boolean
  hasLinks: boolean
  hasImage: boolean
}

export type FloatingPoint = { x: number; y: number }

export type ViewportSize = { width: number; height: number }

export type FanDirection = "left" | "right" | "top"

export type VoiceListenCallbacks = {
  onInterim?: (text: string) => void
  onFinal?: (text: string) => void
  onEnd?: (finalTranscript: string) => void
  onError?: (message: string) => void
}

export type VoiceTtsEngine = "azure-neural" | "browser"

export type VoiceSpeakCallbacks = {
  onStart?: () => void
  onEnd?: () => void
  onError?: (message: string) => void
  onEngineChange?: (engine: VoiceTtsEngine) => void
}

export type VoiceAdapter = {
  mode: VoiceAdapterMode
  lang: VoiceLanguage
  setLang: (lang: VoiceLanguage) => void
  startListening: (callbacks: VoiceListenCallbacks) => boolean
  stopListening: () => void
  cancelListening: () => void
  speak: (text: string, callbacks?: VoiceSpeakCallbacks) => boolean
  stopSpeaking: () => void
  dispose: () => void
}
