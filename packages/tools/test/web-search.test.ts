import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"

import { ToolError, inboxShareKit, parseDuckDuckGoResults, webSearch } from "../src/index.ts"
import type { InboxItemInput } from "../src/index.ts"

const fixture = await readFile(new URL("./fixtures/duckduckgo.html", import.meta.url), "utf8")

function fakeFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => handler(String(input), init)) as typeof fetch
}

test("parser returns titles, real urls and snippets from the saved fixture, skipping ads", () => {
  const results = parseDuckDuckGoResults(fixture)
  assert.equal(results.length, 3)
  assert.deepEqual(results[0], {
    title: "Hội Đầu Tư Chứng Khoán Việt Nam | Facebook",
    url: "https://www.facebook.com/groups/dautu.chungkhoan?ref=search",
    snippet: "Nhóm chia sẻ kiến thức đầu tư cho người mới & nhà đầu tư dài hạn. 120K thành viên.",
  })
  assert.equal(results[1]?.url, "https://example.com/best-investing-books")
  assert.equal(results[2]?.url, "https://www.reddit.com/r/investing/")
  assert.equal(results[2]?.snippet, "")
  assert.ok(results.every((r) => !r.url.includes("duckduckgo.com")))
})

test("parser caps at 10 results", () => {
  const many = Array.from(
    { length: 15 },
    (_, i) => `<a class="result__a" href="https://example.com/${i}">T${i}</a><a class="result__snippet">S${i}</a>`,
  ).join("")
  assert.equal(parseDuckDuckGoResults(many).length, 10)
})

test("web.search queries the DuckDuckGo HTML endpoint with a generic user agent", async () => {
  let seen: { url: string; headers: Record<string, string> } | undefined
  const fetch = fakeFetch((url, init) => {
    seen = { url, headers: init?.headers as Record<string, string> }
    return new Response(fixture, { status: 200 })
  })
  const out = (await webSearch.run({ query: "nhóm đầu tư facebook" }, { fetch })) as {
    results: unknown[]
  }
  assert.ok(seen?.url.startsWith("https://html.duckduckgo.com/html/?q="))
  assert.ok(seen?.url.includes(encodeURIComponent("nhóm đầu tư facebook")))
  assert.match(seen?.headers["user-agent"] ?? "", /^Mozilla\/5\.0 \(compatible; AgentOS-Search/)
  assert.equal(out.results.length, 3)
})

test("web.search answers a refusal or timeout with an empty result and a note (the turn goes on); bad input is a ToolError", async () => {
  const refused = (await webSearch.run({ query: "x" }, { fetch: fakeFetch(() => new Response("no", { status: 503 })) })) as { results: unknown[]; note?: string }
  assert.equal(refused.results.length, 0)
  assert.match(refused.note ?? "", /HTTP 503/)
  const hang = fakeFetch(
    (_url, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted")))
      }),
  )
  const slow = (await webSearch.run({ query: "x" }, { fetch: hang, timeoutMs: 20 })) as { note?: string }
  assert.match(slow.note ?? "", /Timed out/)
  await assert.rejects(webSearch.run({}, {}), (e: unknown) => e instanceof ToolError && e.code === "invalid_input")
})

test("inbox.share_kit creates one Inbox item listing every group", async () => {
  const created: InboxItemInput[] = []
  const inbox = {
    async create(item: InboxItemInput) {
      created.push(item)
      return { id: "inbox-1" }
    },
  }
  const out = await inboxShareKit.run(
    {
      groups: [
        { name: "Group A", url: "https://www.facebook.com/groups/a", text: "Hello A" },
        { name: "Group B", url: "https://www.facebook.com/groups/b", text: "Hello B" },
      ],
    },
    { inbox, campaignId: "c1", taskId: "t1", agentId: "scout" },
  )
  assert.deepEqual(out, { status: "created", inbox_id: "inbox-1", title: "Share kit: 2 groups" })
  assert.equal(created.length, 1)
  assert.equal(created[0]?.title, "Share kit: 2 groups")
  assert.match(created[0]?.detail ?? "", /https:\/\/www\.facebook\.com\/groups\/b[\s\S]*Hello B/)
  await assert.rejects(inboxShareKit.run({ groups: [] }, { inbox }), { code: "invalid_input" })
  await assert.rejects(inboxShareKit.run({ groups: [{ name: "a", url: "u", text: "t" }] }, {}), {
    code: "not_connected",
  })
})

test("inbox.comment_kit refuses spam and creates one item", async () => {
  const { inboxCommentKit, spamReason } = await import("../src/tools/inbox-comment-kit.ts")
  assert.match(spamReason("Bạn ghé page mình đọc thêm nhé, nhiều mẹo lắm luôn đó bạn ơi"), /follow or message/)
  assert.match(spamReason("Xem bài này https://x.com/a nha bạn, nói đúng y chang chuyện của bạn"), /link/)
  const created: { title: string; detail: string }[] = []
  const ctx = { inbox: { create: async (item: { title: string; detail: string }) => (created.push(item), { id: "i1" }) } }
  const ok = { url: "https://www.facebook.com/groups/venkheo/posts/123", group: "Vén khéo", post: "Sữa cho con tháng này lên giá, nhà mình xoay sao đây", comment: "Nhà mình cũng vậy, tháng rồi chuyển sang mua thùng lớn chia ra dùng, rẻ hơn mua lẻ khoảng một phần mười đó bạn." }
  await assert.rejects(inboxCommentKit.run({ comments: [{ ...ok, url: "https://facebook.com/venkheo" }] }, ctx as never), /group post link/)
  const result = (await inboxCommentKit.run({ comments: [ok] }, ctx as never)) as { title: string }
  assert.equal(result.title, "Comment kit: 1 group post")
  assert.match(created[0]!.detail, /by hand, as the page/)
})

test("inbox.comment_kit refuses comments that read as AI and lists groups to join", async () => {
  const { aiTell, renderCommentKit } = await import("../src/tools/inbox-comment-kit.ts")
  assert.match(aiTell("Mình hoàn toàn hiểu cảm giác của bạn, cố lên nhé"), /AI/)
  assert.match(aiTell("Tiền sữa — khoản khó cắt nhất"), /dash/)
  assert.match(aiTell("Bạn thử:\n- mua thùng\n- chia lọ"), /list/)
  assert.equal(aiTell("nhà e cũng vậy c ạ, chuyển qua mua thùng to chia ra dùng đỡ hơn nhiều"), "")
  const body = renderCommentKit([], [{ name: "Vén khéo", url: "https://www.facebook.com/groups/venkheo/", why: "45K, đúng chủ đề" }])
  assert.match(body, /Groups to join/)
})

test("web.search falls back to Wikipedia when DuckDuckGo returns nothing", async () => {
  const { webSearch, parseWikipediaResults } = await import("../src/tools/web-search.ts")
  const wiki = JSON.stringify({ pages: [{ key: "Warren_Buffett", title: "Warren Buffett", description: "American businessman", excerpt: "<span>Warren</span> Buffett" }] })
  assert.deepEqual(parseWikipediaResults(wiki)[0], { title: "Warren Buffett", url: "https://en.wikipedia.org/wiki/Warren_Buffett", snippet: "American businessman — Warren Buffett" })
  const fetch = async (url: string) => new Response(url.includes("wikipedia") ? wiki : "<html>anomaly</html>", { status: 200 })
  const out = (await webSearch.run({ query: "Warren Buffett" }, { fetch } as never)) as { source: string; results: unknown[] }
  assert.equal(out.source, "wikipedia")
  assert.equal(out.results.length, 1)
})

test("web.search returns an empty result, not an error, when DuckDuckGo is rate-limited and Wikipedia has nothing", async () => {
  const { webSearch } = await import("../src/tools/web-search.ts")
  const fetch = async (url: string) => (url.includes("wikipedia") ? new Response(JSON.stringify({ pages: [] }), { status: 200 }) : new Response("", { status: 429 }))
  const out = (await webSearch.run({ query: "facebook groups for founders" }, { fetch } as never)) as { results: unknown[]; note?: string }
  assert.equal(out.results.length, 0)
  assert.match(out.note ?? "", /busy/)
})
