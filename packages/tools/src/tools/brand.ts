import { randomUUID } from "node:crypto"

import { ToolError, requireString } from "../errors.ts"
import type { FileRecord, Tool, ToolContext } from "../types.ts"
import { webFetch } from "./web-fetch.ts"

// The brand kit (#111): one workspace-level profile on the blackboard, written
// by `brand.analyze`, read into every writing agent's turn and checked by
// `brand.check`. The files have no campaign (`files.campaign_id` is null).

import {
  BRAND_HISTORY_FOLDER,
  BRAND_PROFILE_JSON,
  BRAND_PROFILE_MD,
  mergeAnalyzed,
  normalizeProfile,
  parseSavedProfile,
  renderProfileMarkdown,
  type BrandProfile,
} from "../brand-profile.ts"

export {
  BRAND_PROFILE_JSON,
  BRAND_PROFILE_MD,
  normalizeProfile,
  renderProfileMarkdown,
} from "../brand-profile.ts"
export type { BrandProfile, ChannelExample } from "../brand-profile.ts"

export const BRAND_KIND = "blackboard"
/** Pass mark Ollie's prompt uses: a draft under 90 fails. */
export const BRAND_PASS_SCORE = 90
const MAX_PASTED_CHARS = 20_000

// --- parsing the model reply -------------------------------------------------

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : ""
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

/** The first balanced-looking `{...}` in a model reply (it may add prose or a code fence). */
export function extractJsonObject(reply: string): unknown {
  const start = reply.indexOf("{")
  const end = reply.lastIndexOf("}")
  if (start === -1 || end <= start) {
    throw new ToolError("bad_model_reply", "The model did not return a JSON brand profile.")
  }
  try {
    return JSON.parse(reply.slice(start, end + 1))
  } catch (error) {
    throw new ToolError("bad_model_reply", "The model's brand profile is not valid JSON.", { cause: error })
  }
}

// --- storage -----------------------------------------------------------------------

/** The saved profile, or null when `brand.analyze` never ran for this workspace. */
export async function loadBrandProfile(
  ctx: Pick<ToolContext, "files" | "storage">,
): Promise<BrandProfile | null> {
  if (!ctx.files || !ctx.storage) return null
  const row = await ctx.files.findArtifact(null, BRAND_PROFILE_JSON)
  if (!row) return null
  const raw = await ctx.storage.get(row.path)
  if (raw === null) return null
  return parseSavedProfile(raw)
}

/** The profile as the "Brand profile" section of a turn's system prompt. */
export function brandSection(profile: BrandProfile): string {
  return [
    "## Brand profile",
    "Every post and reply follows this one standard. Words to avoid are banned.",
    "Ask for confirmation of missing or conflicting claims, dates, availability and prices. Never infer a price from another phase. Use only this project's product facts.",
    "",
    renderProfileMarkdown(profile).replace(/^# .*\n+/, ""),
  ].join("\n")
}

async function saveFile(
  ctx: ToolContext,
  workspaceId: string,
  name: string,
  value: string,
  mimeType: string,
): Promise<void> {
  const files = ctx.files
  const storage = ctx.storage
  if (!files || !storage) throw new ToolError("missing_context", "The brand kit needs ctx.files and ctx.storage.")
  await storage.put(name, value)
  const existing = await files.findArtifact(null, name)
  const row: FileRecord = {
    id: existing?.id ?? randomUUID(),
    workspace_id: existing?.workspace_id ?? workspaceId,
    campaign_id: null,
    name,
    path: name,
    kind: BRAND_KIND,
    mime_type: mimeType,
    size: Buffer.byteLength(value, "utf8"),
  }
  await files.upsertArtifact(row)
}

/**
 * Saves a new brand profile version: the replaced version goes to
 * brand/history, then profile.json and profile.md. Returns the markdown.
 */
export async function saveBrandProfile(
  ctx: ToolContext,
  workspaceId: string,
  profile: BrandProfile,
  previous: BrandProfile | null,
): Promise<string> {
  if (!ctx.files || !ctx.storage) throw new ToolError("missing_context", "The brand kit needs ctx.files and ctx.storage.")
  if (previous) {
    await ctx.storage.put(`${BRAND_HISTORY_FOLDER}/profile-v${previous.version}.json`, JSON.stringify(previous, null, 2))
  }
  const markdown = renderProfileMarkdown(profile)
  await saveFile(ctx, workspaceId, BRAND_PROFILE_JSON, JSON.stringify(profile, null, 2), "application/json")
  await saveFile(ctx, workspaceId, BRAND_PROFILE_MD, markdown, "text/markdown")
  return markdown
}

// --- brand.analyze ---------------------------------------------------------------------

const ANALYZE_SYSTEM = [
  "You are a brand strategist. Read the owner's website text and pasted product text.",
  "Return ONE JSON object and nothing else, with exactly these keys:",
  '{"identity":{"name":"brand or business name","tagline":"","website":"","description":"one or two sentences"},',
  '"audience":"who the book is for","product":{"title":"","price":"","launchDate":"","offer":"","ctaLink":""},',
  '"voice":{"tone":"","sentenceLength":"","maxSentenceWords":18,"wordsToUse":[],"wordsToAvoid":[]},',
  '"visualStyle":{"colours":[],"fonts":[],"notes":""},',
  '"examples":{"facebookPost":{"do":"","dont":""},"commentReply":{"do":"","dont":""},"dmReply":{"do":"","dont":""}}}',
  "Use only facts found in the material; leave a field empty instead of guessing.",
  "wordsToAvoid are words the brand must never write (for example return promises).",
].join("\n")

export const brandAnalyze: Tool = {
  name: "brand.analyze",
  description:
    "Learn the brand from a website URL and/or pasted book or product text, and save the brand profile (brand/profile.md and brand/profile.json) for the whole crew.",
  effect: "write",
  input_schema: {
    type: "object",
    properties: {
      url: { type: "string", description: "Website to read (optional if text is given)." },
      text: { type: "string", description: "Pasted book blurb, author bio or product text (optional if url is given)." },
    },
    additionalProperties: false,
  },
  async run(input, ctx): Promise<{ version: number; markdown: string; profile: BrandProfile }> {
    const raw = record(input)
    const url = text(raw.url)
    const pasted = text(raw.text).slice(0, MAX_PASTED_CHARS)
    if (url === "" && pasted === "") {
      throw new ToolError("invalid_input", 'Give a "url" or some pasted "text" to analyze.')
    }
    if (!ctx.llm) throw new ToolError("missing_context", "brand.analyze needs ctx.llm.")
    if (!ctx.files || !ctx.storage || !ctx.workspaceId) {
      throw new ToolError("missing_context", "brand.analyze needs ctx.files, ctx.storage and ctx.workspaceId.")
    }

    const parts: string[] = []
    if (url !== "") parts.push(`# Website text (${url})\n${String(await webFetch.run({ url }, ctx))}`)
    if (pasted !== "") parts.push(`# Pasted text\n${pasted}`)
    const reply = await ctx.llm({ system: ANALYZE_SYSTEM, prompt: parts.join("\n\n") })

    const previous = await loadBrandProfile(ctx)
    const analyzed = normalizeProfile(extractJsonObject(reply), {
      version: (previous?.version ?? 0) + 1,
      updatedAt: new Date().toISOString(),
      url: url || null,
      hasText: pasted !== "",
      updatedBy: "ollie",
    })
    // Logos, custom sections and identity fields people filled survive a re-analysis.
    const profile = mergeAnalyzed(previous, analyzed)

    const markdown = await saveBrandProfile(ctx, ctx.workspaceId, profile, previous)
    return { version: profile.version, markdown, profile }
  },
}

// --- brand.check -----------------------------------------------------------------------------

export type BrandCheckResult = {
  score: number
  pass: boolean
  profileVersion: number
  fixes: string[]
}

function words(value: string): string[] {
  return value.toLowerCase().match(/[\p{L}\p{N}'’-]+/gu) ?? []
}

function hasPhrase(draft: string, phrase: string): boolean {
  const needle = words(phrase).join(" ")
  return needle !== "" && ` ${words(draft).join(" ")} `.includes(` ${needle} `)
}

/** Scores a draft against the profile out of 100 (pure; no model call). */
export function scoreDraft(draft: string, profile: BrandProfile, channel = "facebook post"): BrandCheckResult {
  const fixes: string[] = []
  let score = 100

  for (const banned of profile.voice.wordsToAvoid) {
    if (!hasPhrase(draft, banned)) continue
    score -= 20
    fixes.push(`Remove "${banned}": the brand never uses it.`)
  }

  const sentences = draft.split(/[.!?]+\s|\n+/).filter((sentence) => words(sentence).length > 0)
  const limit = profile.voice.maxSentenceWords
  if (limit > 0 && sentences.length > 0) {
    const average = words(draft).length / sentences.length
    if (average > limit) {
      score -= 10
      fixes.push(`Shorten the sentences: they average ${Math.round(average)} words, the brand uses up to ${limit}.`)
    }
    for (const sentence of sentences) {
      const length = words(sentence).length
      if (length > limit * 2) {
        score -= 5
        fixes.push(`Split this sentence (${length} words): "${sentence.trim().slice(0, 60)}…"`)
        break
      }
    }
  }

  if (profile.voice.wordsToUse.length > 0 && !profile.voice.wordsToUse.some((word) => hasPhrase(draft, word))) {
    score -= 10
    fixes.push(`Use the brand's own words, for example: ${profile.voice.wordsToUse.slice(0, 3).join(", ")}.`)
  }

  const postLike = /post|ad|email|landing/i.test(channel)
  if (postLike && profile.product.ctaLink !== "" && !draft.includes(profile.product.ctaLink)) {
    score -= 10
    fixes.push(`Add the call to action link: ${profile.product.ctaLink}`)
  }

  if (words(draft).length === 0) {
    score = 0
    fixes.push("The draft is empty.")
  }

  score = Math.max(0, score)
  return { score, pass: score >= BRAND_PASS_SCORE, profileVersion: profile.version, fixes }
}

export const brandCheck: Tool = {
  name: "brand.check",
  description:
    "Score a draft (post, comment reply or DM reply) against the brand profile out of 100 and list the fixes. Under 90 fails.",
  effect: "read",
  input_schema: {
    type: "object",
    properties: {
      draft: { type: "string", description: "The copy to check." },
      channel: { type: "string", description: 'Where it is used, for example "facebook post", "comment reply" or "dm reply".' },
    },
    required: ["draft"],
    additionalProperties: false,
  },
  async run(input, ctx): Promise<BrandCheckResult> {
    const raw = record(input)
    if (text(raw.draft) === "") {
      // #151: the model called brand.check with no draft and lost the turn.
      throw new ToolError(
        "invalid_input",
        'brand.check needs the full draft text in "draft" (the post or reply to check); it was called without one.',
      )
    }
    const draft = requireString(input, "draft")
    const channel = text(raw.channel) || "facebook post"
    if (!ctx.files || !ctx.storage) {
      throw new ToolError("missing_context", "brand.check needs ctx.files and ctx.storage.")
    }
    const profile = await loadBrandProfile(ctx)
    if (!profile) {
      throw new ToolError("no_brand_profile", "There is no brand profile yet: run brand.analyze first.")
    }
    return scoreDraft(draft, profile, channel)
  },
}
