// brand.create: a brand from zero, for a page or business that has no website
// yet. Ollie designs it from the owner's interview and the audience research:
// name (with options), positioning, content pillars, voice, colours that pass
// contrast, and an SVG wordmark logo, then saves it as the brand kit every
// agent reads. Never overwrites a field a person locked or filled by hand.

import { randomUUID } from "node:crypto"
import { ToolError } from "../errors.ts"
import type { Tool } from "../types.ts"
import { BRAND_LOGO_FOLDER, mergeAnalyzed, normalizeProfile, type BrandCustomSection, type BrandProfile } from "../brand-profile.ts"
import { extractJsonObject, loadBrandProfile, saveBrandProfile } from "./brand.ts"
import { contrast } from "../templates/post-image.ts"

const MAX_BRIEF_CHARS = 20_000

export const CREATE_SYSTEM = [
  "You are Ollie, a brand strategist, building a brand from zero for a new Facebook page or business.",
  "Base every choice on the owner's brief and the audience research given. Be specific to this audience; no generic slogans.",
  "Return ONE JSON object and nothing else:",
  '{"nameOptions":[{"name":"","why":""}],',
  '"identity":{"name":"the best option","tagline":"","website":"","description":"one or two sentences: who it is for and what they get"},',
  '"positioning":{"for":"","who":"the need","is":"the category","that":"the key benefit","unlike":"the alternative","because":"the proof"},',
  '"persona":{"name":"the character the page speaks as","who":"age range, work background, situation","story":"2 sentences of backstory readers relate to","talk":"how they talk: words, rhythm, a recurring phrase","about":"the Page About text, honest: a character voiced by a small team"},',
  '"audience":"who the page is for, observable",',
  '"pillars":[{"name":"content pillar","goal":"what it does for the reader","examples":"2-3 post ideas","share":"25%"}],',
  '"hooks":{"use":["attention techniques that respect the reader"],"avoid":["bait the brand never uses"]},',
  '"voice":{"tone":"","sentenceLength":"","maxSentenceWords":18,"wordsToUse":[],"wordsToAvoid":[]},',
  '"visualStyle":{"colours":["#RRGGBB background","#RRGGBB accent","#RRGGBB text"],"fonts":["headline font","body font"],"notes":""},',
  '"examples":{"facebookPost":{"do":"","dont":""},"commentReply":{"do":"","dont":""},"dmReply":{"do":"","dont":""}},',
  '"product":{"title":"","price":"","launchDate":"","offer":"what followers get","ctaLink":""}}',
  "- 3 name options, short and easy to say in the audience's language; identity.name is the best one.",
  "- Names sound like a person or a character people would follow and talk to (a nickname, a kinship term plus a name, a character with a job), so the page feels human, not machine-made. Never use AI, Bot, GPT, Smart, Tech, Hub, Official, 4.0, Digital, or a generic phrase like \"X và Y của bạn\" in a name.",
  "- persona: one consistent character the page speaks as (first person), drawn from the audience's own world so readers see themselves in it. It is a character, not a claim to be a real, specific person: no real person's name or photo, an illustrated avatar, and the About text says honestly that a small team writes it.",
  "- 3 to 5 pillars that add up to 100%.",
  "- Colours: hex only; text on background must be readable. Fonts: Google Fonts that support the audience's language (Vietnamese needs full diacritics, e.g. Be Vietnam Pro, Inter, Lora).",
  "- Write names, descriptions and examples in the audience's language when it is not English.",
  "- Never invent facts about the owner (numbers, credentials, prices). Leave a field empty when the brief does not say.",
].join("\n")

function text(v: unknown): string {
  return typeof v === "string" ? v.trim() : ""
}

function rec(v: unknown): Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
}

const HEX = /^#[0-9a-f]{6}$/i

/** Background, accent and text colours that read well together (falls back to a safe dark theme). */
export function safeColours(colours: string[]): string[] {
  const hex = colours.map((c) => c.trim()).filter((c) => HEX.test(c))
  const bg = hex[0] ?? "#0F172A"
  const accent = hex[1] ?? "#F59E0B"
  const textColour = hex.find((c, i) => i >= 2 && contrast(c, bg) >= 4.5) ?? (contrast("#FFFFFF", bg) >= contrast("#111111", bg) ? "#FFFFFF" : "#111111")
  return [bg, accent, textColour]
}

const escapeXml = (s: string) => s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!)

/** A simple wordmark: the initials in the accent colour on a rounded tile, then the name. */
export function wordmarkSvg(name: string, colours: string[], font: string): string {
  const [bg, accent, fg] = safeColours(colours)
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0]!.toUpperCase())
      .join("")
      .slice(0, 2) || "B"
  const width = Math.max(320, 140 + name.length * 26)
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="120" viewBox="0 0 ${width} 120">`,
    `<rect width="${width}" height="120" rx="20" fill="${bg}"/>`,
    `<rect x="16" y="16" width="88" height="88" rx="18" fill="${accent}"/>`,
    `<text x="60" y="76" text-anchor="middle" font-family="${escapeXml(font)}, Inter, Arial, sans-serif" font-size="42" font-weight="800" fill="${bg}">${escapeXml(initials)}</text>`,
    `<text x="124" y="74" font-family="${escapeXml(font)}, Inter, Arial, sans-serif" font-size="40" font-weight="700" fill="${fg}">${escapeXml(name)}</text>`,
    `</svg>`,
  ].join("")
}

/** Name options, positioning, pillars and hook rules as brand-kit sections people can edit. */
export function strategySections(raw: Record<string, unknown>): BrandCustomSection[] {
  const sections: BrandCustomSection[] = []
  const names = Array.isArray(raw.nameOptions) ? raw.nameOptions.map(rec).filter((n) => text(n.name)) : []
  if (names.length > 0) {
    sections.push({ id: "names", title: "Name options", fields: names.slice(0, 5).map((n, i) => ({ id: `n${i + 1}`, label: text(n.name), value: text(n.why) })) })
  }
  const persona = rec(raw.persona)
  const personaFields = (
    [
      ["name", "Name"],
      ["who", "Who"],
      ["story", "Story"],
      ["talk", "How they talk"],
      ["about", "About text"],
    ] as const
  )
    .filter(([k]) => text(persona[k]))
    .map(([k, label]) => ({ id: k, label, value: text(persona[k]) }))
  if (personaFields.length > 0) sections.push({ id: "persona", title: "Page persona", fields: personaFields })
  const pos = rec(raw.positioning)
  const posFields = ["for", "who", "is", "that", "unlike", "because"]
    .filter((k) => text(pos[k]))
    .map((k) => ({ id: k, label: k === "for" ? "For" : k[0]!.toUpperCase() + k.slice(1), value: text(pos[k]) }))
  if (posFields.length > 0) sections.push({ id: "positioning", title: "Positioning", fields: posFields })
  const pillars = Array.isArray(raw.pillars) ? raw.pillars.map(rec).filter((p) => text(p.name)) : []
  if (pillars.length > 0) {
    sections.push({
      id: "pillars",
      title: "Content pillars",
      fields: pillars.slice(0, 6).map((p, i) => ({
        id: `p${i + 1}`,
        label: `${text(p.name)}${text(p.share) ? ` (${text(p.share)})` : ""}`,
        value: [text(p.goal), text(p.examples) ? `Ideas: ${text(p.examples)}` : ""].filter(Boolean).join(" "),
      })),
    })
  }
  const hooks = rec(raw.hooks)
  const use = Array.isArray(hooks.use) ? hooks.use.map(text).filter(Boolean) : []
  const avoid = Array.isArray(hooks.avoid) ? hooks.avoid.map(text).filter(Boolean) : []
  if (use.length + avoid.length > 0) {
    sections.push({
      id: "hooks",
      title: "Attention: what we use and what we never use",
      fields: [
        ...(use.length ? [{ id: "use", label: "Use", value: use.join("; ") }] : []),
        ...(avoid.length ? [{ id: "avoid", label: "Never", value: avoid.join("; ") }] : []),
      ],
    })
  }
  return sections
}

export const brandCreate: Tool = {
  name: "brand.create",
  description:
    "Build the brand kit from zero (no website needed) from the owner's brief and the audience research: name options, positioning, content pillars, attention rules, voice, readable colours, fonts and a wordmark logo. Saves brand/profile.json for the whole crew.",
  effect: "write",
  input_schema: {
    type: "object",
    properties: {
      brief: { type: "string", description: "The owner's goal and interview answers, and the confirmed audience research (segments, pains, language)." },
      name: { type: "string", description: "Optional: a name the owner already chose." },
    },
    required: ["brief"],
    additionalProperties: false,
  },
  async run(input, ctx): Promise<{ version: number; name: string; markdown: string; logo: string | null }> {
    const raw = rec(input)
    const brief = text(raw.brief).slice(0, MAX_BRIEF_CHARS)
    if (brief === "") throw new ToolError("invalid_input", 'Give the "brief": the goal, interview answers and research.')
    if (!ctx.llm) throw new ToolError("missing_context", "brand.create needs ctx.llm.")
    if (!ctx.files || !ctx.storage || !ctx.workspaceId) {
      throw new ToolError("missing_context", "brand.create needs ctx.files, ctx.storage and ctx.workspaceId.")
    }
    const chosen = text(raw.name)
    const reply = await ctx.llm({ system: CREATE_SYSTEM, prompt: `${chosen ? `The owner chose the name: ${chosen}\n\n` : ""}${brief}` })
    const designed = rec(extractJsonObject(reply))
    if (Object.keys(designed).length === 0) throw new ToolError("bad_reply", "The model did not return a brand JSON object; try again.")

    const previous = await loadBrandProfile(ctx)
    const fresh = normalizeProfile(designed, {
      version: (previous?.version ?? 0) + 1,
      updatedAt: new Date().toISOString(),
      url: null,
      hasText: true,
      updatedBy: "ollie",
    })
    if (chosen) fresh.identity.name = chosen
    fresh.visualStyle.colours = safeColours(fresh.visualStyle.colours)
    fresh.custom = strategySections(designed)

    let logoPath: string | null = null
    const profile: BrandProfile = mergeAnalyzed(previous, fresh)
    // Strategy sections are Ollie's: replace his old ones, keep the ones people added.
    const ours = new Set(fresh.custom.map((s) => s.id))
    profile.custom = [...fresh.custom, ...(previous?.custom ?? []).filter((s) => !ours.has(s.id))]
    if (profile.identity.logos.length === 0 && profile.identity.name) {
      const svg = wordmarkSvg(profile.identity.name, profile.visualStyle.colours, profile.visualStyle.fonts[0] ?? "Inter")
      logoPath = `${BRAND_LOGO_FOLDER}/${Date.now()}-wordmark.svg`
      await ctx.storage.put(logoPath, svg)
      profile.identity.logos = [
        { id: randomUUID(), path: logoPath, name: "wordmark.svg", variant: "primary", mimeType: "image/svg+xml", size: Buffer.byteLength(svg, "utf8"), isPrimary: true, uploadedAt: new Date().toISOString() },
      ]
    }
    const markdown = await saveBrandProfile(ctx, ctx.workspaceId, profile, previous)
    return { version: profile.version, name: profile.identity.name, markdown, logo: logoPath }
  },
}
