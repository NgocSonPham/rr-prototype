import { test } from "node:test"
import assert from "node:assert/strict"
import { matchFeedItems, parseRssItems, webSearch } from "../src/tools/web-search.ts"

const FEED = `<rss><channel>
<item><title><![CDATA[Người nhập cư rời TP HCM]]></title><link>https://vnexpress.net/nguoi-nhap-cu-roi-tp-hcm-4811208.html</link><description><![CDATA[Số người nhập cư vào TP HCM giảm mạnh]]></description></item>
<item><title>Giá vàng hôm nay</title><link>https://vnexpress.net/gia-vang.html</link><description>Vàng tăng</description></item>
</channel></rss>`

test("RSS items are parsed and matched on the query's words", () => {
  const items = parseRssItems(FEED)
  assert.equal(items.length, 2)
  assert.equal(items[0]!.title, "Người nhập cư rời TP HCM")
  const hits = matchFeedItems(items, "người nhập cư TP HCM giảm")
  assert.deepEqual(hits.map((h) => h.url), ["https://vnexpress.net/nguoi-nhap-cu-roi-tp-hcm-4811208.html"])
})

test("a Vietnamese query falls back to news feeds when DuckDuckGo refuses, and never throws", async () => {
  const fetch = (async (url: string) => {
    if (String(url).includes("duckduckgo")) return new Response("busy", { status: 429 })
    if (String(url).endsWith(".rss")) return new Response(FEED, { status: 200 })
    return new Response("{}", { status: 500 })
  }) as typeof globalThis.fetch
  const out = (await webSearch.run({ query: "người nhập cư TP HCM giảm" }, { fetch })) as { source?: string; results: unknown[] }
  assert.equal(out.source, "vn-news-rss")
  assert.equal(out.results.length, 1)
  const none = (await webSearch.run({ query: "quantum widgets 2031" }, { fetch })) as { results: unknown[]; note?: string }
  assert.equal(none.results.length, 0)
  assert.match(none.note ?? "", /busy|refused/)
})
