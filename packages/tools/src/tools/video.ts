import { randomUUID } from "node:crypto"
import type { Tool, ToolContext } from "../types.ts"
import type { FileUploader } from "./media-render.ts"
import { loadBrandProfile } from "./brand.ts"
import { themeFor } from "./media-render.ts"

/**
 * `video.render`: turns a news-video script (the scene JSON the
 * news-video-script skill writes) into a 9:16 MP4 with the brand's colours and
 * logo, keeps it in Files (Brand kit › Generated assets) and the owner's Drive
 * when "Save the crew's work" is on, and puts it in the Inbox for review.
 * It never publishes. The renderer (Remotion, in @rr/video) is injected by the
 * worker, so this package does not load a browser bundler.
 */

export type VideoRenderer = (script: unknown) => Promise<{ mp4: Buffer; durationSec: number; notes: string[]; title: string; sheet?: Buffer | null; report?: string[] }>

export type VideoRenderOptions = {
  render?: VideoRenderer
  upload?: FileUploader
  /** The main logo as a data: URL (see createSupabaseLogoReader). */
  logo?: (workspaceId: string, path: string) => Promise<string | null>
  /** MP4s this step already rendered (files of kind video for the task); the worker reads them from Supabase. */
  rendersSoFar?: (where: { workspaceId: string; campaignId: string | null; taskId: string }) => Promise<{ name: string | null; count: number }>
}

/** Renders per step: the maker renders once, the revision step once — two rounds per video (coordinator 10 Dec). */
export const RENDERS_PER_STEP = 1

export type VideoResult =
  | { status: "rendered"; kind: "video"; url: string; durationSec: number; inboxItemId: string | null; notes: string[]; detail: string; contactSheetUrl?: string | null }
  | { status: "dry_run"; kind: "video"; url: null; detail: string }
  | { status: "limit_reached"; kind: "video"; url: null; detail: string }

const HEX = /^#[0-9a-f]{6}$/i

function envFlag(name: string): boolean {
  const value = (process.env[name] ?? "").toLowerCase()
  return value === "1" || value === "true" || value === "yes"
}

function recordOf(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

/** The script with the brand kit's name, colours and logo filled in where the script has none. */
export async function withBrand(script: Record<string, unknown>, ctx: ToolContext, logo?: VideoRenderOptions["logo"]): Promise<Record<string, unknown>> {
  const given = recordOf(script.brand)
  const theme = await themeFor(ctx, logo)
  const colours = Array.isArray(given.colours) && given.colours.length > 0 ? given.colours : [theme.ground, theme.accent, theme.text].filter((c) => HEX.test(c))
  const logoUrl = typeof given.logoUrl === "string" ? given.logoUrl : theme.logo
  // Brand kit > Video: the voice, the handle and the anti-copy settings (ident, watermark, outro).
  const kit = await loadBrandProfile(ctx).catch(() => null)
  const video = kit?.video
  return {
    ...script,
    brand: {
      ...given,
      name: typeof given.name === "string" && given.name.trim() !== "" ? given.name : theme.brandName,
      colours,
      ...(logoUrl ? { logoUrl } : {}),
      ...(typeof given.voice !== "string" && video?.voice ? { voice: video.voice } : {}),
      ...(typeof given.handle !== "string" && video?.handle ? { handle: video.handle } : {}),
      ...(given.video === undefined && video ? { video: { sting: video.sting, watermark: video.watermark, outro: video.outro, opacity: video.opacity, stingAt: video.stingAt } } : {}),
    },
  }
}

/** The Inbox body: the video, its caption and where the facts come from. */
export function reviewMarkdown(args: { url: string; title: string; caption: string; durationSec: number; sources: { name: string; url: string }[]; notes: string[]; contactSheetUrl?: string | null; report?: string[] }): string {
  const lines = [
    `**Video (${Math.round(args.durationSec)} s, 1080x1920):** [${args.title}](${args.url})`,
    ...(args.contactSheetUrl ? ["", `**One frame per scene:** ![frames](${args.contactSheetUrl})`] : []),
    ...(args.report && args.report.length > 0 ? ["", "**Frames**", "", ...args.report.map((line) => `- ${line}`)] : []),
    "",
    "**Caption**",
    "",
    args.caption || "_(no caption yet)_",
    "",
    "**Sources**",
    "",
    ...args.sources.map((s) => `- [${s.name}](${s.url})`),
  ]
  if (args.notes.length > 0) lines.push("", `_Fixed before render: ${args.notes.join("; ")}._`)
  lines.push("", "Watch it, check the facts against the sources, then post it yourself (Reels, Shorts, TikTok). Nothing is published automatically.")
  return lines.join("\n")
}

function sourcesOf(script: Record<string, unknown>): { name: string; url: string }[] {
  if (!Array.isArray(script.sources)) return []
  return script.sources.map(recordOf).filter((s) => typeof s.name === "string" && typeof s.url === "string").map((s) => ({ name: s.name as string, url: s.url as string }))
}

export function createVideoRenderTool(options: VideoRenderOptions = {}): Tool {
  return {
    name: "video.render",
    description:
      "Render a 45-60 second vertical (9:16) news explainer video from a scene script (news-video-script skill): headline hook, bullets, counting stats, quotes, captions and the sources on the last scene, in the brand's colours and logo. The MP4 goes to the Inbox for the owner to review and post; it is never published automatically.",
    effect: "write",
    input_schema: {
      type: "object",
      properties: {
        script: {
          type: "object",
          description:
            "{ title, language ('vi' or 'en'), question?, sources: [{ name, url }] (at least one), scenes: [{ type: headline|bullets|stat|quote|source, text (on-screen title, at most 8 words), caption? (the spoken sentence), bullets?, number?, prefix?, unit?, decimals?, author?, credit? (source + month/year), label?, emphasis?, twist?, camera?, chart? ({kind:'compare-bars',a:{label,value},b:{label,value},unit} | {kind:'percent',value} | {kind:'migration',from,to,unit,fromTag?,toTag?} | {kind:'gauge',need,have,unit} | {kind:'scale',left,right} | {kind:'line',points:[{label,value}] (2-6),unit} | {kind:'people',value,percent?,label?} | {kind:'split',total:{label,value},parts:[{label,value}] (1-3),unit}), narrator? ({pose:'talking'|'pointing'|'thinking'|'shocked'|'sad'|'shrug'|'waving', side:'left'|'right'}), set? ('apartment-night'|'office-closed'|'saigon-street'|'hometown'|'bus-station'), characters? ([{who:'dev'|'qa'|'baby'|'grandpa', pose, x (0-1), toX?, then?: [{atSec, pose}], facing?}]: the cast acts the scene on the set), durationSec? }] }. Every scene shows a chart, the narrator, the cast on a set or an image (from media.generate) (see the news-video-script and video-acted-scenes skills). The brand (name, colours, logo) comes from the Brand kit.",
        },
        caption: { type: "string", description: "The post text to publish with the video, in the video's language, with hashtags." },
      },
      required: ["script"],
    },
    async run(input, ctx: ToolContext = {}): Promise<VideoResult> {
      const args = recordOf(input)
      const raw = recordOf(args.script)
      if (Object.keys(raw).length === 0) throw new Error("video.render needs a script object")
      const caption = typeof args.caption === "string" ? args.caption.trim() : ""
      if (!options.render || !options.upload || envFlag("VIDEO_DRY_RUN")) {
        return { status: "dry_run", kind: "video", url: null, detail: "dry run: no video renderer on this machine (or VIDEO_DRY_RUN=1); the script was not rendered." }
      }
      if (!ctx.workspaceId) throw new Error("video.render needs a workspace to store the video under")
      if (ctx.taskId && options.rendersSoFar) {
        const done = await options.rendersSoFar({ workspaceId: ctx.workspaceId, campaignId: ctx.campaignId ?? null, taskId: ctx.taskId }).catch(() => ({ name: null, count: 0 }))
        if (done.count >= RENDERS_PER_STEP) {
          return {
            status: "limit_reached",
            kind: "video",
            url: null,
            detail:
              (done.name ? `This step already rendered ${done.name}` : "This step already rendered its video") +
              ", and it is in the Inbox. Do not render again: one render per step, two rounds per video. Batch every remaining note into your output (\"Open notes for the owner: …\"), so the reviewer or the owner decides, then end the step.",
          }
        }
      }
      const script = await withBrand(raw, ctx, options.logo)
      const video = await options.render(script)
      const fileName = `video-${randomUUID()}.mp4`
      const campaignId = ctx.campaignId ?? null
      const url = await options.upload({ workspaceId: ctx.workspaceId, campaignId, fileName, bytes: video.mp4, contentType: "video/mp4" })
      if (ctx.files) {
        try {
          await ctx.files.upsertArtifact({
            id: randomUUID(),
            workspace_id: ctx.workspaceId,
            campaign_id: campaignId,
            name: fileName,
            path: [ctx.workspaceId, campaignId ?? "posts", fileName].join("/"),
            kind: "video",
            mime_type: "video/mp4",
            size: video.mp4.length,
            task_id: ctx.taskId ?? null,
            created_by: ctx.agentId ?? null,
          })
        } catch (error) {
          console.warn(`video.render: could not list ${fileName} in Files: ${error instanceof Error ? error.message : String(error)}`)
        }
      }
      if (ctx.keepCopy) {
        void ctx.keepCopy({ workspaceId: ctx.workspaceId, campaignId, fileName, mimeType: "video/mp4", bytes: video.mp4 }).catch((error: unknown) => {
          console.warn(`video.render: no Drive copy of ${fileName}: ${error instanceof Error ? error.message : String(error)}`)
        })
      }
      let contactSheetUrl: string | null = null
      // One still per scene in one image, so the reviewer and the owner check text size and captions by eye.
      if (video.sheet) {
        try {
          const sheet = video.sheet
          {
            const sheetName = fileName.replace(/\.mp4$/, "-frames.png")
            contactSheetUrl = await options.upload({ workspaceId: ctx.workspaceId, campaignId, fileName: sheetName, bytes: sheet, contentType: "image/png" })
          }
        } catch (error) {
          console.warn(`video.render: no contact sheet for ${fileName}: ${error instanceof Error ? error.message : String(error)}`)
        }
      }
      let inboxItemId: string | null = null
      if (ctx.inbox) {
        const item = await ctx.inbox.create({
          title: `Video: ${video.title}`.slice(0, 160),
          detail: reviewMarkdown({ url, title: video.title, caption, durationSec: video.durationSec, sources: sourcesOf(script), notes: video.notes, contactSheetUrl, report: video.report }),
          campaignId,
          taskId: ctx.taskId ?? null,
          agentId: ctx.agentId ?? null,
        })
        inboxItemId = item.id
      }
      return {
        status: "rendered",
        kind: "video",
        url,
        durationSec: video.durationSec,
        inboxItemId,
        notes: video.notes,
        contactSheetUrl,
        detail: [
          `Rendered ${Math.round(video.durationSec)} s and sent to the Inbox for review. Not published.`,
          ...(video.report && video.report.length > 0 ? ["Frames (what the reviewer checks text size and captions against):", ...video.report] : []),
        ].join("\n"),
      }
    },
  }
}
