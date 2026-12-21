import { describe, expect, it } from "vitest"
import { inspectHtml } from "./inspect"
import { styles } from "./styles"
import { download } from "./download"

const html = [
  "<head><meta content='Build &amp; ship kits' name='description'>",
  "<meta content='Acme Works' property='og:site_name'>",
  "<link href='/site.css' rel='stylesheet'></head><body>",
  "<h1>Gear for builders</h1><script>const secret = 'ignore-me'</script>",
  "<img src='/hero.png' width='1400'><img src='/hero.png' width='1400' alt=''>",
  "<img src='/badge.png' width='16' alt='badge'>",
  "<img class='brand__icon' src='/mark.svg' alt=''>",
  "</body>",
].join("")

describe("inspectHtml", () => {
  it("extracts metadata, stylesheet and candidates", () => {
    const result = inspectHtml(html)
    for (const value of ["Build & ship kits", "Acme Works", "Gear for builders"])
      expect(result.text).toContain(value)
    expect(result.text).not.toContain("ignore-me")
    expect(result.stylesheet).toBe("/site.css")
    expect(result.candidates).toHaveLength(2)
    expect(result.candidates).toContainEqual({ kind: "logos", src: "/mark.svg" })
    expect(result.candidates).toContainEqual({ kind: "images", src: "/hero.png" })
  })
  it("returns empty text for a script and title only shell", () => {
    const shell =
      "<html><head><title>Acme Works</title><script>boot()</script></head><body><script>run()</script></body></html>"
    expect(inspectHtml(shell).text.trim()).toBe("")
  })
})

describe("styles", () => {
  it("extracts font and distinct colors ignoring comments", () => {
    const css =
      ":root{--font:Inter, sans-serif;--primary:#111111}body{font-family:var(--font);color:#111111;border-color:#111111;background:#222222}/* #333333 */"
    const result = styles(css)
    expect(result.font).toContain("Inter")
    expect([...result.colors].sort()).toEqual(["#111111", "#222222"])
  })
})

describe("download", () => {
  const signal = new AbortController().signal
  it.each([
    ["not a url", "https://allowed.test"],
    ["http://allowed.test/a.png", "http://allowed.test"],
    ["https://user:pass@allowed.test/a.png", "https://allowed.test"],
    ["https://allowed.test:8443/a.png", "https://allowed.test"],
    ["https://other.test/a.png", "https://allowed.test"],
  ])("rejects %s", async (url, origin) => {
    await expect(download(url, ["text/html"], signal, origin)).rejects.toThrow()
  })
})

it("resolves heading colours and font from CSS variables with the last :root winning", () => {
  const html = `<h1 class='mast'><span class='part'>A</span><span class='rest'>B</span></h1>`
  const css = `:root{--fg:#111111;--neutral:#222222;--font:'Old Sans'} :root{--fg:#172031;--neutral:#889988;--font:'New Serif'} body{color:var(--fg);font:600 16px/1.4 var(--font),sans-serif} .mast .part{color:var(--neutral)} .mast .rest{color:var(--fg)}`
  const result = styles(css, inspectHtml(html).headingClasses)
  expect(result.colors[0]).toContain("#172031")
  expect(result.colors).toContain("#889988")
  expect(result.font).toContain("New Serif")
})
