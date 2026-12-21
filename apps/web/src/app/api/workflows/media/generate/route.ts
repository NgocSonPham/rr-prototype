import { createClient } from "@supabase/supabase-js"
import { z } from "zod"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

const OPENAI_IMAGES_URL = "https://api.openai.com/v1/images/generations"
const OPENAI_IMAGES_EDITS_URL = "https://api.openai.com/v1/images/edits"
const RATE_LIMIT = 12
const RATE_WINDOW_MS = 60_000
const RATE_MAX_KEYS = 5_000
const UPSTREAM_TIMEOUT_MS = 45_000
const MAX_REFERENCE_BYTES = 5 * 1024 * 1024

export const OPENAI_IMAGE_MODELS = [
  "gpt-image-2.6-flare",
  "gpt-image-2.6-sunburst",
  "gpt-image-2",
] as const

export type OpenAiImageModel = (typeof OPENAI_IMAGE_MODELS)[number]
export type OpenAiImageEngine = `openai-${OpenAiImageModel}`

export type MediaAttemptTrace = {
  attempt: number
  provider: string
  model: string
  endpoint: string
  durationMs: number
  status: "succeeded" | "failed" | "fallback"
  httpStatus?: number
  reason?: string
}

const rateBuckets = new Map<string, number[]>()

export function resetMediaRateLimitForTests(): void {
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

const DATA_IMAGE_RE = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/

const referenceImageSchema = z.object({
  name: z.string().trim().min(1).max(120),
  dataUrl: z.string().trim().min(24).max(7_000_000),
  role: z.enum(["logo", "product", "character"]),
})

const requestSchema = z.object({
  prompt: z.string().trim().min(5).max(1600),
  aspectRatio: z.enum(["1:1", "4:5", "16:9", "9:16"]).optional().default("4:5"),
  style: z.string().trim().max(120).optional(),
  qualityTier: z.enum(["fast", "precision"]).optional().default("fast"),
  quality: z.enum(["low", "medium", "high"]).optional().default("medium"),
  mode: z.enum(["ai_reference", "hybrid_background"]).optional().default("ai_reference"),
  referenceImages: z.array(referenceImageSchema).max(3).optional(),
})

type AspectRatio = z.infer<typeof requestSchema>["aspectRatio"]
type ReferenceImageInput = z.infer<typeof referenceImageSchema>

export function resolveOpenAiImageSize(aspectRatio: AspectRatio): string {
  switch (aspectRatio) {
    case "1:1":
      return "1024x1024"
    case "16:9":
      return "1536x1024"
    case "4:5":
    case "9:16":
    default:
      return "1024x1536"
  }
}

function decodeReferenceImages(
  refs?: readonly ReferenceImageInput[],
): Array<{ name: string; role: ReferenceImageInput["role"]; mime: string; bytes: Buffer }> | null {
  if (!refs || refs.length === 0) return []
  const decoded: Array<{ name: string; role: ReferenceImageInput["role"]; mime: string; bytes: Buffer }> = []
  for (const ref of refs) {
    const match = DATA_IMAGE_RE.exec(ref.dataUrl)
    if (!match) return null
    const mime = match[1]!
    const bytes = Buffer.from(match[2]!, "base64")
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_REFERENCE_BYTES) return null
    decoded.push({
      name: ref.name.replace(/[^a-zA-Z0-9._-]+/g, "_"),
      role: ref.role,
      mime,
      bytes,
    })
  }
  return decoded
}

function composeMediaPrompt(
  prompt: string,
  style: string | undefined,
  mode: "ai_reference" | "hybrid_background",
  refs: ReadonlyArray<{ name: string; role: string }>,
): string {
  const parts = [prompt.trim()]
  if (style && style.trim() && !prompt.toLowerCase().includes(style.trim().toLowerCase())) {
    parts.push(`Visual style: ${style.trim()}.`)
  }
  if (mode === "hybrid_background") {
    parts.push(
      "Zero text, zero letters, zero logos, reserve clean negative space in top and bottom third for programmatic brand overlay.",
    )
  } else if (refs.length > 0) {
    const summary = refs.map((r) => `${r.role} (${r.name})`).join(", ")
    parts.push(
      `Reference Object Fidelity: ground the composition directly on the attached reference assets [${summary}]. Preserve exact geometry, proportions, and brand colors with zero distortion and zero hallucinated text.`,
    )
  } else if (!/no (?:readable )?text|no words|no letters/i.test(prompt)) {
    parts.push("No text, letters, logos, or watermarks rendered inside the image.")
  }
  return parts.join(" ").slice(0, 2200)
}

function fail(status: number, error: string, extra?: Record<string, unknown>): Response {
  return Response.json({ error, ...extra }, { status, headers: { "Cache-Control": "no-store" } })
}

type OpenAiImagePayload = {
  data?: Array<{
    b64_json?: string
    url?: string
    revised_prompt?: string
  }>
  error?: {
    code?: string
    type?: string
    message?: string
  }
}

function isQuotaExhaustedError(status: number, payload: OpenAiImagePayload | null): boolean {
  if (status !== 429 && status !== 402) return false
  const code = (payload?.error?.code ?? "").toLowerCase()
  const type = (payload?.error?.type ?? "").toLowerCase()
  const msg = (payload?.error?.message ?? "").toLowerCase()
  return (
    code === "credit_balance_exhausted" ||
    code === "insufficient_quota" ||
    type === "insufficient_quota" ||
    /credit|quota|billing/i.test(msg)
  )
}

function extractImageResult(payload: OpenAiImagePayload): {
  imageUrl: string | null
  revisedPrompt?: string
} {
  const first = payload?.data?.[0]
  if (!first) return { imageUrl: null }
  if (typeof first.b64_json === "string" && first.b64_json.trim().length > 0) {
    return {
      imageUrl: `data:image/png;base64,${first.b64_json.trim()}`,
      revisedPrompt: typeof first.revised_prompt === "string" ? first.revised_prompt : undefined,
    }
  }
  if (typeof first.url === "string" && /^https:\/\//i.test(first.url.trim())) {
    return {
      imageUrl: first.url.trim(),
      revisedPrompt: typeof first.revised_prompt === "string" ? first.revised_prompt : undefined,
    }
  }
  return { imageUrl: null }
}

async function callOpenAiImages(
  apiKey: string,
  body: Record<string, unknown>,
): Promise<Response> {
  return fetch(OPENAI_IMAGES_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  })
}

async function callOpenAiImageEdits(
  apiKey: string,
  params: {
    model: OpenAiImageModel
    prompt: string
    size: string
    quality: string
    refs: ReadonlyArray<{ name: string; mime: string; bytes: Buffer }>
  },
): Promise<Response> {
  const form = new FormData()
  form.append("model", params.model)
  form.append("prompt", params.prompt)
  form.append("size", params.size)
  form.append("quality", params.quality)
  for (const ref of params.refs) {
    const ext = ref.mime === "image/jpeg" ? "jpg" : ref.mime === "image/webp" ? "webp" : "png"
    const filename = ref.name.includes(".") ? ref.name : `${ref.name}.${ext}`
    const blob = new Blob([new Uint8Array(ref.bytes)], { type: ref.mime })
    form.append("image[]", blob, filename)
  }
  return fetch(OPENAI_IMAGES_EDITS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: form,
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  })
}

export async function GET(): Promise<Response> {
  const configured = Boolean((process.env.OPENAI_API_KEY || "").trim())
  return Response.json(
    {
      configured,
      primaryModel: "gpt-image-2.6-flare",
      fallbackModel: "gpt-image-2",
      models: [...OPENAI_IMAGE_MODELS],
      supportsReferenceEdits: true,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  )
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

  // 2. Per-user sliding-window rate limit (12 req / 60s)
  if (isRateLimited(userId)) {
    return fail(429, "Too many media generation requests.")
  }

  // 3. Validate JSON payload & optional Reference Images
  const parsed = requestSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return fail(400, "Invalid media generation payload.")
  }

  const decodedRefs = decodeReferenceImages(parsed.data.referenceImages)
  if (decodedRefs === null) {
    return fail(400, "Reference images must be valid base64 PNG, JPEG, or WebP data URLs up to 5 MB.")
  }

  // 4. Require server-only OPENAI_API_KEY
  const apiKey = (process.env.OPENAI_API_KEY || "").trim()
  const useEdits = parsed.data.mode !== "hybrid_background" && decodedRefs.length > 0
  const endpointLabel = useEdits ? "images/edits" : "images/generations"
  const primaryModel: OpenAiImageModel =
    parsed.data.qualityTier === "precision" ? "gpt-image-2.6-sunburst" : "gpt-image-2.6-flare"
  const attempts: MediaAttemptTrace[] = []

  if (!apiKey) {
    attempts.push({
      attempt: 1,
      provider: "OpenAI",
      model: primaryModel,
      endpoint: endpointLabel,
      durationMs: 0,
      status: "failed",
      httpStatus: 503,
      reason: "OPENAI_API_KEY is not configured on the server",
    })
    return fail(503, "OPENAI_API_KEY is not configured on the server.", {
      configured: false,
      errorCode: "openai_key_missing",
      attempts,
    })
  }

  const composedPrompt = composeMediaPrompt(
    parsed.data.prompt,
    parsed.data.style,
    parsed.data.mode,
    decodedRefs,
  )
  const size = resolveOpenAiImageSize(parsed.data.aspectRatio)

  try {
    let model: OpenAiImageModel = primaryModel

    const invoke = (targetModel: OpenAiImageModel) =>
      useEdits
        ? callOpenAiImageEdits(apiKey, {
            model: targetModel,
            prompt: composedPrompt,
            size,
            quality: parsed.data.quality,
            refs: decodedRefs,
          })
        : callOpenAiImages(apiKey, {
            model: targetModel,
            prompt: composedPrompt,
            size,
            quality: parsed.data.quality,
          })

    const t1 = Date.now()
    let upstream = await invoke(model)
    const d1 = Date.now() - t1

    // Automatic fallback to gpt-image-2 if the primary 2.6 model returns 400/403/404
    if (upstream.status === 400 || upstream.status === 403 || upstream.status === 404) {
      attempts.push({
        attempt: 1,
        provider: "OpenAI",
        model,
        endpoint: endpointLabel,
        durationMs: d1,
        status: "fallback",
        httpStatus: upstream.status,
        reason: `HTTP ${upstream.status} on ${model}; retrying with gpt-image-2`,
      })
      model = "gpt-image-2"
      const t2 = Date.now()
      upstream = await invoke(model)
      const d2 = Date.now() - t2
      const payload2 = (await upstream.json().catch(() => null)) as OpenAiImagePayload | null

      if (!upstream.ok) {
        const quotaOut = isQuotaExhaustedError(upstream.status, payload2)
        attempts.push({
          attempt: 2,
          provider: "OpenAI",
          model,
          endpoint: endpointLabel,
          durationMs: d2,
          status: "failed",
          httpStatus: upstream.status,
          reason: quotaOut
            ? payload2?.error?.code || "credit_balance_exhausted"
            : `HTTP ${upstream.status} upstream error`,
        })
        if (quotaOut) {
          return fail(
            402,
            "OpenAI API credits are exhausted. Top up OpenAI billing or switch to Code Render (Remotion) for instant brand-locked visuals.",
            { errorCode: "openai_quota_exhausted", attempts },
          )
        }
        return fail(502, "OpenAI image generation failed.", { attempts })
      }

      const extracted2 = payload2 ? extractImageResult(payload2) : { imageUrl: null }
      if (!extracted2.imageUrl) {
        attempts.push({
          attempt: 2,
          provider: "OpenAI",
          model,
          endpoint: endpointLabel,
          durationMs: d2,
          status: "failed",
          httpStatus: upstream.status,
          reason: "Empty image payload",
        })
        return fail(502, "OpenAI returned an empty image payload.", { attempts })
      }

      attempts.push({
        attempt: 2,
        provider: "OpenAI",
        model,
        endpoint: endpointLabel,
        durationMs: d2,
        status: "succeeded",
        httpStatus: upstream.status,
      })

      const engine: OpenAiImageEngine = `openai-${model}`
      return Response.json(
        {
          imageUrl: extracted2.imageUrl,
          model,
          engine,
          endpoint: endpointLabel,
          usedReferences: decodedRefs.length,
          revisedPrompt: extracted2.revisedPrompt ?? composedPrompt,
          size,
          attempts,
        },
        {
          status: 200,
          headers: {
            "Cache-Control": "no-store",
            "X-Media-Engine": engine,
          },
        },
      )
    }

    const payload = (await upstream.json().catch(() => null)) as OpenAiImagePayload | null

    if (!upstream.ok) {
      const quotaOut = isQuotaExhaustedError(upstream.status, payload)
      attempts.push({
        attempt: 1,
        provider: "OpenAI",
        model,
        endpoint: endpointLabel,
        durationMs: d1,
        status: "failed",
        httpStatus: upstream.status,
        reason: quotaOut
          ? payload?.error?.code || "credit_balance_exhausted"
          : `HTTP ${upstream.status} upstream error`,
      })
      if (quotaOut) {
        return fail(
          402,
          "OpenAI API credits are exhausted. Top up OpenAI billing or switch to Code Render (Remotion) for instant brand-locked visuals.",
          { errorCode: "openai_quota_exhausted", attempts },
        )
      }
      return fail(502, "OpenAI image generation failed.", { attempts })
    }

    const extracted = payload ? extractImageResult(payload) : { imageUrl: null }
    if (!extracted.imageUrl) {
      attempts.push({
        attempt: 1,
        provider: "OpenAI",
        model,
        endpoint: endpointLabel,
        durationMs: d1,
        status: "failed",
        httpStatus: upstream.status,
        reason: "Empty image payload",
      })
      return fail(502, "OpenAI returned an empty image payload.", { attempts })
    }

    attempts.push({
      attempt: 1,
      provider: "OpenAI",
      model,
      endpoint: endpointLabel,
      durationMs: d1,
      status: "succeeded",
      httpStatus: upstream.status,
    })

    const engine: OpenAiImageEngine = `openai-${model}`

    return Response.json(
      {
        imageUrl: extracted.imageUrl,
        model,
        engine,
        endpoint: endpointLabel,
        usedReferences: decodedRefs.length,
        revisedPrompt: extracted.revisedPrompt ?? composedPrompt,
        size,
        attempts,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
          "X-Media-Engine": engine,
        },
      },
    )
  } catch {
    attempts.push({
      attempt: attempts.length + 1,
      provider: "OpenAI",
      model: primaryModel,
      endpoint: endpointLabel,
      durationMs: 0,
      status: "failed",
      reason: "Upstream request timed out or network error",
    })
    return fail(502, "OpenAI image generation timed out or failed.", { attempts })
  }
}
