import assert from "node:assert/strict"
import test from "node:test"

import { ToolError, brandCreate, createMemoryFilesTable, createMemoryStorage, loadBrandProfile, safeColours, strategySections, wordmarkSvg } from "../src/index.ts"

const DESIGN = {
  nameOptions: [
    { name: "AI Thật", why: "Short, says facts about AI" },
    { name: "Dân Tech & AI", why: "Names the audience" },
  ],
  identity: { name: "AI Thật", tagline: "Sự thật về AI cho người làm tech", description: "Phân tích AI ảnh hưởng tới việc làm tech, không giật tít." },
  persona: { name: "Anh Ba Đi Làm", who: "35 tuổi, 12 năm làm QA", story: "Từng mất việc vì cắt giảm.", talk: "Nói thẳng, hay hỏi lại người đọc", about: "Nhân vật do một nhóm nhỏ viết." },
  positioning: { for: "Người làm tech Việt", who: "lo AI thay thế", is: "page phân tích", that: "giải thích sự thật kèm nguồn", unlike: "page giật tít", because: "mỗi bài có nguồn" },
  audience: "Lập trình viên, tester, PM Việt 22-40",
  pillars: [
    { name: "AI fact", goal: "Sửa hiểu lầm", examples: "3 việc AI làm tốt hơn junior", share: "40%" },
    { name: "Case nghề", goal: "Câu chuyện thật", share: "30%" },
    { name: "Trend kinh tế", goal: "Hiểu bối cảnh", share: "30%" },
  ],
  hooks: { use: ["data bất ngờ có nguồn"], avoid: ["rage bait", "comment YES"] },
  voice: { tone: "bình tĩnh, rõ ràng", sentenceLength: "ngắn", maxSentenceWords: 18, wordsToUse: ["sự thật"], wordsToAvoid: ["sốc"] },
  visualStyle: { colours: ["#0B1220", "#22D3EE", "#0C1A2A"], fonts: ["Be Vietnam Pro"], notes: "" },
}

function setup(reply: string) {
  const storage = createMemoryStorage()
  const prompts: { system: string; prompt: string }[] = []
  const ctx = {
    files: createMemoryFilesTable(),
    storage,
    workspaceId: "workspace-1",
    llm: async (request: { system: string; prompt: string }) => (prompts.push(request), reply),
  }
  return { storage, prompts, ctx }
}

test("brand.create designs a brand from the brief, with strategy sections, safe colours and a wordmark", async () => {
  const { storage, prompts, ctx } = setup(JSON.stringify(DESIGN))
  const result = (await brandCreate.run({ brief: "Page AI fact cho dân tech bị ảnh hưởng bởi AI" }, ctx)) as { version: number; name: string; logo: string }
  assert.equal(result.version, 1)
  assert.equal(result.name, "AI Thật")
  assert.match(prompts[0]!.prompt, /Page AI fact/)
  const profile = (await loadBrandProfile(ctx))!
  assert.deepEqual(profile.custom.map((s) => s.id), ["names", "persona", "positioning", "pillars", "hooks"])
  assert.equal(profile.custom[3]!.fields[0]!.label, "AI fact (40%)")
  assert.equal(profile.custom[1]!.fields[0]!.value, "Anh Ba Đi Làm")
  // The third colour was unreadable on the background: replaced by white.
  assert.deepEqual(profile.visualStyle.colours, ["#0B1220", "#22D3EE", "#FFFFFF"])
  assert.equal(profile.identity.logos.length, 1)
  assert.equal(profile.identity.logos[0]!.isPrimary, true)
  const svg = await storage.get(result.logo)
  assert.match(String(svg), /<svg[^>]*>.*AI Thật/)
})

test("brand.create keeps a name the owner chose and rejects an empty brief or a non-JSON reply", async () => {
  const { ctx } = setup(JSON.stringify(DESIGN))
  const r = (await brandCreate.run({ brief: "x", name: "Tech Sống Sót" }, ctx)) as { name: string }
  assert.equal(r.name, "Tech Sống Sót")
  await assert.rejects(brandCreate.run({ brief: " " }, ctx), ToolError)
  await assert.rejects(brandCreate.run({ brief: "x" }, setup("sorry").ctx), ToolError)
})

test("helpers: colours, sections, wordmark escaping", () => {
  assert.deepEqual(safeColours(["nope"]), ["#0F172A", "#F59E0B", "#FFFFFF"])
  assert.deepEqual(strategySections({}), [])
  assert.match(wordmarkSvg("A & B", ["#FFFFFF", "#000000"], "Inter"), /A &amp; B/)
})

test("brand.create asks for human, character-style names and an honest persona", async () => {
  const { CREATE_SYSTEM } = await import("../src/tools/brand-create.ts")
  assert.match(CREATE_SYSTEM, /Never use AI, Bot/)
  assert.match(CREATE_SYSTEM, /small team writes it/)
})
