import { randomInt, randomUUID } from "node:crypto"
import type { Browser, Page, Route } from "@playwright/test"
import { requireString, ToolError } from "../errors.ts"
import type { StorageAdapter, Tool, ToolContext } from "../types.ts"

const SANDBOX_ORIGIN = "https://sandbox.digiex.ai"
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"])
const ACTION_TIMEOUT = 5_000
const VIEWPORTS = [{ width: 390, height: 844 }, { width: 1440, height: 900 }] as const
const STEPS = ["load", "console", "form", "submit"] as const
const REDIRECTS = new Set([301, 302, 303, 307, 308])

type BrowserCheckStep = {
  id: typeof STEPS[number]
  status: "passed" | "failed" | "skipped"
  detail: string
  fileId: string | null
}

type BrowserCheckViewport = {
  width: typeof VIEWPORTS[number]["width"]
  steps: BrowserCheckStep[]
}

export type BrowserCheckResult = {
  runId: string
  url: string
  status: "passed" | "failed"
  viewports: BrowserCheckViewport[]
}

type BrowserCheckContext = ToolContext & {
  /** The worker writes these base64 PNGs to binary Storage objects. */
  screenshotStorage?: StorageAdapter
}

function httpUrl(value: string): URL | null {
  try {
    const url = new URL(value)
    return /^(https?:)$/.test(url.protocol) && !url.username && !url.password ? url : null
  } catch {
    return null
  }
}

function allows(url: URL | null, appOrigin: string | undefined): url is URL {
  return url !== null && (
    url.origin === SANDBOX_ORIGIN || url.origin === appOrigin || LOOPBACK_HOSTS.has(url.hostname)
  )
}

function message(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).replace(/\s+/g, " ").slice(0, 250)
}

function leadBody(route: Route, email: string): Record<string, unknown> | null {
  try {
    const body: unknown = route.request().postDataJSON()
    if (!body || typeof body !== "object" || Array.isArray(body)) return null
    const fields = body as Record<string, unknown>
    return fields.email === email && fields.consent === true ? fields : null
  } catch {
    return null
  }
}

async function screenshot(
  page: Page,
  ctx: Required<Pick<BrowserCheckContext, "workspaceId" | "campaignId" | "files" | "screenshotStorage">> & Pick<BrowserCheckContext, "taskId" | "agentId">,
  runId: string,
  width: number,
  step: BrowserCheckStep["id"],
): Promise<string> {
  const id = randomUUID()
  const name = `browser-${runId}-${width}-${step}.png`
  const key = `${ctx.campaignId}/${name}`
  const png = await page.screenshot({ animations: "disabled", timeout: ACTION_TIMEOUT })
  await ctx.screenshotStorage.put(key, png.toString("base64"))
  await ctx.files.upsertArtifact({
    id,
    workspace_id: ctx.workspaceId,
    campaign_id: ctx.campaignId,
    name,
    path: `${ctx.workspaceId}/${key}`,
    kind: "browser-qa",
    mime_type: "image/png",
    size: png.length,
    task_id: ctx.taskId ?? null,
    created_by: ctx.agentId ?? null,
  })
  return id
}

async function checkViewport(
  browser: Browser,
  url: URL,
  appOrigin: string | undefined,
  viewport: typeof VIEWPORTS[number],
  email: string,
  submitEnabled: boolean,
  save: (page: Page, step: BrowserCheckStep["id"]) => Promise<string>,
): Promise<BrowserCheckViewport> {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    isMobile: viewport.width === 390,
    hasTouch: viewport.width === 390,
    serviceWorkers: "block",
    acceptDownloads: false,
  })
  const steps: BrowserCheckStep[] = []
  let consoleError: string | undefined
  let redirectBlocked = false
  let submitting = false
  let submitted = false
  try {
    await context.routeWebSocket("**/*", (socket) => socket.close())
    await context.route("**/*", async (route) => {
      const request = route.request()
      const target = httpUrl(request.url())
      const method = request.method()
      if (!allows(target, appOrigin) || (target.origin !== url.origin && target.origin !== appOrigin)) {
        await route.abort()
        return
      }
      const isLead = target.pathname === "/api/leads"
      const body = method === "POST" && isLead && submitting && !submitted ? leadBody(route, email) : null
      if (method !== "GET" && method !== "HEAD" && !(method === "OPTIONS" && isLead) && !body) {
        await route.abort()
        return
      }
      if (body) submitted = true
      try {
        // Check the response before Chromium sees it. Continuing a routed
        // request directly would leave its redirect chain outside this guard.
        const response = await route.fetch({
          maxRedirects: 0,
          timeout: ACTION_TIMEOUT,
          ...(body ? { postData: { ...body, meta: { qa: true } } } : {}),
        })
        try {
          if (REDIRECTS.has(response.status())) {
            if (request.isNavigationRequest()) redirectBlocked = true
            await route.abort()
            return
          }
          await route.fulfill({ response })
        } finally {
          await response.dispose()
        }
      } catch {
        await route.abort().catch(() => {})
      }
    })
    const page = await context.newPage()
    page.setDefaultTimeout(ACTION_TIMEOUT)
    page.on("pageerror", (error) => { consoleError ??= message(error) })
    page.on("console", (event) => {
      if (event.type() === "error") consoleError ??= message(event.text())
    })

    async function step(id: BrowserCheckStep["id"], run: () => Promise<string>) {
      let status: BrowserCheckStep["status"] = "passed"
      let detail: string
      try {
        detail = await run()
      } catch (error) {
        status = "failed"
        detail = message(error)
      }
      let fileId: string | null = null
      try {
        fileId = await save(page, id)
      } catch (error) {
        status = "failed"
        detail += ` Screenshot could not be saved: ${message(error)}`
      }
      steps.push({ id, status, detail, fileId })
      return status === "passed"
    }

    const loaded = await step("load", async () => {
      const response = await page.goto(url.href, { waitUntil: "load" }).catch((error: unknown) => {
        if (redirectBlocked) throw new Error("Page redirected. Use the landing page's final URL.")
        throw error
      })
      if (!response?.ok()) throw new Error(`Page returned HTTP ${response?.status() ?? "unknown"}.`)
      // "load" fires before a client-rendered page paints: wait for the network
      // to settle and for visible text, so the screenshot is not a blank page.
      await page.waitForLoadState("networkidle", { timeout: ACTION_TIMEOUT }).catch(() => {})
      await page
        .waitForFunction("(document.body && document.body.innerText || '').trim().length > 20", undefined, { timeout: ACTION_TIMEOUT })
        .catch(() => {})
      await page.waitForTimeout(400)
      return `Page loaded (HTTP ${response.status()}).`
    })

    if (loaded) {
      await step("console", async () => {
        if (consoleError) throw new Error(consoleError)
        return "No console errors."
      })
      const form = page.locator("form[data-rr-signup]").first()
      const field = form.locator('input[type="email"][name="email"]')
      const consent = form.locator('input[type="checkbox"][name="consent"]')
      const submit = form.locator('button[type="submit"], button:not([type]), input[type="submit"]').first()
      const found = await step("form", async () => {
        await form.waitFor({ state: "visible" }).catch(() => {
          throw new Error("Sign-up form was not found (expected a visible form with data-rr-signup).")
        })
        if (!(await field.isVisible()) || !(await consent.isVisible()) || !(await submit.isVisible())) {
          throw new Error("Sign-up form is missing an email field, consent checkbox, or submit button.")
        }
        await form.scrollIntoViewIfNeeded()
        return "Email field, consent checkbox and submit button found."
      })
      if (found) {
        await step("submit", async () => {
          if (!submitEnabled) {
            throw new Error("Test submission is disabled until the lead endpoint can keep QA sign-ups out of the funnel.")
          }
          await field.fill(email)
          await consent.check()
          submitting = true
          try {
            const [response] = await Promise.all([
              page.waitForResponse((event) => {
                const target = httpUrl(event.url())
                return event.request().method() === "POST" && target?.pathname === "/api/leads"
              }),
              submit.click(),
            ]).catch(() => {
              throw new Error("Submitting the form did not receive a response from POST /api/leads.")
            })
            if (response.status() !== 200) throw new Error(`POST /api/leads returned HTTP ${response.status()}; expected 200.`)
            const body = await response.json().catch(() => null)
            if (!submitted || body?.ok !== true) throw new Error("POST /api/leads did not confirm the QA submission.")
            const thanks = page.locator("[data-rr-thanks]").first()
            if (await thanks.count()) await thanks.waitFor({ state: "visible" })
            return "Test sign-up sent with consent (HTTP 200)."
          } finally {
            submitting = false
          }
        })
      }
      const consoleStep = steps.find(({ id }) => id === "console")
      if (consoleStep?.status === "passed" && consoleError) {
        consoleStep.status = "failed"
        consoleStep.detail = consoleError
      }
    }
    for (const id of STEPS.slice(steps.length)) {
      steps.push({ id, status: "skipped", detail: "An earlier check could not complete.", fileId: null })
    }
    return { width: viewport.width, steps }
  } finally {
    await context.close()
  }
}

/** Fixed landing-page checklist. The only allowed write is its QA lead submission. */
export const browserCheck = {
  name: "browser.check",
  effect: "read",
  description: "Check the landing page and test sign-up in a headless browser. Only the sandbox, configured app and localhost are allowed. Omit url for the configured app's /book page.",
  input_schema: {
    type: "object",
    properties: { url: { type: "string", description: "Absolute URL of the landing page." } },
    additionalProperties: false,
  },
  async run(input: unknown, ctx: BrowserCheckContext): Promise<BrowserCheckResult> {
    const appOrigin = httpUrl(process.env.BROWSER_QA_APP_URL ?? "")?.origin
    const supplied = input && typeof input === "object" && "url" in input
    const url = httpUrl(supplied ? requireString(input, "url") : `${appOrigin ?? "http://localhost:3000"}/book`)
    if (!allows(url, appOrigin)) {
      throw new ToolError("url_not_allowed", "Browser QA can only open the sandbox, configured app, or localhost.")
    }
    const { workspaceId, campaignId, files, screenshotStorage } = ctx
    if (!workspaceId || !campaignId || !files || !screenshotStorage) {
      throw new ToolError("storage_required", "Browser QA needs a campaign and screenshot storage.")
    }
    // The existing lead endpoint ignores meta.qa. Run submissions only with
    // an isolated test collector, or once the configured API honors the tag.
    const submitEnabled = process.env.BROWSER_QA_SUBMIT === "1"
    const runId = randomUUID()
    const email = `qa+${Date.now()}${String(randomInt(1000)).padStart(3, "0")}@example.com`
    const { chromium } = await import("@playwright/test")
    const browser = await chromium.launch({ headless: true, timeout: ACTION_TIMEOUT })
    try {
      const viewports: BrowserCheckViewport[] = []
      for (const viewport of VIEWPORTS) {
        viewports.push(await checkViewport(browser, url, appOrigin, viewport, email, submitEnabled, (page, step) =>
          screenshot(page, { workspaceId, campaignId, files, screenshotStorage }, runId, viewport.width, step),
        ))
      }
      const status = viewports.every(({ steps }) => steps.every((step) => step.status === "passed")) ? "passed" : "failed"
      return { runId, url: url.href, status, viewports }
    } finally {
      await browser.close()
    }
  },
} satisfies Tool
