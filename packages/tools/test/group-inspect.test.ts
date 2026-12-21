import assert from "node:assert/strict"
import test from "node:test"

import {
  factsFromResults,
  guessLanguage,
  inboxShareKit,
  parseMembers,
  parsePostsPerDay,
  parsePrivacy,
  renderShareKit,
  shareKitProblems,
} from "../src/index.ts"
import { groupInspect } from "../src/tools/group-inspect.ts"

test("reads member counts in English and Vietnamese", () => {
  assert.equal(parseMembers("Public group · 45K members · 10 posts a day"), 45_000)
  assert.equal(parseMembers("Nhóm Công khai · 1,2 Tr thành viên"), 1_200_000)
  assert.equal(parseMembers("12.345 thành viên"), 12_345)
  assert.equal(parseMembers("no numbers here"), null)
})

test("reads posting activity per day, week or month", () => {
  assert.equal(parsePostsPerDay("10 posts a day"), 10)
  assert.equal(parsePostsPerDay("70 posts a week"), 10)
  assert.equal(parsePostsPerDay("30 bài viết mỗi ngày"), 30)
  assert.equal(parsePostsPerDay("3 posts a month"), 0.1)
  assert.equal(parsePostsPerDay("members only"), null)
})

test("reads privacy and guesses the language from diacritics", () => {
  assert.equal(parsePrivacy("Nhóm Công khai"), "public")
  assert.equal(parsePrivacy("Private group"), "private")
  assert.equal(guessLanguage("Nhóm dành cho nhà đầu tư mới, chia sẻ kinh nghiệm chứng khoán và quản lý danh mục"), "vi")
  assert.equal(guessLanguage("A group for new investors to share their experience with the stock market"), "en")
  assert.equal(guessLanguage("short"), null)
})

test("facts come only from results for this group, and unknowns are named", () => {
  const facts = factsFromResults("https://www.facebook.com/groups/f0vietnam/", "F0", [
    { title: "Cộng đồng F0 Việt Nam | Facebook", url: "https://www.facebook.com/groups/f0vietnam/", snippet: "Nhóm Công khai · 85K thành viên · 40 bài viết mỗi ngày. Nơi các nhà đầu tư mới hỏi đáp về chứng khoán." },
    { title: "Other group", url: "https://www.facebook.com/groups/other/", snippet: "999K members" },
  ])
  assert.equal(facts.name, "Cộng đồng F0 Việt Nam")
  assert.equal(facts.members, 85_000)
  assert.equal(facts.postsPerDay, 40)
  assert.equal(facts.privacy, "public")
  assert.equal(facts.language, "vi")
  assert.deepEqual(facts.sources, ["https://www.facebook.com/groups/f0vietnam/"])
  assert.ok(facts.unknown.some((u) => u.startsWith("posting rules")))

  const none = factsFromResults("https://www.facebook.com/groups/ghost/", "Ghost", [])
  assert.equal(none.members, null)
  assert.ok(none.unknown[0]?.includes("no public search result"))
})

test("group.inspect refuses a URL that is not a group", async () => {
  await assert.rejects(groupInspect.run({ url: "https://example.com" }, {}), { code: "invalid_input" })
})

test("group.inspect searches and reports what it found", async () => {
  const html = `<a class="result__a" href="https://www.facebook.com/groups/f0vietnam/">Cộng đồng F0 | Facebook</a><a class="result__snippet">Nhóm Công khai · 85K thành viên · 40 bài viết mỗi ngày</a>`
  const fetch = (async () => new Response(html, { status: 200 })) as unknown as typeof globalThis.fetch
  const facts = (await groupInspect.run({ url: "https://www.facebook.com/groups/f0vietnam/" }, { fetch })) as { members: number }
  assert.equal(facts.members, 85_000)
})

const VI_A = "Ai từng bán sạch cổ phiếu đúng đáy năm 2022? Mình cũng vậy. Cuốn sách này có 10 quy tắc giúp giữ bình tĩnh khi thị trường đỏ."
const VI_B = "Câu hỏi cho các anh chị F0: khi VN-Index giảm 5% trong một tuần, điều đầu tiên mọi người làm là gì? Bản tóm tắt miễn phí ở bình luận."

test("a kit with the same text twice, or English text for a Vietnamese group, is refused", async () => {
  assert.deepEqual(shareKitProblems([{ name: "A", url: "a", text: VI_A, language: "Vietnamese" }, { name: "B", url: "b", text: VI_B, language: "Vietnamese" }]), [])
  const same = shareKitProblems([{ name: "A", url: "a", text: VI_A }, { name: "B", url: "b", text: `${VI_A} !` }])
  assert.match(same[0] ?? "", /nearly the same text/)
  const english = shareKitProblems([{ name: "A", url: "a", text: "Three books. One set of guiding principles for investors.", language: "Vietnamese" }])
  assert.match(english[0] ?? "", /Vietnamese but its text is English/)
  const inbox = { async create() { return { id: "x" } } }
  await assert.rejects(inboxShareKit.run({ groups: [{ name: "A", url: "a", text: VI_A, language: "vi" }, { name: "B", url: "b", text: VI_A, language: "vi" }] }, { inbox }), { code: "invalid_input" })
})

test("the kit shows each group's facts and the dropped groups", () => {
  const md = renderShareKit(
    [{ name: "F0 Việt Nam", url: "https://www.facebook.com/groups/f0", text: VI_A, language: "Vietnamese", members: 85_000, postsPerDay: 40, privacy: "public", score: 8, segment: "Burned F0", why: "Beginners asking daily", check: "No links in posts" }],
    [{ name: "Spam group", url: "https://www.facebook.com/groups/spam", reason: "only link dumps" }],
  )
  assert.match(md, /> Vietnamese · 85,000 members · ~40 posts a day · public · fit 8\/10 · for Burned F0/)
  assert.match(md, /> Why: Beginners asking daily/)
  assert.match(md, /> Check: No links in posts\n\nAi từng/)
  assert.match(md, /## Dropped\n- Spam group \(https:\/\/www\.facebook\.com\/groups\/spam\): only link dumps/)
})
