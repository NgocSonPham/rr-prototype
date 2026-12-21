import assert from "node:assert/strict"
import { test } from "node:test"
import { doodleHtml, doodlePalette, parseScene } from "../src/templates/doodle.ts"
import { DEFAULT_THEME, themeFromBrand } from "../src/templates/post-image.ts"
import { createMediaGenerateTool } from "../src/tools/media.ts"

test("parseScene keeps known words only, caps text and panels, and defaults the host", () => {
  const scene = parseScene({
    panels: [
      { caption: "Tháng 1", prop: "fire", characters: [{ who: "host", pose: "facepalm", face: "sad", say: "x".repeat(200) }, { pose: "dance", face: "evil" }] },
      { prop: "<script>", characters: [] },
      {}, {}, { caption: "fifth" },
    ],
  })!
  assert.equal(scene.panels.length, 4)
  const [a, b] = scene.panels
  assert.equal(a!.prop, "fire")
  assert.equal(a!.characters![0]!.pose, "facepalm")
  assert.ok(a!.characters![0]!.say!.length <= 70)
  assert.deepEqual(a!.characters![1], { who: "other", pose: "stand", face: "neutral" })
  assert.equal(b!.prop, undefined)
  assert.deepEqual(b!.characters, [{ who: "host", pose: "stand", face: "neutral" }])
  assert.equal(parseScene({ panels: [] }), null)
  assert.equal(parseScene("nope"), null)
})

test("doodle HTML escapes text, draws the host with the accent, and uses a light paper", () => {
  const theme = themeFromBrand({ colours: ["#14213D", "#FCA311", "#F5F1E8"], name: "Chú Tư" })
  const pal = doodlePalette(theme)
  assert.equal(pal.paper, "#F5F1E8")
  const html = doodleHtml(
    { headline: "Tin đồn <b>", layout: "myth_fact", scene: parseScene({ panels: [{ characters: [{ say: "<img onerror=x>" }] }, { characters: [{ who: "host", say: "Sự thật" }] }] })!, supporting: "Nguồn: WHO" },
    { width: 1080, height: 1350 },
    theme,
  )
  assert.ok(!html.includes("<img onerror"))
  assert.ok(html.includes("&lt;img onerror=x&gt;"))
  assert.ok(html.includes('class="tag no"') && html.includes('class="tag yes"'))
  assert.ok(html.includes(pal.accent))
  assert.ok(html.includes("Chú Tư"))
  assert.ok(!/<script/i.test(html))
  assert.ok(doodleHtml({ headline: "x", layout: "comic", scene: parseScene({ panels: [{}] })! }, { width: 1080, height: 1350 }, DEFAULT_THEME).includes("<svg"))
})

test("media.generate passes a doodle layout and its scene to the generator, and drops a doodle layout without a scene", async () => {
  const seen: unknown[] = []
  const tool = createMediaGenerateTool({ generate: async (request) => (seen.push(request), { url: "https://x/y.png", width: 1080, height: 1350 }) })
  await tool.run({ prompt: "p", headline: "h", layout: "versus", scene: { panels: [{ caption: "A" }, { caption: "B" }] } }, {} as never)
  await tool.run({ prompt: "p", headline: "h", layout: "comic" }, {} as never)
  const [a, b] = seen as { layout?: string; scene?: { panels: unknown[] } }[]
  assert.equal(a!.layout, "versus")
  assert.equal(a!.scene!.panels.length, 2)
  assert.equal(b!.layout, undefined)
})

test("saying layout: lines split on /, *words* coloured and escaped, kicker above", async () => {
  const { postImageHtml, highlightMarks } = await import("../src/templates/post-image.ts")
  assert.equal(highlightMarks("a *b<c>* d"), "a <em>b&lt;c&gt;</em> d")
  const html = postImageHtml({ layout: "saying", headline: "Dòng một / *dòng hai*", supporting: "Hóa ra…" }, { width: 1080, height: 1350 })
  assert.ok(html.includes('<span class="line">Dòng một</span><span class="line"><em>dòng hai</em></span>'))
  assert.ok(html.includes('<div class="kicker">Hóa ra…</div>'))
})

test("soft and news layouts", async () => {
  const { postImageHtml } = await import("../src/templates/post-image.ts")
  const soft = postImageHtml({ layout: "soft", headline: "Buồn xong *vẫn đi làm*" }, { width: 1080, height: 1350 })
  assert.ok(soft.includes('class="soft-card"') && soft.includes("<em>vẫn đi làm</em>"))
  const news = doodleHtml(
    { headline: "Thưởng Tết: *3 điều* <x>", layout: "news", scene: parseScene({ panels: [{ prop: "money", characters: [{ say: "Khoan!" }] }] })!, supporting: "Tin nóng" },
    { width: 1080, height: 1350 },
    DEFAULT_THEME,
  )
  assert.ok(news.includes('class="band"') && news.includes("<em>3 điều</em>") && news.includes("&lt;x&gt;") && news.includes("Tin nóng"))
})

test("note layout: lines, highlighter, escaped, signed", async () => {
  const { noteHtml, noteLines } = await import("../src/templates/note.ts")
  assert.deepEqual(noteLines("Chào bạn, / coi *thử* <b>"), ["Chào bạn,", "coi <mark>thử</mark> &lt;b&gt;"])
  const html = noteHtml({ headline: "Một / Hai" }, { width: 1080, height: 1350 }, DEFAULT_THEME)
  assert.ok(html.includes("<p>Một</p><p>Hai</p>") && html.includes('class="sign"') && html.includes("filter:url(#rough)"))
})
