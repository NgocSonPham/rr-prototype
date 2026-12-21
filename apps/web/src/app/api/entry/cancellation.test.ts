import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { POST } from "./route"

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(async () => ({
    data: [{ id: "org", canCreate: true }],
  })),
  website: vi.fn<(url: string, signal: AbortSignal) => Promise<Record<string, unknown>>>(),
  extractMarkdown: vi.fn<() => Promise<{ markdown: string }>>(),
  knowledgeModel: vi.fn<(signal: AbortSignal) => () => Promise<{ json: unknown }>>(),
}))

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ rpc: mocks.rpc }),
}))

vi.mock("./website", () => ({
  website: mocks.website,
}))

vi.mock("@/lib/website-agent/knowledge/extract", () => ({
  extractMarkdown: mocks.extractMarkdown,
}))

vi.mock("@/lib/website-agent/knowledge/model", () => ({
  knowledgeModel: mocks.knowledgeModel,
}))

type EntryFields = { url: string } | { pdf: File }

function makeRequest(fields: EntryFields, signal: AbortSignal): Request {
  const body = new FormData()

  if ("url" in fields) {
    body.set("url", fields.url)
  } else {
    body.set("pdf", fields.pdf)
  }

  return new Request("http://localhost/api/entry", {
    method: "POST",
    headers: {
      authorization: "Bearer test",
      "x-company": "org",
      "content-length": "900",
    },
    body,
    signal,
  })
}

describe("POST /api/entry", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test.supabase.co")
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-anon-key")
    mocks.rpc.mockResolvedValue({ data: [{ id: "org", canCreate: true }] })
    mocks.website.mockReset()
    mocks.extractMarkdown.mockReset()
    mocks.knowledgeModel.mockReset()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.clearAllMocks()
  })

  it("returns 499 when the request is already aborted", async () => {
    const controller = new AbortController()
    controller.abort()

    const response = await POST(makeRequest({ url: "https://example.com" }, controller.signal))

    expect(response.status).toBe(499)
    expect(mocks.website).not.toHaveBeenCalled()
    expect(mocks.extractMarkdown).not.toHaveBeenCalled()
    expect(mocks.knowledgeModel).not.toHaveBeenCalled()
  })

  it("returns 499 when the site download aborts and passes the signal", async () => {
    const controller = new AbortController()

    mocks.website.mockImplementation((url, signal) => {
      expect(url).toBe("https://example.com")
      expect(signal).toBeInstanceOf(AbortSignal)
      controller.abort()
      return Promise.reject(new DOMException("Aborted", "AbortError"))
    })

    const response = await POST(makeRequest({ url: "https://example.com" }, controller.signal))

    expect(response.status).toBe(499)
    expect(mocks.website).toHaveBeenCalledTimes(1)
    expect(mocks.extractMarkdown).not.toHaveBeenCalled()
    expect(mocks.knowledgeModel).not.toHaveBeenCalled()
  })

  it("returns 499 when PDF parsing aborts and does not start the model", async () => {
    const controller = new AbortController()
    const pdf = new File(["%PDF-1.4"], "brief.pdf", { type: "application/pdf" })

    mocks.extractMarkdown.mockImplementation(async () => {
      controller.abort()
      throw new DOMException("Aborted", "AbortError")
    })

    const response = await POST(makeRequest({ pdf }, controller.signal))

    expect(response.status).toBe(499)
    expect(mocks.website).not.toHaveBeenCalled()
    expect(mocks.extractMarkdown).toHaveBeenCalledTimes(1)
    expect(mocks.knowledgeModel).not.toHaveBeenCalled()
  })

  it("returns 499 rather than 502 when the model call aborts", async () => {
    const controller = new AbortController()
    const pdf = new File(["%PDF-1.4"], "brief.pdf", { type: "application/pdf" })

    mocks.extractMarkdown.mockResolvedValue({ markdown: "# Example" })
    mocks.knowledgeModel.mockImplementation((signal) => {
      expect(signal).toBeInstanceOf(AbortSignal)
      return async () => {
        controller.abort()
        throw new DOMException("Aborted", "AbortError")
      }
    })

    const response = await POST(makeRequest({ pdf }, controller.signal))

    expect(response.status).toBe(499)
    expect(mocks.extractMarkdown).toHaveBeenCalledTimes(1)
    expect(mocks.knowledgeModel).toHaveBeenCalledTimes(1)
  })

  it("returns 502 for an ordinary model error", async () => {
    const controller = new AbortController()
    const pdf = new File(["%PDF-1.4"], "brief.pdf", { type: "application/pdf" })

    mocks.extractMarkdown.mockResolvedValue({ markdown: "# Example" })
    mocks.knowledgeModel.mockImplementation(() => async () => {
      throw new Error("model failed")
    })

    const response = await POST(makeRequest({ pdf }, controller.signal))

    expect(response.status).toBe(502)
    expect(mocks.knowledgeModel).toHaveBeenCalledTimes(1)
  })
})
