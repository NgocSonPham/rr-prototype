// One real vcodex call, used as local evidence that a JSON-schema reply comes
// back. The key is read from a git-ignored .env.local and is never printed:
// the output is checked for it before exiting.
//
//   pnpm exec tsx packages/llm/scripts/real-call.mts [env-file...]
//
// With no arguments it reads apps/worker/.env.local and apps/web/.env.local.
import { existsSync, readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { loadConfig, type LlmEnvironment } from "../src/config.ts"
import { VcodexClient } from "../src/vcodex.ts"

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../..")

function readEnv(paths: string[]): LlmEnvironment {
  const env: LlmEnvironment = {}
  for (const path of paths) {
    if (!existsSync(path)) continue
    for (const line of readFileSync(path, "utf8").split("\n")) {
      const match = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/)
      if (!match) continue
      let value = match[2].trim()
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1)
      }
      if (env[match[1]] === undefined) env[match[1]] = value
    }
  }
  return env
}

const given = process.argv.slice(2)
const files = given.length > 0 ? given : [join(repo, "apps/worker/.env.local"), join(repo, "apps/web/.env.local")]
const config = loadConfig(readEnv(files))

console.log(JSON.stringify({ step: "config", baseUrl: config.baseUrl, model: config.model, fallbackModel: config.fallbackModel, keyPresent: Boolean(config.apiKey), timeoutMs: config.timeoutMs }))
if (!config.apiKey) {
  console.error(`VCODEX_API_KEY is not set in ${files.join(", ")}`)
  process.exit(2)
}

const client = new VcodexClient({ ...config, log: (line) => console.log(JSON.stringify({ step: "log", line })) })
const started = Date.now()
const result = await client.complete({
  messages: [
    { role: "system", content: "You return compact JSON and nothing else." },
    { role: "user", content: 'Return an object with exactly these fields: ok=true, site="workoptional".' },
  ],
  jsonSchema: {
    name: "health_check",
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["ok", "site"],
      properties: { ok: { type: "boolean" }, site: { type: "string" } },
    },
  },
})

const payload = { step: "result", elapsedMs: Date.now() - started, model: result.model, fallback: result.fallback, attempts: result.attempts, json: result.json, usage: result.usage }
const printed = JSON.stringify(payload, null, 2)
console.log(printed)
if (printed.includes(config.apiKey)) {
  console.error("FAIL: the key appeared in the output")
  process.exit(1)
}
console.log(JSON.stringify({ step: "redaction", keyAbsent: true }))