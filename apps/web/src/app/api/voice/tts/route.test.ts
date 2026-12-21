import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const getUserMock = vi.fn()

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      getUser: getUserMock,
    },
  }),
}))

import {
  buildSsml,
  escapeSsmlXml,
  isValidAzureRegion,
  POST,
  resetTtsRateLimitForTests,
} from "./route"

const ENV_KEYS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "AZURE_TTS_K1",
  "AZURE_TTS_K2",
  "AZURE_SPEECH_KEY",
  "AZURE_TTS_REGION",
  "AZURE_TTS_REG",
  "AZURE_SPEECH_REGION",
] as const

const savedEnv: Record<string, string | undefined> = {}

function makeRequest(body: unknown, token?: string): Request {
  const headers: Record<string, string> = { "Content-Type": "application/json" }
  if (token) headers.Authorization = `Bearer ${token}`
  return new Request("http://127.0.0.1:3265/api/voice/tts", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  for (const k of ENV_KEYS) savedEnv[k] = process.env[k]
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co"
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key-test"
  process.env.AZURE_TTS_K1 = "test-azure-k1"
  process.env.AZURE_TTS_K2 = "test-azure-k2"
  process.env.AZURE_TTS_REG = "eastasia"
  delete process.env.AZURE_TTS_REGION
  delete process.env.AZURE_SPEECH_REGION
  delete process.env.AZURE_SPEECH_KEY
  delete process.env.SUPABASE_URL
  resetTtsRateLimitForTests()
  getUserMock.mockReset()
  getUserMock.mockResolvedValue({ data: { user: { id: "user-123" } }, error: null })
})

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k]
    else process.env[k] = savedEnv[k]
  }
  vi.unstubAllGlobals()
})

describe("POST /api/voice/tts (Azure AI Speech Neural TTS)", () => {
  it("escapes SSML XML entities, strips control characters, and enforces voice allowlist", () => {
    expect(escapeSsmlXml(`Hello <script>&"Sonny"\x07's</script>`)).toBe(
      "Hello &lt;script&gt;&amp;&quot;Sonny&quot; &apos;s&lt;/script&gt;",
    )

    const enDefault = buildSsml("Hi & welcome", "en-US")
    expect(enDefault.selectedVoice).toBe("en-US-AvaMultilingualNeural")
    expect(enDefault.ssml).toContain("xml:lang='en-US'")
    expect(enDefault.ssml).toContain("name='en-US-AvaMultilingualNeural'")
    expect(enDefault.ssml).toContain("Hi &amp; welcome")

    const viDefault = buildSsml("Chào Sonny", "vi-VN")
    expect(viDefault.selectedVoice).toBe("vi-VN-HoaiMyNeural")

    // Disallowed voice falls back cleanly to lang default
    const spoofed = buildSsml("Test", "en-US", "evil'><voice name='hack")
    expect(spoofed.selectedVoice).toBe("en-US-AvaMultilingualNeural")
    expect(spoofed.ssml).not.toContain("hack")

    expect(isValidAzureRegion("eastasia")).toBe(true)
    expect(isValidAzureRegion("southeastasia")).toBe(true)
    expect(isValidAzureRegion("eastasia.evil.com/path#")).toBe(false)
  })

  it("returns 401 when Authorization Bearer token is missing or invalid", async () => {
    const resMissing = await POST(makeRequest({ text: "Hello" }))
    expect(resMissing.status).toBe(401)
    expect(await resMissing.json()).toEqual({ error: "Sign in required." })

    getUserMock.mockResolvedValueOnce({ data: { user: null }, error: new Error("invalid jwt") })
    const resInvalid = await POST(makeRequest({ text: "Hello" }, "bad-token"))
    expect(resInvalid.status).toBe(401)
  })

  it("returns 400 on invalid input payload", async () => {
    const emptyRes = await POST(makeRequest({ text: "   " }, "valid-tok"))
    expect(emptyRes.status).toBe(400)

    const tooLongRes = await POST(makeRequest({ text: "a".repeat(1001) }, "valid-tok"))
    expect(tooLongRes.status).toBe(400)

    const badLangRes = await POST(makeRequest({ text: "Hi", lang: "fr-FR" }, "valid-tok"))
    expect(badLangRes.status).toBe(400)
  })

  it("returns 503 when Azure Speech keys are not configured", async () => {
    delete process.env.AZURE_TTS_K1
    delete process.env.AZURE_TTS_K2
    const res = await POST(makeRequest({ text: "Hello Pin" }, "valid-tok"))
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: "Azure Speech TTS is not configured." })
  })

  it("returns 500 and blocks SSRF when Azure region env var is malformed", async () => {
    process.env.AZURE_TTS_REG = "eastasia.attacker.com/x#"
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)

    const res = await POST(makeRequest({ text: "Hello Pin" }, "valid-tok"))
    expect(res.status).toBe(500)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("returns 200 audio/mpeg with X-Voice-Engine: azure-neural on success", async () => {
    const mp3Bytes = new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x00])
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(mp3Bytes, { status: 200, headers: { "Content-Type": "audio/mpeg" } }),
    )
    vi.stubGlobal("fetch", fetchMock)

    const res = await POST(makeRequest({ text: "Ready to review WorkOptional.", lang: "en-US" }, "valid-tok"))
    expect(res.status).toBe(200)
    expect(res.headers.get("Content-Type")).toBe("audio/mpeg")
    expect(res.headers.get("X-Voice-Engine")).toBe("azure-neural")
    expect(res.headers.get("Cache-Control")).toBe("no-store")
    const out = new Uint8Array(await res.arrayBuffer())
    expect(Array.from(out)).toEqual([0x49, 0x44, 0x33, 0x03, 0x00])

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe("https://eastasia.tts.speech.microsoft.com/cognitiveservices/v1")
    expect((init as RequestInit).headers).toMatchObject({
      "Ocp-Apim-Subscription-Key": "test-azure-k1",
      "Content-Type": "application/ssml+xml",
      "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
    })
  })

  it("fails over cleanly from Key 1 to Key 2 on HTTP 401/403", async () => {
    const mp3Bytes = new Uint8Array([0xff, 0xfb, 0x90, 0x64])
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("Unauthorized", { status: 401 }))
      .mockResolvedValueOnce(new Response(mp3Bytes, { status: 200, headers: { "Content-Type": "audio/mpeg" } }))
    vi.stubGlobal("fetch", fetchMock)

    const res = await POST(makeRequest({ text: "Failover test", lang: "vi-VN" }, "valid-tok"))
    expect(res.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect((fetchMock.mock.calls[0]![1] as RequestInit).headers).toMatchObject({
      "Ocp-Apim-Subscription-Key": "test-azure-k1",
    })
    expect((fetchMock.mock.calls[1]![1] as RequestInit).headers).toMatchObject({
      "Ocp-Apim-Subscription-Key": "test-azure-k2",
    })
  })

  it("enforces per-user sliding window rate limit (max 20/min -> 429)", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response(new Uint8Array([1, 2]), { status: 200 }))
    vi.stubGlobal("fetch", fetchMock)

    for (let i = 0; i < 20; i += 1) {
      const okRes = await POST(makeRequest({ text: `Ping ${i}` }, "valid-tok"))
      expect(okRes.status).toBe(200)
    }
    const limited = await POST(makeRequest({ text: "Ping 21" }, "valid-tok"))
    expect(limited.status).toBe(429)
    expect(await limited.json()).toEqual({ error: "Too many voice requests." })
  })
})
