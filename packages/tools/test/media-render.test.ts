import assert from "node:assert/strict"
import test from "node:test"

import {
  chromiumLaunchOptions,
  createBrandImageGenerator,
  createMediaGenerateTool,
  createSupabaseImageUploader,
  postImageHtml,
  renderPostPng,
} from "../src/index.ts"
import { headlineFromPrompt } from "../src/templates/post-image.ts"

const PNG_MAGIC = "89504e470d0a1a0a"
const LONG = "Most first-time investors lose money because they chase the loudest tip instead of following one boring rule every single month for ten years straight and never look back"

let chromiumOk = true
try {
  const { chromium } = await import("playwright-core")
  await (await chromium.launch(chromiumLaunchOptions())).close()
} catch {
  chromiumOk = false
}
const browser = { skip: chromiumOk ? false : "no Chromium on this machine" }

test("the template carries the brand colours, headline, book title and #10Cs, escaped", () => {
  const html = postImageHtml({ headline: "<b>Pay yourself first</b>" }, { width: 1080, height: 1350 })
  assert.match(html, /#0B1F3A/)
  assert.match(html, /#F4EFE6/)
  assert.match(html, /#F2A93B/)
  assert.match(html, /The Ten Commandments of Investing/)
  assert.match(html, /#10Cs/)
  assert.match(html, /&lt;b&gt;Pay yourself first/)
})

test("the headline defaults to the first sentence of the brief and is capped", () => {
  assert.equal(headlineFromPrompt("Rule one: save first. Then a long visual brief."), "Rule one: save first.")
  assert.ok(headlineFromPrompt("x ".repeat(400)).length <= 160)
})

test("the uploader stores the PNG under the workspace and returns a signed URL of at least 24 h", async () => {
  const calls: { url: string; body: unknown }[] = []
  const upload = createSupabaseImageUploader({
    url: "http://supabase.test/",
    serviceRoleKey: "k",
    bucket: "campaign-files",
    expiresInSeconds: 60,
    fetch: (async (url: string, init: { body: unknown }) => {
      calls.push({ url, body: init.body })
      return url.includes("/sign/")
        ? new Response(JSON.stringify({ signedURL: "/object/sign/campaign-files/w/c/a.png?token=t" }))
        : new Response("{}")
    }) as unknown as typeof fetch,
  })
  const url = await upload({ workspaceId: "w", campaignId: "c", fileName: "a.png", png: Buffer.from("x") })
  assert.equal(url, "http://supabase.test/storage/v1/object/sign/campaign-files/w/c/a.png?token=t")
  assert.equal(calls[0]?.url, "http://supabase.test/storage/v1/object/campaign-files/w/c/a.png")
  assert.equal(JSON.parse(calls[1]?.body as string).expiresIn, 86_400)
})

test("media.generate with the brand generator uploads the rendered image (fake renderer)", async () => {
  delete process.env.MEDIA_DRY_RUN
  const uploads: string[] = []
  const tool = createMediaGenerateTool({
    generate: createBrandImageGenerator({
      render: async () => ({ png: Buffer.from("png"), fits: true }),
      upload: async ({ workspaceId, fileName }) => {
        uploads.push(`${workspaceId}/${fileName}`)
        return "https://signed.example/a.png"
      },
    }),
  })
  const result = (await tool.run({ prompt: "Save first. Brief.", aspectRatio: "square" }, { workspaceId: "w1" })) as {
    status: string
    url: string
    width: number
    height: number
  }
  assert.equal(result.status, "generated")
  assert.equal(result.url, "https://signed.example/a.png")
  assert.deepEqual([result.width, result.height], [1080, 1080])
  assert.match(uploads[0] ?? "", /^w1\/post-square-.*\.png$/)
})

test("every generated image is listed in the campaign's Files", async () => {
  const rows: Array<{ name: string; path: string; kind: string | null; campaign_id: string | null }> = []
  const tool = createMediaGenerateTool({
    generate: createBrandImageGenerator({
      render: async () => ({ png: Buffer.from("png"), fits: true }),
      upload: async () => "https://signed.example/b.png",
    }),
  })
  const files = { findArtifact: async () => null, upsertArtifact: async (r: (typeof rows)[number]) => void rows.push(r) }
  await tool.run({ prompt: "Save first.", aspectRatio: "portrait" }, { workspaceId: "w1", campaignId: "c1", files } as never)
  assert.equal(rows.length, 1)
  assert.equal(rows[0]!.kind, "image")
  assert.equal(rows[0]!.campaign_id, "c1")
  assert.match(rows[0]!.path, /^w1\/c1\/post-portrait-.*\.png$/)
  assert.equal(rows[0]!.path, `w1/c1/${rows[0]!.name}`)
})

test("MEDIA_DRY_RUN=1 still returns the placeholder with the brand generator", async () => {
  process.env.MEDIA_DRY_RUN = "1"
  try {
    const tool = createMediaGenerateTool({
      generate: createBrandImageGenerator({
        render: async () => assert.fail("must not render"),
        upload: async () => assert.fail("must not upload"),
      }),
    })
    const result = (await tool.run({ prompt: "Cover" }, { workspaceId: "w" })) as { status: string; url: string }
    assert.equal(result.status, "dry_run")
    assert.match(result.url, /^https:\/\/placehold\.co\//)
  } finally {
    delete process.env.MEDIA_DRY_RUN
  }
})

for (const [name, size] of [
  ["portrait", { width: 1080, height: 1350 }],
  ["square", { width: 1080, height: 1080 }],
] as const) {
  test(`a real ${name} render is a PNG of the right size and a long headline fits`, browser, async () => {
    const { writeFileSync, mkdirSync } = await import("node:fs")
    for (const [label, headline] of [["short", "Pay yourself first."], ["long", LONG]] as const) {
      const { png, fits } = await renderPostPng({ headline }, size)
      assert.equal(png.subarray(0, 8).toString("hex"), PNG_MAGIC)
      assert.equal(png.readUInt32BE(16), size.width)
      assert.equal(png.readUInt32BE(20), size.height)
      assert.equal(fits, true, `${label} headline overflowed`)
      if (process.env.MEDIA_SAMPLE_DIR) {
        mkdirSync(process.env.MEDIA_SAMPLE_DIR, { recursive: true })
        writeFileSync(`${process.env.MEDIA_SAMPLE_DIR}/post-${name}-${label}.png`, png)
      }
    }
  })
}
