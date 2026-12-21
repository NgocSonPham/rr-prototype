import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"

import {
  BRAND_PROFILE_JSON,
  BRAND_PROFILE_MD,
  ToolError,
  brandAnalyze,
  brandCheck,
  brandSection,
  createMemoryFilesTable,
  createMemoryStorage,
  emptyProfile,
  loadBrandProfile,
} from "../src/index.ts"

const fixture = await readFile(new URL("./fixtures/page.html", import.meta.url), "utf8")

const MODEL_PROFILE = {
  audience: "First-time investors who want a calm, plain-spoken guide.",
  product: {
    title: "The Ten Commandments of Investing",
    price: "$19",
    launchDate: "15 January",
    offer: "Free first chapter",
    ctaLink: "https://example.com/book",
  },
  voice: {
    tone: "calm, expert, East/West aware",
    sentenceLength: "short, under 15 words",
    maxSentenceWords: 15,
    wordsToUse: ["calm", "plain"],
    wordsToAvoid: ["guaranteed", "10x"],
  },
  visualStyle: { colours: ["#0B3D2E", "#F5E9D0"], fonts: ["Georgia"], notes: "Quiet, lots of space." },
  examples: {
    facebookPost: { do: "One idea, one link.", dont: "Promise returns." },
    commentReply: { do: "Thank them, answer in one line.", dont: "Argue." },
    dmReply: { do: "Offer the free chapter.", dont: "Give stock tips." },
  },
}

function setup(reply: string) {
  const files = createMemoryFilesTable()
  const storage = createMemoryStorage()
  const prompts: { system: string; prompt: string }[] = []
  const ctx = {
    files,
    storage,
    workspaceId: "workspace-1",
    fetch: (async () => new Response(fixture, { status: 200 })) as typeof fetch,
    llm: async (request: { system: string; prompt: string }) => {
      prompts.push(request)
      return reply
    },
  }
  return { files, storage, prompts, ctx }
}

test("brand.analyze reads the page and pasted text, then saves brand/profile.md and .json", async () => {
  const { files, storage, prompts, ctx } = setup(`Here you go:\n${JSON.stringify(MODEL_PROFILE)}`)

  await brandAnalyze.run({ url: "https://example.com/press", text: "A calm book about investing." }, ctx)

  assert.match(prompts[0].prompt, /WorkOptional launches on 15 January/)
  assert.match(prompts[0].prompt, /A calm book about investing\./)
  const markdown = storage.blobs.get(BRAND_PROFILE_MD)
  assert.ok(markdown)
  assert.match(markdown, /Brand profile \(version 1\)/)
  assert.match(markdown, /The Ten Commandments of Investing/)
  assert.match(markdown, /Facebook post/)
  const json = JSON.parse(storage.blobs.get(BRAND_PROFILE_JSON) ?? "{}")
  assert.equal(json.version, 1)
  assert.deepEqual(json.voice.wordsToAvoid, ["guaranteed", "10x"])
  assert.deepEqual(
    files.rows.map((row) => [row.name, row.campaign_id, row.workspace_id]),
    [
      [BRAND_PROFILE_JSON, null, "workspace-1"],
      [BRAND_PROFILE_MD, null, "workspace-1"],
    ],
  )
  assert.equal((await loadBrandProfile(ctx))?.product.title, "The Ten Commandments of Investing")
})

test("brand.analyze again makes version 2 and keeps version 1", async () => {
  const { storage, ctx } = setup(JSON.stringify(MODEL_PROFILE))
  await brandAnalyze.run({ text: "first" }, ctx)
  await brandAnalyze.run({ text: "second" }, ctx)

  assert.equal((await loadBrandProfile(ctx))?.version, 2)
  assert.ok(storage.blobs.has("brand/history/profile-v1.json"))
})

test("brand.analyze needs a source and a JSON reply", async () => {
  const { ctx } = setup("sorry, no JSON")
  await assert.rejects(brandAnalyze.run({}, ctx), (e) => e instanceof ToolError && e.code === "invalid_input")
  await assert.rejects(
    brandAnalyze.run({ text: "x" }, ctx),
    (e) => e instanceof ToolError && e.code === "bad_model_reply",
  )
})

test("brand.check scores a draft out of 100 with fixes", async () => {
  const { ctx } = setup(JSON.stringify(MODEL_PROFILE))
  // #151: called with no draft, it says what is missing instead of a bare schema error.
  await assert.rejects(
    brandCheck.run({}, ctx),
    (e) => e instanceof ToolError && e.code === "invalid_input" && /draft/.test(e.message),
  )
  await assert.rejects(
    brandCheck.run({ draft: "hello" }, ctx),
    (e) => e instanceof ToolError && e.code === "no_brand_profile",
  )
  await brandAnalyze.run({ text: "x" }, ctx)

  const good = (await brandCheck.run(
    { draft: "A calm, plain guide to investing. Read the first chapter: https://example.com/book" },
    ctx,
  )) as { score: number; pass: boolean; fixes: string[] }
  assert.equal(good.score, 100)
  assert.equal(good.pass, true)
  assert.deepEqual(good.fixes, [])

  const bad = (await brandCheck.run({ draft: "Guaranteed 10x returns, buy now!" }, ctx)) as typeof good
  assert.ok(bad.score < 90, `score ${bad.score}`)
  assert.equal(bad.pass, false)
  assert.ok(bad.fixes.some((fix) => fix.includes('"guaranteed"')))
  assert.ok(bad.fixes.some((fix) => fix.includes('"10x"')))
  assert.ok(bad.fixes.some((fix) => fix.includes("https://example.com/book")))

  // A reply is not a post: no CTA link needed.
  const reply = (await brandCheck.run({ draft: "Thanks, a calm answer.", channel: "comment reply" }, ctx)) as typeof good
  assert.equal(reply.score, 100)
})

test("brandSection enforces banned words, no-price-inference, confirmation, and project-only product facts", () => {
  const profile = emptyProfile()
  profile.voice.tone = "Calm and plain"
  profile.voice.wordsToAvoid = ["guaranteed", "10x"]
  profile.product.title = "Book 2: AI Age"

  const section = brandSection(profile)
  assert.match(section, /Words to avoid are banned\./)
  assert.match(section, /Ask for confirmation of missing or conflicting claims, dates, availability and prices\./)
  assert.match(section, /Never infer a price from another phase\./)
  assert.match(section, /Use only this project's product facts\./)
  assert.match(section, /- guaranteed/)
  assert.match(section, /- 10x/)
  assert.match(section, /Book 2: AI Age/)
})
