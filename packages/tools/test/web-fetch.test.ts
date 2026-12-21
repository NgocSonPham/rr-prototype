import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"

import { ToolError, WEB_FETCH_MAX_CHARS, webFetch } from "../src/index.ts"

const fixture = await readFile(new URL("./fixtures/page.html", import.meta.url), "utf8")

function fakeFetch(
  handler: (url: string, init?: RequestInit) => Response | Promise<Response>,
): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => handler(String(input), init)) as typeof fetch
}

async function expectToolError(promise: Promise<unknown>, code: string): Promise<void> {
  await assert.rejects(promise, (error: unknown) => {
    assert.ok(error instanceof ToolError, `expected a ToolError, got ${String(error)}`)
    assert.equal(error.code, code)
    return true
  })
}

test("web.fetch returns readable text for the saved fixture, without chrome", async () => {
  const fetch = fakeFetch(async () => new Response(fixture, { status: 200 }))
  const text = await webFetch.run({ url: "https://example.com/press" }, { fetch })

  assert.equal(typeof text, "string")
  const readable = text as string
  assert.match(readable, /WorkOptional launches on 15 January/)
  assert.match(readable, /Sonny\u2019s book is \u201cabout\u201d a 4-hour work week & more\./)
  assert.match(readable, /One bullet/)
  assert.match(readable, /bold text/)
  assert.match(readable, /inline link/)

  for (const chrome of ["NavChromeBrand", "NavChromeHome", "NavChromePricing", "AsideChrome", "FooterChrome", "NoscriptChrome"]) {
    assert.ok(!readable.includes(chrome), `page chrome leaked into the text: ${chrome}`)
  }
  assert.ok(!readable.includes("alert("), "script content leaked into the text")
  assert.ok(!readable.includes("font-family"), "style content leaked into the text")
  assert.ok(readable.length <= WEB_FETCH_MAX_CHARS)
})

test("web.fetch caps the text at 20k characters", async () => {
  const long = `<html><body><p>${"word ".repeat(10_000)}</p></body></html>`
  const fetch = fakeFetch(async () => new Response(long, { status: 200 }))
  const text = (await webFetch.run({ url: "https://example.com/long" }, { fetch })) as string
  assert.equal(text.length, WEB_FETCH_MAX_CHARS)
})

test("web.fetch errors clearly on an HTTP error", async () => {
  const fetch = fakeFetch(async () => new Response("not found", { status: 404 }))
  await expectToolError(webFetch.run({ url: "https://example.com/missing" }, { fetch }), "http_error")
})

test("web.fetch errors clearly on an invalid URL", async () => {
  const fetch = fakeFetch(async () => new Response(fixture, { status: 200 }))
  await expectToolError(webFetch.run({ url: "example.com/no-scheme" }, { fetch }), "invalid_url")
  await expectToolError(webFetch.run({ url: "file:///etc/passwd" }, { fetch }), "invalid_url")
})

test("web.fetch times out", async () => {
  const fetch = fakeFetch(
    (_url, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted")))
      }),
  )
  await expectToolError(webFetch.run({ url: "https://example.com/slow" }, { fetch, timeoutMs: 5 }), "timeout")
})

test("web.fetch reports a network failure as fetch_failed", async () => {
  const fetch = fakeFetch(async () => {
    throw new Error("getaddrinfo ENOTFOUND")
  })
  await expectToolError(webFetch.run({ url: "https://nope.example" }, { fetch }), "fetch_failed")
})
