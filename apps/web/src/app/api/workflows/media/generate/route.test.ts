import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const getUserMock = vi.fn()

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      getUser: getUserMock,
    },
  }),
}))

import { GET, POST, resetMediaRateLimitForTests, resolveOpenAiImageSize } from "./route"

const ENV_KEYS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "OPENAI_API_KEY",
] as const

const savedEnv: Record<string, string | undefined> = {}

function makeRequest(body: unknown, token?: string): Request {
  const headers: Record<string, string> = { "Content-Type": "application/json" }
  if (token) headers.Authorization = `Bearer ${token}`
  return new Request("http://127.0.0.1:3265/api/workflows/media/generate", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  for (const k of ENV_KEYS) savedEnv[k] = process.env[k]
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co"
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key-test"
  process.env.OPENAI_API_KEY = "sk-test-openai-media-key"
  delete process.env.SUPABASE_URL
  resetMediaRateLimitForTests()
  getUserMock.mockReset()
  getUserMock.mockResolvedValue({ data: { user: { id: "user-media-1" } }, error: null })
})

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k]
    else process.env[k] = savedEnv[k]
  }
  vi.unstubAllGlobals()
})

describe("/api/workflows/media/generate (OpenAI Image Studio — gpt-image-2.6)", () => {
  it("reports readiness and supported gpt-image-2.6 models via GET without leaking any key", async () => {
    const readyRes = await GET()
    expect(readyRes.status).toBe(200)
    const readyJson = await readyRes.json()
    expect(readyJson).toEqual({
      configured: true,
      primaryModel: "gpt-image-2.6-flare",
      fallbackModel: "gpt-image-2",
      models: ["gpt-image-2.6-flare", "gpt-image-2.6-sunburst", "gpt-image-2"],
      supportsReferenceEdits: true,
    })
    expect(JSON.stringify(readyJson)).not.toContain("sk-test")

    delete process.env.OPENAI_API_KEY
    const missingRes = await GET()
    expect(await missingRes.json()).toMatchObject({ configured: false })
  })

  it("maps aspect ratios cleanly to standard gpt-image-2.x sizes", () => {
    expect(resolveOpenAiImageSize("1:1")).toBe("1024x1024")
    expect(resolveOpenAiImageSize("4:5")).toBe("1024x1536")
    expect(resolveOpenAiImageSize("9:16")).toBe("1024x1536")
    expect(resolveOpenAiImageSize("16:9")).toBe("1536x1024")
  })

  it("returns 401 when Bearer token is missing or invalid", async () => {
    const missing = await POST(makeRequest({ prompt: "Swiss editorial desk photo" }))
    expect(missing.status).toBe(401)
    expect(await missing.json()).toEqual({ error: "Sign in required." })

    getUserMock.mockResolvedValueOnce({ data: { user: null }, error: new Error("invalid jwt") })
    const bad = await POST(makeRequest({ prompt: "Swiss editorial desk photo" }, "bad-token"))
    expect(bad.status).toBe(401)
  })

  it("returns 400 on invalid payload", async () => {
    const tooShort = await POST(makeRequest({ prompt: "hi" }, "valid-tok"))
    expect(tooShort.status).toBe(400)

    const badRatio = await POST(
      makeRequest({ prompt: "Clean editorial workspace", aspectRatio: "21:9" }, "valid-tok"),
    )
    expect(badRatio.status).toBe(400)

    const badTier = await POST(
      makeRequest({ prompt: "Clean editorial workspace", qualityTier: "ultra" }, "valid-tok"),
    )
    expect(badTier.status).toBe(400)
  })

  it("returns 503 when OPENAI_API_KEY is not configured", async () => {
    delete process.env.OPENAI_API_KEY
    const res = await POST(makeRequest({ prompt: "Swiss editorial notebook on warm paper" }, "valid-tok"))
    expect(res.status).toBe(503)
    expect(await res.json()).toMatchObject({ configured: false })
  })

  it("defaults to fast tier (gpt-image-2.6-flare) and omits response_format", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [{ b64_json: "iVBORw0KGgoAAAANSUhEUg==", revised_prompt: "Revised Swiss editorial" }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    )
    vi.stubGlobal("fetch", fetchMock)

    const res = await POST(
      makeRequest(
        {
          prompt: "Swiss editorial desk on warm paper #F8FAFC with navy #0F172A notebook",
          aspectRatio: "4:5",
          style: "Swiss Editorial Poster",
        },
        "valid-tok",
      ),
    )
    expect(res.status).toBe(200)
    expect(res.headers.get("X-Media-Engine")).toBe("openai-gpt-image-2.6-flare")
    const json = await res.json()
    expect(json.imageUrl).toBe("data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==")
    expect(json.model).toBe("gpt-image-2.6-flare")
    expect(json.engine).toBe("openai-gpt-image-2.6-flare")
    expect(json.size).toBe("1024x1536")

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe("https://api.openai.com/v1/images/generations")
    const reqBody = JSON.parse((init as RequestInit).body as string) as Record<string, unknown>
    expect(reqBody.model).toBe("gpt-image-2.6-flare")
    expect(reqBody.response_format).toBeUndefined()
  })

  it("uses precision tier (gpt-image-2.6-sunburst) when requested", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [{ url: "https://oaidalleapiprodscus.blob.core.windows.net/sample.png" }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    )
    vi.stubGlobal("fetch", fetchMock)

    const res = await POST(
      makeRequest(
        {
          prompt: "High-precision Swiss editorial hero poster in navy and warm paper",
          aspectRatio: "16:9",
          qualityTier: "precision",
        },
        "valid-tok",
      ),
    )
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.model).toBe("gpt-image-2.6-sunburst")
    expect(json.engine).toBe("openai-gpt-image-2.6-sunburst")
    expect(json.imageUrl).toBe("https://oaidalleapiprodscus.blob.core.windows.net/sample.png")
    expect(json.size).toBe("1536x1024")
  })

  it("falls back cleanly to gpt-image-2 on HTTP 400/403/404", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "model not permitted" }), { status: 403 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [{ b64_json: "FALLBACK_GPT_IMAGE_2_PNG" }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
    vi.stubGlobal("fetch", fetchMock)

    const res = await POST(
      makeRequest({ prompt: "Calm editorial desk in deep navy and warm paper", aspectRatio: "16:9" }, "valid-tok"),
    )
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.model).toBe("gpt-image-2")
    expect(json.engine).toBe("openai-gpt-image-2")
    expect(json.imageUrl).toBe("data:image/png;base64,FALLBACK_GPT_IMAGE_2_PNG")
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const secondBody = JSON.parse((fetchMock.mock.calls[1]![1] as RequestInit).body as string) as Record<string, unknown>
    expect(secondBody.model).toBe("gpt-image-2")
    expect(secondBody.response_format).toBeUndefined()
  })

  it("enforces per-user sliding-window rate limit (12 req/60s -> 429)", async () => {
    const fetchMock = vi.fn().mockImplementation(
      async () =>
        new Response(JSON.stringify({ data: [{ b64_json: "AQID" }] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    )
    vi.stubGlobal("fetch", fetchMock)

    for (let i = 0; i < 12; i += 1) {
      const okRes = await POST(
        makeRequest({ prompt: `Editorial visual number ${i + 1} on warm paper` }, "valid-tok"),
      )
      expect(okRes.status).toBe(200)
    }
    const limited = await POST(
      makeRequest({ prompt: "Editorial visual number 13 on warm paper" }, "valid-tok"),
    )
    expect(limited.status).toBe(429)
    expect(await limited.json()).toEqual({ error: "Too many media generation requests." })
  })

  it("uses OpenAI /v1/images/edits multipart FormData when referenceImages are attached", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: [{ b64_json: "REF_EDIT_PNG" }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    )
    vi.stubGlobal("fetch", fetchMock)

    const res = await POST(
      makeRequest(
        {
          prompt: "Place the WorkOptional book cover on a calm wooden editorial desk",
          aspectRatio: "4:5",
          qualityTier: "precision",
          mode: "ai_reference",
          referenceImages: [
            {
              name: "book2-cover.png",
              role: "product",
              dataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
            },
          ],
        },
        "valid-tok",
      ),
    )
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.endpoint).toBe("images/edits")
    expect(json.usedReferences).toBe(1)
    expect(json.model).toBe("gpt-image-2.6-sunburst")
    expect(json.imageUrl).toBe("data:image/png;base64,REF_EDIT_PNG")

    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe("https://api.openai.com/v1/images/edits")
    expect((init as RequestInit).body).toBeInstanceOf(FormData)
  })

  it("enforces zero-text negative space art direction in hybrid_background mode", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: [{ b64_json: "HYBRID_BG_PNG" }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    )
    vi.stubGlobal("fetch", fetchMock)

    const res = await POST(
      makeRequest(
        {
          prompt: "Calm sunlit studio desk in warm paper and deep navy tones",
          aspectRatio: "4:5",
          mode: "hybrid_background",
        },
        "valid-tok",
      ),
    )
    expect(res.status).toBe(200)
    const [, init] = fetchMock.mock.calls[0]!
    const sent = JSON.parse((init as RequestInit).body as string) as { prompt: string }
    expect(sent.prompt).toContain("Zero text, zero letters, zero logos")
  })

  it("returns HTTP 402 with errorCode openai_quota_exhausted when OpenAI reports credit exhaustion", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: "credit_balance_exhausted",
            type: "insufficient_quota",
            message: "Your OpenAI credit balance is exhausted.",
          },
        }),
        { status: 429, headers: { "Content-Type": "application/json" } },
      ),
    )
    vi.stubGlobal("fetch", fetchMock)

    const res = await POST(
      makeRequest({ prompt: "Editorial workspace photo with warm window light" }, "valid-tok"),
    )
    expect(res.status).toBe(402)
    const json = await res.json()
    expect(json.errorCode).toBe("openai_quota_exhausted")
    expect(json.error).toContain("Code Render (Remotion)")
    expect(Array.isArray(json.attempts)).toBe(true)
    expect(json.attempts).toHaveLength(1)
    expect(json.attempts[0]).toMatchObject({ attempt: 1, status: "failed", httpStatus: 429 })
  })
})
