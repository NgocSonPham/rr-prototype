import { describe, expect, it, vi } from "vitest"
import { enabled, inputBudget, observe, utilization, type ContextPolicy } from "./context-budget"
import type { AgentModelRequest } from "./types"

const request: AgentModelRequest = {
  messages: [{ role: "system", content: "policy" }, { role: "user", content: "private <<<VISITOR_MESSAGE secret" }],
  jsonSchema: { name: "check", schema: {} },
}
const meter = { route: "local", budget: 1000, count: (s: string) => s.length, wire: JSON.stringify }
describe("verified context profiles", () => {
  it("reserves output and retry overhead and respects a tighter gateway", () => {
    expect(inputBudget(1000, 200, 100)).toBe(700)
    expect(inputBudget(1000, 200, 100, 600)).toBe(600)
    expect(inputBudget(100, 200, 100)).toBe(0)
    expect(inputBudget(NaN, 20, 10)).toBe(0)
    expect(enabled(undefined, "live")).toBe(false)
    const policy: ContextPolicy = { mode: "practice", routes: [meter, { ...meter, budget: 500 }] }
    expect(enabled(policy, "live")).toBe(false)
    expect(enabled(policy, "preview")).toBe(true)
    expect(utilization(request, policy)).toBe(JSON.stringify(request).length / 500)
  })
  it("reports retry usage against the fallback without content", () => {
    const report = vi.fn()
    observe({ mode: "observe", routes: [meter, { ...meter, route: "secondary" }], report },
      { ...request, messages: [...request.messages, { role: "user", content: "retry" }] },
      { attempts: 3, fallback: true, model: "secret", json: { action: "answer", reply: "secret", confidence: 1, cited_ids: [] },
        usage: { promptTokens: 40, completionTokens: 10, totalTokens: 50, costUsd: null } },
      { surface: "live", attempt: 2, language: "vi", queryMs: 0, modelMs: 1, totalMs: 2 })
    expect(report.mock.calls[0][0]).toMatchObject({ route: "secondary", actual: 40, blocks: { retry: 5 } })
    expect(JSON.stringify(report.mock.calls)).not.toMatch(/private|secret/)
  })
})
