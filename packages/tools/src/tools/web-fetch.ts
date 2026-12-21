import { ToolError, requireString } from "../errors.ts"
import { htmlToText } from "../html.ts"
import type { Tool } from "../types.ts"

export const WEB_FETCH_MAX_CHARS = 20_000
export const WEB_FETCH_TIMEOUT_MS = 10_000

export type WebFetchInput = { url: string }

/**
 * `web.fetch` — read a web page as text, capped at 20k characters and with a
 * timeout. Failures are `ToolError`s (`invalid_url`, `timeout`, `http_error`,
 * `fetch_failed`) so the runtime can return them to the model.
 */
export const webFetch: Tool = {
  name: "web.fetch",
  description:
    "Read a web page as readable text. Scripts, styles and navigation are stripped and the text is capped at 20,000 characters.",
  effect: "read",
  input_schema: {
    type: "object",
    properties: {
      url: { type: "string", description: "Absolute http(s) URL to read." },
    },
    required: ["url"],
    additionalProperties: false,
  },
  async run(input, ctx): Promise<string> {
    const url = requireString(input, "url")
    let parsed: URL
    try {
      parsed = new URL(url)
    } catch {
      throw new ToolError("invalid_url", `Not a valid URL: ${url}`)
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new ToolError("invalid_url", `Only http(s) URLs can be fetched, got ${parsed.protocol}`)
    }

    const timeoutMs = ctx.timeoutMs ?? WEB_FETCH_TIMEOUT_MS
    const doFetch = ctx.fetch ?? globalThis.fetch
    if (typeof doFetch !== "function") {
      throw new ToolError("fetch_failed", "No fetch implementation available.")
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    let response: Response
    try {
      response = await doFetch(parsed.toString(), {
        signal: controller.signal,
        headers: { accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5" },
      })
    } catch (error) {
      if (controller.signal.aborted) {
        throw new ToolError("timeout", `Timed out after ${timeoutMs}ms fetching ${url}`, { cause: error })
      }
      const reason = error instanceof Error ? error.message : String(error)
      throw new ToolError("fetch_failed", `Could not fetch ${url}: ${reason}`, { cause: error })
    } finally {
      clearTimeout(timer)
    }

    if (!response.ok) {
      throw new ToolError("http_error", `HTTP ${response.status} fetching ${url}`)
    }

    let body: string
    try {
      body = await response.text()
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      throw new ToolError("fetch_failed", `Could not read the page body of ${url}: ${reason}`, { cause: error })
    }

    return htmlToText(body, WEB_FETCH_MAX_CHARS)
  },
}
