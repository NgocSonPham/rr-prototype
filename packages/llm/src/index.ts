// Server-only guard. `server-only` resolves to an empty module on the server
// (the `react-server` condition Next.js sets) and to a module that throws in a
// Client Component, so importing `@rr/llm` from client code fails the build.
// The vcodex key must never reach the browser; this is what enforces it.
import "server-only"

export type { CompleteRequest, Completion, JsonSchema, JsonSchemaFormat, LlmMessage, LlmUsage } from "./types"
export { VCODEX_BASE_URL, VCODEX_FALLBACK_MODEL, VCODEX_MODEL, loadConfig } from "./config"
export type { LlmConfig, LlmEnvironment } from "./config"
export {
  VcodexClient,
  VcodexError,
  chatBody,
  complete,
  completeJson,
  costOf,
  isAuthError,
  parseJsonReply,
  usageOf,
  validateJson,
  vcodexClient,
} from "./vcodex"