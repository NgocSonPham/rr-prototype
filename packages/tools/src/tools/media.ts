import { requireString } from "../errors.ts"
import type { Tool, ToolContext } from "../types.ts"
import { LAYOUTS, type PostLayout } from "../templates/post-image.ts"
import { DOODLE_LAYOUTS, FACES, POSES, PROPS, parseScene, type DoodleLayout, type DoodleScene } from "../templates/doodle.ts"

/**
 * `media.generate` (#96): Inky's seeded tool for a cover image or short video.
 *
 * The demo has no image provider, so the default generator returns a fixed
 * public placeholder URL (what a dry run needs, and what Instagram can still
 * read). `MEDIA_DRY_RUN=1` forces the placeholder even when a real generator is
 * passed in, and `createMediaGenerateTool({ generate })` is how #27 plugs one in.
 */

export type MediaAspect = "square" | "portrait" | "landscape"

export type MediaRequest = {
  prompt: string
  aspectRatio: MediaAspect
  /** Text for the image; defaults to the first sentence of `prompt`. */
  headline?: string
  /** The image layout, picked from the post's job (visual-design skill). */
  layout?: PostLayout | DoodleLayout
  /** For the doodle layouts: the stick-figure scene to draw. */
  scene?: DoodleScene
  /** The supporting line: quote attribution, stat label or CTA. */
  supporting?: string
  /** For a list: up to 3 short points. */
  points?: string[]
  /** For a stat: the number. */
  stat?: string
}

export type MediaGeneratorResult = {
  url: string
  width: number
  height: number
  detail?: string
}

export type MediaGenerator = (request: MediaRequest, ctx?: ToolContext) => Promise<MediaGeneratorResult>

export type MediaResult = {
  status: "generated" | "dry_run"
  kind: "image"
  url: string
  prompt: string
  aspectRatio: MediaAspect
  width: number
  height: number
  detail: string
}

const SIZES: Readonly<Record<MediaAspect, { width: number; height: number }>> = {
  square: { width: 1080, height: 1080 },
  portrait: { width: 1080, height: 1350 },
  landscape: { width: 1200, height: 630 },
}

export const PLACEHOLDER_IMAGE_BASE = "https://placehold.co"

/** `1`, `true` and `yes` (any case) force the placeholder. */
function envFlag(name: string): boolean {
  const value = (process.env[name] ?? "").toLowerCase()
  return value === "1" || value === "true" || value === "yes"
}

function aspectOf(input: unknown): MediaAspect {
  if (typeof input !== "object" || input === null) return "portrait"
  const value = (input as Record<string, unknown>).aspectRatio
  return value === "square" || value === "portrait" || value === "landscape" ? value : "portrait"
}

/** The design fields of a media.generate input (layout, supporting line, points, stat). */
function designOf(input: unknown): Pick<MediaRequest, "layout" | "supporting" | "points" | "stat" | "scene"> {
  const record = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>
  const str = (key: string) => (typeof record[key] === "string" && (record[key] as string).trim() !== "" ? (record[key] as string).trim() : undefined)
  const layout = str("layout")
  const doodle = layout !== undefined && (DOODLE_LAYOUTS as readonly string[]).includes(layout)
  const points = Array.isArray(record.points) ? record.points.filter((p): p is string => typeof p === "string" && p.trim() !== "").slice(0, doodle ? 4 : 3) : []
  const scene = doodle ? parseScene(record.scene) : null
  return {
    ...(layout && (LAYOUTS as readonly string[]).includes(layout) ? { layout: layout as PostLayout } : {}),
    // A doodle layout needs a scene; without one it falls back to the text card.
    ...(doodle && scene ? { layout: layout as DoodleLayout, scene } : {}),
    ...(str("supporting") ? { supporting: str("supporting")! } : {}),
    ...(points.length > 0 ? { points } : {}),
    ...(str("stat") ? { stat: str("stat")! } : {}),
  }
}

function headlineOf(input: unknown): string | undefined {
  const value = (input as Record<string, unknown>).headline
  return typeof value === "string" && value.trim() !== "" ? value : undefined
}

/** A deterministic, public placeholder image URL for a prompt and shape. */
export function placeholderImageUrl(prompt: string, aspectRatio: MediaAspect = "portrait"): string {
  const { width, height } = SIZES[aspectRatio]
  const label = prompt.replace(/\s+/g, " ").trim().slice(0, 80)
  return `${PLACEHOLDER_IMAGE_BASE}/${width}x${height}/png?text=${encodeURIComponent(label)}`
}

export type MediaGenerateOptions = {
  /** A real image provider. Without one, every call is a dry run. */
  generate?: MediaGenerator
}

function createTool(options: MediaGenerateOptions): Tool {
  return {
    name: "media.generate",
    description:
      "Generate a post image in the brand's colours, font and logo, in a layout that fits the post's job (quote, list, question, stat, announcement), or a stick-figure cartoon with the page's own character (comic, myth_fact, versus, timeline + scene). Write the headline in the post's language. With no image provider configured this is a dry run: a placeholder URL.",
    effect: "write",
    input_schema: {
      type: "object",
      properties: {
        prompt: {
          type: "string",
          description: "What the image should show, as a short visual brief.",
        },
        headline: {
          type: "string",
          description: "The text printed on the image. Defaults to the first sentence of the prompt.",
          maxLength: 160,
        },
        aspectRatio: {
          type: "string",
          description: "Image shape: square (1080x1080), portrait (1080x1350) or landscape (1200x630).",
          enum: ["square", "portrait", "landscape"],
        },
        layout: {
          type: "string",
          description: "quote (a strong sentence), list (3 points), question (comments), stat (one number), announcement (date/offer with CTA), headline (default), saying (a short life saying in big bold lines: put / between lines and *stars* around the 1-2 words to colour; supporting = the kicker above it, e.g. 'ĐÔI KHI...'). note (a handwritten note on notebook paper with the page's figure: the most human look, for personal, reflective or welcome posts; / starts a new line, *words* get a highlighter, supporting = the sign-off), soft (one calm reflective paragraph on a light background, like a Facebook text status; *words* get a marker). Cartoon layouts with a scene: news (the scene on top, a black band with the headline in bold capitals for hot topics; supporting = a small label like 'Tin nóng'), comic (a tiny story in 1-4 panels), myth_fact (what people think vs the fact), versus (A vs B), timeline (how an event unfolded).",
          enum: [...LAYOUTS, ...DOODLE_LAYOUTS],
        },
        scene: {
          type: "object",
          description:
            "For comic, myth_fact, versus, timeline: a stick-figure cartoon. panels: 1-4 (myth_fact and versus use 2: the myth then the fact, or A then B). Each panel: caption (short), prop, characters (1-2: who host = the page's own character, other = anyone else; pose; face; say = a short line, under 70 characters, in the post's language). timeline also takes points: up to 4 'date: event'.",
          properties: {
            panels: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  caption: { type: "string" },
                  prop: { type: "string", enum: [...PROPS] },
                  characters: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        who: { type: "string", enum: ["host", "other"] },
                        pose: { type: "string", enum: [...POSES] },
                        face: { type: "string", enum: [...FACES] },
                        say: { type: "string" },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        supporting: { type: "string", description: "One supporting line: quote attribution, stat label or the CTA.", maxLength: 120 },
        points: { type: "array", items: { type: "string" }, description: "For list: up to 3 short points. For timeline: up to 4 'date: event'." },
        stat: { type: "string", description: "For stat: the number, e.g. 73% or 10.", maxLength: 8 },
      },
      required: ["prompt"],
      additionalProperties: false,
    },
    async run(input, ctx): Promise<MediaResult> {
      const prompt = requireString(input, "prompt")
      const aspectRatio = aspectOf(input)
      const { width, height } = SIZES[aspectRatio]
      const forced = envFlag("MEDIA_DRY_RUN")

      if (options.generate && !forced) {
        const generated = await options.generate({ prompt, aspectRatio, headline: headlineOf(input), ...designOf(input) }, ctx)
        return {
          status: "generated",
          kind: "image",
          url: generated.url,
          prompt,
          aspectRatio,
          width: generated.width,
          height: generated.height,
          detail: generated.detail ?? "Generated by the configured media provider.",
        }
      }

      return {
        status: "dry_run",
        kind: "image",
        url: placeholderImageUrl(prompt, aspectRatio),
        prompt,
        aspectRatio,
        width,
        height,
        detail: forced
          ? "MEDIA_DRY_RUN=1 (or true), so this is a dry run: a fixed public placeholder URL, and nothing was generated."
          : "No image provider is configured, so this is a dry run: a fixed public placeholder URL, and nothing was generated.",
      }
    },
  }
}

/** The default `media.generate`: always a dry-run placeholder in the demo. */
export const mediaGenerate: Tool = createTool({})

/** A `media.generate` bound to a real provider (for the #27 real run and tests). */
export function createMediaGenerateTool(options: MediaGenerateOptions = {}): Tool {
  return createTool(options)
}
