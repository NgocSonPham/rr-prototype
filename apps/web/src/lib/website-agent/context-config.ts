import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { expectedDigest, profileName, tokenizerFiles } from "./tokenizer-pin"
import { Tokenizer } from "@huggingface/tokenizers"
import type { LlmConfig } from "@rr/llm"
import { z } from "zod"
import { inputBudget, type ContextPolicy, type RouteMeter } from "./context-budget"

const positive = z.number().int().positive()
const profile = z.object({
  baseUrl: z.string(), model: z.string(), window: positive, input: positive.optional(), reserve: positive,
  verified: z.boolean().default(false),
}).and(z.union([
  z.object({ profile: z.literal(profileName) }),
  z.object({ profile: z.undefined().optional(), tokenizer: z.string(), config: z.string(), digest: z.string().regex(/^[a-f0-9]{64}$/) }),
]))

// Files are packaged during build or provisioned locally by the operator. No runtime downloads or chat data
// leave this process for counting. A changed gateway/model must be calibrated.
export function contextPolicy(config: LlmConfig, wire: (model: string) => RouteMeter["wire"],
  env: NodeJS.ProcessEnv = process.env): ContextPolicy | undefined {
  if (!env.RR_CONTEXT_ROUTES || env.RR_CONTEXT_MODE === "off") return
  try {
    const profiles = z.array(profile).parse(JSON.parse(env.RR_CONTEXT_ROUTES))
    const routes = [...new Set([config.model, config.fallbackModel].filter(Boolean))].map(model => {
      const p = profiles.find(entry => entry.model === model && entry.baseUrl === config.baseUrl)
      if (!p) throw new Error("missing route")
      // Node resolves these relative to the function root. Trace only the
      // two pinned inputs explicitly, never a dynamic glob over the app.
      const [json, options] = (p.profile ? tokenizerFiles : [p.tokenizer, p.config])
        .map(path => readFileSync(/* turbopackIgnore: true */ path))

      const digest = createHash("sha256").update(json).update(options).digest("hex")
      if (digest !== (p.profile ? expectedDigest : p.digest)) throw new Error("tokenizer changed")
      const tokenizer = new Tokenizer(JSON.parse(json.toString("utf8")), JSON.parse(options.toString("utf8")))
      const route = createHash("sha256").update(JSON.stringify([config.baseUrl, model, digest])).digest("hex").slice(0, 16)
      return { route, verified: p.verified, budget: inputBudget(p.window, config.maxTokens, p.reserve, p.input),
        count: (text: string) => {
          const ids = tokenizer.encode(text).ids
          if (text.trim() && (!ids.length || !ids.every(Number.isSafeInteger))) throw new Error("Incomplete tokenization")
          return ids.length
        }, wire: wire(model) }
    })
    const mode = env.RR_CONTEXT_MODE
    return { routes, livePercent: Number(env.RR_CONTEXT_LIVE_PERCENT ?? 0), mode: routes.every(r => r.verified) && (mode === "practice" || mode === "live") ? mode : "observe",
      report: sample => console.log("[website-context]", JSON.stringify(sample)) }
  } catch {
    console.warn("[website-context] missing or invalid route profile, expansion disabled")
    return
  }
}
