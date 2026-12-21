# @rr/llm

The web app's client for the vcodex smart router (OpenAI-compatible chat
completions), so Next.js can answer without the worker. Adapted from
`apps/worker/src/llm/vcodex.ts` (same gateway, model id and request shape).

**Server only.** The entry point imports `server-only`, so a Client Component
that imports `@rr/llm` fails the Next.js build. `VCODEX_API_KEY` never reaches
the browser.

## Use

```ts
import { completeJson } from "@rr/llm"

const reply = await completeJson<{ answer: string }>({
  messages: [
    { role: "system", content: "Answer from the provided sources only." },
    { role: "user", content: question },
  ],
  jsonSchema: {
    name: "widget_reply",
    schema: {
      type: "object",
      required: ["answer"],
      properties: { answer: { type: "string" } },
    },
  },
})

reply.json.answer
reply.usage // { promptTokens, completionTokens, totalTokens, costUsd }
```

`complete()` is the free-text form. Both take the same request; `jsonSchema`
switches the gateway to `response_format: { type: "json_schema", ... }`.

## What every call does

1. Sends `temperature` (when given) and `max_tokens`, with the request aborted
   after `VCODEX_TIMEOUT_MS`.
2. Retries the primary model once on 429/5xx, a timeout, a network error, or a
   reply that is not valid JSON for the schema.
3. Tries `VCODEX_FALLBACK_MODEL` when that is a different model and the retry
   failed too. A bad key (401/403) or a bad request (400) fails at once.
4. Returns the token usage and `costUsd` on every reply. Cost comes from the
   gateway when it reports one, otherwise from
   `VCODEX_INPUT_USD_PER_MTOK` / `VCODEX_OUTPUT_USD_PER_MTOK`; with neither the
   cost is `null` (token counts are still returned).

`VCODEX_BASE_URL`, `VCODEX_MODEL` and the tuning variables are documented in
`.env.example`. `loadConfig()` reads them from `process.env`; passing a config
to `new VcodexClient(config)` replaces the environment (tests use a fake `fetch`).

## Real-call check (local evidence)

```bash
pnpm -C packages/llm exec tsx packages/llm/scripts/real-call.mts [env-file...]
```

Makes one schema call, prints the parsed reply and usage, and fails if the key
appears in its output. With no argument it reads `apps/worker/.env.local` and
`apps/web/.env.local`. Never commit the key or the env file.