import assert from "node:assert/strict"
import { chromium } from "@playwright/test"
import { mkdirSync } from "node:fs"
import { randomUUID } from "node:crypto"
const logStage = (label) => console.log(new Date().toISOString(), label)
const base = "http://127.0.0.1:59821",
  mail = "http://127.0.0.1:59824"
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
assert.ok(key)
const headers = { "content-type": "application/json", apikey: key, authorization: `Bearer ${key}` }
const email = `test-${randomUUID()}@example.test`,
  password = `Pw-${randomUUID()}-aA1!`
const signup = await fetch(`${base}/auth/v1/signup`, {
  method: "POST",
  headers,
  body: JSON.stringify({ email, password }),
})
assert.equal(signup.status, 200, `signup ${signup.status}`)
await signup.arrayBuffer()
const deadline = Date.now() + 60000
let tokenHash
while (!tokenHash && Date.now() < deadline) {
  const q = new URLSearchParams({ query: `to:${email}` })
  const found = await (await fetch(`${mail}/api/v1/search?${q}`)).json()
  for (const m of found.messages ?? []) {
    const msg = await (await fetch(`${mail}/api/v1/message/${m.ID}`)).json()
    const body = `${msg.HTML ?? ""}\n${msg.Text ?? ""}`
    tokenHash = body.match(/token(?:_hash)?(?:=|%3D)([A-Za-z0-9_-]+)/)?.[1]
    if (tokenHash) break
  }
  if (!tokenHash) await new Promise((r) => setTimeout(r, 500))
}
assert.ok(tokenHash, "verification token not found")
const verify = await fetch(`${base}/auth/v1/verify`, {
  method: "POST",
  headers,
  body: JSON.stringify({ type: "signup", token_hash: tokenHash }),
})
assert.ok(verify.ok, `verify ${verify.status}`)
logStage("signup verified")
const BASE = process.env.RR_QA_BASE || "http://127.0.0.1:3263"
const dir = "node_modules/.cache/company-entry"
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({ channel: "msedge" })
const context = await browser.newContext()
const page = await context.newPage()
const STORY_BUTTONS = ["Let’s get started", "What else?", "One last thing", "Meet my assistant"]
const storyButton = (name) => page.getByRole("button", { name, exact: true })
const installShellProbe = () => {
  if (window.__shellProbe) return
  window.__shellProbe = { headerBeforeStory: false, storySeen: false }
  const check = () => {
    if (window.__shellProbe.storySeen) return
    if (document.querySelector('[data-testid="project-switcher"]')) window.__shellProbe.headerBeforeStory = true
  }
  const start = () => {
    if (window.__shellObs) return
    window.__shellObs = new MutationObserver(check)
    window.__shellObs.observe(document.documentElement || document, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
    })
    check()
  }
  if (document.documentElement) start()
  document.addEventListener("DOMContentLoaded", start, { once: true })
  window.addEventListener("load", start, { once: true })
}
const waitForShell = async (label) => {
  const profile = page.getByRole("button", { name: "Assistant profile", exact: true })
  await profile.waitFor({ state: "visible" })
  assert.ok(await profile.isVisible(), `assistant profile button not visible (${label})`)
  const switcher = page.locator('[data-testid="project-switcher"]').first()
  await switcher.waitFor({ state: "visible" })
  assert.ok(await switcher.isVisible(), `project-switcher not visible (${label})`)
  logStage(`shell ${label}`)
}
const assertNoStory = async (label) => {
  for (const name of STORY_BUTTONS) {
    const buttons = storyButton(name)
    const count = await buttons.count()
    for (let i = 0; i < count; i++) {
      assert.equal(await buttons.nth(i).isVisible(), false, `assistant story repeated: ${name} (${label})`)
    }
  }
}
const assertHeaderMiloAt1440 = async (label) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const header = page
    .locator('header, [role="banner"]')
    .filter({ has: page.locator('[data-testid="project-switcher"]') })
    .first()
  await header.waitFor({ state: "visible" })
  let visible = false
  const text = header.getByText("Milo", { exact: true })
  for (let i = 0; i < (await text.count()); i++) {
    if (await text.nth(i).isVisible()) {
      visible = true
      break
    }
  }
  if (!visible) {
    const button = header.getByRole("button", { name: /milo/i })
    for (let i = 0; i < (await button.count()); i++) {
      if (await button.nth(i).isVisible()) {
        visible = true
        break
      }
    }
  }
  assert.ok(visible, `Milo not visible in header at 1440 (${label})`)
}
const assertZeroProjectsAndNewProject = async (label) => {
  await page.getByTestId("project-switcher").first().click()
  const noProjects = page.getByText("No projects yet", { exact: true }).first()
  await noProjects.waitFor({ state: "visible" })
  const newProject = page.getByTestId("new-project").first()
  await newProject.waitFor({ state: "visible" })
  assert.ok(await newProject.isVisible(), `New project not accessible (${label})`)
  assert.ok(await newProject.isEnabled(), `New project not enabled (${label})`)
  await page.keyboard.press("Escape")
  await newProject.waitFor({ state: "hidden" })
  await noProjects.waitFor({ state: "hidden" })
  logStage(`zero projects ${label}`)
}
let creates = 0
page.on("request", (r) => {
  if (r.method() === "POST" && r.url().includes("/rpc/create_organization")) creates++
})
const isDir = (r) => r.request().method() === "POST" && r.url().includes("/rpc/entry_directory")
const readDir = async (r) => {
  const j = await r.json()
  const arr = Array.isArray(j) ? j : j.organizations || j.orgs || j.org || []
  assert.ok(Array.isArray(arr), "entry_directory response must be an array")
  return arr
}
const stamp = Date.now()
const name1 = `Northwind ${stamp}`
const name2 = `Contoso ${stamp}`
const slug = `northwind-${stamp}`
const slug2 = `contoso-${stamp}`
const fillEntry = async (name) => {
  await page.getByLabel("Company name").fill(name)
}
await page.goto(BASE + "/")
await page.locator('a[href="/sign-in"]').first().click()
page.on("response", (res) => {
  const u = new URL(res.url())
  if (u.pathname.includes("/auth/v1/token")) logStage("token")
})
page.on("pageerror", () => logStage("pageerror"))
await page.waitForLoadState("load")
await page.waitForFunction(() =>
  Object.keys(document.querySelector("#email") || {}).some((k) => k.startsWith("__reactProps")),
)
await page.fill("#email", email)
await page.fill("#password", password)
const filled =
  (await page.locator("#email").inputValue()) === email &&
  (await page.locator("#password").inputValue()) === password
logStage(filled ? "filled" : "filled-mismatch")
await page.locator("button[type=submit]").click()
await page.getByLabel("Company name").waitFor()
await fillEntry(name1)
await page.getByLabel("Company address").waitFor()
assert.equal(await page.getByLabel("Company address").inputValue(), slug)
for (const width of [390, 820, 1440]) {
  await page.setViewportSize({ width, height: 900 })
  await page.screenshot({ path: `${dir}/company-entry-${width}.png`, fullPage: true })
}
await page.evaluate(() => {
  window.__statusLog = []
  const push = () => {
    for (const el of document.querySelectorAll('[role="status"]')) {
      const t = (el.textContent || "").trim()
      if (t && window.__statusLog[window.__statusLog.length - 1] !== t) window.__statusLog.push(t)
    }
  }
  window.__statusObs = new MutationObserver(push)
  window.__statusObs.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
  })
  push()
})
await page.addInitScript(installShellProbe)
await page.evaluate(installShellProbe)
const [r1] = await Promise.all([
  page.waitForResponse((r) => isDir(r) && r.ok()),
  page.getByRole("button", { name: /create company/i }).click(),
])
const statuses = await page.evaluate(() => {
  const s = (window.__statusLog || []).slice()
  if (window.__statusObs) window.__statusObs.disconnect()
  return s
})
logStage("status during first create")
assert.deepEqual(statuses.slice(0, 2), ["Creating your company", "Checking your access"])
await page.waitForURL(new RegExp(`/${slug}$`))
const d1 = await readDir(r1)
assert.ok(Array.isArray(d1))
assert.equal(d1.length, 1)
assert.deepEqual(d1.map((o) => o.slug).sort(), [slug])
assert.ok(d1.every((o) => o && o.id && o.name && Array.isArray(o.projects) && o.projects.length === 0))
await storyButton(STORY_BUTTONS[0]).waitFor({ state: "visible" })
const shellProbe = await page.evaluate(() => {
  const probe = window.__shellProbe || {}
  if (window.__shellProbe) window.__shellProbe.storySeen = true
  return { headerBeforeStory: probe.headerBeforeStory }
})
assert.equal(shellProbe.headerBeforeStory, false, "project-switcher flashed before the assistant story")
const switcher = page.locator('[data-testid="project-switcher"]')
let miloInStory = false
for (let i = 0; i < STORY_BUTTONS.length; i++) {
  const button = storyButton(STORY_BUTTONS[i])
  await button.waitFor({ state: "visible" })
  assert.equal(await switcher.count(), 0, `shell visible before assistant story stage ${i + 1}`)
  const milo = page.getByText("Milo", { exact: true })
  for (let j = 0; j < (await milo.count()); j++) {
    if (await milo.nth(j).isVisible()) {
      miloInStory = true
      break
    }
  }
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${dir}/company-entry-story-${i + 1}.png`, fullPage: true })
  logStage(`story ${i + 1}`)
  const examples = page.locator(".scene .example")
  if (i === 1 || i === 2) {
    assert.equal(await examples.count(), 1, `expected exactly one .scene .example in story scene ${i + 1}`)
    await examples.first().waitFor({ state: "visible" })
    const exampleText = (await examples.first().innerText()).toLowerCase()
    assert.ok(exampleText.includes("example"), `example missing Example in story scene ${i + 1}`)
    assert.ok(exampleText.includes("delivery"), `example missing delivery in story scene ${i + 1}`)
    const sceneText = (await page.locator(".scene").allInnerTexts()).join("\n").toLowerCase()
    if (i === 1) {
      assert.ok(sceneText.includes("customer question"), "story scene 2 missing customer question")
      assert.ok(sceneText.includes("video"), "story scene 2 missing video")
      const paragraphText = (await page.locator(".scene p").allInnerTexts()).join("\n").toLowerCase()
      assert.ok(paragraphText.includes("privately"), "story scene 2 missing privately in .scene p")
    } else {
      assert.ok(sceneText.includes("customer chats"), "story scene 3 missing customer chats")
      assert.ok(sceneText.includes("yesterday"), "story scene 3 missing yesterday")
      assert.ok(sceneText.includes("faq"), "story scene 3 missing FAQ")
    }
    for (const width of [390, 820, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      const layout = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }))
      assert.ok(
        layout.scrollWidth <= layout.clientWidth,
        `document overflows horizontally at ${width}px in story scene ${i + 1}: ${layout.scrollWidth} > ${layout.clientWidth}`,
      )
      await page.screenshot({ path: `${dir}/company-entry-story-${i + 1}-${width}.png`, fullPage: true })
    }
    await page.setViewportSize({ width: 1440, height: 900 })
  } else {
    assert.equal(await examples.count(), 0, `unexpected .scene .example in story scene ${i + 1}`)
  }
  if (i === STORY_BUTTONS.length - 1) {
    await page.getByRole("button", { name: "Milo", exact: true }).click()
    logStage("milo name filled")
  }
  await button.click()
  if (i < STORY_BUTTONS.length - 1) {
    assert.equal(await switcher.count(), 0, "shell appeared before saving the assistant story")
  }
}
assert.ok(miloInStory, "Milo not shown during the assistant story")
await waitForShell("first org after saving story")
await assertNoStory("first org after saving story")
await assertHeaderMiloAt1440("first org after saving story")
await assertZeroProjectsAndNewProject("first org after saving story")
await page.goto(BASE + "/app?companies=1")
await page
  .getByRole("link", { name: /new company/i })
  .or(page.getByRole("button", { name: /new company/i }))
  .first()
  .click()
await page.getByLabel("Company name").waitFor()
await fillEntry(name1)
await page.getByRole("button", { name: /create company/i }).click()
const alert = page
  .getByRole("alert")
  .filter({ hasText: /already|exist|duplicate|taken|unique/i })
  .first()
await alert.waitFor()
assert.match((await alert.innerText()).toLowerCase(), /already|exist|duplicate|taken|unique/)
await fillEntry(name2)
let capturedDirectoryRequest = false
await page.route("**/rest/v1/rpc/entry_directory*", async (r) => {
  if (!capturedDirectoryRequest && r.request().method() === "POST") {
    capturedDirectoryRequest = true
    await page.getByRole("status").filter({ hasText: "Checking your access" }).waitFor({ state: "visible" })
    await page.screenshot({ path: dir + "/company-entry-processing.png", fullPage: true })
  }
  await r.abort("failed")
})
await page.getByRole("button", { name: /create company/i }).click()
const retry = page.getByRole("button", { name: /retry/i })
await retry.waitFor()
await page.screenshot({ path: `${dir}/company-entry-retry.png`, fullPage: true })
await page.unroute("**/rest/v1/rpc/entry_directory*")
const [r2] = await Promise.all([page.waitForResponse(isDir), retry.click()])
await readDir(r2)
await page.waitForURL(new RegExp(`/${slug2}$`))
assert.equal(creates, 2)
await waitForShell("second org after retry")
await assertNoStory("second org after retry")
await assertHeaderMiloAt1440("second org after retry")
await assertZeroProjectsAndNewProject("second org after retry")
const [r3] = await Promise.all([page.waitForResponse(isDir), page.reload()])
const d3 = await readDir(r3)
assert.equal(d3.length, 2)
assert.deepEqual(d3.map((o) => o.slug).sort(), [slug, slug2].sort())
assert.ok(d3.every((o) => o && o.id && o.name && Array.isArray(o.projects) && o.projects.length === 0))
assert.equal(creates, 2)
await waitForShell("second org after reload")
await assertNoStory("second org after reload")
await assertHeaderMiloAt1440("second org after reload")
await assertZeroProjectsAndNewProject("second org after reload")
await page.goto(BASE + "/missing-" + stamp)
const notFound = page
  .getByRole("alert")
  .filter({ hasText: /access/i })
  .first()
await notFound.waitFor()
assert.ok((await notFound.innerText()).trim().length > 0)
await page.goto(`${BASE}/app`)
const newCompanyLink = page.getByRole("link", { name: /new company/i })
await newCompanyLink.waitFor({ state: "visible" })
assert.ok(await newCompanyLink.isVisible(), "New company link should be visible")
logStage("pass app new company link")

const otherQaSlug = process.env.RR_OTHER_QA_SLUG
if (otherQaSlug && /^northwind-[0-9]+$/.test(otherQaSlug)) {
  await newCompanyLink.click()
  await page.getByLabel(/company name/i).fill(otherQaSlug)
  await page.getByRole("button", { name: /create company/i }).click()

  const takenAlert = page.getByRole("alert").filter({ hasText: /taken/i }).first()
  await takenAlert.waitFor({ state: "visible" })
  assert.ok(await takenAlert.isVisible(), "Expected taken alert")

  await page.goto(`${BASE}/${otherQaSlug}`)
  const accessAlert = page
    .getByRole("alert")
    .filter({ hasText: /access/i })
    .first()
  await accessAlert.waitFor({ state: "visible" })
  assert.ok(await accessAlert.isVisible(), "Expected access alert for other tenant")
  logStage("pass tenant isolation")
} else {
  logStage("skip other tenant check")
}
logStage("success")
await browser.close()
