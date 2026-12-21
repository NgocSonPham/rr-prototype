// The production model for knowledge imports: the vcodex smart router through
// @rr/llm (server only; VCODEX_API_KEY is never NEXT_PUBLIC_). Tests inject a
// fake KnowledgeModel and never import this file.
//
// One call per batch, 45 s timeout, no retry and no second model, so a
// converting step stays inside the route's time limit; a failed batch falls
// back to the deterministic split instead of waiting.

import { completeJson, loadConfig } from "@rr/llm"
import type { KnowledgeModel } from "./convert"

export function knowledgeModel(signal?: AbortSignal): KnowledgeModel | null {
  const base = loadConfig()
  if (!base.apiKey) return null
  const config = { ...base, timeoutMs: Math.min(base.timeoutMs, 45_000), retries: 0, fallbackModel: base.model, maxTokens: 8_192 }
  return async ({ messages, jsonSchema }) => {
    const completion = await completeJson({ messages, jsonSchema, temperature: 0.1, signal }, config)
    return { json: completion.json }
  }
}
