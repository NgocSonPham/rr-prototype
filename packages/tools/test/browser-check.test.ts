import assert from "node:assert/strict"
import { createServer } from "node:http"
import { test, type TestContext } from "node:test"
import { createMemoryFilesTable, createMemoryStorage } from "../src/index.ts"
import { browserCheck } from "../src/tools/browser-check.ts"

const workspaceId = "test-workspace"
const campaignId = "test-campaign"
const chromiumOptions = { skip: process.env.RR_BROWSER_TEST !== "1" && "set RR_BROWSER_TEST=1 to run Chromium" }

const signupForm = `
<form data-rr-signup>
  <input type="email" name="email" required>
  <input type="checkbox" name="consent" required>
  <button type="submit">Sign up</button>
</form>
<script>
  document.querySelector("form").addEventListener("submit", async (event) => {
    event.preventDefault()
    const form = event.target
    await fetch("/api/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: form.email.value, consent: form.consent.checked })
    })
  })
</script>
`

async function fixture(t: TestContext, html: string) {
  const received: { email: string; consent: boolean; meta: { qa: boolean } }[] = []
  const server = createServer(async (req, res) => {
    if (req.url === "/redirect") {
      res.writeHead(302, { Location: "https://example.com/" }).end()
      return
    }
    if (req.url === "/api/leads" && req.method === "POST") {
      const chunks: Buffer[] = []
      for await (const chunk of req) chunks.push(chunk)
      received.push(JSON.parse(Buffer.concat(chunks).toString()))
      res.writeHead(200, { "Content-Type": "application/json" }).end('{"ok":true,"qa":true}')
      return
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(
      `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><h1>Book</h1>${html}`,
    )
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())))
  const address = server.address()
  assert.ok(address && typeof address === "object")
  return { url: `http://127.0.0.1:${address.port}`, received }
}

function context() {
  const storage = createMemoryStorage()
  const files = createMemoryFilesTable()
  return { workspaceId, campaignId, screenshotStorage: storage, files }
}

test("refuses a non-allowlisted host before launching Chromium", async () => {
  await assert.rejects(browserCheck.run({ url: "https://sandbox.digiex.ai.example.com/book" }, context()), {
    code: "url_not_allowed",
  })
})

function setSubmission(t: TestContext, value: "1" | undefined) {
  const previous = process.env.BROWSER_QA_SUBMIT
  if (value === undefined) delete process.env.BROWSER_QA_SUBMIT
  else process.env.BROWSER_QA_SUBMIT = value
  t.after(() => {
    if (previous === undefined) delete process.env.BROWSER_QA_SUBMIT
    else process.env.BROWSER_QA_SUBMIT = previous
  })
}

test("submits with consent and a QA tag and records every screenshot at each width", chromiumOptions, async (t) => {
  setSubmission(t, "1")
  const { url, received } = await fixture(t, signupForm)
  const ctx = context()
  const result = await browserCheck.run({ url: `${url}/book` }, ctx)
  assert.equal(result.status, "passed")
  assert.deepEqual(result.viewports.map(({ width, steps }) => [width, steps.length]), [[390, 4], [1440, 4]])
  assert.deepEqual(received.map(({ consent, meta }) => [consent, meta]), [[true, { qa: true }], [true, { qa: true }]])
  for (const lead of received) assert.match(lead.email, /^qa\+\d+@example\.com$/)
  for (const viewport of result.viewports) {
    for (const step of viewport.steps) {
      assert.equal(step.status, "passed")
      assert.ok(step.fileId)
      const row = ctx.files.rows.find((file) => file.id === step.fileId)
      assert.ok(row)
      assert.equal(row.mime_type, "image/png")
      assert.ok(row.path.startsWith(`${workspaceId}/${campaignId}/`))
      const png = Buffer.from((await ctx.screenshotStorage.get(row.path.slice(workspaceId.length + 1))) ?? "", "base64")
      assert.equal(png.toString("ascii", 1, 4), "PNG")
      assert.equal(png.readUInt32BE(16), viewport.width)
    }
  }
})

test("leaves the lead endpoint untouched when test submissions are disabled", chromiumOptions, async (t) => {
  setSubmission(t, undefined)
  const { url, received } = await fixture(t, signupForm)
  const result = await browserCheck.run({ url: `${url}/book` }, context())
  assert.equal(result.status, "failed")
  for (const viewport of result.viewports) {
    assert.match(viewport.steps[3].detail, /test submission is disabled/i)
  }
  assert.deepEqual(received, [])
})

test("reports the missing sign-up form and skips submission", chromiumOptions, async (t) => {
  const { url, received } = await fixture(t, "<p>The sign-up form was removed.</p>")
  const broken = await browserCheck.run({ url: `${url}/book` }, context())
  assert.equal(broken.status, "failed")
  for (const viewport of broken.viewports) {
    assert.deepEqual(viewport.steps.map(({ status }) => status), ["passed", "passed", "failed", "skipped"])
    assert.match(viewport.steps[2].detail, /sign-up form.*not found/i)
    assert.ok(viewport.steps[2].fileId)
  }
  assert.deepEqual(received, [])
})

test("stops an off-allowlist redirect at the page-load step", chromiumOptions, async (t) => {
  const { url } = await fixture(t, signupForm)
  const result = await browserCheck.run({ url: `${url}/redirect` }, context())
  assert.equal(result.status, "failed")
  for (const viewport of result.viewports) {
    assert.equal(viewport.steps[0].status, "failed")
    assert.match(viewport.steps[0].detail, /redirect/i)
  }
})
