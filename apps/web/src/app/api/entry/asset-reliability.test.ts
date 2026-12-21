import { beforeEach, describe, expect, it, vi } from "vitest"
vi.mock("./download", () => ({ download: vi.fn() }))
import { download } from "./download"
import { website } from "./website"
const base = "https://example.com"
const page = `${base}/page`
const html =
  '<h1>Example brand</h1><img class="logo" src="/logo.png"><img src="/cover.webp" width="800"><img src="/hero.webp" width="900">'
function mockFetch(fail = "") {
  vi.mocked(download).mockImplementation(async (source, types) => {
    const url = new URL(source, base)
    if (types.includes("text/html")) return { url, bytes: Buffer.from(html), mime: "text/html" }
    if (fail && url.pathname === fail) throw new Error("boom")
    return { url, bytes: Buffer.from(url.pathname), mime: "image/webp" }
  })
}
describe("website", () => {
  beforeEach(() => {
    vi.mocked(download).mockReset()
  })
  it("returns logo, cover and hero in order with page origin", async () => {
    mockFetch()
    const { assets, assetFailures } = await website(page)
    expect(assets.map((a) => [a.kind, new URL(a.url).pathname])).toEqual([
      ["logos", "/logo.png"],
      ["images", "/cover.webp"],
      ["images", "/hero.webp"],
    ])
    expect(assetFailures).toBe(0)
    const calls = vi.mocked(download).mock.calls.filter((c) => !c[1].includes("text/html"))
    expect(calls.length).toBeGreaterThan(0)
    expect(calls.every((c) => c[3] === base)).toBe(true)
  })
  it("keeps logo and one image when cover fetch rejects", async () => {
    mockFetch("/cover.webp")
    const { assets, assetFailures } = await website(page)
    expect(assets.map((a) => [a.kind, new URL(a.url).pathname])).toEqual([
      ["logos", "/logo.png"],
      ["images", "/hero.webp"],
    ])
    expect(assetFailures).toBe(1)
  })
})
