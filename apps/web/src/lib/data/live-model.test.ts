import { describe, expect, it } from "vitest"
import {
  LIVE_MODEL_ID,
  LIVE_MODEL_LABEL,
  LIVE_PROVIDERS,
  liveProviderName,
  normalizeProviderId,
  providersFromAgents,
} from "./live-model"

describe("live model", () => {
  it("is the id the worker sends to the smart router", () => {
    expect(LIVE_MODEL_ID).toBe("qwen/deepseek-v4.1-flash")
    expect(LIVE_PROVIDERS).toHaveLength(1)
    expect(LIVE_PROVIDERS[0].models[0]).toBe(LIVE_MODEL_ID)
  })

  it("names the model and provider in the composer line", () => {
    expect(LIVE_MODEL_LABEL).toBe("Smart Router · vcodex")
  })

  it("shows OpenCode Go for the provider ids in the agents rows", () => {
    expect(liveProviderName("opencode")).toBe("OpenCode Go")
    expect(liveProviderName("opencode-go")).toBe("OpenCode Go")
    expect(liveProviderName("opencode go")).toBe("OpenCode Go")
    expect(liveProviderName("Anthropic")).toBe("Anthropic")
  })

  it("normalizes catalogue names and ids to the catalogue id", () => {
    expect(normalizeProviderId("OpenCode")).toBe("opencode")
    expect(normalizeProviderId("opencode-go")).toBe("opencode")
    expect(normalizeProviderId("Anthropic")).toBe("anthropic")
  })

  it("lists the AI providers from the agents rows, one entry per provider", () => {
    const providers = providersFromAgents([
      { provider: "opencode", model: LIVE_MODEL_ID },
      { provider: "opencode", model: LIVE_MODEL_ID },
    ])
    expect(providers).toEqual([
      { id: "opencode", name: "OpenCode Go", status: "connected", models: [LIVE_MODEL_ID] },
    ])
  })

  it("falls back to the live catalogue when there are no rows yet", () => {
    expect(providersFromAgents([])).toEqual(LIVE_PROVIDERS)
  })
})
