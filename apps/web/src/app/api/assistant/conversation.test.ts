import { beforeEach } from "vitest"
beforeEach(() => vi.clearAllMocks())
import { randomUUID } from "node:crypto"
import { expect, it, vi } from "vitest"
import { conversation, conversationAction, MISSING_LLM_KEY_ERROR } from "./conversation"
import { decodeMultiAgentAnswer, encodeMultiAgentAnswer } from "../../../components/chat/multi-agent-utils"
import { mergeMentionAgents } from "../../../components/shell/agent-team"

const llm = vi.hoisted(() => ({
  complete: vi.fn(async (...args: unknown[]): Promise<{ text: string; usage?: unknown }> => {
    void args
    return { text: "answer" }
  }),
  loadConfig: vi.fn(() => ({ apiKey: "test-key", model: "opencode-go/deepseek-v4.1-flash" })),
}))
vi.mock("@rr/llm", () => llm)

type Action = Parameters<typeof conversation>[0]
const opOf = (p: object) => (p as { op?: unknown }).op
const action = (patch: Partial<Action>): Action =>
  ({
    op: "conversation",
    kind: "send",
    thread: randomUUID(),
    id: randomUUID(),
    ...patch,
  }) as Action
const turn = (prompt = "question", answer = "answer") => ({ id: randomUUID(), prompt, answer })
const begin = (turns = [turn()], over: Record<string, unknown> = {}) => ({
  profile: { name: "Ada", bio: "Coach", revision: 1 },
  turns,
  more: false,
  saved: false,
  context: { memory: [], summary: "", revision: 1, through_id: null },
  ...over,
})

function harness(
  opts: { begin?: unknown; handle?: (p: object) => unknown; signal?: AbortSignal; limited?: boolean } = {},
) {
  const rpc = vi.fn(async (p: object): Promise<unknown> => {
    const op = opOf(p)
    if (op === "begin" || op === "page") {
      return opts.begin !== undefined ? opts.begin : begin()
    }
    return (await opts.handle?.(p)) ?? {}
  })
  const signal = opts.signal ?? new AbortController().signal
  const agents = [
    { id: "coach", name: "coach", role: "career coach" },
    { id: "designer", name: "designer", role: "visual designer" },
  ]
  return {
    rpc,
    send: (patch: Partial<Action>) => conversation(action(patch), rpc, signal, () => opts.limited ?? false, agents),
  }
}

const committed = (rpc: ReturnType<typeof harness>["rpc"]) => rpc.mock.calls.some(([p]) => opOf(p) === "commit")

it("denies without AI when begin is null or limited", async () => {
  expect((await harness({ begin: null }).send({ prompt: "hi" })).status).toBe(403)
  expect((await harness({ limited: true }).send({ prompt: "hi" })).ok).toBe(false)
  expect(llm.complete).not.toHaveBeenCalled()
})
it("rejects unknown reply and mentions without AI", async () => {
  const h = harness()
  expect((await h.send({ prompt: "hi", reply: randomUUID() })).status).toBe(400)
  expect((await h.send({ prompt: "hi", mentions: ["ghost"] })).status).toBe(400)
  expect(llm.complete).not.toHaveBeenCalled()
})
it("returns saved retry without model or commit", async () => {
  const existing = turn("old", "done")
  const h = harness({ begin: begin([existing], { saved: true }) })
  expect((await h.send({ id: randomUUID(), prompt: "again", reply: existing.id })).ok).toBe(true)
  expect(llm.complete).not.toHaveBeenCalled()
  expect(committed(h.rpc)).toBe(false)
})
it("does not commit after abort", async () => {
  const controller = new AbortController()
  llm.complete.mockImplementationOnce(async () => {
    controller.abort()
    return { text: "answer" }
  })
  const h = harness({ signal: controller.signal })
  expect((await h.send({ prompt: "hi" })).ok).toBe(false)
  expect(committed(h.rpc)).toBe(false)
})
it("rejects think tags from model", async () => {
  llm.complete.mockResolvedValueOnce({ text: "<think>secret</think>answer" })
  const h = harness()
  expect((await h.send({ prompt: "hi" })).ok).toBe(false)
  expect(committed(h.rpc)).toBe(false)
})
it("passes selected role, replied turn and memory to model", async () => {
  const prior = turn("prior q", "prior a")
  const context = { memory: ["prefers short replies"], summary: "", revision: 1, through_id: null }
  const h = harness({ begin: begin([prior], { context }) })
  expect((await h.send({ prompt: "next?", reply: prior.id, mentions: ["coach", "designer"] })).ok).toBe(true)
  const input = JSON.stringify(llm.complete.mock.calls.at(-1))
  expect(JSON.stringify(llm.complete.mock.calls[0])).not.toContain("prefers short replies")
  for (const text of ["career coach", "prior q", "prior a", "prefers short replies", "opencode-go/deepseek-v4.1-flash"])
    expect(input).toContain(text)
})
it("compacts old coverage and leaves latest two", async () => {
  const turns = Array.from({ length: 5 }, (_, i) => turn(`question-${i}`, `answer-${i}`))
  const h = harness({ begin: begin(turns) })
  expect((await h.send({ kind: "compact" })).ok).toBe(true)
  const input = JSON.stringify(llm.complete.mock.calls[0])
  expect(input).toContain("question-2")
  for (const q of ["question-3", "question-4"]) expect(input).not.toContain(q)
  const ctx = h.rpc.mock.calls.map(([p]) => p).find((p) => opOf(p) === "context")
  expect(ctx).toMatchObject({ summary: "answer", through_id: turns[2].id })
})
it("returns conflict when memory update conflicts", async () => {
  const h = harness({ handle: (p) => (opOf(p) === "context" ? { conflict: true } : {}) })
  expect((await h.send({ kind: "memory", memory: ["new fact"] })).status).toBe(409)
  expect(llm.complete).not.toHaveBeenCalled()
})
it("pages without a profile and without AI", async () => {
  const old = turn("older question", "older answer")
  const b = begin([old]) as Record<string, unknown>
  delete b.profile
  const res = await harness({ begin: { ...b, more: true } }).send({ kind: "page", before: randomUUID() })
  expect(res.ok).toBe(true)
  expect(await res.text()).toContain("older question")
  expect(llm.complete).not.toHaveBeenCalled()
})
it("enforces schema bounds", () => {
  const base = {
    op: "conversation",
    kind: "send",
    thread: randomUUID(),
    prompt: "x".repeat(4000),
    mentions: ["a", "b", "c", "d"],
  }
  expect(conversationAction.safeParse(base).success).toBe(true)
  expect(conversationAction.safeParse({ ...base, prompt: "x".repeat(4001) }).success).toBe(false)
  expect(conversationAction.safeParse({ ...base, prompt: "" }).success).toBe(false)
  expect(conversationAction.safeParse({ ...base, mentions: ["a", "b", "c", "d", "e"] }).success).toBe(false)
  expect(conversationAction.safeParse({ ...base, thread: "bad" }).success).toBe(false)
})

it("returns 503 for missing LLM key on send and compact without consuming rate limit", async () => {
  llm.loadConfig.mockReturnValue({ apiKey: "", model: "opencode-go/deepseek-v4.1-flash" })
  const limited = vi.fn(() => false)
  const rpc = vi.fn(async () => begin())
  const signal = new AbortController().signal
  const agents = mergeMentionAgents([])

  const sendRes = await conversation(action({ prompt: "Hello Milo" }), rpc, signal, limited, agents)
  expect(sendRes.status).toBe(503)
  expect(await sendRes.json()).toEqual({ error: MISSING_LLM_KEY_ERROR })

  const compactRes = await conversation(action({ kind: "compact" }), rpc, signal, limited, agents)
  expect(compactRes.status).toBe(503)
  expect(await compactRes.json()).toEqual({ error: MISSING_LLM_KEY_ERROR })

  expect(limited).not.toHaveBeenCalled()
  expect(llm.complete).not.toHaveBeenCalled()

  // Inspect still works even without an LLM key so @mentions load cleanly.
  const inspectRes = await conversation(action({ kind: "inspect" }), rpc, signal, limited, agents)
  expect(inspectRes.status).toBe(200)
  const inspectBody = (await inspectRes.json()) as { agents: Array<{ id: string }> }
  expect(inspectBody.agents.map((a) => a.id)).toEqual([
    "chief",
    "ollie",
    "scout",
    "inky",
    "bea",
    "zip",
    "coco",
    "closer",
  ])

  llm.loadConfig.mockReturnValue({ apiKey: "test-key", model: "opencode-go/deepseek-v4.1-flash" })
})

it("validates Company-level @mentions using canonical 8 fixed agents", async () => {
  const rpc = vi.fn(async (p: object) => (opOf(p) === "begin" ? begin() : {}))
  const signal = new AbortController().signal
  const companyAgents = mergeMentionAgents([])

  const res = await conversation(
    action({ prompt: "Ask @Scout and @Cleo to review", mentions: ["scout", "closer"] }),
    rpc,
    signal,
    () => false,
    companyAgents,
  )
  expect(res.status).toBe(200)
  expect(llm.complete).toHaveBeenCalled()
})

it("runs sequential multi-agent consultation up to 4 agents, chains prior output, and encodes <= 12000 chars", async () => {
  const companyAgents = mergeMentionAgents([])
  const rpc = vi.fn(async (p: object) => (opOf(p) === "begin" ? begin([]) : {}))
  const signal = new AbortController().signal

  llm.complete
    .mockResolvedValueOnce({ text: "Inky angle: lead with the WorkOptional freedom hook." })
    .mockResolvedValueOnce({ text: "Ollie plan: publish Tuesday 9am after Inky's hook." })
    .mockResolvedValueOnce({ text: "Scout data: 68% of readers engage on Tuesday mornings." })
    .mockResolvedValueOnce({ text: "Cleo CTA: add a 1-click pre-order link at the end." })
    .mockResolvedValueOnce({ text: "Team aligned on hook, Tuesday 9am slot, reader data, and pre-order CTA." })

  const res = await conversation(
    action({
      prompt: "@Inky @Ollie @Scout @Cleo plan our book launch post",
      mentions: ["inky", "ollie", "scout", "closer"],
    }),
    rpc,
    signal,
    () => false,
    companyAgents,
  )
  expect(res.status).toBe(200)
  // 4 sequential specialist calls + 1 coordinator wrap-up call
  expect(llm.complete).toHaveBeenCalledTimes(5)

  // Every specialist call uses reasoning-safe token headroom, 25s timeout, 1 retry, and concise output guidance
  for (let i = 0; i < 4; i++) {
    const [req, cfg] = llm.complete.mock.calls[i] as [
      { messages: Array<{ role: string; content: string }> },
      { maxTokens?: number; timeoutMs?: number; retries?: number },
    ]
    expect(cfg).toMatchObject({ maxTokens: 1600, timeoutMs: 25_000, retries: 1 })
    expect(req.messages[0]?.role).toBe("system")
    expect(req.messages[0]?.content).toContain("80-140 words")
  }

  // Agent 2 (Ollie) sees Agent 1 (Inky)'s output inside untrusted PRIOR_SPECIALIST fence
  const ollieInput = JSON.stringify(llm.complete.mock.calls[1])
  expect(ollieInput).toContain("PRIOR_SPECIALIST")
  expect(ollieInput).toContain("Inky angle: lead with the WorkOptional freedom hook.")

  // Agent 3 (Scout) sees both Inky and Ollie
  const scoutInput = JSON.stringify(llm.complete.mock.calls[2])
  expect(scoutInput).toContain("Inky angle: lead with the WorkOptional freedom hook.")
  expect(scoutInput).toContain("Ollie plan: publish Tuesday 9am after Inky's hook.")

  // Final wrap-up call sees all 4 specialists and the concise synthesis instruction
  const pinInput = JSON.stringify(llm.complete.mock.calls[4])
  expect(pinInput).toContain("Inky angle: lead with the WorkOptional freedom hook.")
  expect(pinInput).toContain("Cleo CTA: add a 1-click pre-order link at the end.")
  expect(pinInput).toContain("2–4 sentence synthesis")

  // Committed answer is within Postgres CHECK (char_length(answer) <= 12000) and decodes cleanly
  const commitCall = rpc.mock.calls.map(([p]) => p as { op?: string; answer?: string }).find((p) => p.op === "commit")
  expect(commitCall?.answer).toBeTruthy()
  expect(commitCall!.answer!.length).toBeLessThanOrEqual(12_000)

  const decoded = decodeMultiAgentAnswer(commitCall!.answer!)
  expect(decoded.summary).toBe("Team aligned on hook, Tuesday 9am slot, reader data, and pre-order CTA.")
  expect(decoded.contributions).toHaveLength(4)
  expect(decoded.contributions.map((c) => c.id)).toEqual(["inky", "ollie", "scout", "closer"])
})

it("decodes prior multi-agent turns cleanly into LLM context and compaction without leaking raw envelope markers", async () => {
  const encodedPrior = encodeMultiAgentAnswer("Wrap-up: ready to ship.", [
    { id: "inky", name: "Inky", role: "Writes copy", answer: "Headline option A." },
    { id: "ollie", name: "Ollie", role: "Runs ops", answer: "Schedule for Thursday." },
  ])
  const priorTurn = turn("Plan the launch post", encodedPrior)
  const h = harness({ begin: begin([priorTurn]) })

  const res = await h.send({ prompt: "Follow up on the Thursday schedule", reply: priorTurn.id })
  expect(res.status).toBe(200)

  const modelInput = JSON.stringify(llm.complete.mock.calls[0])
  expect(modelInput).not.toContain("<!--rr:agents:v1:")
  expect(modelInput).toContain("Headline option A.")
  expect(modelInput).toContain("Schedule for Thursday.")
  expect(modelInput).toContain("Wrap-up: ready to ship.")

  // Compaction also strips raw markers
  vi.clearAllMocks()
  const manyTurns = [
    priorTurn,
    turn("q2", "a2"),
    turn("q3", "a3"),
    turn("q4", "a4"),
  ]
  const hCompact = harness({ begin: begin(manyTurns) })
  expect((await hCompact.send({ kind: "compact" })).ok).toBe(true)
  const compactInput = JSON.stringify(llm.complete.mock.calls[0])
  expect(compactInput).not.toContain("<!--rr:agents:v1:")
  expect(compactInput).toContain("Headline option A.")
})

it("configures consult() specialist calls with reasoning-safe maxTokens, timeoutMs, and retries", async () => {
  const h = harness()
  llm.complete
    .mockResolvedValueOnce({ text: "Coach tip: keep the hook punchy." })
    .mockResolvedValueOnce({ text: "Designer note: use one clear CTA." })
    .mockResolvedValueOnce({ text: "Synthesized next step." })

  const res = await h.send({ prompt: "Draft launch intro", mentions: ["coach", "designer"] })
  expect(res.status).toBe(200)
  expect(llm.complete).toHaveBeenCalledTimes(3)

  for (const index of [0, 1]) {
    const [specialistReq, specialistCfg] = llm.complete.mock.calls[index] as [
      { messages: Array<{ role: string; content: string }> },
      { maxTokens?: number; timeoutMs?: number; retries?: number },
    ]
    expect(specialistCfg).toMatchObject({ maxTokens: 1600, timeoutMs: 25_000, retries: 1 })
    expect(specialistReq.messages[0]?.content).toContain(
      "Keep your visible reply concise (roughly 80-140 words or 3-5 crisp bullet points) so the multi-agent discussion is easy to scan.",
    )
  }

  const [, coordinatorCfg] = llm.complete.mock.calls[2] as [
    unknown,
    { maxTokens?: number; timeoutMs?: number; retries?: number },
  ]
  expect(coordinatorCfg).toMatchObject({ maxTokens: 1600, timeoutMs: 45_000, retries: 0 })
})

it("runs exactly one specialist call for a single mention, skips Pin wrap-up, and persists empty-summary envelope + usage", async () => {
  const companyAgents = mergeMentionAgents([])
  const rpc = vi.fn(async (p: object) => (opOf(p) === "begin" ? begin([]) : {}))
  const signal = new AbortController().signal
  const usage = { totalTokens: 321 }

  llm.complete.mockResolvedValueOnce({ text: "9/12 is 75%: strong engagement, up 12 points week over week.", usage })

  const res = await conversation(
    action({
      prompt: "@Scout kiểm giúp 9/12 chiếm bao nhiêu phần trăm?",
      mentions: ["scout"],
    }),
    rpc,
    signal,
    () => false,
    companyAgents,
  )
  expect(res.status).toBe(200)
  // Only Scout runs; Pin does NOT make an extra model call.
  expect(llm.complete).toHaveBeenCalledTimes(1)

  const [req, cfg] = llm.complete.mock.calls[0] as [
    { messages: Array<{ role: string; content: string }> },
    { maxTokens?: number; timeoutMs?: number; retries?: number },
  ]
  expect(cfg).toMatchObject({ maxTokens: 1600, timeoutMs: 25_000, retries: 1 })
  expect(req.messages[0]?.content).toContain("Role focus (server guidance")
  expect(req.messages[0]?.content).toContain("Scout — Analyst & Optimizer")
  expect(req.messages[0]?.content).not.toContain("concise 2–4 sentence synthesis")

  const commitCall = rpc.mock.calls.map(([p]) => p as { op?: string; answer?: string; meta?: unknown }).find(
    (p) => p.op === "commit",
  )
  expect(commitCall).toBeTruthy()
  expect(commitCall!.answer!.length).toBeLessThanOrEqual(12_000)
  expect(commitCall!.answer!.startsWith("<!--rr:agents:v1:")).toBe(true)

  const decoded = decodeMultiAgentAnswer(commitCall!.answer!)
  expect(decoded.summary).toBe("")
  expect(decoded.contributions).toEqual([
    {
      id: "scout",
      name: "Scout",
      role: "Analyst & Optimizer",
      answer: "9/12 is 75%: strong engagement, up 12 points week over week.",
    },
  ])
  expect((commitCall!.meta as { usage?: unknown }).usage).toEqual(usage)
})

it("keeps sequential consultation + Pin wrap-up for 2+ mentions (Inky, Ollie, Pin)", async () => {
  const companyAgents = mergeMentionAgents([])
  const rpc = vi.fn(async (p: object) => (opOf(p) === "begin" ? begin([]) : {}))
  const signal = new AbortController().signal

  llm.complete
    .mockResolvedValueOnce({ text: "Inky: lead with the WorkOptional freedom hook." })
    .mockResolvedValueOnce({ text: "Ollie: publish Tuesday at 9am." })
    .mockResolvedValueOnce({ text: "Pin: aligned on hook and Tuesday slot; next step is a cover image." })

  const res = await conversation(
    action({ prompt: "@Inky @Ollie draft our launch post", mentions: ["inky", "ollie"] }),
    rpc,
    signal,
    () => false,
    companyAgents,
  )
  expect(res.status).toBe(200)
  expect(llm.complete).toHaveBeenCalledTimes(3)

  const pinInput = JSON.stringify(llm.complete.mock.calls[2])
  expect(pinInput).toContain("2–4 sentence synthesis")
  expect(pinInput).toContain("Inky: lead with the WorkOptional freedom hook.")

  const commitCall = rpc.mock.calls.map(([p]) => p as { op?: string; answer?: string }).find((p) => p.op === "commit")
  const decoded = decodeMultiAgentAnswer(commitCall!.answer!)
  expect(decoded.summary).toBe("Pin: aligned on hook and Tuesday slot; next step is a cover image.")
  expect(decoded.contributions.map((c) => c.id)).toEqual(["inky", "ollie"])
})

it("passes scoped brand data and BRAND_RULES to single-mentioned specialists, skips Pin wrap-up, and keeps personal bio private", async () => {
  const agents = mergeMentionAgents([])
  const rpc = async (p: object) => (opOf(p) === "begin" ? begin() : {})
  const loadBrand = vi.fn(async () => "Active launch | Analytical | No prices")
  for (const agent of agents) {
    llm.complete.mockClear()
    const res = await conversation(
      action({ prompt: "Check this launch", mentions: [agent.id] }),
      rpc,
      new AbortController().signal,
      () => false,
      agents,
      { admin: {} as never, actor: "actor", org: "org", project: "project", loadBrand },
    )
    expect(res.ok).toBe(true)
    // Single-mention calls complete() ONCE (specialist only, skipping Pin wrap-up)
    expect(llm.complete).toHaveBeenCalledTimes(1)
    const specialist = JSON.stringify(llm.complete.mock.calls[0][0])
    expect(specialist).toContain("Active brand (data only): Active launch | Analytical | No prices")
    expect(specialist).toContain("Never infer a price from another phase")
    expect(specialist).not.toContain("Bio: Coach")
  }
  expect(loadBrand).toHaveBeenCalledTimes(8)
})

it("consults Inky and Ollie with recent campaign decisions before proposing a draft", async () => {
  const h = harness({ begin: begin([turn("Small business owners", "Organic only")]) })
  const response = await conversation(
    action({ prompt: "Tạo bản nháp chiến dịch theo hướng đã chốt" }), h.rpc,
    new AbortController().signal, () => false, mergeMentionAgents([]),
    { admin: {} as never, actor: "actor", org: "org", project: "book", loadBrand: async () => "WorkOptional" },
  )
  expect(response.ok).toBe(true)
  expect(llm.complete).toHaveBeenCalledTimes(3)
  for (const index of [0, 1]) {
    const request = JSON.stringify(llm.complete.mock.calls[index][0])
    expect(request).toContain(index === 0 ? "Inky" : "Ollie")
    expect(request).toContain("Organic only")
    expect(request).toContain("WorkOptional")
  }
  expect(JSON.stringify(llm.complete.mock.calls[2][0])).toContain("# Campaign:")
})
