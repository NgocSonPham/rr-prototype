import { existsSync, readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { expect, it, vi } from "vitest"
import { loadConfig } from "../../../../../packages/llm/src/config"
import { contextPolicy } from "./context-config"
import { profileName, tokenizerFiles } from "./tokenizer-pin"

const config = loadConfig({})
function policy(mode: string, verified: boolean, profile = profileName) {
  return contextPolicy(config, () => JSON.stringify, {
    NODE_ENV: "test", RR_CONTEXT_MODE: mode,
    RR_CONTEXT_ROUTES: JSON.stringify([{ baseUrl: config.baseUrl, model: config.model, profile,
      window: config.maxTokens + 1000, reserve: 100, verified }]),
  })
}

it("keeps an off or unknown packaged profile inactive", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
  try {
    expect(policy("off", true)).toBeUndefined()
    expect(warn).not.toHaveBeenCalled()
    expect(policy("live", true, "unrecognized")).toBeUndefined()
  } finally {
    warn.mockRestore()
  }
})

it.runIf(process.env.RR_TOKENIZER_BUILD_TEST === "1")("traces and counts with the pinned server-only tokenizer", () => {
  const network = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Runtime fetch"))
  try {
    for (const route of ["widget", "widget/stream", "widget/preview", "website-agent/qa", "website-agent/inbox"]) {
      const trace = ".next/server/app/api/" + route + "/route.js.nft.json"
      const manifest: { files: string[] } = JSON.parse(readFileSync(trace, "utf8"))
      const paths = manifest.files.map(file => resolve(dirname(trace), file))
      for (const file of tokenizerFiles) {
        expect(paths).toContain(resolve(file))
        expect(existsSync("public/" + file)).toBe(false)
      }
      expect(paths.some(file => file.endsWith(".test.ts"))).toBe(false)
    }
    expect(policy("practice", false)?.mode).toBe("observe")
    const active = policy("practice", true)
    expect(active?.mode).toBe("practice")
    // Pinned tokenizer regression vectors, independent of gateway framing.
    expect(active?.routes[0].count("Hello, world!")).toBe(4)
    expect(active?.routes[0].count("Xin chào, bạn khỏe không?")).toBe(11)
    expect(active?.routes[0].count("🎉 abc")).toBe(3)
    expect(active?.routes[0].count('{"role":"user","content":"Đính chính"}')).toBe(12)
    expect(network).not.toHaveBeenCalled()
  } finally {
    network.mockRestore()
  }
})
