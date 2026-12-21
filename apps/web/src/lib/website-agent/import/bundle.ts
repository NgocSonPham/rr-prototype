// The documented draft-import bundle: one versioned UTF-8 JSON document that
// may carry only the authoring fields the app already stores in a version
// snapshot -- persona, skills and Brain items. Website binding, credentials,
// conversations, MCP tokens and version history are not representable, so a
// bundle cannot smuggle them in.
//
// Parsing is pure and server-side. The same typed input is then checked with
// the existing MCP authoring validator (validateSyncInput), so the import path
// reuses the persona/skill/Brain limits instead of inventing a second schema.

import { createHash } from "node:crypto"
import type { BrainItemInput, SkillInput, SyncInput } from "../../mcp/types"
import { validateSyncInput } from "../../mcp/validation"
import { BUNDLE_FORMAT, BUNDLE_MAX_BYTES, BUNDLE_VERSION } from "./limits"

export { BUNDLE_FORMAT, BUNDLE_MAX_BYTES, BUNDLE_VERSION }

const ALLOWED_KEYS = ["format", "version", "persona", "skills", "brain_items"] as const
const SKILL_KEYS = ["name", "markdown"] as const
const BRAIN_KEYS = ["id", "title", "body", "kind", "tags", "asks"] as const

export type ImportBundle = {
  format: typeof BUNDLE_FORMAT
  version: typeof BUNDLE_VERSION
  persona?: string
  skills?: SkillInput[]
  brain_items?: BrainItemInput[]
}

export type BundleFailure = {
  ok: false
  code: "bundle_too_large" | "invalid_json" | "invalid_bundle" | "invalid_input"
  errors: string[]
}

export type ParsedBundle =
  | { ok: true; bundle: ImportBundle; bytes: number; digest: string; warnings: string[] }
  | BundleFailure

class ShapeError extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function onlyKeys(value: Record<string, unknown>, allowed: readonly string[], where: string): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      throw new ShapeError(`${where} may not contain "${key}"; only ${allowed.join(", ")} is accepted`)
    }
  }
}

function strings(value: unknown, where: string): string[] {
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string")) {
    throw new ShapeError(`${where} must be an array of strings`)
  }
  return value as string[]
}

function readSkills(value: unknown): SkillInput[] {
  if (!Array.isArray(value)) throw new ShapeError("skills must be an array")
  return value.map((entry, index) => {
    const where = `skills[${index}]`
    if (!isRecord(entry)) throw new ShapeError(`${where} must be an object`)
    onlyKeys(entry, SKILL_KEYS, where)
    if (typeof entry.name !== "string" || typeof entry.markdown !== "string") {
      throw new ShapeError(`${where} needs string name and markdown`)
    }
    return { name: entry.name, markdown: entry.markdown }
  })
}

function readBrainItems(value: unknown): BrainItemInput[] {
  if (!Array.isArray(value)) throw new ShapeError("brain_items must be an array")
  return value.map((entry, index) => {
    const where = `brain_items[${index}]`
    if (!isRecord(entry)) throw new ShapeError(`${where} must be an object`)
    onlyKeys(entry, BRAIN_KEYS, where)
    if (typeof entry.title !== "string" || typeof entry.body !== "string") {
      throw new ShapeError(`${where} needs string title and body`)
    }
    if (entry.id !== undefined && typeof entry.id !== "string") throw new ShapeError(`${where}.id must be a string`)
    if (entry.kind !== undefined && typeof entry.kind !== "string") throw new ShapeError(`${where}.kind must be a string`)
    const item: BrainItemInput = { title: entry.title, body: entry.body }
    if (typeof entry.id === "string") item.id = entry.id
    if (typeof entry.kind === "string") item.kind = entry.kind
    if (entry.tags !== undefined) item.tags = strings(entry.tags, `${where}.tags`)
    if (entry.asks !== undefined) item.asks = strings(entry.asks, `${where}.asks`)
    return item
  })
}

/**
 * Parse one upload. JSON and shape errors are reported as codes plus a list of
 * sentences, so the browser can show every problem at once and never receives
 * a partially accepted bundle.
 */
export function parseBundle(text: unknown): ParsedBundle {
  if (typeof text !== "string") {
    return { ok: false, code: "invalid_bundle", errors: ["The bundle must be sent as UTF-8 text."] }
  }
  const bytes = Buffer.byteLength(text, "utf8")
  if (bytes > BUNDLE_MAX_BYTES) {
    return {
      ok: false,
      code: "bundle_too_large",
      errors: [`The bundle is ${bytes.toLocaleString("en-US")} bytes; the limit is ${BUNDLE_MAX_BYTES.toLocaleString("en-US")}.`],
    }
  }

  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, code: "invalid_json", errors: ["The file is not valid JSON."] }
  }
  if (!isRecord(raw)) {
    return { ok: false, code: "invalid_bundle", errors: ["The bundle must be a JSON object."] }
  }

  try {
    onlyKeys(raw, ALLOWED_KEYS, "The bundle")
    if (raw.format !== BUNDLE_FORMAT) {
      throw new ShapeError(`The bundle format must be "${BUNDLE_FORMAT}".`)
    }
    if (raw.version !== BUNDLE_VERSION) {
      throw new ShapeError(`Only bundle version ${BUNDLE_VERSION} is supported.`)
    }
    if (raw.persona !== undefined && typeof raw.persona !== "string") {
      throw new ShapeError("persona must be a string")
    }
    const bundle: ImportBundle = { format: BUNDLE_FORMAT, version: BUNDLE_VERSION }
    if (typeof raw.persona === "string") bundle.persona = raw.persona
    if (raw.skills !== undefined) bundle.skills = readSkills(raw.skills)
    if (raw.brain_items !== undefined) bundle.brain_items = readBrainItems(raw.brain_items)
    if (bundle.persona === undefined && bundle.skills === undefined && bundle.brain_items === undefined) {
      throw new ShapeError("The bundle has no persona, skills or brain_items to import.")
    }

    const input: SyncInput = {}
    if (bundle.persona !== undefined) input.persona = bundle.persona
    if (bundle.skills !== undefined) input.skills = bundle.skills
    if (bundle.brain_items !== undefined) input.brain_items = bundle.brain_items
    const checked = validateSyncInput(input)
    if (checked.errors.length) {
      return { ok: false, code: "invalid_input", errors: checked.errors }
    }
    return {
      ok: true,
      bundle,
      bytes,
      digest: createHash("sha256").update(text, "utf8").digest("hex"),
      warnings: checked.warnings,
    }
  } catch (error) {
    if (error instanceof ShapeError) {
      return { ok: false, code: "invalid_bundle", errors: [error.message] }
    }
    throw error
  }
}