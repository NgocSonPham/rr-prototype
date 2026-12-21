import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const getUserMock = vi.fn()
const completeMock = vi.fn()
const loadConfigMock = vi.fn()
const fetchLiveTrendSignalsMock = vi.fn()

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      getUser: getUserMock,
    },
  }),
}))

vi.mock("@rr/llm", () => ({
  complete: (...args: unknown[]) => completeMock(...args),
  loadConfig: (...args: unknown[]) => loadConfigMock(...args),
}))

vi.mock("../../../../../lib/workflows/index", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../../../lib/workflows/index")>()
  return {
    ...actual,
    fetchLiveTrendSignals: (...args: unknown[]) => fetchLiveTrendSignalsMock(...args),
  }
})

import { POST, resetTrendFactoryRateLimitForTests } from "./route"

const ENV_KEYS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
] as const

const savedEnv: Record<string, string | undefined> = {}

function makeRequest(body: unknown, token?: string): Request {
  const headers: Record<string, string> = { "Content-Type": "application/json" }
  if (token) headers.Authorization = `Bearer ${token}`
  return new Request("http://127.0.0.1:3265/api/workflows/trend-factory/run", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  for (const k of ENV_KEYS) savedEnv[k] = process.env[k]
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co"
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key-test"
  delete process.env.SUPABASE_URL
  resetTrendFactoryRateLimitForTests()
  getUserMock.mockReset()
  getUserMock.mockResolvedValue({ data: { user: { id: "user-trend-1" } }, error: null })
  completeMock.mockReset()
  loadConfigMock.mockReset()
  loadConfigMock.mockReturnValue({
    apiKey: "test-vcodex-key",
    baseUrl: "https://llm.example.test",
    model: "test-model",
  })
  fetchLiveTrendSignalsMock.mockReset()
  fetchLiveTrendSignalsMock.mockResolvedValue({
    signals: [
      {
        id: "sig-live-1",
        sourceId: "ts-gnews-ai-work",
        sourceName: "Google News · AI & Future of Work",
        category: "news",
        title: "Teams simplify AI agent stacks in 2026",
        summary: "Operators are cutting redundant bots to focus on human-first workflows.",
        sourceUrl: "https://example.com/ai-workflow-clarity",
        publishedAt: "2026-12-18T02:00:00.000Z",
        weight: 3,
        isLiveWebSignal: true,
      },
    ],
    sourceStats: { "ts-gnews-ai-work": { fetched: 1, ok: true } },
  })
})

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k]
    else process.env[k] = savedEnv[k]
  }
})

describe("POST /api/workflows/trend-factory/run", () => {
  it("returns 401 when Bearer token is missing or invalid", async () => {
    const missing = await POST(makeRequest({ focusTopic: "AI workflow clarity" }))
    expect(missing.status).toBe(401)
    expect(await missing.json()).toEqual({ error: "Sign in required." })

    getUserMock.mockResolvedValueOnce({ data: { user: null }, error: new Error("expired") })
    const bad = await POST(makeRequest({ focusTopic: "AI workflow clarity" }, "bad-token"))
    expect(bad.status).toBe(401)
  })

  it("returns 400 on invalid payload", async () => {
    const res = await POST(makeRequest({ focusTopic: "x", postCount: 99 }, "valid-tok"))
    expect(res.status).toBe(400)
  })

  it("calls @rr/llm with Creator Skills prompt block and audits returned posts with anti-slop QA", async () => {
    completeMock.mockResolvedValue({
      text: JSON.stringify({
        trends: [
          {
            id: "trend-live-1",
            topic: "Human-first AI checklists for teams",
            source: "Founder community threads",
            momentum: "rising",
            brandFitScore: 95,
            productAngle: "Maps directly to Book 2 Commandment #1.",
            commandmentRef: "Commandment #1 · Start with the human problem",
            summary: "Teams want a two-minute check before adding another agent.",
          },
        ],
        posts: [
          {
            platform: "linkedin",
            format: "post",
            trendId: "trend-live-1",
            title: "Write the human problem before you pick the tool",
            hook: "Most teams compare models before they name the task.\nThat order slows down the week.",
            body: "Start with one human sentence. Map the decision the person still owns. Education, not investment advice.",
            cta: "Write your problem sentence before your next tool demo.",
            hashtags: ["#WorkOptional", "#Book2"],
            visualPrompt: "Swiss editorial desk on warm paper #F8FAFC, navy #0F172A card, crimson #DC2626 dot, no text",
            visualStyle: "Swiss Editorial Poster",
            aspectRatio: "4:5",
            skillsUsed: ["skill-anti-slop-copywriting"],
            qaScore: 96,
            qaNotes: "Crisp founder voice.",
          },
          {
            platform: "facebook",
            format: "post",
            trendId: "trend-live-1",
            title: "Let us delve into this game-changer",
            hook: "In today's fast-paced world, unlock the power of AI.",
            body: "A seamless tapestry of tools.",
            cta: "Comment below.",
            hashtags: ["#WorkOptional"],
            visualPrompt: "Minimalist diagram on warm paper #F8FAFC, no text",
            visualStyle: "Minimalist Framework Diagram",
            aspectRatio: "1:1",
            skillsUsed: ["skill-anti-slop-copywriting"],
            qaScore: 95,
            qaNotes: "Initial draft.",
          },
        ],
      }),
    })

    const res = await POST(
      makeRequest(
        {
          focusTopic: "Human-first AI checklists",
          activeSkillIds: ["skill-ai-trend-bridge", "skill-anti-slop-copywriting"],
          postCount: 20,
        },
        "valid-tok",
      ),
    )
    expect(res.status).toBe(200)
    expect(res.headers.get("X-Trend-Factory-Engine")).toBe("live-llm")
    const json = await res.json()
    expect(json.engine).toBe("live-llm")
    expect(json.liveSignalsCount).toBe(1)
    expect(Array.isArray(json.executionTrace)).toBe(true)
    expect(json.executionTrace.length).toBeGreaterThanOrEqual(3)
    expect(json.pack.posts).toHaveLength(20)
    expect(json.pack.trends).toHaveLength(4)
    expect(json.pack.trends[0].sourceUrl).toBe("https://example.com/ai-workflow-clarity")
    expect(json.pack.trends[0].isLiveWebSignal).toBe(true)

    // Verify 2 parallel LLM batches were dispatched for 20 posts
    expect(completeMock).toHaveBeenCalledTimes(2)

    // Verify Creator Skill block was injected into the system prompt
    const callArgs = completeMock.mock.calls[0]![0] as { messages: Array<{ role: string; content: string }> }
    expect(callArgs.messages[0]!.content).toContain("AI Trend-to-Product Bridge")
    expect(callArgs.messages[0]!.content).toContain("Anti-Slop Creator Copywriting")

    // Post 1 is clean -> high QA score
    expect(json.pack.posts[0].qaScore).toBeGreaterThanOrEqual(88)
    // Post 2 contains banned slop phrases -> auditAntiSlopCopy penalizes and flags it
    expect(json.pack.posts[1].qaScore).toBeLessThan(85)
    expect(json.pack.posts[1].qaNotes).toContain("Anti-slop audit flagged:")
  })

  it("gracefully falls back to grounded showcase pack when LLM key is missing or call fails", async () => {
    loadConfigMock.mockReturnValue({ apiKey: "", baseUrl: "", model: "" })
    const noKeyRes = await POST(makeRequest({ focusTopic: "Calm AI design" }, "valid-tok"))
    expect(noKeyRes.status).toBe(200)
    const noKeyJson = await noKeyRes.json()
    expect(noKeyJson.engine).toBe("seeded-fallback")
    expect(noKeyJson.pack.posts).toHaveLength(20)

    loadConfigMock.mockReturnValue({ apiKey: "key", baseUrl: "https://llm.test", model: "m" })
    completeMock.mockRejectedValueOnce(new Error("timeout"))
    const errRes = await POST(makeRequest({ focusTopic: "Calm AI design" }, "valid-tok"))
    expect(errRes.status).toBe(200)
    const errJson = await errRes.json()
    expect(errJson.engine).toBe("seeded-fallback")
    expect(errJson.pack.posts).toHaveLength(20)
  })

  it("enforces per-user sliding-window rate limit (8 req/60s -> 429)", async () => {
    loadConfigMock.mockReturnValue({ apiKey: "", baseUrl: "", model: "" })
    for (let i = 0; i < 8; i += 1) {
      const okRes = await POST(makeRequest({ focusTopic: `Topic ${i + 1}` }, "valid-tok"))
      expect(okRes.status).toBe(200)
    }
    const limited = await POST(makeRequest({ focusTopic: "Topic 9" }, "valid-tok"))
    expect(limited.status).toBe(429)
    expect(await limited.json()).toEqual({ error: "Too many trend factory runs." })
  })
})
