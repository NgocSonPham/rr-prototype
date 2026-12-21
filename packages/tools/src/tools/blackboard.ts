import { randomUUID } from "node:crypto"

import { ToolError, requireString } from "../errors.ts"
import type { FileRecord, Tool, ToolContext } from "../types.ts"

/** `files.kind` for campaign artifacts kept on the blackboard. */
export const BLACKBOARD_KIND = "blackboard"
export const BLACKBOARD_MIME_TYPE = "text/markdown"

const CAMPAIGN_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

export type BlackboardEntry = {
  campaignId: string
  key: string
  value: string | null
}

/** Where the artifact blob lives for a campaign and key. */
export function blackboardPath(campaignId: string, key: string): string {
  return `blackboard/${campaignId}/${key}.md`
}

function requireId(value: string, field: string): string {
  if (!CAMPAIGN_ID_PATTERN.test(value)) {
    throw new ToolError("invalid_input", `"${field}" may only contain letters, numbers, dot, dash and underscore.`)
  }
  return value
}

/**
 * The campaign id comes from the tool context (#129): a small model passed a
 * slug (`facebook-launch-10cs`) where the database wants a UUID. The model's id
 * is only used when the context has none (tests and scripts).
 */
function campaignIdOf(input: unknown, ctx: ToolContext): string {
  if (typeof ctx.campaignId === "string" && ctx.campaignId !== "") return requireId(ctx.campaignId, "campaignId")
  return requireId(requireString(input, "campaignId"), "campaignId")
}

function requireKey(input: unknown): string {
  const key = requireString(input, "key")
  if (!KEY_PATTERN.test(key)) {
    throw new ToolError("invalid_key", `"key" may only contain letters, numbers, dot, dash and underscore.`)
  }
  return key
}

function requireValue(input: unknown): string {
  if (typeof input !== "object" || input === null) {
    throw new ToolError("invalid_input", 'Expected an object with a "value" field.')
  }
  const value = (input as Record<string, unknown>).value
  if (typeof value !== "string") {
    throw new ToolError("invalid_input", '"value" must be a string.')
  }
  return value
}

/** `blackboard.read` — read a campaign artifact from the `files` table + storage. */
export const blackboardRead: Tool = {
  name: "blackboard.read",
  description: "Read a shared campaign artifact (brief, personas, plan, voice guide) by key.",
  effect: "read",
  input_schema: {
    type: "object",
    properties: {
      campaignId: { type: "string", description: "Ignored: the campaign comes from the task. Leave it out." },
      key: { type: "string", description: "Artifact key, for example \"brief\" or \"voice-guide\"." },
    },
    required: ["key"],
    additionalProperties: false,
  },
  async run(input, ctx): Promise<BlackboardEntry> {
    const campaignId = campaignIdOf(input, ctx)
    const key = requireKey(input)
    if (!ctx.files || !ctx.storage) {
      throw new ToolError("missing_context", "blackboard.read needs ctx.files and ctx.storage.")
    }
    const record = await ctx.files.findArtifact(campaignId, key)
    if (!record) return { campaignId, key, value: null }
    const value = await ctx.storage.get(record.path)
    if (value === null) {
      throw new ToolError("artifact_missing", `The files row for "${key}" exists but its content is gone.`)
    }
    return { campaignId, key, value }
  },
}

/** `blackboard.write` — save a campaign artifact, creating or updating its `files` row. */
export const blackboardWrite: Tool = {
  name: "blackboard.write",
  description: "Write a shared campaign artifact (brief, personas, plan, voice guide) so the crew can read it.",
  effect: "write",
  input_schema: {
    type: "object",
    properties: {
      campaignId: { type: "string", description: "Ignored: the campaign comes from the task. Leave it out." },
      key: { type: "string", description: "Artifact key, for example \"brief\" or \"voice-guide\"." },
      value: { type: "string", description: "The artifact content (markdown)." },
    },
    required: ["key", "value"],
    additionalProperties: false,
  },
  async run(input, ctx): Promise<BlackboardEntry> {
    const campaignId = campaignIdOf(input, ctx)
    const key = requireKey(input)
    const value = requireValue(input)
    if (!ctx.files || !ctx.storage) {
      throw new ToolError("missing_context", "blackboard.write needs ctx.files and ctx.storage.")
    }
    const workspaceId = ctx.workspaceId
    if (!workspaceId) {
      throw new ToolError("missing_context", "blackboard.write needs ctx.workspaceId.")
    }

    const path = blackboardPath(campaignId, key)
    await ctx.storage.put(path, value)

    const existing = await ctx.files.findArtifact(campaignId, key)
    const record: FileRecord = {
      id: existing?.id ?? randomUUID(),
      workspace_id: existing?.workspace_id ?? workspaceId,
      campaign_id: campaignId,
      name: key,
      path,
      kind: BLACKBOARD_KIND,
      mime_type: BLACKBOARD_MIME_TYPE,
      size: Buffer.byteLength(value, "utf8"),
    }
    await ctx.files.upsertArtifact(record)

    return { campaignId, key, value }
  },
}
