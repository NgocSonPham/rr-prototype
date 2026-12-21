import { afterEach, expect, it, vi } from "vitest"
import { writeFile } from "node:fs/promises"
import { packageTokenizer } from "./package-tokenizer"
import { revision } from "../src/lib/website-agent/tokenizer-pin"

vi.mock("node:fs/promises", () => ({
  readFile: vi.fn(async () => Buffer.from("bad cache")),
  writeFile: vi.fn(),
  mkdir: vi.fn(),
}))

afterEach(() => { vi.restoreAllMocks() })

it("rejects a corrupt cache and corrupt upstream without writing either", async () => {
  const network = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("bad upstream"))
  await expect(packageTokenizer()).rejects.toThrow("digest")
  expect(network).toHaveBeenCalledTimes(2)
  expect(network.mock.calls.map(([url]) => String(url))).toEqual(["tokenizer.json", "tokenizer_config.json"].map(file =>
    "https://huggingface.co/deepseek-ai/DeepSeek-V4.1-Flash/resolve/" + revision + "/" + file))
  expect(writeFile).not.toHaveBeenCalled()
})

it("refuses cross-origin redirects", async () => {
  const network = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.redirect("https://example.org/other"))
  await expect(packageTokenizer()).rejects.toThrow("download failed")
  expect(network).toHaveBeenCalledTimes(2)
  expect(network.mock.calls.every(([, options]) => options?.redirect === "manual")).toBe(true)
  expect(writeFile).not.toHaveBeenCalled()
})
