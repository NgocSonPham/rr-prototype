import { createHash } from "node:crypto"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { it, expect, vi } from "vitest"
import { loadConfig } from "../../../../../packages/llm/src/config"
import { contextPolicy } from "./context-config"

it("pins both routes and the locally provisioned tokenizer before activation", () => {
  const dir = mkdtempSync(".context-test-")
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
  try {
    const tokenizer = JSON.stringify({ version: "1.0", decoder: null, post_processor: null, normalizer: null,
      added_tokens: [], pre_tokenizer: { type: "Whitespace" },
      model: { type: "WordLevel", unk_token: "[UNK]", vocab: { "[UNK]": 0, Hello: 1, xin: 2 } } })
    const digest = createHash("sha256").update(tokenizer).update("{}").digest("hex")
    const profile = { model: "primary", baseUrl: "fixture", window: 10000, reserve: 500,
      tokenizer: dir + "/tokenizer.json", config: dir + "/config.json", digest, verified: true }
    writeFileSync(profile.tokenizer, tokenizer)
    writeFileSync(profile.config, "{}")
    const config = loadConfig({ VCODEX_MODEL: "primary", VCODEX_BASE_URL: "fixture", VCODEX_FALLBACK_MODEL: "secondary" })
    const create = (...profiles: unknown[]) => contextPolicy(config, () => JSON.stringify, {
      NODE_ENV: "test", RR_CONTEXT_ROUTES: JSON.stringify(profiles), RR_CONTEXT_MODE: "live",
    })
    const secondary = { ...profile, model: "secondary" }
    expect(create(profile)).toBeUndefined()
    expect(create(profile, { ...secondary, verified: false })?.mode).toBe("observe")
    const policy = create(profile, secondary)!
    expect(policy.livePercent).toBe(0)
    expect(policy.mode).toBe("live")
    expect(policy.routes[0].count("Hello xin")).toBe(2)
    expect(policy.routes[0].budget).toBe(profile.window - config.maxTokens - profile.reserve)
    writeFileSync(profile.config, "{ }")
    expect(create(profile, secondary)).toBeUndefined()
  } finally {
    warn.mockRestore()
    rmSync(dir, { recursive: true })
  }
})
