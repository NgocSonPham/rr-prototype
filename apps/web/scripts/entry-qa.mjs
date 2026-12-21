import { chromium } from "@playwright/test"
import assert from "node:assert/strict"
import { mkdirSync, readFileSync } from "node:fs"

const base = "http://127.0.0.1:3387"
const release = process.argv.includes("--release")
const folder = "node_modules/.cache/entry-proof/" + (release ? "website-agents" : "all")
mkdirSync(folder, { recursive: true })
const browser = await chromium.launch({ channel: "msedge" })
const ctx = await browser.newContext({ serviceWorkers: "block" })
const page = await ctx.newPage()
page.setDefaultTimeout(15000)
const errors = []
page.on("pageerror", (e) => errors.push(e.message))
const project = { id: "ws1", slug: "project-a1", name: "Project A1", role: "owner", active: true }
const org = { id: "org1", slug: "company-a", name: "Company A", canCreate: true, projects: [project] }
let directory = [org],
  analysis = null,
  finish = 0,
  failUpload = true
const user = {
  id: "qa-user",
  email: "qa@example.invalid",
  aud: "authenticated",
  role: "authenticated",
  app_metadata: {},
  user_metadata: {},
}
const session = {
  access_token: "synthetic",
  refresh_token: "synthetic",
  token_type: "bearer",
  expires_in: 3600,
  user,
}
const field = (value) => ({ value, source: "Synthetic", version: 1 })
const profile = { description: field("Handmade stationery") }
const records = new Map()
const calls = []
const requests = [],
  images = [],
  logos = new Set(),
  prompts = []
let holdAnalysis
let holdDirectory
let analysisBody = ""
await ctx.route("**/*", async (route) => {
  const r = route.request(),
    u = new URL(r.url()),
    p = u.pathname
  if (p.startsWith("/rest/") || p.startsWith("/storage/") || p.startsWith("/api/")) calls.push(p)
  const json = (data, status = 200) => route.fulfill({ json: data, status })
  if (u.origin === base) {
    if (p === "/api/assistant") {
      const { action } = r.postDataJSON()
      if (action.op === "list") return json({ profile: { name: "Orchid", avatar: 0, bio: "", revision: 1 }, threads: [], total: 0 })
      if (action.op === "brief") return json(null)
      if (action.op === "notes") return json([])
      prompts.push(action.op)
      return json({}, 400)
    }
    if (p === "/api/entry") {
      if (holdAnalysis) await holdAnalysis
      analysisBody = r.postDataBuffer().toString()
      if (analysis === null) return route.fulfill({ status: 503, body: "unavailable" })
      return json(analysis)
    }
    if (p.startsWith("/api/")) {
      if (r.method() === "POST") prompts.push(p)
      return json([])
    }
    return route.continue()
  }
  if (u.origin !== "https://entry-qa.invalid") return route.abort()
  if (p.includes("/auth/v1/token")) return json(session)
  if (p.endsWith("/user")) return json(user)
  if (p.endsWith("/create_organization")) {
    const { org_name: name, org_slug: slug } = r.postDataJSON()
    directory = [{ ...org, name, slug, projects: [] }]
    return json(org.id)
  }
  if (p.endsWith("/entry_directory")) {
    if (holdDirectory) await holdDirectory
    return json(directory)
  }
  if (p.endsWith("/onboarding_state"))
    return json({ state: "ready", workspace_id: project.id, workspace_name: project.name })
  if (p.endsWith("/agents") && u.searchParams.get("select") === "name") return json([{ name: "Chief" }])
  if (p.endsWith("/entry_import")) return json(profile)
  if (p.endsWith("/create_org_project")) {
    requests.push(r.postDataJSON().request_id)
    return json(project.id)
  }
  if (p.endsWith("/finish_entry")) return ++finish === 1 ? json({ message: "retry" }, 500) : json(true)
  if (p.includes("/storage/v1/object/")) {
    if (p.includes("/logos/")) logos.add(p)
    if (failUpload && p.includes("/images/")) {
      failUpload = false
      return json({ message: "retry" }, 400)
    }
    return json({ Key: p })
  }
  if (p.endsWith("/files") && r.method() === "GET" && u.searchParams.has("name")) {
    const name = u.searchParams.get("name").slice(3)
    return json(records.has(name) ? [records.get(name)] : [])
  }
  if (p.endsWith("/files") && r.method() === "POST") {
    const row = r.postDataJSON()
    if (row.kind === "blackboard") {
      if (records.has(row.name)) return json({ message: "duplicate" }, 409)
      records.set(row.name, { id: row.name })
    }
    if (row.kind === "image") images.push({ row, prefer: r.headers().prefer })
  }
  if (p.endsWith("/workspaces") && u.searchParams.get("select") === "meta")
    return json({ meta: { created_from: "rr-entry", onboarding: { step: "profile" } } })
  if (p.endsWith("/workspaces") && u.searchParams.get("select") === "slug")
    return json({ slug: project.slug })
  if (/prompt|send_message|start_campaign/.test(p)) prompts.push(p)
  return json([])
})
const go = (path) => page.goto(base + path, { waitUntil: "domcontentloaded", timeout: 60000 })
const click = (name) => page.getByRole("button", { name, exact: true }).click()
const see = (text) => page.getByText(text, { exact: false }).first().waitFor()
async function shot(name) {
  console.log("Checking", name)
  if (process.argv.includes("--quick")) return
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(220)
    assert(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      name + " overflow " + width,
    )
    await page.screenshot({ path: folder + "/" + name + "-" + width + ".png", fullPage: true })
  }
  console.log("PASS", name)
}
try {
  assert.equal((await ctx.request.post(base + "/api/entry")).status(), 401)
  for (const [path, file] of [
    ["/", "index.html"],
    ["/brand-kit", "brand-kit/index.html"],
    ["/brand-kit/files/loading-light.svg", "brand-kit/files/loading-light.svg"],
    ["/brand-kit/files/horizontal-light.svg", "brand-kit/files/horizontal-light.svg"],
  ]) {
    const res = await ctx.request.get(base + path)
    assert((await res.body()).equals(readFileSync("public/" + file)), path)
  }
  await go("/login")
  await page.locator("input[type=email]").waitFor()
  await go("/#website-agents:home")
  await page.waitForURL("**/sign-in?next=*")
  assert.equal(new URL(page.url()).searchParams.get("next"), "/app#website-agents:home")
  await page.locator("input[type=email]").fill("qa@example.invalid")
  await page.locator("input[type=password]").fill("synthetic")
  assert.equal((await page.getByText("Continue with Google", { exact: true }).count()) > 0, !release)
  await shot("login")
  await page.locator("button[type=submit]").click()
  await page.waitForURL("**/company-a/project-a1#website-agents:home", { timeout: 60000 })
  await see("Website assistant")
  await page.reload()
  await see("Website assistant")
  const tab = await ctx.newPage()
  await tab.goto(base + "/brand-kit")
  await tab.evaluate(() => localStorage.setItem("rr:project-switch", "ws2"))
  await see("Another tab switched")
  let resume
  holdDirectory = new Promise((resolve) => {
    resume = resolve
  })
  const started = page.waitForRequest((r) => r.url().endsWith("/entry_directory"))
  await page.reload({ waitUntil: "domcontentloaded" })
  await started
  await page.evaluate(() => {
    window.switchSeen = new Promise((resolve) =>
      window.addEventListener("storage", () => resolve(true), { once: true }),
    )
  })
  await tab.evaluate(() => localStorage.setItem("rr:project-switch", "ws3"))
  await page.evaluate(() => window.switchSeen)
  resume()
  holdDirectory = null
  await see("Another tab switched")
  await go("/company-a")
  if (release) await see("Project A1")
  else await page.getByRole("button", { name: "Assistant profile", exact: true }).waitFor()
  directory = []
  await tab.evaluate((session) => {
    const channel = new BroadcastChannel("sb-entry-qa-auth-token")
    channel.postMessage({
      event: "SIGNED_IN",
      session: { ...session, user: { ...session.user, id: "another-user" } },
    })
    channel.close()
  }, session)
  await see("have access")
  directory = [org]
  await go("/company-a/missing")
  await see("have access")
  await shot("denied")
  directory = [org, { ...org, id: "org2", slug: "company-b", name: "Company B", projects: [] }]
  await go(release ? "/app?companies=1" : "/app")
  await see("Your companies")
  await shot("chooser")
  await page.getByText("Company A", { exact: true }).click()
  if (release) await see("Project A1")
  else await page.getByRole("button", { name: "Assistant profile", exact: true }).waitFor()
  await page.goBack()
  await see("Your companies")
  directory = []
  await go("/app")
  if (release) {
    await page.waitForURL("**/onboarding")
  } else {
    await see("Create your company")
    await shot("create")
    const home = async (slug) => {
      await page.waitForURL("**/" + slug)
      await page.getByRole("button", { name: "Assistant profile", exact: true }).waitFor()
      await page.locator("main textarea:enabled").waitFor()
      assert.equal(await page.getByText(/You have access to .*project/).count(), 0)
      assert.equal(await page.getByText("Choose a project to open its workspace.").count(), 0)
      assert(await page.locator('a[href="/' + slug + '?library=assets"]').count())
    }
    const verifyRequests = async () => {
      await page.waitForTimeout(350)
      console.log("Company requests", calls)
      assert(calls.includes("/api/assistant"))
      assert(calls.every((p) => p.endsWith("/entry_directory") || p === "/api/assistant"))
      calls.length = 0
    }
    calls.length = 0
    await page.getByLabel("Company name").fill("First Company")
    await click("Create company")
    await home("first-company")
    assert.equal(calls.shift(), "/rest/v1/rpc/create_organization")
    await verifyRequests()
    await shot("company-empty")
    await page.getByTestId("project-switcher").click()
    await page.getByTestId("new-project").click()
    await page.getByPlaceholder("e.g. Northwind Studio").waitFor()
    directory = [org]
    calls.length = 0
    await go("/app")
    await home("company-a")
    await page.reload()
    await home("company-a")
    await verifyRequests()
    const member = { ...org, id: "org2", name: "Company B", slug: "company-b", canCreate: false, projects: [] }
    const second = { ...project, id: "ws2", name: "Project A2", slug: "project-a2", active: false, role: "editor" }
    directory = [{ ...org, projects: [project, second] }, member]
    await go("/company-a")
    await home("company-a")
    await shot("company")
    const projectMenu = page.getByTestId("project-switcher")
    const checkNav = async (projectName = "") => {
      const nav = page.locator("nav:visible").first()
      assert.equal(await nav.getByText("My tasks", { exact: true }).count(), 1)
      assert.equal(await nav.getByText("Company Home", { exact: true }).count(), 0)
      assert.equal(await nav.getByText("Project chats", { exact: true }).count(), 0)
      assert.equal(await nav.locator('[aria-current="page"]').count(), 1)
      assert((await page.locator("header").first().innerText()).includes("Orchid"))
      if (projectName) {
        assert.equal(await nav.getByText("Company Assets", { exact: true }).count(), 0)
        await nav.getByRole("button", {name:"Show Shared resources"}).click()
      }
      assert.equal(await nav.getByText("Company Assets", { exact: true }).count(), 1)
      assert.equal(await nav.locator('a[href*="/company-a/"], a[href*="?new=1"]').count(), 0)
      assert.equal(await nav.getByText("Project Assets", { exact: true }).count(), projectName ? 1 : 0)
      assert.equal((await page.locator("header").first().boundingBox()).height, 56)
      assert.equal((await nav.boundingBox()).width, 248)
      assert((await projectMenu.innerText()).includes(projectName || "Select project"))
      const rows = await nav.evaluate((el) => [...el.querySelectorAll('button, a')].map((row) => row.innerText.trim()).filter((text) => /^Company (Home|Assets)$/.test(text)))
      assert.deepEqual(rows, ["Company Assets"])
      await page.keyboard.press("Control+k")
      const menu = page.getByRole("dialog")
      await menu.getByText("Company Assets", { exact: true }).waitFor()
      assert.equal(await menu.getByText("Company Assets", { exact: true }).count(), 1)
      assert.equal(await menu.getByText("Project Assets", { exact: true }).count(), projectName ? 1 : 0)
      await menu.locator("input").fill("Company B")
      await menu.getByText("Company B", { exact: false }).first().waitFor()
      await page.keyboard.press("Escape")
      await page.locator('[role="dialog"]').waitFor({ state: "detached" })
    }
    await checkNav()
    await click("Collapse sidebar")
    await click("Expand sidebar")
    await page.setViewportSize({ width: 390, height: 900 })
    await click("Open menu")
    await page.getByRole("dialog").getByText("Company Assets").waitFor()
    assert.equal(await page.getByRole("dialog").getByText("Project A2").count(), 0)
    await page.keyboard.press("Escape")
    await page.getByRole("dialog", { includeHidden: true }).waitFor({ state: "detached" })
    await projectMenu.click()
    await page.getByRole("menuitem", { name: /Project A2/ }).waitFor()
    await page.keyboard.press("Escape")
    await page.setViewportSize({ width: 1440, height: 900 })
    await verifyRequests()
    await projectMenu.click()
    await page.getByRole("menuitem", { name: /Project A2/ }).click()
    await page.waitForURL("**/company-a/project-a2")
    await page.getByTestId("project-switcher").waitFor()
    await checkNav("Project A2")
    assert.equal(calls.filter((p) => p.endsWith("/set_active_project")).length, 1)
    await projectMenu.click()
    await page.getByRole("menuitem", { name: "Back to company" }).click()
    await home("company-a")
    await checkNav()
    calls.length = 0
    await page.getByTestId("company-switcher").click()
    await page.getByRole("menuitem", { name: "Company B" }).click()
    await home("company-b")
    await go("/company-b?new=1")
    await page.getByRole("button", { name: "Assistant profile", exact: true }).waitFor()
    assert.equal(await page.locator('a[href*="?new=1"],a[href*="/company-a/"]').count(), 0)
    await shot("company-member")
    await projectMenu.click()
    await page.getByRole("menu").waitFor()
    assert.equal(await page.getByTestId("new-project").count(), 0)
    assert.equal(await page.getByText("Project A2").count(), 0)
    await page.keyboard.press("Escape")
    await verifyRequests()
    directory = [org]
    const start = async () => {
      records.clear()
      await go("/company-a?new=1")
      await page.getByPlaceholder("e.g. Northwind Studio").fill("Paper Studio")
    }
    await start()
    await page.locator(".steps").getByRole("button", { name: "Finish later" }).click()
    await home("company-a")
    await projectMenu.click()
    await page.getByTestId("new-project").click()
    const resumed = page.getByPlaceholder("e.g. Northwind Studio")
    await resumed.waitFor()
    assert.equal(await resumed.inputValue(), "Paper Studio")
    await page.locator(".showcase .poster").waitFor()
    await page.getByPlaceholder("example.com").fill("one.example")
    await click("Add link")
    await page.getByPlaceholder("example.com").last().fill("two.example")
    await page
      .locator("input[type=file][multiple]").first()
      .setInputFiles(
        ["one", "two"].map((x) => ({
          name: x + ".pdf",
          mimeType: "application/pdf",
          buffer: Buffer.from("%PDF-synthetic"),
        })),
      )
    await click("Review Brand Kit")
    const alert = page.locator("main [role=alert]").first()
    await alert.waitFor()
    assert.match(await alert.innerText(), /try|scratch/i)
    await shot("unavailable")
    analysis = { profile: { name: { value: 42 } } }
    await click("Review Brand Kit")
    await alert.waitFor()
    assert.match(await alert.innerText(), /try|scratch/i)
    await shot("malformed")
    analysis = { profile, failed: ["two.example"] }
    const apiCount = () => calls.filter((path) => path === "/api/entry").length
    const pending = page.locator(".analysis")
    const reviewPanel = page.locator(".compact-review")
    const beforeAnalysis = apiCount()
    let releaseAnalysis
    holdAnalysis = new Promise((resolve) => {
      releaseAnalysis = resolve
    })
    await click("Review Brand Kit")
    await pending.waitFor()
    assert.deepEqual(await pending.locator(".planet span").allTextContents(), ["Scout", "Coco", "Ollie", "Inky", "Bea"])
    assert.equal(await reviewPanel.count(), 0)
    await shot("analysis")
    releaseAnalysis()
    holdAnalysis = null
    await pending.waitFor({ state: "detached" })
    await reviewPanel.waitFor()
    assert.equal(apiCount(), beforeAnalysis + 1)
    assert.equal(await reviewPanel.count(), 1)
    await see("two.example")
    for (const token of ["one.pdf", "two.pdf", "one.example", "two.example"])
      assert(analysisBody.includes(token))
    await shot("review")
    assert.equal(requests.length, 0)
    await click("Assets")
    const png = await page.evaluate(() => {
      const canvas = document.createElement("canvas")
      canvas.width = canvas.height = 32
      canvas.getContext("2d").fillRect(0, 0, 32, 32)
      return canvas.toDataURL().split(",")[1]
    })
    for (const kind of ["logo", "brand image"]) {
      await page
        .getByLabel("Add " + kind, { exact: true })
        .setInputFiles({
          name: "sample.png",
          mimeType: "image/png",
          buffer: Buffer.from(png, "base64"),
        })
      await page.getByLabel("Remove " + kind + " 1").waitFor()
    }
    await click("Confirm brand")
    await alert.waitFor()
    await shot("upload-retry")
    await click("Retry setup")
    await alert.waitFor()
    assert.equal(finish, 1)
    await shot("finish-retry")
    await click("Retry setup")
    await see("Meet your Chief")
    assert.equal(new Set(requests).size, 1)
    assert(requests[0])
    assert.equal(finish, 2)
    assert.equal(logos.size, 1)
    assert.equal(records.size, 2)
    assert(images.length > 0)
    if (images.length > 1) {
      assert(
        images.every((i) => i.row.id && i.row.id === images[0].row.id && i.prefer?.includes("duplicates")),
      )
    }
    await see("Ready to set your goal?")
    assert.equal(await page.locator(".chief-portrait").count(), 1)
    await shot("ready")
    await page.getByText("Meet your Chief").click()
    await page.waitForURL("**/company-a/project-a1")
    await page.locator("main textarea:enabled").waitFor()
    const nav = page.locator("nav:visible").first()
    await page.getByRole("button", { name: "Assistant profile", exact: true }).waitFor()
    assert.equal(await nav.getByText("Company Home", { exact: true }).count(), 0)
    await nav.getByText("My tasks", { exact: true }).waitFor()
    await nav.getByText("Orchid", { exact: true }).waitFor()
    assert.deepEqual(prompts, [])
    await start()
    await click("From scratch")
    await page.getByPlaceholder("Describe your products and customers").fill("Paper")
    await click("Review Brand Kit")
    await click("Confirm brand")
    await see("Meet your Chief")
    await start()
    await click("Import from project")
    await page.locator("select").selectOption(project.id)
    await click("Review Brand Kit")
    assert.equal(
      await page.getByPlaceholder("Describe your business in your own words").inputValue(),
      "Handmade stationery",
    )
    await click("Confirm brand")
    await see("Meet your Chief")
    await start()
    await click("Skip Brand Kit for now")
    await see("Meet your Chief")
    assert.equal(new Set(requests).size, 4)
  }
  assert.deepEqual(errors, [])
  console.log("PASS entry", folder)
} catch (e) {
  console.error(page.url(), (await page.locator("body").innerText()).slice(0, 600), errors.slice(0, 3))
  throw e
} finally {
  await browser.close()
}
