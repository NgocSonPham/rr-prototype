import assert from "node:assert/strict"
import test from "node:test"

import {
  emptyProfile,
  mergeAnalyzed,
  missingFields,
  normalizeProfile,
  parseSavedProfile,
  renderProfileMarkdown,
} from "../src/brand-profile.ts"
import { brandAnalyze, createMemoryFilesTable, createMemoryStorage, loadBrandProfile } from "../src/index.ts"
import type { ToolContext } from "../src/index.ts"

const META = { version: 3, updatedAt: "2026-12-09T12:00:00Z", url: null, hasText: false, updatedBy: "you" }

const SAVED = {
  identity: {
    name: "WorkOptional",
    tagline: "Invest calmly",
    website: "https://workoptional.ai",
    description: "A book and course on calm investing.",
    logos: [
      { id: "a", path: "brand/logos/1-wordmark.png", name: "wordmark.png", variant: "primary", mimeType: "image/png", size: 2048, isPrimary: false, uploadedAt: "2026-12-09" },
      { id: "b", path: "brand/logos/2-icon.svg", name: "icon.svg", variant: "icon", mimeType: "image/svg+xml", size: 512, isPrimary: true, uploadedAt: "2026-12-09" },
      { id: "c", path: "../other-workspace/secret.png", name: "x.png", variant: "icon" },
      { id: "d", path: "brand/logos/3-dark.png", variant: "weird" },
    ],
  },
  custom: [
    { id: "s1", title: "Spokesperson", fields: [{ id: "f1", label: "Name", value: "Thanh" }, { label: "", value: "" }] },
    { title: "", fields: [] },
  ],
}

test("normalizeProfile keeps identity, logos and custom sections", () => {
  const profile = normalizeProfile(SAVED, META)
  assert.equal(profile.identity.name, "WorkOptional")
  assert.equal(profile.updatedBy, "you")
  assert.deepEqual(profile.identity.logos.map((logo) => logo.path), ["brand/logos/1-wordmark.png", "brand/logos/2-icon.svg", "brand/logos/3-dark.png"])
  assert.deepEqual(profile.identity.logos.map((logo) => logo.isPrimary), [false, true, false])
  assert.equal(profile.identity.logos[2].variant, "other")
  assert.equal(profile.custom.length, 1)
  assert.deepEqual(profile.custom[0].fields, [{ id: "f1", label: "Name", value: "Thanh" }])
})

test("a profile without a marked logo makes the first one the main logo", () => {
  const profile = normalizeProfile({ identity: { logos: [{ path: "brand/logos/a.png" }, { path: "brand/logos/b.png" }] } }, META)
  assert.deepEqual(profile.identity.logos.map((logo) => logo.isPrimary), [true, false])
})

test("an old profile with no identity still loads", () => {
  const profile = parseSavedProfile(JSON.stringify({ version: 2, audience: "Investors" }))
  assert.ok(profile)
  assert.equal(profile.version, 2)
  assert.equal(profile.audience, "Investors")
  assert.deepEqual(profile.identity.logos, [])
  assert.deepEqual(profile.custom, [])
  assert.equal(parseSavedProfile("not json"), null)
})

test("mergeAnalyzed keeps what people provided", () => {
  const previous = normalizeProfile(SAVED, META)
  const analyzed = normalizeProfile({ identity: { name: "Work Optional Ltd", tagline: "" , website: "https://new.example" }, audience: "New audience" }, { ...META, version: 4, updatedBy: "ollie" })
  const merged = mergeAnalyzed(previous, analyzed)
  assert.equal(merged.identity.name, "WorkOptional")
  assert.equal(merged.identity.website, "https://workoptional.ai")
  assert.equal(merged.identity.logos.length, 3)
  assert.equal(merged.custom.length, 1)
  assert.equal(merged.audience, "New audience")
  assert.equal(merged.version, 4)
  assert.equal(mergeAnalyzed(null, analyzed), analyzed)
})

test("missingFields lists what each section still needs", () => {
  const empty = missingFields(emptyProfile())
  assert.deepEqual(empty.identity, ["Brand name", "Logo", "Tagline"])
  const full = missingFields(normalizeProfile(SAVED, META))
  assert.deepEqual(full.identity, [])
})

test("the markdown names the brand, the main logo and custom sections", () => {
  const markdown = renderProfileMarkdown(normalizeProfile(SAVED, META))
  assert.match(markdown, /- Brand name: WorkOptional/)
  assert.match(markdown, /- Main logo: brand\/logos\/2-icon\.svg/)
  assert.match(markdown, /## Spokesperson\n- Name: Thanh/)
  assert.match(markdown, /by you/)
})

test("brand.analyze does not drop logos uploaded on the Brand kit screen", async () => {
  const files = createMemoryFilesTable()
  const storage = createMemoryStorage()
  const reply = JSON.stringify({ identity: { name: "From the site" }, audience: "Readers" })
  const ctx = { workspaceId: "workspace-1", files, storage, llm: async () => reply, fetch: async () => new Response("") } as unknown as ToolContext
  await brandAnalyze.run({ text: "first" }, ctx)
  const first = await loadBrandProfile(ctx)
  assert.ok(first)
  const edited = { ...first, identity: { ...first.identity, name: "WorkOptional", logos: normalizeProfile(SAVED, META).identity.logos } }
  await storage.put("brand/profile.json", JSON.stringify(edited))
  await brandAnalyze.run({ text: "second" }, ctx)
  const second = await loadBrandProfile(ctx)
  assert.equal(second?.identity.name, "WorkOptional")
  assert.equal(second?.identity.logos.length, 3)
  assert.equal(second?.version, 2)
})

test("mergeAnalyzed never changes a locked field", () => {
  const previous = normalizeProfile({ ...SAVED, voice: { tone: "Calm", wordsToAvoid: ["10x"] }, audience: "", locked: ["voice.tone", "audience", "../x", "voice.tone"] }, META)
  assert.deepEqual(previous.locked, ["voice.tone", "audience"])
  const analyzed = normalizeProfile({ voice: { tone: "Hype", wordsToAvoid: [] }, audience: "Everyone" }, { ...META, version: 4 })
  const merged = mergeAnalyzed(previous, analyzed)
  assert.equal(merged.voice.tone, "Calm")
  assert.equal(merged.audience, "")
  assert.deepEqual(merged.voice.wordsToAvoid, [])
  assert.deepEqual(merged.locked, ["voice.tone", "audience"])
})
