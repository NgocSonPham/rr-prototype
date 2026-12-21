// Signed-in Test tab: the agent's tests, "Run tests" and the graded results.
import { completeJson, loadConfig, type LlmConfig } from "@rr/llm"
import type { AgentDraft, AgentModel } from "@/lib/website-agent/types"
import { JUDGE_MAX_TOKENS, type JudgeModel } from "@/lib/website-agent/qa/judge"
import { handleTests } from "@/lib/website-agent/qa/tests-http"

export const runtime = "nodejs"
export const maxDuration = 300

/**
 * The AI judge: the same vcodex client and model as the replies, one short
 * JSON call. gradeCase retries it once with a backoff, so the client itself
 * does not retry (a run stays within maxDuration). JUDGE_MAX_TOKENS leaves room for
 * a model that thinks before it writes the verdict: a reply cut off at the
 * limit is not valid JSON, and the same prompt at temperature 0 is cut off
 * again on retry.
 */
/**
 * The AI key for test runs: VCODEX_TESTS_API_KEY when set, so a run of many
 * tests cannot use up the rate limit that live visitor chats need; otherwise
 * the same key as the replies.
 */
function testsConfig(): LlmConfig {
  const base = loadConfig()
  const own = process.env.VCODEX_TESTS_API_KEY?.trim()
  return own ? { ...base, apiKey: own } : base
}

/** The assistant's replies during a test run: the same model and settings as live, on the tests key. */
function testAgentModel(config: LlmConfig): AgentModel {
  return async ({ messages, jsonSchema }) => {
    const completion = await completeJson<AgentDraft>({ messages, jsonSchema, temperature: 0.2 }, config)
    return { json: completion.json, usage: completion.usage, model: completion.model, attempts: completion.attempts }
  }
}

function judgeModel(): JudgeModel | null {
  const base = testsConfig()
  if (!base.apiKey) return null
  const config = { ...base, timeoutMs: Math.min(base.timeoutMs, 45_000), maxTokens: JUDGE_MAX_TOKENS, retries: 0 }
  return async ({ messages, jsonSchema }) => {
    const completion = await completeJson({ messages, jsonSchema, temperature: 0 }, config)
    return { json: completion.json, usage: completion.usage }
  }
}

export function POST(request: Request): Promise<Response> {
  const config = testsConfig()
  return handleTests(request, { agent: config.apiKey ? testAgentModel(config) : null, judge: judgeModel() })
}
