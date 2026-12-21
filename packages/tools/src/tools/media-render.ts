import { randomUUID } from "node:crypto"

import {
  FIT_SCRIPT,
  headlineFromPrompt,
  postImageHtml,
  type PostImageContent,
  type PostImageSize,
  type PostTheme,
  DEFAULT_THEME,
  themeFromBrand,
} from "../templates/post-image.ts"
import type { MediaGenerator } from "./media.ts"
import { NOTE_FIT_SCRIPT, noteHtml } from "../templates/note.ts"
import { DOODLE_FIT_SCRIPT, DOODLE_LAYOUTS, doodleHtml, type DoodleLayout } from "../templates/doodle.ts"

const isDoodleLayout = (layout: string): layout is DoodleLayout => (DOODLE_LAYOUTS as readonly string[]).includes(layout)
import type { ToolContext } from "../types.ts"
import { loadBrandProfile } from "./brand.ts"

/** `CHROMIUM_PATH` points at a browser binary when Playwright's own download is not installed. */
export function chromiumLaunchOptions(env: NodeJS.ProcessEnv = process.env): { executablePath?: string } {
  const executablePath = (env.CHROMIUM_PATH ?? "").trim()
  return executablePath === "" ? {} : { executablePath }
}

/** Renders post HTML to a PNG with headless Chromium (Playwright). */
export type RenderedImage = { png: Buffer; fits: boolean }

export async function renderPostPng(content: PostImageContent, size: PostImageSize, theme?: PostTheme): Promise<RenderedImage> {
  // Loaded on demand, so importing the tools never needs a browser.
  const { chromium } = await import("playwright-core")
  const browser = await chromium.launch(chromiumLaunchOptions())
  try {
    const page = await browser.newPage({ viewport: size, deviceScaleFactor: 1 })
    const doodle = content.doodle && content.scene
    const note = !doodle && content.layout === "note"
    await page.setContent(
      note
        ? noteHtml({ headline: content.headline, ...(content.supporting ? { supporting: content.supporting } : {}) }, size, theme ?? DEFAULT_THEME)
        : doodle
        ? doodleHtml({ headline: content.headline, layout: content.doodle!, scene: content.scene!, ...(content.points ? { points: content.points } : {}), ...(content.supporting ? { supporting: content.supporting } : {}) }, size, theme ?? DEFAULT_THEME)
        : postImageHtml(content, size, theme),
      { waitUntil: "load" },
    )
    await page.evaluate(note ? NOTE_FIT_SCRIPT : doodle ? DOODLE_FIT_SCRIPT : FIT_SCRIPT)
    const fits = (await page.evaluate("document.body.dataset.fit")) === "yes"
    const png = await page.screenshot({ type: "png", clip: { x: 0, y: 0, ...size } })
    return { png, fits }
  } finally {
    await browser.close()
  }
}

/** Stores a PNG and returns a URL Meta can fetch. */
export type ImageUploader = (image: {
  workspaceId: string
  campaignId: string | null
  fileName: string
  png: Buffer
}) => Promise<string>

export type SupabaseImageUploadOptions = {
  url: string
  serviceRoleKey: string
  bucket: string
  /** Signed URL lifetime in seconds. At least 24 h; default 7 days. */
  expiresInSeconds?: number
  fetch?: typeof fetch
}

/**
 * Uploads to `<workspace>/<campaign|campaign-less "posts">/<file>` in the private
 * `campaign-files` bucket and returns a signed URL, so no public bucket is needed.
 */
/** Uploads any generated file (PNG, MP4) to `<workspace>/<campaign|posts>/<file>` and returns a signed URL. */
export type FileUploader = (file: { workspaceId: string; campaignId: string | null; fileName: string; bytes: Buffer; contentType: string }) => Promise<string>

export function createSupabaseFileUploader(options: SupabaseImageUploadOptions): FileUploader {
  const base = options.url.replace(/\/+$/, "")
  const request = options.fetch ?? fetch
  const expiresIn = Math.max(options.expiresInSeconds ?? 7 * 86_400, 86_400)
  const headers = { authorization: `Bearer ${options.serviceRoleKey}`, apikey: options.serviceRoleKey }
  const encode = (name: string) => name.split("/").map(encodeURIComponent).join("/")

  return async ({ workspaceId, campaignId, fileName, bytes, contentType }) => {
    const name = [workspaceId, campaignId ?? "posts", fileName].join("/")
    const bucket = encodeURIComponent(options.bucket)
    const put = await request(`${base}/storage/v1/object/${bucket}/${encode(name)}`, {
      method: "POST",
      headers: { ...headers, "content-type": contentType, "cache-control": "max-age=31536000", "x-upsert": "true" },
      body: new Uint8Array(bytes),
    })
    if (!put.ok) throw new Error(`upload ${name} failed: ${put.status} ${await put.text()}`)

    const sign = await request(`${base}/storage/v1/object/sign/${bucket}/${encode(name)}`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({ expiresIn }),
    })
    if (!sign.ok) throw new Error(`sign ${name} failed: ${sign.status} ${await sign.text()}`)
    const { signedURL } = (await sign.json()) as { signedURL?: string }
    if (!signedURL) throw new Error(`sign ${name} returned no URL`)
    return `${base}/storage/v1${signedURL.startsWith("/") ? "" : "/"}${signedURL}`
  }
}

export function createSupabaseImageUploader(options: SupabaseImageUploadOptions): ImageUploader {
  const upload = createSupabaseFileUploader(options)
  return ({ workspaceId, campaignId, fileName, png }) => upload({ workspaceId, campaignId, fileName, bytes: png, contentType: "image/png" })
}

export type BrandImageGeneratorOptions = {
  upload: ImageUploader
  /** Injectable for tests; defaults to Playwright. */
  render?: typeof renderPostPng
  /** The main logo as a data: URL, read from storage (path relative to the workspace). */
  logo?: (workspaceId: string, path: string) => Promise<string | null>
}

/** The brand kit's theme for this workspace, or the default look without a kit. Never throws. */
export async function themeFor(ctx: ToolContext, logo?: BrandImageGeneratorOptions["logo"]): Promise<PostTheme> {
  try {
    const profile = await loadBrandProfile(ctx)
    if (!profile) return DEFAULT_THEME
    const main = profile.identity.logos.find((l) => l.isPrimary) ?? profile.identity.logos[0]
    let logoUrl: string | null = null
    if (main && logo && ctx.workspaceId) {
      try {
        logoUrl = await logo(ctx.workspaceId, main.path)
      } catch {
        logoUrl = null
      }
    }
    return themeFromBrand({
      colours: profile.visualStyle.colours,
      fonts: profile.visualStyle.fonts,
      name: profile.identity.name,
      ...(logoUrl ? { logo: logoUrl } : {}),
      bookTitle: profile.product.title,
      hashtag: "",
    })
  } catch {
    return DEFAULT_THEME
  }
}

/** Reads a logo from the private bucket with the service role and returns it as a data: URL. */
export function createSupabaseLogoReader(options: Omit<SupabaseImageUploadOptions, "expiresInSeconds">): (workspaceId: string, path: string) => Promise<string | null> {
  const base = options.url.replace(/\/+$/, "")
  const request = options.fetch ?? fetch
  const encode = (name: string) => name.split("/").map(encodeURIComponent).join("/")
  return async (workspaceId, path) => {
    const res = await request(`${base}/storage/v1/object/${encodeURIComponent(options.bucket)}/${encode(`${workspaceId}/${path}`)}`, {
      headers: { authorization: `Bearer ${options.serviceRoleKey}`, apikey: options.serviceRoleKey },
    })
    if (!res.ok) return null
    const type = (res.headers.get("content-type") ?? "").split(";")[0]!.trim()
    if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(type)) return null
    const bytes = Buffer.from(await res.arrayBuffer())
    if (bytes.length > 2_000_000) return null
    return `data:${type};base64,${bytes.toString("base64")}`
  }
}

/** The real `media.generate` provider: brand template -> PNG -> upload -> URL. */
export function createBrandImageGenerator(options: BrandImageGeneratorOptions): MediaGenerator {
  const render = options.render ?? renderPostPng
  return async (request, ctx) => {
    if (!ctx?.workspaceId) throw new Error("media.generate needs a workspace to store the image under")
    const size =
      request.aspectRatio === "square"
        ? { width: 1080, height: 1080 }
        : request.aspectRatio === "landscape"
          ? { width: 1200, height: 630 }
          : { width: 1080, height: 1350 }
    const headline = request.headline?.trim() || headlineFromPrompt(request.prompt)
    const theme = await themeFor(ctx, options.logo)
    const { png, fits } = await render(
      {
        headline,
        ...(request.layout && isDoodleLayout(request.layout) ? (request.scene ? { doodle: request.layout, scene: request.scene } : {}) : request.layout ? { layout: request.layout } : {}),
        ...(request.supporting ? { supporting: request.supporting } : {}),
        ...(request.points ? { points: request.points } : {}),
        ...(request.stat ? { stat: request.stat } : {}),
      },
      size,
      theme,
    )
    if (!fits) throw new Error("the headline does not fit the image template")
    const fileName = `post-${request.aspectRatio}-${randomUUID()}.png`
    const campaignId = ctx.campaignId ?? null
    const url = await options.upload({ workspaceId: ctx.workspaceId, campaignId, fileName, png })
    // Every image the crew makes is kept and listed in the campaign's Files
    // (owner 12/2026), not only the post that uses it. A failed record must
    // not lose the image the post already has.
    if (ctx.files) {
      try {
        await ctx.files.upsertArtifact({
          id: randomUUID(),
          workspace_id: ctx.workspaceId,
          campaign_id: campaignId,
          name: fileName,
          path: [ctx.workspaceId, campaignId ?? "posts", fileName].join("/"),
          kind: "image",
          mime_type: "image/png",
          size: png.length,
          task_id: ctx.taskId ?? null,
          created_by: ctx.agentId ?? null,
        })
      } catch (error) {
        console.warn(`media.generate: could not list ${fileName} in Files: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
    // A copy in the owner's Drive, in the background: the post never waits for it.
    if (ctx.keepCopy) {
      void ctx.keepCopy({ workspaceId: ctx.workspaceId, campaignId, fileName, mimeType: "image/png", bytes: png }).catch((error: unknown) => {
        console.warn(`media.generate: no Drive copy of ${fileName}: ${error instanceof Error ? error.message : String(error)}`)
      })
    }
    return { url, ...size, detail: `Rendered in the ${theme.brandName} brand colours, layout ${request.layout ?? "headline"}.` }
  }
}
