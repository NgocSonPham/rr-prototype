import { describe, expect, it, vi } from "vitest"
import { loadConfig, type LlmConfig } from "../src/config"
import { VcodexClient, VcodexError, chatBody, costOf, parseJsonReply, usageOf, validateJson } from "../src/vcodex"

function config(overrides: Partial<LlmConfig> = {}): LlmConfig {
  return {
    apiKey: "test-key",
    baseUrl: "https://gateway.example/v1",
    model: "primary/model",
    fallbackModel: "fallback/model",
    timeoutMs: 1_000,
    maxTokens: 256,
    retries: 1,
    inputUsdPerMTok: 0.5,
    outputUsdPerMTok: 1.5,
    sleep: async () => {},
    log: () => {},
    ...overrides,
  }
}

function reply(payload: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(payload), { status, headers: { "content-type": "application/json" } })
}

function answer(content: string, usage: Record<string, unknown> = {}, model = "deepseek-v4.1-flash"): Response {
  return reply({ model, choices: [{ finish_reason: "stop", message: { content } }], usage })
}

type Call = { url: string; body: Record<string, unknown> }
function fakeFetch(...responses: (Response | Error)[]) {
  const calls: Call[] = []
  const fn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body)) })
    const next = responses[calls.length - 1]
    if (next instanceof Error) throw next
    return next.clone()
  })
  return { fetch: fn as unknown as typeof fetch, calls }
}

const schema = {
  name: "reply",
  schema: {
    type: "object",
    required: ["answer", "score"],
    properties: { answer: { type: "string" }, score: { type: "integer" } },
  },
}

describe("complete abort signal", () => {
  it("rejects before any attempt when the caller signal is already aborted", async () => {
    const controller = new AbortController()
    const reason = new Error("already aborted")
    controller.abort(reason)
    const fetcher = vi.fn()
    const sleep = vi.fn(async () => {})
    const client = new VcodexClient(config({ fetch: fetcher as unknown as typeof fetch, sleep }))

    await expect(
      client.complete({ messages: [{ role: "user", content: "hi" }], signal: controller.signal }),
    ).rejects.toBe(reason)
    expect(fetcher).not.toHaveBeenCalled()
    expect(sleep).not.toHaveBeenCalled()
  })

  it("aborts a pending fetch without retrying or falling back", async () => {
    const controller = new AbortController()
    const reason = new Error("stop pending fetch")
    const sleep = vi.fn(async () => {})
    let requestSignal: AbortSignal | null | undefined
    const fetcher = vi.fn((_url: string | URL | Request, init?: RequestInit) => {
      requestSignal = init?.signal
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(reason), { once: true })
      })
    })
    const client = new VcodexClient(config({ fetch: fetcher as unknown as typeof fetch, sleep }))

    const pending = client.complete({ messages: [{ role: "user", content: "hi" }], signal: controller.signal })
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1))
    expect(requestSignal?.aborted).toBe(false)

    controller.abort(reason)
    await expect(pending).rejects.toBe(reason)
    expect(requestSignal?.aborted).toBe(true)
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(sleep).not.toHaveBeenCalled()
  })

  it("interrupts backoff without retrying or falling back", async () => {
    const controller = new AbortController()
    const reason = new Error("stop backoff")
    const { fetch: fetcher } = fakeFetch(reply({ error: { message: "busy" } }, 500))
    let markWaiting!: () => void
    const waiting = new Promise<void>((resolve) => {
      markWaiting = resolve
    })
    const sleep = vi.fn(() => {
      markWaiting()
      return new Promise<void>(() => {})
    })
    const client = new VcodexClient(config({ fetch: fetcher, sleep }))

    const pending = client.complete({ messages: [{ role: "user", content: "hi" }], signal: controller.signal })
    await waiting
    controller.abort(reason)
    await expect(pending).rejects.toBe(reason)
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(sleep).toHaveBeenCalledTimes(1)
    expect(sleep).toHaveBeenCalledWith(1_000)
  })
})

describe("loadConfig", () => {
  it("reads the gateway settings from the environment", () => {
    const config = loadConfig({
      VCODEX_API_KEY: " k ",
      VCODEX_BASE_URL: "https://gateway.example/v1///",
      VCODEX_MODEL: "model/a",
      VCODEX_FALLBACK_MODEL: "model/b",
      VCODEX_RETRIES: "0",
      VCODEX_TIMEOUT_MS: "1500",
      VCODEX_INPUT_USD_PER_MTOK: "0.25",
    })
    expect(config).toMatchObject({
      apiKey: "k",
      baseUrl: "https://gateway.example/v1",
      model: "model/a",
      fallbackModel: "model/b",
      retries: 0,
      timeoutMs: 1500,
      inputUsdPerMTok: 0.25,
      outputUsdPerMTok: null,
    })
  })

  it("falls back to the vcodex defaults", () => {
    expect(loadConfig({})).toMatchObject({
      baseUrl: "https://api.vcodex.ai/v1",
      model: "qwen/deepseek-v4.1-flash",
      retries: 1,
      timeoutMs: 60_000,
    })
  })
})

describe("chatBody", () => {
  it("asks for a strict JSON-schema reply when one is given", () => {
    const body = chatBody(
      { messages: [{ role: "user", content: "hi" }], jsonSchema: schema, temperature: 0 },
      "primary/model",
      256,
    )
    expect(body).toMatchObject({
      model: "primary/model",
      max_tokens: 256,
      temperature: 0,
      messages: [{ role: "user", content: "hi" }],
      response_format: {
        type: "json_schema",
        json_schema: { name: "reply", strict: true, schema: schema.schema },
      },
    })
  })

  it("leaves response_format out for a plain-text call", () => {
    expect(chatBody({ messages: [{ role: "user", content: "hi" }] }, "m", 10)).not.toHaveProperty("response_format")
  })
})

describe("VcodexClient.complete", () => {
  it("parses a JSON-schema reply and accounts tokens and cost", async () => {
    const { fetch, calls } = fakeFetch(answer('{"answer":"yes","score":7}', { prompt_tokens: 2_000, completion_tokens: 1_000, total_tokens: 3_000 }))
    const client = new VcodexClient(config({ fetch }))

    const result = await client.complete({ messages: [{ role: "user", content: "rate it" }], jsonSchema: schema })

    expect(result.json).toEqual({ answer: "yes", score: 7 })
    expect(result.text).toBe('{"answer":"yes","score":7}')
    expect(result.model).toBe("vcodex/deepseek-v4.1-flash")
    expect(result.fallback).toBe(false)
    expect(result.attempts).toBe(1)
    expect(result.usage).toEqual({ promptTokens: 2_000, completionTokens: 1_000, totalTokens: 3_000, costUsd: 0.0025 })
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe("https://gateway.example/v1/chat/completions")
    expect((calls[0].body.response_format as { json_schema: { name: string } }).json_schema.name).toBe("reply")
  })

  it("retries the primary model once, then answers with the fallback model", async () => {
    const { fetch, calls } = fakeFetch(
      reply({ error: { message: "upstream down" } }, 503),
      reply({ error: { message: "still down" } }, 500),
      answer("fallback answer", { prompt_tokens: 10, completion_tokens: 5 }),
    )
    const client = new VcodexClient(config({ fetch }))

    const result = await client.complete({ messages: [{ role: "user", content: "hi" }] })

    expect(calls.map((call) => call.body.model)).toEqual(["primary/model", "primary/model", "fallback/model"])
    expect(result.text).toBe("fallback answer")
    expect(result.fallback).toBe(true)
    expect(result.attempts).toBe(3)
  })

  it("retries a malformed JSON reply instead of returning it", async () => {
    const { fetch, calls } = fakeFetch(answer("not json"), answer('{"answer":"ok","score":1}'))
    const client = new VcodexClient(config({ fetch }))

    const result = await client.complete({ messages: [{ role: "user", content: "hi" }], jsonSchema: schema })

    expect(result.json).toEqual({ answer: "ok", score: 1 })
    expect(result.attempts).toBe(2)
    expect(calls).toHaveLength(2)
  })

  it("does not retry or fall back on a bad key", async () => {
    const { fetch, calls } = fakeFetch(reply({ error: { message: "invalid api key" } }, 401))
    const client = new VcodexClient(config({ fetch }))

    await expect(client.complete({ messages: [{ role: "user", content: "hi" }] })).rejects.toMatchObject({ status: 401 })
    expect(calls).toHaveLength(1)
  })

  it("does not retry a bad request", async () => {
    const { fetch, calls } = fakeFetch(reply({ error: { message: "messages is required" } }, 400))
    const client = new VcodexClient(config({ fetch }))

    await expect(client.complete({ messages: [] })).rejects.toBeInstanceOf(VcodexError)
    expect(calls).toHaveLength(1)
  })

  it("treats a network error and a timeout as retryable", async () => {
    const { fetch, calls } = fakeFetch(new TypeError("fetch failed"), answer("second try"))
    const client = new VcodexClient(config({ fetch }))

    await expect(client.complete({ messages: [{ role: "user", content: "hi" }] })).resolves.toMatchObject({ text: "second try" })
    expect(calls).toHaveLength(2)
  })

  it("waits longer after a rate limit than after other failures", async () => {
    const waits: number[] = []
    const limited = fakeFetch(reply({ error: { message: "rate limit" } }, 429), answer("ok"))
    await new VcodexClient(config({ fetch: limited.fetch, sleep: async (ms) => { waits.push(ms) } })).complete({ messages: [{ role: "user", content: "hi" }] })
    const failed = fakeFetch(new TypeError("fetch failed"), answer("ok"))
    await new VcodexClient(config({ fetch: failed.fetch, sleep: async (ms) => { waits.push(ms) } })).complete({ messages: [{ role: "user", content: "hi" }] })
    expect(waits).toEqual([5_000, 1_000])
  })
})

describe("cost and usage", () => {
  it("computes USD from per-million rates", () => {
    expect(costOf(1_000_000, 500_000, 0.25, 1)).toBe(0.75)
    expect(costOf(10, 10, null, null)).toBeNull()
  })

  it("prefers a cost the gateway reported", () => {
    expect(usageOf({ usage: { prompt_tokens: 100, completion_tokens: 50, cost: 0.00123 } }, { inputUsdPerMTok: 1, outputUsdPerMTok: 1 }).costUsd).toBe(0.00123)
  })

  it("accepts the gateway's input/output token names", () => {
    expect(usageOf({ usage: { input_tokens: 12, output_tokens: 3 } }, { inputUsdPerMTok: null, outputUsdPerMTok: null })).toEqual({
      promptTokens: 12,
      completionTokens: 3,
      totalTokens: 15,
      costUsd: null,
    })
  })
})

describe("validateJson", () => {
  it("accepts a reply that matches and names the first mismatch", () => {
    expect(validateJson(schema.schema, { answer: "yes", score: 7 })).toBeNull()
    expect(validateJson(schema.schema, { answer: "yes" })).toContain("score: required")
    expect(validateJson(schema.schema, { answer: "yes", score: 7.5 })).toContain("expected integer")
  })

  it("checks arrays and enums", () => {
    const list = { type: "array", items: { type: "string", enum: ["a", "b"] } }
    expect(validateJson(list, ["a", "b"])).toBeNull()
    expect(validateJson(list, ["a", "z"])).toContain("[1]: not one of")
  })

  it("parseJsonReply rejects an empty or malformed body", () => {
    expect(() => parseJsonReply("", schema)).toThrow(/empty/)
    expect(() => parseJsonReply("{", schema)).toThrow(/invalid JSON/)
    expect(parseJsonReply('{"answer":"ok","score":2}', schema)).toEqual({ answer: "ok", score: 2 })
    expect(parseJsonReply('```json\n{"answer":"ok","score":2}\n```', schema)).toEqual({ answer: "ok", score: 2 })
    expect(parseJsonReply('Here it is: {"answer":"ok","score":2}', schema)).toEqual({ answer: "ok", score: 2 })
    expect(() => parseJsonReply("Passed: it names the price.", schema)).toThrow(/invalid JSON/)
  })
})