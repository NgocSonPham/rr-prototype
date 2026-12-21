import { createClient } from "@supabase/supabase-js"
import { z } from "zod"

export const dynamic = "force-dynamic"
export const maxDuration = 30

export const ALLOWED_AZURE_VOICES = new Set([
  "en-US-AvaMultilingualNeural",
  "en-US-JennyNeural",
  "en-US-AndrewMultilingualNeural",
  "vi-VN-HoaiMyNeural",
  "vi-VN-NamMinhNeural",
])

export const DEFAULT_AZURE_VOICE_BY_LANG = {
  "en-US": "en-US-AvaMultilingualNeural",
  "vi-VN": "vi-VN-HoaiMyNeural",
} as const

export type TtsLanguage = keyof typeof DEFAULT_AZURE_VOICE_BY_LANG

const REGION_RE = /^[a-z0-9-]{2,32}$/i
const RATE_LIMIT = 20
const RATE_WINDOW_MS = 60_000
const RATE_MAX_KEYS = 5_000

const rateBuckets = new Map<string, number[]>()

export function resetTtsRateLimitForTests(): void {
  rateBuckets.clear()
}

function isRateLimited(userId: string): boolean {
  const now = Date.now()
  const recent = (rateBuckets.get(userId) ?? []).filter((at) => now - at < RATE_WINDOW_MS)
  if (recent.length >= RATE_LIMIT) {
    rateBuckets.set(userId, recent)
    return true
  }
  recent.push(now)
  rateBuckets.delete(userId)
  rateBuckets.set(userId, recent)
  while (rateBuckets.size > RATE_MAX_KEYS) {
    const oldest = rateBuckets.keys().next().value
    if (oldest === undefined || oldest === userId) break
    rateBuckets.delete(oldest)
  }
  return false
}

export function isValidAzureRegion(region: string): boolean {
  return REGION_RE.test(region.trim())
}

/** Escape XML special chars and strip ASCII control chars to prevent SSML injection. */
export function escapeSsmlXml(raw: string): string {
  return raw
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, " ")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    .trim()
}

export function resolveAzureVoice(lang: TtsLanguage, requestedVoice?: string): string {
  const candidate = requestedVoice?.trim()
  if (candidate && ALLOWED_AZURE_VOICES.has(candidate)) {
    return candidate
  }
  return DEFAULT_AZURE_VOICE_BY_LANG[lang]
}

export function buildSsml(
  text: string,
  lang: TtsLanguage,
  requestedVoice?: string,
): { ssml: string; selectedVoice: string } {
  const selectedVoice = resolveAzureVoice(lang, requestedVoice)
  const escaped = escapeSsmlXml(text)
  const ssml = `<speak version='1.0' xml:lang='${lang}'><voice name='${selectedVoice}'>${escaped}</voice></speak>`
  return { ssml, selectedVoice }
}

const requestSchema = z.object({
  text: z.string().trim().min(1).max(1000),
  lang: z.enum(["en-US", "vi-VN"]).optional().default("en-US"),
  voice: z.string().trim().max(80).optional(),
})

const fail = (status: number, error: string) => Response.json({ error }, { status })

async function synthesizeWithAzure({
  endpoint,
  subscriptionKey,
  ssml,
}: {
  endpoint: string
  subscriptionKey: string
  ssml: string
}): Promise<Response> {
  return fetch(endpoint, {
    method: "POST",
    headers: {
      "Ocp-Apim-Subscription-Key": subscriptionKey,
      "Content-Type": "application/ssml+xml",
      "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
      "User-Agent": "RevenuesRocket-Pin-Voice",
    },
    body: ssml,
    signal: AbortSignal.timeout(12_000),
  })
}

export async function POST(req: Request): Promise<Response> {
  // 1. Authenticate caller via Supabase Bearer JWT
  const bearer = req.headers.get("authorization")
  const token = bearer?.startsWith("Bearer ") ? bearer.slice("Bearer ".length).trim() : ""
  if (!token) {
    return fail(401, "Sign in required.")
  }

  const supabaseUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim()
  const supabaseAnonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim()
  if (!supabaseUrl || !supabaseAnonKey) {
    return fail(503, "Authentication service is not configured.")
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: userData, error: authError } = await supabase.auth.getUser(token)
  const userId = userData?.user?.id
  if (authError || !userId) {
    return fail(401, "Sign in required.")
  }

  // 2. Per-user sliding window rate limit
  if (isRateLimited(userId)) {
    return fail(429, "Too many voice requests.")
  }

  // 3. Validate JSON payload
  const parsed = requestSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return fail(400, "Invalid voice request payload.")
  }

  // 4. Read Azure Speech credentials & validate region (SSRF guard)
  const key1 = (process.env.AZURE_TTS_K1 || process.env.AZURE_SPEECH_KEY || "").trim()
  const key2 = (process.env.AZURE_TTS_K2 || "").trim()
  const region = (
    process.env.AZURE_TTS_REGION ||
    process.env.AZURE_TTS_REG ||
    process.env.AZURE_SPEECH_REGION ||
    "eastasia"
  ).trim()

  if (!key1 && !key2) {
    return fail(503, "Azure Speech TTS is not configured.")
  }
  if (!isValidAzureRegion(region)) {
    return fail(500, "Azure Speech region configuration is invalid.")
  }

  const { ssml } = buildSsml(parsed.data.text, parsed.data.lang, parsed.data.voice)
  const endpoint = `https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`

  const primaryKey = key1 || key2
  const secondaryKey = key1 && key2 && key2 !== key1 ? key2 : ""

  try {
    let azureRes = await synthesizeWithAzure({
      endpoint,
      subscriptionKey: primaryKey,
      ssml,
    })

    if ((azureRes.status === 401 || azureRes.status === 403) && secondaryKey) {
      azureRes = await synthesizeWithAzure({
        endpoint,
        subscriptionKey: secondaryKey,
        ssml,
      })
    }

    if (!azureRes.ok) {
      return fail(502, "Azure Speech synthesis failed.")
    }

    const audioBuffer = await azureRes.arrayBuffer()
    return new Response(audioBuffer, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
        "X-Voice-Engine": "azure-neural",
      },
    })
  } catch {
    return fail(502, "Azure Speech synthesis timed out or failed.")
  }
}
