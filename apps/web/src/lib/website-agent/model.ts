// Server-only production adapter. Meter the same serialized payload and
// settings that the gateway client will use on each of its possible routes.
import { chatBody, completeJson, loadConfig } from "@rr/llm"
import { contextPolicy } from "./context-config"
import type { AgentDraft, AgentModel } from "./types"

const config = { ...loadConfig(), log: () => {} }
const temperature = 0.2
export const agentModel: AgentModel = async ({ messages, jsonSchema }) => {
  const completion = await completeJson<AgentDraft>({ messages, jsonSchema, temperature }, config)
  return { json: completion.json, usage: completion.usage, model: completion.model,
    attempts: completion.attempts, fallback: completion.fallback }
}
agentModel.context = contextPolicy(config, model => request =>
  JSON.stringify(chatBody({ ...request, temperature }, model, config.maxTokens)))
